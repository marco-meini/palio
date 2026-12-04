import { badRequest } from '../http-error.js';
import type {
  PalioEditDto,
  PartecipazioneEditDto,
  PersonRefDto,
  ProvaEditDto,
  ProvaEditEntryDto,
} from './palii-dto.js';

const MAX_TEXT = 200;
const MAX_MANGINI = 30;

type Errors = Record<string, string>;
type Raw = Record<string, unknown>;

function obj(value: unknown): Raw {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {};
}

/** Testo normalizzato (spazi compattati), `null` se vuoto. */
function text(value: unknown, path: string, errors: Errors): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') {
    errors[path] = 'Testo non valido';
    return null;
  }
  const clean = value.trim().replace(/\s+/g, ' ');
  if (clean.length > MAX_TEXT) errors[path] = `Massimo ${MAX_TEXT} caratteri`;
  return clean || null;
}

/** Intero tra `min` e `max`, `null` se vuoto. */
function int(value: unknown, path: string, min: number, max: number, errors: Errors): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) {
    errors[path] = `Numero tra ${min} e ${max}`;
    return null;
  }
  return n;
}

function bool(value: unknown): boolean {
  return value === true;
}

/** Chi si sceglie dall'anagrafica, per il messaggio d'errore. */
const WHO = {
  fantino: 'un fantino',
  cavallo: 'un cavallo',
  capitano: 'un capitano',
  priore: 'un priore',
  barbaresco: 'un barbaresco',
  mangino: 'un mangino',
} as const;

function person(value: unknown, path: string, who: keyof typeof WHO, errors: Errors): PersonRefDto | null {
  if (value === null || value === undefined) return null;
  const id = obj(value)['id'];
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) {
    errors[path] = `Scegli ${WHO[who]} dall’elenco`;
    return null;
  }
  // il nome lo rimette il server, dall'anagrafica
  return { id, nome: '' };
}

function partecipazione(value: unknown, i: number, errors: Errors): PartecipazioneEditDto {
  const raw = obj(value);
  const p = (field: string) => `contrade.${i}.${field}`;
  const contradaId = int(raw['contradaId'], p('contradaId'), 1, 99, errors) ?? 0;
  if (!contradaId) errors[p('contradaId')] ??= 'Contrada obbligatoria';
  const nonPartecipa = bool(raw['nonPartecipa']);
  const vincitrice = bool(raw['vincitrice']);
  if (vincitrice && nonPartecipa) errors[p('vincitrice')] = 'Una contrada che non corre non può vincere';

  const manginiRaw = raw['mangini'] ?? [];
  const mangini: PersonRefDto[] = [];
  if (!Array.isArray(manginiRaw) || manginiRaw.length > MAX_MANGINI) {
    errors[p('mangini')] = `Al massimo ${MAX_MANGINI} mangini`;
  } else {
    manginiRaw.forEach((m, j) => {
      const mangino = person(m, `${p('mangini')}.${j}`, 'mangino', errors);
      if (mangino && !mangini.some((x) => x.id === mangino.id)) mangini.push(mangino);
    });
  }

  const race = {
    canape: int(raw['canape'], p('canape'), 1, 10, errors),
    ordineAssegnazione: int(raw['ordineAssegnazione'], p('ordineAssegnazione'), 1, 10, errors),
    orecchio: int(raw['orecchio'], p('orecchio'), 1, 999, errors),
    coscia: int(raw['coscia'], p('coscia'), 1, 999, errors),
    cavallo: person(raw['cavallo'], p('cavallo'), 'cavallo', errors),
    proprietarioCavallo: text(raw['proprietarioCavallo'], p('proprietarioCavallo'), errors),
    cavalloPresoDa: text(raw['cavalloPresoDa'], p('cavalloPresoDa'), errors),
    fantino: person(raw['fantino'], p('fantino'), 'fantino', errors),
    ordineArrivo: int(raw['ordineArrivo'], p('ordineArrivo'), 1, 10, errors),
    giroCaduta: int(raw['giroCaduta'], p('giroCaduta'), 1, 3, errors),
  };
  // chi non corre non ha canape, cavallo, fantino né arrivo (come nell'import)
  const cleared = nonPartecipa
    ? Object.fromEntries(Object.keys(race).map((k) => [k, null]))
    : race;

  return {
    contradaId,
    vincitrice,
    nonPartecipa,
    ordine: int(raw['ordine'], p('ordine'), 1, 10, errors),
    estratta: bool(raw['estratta']),
    estrattaDaId: int(raw['estrattaDaId'], p('estrattaDaId'), 1, 99, errors),
    ...(cleared as typeof race),
    capitano: person(raw['capitano'], p('capitano'), 'capitano', errors),
    priore: person(raw['priore'], p('priore'), 'priore', errors),
    barbaresco: person(raw['barbaresco'], p('barbaresco'), 'barbaresco', errors),
    mangini,
  };
}

