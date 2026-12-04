import type { Db } from '../lib/db.js';
import type { PalioChangeDto } from '../lib/palii/palii-dto.js';
import { escapeLike } from './palii-archive.model.js';

/** Testata del Palio per la modifica. */
export interface PalioEditRow {
  id: number;
  data: string;
  straordinario: boolean;
  pittore_drappellone: string | null;
  revision: number;
}

export interface PartecipazioneEditRow {
  contrada_id: number;
  vincitrice: boolean;
  non_partecipa: boolean;
  canape: number | null;
  ordine: number | null;
  estratta: boolean;
  estratta_da_id: number | null;
  ordine_assegnazione: number | null;
  orecchio: number | null;
  coscia: number | null;
  cavallo_id: number | null;
  cavallo: string | null;
  proprietario_cavallo: string | null;
  cavallo_preso_da: string | null;
  fantino_id: number | null;
  fantino_nome: string | null;
  fantino_soprannome: string | null;
  ordine_arrivo: number | null;
  giro_caduta: number | null;
  capitano_id: number | null;
  capitano: string | null;
  priore_id: number | null;
  priore: string | null;
  barbaresco_id: number | null;
  barbaresco: string | null;
  mangini: { id: number; nome: string }[];
}

export interface ProvaEditRow {
  numero: number;
  contrada_id: number;
  canape: number | null;
  non_partecipa: boolean;
  fantino_id: number | null;
  fantino_nome: string | null;
  fantino_soprannome: string | null;
}

export interface PersonOptionRow {
  id: number;
  nome: string;
  soprannome: string | null;
  last_year: number | null;
}

export interface HistoryRow {
  id: number;
  user_name: string;
  created_at: Date;
  changes: PalioChangeDto[];
}

/** Una partecipazione da scrivere, con gli id già risolti. */
export interface PartecipazioneWrite {
  contradaId: number;
  vincitrice: boolean;
  nonPartecipa: boolean;
  canape: number | null;
  ordine: number | null;
  estratta: boolean;
  estrattaDaId: number | null;
  ordineAssegnazione: number | null;
  orecchio: number | null;
  coscia: number | null;
  cavalloId: number | null;
  proprietarioCavallo: string | null;
  cavalloPresoDa: string | null;
  fantinoId: number | null;
  ordineArrivo: number | null;
  giroCaduta: number | null;
  capitanoId: number | null;
  prioreId: number | null;
  barbarescoId: number | null;
  manginiIds: number[];
}

export interface ProvaWrite {
  numero: number;
  contradaId: number;
  canape: number | null;
  nonPartecipa: boolean;
  fantinoId: number | null;
}

/** Tabelle delle dirigenze (una persona per nome). */
export type DirigenzaTable = 'capitani' | 'priori' | 'barbareschi' | 'mangini';

export const DIRIGENZE: readonly DirigenzaTable[] = ['capitani', 'priori', 'barbareschi', 'mangini'];

/** Ultimo anno in cui la persona ha avuto quel ruolo (per ordinare la ricerca). */
const DIRIGENZA_YEARS: Record<DirigenzaTable, string> = {
  capitani: `SELECT extract(year FROM max(p.data_palio))::int
               FROM palio_partecipazioni pp JOIN palii p ON p.id = pp.palio_id WHERE pp.capitano_id = d.id`,
  priori: `SELECT extract(year FROM max(p.data_palio))::int
             FROM palio_partecipazioni pp JOIN palii p ON p.id = pp.palio_id WHERE pp.priore_id = d.id`,
  barbareschi: `SELECT extract(year FROM max(p.data_palio))::int
                  FROM palio_partecipazioni pp JOIN palii p ON p.id = pp.palio_id WHERE pp.barbaresco_id = d.id`,
  mangini: `SELECT extract(year FROM max(p.data_palio))::int
              FROM palio_partecipazione_mangini ppm
              JOIN palio_partecipazioni pp ON pp.id = ppm.partecipazione_id
              JOIN palii p ON p.id = pp.palio_id
             WHERE ppm.mangini_id = d.id`,
};

/** Lettura e scrittura dei dati di un Palio per la modifica (`palii.edit`). */
export class ModelPalioEditor {
  constructor(private readonly db: Db) {}

  /** Testata con l'ultima modifica; `lock` la blocca fino alla fine della transazione. */
  async palio(id: number, lock = false): Promise<PalioEditRow | null> {
    return this.db.queryOne<PalioEditRow>(
      `SELECT p.id, to_char(p.data_palio, 'YYYY-MM-DD') AS data, p.straordinario, p.pittore_drappellone,
              COALESCE((SELECT max(m.id) FROM palio_modifica m WHERE m.palio_id = p.id), 0) AS revision
         FROM palii p
        WHERE p.id = $1
        ${lock ? 'FOR UPDATE' : ''}`,
      [id],
    );
  }

