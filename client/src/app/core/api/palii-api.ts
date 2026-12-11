import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable, signal, type Signal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';

/** Contratto con l'API (stessi tipi in `server/src/lib/palii/palii-dto.ts`). */
export interface FantinoDto {
  id: number;
  nome: string;
  soprannome: string | null;
}

export interface PalioSummaryDto {
  id: number;
  /** `YYYY-MM-DD` */
  date: string;
  name: string;
  straordinario: boolean;
  pittore: string | null;
  winner: { contrada: string; fantino: FantinoDto | null; cavallo: string | null; cavalloId: number | null } | null;
}

export interface PaliiPageDto {
  items: PalioSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PaliiFiltersDto {
  contrade: { id: number; name: string }[];
  yearMin: number | null;
  yearMax: number | null;
}

export interface PartecipazioneDto {
  contrada: string;
  vincitrice: boolean;
  nonPartecipa: boolean;
  canape: number | null;
  ordine: number | null;
  estratta: boolean;
  estrattaDa: string | null;
  ordineAssegnazione: number | null;
  orecchio: number | null;
  coscia: number | null;
  cavallo: string | null;
  cavalloId: number | null;
  proprietarioCavallo: string | null;
  cavalloPresoDa: string | null;
  fantino: FantinoDto | null;
  ordineArrivo: number | null;
  giroCaduta: number | null;
  capitano: string | null;
  priore: string | null;
  barbaresco: string | null;
  mangini: string[];
}

export interface ProvaEntryDto {
  contrada: string;
  canape: number | null;
  nonPartecipa: boolean;
  fantino: FantinoDto | null;
}

export interface ProvaDto {
  numero: number;
  name: string;
  entries: ProvaEntryDto[];
}

export interface PalioDetailDto extends PalioSummaryDto {
  previousId: number | null;
  nextId: number | null;
  contrade: PartecipazioneDto[];
  prove: ProvaDto[];
}

/** Fantino o cavallo nella scheda di modifica: sempre uno dell'anagrafica. */
export interface PersonRefDto {
  id: number;
  nome: string;
  soprannome?: string | null;
}

export interface PartecipazioneEditDto {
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
  cavallo: PersonRefDto | null;
  proprietarioCavallo: string | null;
  cavalloPresoDa: string | null;
  fantino: PersonRefDto | null;
  ordineArrivo: number | null;
  giroCaduta: number | null;
  capitano: PersonRefDto | null;
  priore: PersonRefDto | null;
  barbaresco: PersonRefDto | null;
  mangini: PersonRefDto[];
}

export interface ProvaEditEntryDto {
  contradaId: number;
  canape: number | null;
  nonPartecipa: boolean;
  fantino: PersonRefDto | null;
}

export interface ProvaEditDto {
  numero: number;
  entries: ProvaEditEntryDto[];
}

export interface PalioEditDto {
  date: string;
  straordinario: boolean;
  pittore: string | null;
  contrade: PartecipazioneEditDto[];
  prove: ProvaEditDto[];
  /** Ultimo salvataggio noto: se qualcun altro ha salvato nel frattempo il server risponde 409. */
  revision: number;
}

export interface PalioChangeDto {
  field: string;
  before: string | null;
  after: string | null;
}

export interface PalioHistoryDto {
  id: number;
  user: string;
  at: string;
  changes: PalioChangeDto[];
}

export interface PersonOptionDto {
  id: number;
  nome: string;
  soprannome: string | null;
  lastYear: number | null;
}

export type DirigenzaKind = 'capitani' | 'priori' | 'barbareschi' | 'mangini';
export type PersonKind = 'fantini' | 'cavalli' | DirigenzaKind;

/** 1–4 Prima…Quarta, 5 Prova generale, 6 Provaccia (come il server). */
export const PROVE = ['Prima prova', 'Seconda prova', 'Terza prova', 'Quarta prova', 'Prova generale', 'Provaccia'];

/** Filtri dell'elenco, come nella query string della pagina e dell'API. */
export interface PaliiQuery {
  annoDa?: string;
  annoA?: string;
  vincitrice?: string;
  tipo?: string;
  q?: string;
  pagina?: string;
}

/** Archivio dei Palii: consultazione (`palii.view`) e modifica (`palii.edit`). */
@Injectable({ providedIn: 'root' })
export class PaliiApi {
  private readonly http = inject(HttpClient);

  /** Ultimo elenco visto (con i filtri), per tornarci dalla scheda di un Palio. */
  readonly listUrl = signal('/palii');

  list(query: Signal<PaliiQuery>) {
    return httpResource<PaliiPageDto>(() => ({ url: '/api/palii', params: clean(query()) }));
  }

  filters() {
    return httpResource<PaliiFiltersDto>(() => '/api/palii/filtri');
  }

  get(id: Signal<string | undefined>) {
    return httpResource<PalioDetailDto>(() => (id() ? `/api/palii/${id()}` : undefined));
  }

  history(id: Signal<string | undefined>) {
    return httpResource<PalioHistoryDto[]>(() => (id() ? `/api/palii/${id()}/storico` : undefined));
  }

  getEdit(id: string): Promise<PalioEditDto> {
    return firstValueFrom(this.http.get<PalioEditDto>(`/api/palii/${id}/modifica`));
  }

  save(id: string, palio: PalioEditDto): Promise<PalioEditDto> {
    return firstValueFrom(this.http.put<PalioEditDto>(`/api/palii/${id}/modifica`, palio));
  }

  /** Fantini, cavalli o dirigenti in anagrafica (almeno 2 caratteri). */
  search(kind: PersonKind, q: string): Observable<PersonOptionDto[]> {
    return this.http.get<PersonOptionDto[]>(`/api/palii/anagrafica/${kind}`, { params: { q } });
  }

  /** Aggiunge un capitano, priore, barbaresco o mangino all'anagrafica (o riusa chi ha quel nome). */
  addDirigente(kind: DirigenzaKind, nome: string): Observable<PersonOptionDto> {
    return this.http.post<PersonOptionDto>(`/api/palii/anagrafica/${kind}`, { nome });
  }
}

/**
 * Valore di una risorsa, `undefined` se in caricamento o in errore. `resource.value()` in errore
 * lancia un'eccezione che interrompe il disegno di tutta la pagina: si legge sempre da qui.
 */
export function valueOf<T>(resource: { hasValue(): boolean; value(): T }): T | undefined {
  return resource.hasValue() ? resource.value() : undefined;
}

function clean(query: PaliiQuery): Record<string, string> {
  return Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined && v !== '')) as Record<
    string,
    string
  >;
}

/** Fantino come si dice a Siena: il soprannome se c'è, altrimenti il nome. */
export function fantinoName(fantino: FantinoDto | null): string {
  if (!fantino) return '';
  return fantino.soprannome || fantino.nome;
}

/** Nome completo, per il tooltip: «Mario Rossi detto Il Rosso». */
export function fantinoFullName(fantino: FantinoDto | null): string {
  if (!fantino) return '';
  return fantino.soprannome ? `${fantino.nome} detto ${fantino.soprannome}` : fantino.nome;
}

/** Posto al canape: 10 è la rincorsa. */
export function canapeLabel(canape: number | null): string {
  if (canape === null) return '';
  return canape === 10 ? 'Rincorsa' : String(canape);
}

/** Bandiera della contrada (`public/contrade/`, dalle voci di it.wikipedia «<contrada>-Stemma.PNG»). */
export function contradaFlag(contrada: string): string {
  return `contrade/${contrada.toLowerCase()}.webp`;
}
