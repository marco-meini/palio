import type { FantinoRow, FantinoSummaryRow, ModelFantiniEditor } from '../../model/fantini-editor.model.js';
import { badRequest, conflict, notFound } from '../http-error.js';
import type { PalioChangeDto } from '../palii/palii-dto.js';
import { palioName } from '../palii/palii-service.js';
import type {
  FantiniFilters,
  FantiniPageDto,
  FantinoDetailDto,
  FantinoHistoryDto,
  FantinoInputDto,
  FantinoSummaryDto,
} from './fantini-dto.js';

export const FANTINI_PAGE_SIZE = 50;
const MAX_TEXT = 200;

export interface Editor {
  id: number;
  name: string;
}

/** Valida nome (obbligatorio) e soprannome; `revision` serve solo alla modifica. */
export function parseFantinoInput(body: unknown, requireRevision: boolean): FantinoInputDto {
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const text = (field: string): string | null => {
    const value = raw[field];
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string') {
      errors[field] = 'Testo non valido';
      return null;
    }
    const clean = value.replace(/\s+/g, ' ').trim();
    if (clean.length > MAX_TEXT) errors[field] = `Al massimo ${MAX_TEXT} caratteri`;
    return clean || null;
  };
  const nome = text('nome');
  if (!nome) errors['nome'] ??= 'Il nome è obbligatorio';
  const soprannome = text('soprannome');
  const revision = raw['revision'];
  if (requireRevision && (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0)) {
    errors['revision'] = 'Versione non valida';
  }
  if (Object.keys(errors).length > 0) throw badRequest('Dati non validi', errors);
  return requireRevision ? { nome: nome!, soprannome, revision: revision as number } : { nome: nome!, soprannome };
}

function toSummary(row: FantinoSummaryRow): FantinoSummaryDto {
  return {
    id: row.id,
    nome: row.nome,
    soprannome: row.soprannome,
    palii: row.palii,
    vittorie: row.vittorie,
    firstYear: row.first_year,
    lastYear: row.last_year,
  };
}

/** Campi cambiati, per lo storico. */
function changesOf(before: { nome: string; soprannome: string | null } | null, after: FantinoInputDto): PalioChangeDto[] {
  const fields: [string, 'nome' | 'soprannome'][] = [
    ['Nome', 'nome'],
    ['Soprannome', 'soprannome'],
  ];
  return fields.flatMap(([label, key]) => {
    const was = before ? before[key] : null;
    const now = after[key];
    return was === now ? [] : [{ field: label, before: was, after: now }];
  });
}

/** Pagina Fantini: elenco, scheda, creazione e correzione (con storico). */
export class FantiniService {
  constructor(private readonly model: ModelFantiniEditor) {}

  async list(filters: FantiniFilters): Promise<FantiniPageDto> {
    const offset = (filters.page - 1) * FANTINI_PAGE_SIZE;
    const { rows, total } = await this.model.list(filters.q, FANTINI_PAGE_SIZE, offset, filters.winners ?? false);
    return { items: rows.map(toSummary), total, page: filters.page, pageSize: FANTINI_PAGE_SIZE };
  }

  async get(id: number): Promise<FantinoDetailDto> {
    const row = await this.model.get(id);
    if (!row) throw notFound('Fantino non trovato');
    return this.detail(row, this.model);
  }

  async history(id: number): Promise<FantinoHistoryDto[]> {
    const rows = await this.model.history(id);
    return rows.map((r) => ({ id: r.id, user: r.user_name, at: new Date(r.created_at).toISOString(), changes: r.changes }));
  }

  async create(input: FantinoInputDto, editor: Editor): Promise<FantinoDetailDto> {
    return this.model.transaction(async (model) => {
      await this.checkDuplicate(model, input, null);
      const id = await model.create(input.nome, input.soprannome);
      await model.addHistory(id, editor.id, editor.name, changesOf(null, input));
      return this.detail((await model.get(id))!, model);
    });
  }

  async update(id: number, input: FantinoInputDto, editor: Editor): Promise<FantinoDetailDto> {
    return this.model.transaction(async (model) => {
      const before = await model.get(id, true);
      if (!before) throw notFound('Fantino non trovato');
      if (before.revision !== input.revision) {
        throw conflict('Nel frattempo qualcun altro ha modificato questo fantino: ricarica la pagina.');
      }
      const changes = changesOf(before, input);
      if (changes.length === 0) return this.detail(before, model);
      await this.checkDuplicate(model, input, id);
      await model.update(id, input.nome, input.soprannome);
      await model.addHistory(id, editor.id, editor.name, changes);
      return this.detail((await model.get(id))!, model);
    });
  }

  private async checkDuplicate(model: ModelFantiniEditor, input: FantinoInputDto, exceptId: number | null) {
    if ((await model.duplicate(input.nome, input.soprannome, exceptId)) !== null) {
      throw conflict(
        input.soprannome
          ? `Esiste già un fantino ${input.nome} detto ${input.soprannome}.`
          : `Esiste già un fantino ${input.nome} senza soprannome.`,
      );
    }
  }

  private async detail(row: FantinoRow, model: ModelFantiniEditor): Promise<FantinoDetailDto> {
    const palii = await model.palii(row.id);
    return {
      ...toSummary(row),
      modificatoAMano: row.modificato_a_mano,
      revision: row.revision,
      corsi: palii.map((p) => ({
        palioId: p.palio_id,
        date: p.data,
        name: palioName(p.data, p.straordinario),
        contrada: p.contrada,
        vincitrice: p.vincitrice,
        nonPartecipa: p.non_partecipa,
        cavallo: p.cavallo,
      })),
    };
  }
}