  async partecipazioni(palioId: number): Promise<PartecipazioneEditRow[]> {
    return this.db.query<PartecipazioneEditRow>(
      `SELECT pp.contrada_id, pp.vincitrice, pp.non_partecipa, pp.canape, pp.ordine, pp.estratta,
              pp.estratta_da_id, pp.ordine_assegnazione, pp.orecchio, pp.coscia,
              pp.cavallo_id, ca.nome AS cavallo, pp.proprietario_cavallo, pp.cavallo_preso_da,
              pp.fantino_id, f.nome AS fantino_nome, f.soprannome AS fantino_soprannome,
              pp.ordine_arrivo, pp.giro_caduta,
              pp.capitano_id, cap.nome AS capitano, pp.priore_id, pri.nome AS priore,
              pp.barbaresco_id, bar.nome AS barbaresco,
              COALESCE((SELECT json_agg(json_build_object('id', m.id, 'nome', m.nome)
                                        ORDER BY ppm.ordine NULLS LAST, m.nome)
                          FROM palio_partecipazione_mangini ppm
                          JOIN mangini m ON m.id = ppm.mangini_id
                         WHERE ppm.partecipazione_id = pp.id), '[]'::json) AS mangini
         FROM palio_partecipazioni pp
         JOIN contrade c ON c.id = pp.contrada_id
         LEFT JOIN cavalli ca ON ca.id = pp.cavallo_id
         LEFT JOIN fantini f ON f.id = pp.fantino_id
         LEFT JOIN capitani cap ON cap.id = pp.capitano_id
         LEFT JOIN priori pri ON pri.id = pp.priore_id
         LEFT JOIN barbareschi bar ON bar.id = pp.barbaresco_id
        WHERE pp.palio_id = $1
        ORDER BY c.name`,
      [palioId],
    );
  }

  async prove(palioId: number): Promise<ProvaEditRow[]> {
    return this.db.query<ProvaEditRow>(
      `SELECT prv.numero, prv.contrada_id, prv.canape, prv.non_partecipa, prv.fantino_id,
              f.nome AS fantino_nome, f.soprannome AS fantino_soprannome
         FROM palio_prove prv
         JOIN contrade c ON c.id = prv.contrada_id
         LEFT JOIN fantini f ON f.id = prv.fantino_id
        WHERE prv.palio_id = $1
        ORDER BY prv.numero, c.name`,
      [palioId],
    );
  }

  async contrade(): Promise<{ id: number; name: string }[]> {
    return this.db.query<{ id: number; name: string }>('SELECT id, name FROM contrade ORDER BY name');
  }

  /** Fantini per nome o soprannome, i più recenti prima. */
  async searchFantini(q: string, limit: number): Promise<PersonOptionRow[]> {
    return this.db.query<PersonOptionRow>(
      `SELECT f.id, f.nome, f.soprannome,
              (SELECT extract(year FROM max(p.data_palio))::int
                 FROM palio_partecipazioni pp JOIN palii p ON p.id = pp.palio_id
                WHERE pp.fantino_id = f.id) AS last_year
         FROM fantini f
        WHERE f.nome ILIKE $1 OR f.soprannome ILIKE $1
        ORDER BY last_year DESC NULLS LAST, f.soprannome, f.nome
        LIMIT $2`,
      [`%${escapeLike(q)}%`, limit],
    );
  }

  async searchCavalli(q: string, limit: number): Promise<PersonOptionRow[]> {
    return this.db.query<PersonOptionRow>(
      `SELECT ca.id, ca.nome, NULL AS soprannome,
              (SELECT extract(year FROM max(p.data_palio))::int
                 FROM palio_partecipazioni pp JOIN palii p ON p.id = pp.palio_id
                WHERE pp.cavallo_id = ca.id) AS last_year
         FROM cavalli ca
        WHERE ca.nome ILIKE $1
        ORDER BY last_year DESC NULLS LAST, ca.nome
        LIMIT $2`,
      [`%${escapeLike(q)}%`, limit],
    );
  }

  /** Dirigenti (capitani, priori, barbareschi, mangini) per nome, i più recenti prima. */
  async searchDirigenti(table: DirigenzaTable, q: string, limit: number): Promise<PersonOptionRow[]> {
    const years = DIRIGENZA_YEARS[table];
    if (!years) throw new Error(`Tabella non ammessa: ${table}`);
    return this.db.query<PersonOptionRow>(
      `SELECT d.id, d.nome, NULL AS soprannome, (${years}) AS last_year
         FROM ${table} d
        WHERE d.nome ILIKE $1
        ORDER BY last_year DESC NULLS LAST, d.nome
        LIMIT $2`,
      [`%${escapeLike(q)}%`, limit],
    );
  }

