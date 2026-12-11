import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseFantiniFilters } from '../src/controllers/fantini.controller.js';
import { CavalliService, parseCavalloInput } from '../src/lib/cavalli/cavalli-service.js';
import { getOrCreateCavallo, getOrCreateFantino } from '../src/lib/entities.js';
import { FantiniService, parseFantinoInput } from '../src/lib/fantini/fantini-service.js';
import { HttpError } from '../src/lib/http-error.js';
import type { CavalloRow, ModelCavalliEditor } from '../src/model/cavalli-editor.model.js';
import type { FantinoRow, ModelFantiniEditor } from '../src/model/fantini-editor.model.js';

const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;
const editor = { id: 3, name: 'Marco' };

describe('Fantini: validazione', () => {
  it('nome obbligatorio, spazi ripuliti, soprannome vuoto = null', () => {
    assert.deepEqual(parseFantinoInput({ nome: '  Andrea   Degortes ', soprannome: ' ' }, false), {
      nome: 'Andrea Degortes',
      soprannome: null,
    });
    assert.throws(() => parseFantinoInput({ nome: ' ', soprannome: 'Aceto' }, false), status(400));
    assert.throws(() => parseFantinoInput({ nome: 'Andrea Degortes' }, true), status(400));
    assert.equal(parseFantinoInput({ nome: 'A', revision: 4 }, true).revision, 4);
  });

  it('filtri dell\'elenco', () => {
    assert.deepEqual(parseFantiniFilters({}), { q: undefined, page: 1 });
    assert.deepEqual(parseFantiniFilters({ q: ' Aceto ', pagina: '2' }), { q: 'Aceto', page: 2 });
    assert.throws(() => parseFantiniFilters({ pagina: '0' }), status(400));
    assert.deepEqual(parseFantiniFilters({ vincitori: '1' }), { q: undefined, winners: true, page: 1 });
    assert.throws(() => parseFantiniFilters({ vincitori: 'si' }), status(400));
  });
});

function fakeModel(initial: Partial<FantinoRow> | null, duplicateId: number | null = null) {
  const writes = { created: [] as unknown[][], updated: [] as unknown[][], history: [] as unknown[][] };
  let current: FantinoRow | null = initial && {
    id: 1,
    nome: 'Andrea Degortes',
    soprannome: 'Aceto',
    palii: 57,
    vittorie: 14,
    first_year: 1964,
    last_year: 1996,
    modificato_a_mano: false,
    revision: 0,
    ...initial,
  };
  const model = {
    get: async (id: number) => (current && current.id === id ? current : null),
    palii: async () => [],
    duplicate: async () => duplicateId,
    create: async (nome: string, soprannome: string | null) => {
      writes.created.push([nome, soprannome]);
      current = { id: 9, nome, soprannome, palii: 0, vittorie: 0, first_year: null, last_year: null, modificato_a_mano: true, revision: 0 };
      return 9;
    },
    update: async (id: number, nome: string, soprannome: string | null) => {
      writes.updated.push([id, nome, soprannome]);
      current = { ...current!, nome, soprannome, modificato_a_mano: true };
    },
    addHistory: async (...args: unknown[]) => {
      writes.history.push(args);
      current = current && { ...current, revision: 7 };
      return 7;
    },
    transaction: async (fn: (m: unknown) => Promise<unknown>) => fn(model),
  };
  return { model: model as unknown as ModelFantiniEditor, writes };
}

describe('Fantini: salvataggio', () => {
  it('nuovo: creato a mano, con lo storico', async () => {
    const { model, writes } = fakeModel(null);
    const dto = await new FantiniService(model).create({ nome: 'Mario Rossi', soprannome: 'Il Rosso' }, editor);
    assert.deepEqual(writes.created, [['Mario Rossi', 'Il Rosso']]);
    assert.deepEqual(writes.history[0], [
      9,
      3,
      'Marco',
      [
        { field: 'Nome', before: null, after: 'Mario Rossi' },
        { field: 'Soprannome', before: null, after: 'Il Rosso' },
      ],
    ]);
    assert.equal(dto.modificatoAMano, true);
  });

  it('nuovo con nome e soprannome già presenti → 409', async () => {
    const { model, writes } = fakeModel(null, 1);
    await assert.rejects(
      new FantiniService(model).create({ nome: 'Andrea Degortes', soprannome: 'Aceto' }, editor),
      status(409),
    );
    assert.equal(writes.created.length, 0);
  });

  it('correzione: solo i campi cambiati, nuova versione', async () => {
    const { model, writes } = fakeModel({});
    const dto = await new FantiniService(model).update(
      1,
      { nome: 'Andrea Degortes', soprannome: 'Aceto II', revision: 0 },
      editor,
    );
    assert.deepEqual(writes.updated, [[1, 'Andrea Degortes', 'Aceto II']]);
    assert.deepEqual(writes.history[0]?.[3], [{ field: 'Soprannome', before: 'Aceto', after: 'Aceto II' }]);
    assert.equal(dto.revision, 7);
  });

  it('versione superata → 409; nessun cambiamento → niente scritture; inesistente → 404', async () => {
    const stale = fakeModel({ revision: 5 });
    await assert.rejects(
      new FantiniService(stale.model).update(1, { nome: 'X', soprannome: null, revision: 4 }, editor),
      status(409),
    );
    const same = fakeModel({});
    await new FantiniService(same.model).update(1, { nome: 'Andrea Degortes', soprannome: 'Aceto', revision: 0 }, editor);
    assert.equal(same.writes.updated.length + same.writes.history.length, 0);
    await assert.rejects(
      new FantiniService(same.model).update(2, { nome: 'X', soprannome: null, revision: 0 }, editor),
      status(404),
    );
  });
});

