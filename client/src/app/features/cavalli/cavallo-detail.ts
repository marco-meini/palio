import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CavalliApi } from '../../core/api/cavalli-api';
import { winRate } from '../../core/api/fantini-api';
import { contradaFlag, fantinoName, valueOf } from '../../core/api/palii-api';
import { AuthService } from '../../core/auth/auth.service';
import { BUTTON_SECONDARY } from '../../core/layout/buttons';
import { Icon, ICONS } from '../../core/layout/icon';
import { Spinner } from '../../core/layout/spinner';
import { type BackLink, currentBackLink } from '../../core/navigation/back-link';

const CARD = 'mt-6 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm';
const CARD_TITLE = 'border-b border-stone-200 px-4 py-3 text-base font-semibold text-stone-900';
const TH = 'px-3 py-2 text-left text-xs font-medium tracking-wide text-stone-500 uppercase';
const TD = 'px-3 py-2 text-sm text-stone-700';

/** Scheda di un cavallo: nome, Palii corsi e storico delle correzioni. */
@Component({
  selector: 'app-cavallo-detail',
  imports: [DatePipe, RouterLink, Icon, Spinner],
  template: `
    <section class="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <a [routerLink]="back()?.url ?? '/cavalli'" class="text-sm text-amber-800 hover:underline">← {{ back()?.label ?? 'Cavalli' }}</a>

      @if (cavallo.error()) {
        <p class="mt-8 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {{ errorMessage() }}
        </p>
      } @else if (!cavallo.hasValue()) {
        <app-spinner />
      } @else if (detail(); as f) {
        <header class="mt-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <div class="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 class="text-2xl font-semibold tracking-tight text-stone-900">{{ f.nome }}</h1>
              @if (f.modificatoAMano) {
                <p class="mt-2 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800">
                  Nome corretto a mano: l'import da ilpalio.siena.it non lo riscrive
                </p>
              }
            </div>
            @if (canEdit()) {
              <a [routerLink]="['/cavalli', f.id, 'modifica']" [class]="secondary">
                <app-icon [paths]="icons.pencil" class="mr-1.5 size-4" /> Modifica
              </a>
            }
          </div>
          <dl class="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <dt class="text-stone-500">Palii corsi</dt>
              <dd class="mt-0.5 text-lg font-semibold text-stone-900 tabular-nums">{{ f.palii }}</dd>
            </div>
            <div>
              <dt class="text-stone-500">Vinti</dt>
              <dd class="mt-0.5 text-lg font-semibold text-amber-900 tabular-nums">
{{ f.vittorie }}</dd>
            </div>
            <div>
              <dt class="text-stone-500">% vittorie</dt>
              <dd class="mt-0.5 text-lg font-semibold text-stone-900 tabular-nums">{{ rate(f) ?? '—' }}</dd>
            </div>
            <div>
              <dt class="text-stone-500">Anni</dt>
              <dd class="mt-0.5 text-lg font-semibold text-stone-900 tabular-nums">
                @if (f.firstYear) {
                  {{ f.firstYear === f.lastYear ? f.firstYear : f.firstYear + '–' + f.lastYear }}
                } @else {
                  —
                }
              </dd>
            </div>
          </dl>
        </header>

        <section [class]="card" aria-labelledby="cavallo-palii">
          <h2 id="cavallo-palii" [class]="cardTitle">Palii</h2>
          @if (f.corsi.length) {
            <div class="overflow-x-auto">
              <table class="w-full">
                <thead class="bg-stone-50">
                  <tr>
                    <th [class]="th">Data</th>
                    <th [class]="th">Palio</th>
                    <th [class]="th">Contrada</th>
                    <th [class]="th">Fantino</th>
                    <th [class]="th">Proprietario</th>
                    <th [class]="th"><span class="sr-only">Esito</span></th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-stone-100">
                  @for (c of f.corsi; track c.palioId + c.contrada) {
                    <tr class="hover:bg-amber-50/60">
                      <td [class]="td + ' whitespace-nowrap tabular-nums'">
                        <a [routerLink]="['/palii', c.palioId]" [state]="{ back: { url: '/cavalli/' + f.id, label: f.nome } }" class="text-amber-800 hover:underline">
                          {{ c.date | date: 'd MMM y' : 'UTC' }}
                        </a>
                      </td>
                      <td [class]="td">{{ c.name }}</td>
                      <td [class]="td">
                        <span class="flex items-center gap-2">
                          <img [src]="flag(c.contrada)" alt="" class="size-6 shrink-0 rounded-sm object-cover" loading="lazy" />
                          {{ c.contrada }}
                        </span>
                      </td>
                      <td [class]="td">
                        @if (c.fantino; as fa) {
                          <a [routerLink]="['/fantini', fa.id]" class="hover:text-amber-800 hover:underline">{{ fantino(fa) }}</a>
                        } @else {
                          —
                        }
                      </td>
                      <td [class]="td">{{ c.proprietario || '—' }}</td>
                      <td [class]="td">
                        @if (c.vincitrice) {
                          <span class="font-semibold text-amber-900">Vinto</span>
                        } @else if (c.nonPartecipa) {
                          <span class="text-stone-400">N.P.</span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          } @else {
            <p class="px-4 py-3 text-sm text-stone-500">Nessun Palio corso.</p>
          }
        </section>

        @if (historyItems().length) {
          <section [class]="card" aria-labelledby="cavallo-storico">
            <h2 id="cavallo-storico" [class]="cardTitle">Storico modifiche</h2>
            <ul class="divide-y divide-stone-100">
              @for (h of historyItems(); track h.id) {
                <li class="px-4 py-3">
                  <p class="text-sm text-stone-700">
                    <span class="font-medium text-stone-900">{{ h.user }}</span>, {{ h.at | date: 'd MMM y, HH:mm' }}
                  </p>
                  <table class="mt-1 w-full text-sm">
                    <tbody>
                      @for (c of h.changes; track $index) {
                        <tr>
                          <td class="py-0.5 pr-3 text-stone-500">{{ c.field }}</td>
                          <td class="py-0.5 pr-3 text-stone-400 line-through">{{ c.before ?? '—' }}</td>
                          <td class="py-0.5 text-stone-900">{{ c.after ?? '—' }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </li>
              }
            </ul>
          </section>
        }
      }
    </section>
  `,
})
export class CavalloDetail {
  private readonly api = inject(CavalliApi);
  private readonly auth = inject(AuthService);

  /** Path param `:id`. */
  readonly id = input<string>();

  protected readonly icons = ICONS;
  /** Pagina da cui si è arrivati (es. un Palio), altrimenti l'elenco. */
  protected readonly back = signal<BackLink | null>(currentBackLink());
  protected readonly rate = winRate;
  protected readonly fantino = fantinoName;
  protected readonly secondary = BUTTON_SECONDARY;
  protected readonly card = CARD;
  protected readonly cardTitle = CARD_TITLE;
  protected readonly th = TH;
  protected readonly td = TD;
  protected readonly flag = contradaFlag;
  protected readonly canEdit = computed(() => this.auth.can('palii.edit'));

  protected readonly cavallo = this.api.get(this.id);
  protected readonly detail = computed(() => valueOf(this.cavallo));
  private readonly history = this.api.history(this.id);
  protected readonly historyItems = computed(() => valueOf(this.history) ?? []);

  protected readonly errorMessage = computed(() => {
    const error = this.cavallo.error();
    return error instanceof HttpErrorResponse && error.status === 404
      ? 'Cavallo non trovato.'
      : 'Impossibile caricare il cavallo.';
  });
}
