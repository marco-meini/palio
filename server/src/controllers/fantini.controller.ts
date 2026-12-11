import type { Request, Response } from 'express';
import { Abstract_Controller } from './abstract.controller.js';
import type { Environment } from '../environment.js';
import { currentUser } from '../lib/auth/auth-guard.js';
import { createDb } from '../lib/db.js';
import type { FantiniFilters } from '../lib/fantini/fantini-dto.js';
import { FantiniService, parseFantinoInput } from '../lib/fantini/fantini-service.js';
import { badRequest } from '../lib/http-error.js';
import { ModelFantiniEditor } from '../model/fantini-editor.model.js';

const MAX_QUERY_CHARS = 100;

/**
 * Anagrafica dei fantini. Con `palii.view`: `GET /api/fantini` (elenco, `q` e `pagina`),
 * `GET /api/fantini/:id` (scheda con i Palii corsi), `GET /api/fantini/:id/storico`.
 * Con `palii.edit`: `POST /api/fantini` (nuovo) e `PUT /api/fantini/:id` (correzione).
 */
export class FantiniController extends Abstract_Controller {
  private readonly fantini: FantiniService;

  constructor(env: Environment) {
    super(env, 'fantini');
    this.fantini = new FantiniService(new ModelFantiniEditor(createDb(env.pgConnection)));
    const view = env.auth.guard.require('palii.view');
    const edit = env.auth.guard.require('palii.edit');
    this.router.get('/fantini', view, this.list.bind(this));
    this.router.post('/fantini', edit, this.create.bind(this));
    this.router.get('/fantini/:id', view, this.get.bind(this));
    this.router.put('/fantini/:id', edit, this.update.bind(this));
    this.router.get('/fantini/:id/storico', view, this.history.bind(this));
  }

  private async list(req: Request, res: Response): Promise<void> {
    res.send(await this.fantini.list(parseFantiniFilters(req.query)));
  }

  private async get(req: Request, res: Response): Promise<void> {
    res.send(await this.fantini.get(idParam(req)));
  }

  private async history(req: Request, res: Response): Promise<void> {
    res.send(await this.fantini.history(idParam(req)));
  }

  private async create(req: Request, res: Response): Promise<void> {
    res.status(201).send(await this.fantini.create(parseFantinoInput(req.body, false), editorOf(req)));
  }

  private async update(req: Request, res: Response): Promise<void> {
    res.send(await this.fantini.update(idParam(req), parseFantinoInput(req.body, true), editorOf(req)));
  }
}

export function parseFantiniFilters(query: Request['query']): FantiniFilters {
  const q = query['q'];
  if (q !== undefined && typeof q !== 'string') throw badRequest('Parametro q non valido');
  const text = typeof q === 'string' ? q.trim() : undefined;
  if (text && text.length > MAX_QUERY_CHARS) throw badRequest('Testo da cercare troppo lungo');
  const page = query['pagina'];
  if (page !== undefined && (typeof page !== 'string' || !/^\d{1,6}$/.test(page) || Number(page) < 1)) {
    throw badRequest('Pagina non valida');
  }
  const winners = query['vincitori'];
  if (winners !== undefined && winners !== '1') throw badRequest('Parametro vincitori non valido');
  return {
    q: text || undefined,
    ...(winners === '1' ? { winners: true } : {}),
    page: page === undefined ? 1 : Number(page),
  };
}

function editorOf(req: Request) {
  const user = currentUser(req);
  return { id: user.id, name: user.display_name };
}

export function idParam(req: Request): number {
  const value = req.params['id'];
  if (typeof value !== 'string' || !/^\d{1,9}$/.test(value) || Number(value) <= 0) throw badRequest('Id non valido');
  return Number(value);
}
