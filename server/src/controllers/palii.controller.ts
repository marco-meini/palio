import type { Request, Response } from 'express';
import { Abstract_Controller } from './abstract.controller.js';
import type { Environment } from '../environment.js';
import { currentUser } from '../lib/auth/auth-guard.js';
import { createDb } from '../lib/db.js';
import { badRequest } from '../lib/http-error.js';
import type { PalioFilters, PalioKind } from '../lib/palii/palii-dto.js';
import { ANAGRAFICHE, type AnagraficaKind, PaliiEditService } from '../lib/palii/palii-edit-service.js';
import { parsePalioEdit } from '../lib/palii/palii-edit-validation.js';
import { PaliiService } from '../lib/palii/palii-service.js';
import { recomputeContradaCuffia } from '../lib/recompute-contrada-cuffia.js';
import { ModelPaliiArchive } from '../model/palii-archive.model.js';
import { DIRIGENZE, type DirigenzaTable, ModelPalioEditor } from '../model/palii-editor.model.js';

/** Massima lunghezza del testo cercato. */
const MAX_QUERY_CHARS = 100;

/**
 * Archivio dei Palii. Con `palii.view`: `GET /api/palii` (elenco filtrato, a pagine),
 * `GET /api/palii/filtri` (contrade e anni per i filtri), `GET /api/palii/:id` (scheda),
 * `GET /api/palii/:id/storico` (modifiche fatte a mano). Con `palii.edit`:
 * `GET|PUT /api/palii/:id/modifica` (scheda da modificare),
 * `GET /api/palii/anagrafica/:anagrafica?q=` (ricerca di fantini, cavalli, capitani, priori,
 * barbareschi e mangini per sceglierli) e `POST /api/palii/anagrafica/:dirigenza` (`{ nome }`:
 * aggiunge un capitano, priore, barbaresco o mangino).
 */
export class PaliiController extends Abstract_Controller {
  private readonly palii: PaliiService;
  private readonly editor: PaliiEditService;

  constructor(env: Environment) {
    super(env, 'palii');
    const db = createDb(env.pgConnection);
    this.palii = new PaliiService(new ModelPaliiArchive(db));
    this.editor = new PaliiEditService(new ModelPalioEditor(db), () =>
      env.pgConnection.withClient((client) => recomputeContradaCuffia(client)),
    );
    const view = env.auth.guard.require('palii.view');
    const edit = env.auth.guard.require('palii.edit');
    this.router.get('/palii', view, this.list.bind(this));
    this.router.get('/palii/filtri', view, this.filters.bind(this));
    this.router.get('/palii/anagrafica/:kind', edit, this.search.bind(this));
    this.router.post('/palii/anagrafica/:kind', edit, this.addDirigente.bind(this));
    this.router.get('/palii/:id', view, this.get.bind(this));
    this.router.get('/palii/:id/storico', view, this.history.bind(this));
    this.router.get('/palii/:id/modifica', edit, this.getEdit.bind(this));
    this.router.put('/palii/:id/modifica', edit, this.save.bind(this));
  }

  private async list(req: Request, res: Response): Promise<void> {
    res.send(await this.palii.list(parsePaliiFilters(req.query)));
  }

  private async filters(_req: Request, res: Response): Promise<void> {
    res.send(await this.palii.filters());
  }

  private async get(req: Request, res: Response): Promise<void> {
    res.send(await this.palii.get(idParam(req)));
  }

  private async history(req: Request, res: Response): Promise<void> {
    res.send(await this.editor.history(idParam(req)));
  }

  private async getEdit(req: Request, res: Response): Promise<void> {
    res.send(await this.editor.get(idParam(req)));
  }

  private async save(req: Request, res: Response): Promise<void> {
    const user = currentUser(req);
    const { dto } = await this.editor.save(idParam(req), parsePalioEdit(req.body), {
      id: user.id,
      name: user.display_name,
    });
    res.send(dto);
  }

  private async search(req: Request, res: Response): Promise<void> {
    const kind = req.params['kind'] as AnagraficaKind;
    if (!ANAGRAFICHE.includes(kind)) throw badRequest('Anagrafica non valida');
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
    if (q.length < 2) {
      res.send([]);
      return;
    }
    if (q.length > MAX_QUERY_CHARS) throw badRequest('Testo da cercare troppo lungo');
    res.send(await this.editor.search(kind, q));
  }

  private async addDirigente(req: Request, res: Response): Promise<void> {
    const kind = req.params['kind'] as DirigenzaTable;
    if (!DIRIGENZE.includes(kind)) throw badRequest('Anagrafica non valida');
    res.status(201).send(await this.editor.addDirigente(kind, parseNome(req.body)));
  }
}

/** Filtri dell'elenco dalla query string (`annoDa`, `annoA`, `vincitrice`, `tipo`, `q`, `pagina`). */
export function parsePaliiFilters(query: Request['query']): PalioFilters {
  const text = (name: string): string | undefined => {
    const value = query[name];
    if (value === undefined || value === '') return undefined;
    if (typeof value !== 'string') throw badRequest(`Parametro ${name} non valido`);
    return value;
  };
  const year = (name: string): number | undefined => {
    const value = text(name);
    if (value === undefined) return undefined;
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1000 || n > 9999) throw badRequest('Anno non valido');
    return n;
  };
  const rawKind = text('tipo');
  if (rawKind !== undefined && !isKind(rawKind)) {
    throw badRequest('Tipo non valido: ordinari o straordinari');
  }
  const kind = rawKind as PalioKind | undefined;
  const q = text('q')?.trim();
  if (q && q.length > MAX_QUERY_CHARS) throw badRequest('Testo da cercare troppo lungo');
  const winner = text('vincitrice');
  const page = text('pagina');
  return {
    yearFrom: year('annoDa'),
    yearTo: year('annoA'),
    winnerId: winner === undefined ? undefined : positiveInt(winner, 'Contrada non valida'),
    kind,
    q: q || undefined,
    page: page === undefined ? 1 : positiveInt(page, 'Pagina non valida'),
  };
}

function isKind(value: string): value is PalioKind {
  return value === 'ordinari' || value === 'straordinari';
}

function idParam(req: Request): number {
  return positiveInt(req.params['id'], 'Id non valido');
}

function positiveInt(value: unknown, message: string): number {
  const n = Number(value);
  if (typeof value !== 'string' || !/^\d{1,9}$/.test(value) || n <= 0) throw badRequest(message);
  return n;
}

/** Nome di una persona nuova: obbligatorio, spazi compattati, al massimo 200 caratteri. */
export function parseNome(body: unknown): string {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>)['nome'] : undefined;
  const nome = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  if (!nome) throw badRequest('Dati non validi', { nome: 'Il nome è obbligatorio' });
  if (nome.length > 200) throw badRequest('Dati non validi', { nome: 'Al massimo 200 caratteri' });
  return nome;
}
