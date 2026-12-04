import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HttpError } from '../src/lib/http-error.js';
import type { PalioEditDto, PartecipazioneEditDto } from '../src/lib/palii/palii-dto.js';
import { diff, flatten, PaliiEditService } from '../src/lib/palii/palii-edit-service.js';
import { parsePalioEdit } from '../src/lib/palii/palii-edit-validation.js';
import { parseNome } from '../src/controllers/palii.controller.js';
import { findManuallyEditedPalio } from '../src/lib/palio-same-date.js';
import type {
  ModelPalioEditor,
  PartecipazioneEditRow,
  PartecipazioneWrite,
  ProvaWrite,
} from '../src/model/palii-editor.model.js';

const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;

const ONDA = 12;
const TORRE = 16;
const CONTRADE = [
  { id: ONDA, name: 'Onda' },
  { id: TORRE, name: 'Torre' },
];

const partecipazione = (over: Partial<PartecipazioneEditDto> = {}): PartecipazioneEditDto => ({
  contradaId: ONDA,
  vincitrice: false,
  nonPartecipa: false,
  canape: null,
  ordine: null,
  estratta: false,
  estrattaDaId: null,
  ordineAssegnazione: null,
  orecchio: null,
  coscia: null,
  cavallo: null,
  proprietarioCavallo: null,
  cavalloPresoDa: null,
  fantino: null,
  ordineArrivo: null,
  giroCaduta: null,
  capitano: null,
  priore: null,
  barbaresco: null,
  mangini: [],
  ...over,
});

const palio = (over: Partial<PalioEditDto> = {}): PalioEditDto => ({
  date: '1990-08-16',
  straordinario: false,
  pittore: null,
  contrade: [],
  prove: [],
  revision: 0,
  ...over,
});

describe('Modifica Palio: validazione', () => {
  it('normalizza testi e numeri; chi non corre perde canape, fantino e cavallo', () => {
    const dto = parsePalioEdit({
      ...palio(),
      pittore: '  Un   pittore ',
      contrade: [
        {
          ...partecipazione(),
          canape: '4',
          capitano: { id: 8, nome: 'Mario Rossi' },
          mangini: [{ id: 1, nome: 'A' }, { id: 1, nome: 'A' }, { id: 2, nome: 'B' }],
        },
        {
          ...partecipazione({ contradaId: TORRE }),
          nonPartecipa: true,
          canape: 3,
          fantino: { id: 5, nome: 'x' },
        },
      ],
    });
    assert.equal(dto.pittore, 'Un pittore');
    assert.equal(dto.contrade[0]?.canape, 4);
    assert.deepEqual(dto.contrade[0]?.capitano, { id: 8, nome: '' });
    assert.deepEqual(
      dto.contrade[0]?.mangini.map((m) => m.id),
      [1, 2],
    );
    assert.equal(dto.contrade[1]?.canape, null);
    assert.equal(dto.contrade[1]?.fantino, null);
  });

  it('errori per campo', () => {
    const errors = (body: unknown) => {
      try {
        parsePalioEdit(body);
        return {};
      } catch (e) {
        assert.ok(status(400)(e));
        return (e as HttpError & { errors: Record<string, string> }).errors;
      }
    };
    assert.ok(errors(palio({ date: '1990-02-30' }))['date']);
    assert.ok(errors({ ...palio(), revision: undefined })['revision']);
    assert.ok(errors(palio({ contrade: [partecipazione(), partecipazione()] }))['contrade.1.contradaId']);
    assert.ok(
      errors(
        palio({
          contrade: [partecipazione({ vincitrice: true }), partecipazione({ contradaId: TORRE, vincitrice: true })],
        }),
      )['contrade'],
    );
    assert.ok(errors(palio({ contrade: [partecipazione({ canape: 11 })] }))['contrade.0.canape']);
    assert.ok(errors(palio({ contrade: [partecipazione({ giroCaduta: 4 })] }))['contrade.0.giroCaduta']);
    assert.ok(
      errors(palio({ contrade: [partecipazione({ fantino: { nome: 'Testo libero' } as never })] }))['contrade.0.fantino'],
    );
    const aceto = { id: 1, nome: 'Aceto' };
    const uberta = { id: 2, nome: 'Uberta' };
    const doppi = errors(
      palio({
        contrade: [
          partecipazione({ fantino: aceto, cavallo: uberta }),
          partecipazione({ contradaId: TORRE, fantino: aceto, cavallo: uberta }),
        ],
      }),
    );
    assert.ok(doppi['contrade.1.fantino']);
    assert.ok(doppi['contrade.1.cavallo']);
    assert.equal(doppi['contrade.0.fantino'], undefined);
    const prova = (fantino: typeof aceto, contradaId: number) => ({ contradaId, canape: null, nonPartecipa: false, fantino });
    assert.ok(
      errors(palio({ prove: [{ numero: 1, entries: [prova(aceto, ONDA), prova(aceto, TORRE)] }] }))[
        'prove.0.entries.1.fantino'
      ],
    );
    // in prove diverse lo stesso fantino può cambiare contrada
    assert.deepEqual(
      errors(palio({ prove: [{ numero: 1, entries: [prova(aceto, ONDA)] }, { numero: 2, entries: [prova(aceto, TORRE)] }] })),
      {},
    );
    assert.ok(errors(palio({ contrade: [partecipazione({ vincitrice: true, nonPartecipa: true })] }))[
      'contrade.0.vincitrice'
    ]);
  });
});