describe('Scraper: fantini corretti a mano', () => {
  const client = (row: Record<string, unknown>) => {
    const sql: string[] = [];
    return {
      sql,
      query: async (text: string) => {
        sql.push(text);
        return { rows: text.startsWith('SELECT') ? [row] : [] };
      },
    };
  };

  it('collegato al Palio senza riscriverne i dati', async () => {
    const c = client({ id: 5, nome: 'Andrea Degortes', modificato_a_mano: true });
    assert.equal(await getOrCreateFantino(c, { sourceId: 'x', nome: 'Degortes', soprannome: 'Aceto' }), 5);
    assert.equal(c.sql.some((s) => s.includes('UPDATE')), false);
  });

  it('gli altri si aggiornano come prima', async () => {
    const c = client({ id: 5, nome: 'Andrea Degortes', modificato_a_mano: false });
    await getOrCreateFantino(c, { sourceId: 'x', nome: 'Degortes', soprannome: 'Aceto' });
    assert.equal(c.sql.some((s) => s.includes('UPDATE')), true);
  });
});

describe('Cavalli', () => {
  it('validazione del nome', () => {
    assert.deepEqual(parseCavalloInput({ nome: '  Uberta  di  Mores ' }, false), { nome: 'Uberta di Mores' });
    assert.throws(() => parseCavalloInput({ nome: ' ' }, false), status(400));
    assert.throws(() => parseCavalloInput({ nome: 'Uberta' }, true), status(400));
  });

  function fakeCavalli(initial: Partial<CavalloRow> | null, duplicateId: number | null = null) {
    const writes = { created: [] as string[], updated: [] as unknown[][], history: [] as unknown[][] };
    let current: CavalloRow | null = initial && {
      id: 1, nome: 'Uberta', palii: 4, vittorie: 1, first_year: 1985, last_year: 1988,
      modificato_a_mano: false, revision: 0, ...initial,
    };
    const model = {
      get: async (id: number) => (current && current.id === id ? current : null),
      palii: async () => [],
      duplicate: async () => duplicateId,
      create: async (nome: string) => {
        writes.created.push(nome);
        current = { id: 9, nome, palii: 0, vittorie: 0, first_year: null, last_year: null, modificato_a_mano: true, revision: 0 };
        return 9;
      },
      update: async (id: number, nome: string) => {
        writes.updated.push([id, nome]);
        current = { ...current!, nome, modificato_a_mano: true };
      },
      addHistory: async (...args: unknown[]) => {
        writes.history.push(args);
        return 7;
      },
      transaction: async (fn: (m: unknown) => Promise<unknown>) => fn(model),
    };
    return { model: model as unknown as ModelCavalliEditor, writes };
  }

  it('nuovo, doppione, correzione con storico, versione superata', async () => {
    const nuovo = fakeCavalli(null);
    await new CavalliService(nuovo.model).create({ nome: 'Morosita Prima' }, editor);
    assert.deepEqual(nuovo.writes.created, ['Morosita Prima']);
    assert.deepEqual(nuovo.writes.history[0]?.[3], [{ field: 'Nome', before: null, after: 'Morosita Prima' }]);

    await assert.rejects(new CavalliService(fakeCavalli(null, 1).model).create({ nome: 'Uberta' }, editor), status(409));

    const edit = fakeCavalli({});
    await new CavalliService(edit.model).update(1, { nome: 'Uberta di Mores', revision: 0 }, editor);
    assert.deepEqual(edit.writes.history[0]?.[3], [{ field: 'Nome', before: 'Uberta', after: 'Uberta di Mores' }]);

    await assert.rejects(
      new CavalliService(fakeCavalli({ revision: 3 }).model).update(1, { nome: 'X', revision: 2 }, editor),
      status(409),
    );
  });

  it('scraper: il nome corretto a mano resta', async () => {
    const sql: string[] = [];
    const client = { query: async (text: string) => (sql.push(text), { rows: [{ id: 5 }] }) };
    assert.equal(await getOrCreateCavallo(client, { sourceId: 'x', nome: 'Uberta' }), 5);
    assert.match(sql[0]!, /WHEN cavalli\.modificato_a_mano THEN cavalli\.nome/);
  });
});
