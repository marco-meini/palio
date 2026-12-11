import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { FantiniApi } from '../../core/api/fantini-api';
import { toApiError } from '../../core/api/users-api';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../../core/layout/buttons';
import { Spinner } from '../../core/layout/spinner';

const INPUT =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 shadow-sm focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20';

/** Nuovo fantino (`/fantini/nuovo`) o correzione di nome e soprannome (`/fantini/:id/modifica`). */
@Component({
  selector: 'app-fantino-form',
  imports: [FormsModule, RouterLink, Spinner],
  template: `
    <section class="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <a [routerLink]="id() ? ['/fantini', id()] : ['/fantini']" class="text-sm text-amber-800 hover:underline">
        ← {{ id() ? 'Scheda del fantino' : 'Fantini' }}
      </a>
      <h1 class="mt-4 text-2xl font-semibold tracking-tight text-stone-900">
        {{ id() ? 'Modifica fantino' : 'Nuovo fantino' }}
      </h1>

      @if (loadError()) {
        <p class="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {{ loadError() }}
        </p>
      } @else if (loading()) {
        <app-spinner />
      } @else {
        <form class="mt-6 rounded-xl border border-stone-200 bg-white p-6 shadow-sm" (ngSubmit)="save()">
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-sm font-medium text-stone-700">
              Nome e cognome
              <input name="nome" [(ngModel)]="nome" required autocomplete="off" [class]="input" />
              @if (fieldErrors()['nome']; as e) {
                <span class="mt-1 block text-xs text-red-600">{{ e }}</span>
              }
            </label>
            <label class="block text-sm font-medium text-stone-700">
              Soprannome
              <input name="soprannome" [(ngModel)]="soprannome" autocomplete="off" [class]="input" />
              @if (fieldErrors()['soprannome']; as e) {
                <span class="mt-1 block text-xs text-red-600">{{ e }}</span>
              }
            </label>
          </div>
          @if (id()) {
            <p class="mt-4 text-xs text-stone-500">
              Dopo il salvataggio l'import da ilpalio.siena.it non riscrive più nome e soprannome di questo fantino.
            </p>
          }
          @if (error()) {
            <p class="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
              {{ error() }}
            </p>
          }
          <div class="mt-6 flex justify-end gap-2">
            <a [routerLink]="id() ? ['/fantini', id()] : ['/fantini']" [class]="secondary">Annulla</a>
            <button type="submit" [class]="primary" [disabled]="saving()">
              {{ saving() ? 'Salvataggio…' : id() ? 'Salva' : 'Crea fantino' }}
            </button>
          </div>
        </form>
      }
    </section>
  `,
})
export class FantinoForm implements OnInit {
  private readonly api = inject(FantiniApi);
  private readonly router = inject(Router);

  /** Path param `:id` (assente per un fantino nuovo). */
  readonly id = input<string>();

  protected readonly input = INPUT;
  protected readonly primary = BUTTON_PRIMARY;
  protected readonly secondary = BUTTON_SECONDARY;

  protected nome = '';
  protected soprannome = '';
  private revision = 0;

  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly fieldErrors = signal<Record<string, string>>({});

  async ngOnInit(): Promise<void> {
    const id = this.id();
    if (!id) return;
    this.loading.set(true);
    try {
      const f = await this.api.load(id);
      this.nome = f.nome;
      this.soprannome = f.soprannome ?? '';
      this.revision = f.revision;
    } catch (error) {
      this.loadError.set(
        error instanceof HttpErrorResponse && error.status === 404 ? 'Fantino non trovato.' : toApiError(error).message,
      );
    } finally {
      this.loading.set(false);
    }
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
    const id = this.id();
    const body = { nome: this.nome, soprannome: this.soprannome || null };
    try {
      const saved = id
        ? await this.api.update(id, { ...body, revision: this.revision })
        : await this.api.create(body);
      await this.router.navigate(['/fantini', saved.id]);
    } catch (error) {
      const { message, fields } = toApiError(error);
      this.fieldErrors.set(fields);
      this.error.set(message);
    } finally {
      this.saving.set(false);
    }
  }
}
