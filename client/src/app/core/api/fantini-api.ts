import { HttpClient, httpResource } from '@angular/common/http';
import { inject, Injectable, type Signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PalioHistoryDto } from './palii-api';

/** Contratto con l'API (stessi tipi in `server/src/lib/fantini/fantini-dto.ts`). */
export interface FantinoSummaryDto {
  id: number;
  nome: string;
  soprannome: string | null;
  /** Palii corsi (senza i N.P.). */
  palii: number;
  vittorie: number;
  firstYear: number | null;
  lastYear: number | null;
}

export interface FantiniPageDto {
  items: FantinoSummaryDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface FantinoPalioDto {
  palioId: number;
  date: string;
  name: string;
  contrada: string;
  vincitrice: boolean;
  nonPartecipa: boolean;
  cavallo: string | null;
}

export interface FantinoDetailDto extends FantinoSummaryDto {
  modificatoAMano: boolean;
  revision: number;
  corsi: FantinoPalioDto[];
}

export interface FantinoInputDto {
  nome: string;
  soprannome: string | null;
  revision?: number;
}

/** Percentuale di vittorie sui Palii corsi (`25%`); `null` se non ne ha corsi. */
export function winRate(f: Pick<FantinoSummaryDto, 'palii' | 'vittorie'>): string | null {
  return f.palii > 0 ? `${Math.round((f.vittorie / f.palii) * 100)}%` : null;
}

export interface FantiniQuery {
  q?: string;
  /** `1` = solo chi ha vinto almeno un Palio. */
  vincitori?: string;
  pagina?: string;
}

/** Anagrafica dei fantini: consultazione (`palii.view`), nuovi e correzioni (`palii.edit`). */
@Injectable({ providedIn: 'root' })
export class FantiniApi {
  private readonly http = inject(HttpClient);

  list(query: Signal<FantiniQuery>) {
    return httpResource<FantiniPageDto>(() => {
      const params = Object.fromEntries(Object.entries(query()).filter(([, v]) => v !== undefined && v !== ''));
      return { url: '/api/fantini', params: params as Record<string, string> };
    });
  }

  get(id: Signal<string | undefined>) {
    return httpResource<FantinoDetailDto>(() => (id() ? `/api/fantini/${id()}` : undefined));
  }

  history(id: Signal<string | undefined>) {
    return httpResource<PalioHistoryDto[]>(() => (id() ? `/api/fantini/${id()}/storico` : undefined));
  }

  load(id: string): Promise<FantinoDetailDto> {
    return firstValueFrom(this.http.get<FantinoDetailDto>(`/api/fantini/${id}`));
  }

  create(fantino: FantinoInputDto): Promise<FantinoDetailDto> {
    return firstValueFrom(this.http.post<FantinoDetailDto>('/api/fantini', fantino));
  }

  update(id: string, fantino: FantinoInputDto): Promise<FantinoDetailDto> {
    return firstValueFrom(this.http.put<FantinoDetailDto>(`/api/fantini/${id}`, fantino));
  }
}