describe('Modifica Palio: storico delle differenze', () => {
  const names = new Map(CONTRADE.map((c) => [c.id, c.name]));

  it('solo i campi cambiati, con etichette leggibili', () => {
    const before = palio({
      contrade: [partecipazione({ canape: 3, fantino: { id: 1, nome: 'Andrea Degortes', soprannome: 'Aceto' } })],
    });
    const after = palio({
      pittore: 'Un pittore',
      contrade: [
        partecipazione({ canape: 10, fantino: { id: 2, nome: 'Giovanni Atzeni', soprannome: 'Tittia' } }),
      ],
      prove: [{ numero: 5, entries: [{ contradaId: ONDA, canape: null, nonPartecipa: true, fantino: null }] }],
    });
    assert.deepEqual(diff(flatten(before, names), flatten(after, names)), [
      { field: 'Pittore del drappellone', before: null, after: 'Un pittore' },
      { field: 'Onda · Canape', before: '3', after: 'Rincorsa' },
      { field: 'Onda · Fantino', before: 'Aceto', after: 'Tittia' },
      { field: 'Prova generale · Onda · Canape', before: null, after: 'N.P.' },
    ]);
  });

  it('nessuna differenza', () => {
    const dto = palio({ contrade: [partecipazione({ canape: 3 })] });
    assert.deepEqual(diff(flatten(dto, names), flatten(dto, names)), []);
  });
});

/** Model finto: un Palio in memoria e le scritture registrate. */
function fakeModel(initial: { revision?: number; rows?: Partial<PartecipazioneEditRow>[] } = {}) {
  const writes = {
    palio: [] as unknown[][],
    rows: [] as { contrade: PartecipazioneWrite[]; prove: ProvaWrite[] }[],
    history: [] as unknown[][],
  };
  let nextId = 100;
  const row = (over: Partial<PartecipazioneEditRow>): PartecipazioneEditRow => ({
    contrada_id: ONDA,
    vincitrice: false,
    non_partecipa: false,
    canape: null,
    ordine: null,
    estratta: false,
    estratta_da_id: null,
    ordine_assegnazione: null,
    orecchio: null,
    coscia: null,
    cavallo_id: null,
    cavallo: null,
    proprietario_cavallo: null,
    cavallo_preso_da: null,
    fantino_id: null,
    fantino_nome: null,
    fantino_soprannome: null,
    ordine_arrivo: null,
    giro_caduta: null,
    capitano_id: null,
    capitano: null,
    priore_id: null,
    priore: null,
    barbaresco_id: null,
    barbaresco: null,
    mangini: [],
    ...over,
  });
  const model = {
    palio: async (id: number) =>
      id === 7
        ? { id, data: '1990-08-16', straordinario: false, pittore_drappellone: null, revision: initial.revision ?? 0 }
        : null,
    partecipazioni: async () => (initial.rows ?? []).map(row),
    prove: async () => [],
    contrade: async () => CONTRADE,
    names: async (table: string, ids: number[]) =>
      new Map(
        ids
          .filter((id) => id < 50)
          .map((id) => [id, { nome: `${table === 'fantini' ? 'Fantino' : 'Persona'} ${id}`, soprannome: null }]),
      ),
    dirigente: async () => nextId++,
    updatePalio: async (...args: unknown[]) => void writes.palio.push(args),
    replaceRows: async (_id: number, contrade: PartecipazioneWrite[], prove: ProvaWrite[]) =>
      void writes.rows.push({ contrade, prove }),
    addHistory: async (...args: unknown[]) => {
      writes.history.push(args);
      return 42;
    },
    transaction: async (fn: (m: unknown) => Promise<unknown>) => fn(model),
  };
  return { model: model as unknown as ModelPalioEditor, writes };
}

const editor = { id: 3, name: 'Marco' };

