import { Component, computed, input, model, signal } from '@angular/core';

/** `YYYY-MM-DD` → `gg/mm/aaaa` (altro testo resta com'è). */
export function formatItalianDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}

/** `16/8/1990`, `16-08-1990` o `16.08.1990` → `1990-08-16`; `null` se non è una data vera. */
export function parseItalianDate(text: string): string | null {
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2]!.padStart(2, '0')}-${match[1]!.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/**
 * Data in formato italiano (gg/mm/aaaa), qualunque sia la lingua del browser: `<input type="date">`
 * la mostrerebbe come la vuole il browser (es. mm/dd/yyyy). Il valore resta `YYYY-MM-DD`; una data
 * non valida passa com'è e la rifiuta il server.
 */
@Component({
  selector: 'app-date-input',
  template: `
    <input
      type="text"
      inputmode="numeric"
      placeholder="gg/mm/aaaa"
      autocomplete="off"
      [class]="field()"
      [value]="text()"
      [attr.aria-label]="label() || null"
      (input)="draft.set($any($event.target).value)"
      (blur)="commit()"
      (keydown.enter)="commit()"
    />
  `,
})
export class DateInput {
  readonly value = model('');
  readonly field = input('');
  readonly label = input('');

  protected readonly draft = signal<string | null>(null);
  protected readonly text = computed(() => this.draft() ?? formatItalianDate(this.value()));

  protected commit(): void {
    const draft = this.draft();
    if (draft === null) return;
    this.value.set(parseItalianDate(draft) ?? draft.trim());
    this.draft.set(null);
  }
}
