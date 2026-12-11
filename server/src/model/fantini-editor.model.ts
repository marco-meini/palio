import { randomUUID } from 'node:crypto';
import type { Db } from '../lib/db.js';
import type { PalioChangeDto } from '../lib/palii/palii-dto.js';
import { escapeLike } from './palii-archive.model.js';
import type { HistoryRow } from './palii-editor.model.js';

export interface FantinoSummaryRow {
  id: number;
  nome: string;
  soprannome: string | null;
  palii: number;
  vittorie: number;
  first_year: number | null;
  last_year: number | null;
}

export interface FantinoRow extends FantinoSummaryRow {
  modificato_a_mano: boolean;
  revision: number;
}

export interface FantinoPalioRow {
  palio_id: number;
  data: string;
  straordinario: boolean;
  contrada: string;
  vincitrice: boolean;
  non_partecipa: boolean;
  cavallo: string | null;
}

/** Palii corsi, vittorie e anni del fantino `f` (sottoquery laterale). */
const STATS = `
  LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE NOT pp.non_partecipa)::int AS palii,
           count(*) FILTER (WHERE pp.vincitrice)::int AS vittorie,
           extract(year FROM min(p.data_palio))::int AS first_year,
           extract(year FROM max(p.data_palio))::int AS last_year
      FROM palio_partecipazioni pp
      JOIN palii p ON p.id = pp.palio_id
     WHERE pp.fantino_id = f.id
  ) s ON true`;

const COLUMNS = 'f.id, f.nome, f.soprannome, s.palii, s.vittorie, s.first_year, s.last_year';

/** Anagrafica dei fantini: elenco, scheda, creazione e modifica con storico. */
export class ModelFantiniEditor {
  constructor(private readonly db: Db) {}

  async list(q: string | undefined, limit: number, offset: number, winners = false): Promise<{ rows: FantinoSummaryRow[]; total: number }> {
    const rows = await this.db.query<FantinoSummaryRow & { total: number }>(
      `SELECT ${COLUMNS}, count(*) OVER () AS total
         FROM fantini f
         ${STATS}
        WHERE ($1::text IS NULL OR f.nome ILIKE $1 OR f.soprannome ILIKE $1)
          AND (NOT $4::boolean OR s.vittorie > 0)
        ORDER BY s.last_year DESC NULLS LAST, coalesce(f.soprannome, f.nome), f.id
        LIMIT $2 OFFSET $3`,
      [q ? `%${escapeLike(q)}%` : null, limit, offset, winners],
    );
    return { rows, total: rows[0]?.total ?? 0 };
  }

  async get(id: number, lock = false): Promise<FantinoRow | null> {
    if (lock) await this.db.query('SELECT id FROM fantini WHERE id = $1 FOR UPDATE', [id]);
    return this.db.queryOne<FantinoRow>(
      `SELECT ${COLUMNS}, f.modificato_a_mano,
              coalesce((SELECT max(m.id) FROM fantino_modifica m WHERE m.fantino_id = f.id), 0) AS revision
         FROM fantini f
         ${STATS}
        WHERE f.id = $1`,
      [id],
    );
  }

  async palii(id: number): Promise<FantinoPalioRow[]> {
    return this.db.query<FantinoPalioRow>(
      `SELECT p.id AS palio_id, to_char(p.data_palio, 'YYYY-MM-DD') AS data, p.straordinario,
              c.name AS contrada, pp.vincitrice, pp.non_partecipa, ca.nome AS cavallo
         FROM palio_partecipazioni pp
         JOIN palii p ON p.id = pp.palio_id
         JOIN contrade c ON c.id = pp.contrada_id
         LEFT JOIN cavalli ca ON ca.id = pp.cavallo_id
        WHERE pp.fantino_id = $1
        ORDER BY p.data_palio DESC, p.id DESC`,
      [id],
    );
  }

  /** Un altro fantino con lo stesso nome e soprannome (senza badare a maiuscole). */
  async duplicate(nome: string, soprannome: string | null, exceptId: number | null): Promise<number | null> {
    const row = await this.db.queryOne<{ id: number }>(
      `SELECT id FROM fantini
        WHERE lower(nome) = lower($1)
          AND lower(coalesce(soprannome, '')) = lower(coalesce($2, ''))
          AND ($3::bigint IS NULL OR id <> $3)
        LIMIT 1`,
      [nome, soprannome, exceptId],
    );
    return row?.id ?? null;
  }

  /** Fantino nuovo, inserito a mano (non viene da ilpalio.siena.it). */
  async create(nome: string, soprannome: string | null): Promise<number> {
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO fantini (source_id, nome, soprannome, modificato_a_mano)
       VALUES ($1, $2, $3, true) RETURNING id`,
      [`manuale-${randomUUID()}`, nome, soprannome],
    );
    return row!.id;
  }

  async update(id: number, nome: string, soprannome: string | null): Promise<void> {
    await this.db.execute(
      'UPDATE fantini SET nome = $2, soprannome = $3, modificato_a_mano = true WHERE id = $1',
      [id, nome, soprannome],
    );
  }

  async addHistory(fantinoId: number, userId: number, userName: string, changes: PalioChangeDto[]): Promise<number> {
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO fantino_modifica (fantino_id, user_id, user_name, changes)
       VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
      [fantinoId, userId, userName, JSON.stringify(changes)],
    );
    return row!.id;
  }

  async history(fantinoId: number): Promise<HistoryRow[]> {
    return this.db.query<HistoryRow>(
      `SELECT id, user_name, created_at, changes
         FROM fantino_modifica
        WHERE fantino_id = $1
        ORDER BY id DESC`,
      [fantinoId],
    );
  }

  transaction<T>(fn: (model: ModelFantiniEditor) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new ModelFantiniEditor(tx)));
  }
}