describe('Modifica Palio: salvataggio', () => {
  it('versione superata → 409, niente scritture', async () => {
    const { model, writes } = fakeModel({ revision: 5 });
    await assert.rejects(new PaliiEditService(model).save(7, palio({ revision: 4 }), editor), status(409));
    assert.equal(writes.palio.length, 0);
  });

  it('nessun cambiamento → niente scritture né storico', async () => {
    const { model, writes } = fakeModel({ rows: [{ canape: 3 }] });
    const { changes } = await new PaliiEditService(model).save(
      7,
      palio({ contrade: [partecipazione({ canape: 3 })] }),
      editor,
    );
    assert.deepEqual(changes, []);
    assert.equal(writes.palio.length + writes.history.length, 0);
  });

  it('fantino dall\'anagrafica (Palio e prove) con il nome del DB, storico e ricalcolo cuffia', async () => {
    const { model, writes } = fakeModel({ rows: [{ canape: 3 }] });
    let recomputed = 0;
    const service = new PaliiEditService(model, async () => recomputed++);
    const scelto = { id: 4, nome: 'nome vecchio dal client' };
    const { changes, dto } = await service.save(
      7,
      palio({
        contrade: [partecipazione({ canape: 3, vincitrice: true, fantino: scelto, capitano: { id: 6, nome: 'x' }, mangini: [{ id: 1, nome: 'x' }, { id: 2, nome: 'y' }] })],
        prove: [{ numero: 1, entries: [{ contradaId: ONDA, canape: 2, nonPartecipa: false, fantino: scelto }] }],
      }),
      editor,
    );
    assert.equal(writes.rows[0]?.contrade[0]?.fantinoId, 4);
    assert.equal(writes.rows[0]?.prove[0]?.fantinoId, 4);
    assert.deepEqual(writes.rows[0]?.contrade[0]?.manginiIds, [1, 2]);
    assert.equal(writes.rows[0]?.contrade[0]?.capitanoId, 6);
    assert.ok(changes.some((c) => c.field === 'Onda · Capitano' && c.after === 'Persona 6'));
    assert.ok(changes.some((c) => c.field === 'Onda · Mangini' && c.after === 'Persona 1, Persona 2'));
    assert.equal(dto.contrade[0]?.fantino?.nome, 'Fantino 4');
    assert.equal(dto.revision, 42);
    assert.deepEqual(writes.history[0]?.slice(0, 3), [7, 3, 'Marco']);
    assert.ok(changes.some((c) => c.field === 'Onda · Fantino' && c.after === 'Fantino 4'));
    assert.ok(changes.some((c) => c.field === 'Onda · Vincitrice' && c.after === 'sì'));
    assert.equal(recomputed, 1);
  });

  it('fantino scelto che non esiste → 400', async () => {
    const { model } = fakeModel();
    const service = new PaliiEditService(model);
    await assert.rejects(
      service.save(7, palio({ contrade: [partecipazione({ fantino: { id: 99, nome: 'x' } })] }), editor),
      status(400),
    );
  });

  it('capitano o mangino scelto che non esiste, o scritto a mano → 400', async () => {
    const { model } = fakeModel();
    const service = new PaliiEditService(model);
    await assert.rejects(
      service.save(7, palio({ contrade: [partecipazione({ mangini: [{ id: 99, nome: 'x' }] })] }), editor),
      status(400),
    );
    assert.throws(() => parsePalioEdit(palio({ contrade: [partecipazione({ capitano: 'Mario' as never })] })), status(400));
  });

  it('nuovo dirigente dal selettore', async () => {
    const { model } = fakeModel();
    assert.deepEqual(await new PaliiEditService(model).addDirigente('capitani', 'Mario Rossi'), {
      id: 100,
      nome: 'Mario Rossi',
      soprannome: null,
      lastYear: null,
    });
    assert.equal(parseNome({ nome: '  Mario   Rossi ' }), 'Mario Rossi');
    assert.throws(() => parseNome({ nome: ' ' }), status(400));
  });

  it('contrada sconosciuta → 400', async () => {
    const { model } = fakeModel();
    await assert.rejects(
      new PaliiEditService(model).save(7, palio({ contrade: [partecipazione({ contradaId: 5 })] }), editor),
      status(400),
    );
  });

  it('Palio inesistente → 404', async () => {
    const { model } = fakeModel();
    await assert.rejects(new PaliiEditService(model).save(8, palio(), editor), status(404));
  });
});

describe('Scraper: Palii modificati a mano', () => {
  it('trova il Palio corretto a mano per codice', async () => {
    const calls: unknown[][] = [];
    const db = {
      query: async (_sql: string, params: unknown[]) => {
        calls.push(params);
        return { rows: [{ id: '9', source_code: '199008160' }] };
      },
    };
    assert.deepEqual(await findManuallyEditedPalio(db, '199008160'), { id: 9, sourceCode: '199008160' });
    assert.deepEqual(calls[0], ['199008160']);
  });
});
