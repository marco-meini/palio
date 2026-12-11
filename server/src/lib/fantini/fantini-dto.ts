import type { PalioHistoryDto } from '../palii/palii-dto.js';

/** Contratto con il client per la pagina Fantini (stessi tipi in `client/src/app/core/api/fantini-api.ts`). */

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

export interface FantiniFilters {
  q?: string;
  /** Solo chi ha vinto almeno un Palio. */
  winners?: boolean;
  page: number;
}

/** Un Palio del fantino, nella sua scheda. */
export interface FantinoPalioDto {
  palioId: number;
  /** `YYYY-MM-DD` */
  date: string;
  name: string;
  contrada: string;
  vincitrice: boolean;
  nonPartecipa: boolean;
  cavallo: string | null;
}

export interface FantinoDetailDto extends FantinoSummaryDto {
  /** Corretto o creato a mano: lo scraper non ne riscrive i dati. */
  modificatoAMano: boolean;
  /** Versione per il salvataggio (409 se nel frattempo è cambiato). */
  revision: number;
  corsi: FantinoPalioDto[];
}

/** Creazione (`revision` assente) o modifica di un fantino. */
export interface FantinoInputDto {
  nome: string;
  soprannome: string | null;
  revision?: number;
}

export type FantinoHistoryDto = PalioHistoryDto;