  /** Nomi delle persone di un'anagrafica con questi id (quelle che non esistono mancano). */
  async names(
    table: 'fantini' | 'cavalli' | DirigenzaTable,
    ids: number[],
  ): Promise<Map<number, { nome: string; soprannome: string | null }>> {
    if (ids.length === 0) return new Map();
    if (table !== 'fantini' && table !== 'cavalli' && !DIRIGENZE.includes(table)) {
      throw new Error(`Tabella non ammessa: ${table}`);
    }
    const soprannome = table === 'fantini' ? 'soprannome' : 'NULL::text AS soprannome';
    const rows = await this.db.query<{ id: number; nome: string; soprannome: string | null }>(
      `SELECT id, nome, ${soprannome} FROM ${table} WHERE id = ANY($1::bigint[])`,
      [ids],
    );
    return new Map(rows.map((r) => [r.id, { nome: r.nome, soprannome: r.soprannome }]));
  }

  /** Capitano, priore, barbaresco o mangino per nome (creato se non c'è). */
  async dirigente(table: DirigenzaTable, nome: string): Promise<number> {
    if (!DIRIGENZE.includes(table)) throw new Error(`Tabella non ammessa: ${table}`);
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO ${table} (nome) VALUES ($1)
       ON CONFLICT (nome) DO UPDATE SET nome = EXCLUDED.nome
       RETURNING id`,
      [nome],
    );
    return row!.id;
  }

  async updatePalio(id: number, data: string, straordinario: boolean, pittore: string | null): Promise<void> {
    await this.db.execute(
      `UPDATE palii
          SET data_palio = $2::date, straordinario = $3, pittore_drappellone = $4, modificato_a_mano = true
        WHERE id = $1`,
      [id, data, straordinario, pittore],
    );
  }

  /** Sostituisce partecipazioni (con i mangini) e prove del Palio. */
  async replaceRows(palioId: number, contrade: PartecipazioneWrite[], prove: ProvaWrite[]): Promise<void> {
    await this.db.execute(
      `DELETE FROM palio_partecipazione_mangini
        WHERE partecipazione_id IN (SELECT id FROM palio_partecipazioni WHERE palio_id = $1)`,
      [palioId],
    );
    await this.db.execute('DELETE FROM palio_partecipazioni WHERE palio_id = $1', [palioId]);
    await this.db.execute('DELETE FROM palio_prove WHERE palio_id = $1', [palioId]);

    for (const c of contrade) {
      const row = await this.db.queryOne<{ id: number }>(
        `INSERT INTO palio_partecipazioni (
           palio_id, contrada_id, vincitrice, non_partecipa, canape,
           ordine, estratta, estratta_da_id,
           ordine_assegnazione, orecchio, coscia, proprietario_cavallo, cavallo_preso_da,
           ordine_arrivo, giro_caduta,
           cavallo_id, fantino_id, capitano_id, priore_id, barbaresco_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
         RETURNING id`,
        [
          palioId,
          c.contradaId,
          c.vincitrice,
          c.nonPartecipa,
          c.canape,
          c.ordine,
          c.estratta,
          c.estrattaDaId,
          c.ordineAssegnazione,
          c.orecchio,
          c.coscia,
          c.proprietarioCavallo,
          c.cavalloPresoDa,
          c.ordineArrivo,
          c.giroCaduta,
          c.cavalloId,
          c.fantinoId,
          c.capitanoId,
          c.prioreId,
          c.barbarescoId,
        ],
      );
      for (const [i, manginiId] of c.manginiIds.entries()) {
        await this.db.execute(
          `INSERT INTO palio_partecipazione_mangini (partecipazione_id, mangini_id, ordine)
           VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [row!.id, manginiId, i],
        );
      }
    }

    for (const p of prove) {
      await this.db.execute(
        `INSERT INTO palio_prove (palio_id, numero, contrada_id, canape, fantino_id, non_partecipa)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [palioId, p.numero, p.contradaId, p.canape, p.fantinoId, p.nonPartecipa],
      );
    }
  }

  async addHistory(palioId: number, userId: number, userName: string, changes: PalioChangeDto[]): Promise<number> {
    const row = await this.db.queryOne<{ id: number }>(
      `INSERT INTO palio_modifica (palio_id, user_id, user_name, changes)
       VALUES ($1, $2, $3, $4::jsonb) RETURNING id`,
      [palioId, userId, userName, JSON.stringify(changes)],
    );
    return row!.id;
  }

  async history(palioId: number): Promise<HistoryRow[]> {
    return this.db.query<HistoryRow>(
      `SELECT id, user_name, created_at, changes
         FROM palio_modifica
        WHERE palio_id = $1
        ORDER BY id DESC`,
      [palioId],
    );
  }

  transaction<T>(fn: (model: ModelPalioEditor) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(new ModelPalioEditor(tx)));
  }
}
