/**
 * Pagina da cui si arriva a una scheda (stato della navigazione `{ back }`, es. dal Palio alla
 * scheda del fantino): il link «indietro» porta lì invece che all'elenco. Sta nella history del
 * browser, quindi resta anche ricaricando.
 */
export interface BackLink {
  url: string;
  label: string;
}

/** Il `back` dallo stato della navigazione, se valido (solo percorsi interni). */
export function backLinkOf(state: unknown): BackLink | null {
  const back = (state as { back?: Partial<BackLink> } | null)?.back;
  return typeof back?.url === 'string' && back.url.startsWith('/') && !back.url.startsWith('//') && typeof back.label === 'string'
    ? { url: back.url, label: back.label }
    : null;
}

/** Il `back` della pagina corrente (`history.state`). */
export function currentBackLink(): BackLink | null {
  return backLinkOf(globalThis.history?.state);
}
