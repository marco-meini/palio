import type {
  ModelPalioEditor,
  PartecipazioneEditRow,
  PartecipazioneWrite,
  ProvaEditRow,
  ProvaWrite,
} from '../../model/palii-editor.model.js';
import { badRequest, conflict, notFound } from '../http-error.js';
import type {
  PalioChangeDto,
  PalioEditDto,
  PalioHistoryDto,
  PartecipazioneEditDto,
  PersonOptionDto,
  PersonRefDto,
} from './palii-dto.js';
import { PROVE } from './palii-service.js';

const SEARCH_LIMIT = 20;

/** Chi salva (per lo storico). */
export interface Editor {
  id: number;
  name: string;
}

type Names = Map<number, { nome: string; soprannome: string | null }>;

/**
 * Modifica dei dati di un Palio (`palii.edit`): scheda da modificare, salvataggio con storico dei
 * campi cambiati e blocco dello scraper, ricerca di fantini e cavalli in anagrafica.
 */
export class PaliiEditService {
  constructor(
    private readonly model: ModelPalioEditor,
    /** Ricalcolo della cuffia, quando cambiano vincitrice o data (dopo il commit). */
    private readonly recomputeCuffia: () => Promise<unknown> = async () => undefined,
    private readonly log: (message: string) => void = console.error,
  ) {}

  async get(id: number): Promise<PalioEditDto> {
    const dto = await load(this.model, id, false);
    if (!dto) throw notFound('Palio non trovato');
    return dto;
  }

