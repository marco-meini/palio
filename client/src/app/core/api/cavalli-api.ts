import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable, type Signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PalioHistoryDto } from './palii-api';

/** Contratto con l'API (stessi tipi in `server/src/lib/cavalli/cavalli-dto.ts`). */
export interface CavalloSummaryDto {
  id: number;
  nome: string;
  /** Palii corsi (senza i N.P.). */
  palii: number;
  vittorie: number;
  firstYear: number | null;
  lastYear: number | null;
}

export interface CavalliPageDto {
  items: CavalloSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CavalloPalioDto {
  palioId: number;
  date: string;
  name: string;
  contrada: string;
  vincitrice: boolean;
  nonPartecipa: boolean;
  fantino: { id: number; nome: string; soprannome: string | null } | null;
  proprietario: string | null;
}

export interface CavalloDetailDto extends CavalloSummaryDto {
  modificatoAMano: boolean;
  revision: number;
  corsi: CavalloPalioDto[];
}

export interface CavalloInputDto {
  nome: string;
  revision?: number;
}

export interface CavalliQuery {
  q?: string;
  /** `1` = solo chi ha vinto almeno un Palio. */
  vincitori?: string;
  pagina?: string;
}

/** Anagrafica dei cavalli: consultazione (`palii.view`), nuovi e correzioni (`palii.edit`). */
@Injectable({ providedIn: 'root' })
export class CavalliApi {
  private readonly http = inject(HttpClient);

  list(query: Signal<CavalliQuery>) {
    return httpResource<CavalliPageDto>(() => {
      const params = Object.fromEntries(Object.entries(query()).filter(([, v]) => v !== undefined && v !== ''));
      return { url: '/api/cavalli', params: params as Record<string, string> };
    });
  }

  get(id: Signal<string | undefined>) {
    return httpResource<CavalloDetailDto>(() => (id() ? `/api/cavalli/${id()}` : undefined));
  }

  history(id: Signal<string | undefined>) {
    return httpResource<PalioHistoryDto[]>(() => (id() ? `/api/cavalli/${id()}/storico` : undefined));
  }

  load(id: string): Promise<CavalloDetailDto> {
    return firstValueFrom(this.http.get<CavalloDetailDto>(`/api/cavalli/${id}`));
  }

  create(cavallo: CavalloInputDto): Promise<CavalloDetailDto> {
    return firstValueFrom(this.http.post<CavalloDetailDto>('/api/cavalli', cavallo));
  }

  update(id: string, cavallo: CavalloInputDto): Promise<CavalloDetailDto> {
    return firstValueFrom(this.http.put<CavalloDetailDto>(`/api/cavalli/${id}`, cavallo));
  }
}
