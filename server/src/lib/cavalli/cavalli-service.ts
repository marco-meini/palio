import type { CavalloRow, CavalloSummaryRow, ModelCavalliEditor } from '../../model/cavalli-editor.model.js';
import { badRequest, conflict, notFound } from '../http-error.js';
import { palioName } from '../palii/palii-service.js';
import type {
  CavalliFilters,
  CavalliPageDto,
  CavalloDetailDto,
  CavalloHistoryDto,
  CavalloInputDto,
  CavalloSummaryDto,
} from './cavalli-dto.js';

export const CAVALLI_PAGE_SIZE = 50;
const MAX_TEXT = 200;

export interface Editor {
  id: number;
  name: string;
}

/** Valida il nome (obbligatorio); `revision` serve solo alla modifica. */
export function parseCavalloInput(body: unknown, requireRevision: boolean): CavalloInputDto {
  const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const value = raw['nome'];
  const nome = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (value !== undefined && value !== null && typeof value !== 'string') errors['nome'] = 'Testo non valido';
  else if (!nome) errors['nome'] = 'Il nome è obbligatorio';
  else if (nome.length > MAX_TEXT) errors['nome'] = `Al massimo ${MAX_TEXT} caratteri`;
  const revision = raw['revision'];
  if (requireRevision && (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0)) {
    errors['revision'] = 'Versione non valida';
  }
  if (Object.keys(errors).length > 0) throw badRequest('Dati non validi', errors);
  return requireRevision ? { nome, revision: revision as number } : { nome };
}

function toSummary(row: CavalloSummaryRow): CavalloSummaryDto {
  return {
    id: row.id,
    nome: row.nome,
    palii: row.palii,
    vittorie: row.vittorie,
    firstYear: row.first_year,
    lastYear: row.last_year,
  };
}

/** Pagina Cavalli: elenco, scheda, creazione e correzione del nome (con storico). */
export class CavalliService {
  constructor(private readonly model: ModelCavalliEditor) {}

  async list(filters: CavalliFilters): Promise<CavalliPageDto> {
    const offset = (filters.page - 1) * CAVALLI_PAGE_SIZE;
    const { rows, total } = await this.model.list(filters.q, CAVALLI_PAGE_SIZE, offset, filters.winners ?? false);
    return { items: rows.map(toSummary), total, page: filters.page, pageSize: CAVALLI_PAGE_SIZE };
  }

  async get(id: number): Promise<CavalloDetailDto> {
    const row = await this.model.get(id);
    if (!row) throw notFound('Cavallo non trovato');
    return this.detail(row, this.model);
  }

  async history(id: number): Promise<CavalloHistoryDto[]> {
    const rows = await this.model.history(id);
    return rows.map((r) => ({ id: r.id, user: r.user_name, at: new Date(r.created_at).toISOString(), changes: r.changes }));
  }

  async create(input: CavalloInputDto, editor: Editor): Promise<CavalloDetailDto> {
    return this.model.transaction(async (model) => {
      await this.checkDuplicate(model, input.nome, null);
      const id = await model.create(input.nome);
      await model.addHistory(id, editor.id, editor.name, [{ field: 'Nome', before: null, after: input.nome }]);
      return this.detail((await model.get(id))!, model);
    });
  }

  async update(id: number, input: CavalloInputDto, editor: Editor): Promise<CavalloDetailDto> {
    return this.model.transaction(async (model) => {
      const before = await model.get(id, true);
      if (!before) throw notFound('Cavallo non trovato');
      if (before.revision !== input.revision) {
        throw conflict('Nel frattempo qualcun altro ha modificato questo cavallo: ricarica la pagina.');
      }
      if (before.nome === input.nome) return this.detail(before, model);
      await this.checkDuplicate(model, input.nome, id);
      await model.update(id, input.nome);
      await model.addHistory(id, editor.id, editor.name, [{ field: 'Nome', before: before.nome, after: input.nome }]);
      return this.detail((await model.get(id))!, model);
    });
  }

  private async checkDuplicate(model: ModelCavalliEditor, nome: string, exceptId: number | null) {
    if ((await model.duplicate(nome, exceptId)) !== null) throw conflict(`Esiste già un cavallo ${nome}.`);
  }

  private async detail(row: CavalloRow, model: ModelCavalliEditor): Promise<CavalloDetailDto> {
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
        fantino:
          p.fantino_id === null ? null : { id: p.fantino_id, nome: p.fantino_nome ?? '', soprannome: p.fantino_soprannome },
        proprietario: p.proprietario,
      })),
    };
  }
}