  async save(id: number, input: PalioEditDto, editor: Editor): Promise<{ dto: PalioEditDto; changes: PalioChangeDto[] }> {
    const result = await this.model.transaction(async (model) => {
      const before = await load(model, id, true);
      if (!before) throw notFound('Palio non trovato');
      if (input.revision !== before.revision) {
        throw conflict('Nel frattempo qualcun altro ha modificato questo Palio: ricarica la pagina.');
      }

      const contrade = new Map((await model.contrade()).map((c) => [c.id, c.name]));
      checkContrade(input, contrade);
      const fantini = await resolvePeople(model, 'fantini', peopleOf(input, 'fantino'));
      const cavalli = await resolvePeople(model, 'cavalli', peopleOf(input, 'cavallo'));
      const after = withNames(input, fantini, cavalli);

      const changes = diff(flatten(before, contrade), flatten(after, contrade));
      if (changes.length === 0) return { dto: before, changes, recompute: false };

      await model.updatePalio(id, after.date, after.straordinario, after.pittore);
      const rows: PartecipazioneWrite[] = [];
      for (const c of after.contrade) {
        rows.push({
          ...c,
          cavalloId: c.cavallo?.id ?? null,
          fantinoId: c.fantino?.id ?? null,
          capitanoId: c.capitano ? await model.dirigente('capitani', c.capitano) : null,
          prioreId: c.priore ? await model.dirigente('priori', c.priore) : null,
          barbarescoId: c.barbaresco ? await model.dirigente('barbareschi', c.barbaresco) : null,
          manginiIds: await Promise.all(c.mangini.map((m) => model.dirigente('mangini', m))),
        });
      }
      const prove: ProvaWrite[] = [];
      for (const p of after.prove) {
        for (const e of p.entries) {
          prove.push({ numero: p.numero, ...e, fantinoId: e.fantino?.id ?? null });
        }
      }
      await model.replaceRows(id, rows, prove);
      const revision = await model.addHistory(id, editor.id, editor.name, changes);

      const recompute =
        before.date !== after.date ||
        before.straordinario !== after.straordinario ||
        winnerOf(before) !== winnerOf(after);
      return { dto: { ...after, revision }, changes, recompute };
    });

    if (result.recompute) {
      // fuori dalla transazione, come dopo un import: se fallisce il Palio resta salvato
      try {
        await this.recomputeCuffia();
      } catch (error) {
        this.log(`Ricalcolo cuffia non riuscito: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return { dto: result.dto, changes: result.changes };
  }

  async history(id: number): Promise<PalioHistoryDto[]> {
    const rows = await this.model.history(id);
    return rows.map((r) => ({
      id: r.id,
      user: r.user_name,
      at: new Date(r.created_at).toISOString(),
      changes: r.changes,
    }));
  }

  async search(kind: 'fantini' | 'cavalli', q: string): Promise<PersonOptionDto[]> {
    const rows =
      kind === 'fantini'
        ? await this.model.searchFantini(q, SEARCH_LIMIT)
        : await this.model.searchCavalli(q, SEARCH_LIMIT);
    return rows.map((r) => ({ id: r.id, nome: r.nome, soprannome: r.soprannome, lastYear: r.last_year }));
  }
}

/* ---------- lettura ---------- */

async function load(model: ModelPalioEditor, id: number, lock: boolean): Promise<PalioEditDto | null> {
  const palio = await model.palio(id, lock);
  if (!palio) return null;
  const [contrade, prove] = await Promise.all([model.partecipazioni(id), model.prove(id)]);
  return {
    date: palio.data,
    straordinario: palio.straordinario,
    pittore: palio.pittore_drappellone,
    contrade: contrade.map(toEdit),
    prove: groupProve(prove),
    revision: palio.revision,
  };
}

function ref(id: number | null, nome: string | null, soprannome?: string | null): PersonRefDto | null {
  if (id === null) return null;
  return soprannome === undefined ? { id, nome: nome ?? '' } : { id, nome: nome ?? '', soprannome };
}

function toEdit(r: PartecipazioneEditRow): PartecipazioneEditDto {
  return {
    contradaId: r.contrada_id,
    vincitrice: r.vincitrice,
    nonPartecipa: r.non_partecipa,
    canape: r.canape,
    ordine: r.ordine,
    estratta: r.estratta,
    estrattaDaId: r.estratta_da_id,
    ordineAssegnazione: r.ordine_assegnazione,
    orecchio: r.orecchio,
    coscia: r.coscia,
    cavallo: ref(r.cavallo_id, r.cavallo),
    proprietarioCavallo: r.proprietario_cavallo,
    cavalloPresoDa: r.cavallo_preso_da,
    fantino: ref(r.fantino_id, r.fantino_nome, r.fantino_soprannome),
    ordineArrivo: r.ordine_arrivo,
    giroCaduta: r.giro_caduta,
    capitano: r.capitano,
    priore: r.priore,
    barbaresco: r.barbaresco,
    mangini: r.mangini ?? [],
  };
}

function groupProve(rows: ProvaEditRow[]): PalioEditDto['prove'] {
  const byNumero = new Map<number, PalioEditDto['prove'][number]>();
  for (const r of rows) {
    let prova = byNumero.get(r.numero);
    if (!prova) byNumero.set(r.numero, (prova = { numero: r.numero, entries: [] }));
    prova.entries.push({
      contradaId: r.contrada_id,
      canape: r.canape,
      nonPartecipa: r.non_partecipa,
      fantino: ref(r.fantino_id, r.fantino_nome, r.fantino_soprannome),
    });
  }
  return [...byNumero.values()].sort((a, b) => a.numero - b.numero);
}

/* ---------- controlli e anagrafiche ---------- */

function checkContrade(input: PalioEditDto, contrade: Map<number, string>): void {
  const errors: Record<string, string> = {};
  input.contrade.forEach((c, i) => {
    if (!contrade.has(c.contradaId)) errors[`contrade.${i}.contradaId`] = 'Contrada sconosciuta';
    if (c.estrattaDaId !== null && !contrade.has(c.estrattaDaId)) {
      errors[`contrade.${i}.estrattaDaId`] = 'Contrada sconosciuta';
    }
  });
  input.prove.forEach((p, i) =>
    p.entries.forEach((e, j) => {
      if (!contrade.has(e.contradaId)) errors[`prove.${i}.entries.${j}.contradaId`] = 'Contrada sconosciuta';
    }),
  );
  if (Object.keys(errors).length > 0) throw badRequest('Dati non validi', errors);
}

function peopleOf(input: PalioEditDto, kind: 'fantino' | 'cavallo'): PersonRefDto[] {
  const people = input.contrade.map((c) => c[kind]);
  if (kind === 'fantino') people.push(...input.prove.flatMap((p) => p.entries.map((e) => e.fantino)));
  return people.filter((p): p is PersonRefDto => p !== null);
}

/** Fantini o cavalli della scheda: devono esistere in anagrafica (non se ne creano dalla modifica). */
async function resolvePeople(model: ModelPalioEditor, table: 'fantini' | 'cavalli', people: PersonRefDto[]) {
  const ids = [...new Set(people.map((p) => p.id))];
  const names = await model.names(table, ids);
  if (ids.some((id) => !names.has(id))) {
    throw badRequest(table === 'fantini' ? 'Fantino non trovato' : 'Cavallo non trovato');
  }
  return names;
}

/** La scheda con i nomi presi dall'anagrafica (il client potrebbe mandarne di vecchi). */
function withNames(input: PalioEditDto, fantini: Names, cavalli: Names): PalioEditDto {
  const fix = (p: PersonRefDto | null, names: Names, soprannome: boolean): PersonRefDto | null => {
    if (!p) return null;
    const n = names.get(p.id)!;
    return soprannome ? { id: p.id, nome: n.nome, soprannome: n.soprannome } : { id: p.id, nome: n.nome };
  };
  return {
    ...input,
    contrade: input.contrade.map((c) => ({
      ...c,
      fantino: fix(c.fantino, fantini, true),
      cavallo: fix(c.cavallo, cavalli, false),
    })),
    prove: input.prove.map((p) => ({
      ...p,
      entries: p.entries.map((e) => ({ ...e, fantino: fix(e.fantino, fantini, true) })),
    })),
  };
}

function winnerOf(dto: PalioEditDto): number | null {
  return dto.contrade.find((c) => c.vincitrice)?.contradaId ?? null;
}

/* ---------- differenze per lo storico ---------- */

const yes = (value: boolean) => (value ? 'sì' : null);
const num = (value: number | null) => (value === null ? null : String(value));
const canape = (value: number | null) => (value === 10 ? 'Rincorsa' : num(value));
const fantino = (p: PersonRefDto | null) => (p ? p.soprannome || p.nome : null);
const cavallo = (p: PersonRefDto | null) => (p ? p.nome : null);

/** La scheda come elenco di campi leggibili («Onda · Fantino» → «Aceto»), senza i vuoti. */
export function flatten(dto: PalioEditDto, contrade: Map<number, string>): Map<string, string> {
  const out = new Map<string, string>();
  const put = (field: string, value: string | null) => {
    if (value !== null && value !== '') out.set(field, value);
  };
  const name = (id: number | null) => (id === null ? null : (contrade.get(id) ?? `#${id}`));

  put('Data', dto.date);
  put('Straordinario', yes(dto.straordinario));
  put('Pittore del drappellone', dto.pittore);
  for (const c of dto.contrade) {
    const f = (label: string) => `${name(c.contradaId)} · ${label}`;
    put(f('Corre'), c.nonPartecipa ? 'no' : 'sì');
    put(f('Vincitrice'), yes(c.vincitrice));
    put(f('Canape'), canape(c.canape));
    put(f('Fantino'), fantino(c.fantino));
    put(f('Cavallo'), cavallo(c.cavallo));
    put(f('Arrivo'), num(c.ordineArrivo));
    put(f('Caduta (giro)'), num(c.giroCaduta));
    put(f('Estrazione (trifore)'), num(c.ordine));
    put(f('Estratta'), yes(c.estratta));
    put(f('Estratta da'), name(c.estrattaDaId));
    put(f('Assegnazione cavallo'), num(c.ordineAssegnazione));
    put(f('Orecchio'), num(c.orecchio));
    put(f('Coscia'), num(c.coscia));
    put(f('Proprietario del cavallo'), c.proprietarioCavallo);
    put(f('Cavallo preso da'), c.cavalloPresoDa);
    put(f('Capitano'), c.capitano);
    put(f('Priore'), c.priore);
    put(f('Barbaresco'), c.barbaresco);
    put(f('Mangini'), c.mangini.join(', '));
  }
  for (const p of dto.prove) {
    const prova = PROVE[p.numero - 1] ?? `Prova ${p.numero}`;
    for (const e of p.entries) {
      const f = (label: string) => `${prova} · ${name(e.contradaId)} · ${label}`;
      put(f('Canape'), e.nonPartecipa ? 'N.P.' : (canape(e.canape) ?? '—'));
      put(f('Fantino'), fantino(e.fantino));
    }
  }
  return out;
}

/** Campi cambiati, nell'ordine della scheda (prima i nuovi valori, poi i campi tolti). */
export function diff(before: Map<string, string>, after: Map<string, string>): PalioChangeDto[] {
  const changes: PalioChangeDto[] = [];
  for (const [field, value] of after) {
    const old = before.get(field) ?? null;
    if (old !== value) changes.push({ field, before: old, after: value });
  }
  for (const [field, value] of before) {
    if (!after.has(field)) changes.push({ field, before: value, after: null });
  }
  return changes;
}
