import { randomUUID } from 'node:crypto';
import type { Db } from '../lib/db.js';
import type { PalioChangeDto } from '../lib/palii/palii-dto.js';
import { escapeLike } from './palii-archive.model.js';
import type { HistoryRow } from './palii-editor.model.js';

export interface CavalloSummaryRow {
  id: number;
  nome: string;
  palii: number;
  vittorie: number;
  first_year: number | null;
  last_year: number | null;
}

export interface CavalloRow extends CavalloSummaryRow {
  modificato_a_mano: boolean;
  revision: number;
}

export interface CavalloPalioRow {
  palio_id: number;
  data: string;
  straordinario: boolean;
  contrada: string;
  vincitrice: boolean;
  non_partecipa: boolean;
  fantino_id: number | null;
  fantino_nome: string | null;
  fantino_soprannome: string | null;
  proprietario: string | null;
}

/** Palii corsi, vittorie e anni del cavallo `ca` (sottoquery laterale). */
const STATS = `
  LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE NOT pp.non_partecipa)::int AS palii,
           count(*) FILTER (WHERE pp.vincitrice)::int AS vittorie,
           extract(year FROM min(p.data_palio))::int AS first_year,
           extract(year FROM max(p.data_palio))::int AS last_year
      FROM palio_partecipazioni pp
      JOIN palii p ON p.id = pp.palio_id
     WHERE pp.cavallo_id = ca.id
  ) s ON true`;

const COLUMNS = 'ca.id, ca.nome, s.palii, s.vittorie, s.first_year, s.last_year';

/** Anagrafica dei cavalli: elenco, scheda, creazione e modifica con storico. */
export class ModelCavalliEditor {
  constructor(private readonly db: Db) {}

  async list(q: string | undefined, limit: number, offset: number, winners = false): Promise<{ rows: CavalloSummaryRow[]; total: number }> {
    const rows = await this.db.query<CavalloSummaryRow & { total: number }>(
      `SELECT ${COLUMNS}, count(*) OVER () AS total
         FROM cavalli ca
         ${STATS}
        WHERE ($1::text IS NULL OR ca.nome ILIKE $1)
          AND (NOT $4::boolean OR s.vittorie > 0)
        ORDER BY s.last_year DESC NULLS LAST, ca.nome, ca.id
        LIMIT $2 OFFSET $3`,
      [q ? `%${escapeLike(q)}%` : null, limit, offset, winners],
    );
    return { rows, total: rows[0]?.total ?? 0 };
  }

  async get(id: number, lock = false): Promise<CavalloRow | null> {
    if (lock) await this.db.query('SELECT id FROM cavalli WHERE id = $1 FOR UPDATE', [id]);
    return this.db.queryOne<CavalloRow>(
      `SELECT ${COLUMNS}, ca.modificato_a_mano,
              coalesce((SELECT max(m.id) FROM cavallo_modifica m WHERE m.cavallo_id = ca.id), 0) AS revision
         FROM cavalli ca
         ${STATS}
        WHERE ca.id = $1`,
      [id],
    );
  }

  async palii(id: number): Promise<CavalloPalioRow[]> {
    return this.db.query<CavalloPalioRow>(
      `SELECT p.id AS palio_id, to_char(p.data_palio, 'YYYY-MM-DD') AS data, p.straordinario,
              c.name AS contrada, pp.vincitrice, pp.non_partecipa,
              f.id AS fantino_id, f.nome AS fantino_nome, f.soprannome AS fantino_soprannome,
              pp.proprietario_cavallo AS proprietario
         FROM palio_partecipazioni pp
         JOIN palii p ON p.id = pp.palio_id
         JOIN contrade c ON c.id = pp.contrada_id
         LEFT JOIN fantini f ON f.id = pp.fantino_id
        WHERE pp.cavallo_id = $1
        ORDER BY p.data_palio DESC, p.id DESC`,
      [id],
    );
  }

  /** Un altro cavallo con lo stesso nome (senza badare a maiuscole). */
  async duplicate(nome: string, exceptId: number | null): Promise<number | null> {
    const row = await this.db.queryOne<{ id: number }>(
      `SELECT id FROM cavalli
        WHERE lower(nome) = lower($1) AND ($2::bigint IS NULL OR id <> $2)
        LIMIT 1`,
      [nome, exceptId],
    );
    return row?.id ?? null;
  }

  /** Cavallo nuovo, inserito a mano (non viene da ilpalio.siena.it). */
  async create(nome: string): Promise<number> {
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO cavalli (source_id, nome, modificato_a_mano) VALUES ($1, $2, true) RETURNING id`,
      [`manuale-${randomUUID()}`, nome],
    );
    return row!.id;
  }

  async update(id: number, nome: string): Promise<void> {
    await this.db.execute('UPDATE cavalli SET nome = $2, modificato_a_mano = true WHERE id = $1', [id, nome]);
  }

  async addHistory(cavalloId: number, userId: number, userName: string, changes: PalioChangeDto[]): Promise<number> {
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO cavallo_modifica (cavallo_id, user_id, user_name, changes)
       VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
      [cavalloId, userId, userName, JSON.stringify(changes)],
    );
    return row!.id;
  }

  async history(cavalloId: number): Promise<HistoryRow[]> {
    return this.db.query<HistoryRow>(
      `SELECT id, user_name, created_at, changes
         FROM cavallo_modifica
        WHERE cavallo_id = $1
        ORDER BY id DESC`,
      [cavalloId],
    );
  }

  transaction<T>(fn: (model: ModelCavalliEditor) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new ModelCavalliEditor(tx)));
  }
}
