import type { PalioHistoryDto } from '../palii/palii-dto.js';

/** Contratto con il client per la pagina Cavalli (stessi tipi in `client/src/app/core/api/cavalli-api.ts`). */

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

export interface CavalliFilters {
  q?: string;
  /** Solo chi ha vinto almeno un Palio. */
  winners?: boolean;
  page: number;
}

/** Un Palio del cavallo, nella sua scheda. */
export interface CavalloPalioDto {
  palioId: number;
  /** `YYYY-MM-DD` */
  date: string;
  name: string;
  contrada: string;
  vincitrice: boolean;
  nonPartecipa: boolean;
  fantino: { id: number; nome: string; soprannome: string | null } | null;
  proprietario: string | null;
}

export interface CavalloDetailDto extends CavalloSummaryDto {
  /** Corretto o creato a mano: lo scraper non ne riscrive il nome. */
  modificatoAMano: boolean;
  /** Versione per il salvataggio (409 se nel frattempo è cambiato). */
  revision: number;
  corsi: CavalloPalioDto[];
}

/** Creazione (`revision` assente) o modifica di un cavallo. */
export interface CavalloInputDto {
  nome: string;
  revision?: number;
}

export type CavalloHistoryDto = PalioHistoryDto;