function prova(value: unknown, i: number, errors: Errors): ProvaEditDto {
  const raw = obj(value);
  const numero = int(raw['numero'], `prove.${i}.numero`, 1, 6, errors) ?? 0;
  if (!numero) errors[`prove.${i}.numero`] ??= 'Prova non valida';
  const entriesRaw = Array.isArray(raw['entries']) ? raw['entries'] : [];
  const entries: ProvaEditEntryDto[] = entriesRaw.map((e, j) => {
    const r = obj(e);
    const p = (field: string) => `prove.${i}.entries.${j}.${field}`;
    const nonPartecipa = bool(r['nonPartecipa']);
    const canape = int(r['canape'], p('canape'), 1, 10, errors);
    const fantino = person(r['fantino'], p('fantino'), 'fantino', errors);
    return {
      contradaId: int(r['contradaId'], p('contradaId'), 1, 99, errors) ?? 0,
      nonPartecipa,
      canape: nonPartecipa ? null : canape,
      fantino: nonPartecipa ? null : fantino,
    };
  });
  const seen = new Set<number>();
  entries.forEach((e, j) => {
    if (seen.has(e.contradaId)) errors[`prove.${i}.entries.${j}.contradaId`] = 'Contrada ripetuta';
    seen.add(e.contradaId);
  });
  noRepeats(
    entries.map((e) => e.fantino),
    (j) => `prove.${i}.entries.${j}.fantino`,
    'Fantino già scelto per un’altra contrada',
    errors,
  );
  return { numero, entries };
}

/** Lo stesso fantino o cavallo non può stare con due contrade (nel Palio o nella stessa prova). */
function noRepeats(people: (PersonRefDto | null)[], path: (i: number) => string, message: string, errors: Errors) {
  const seen = new Set<number>();
  people.forEach((p, i) => {
    if (!p) return;
    if (seen.has(p.id)) errors[path(i)] ??= message;
    seen.add(p.id);
  });
}

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** Valida e normalizza la scheda di un Palio; `400` con il dettaglio per campo. */
export function parsePalioEdit(body: unknown): PalioEditDto {
  const raw = obj(body);
  const errors: Errors = {};

  const date = raw['date'];
  if (!isDate(date)) errors['date'] = 'Data non valida';
  const pittore = text(raw['pittore'], 'pittore', errors);

  const contradeRaw = Array.isArray(raw['contrade']) ? raw['contrade'] : [];
  if (contradeRaw.length > 17) errors['contrade'] = 'Al massimo 17 contrade';
  const contrade = contradeRaw.slice(0, 17).map((c, i) => partecipazione(c, i, errors));
  const ids = new Set<number>();
  contrade.forEach((c, i) => {
    if (ids.has(c.contradaId)) errors[`contrade.${i}.contradaId`] = 'Contrada ripetuta';
    ids.add(c.contradaId);
  });
  noRepeats(
    contrade.map((c) => c.fantino),
    (i) => `contrade.${i}.fantino`,
    'Fantino già scelto per un’altra contrada',
    errors,
  );
  noRepeats(
    contrade.map((c) => c.cavallo),
    (i) => `contrade.${i}.cavallo`,
    'Cavallo già scelto per un’altra contrada',
    errors,
  );
  if (contrade.filter((c) => c.vincitrice).length > 1) errors['contrade'] = 'Una sola contrada può vincere';

  const proveRaw = Array.isArray(raw['prove']) ? raw['prove'] : [];
  const prove = proveRaw.slice(0, 6).map((p, i) => prova(p, i, errors));
  const numeri = new Set<number>();
  prove.forEach((p, i) => {
    if (numeri.has(p.numero)) errors[`prove.${i}.numero`] = 'Prova ripetuta';
    numeri.add(p.numero);
  });

  const revision = raw['revision'];
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0) {
    errors['revision'] = 'Versione non valida';
  }

  if (Object.keys(errors).length > 0) throw badRequest('Dati non validi', errors);
  return {
    date: date as string,
    straordinario: bool(raw['straordinario']),
    pittore,
    contrade,
    prove: prove.sort((a, b) => a.numero - b.numero),
    revision: revision as number,
  };
}
