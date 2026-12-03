import type { Request, Response } from 'express';
import { Abstract_Controller } from './abstract.controller.js';
import type { Environment } from '../environment.js';
import { currentUser } from '../lib/auth/auth-guard.js';
import { CavalliService, parseCavalloInput } from '../lib/cavalli/cavalli-service.js';
import { createDb } from '../lib/db.js';
import { ModelCavalliEditor } from '../model/cavalli-editor.model.js';
import { idParam, parseFantiniFilters } from './fantini.controller.js';

/**
 * Anagrafica dei cavalli. Con `palii.view`: `GET /api/cavalli` (elenco, `q` e `pagina`),
 * `GET /api/cavalli/:id` (scheda con i Palii corsi), `GET /api/cavalli/:id/storico`.
 * Con `palii.edit`: `POST /api/cavalli` (nuovo) e `PUT /api/cavalli/:id` (correzione del nome).
 */
export class CavalliController extends Abstract_Controller {
  private readonly cavalli: CavalliService;

  constructor(env: Environment) {
    super(env, 'cavalli');
    this.cavalli = new CavalliService(new ModelCavalliEditor(createDb(env.pgConnection)));
    const view = env.auth.guard.require('palii.view');
    const edit = env.auth.guard.require('palii.edit');
    this.router.get('/cavalli', view, this.list.bind(this));
    this.router.post('/cavalli', edit, this.create.bind(this));
    this.router.get('/cavalli/:id', view, this.get.bind(this));
    this.router.put('/cavalli/:id', edit, this.update.bind(this));
    this.router.get('/cavalli/:id/storico', view, this.history.bind(this));
  }

  private async list(req: Request, res: Response): Promise<void> {
    // stessi filtri dei fantini: testo e pagina
    res.send(await this.cavalli.list(parseFantiniFilters(req.query)));
  }

  private async get(req: Request, res: Response): Promise<void> {
    res.send(await this.cavalli.get(idParam(req)));
  }

  private async history(req: Request, res: Response): Promise<void> {
    res.send(await this.cavalli.history(idParam(req)));
  }

  private async create(req: Request, res: Response): Promise<void> {
    res.status(201).send(await this.cavalli.create(parseCavalloInput(req.body, false), editorOf(req)));
  }

  private async update(req: Request, res: Response): Promise<void> {
    res.send(await this.cavalli.update(idParam(req), parseCavalloInput(req.body, true), editorOf(req)));
  }
}

function editorOf(req: Request) {
  const user = currentUser(req);
  return { id: user.id, name: user.display_name };
}
