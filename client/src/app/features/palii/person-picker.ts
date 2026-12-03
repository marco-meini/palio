import { Component, computed, inject, input, model, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { PaliiApi, type PersonKind, type PersonOptionDto, type PersonRefDto } from '../../core/api/palii-api';

/** Come si mostra un fantino (soprannome, se c'è) o un cavallo. */
export function personLabel(person: PersonRefDto | null): string {
  if (!person) return '';
  return person.soprannome || person.nome;
}

/**
 * Scelta di un fantino o di un cavallo dall'anagrafica, con la ricerca mentre si scrive. Si sceglie
 * solo dall'elenco: il testo scritto e non scelto non vale (all'uscita torna il nome di prima).
 */
@Component({
  selector: 'app-person-picker',
  template: `
    <div class="relative">
      <input
        type="text"
        [class]="field()"
        [value]="text()"
        [placeholder]="placeholder()"
        [attr.aria-label]="label()"
        [attr.aria-expanded]="open()"
        role="combobox"
        autocomplete="off"
        (input)="onInput($any($event.target).value)"
        (focus)="open.set(text().length >= 2)"
        (blur)="onBlur()"
        (keydown)="onKey($event)"
      />
      @if (open() && (options().length > 0 || notFound())) {
        <ul
          class="absolute z-20 mt-1 max-h-64 w-full min-w-56 overflow-auto rounded-lg border border-stone-200 bg-white py-1 text-sm shadow-lg"
          role="listbox"
        >
          @for (o of options(); track o.id; let i = $index) {
            <li
              role="option"
              [attr.aria-selected]="active() === i"
              [attr.aria-disabled]="taken().has(o.id) || null"
              class="px-3 py-1.5"
              [class.cursor-pointer]="!taken().has(o.id)"
              [class.cursor-not-allowed]="taken().has(o.id)"
              [class.opacity-50]="taken().has(o.id)"
              [class.bg-amber-50]="active() === i"
              (mousedown)="$event.preventDefault(); pick(o)"
            >
              <span class="font-medium text-stone-900">{{ o.soprannome || o.nome }}</span>
              @if (taken().get(o.id); as other) {
                <span class="text-stone-500"> · già con {{ other }}</span>
              }
              @if (o.soprannome) {
                <span class="text-stone-500"> · {{ o.nome }}</span>
              }
              @if (o.lastYear) {
                <span class="float-right text-xs text-stone-400">{{ o.lastYear }}</span>
              }
            </li>
          }
          @if (notFound()) {
            <li class="px-3 py-1.5 text-stone-500">
              Nessun {{ kind() === 'fantini' ? 'fantino' : 'cavallo' }} trovato per «{{ text().trim() }}»
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class PersonPicker {
  private readonly api = inject(PaliiApi);

  readonly kind = input.required<PersonKind>();
  readonly label = input('');
  readonly placeholder = input('');
  readonly field = input('');
  readonly value = model<PersonRefDto | null>(null);
  /** Già scelti per altre contrade (id → contrada): si vedono ma non si possono scegliere. */
  readonly taken = input<ReadonlyMap<number, string>>(new Map());

  /** Testo nella casella: il nome scelto, o quello che si sta scrivendo. */
  protected readonly draft = signal<string | null>(null);
  protected readonly text = computed(() => this.draft() ?? personLabel(this.value()));
  protected readonly open = signal(false);
  protected readonly active = signal(0);

  /** Risultati della ricerca, con il testo cercato (per non dire «nessuno» mentre si cerca). */
  private readonly results = toSignal(
    toObservable(this.draft).pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((draft) => {
        const q = draft?.trim() ?? '';
        if (q.length < 2) return of({ q, options: [] as PersonOptionDto[] });
        return this.api.search(this.kind(), q).pipe(
          map((options) => ({ q, options })),
          catchError(() => of({ q, options: [] as PersonOptionDto[] })),
        );
      }),
    ),
    { initialValue: { q: '', options: [] as PersonOptionDto[] } },
  );
  protected readonly options = computed(() => this.results().options);
  protected readonly notFound = computed(() => {
    const q = this.draft()?.trim() ?? '';
    return q.length >= 2 && this.results().q === q && this.options().length === 0;
  });

  protected onInput(value: string): void {
    this.draft.set(value);
    this.active.set(0);
    this.open.set(value.trim().length >= 2);
  }

  protected pick(option: PersonOptionDto): void {
    if (this.taken().has(option.id)) return;
    this.value.set(
      this.kind() === 'fantini'
        ? { id: option.id, nome: option.nome, soprannome: option.soprannome }
        : { id: option.id, nome: option.nome },
    );
    this.close();
  }

  protected onBlur(): void {
    // casella svuotata = nessuno; testo lasciato a metà = si torna al nome scelto
    if (this.draft() !== null && this.draft()!.trim() === '') this.value.set(null);
    this.close();
  }

  protected onKey(event: KeyboardEvent): void {
    if (!this.open()) return;
    const count = this.options().length;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.active.update((i) => Math.max(Math.min(i + 1, count - 1), 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.active.update((i) => Math.max(i - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = this.options()[this.active()];
      if (option) this.pick(option);
    } else if (event.key === 'Escape') {
      this.close();
    }
  }

  private close(): void {
    this.draft.set(null);
    this.open.set(false);
  }
}
