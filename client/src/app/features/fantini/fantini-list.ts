import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { FantiniApi, type FantiniQuery, winRate } from '../../core/api/fantini-api';
import { valueOf } from '../../core/api/palii-api';
import { AuthService } from '../../core/auth/auth.service';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../../core/layout/buttons';
import { Icon, ICONS } from '../../core/layout/icon';
import { Spinner } from '../../core/layout/spinner';

const FIELD =
  'w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 shadow-sm focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20';

/** Anagrafica dei fantini: ricerca per nome o soprannome, dal più recente. */
@Component({
  selector: 'app-fantini-list',
  imports: [RouterLink, Icon, Spinner],
  template: `
    <section class="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-stone-900">Fantini</h1>
          <p class="mt-1 text-sm text-stone-600">I fantini dell'archivio, con i Palii corsi e vinti.</p>
        </div>
        @if (canEdit()) {
          <a routerLink="nuovo" [class]="primary">
            <app-icon [paths]="icons.plus" class="mr-1.5 size-4" /> Nuovo fantino
          </a>
        }
      </div>

      <form class="mt-6 rounded-xl border border-stone-200 bg-white p-4 shadow-sm" (submit)="$event.preventDefault()" role="search">
        <label class="relative block">
          <span class="sr-only">Cerca fantino</span>
          <app-icon [paths]="icons.search" class="absolute top-2.5 left-3 size-4 text-stone-400" />
          <input
            type="search"
            [class]="field + ' pl-9'"
            placeholder="Nome o soprannome"
            [value]="search()"
            (input)="onSearch($any($event.target).value)"
          />
        </label>
        <label class="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            class="size-4 rounded border-stone-300 accent-amber-700"
            [checked]="query().vincitori === '1'"
            (change)="onWinners($any($event.target).checked)"
          />
          Solo chi ha vinto
        </label>
      </form>

      <p class="mt-4 min-h-6 text-sm text-stone-600">
        @if (loaded(); as l) {
          {{ l.total === 1 ? '1 fantino' : l.total + ' fantini' }}
        }
      </p>

      @if (fantini.error()) {
        <p class="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          Impossibile caricare i fantini.
        </p>
      } @else if (fantini.isLoading() && !fantini.hasValue()) {
        <app-spinner label="Caricamento dei fantini…" />
      } @else if ((loaded()?.total ?? 0) === 0) {
        <p class="mt-6 rounded-xl border border-dashed border-stone-300 p-8 text-center text-stone-500">
          Nessun fantino trovato.
        </p>
      } @else {
        <div class="mt-2 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm" [class.opacity-60]="fantini.isLoading()">
          <div
            class="hidden grid-cols-[1.2fr_1.5fr_4rem_4rem_4rem_7rem] gap-4 border-b border-stone-200 bg-stone-50 px-4 py-2 text-xs font-medium tracking-wide text-stone-500 uppercase md:grid"
            aria-hidden="true"
          >
            <span>Soprannome</span><span>Nome</span><span class="text-right">Palii</span><span class="text-right">Vinti</span
            ><span class="text-right">%</span><span class="text-right">Anni</span>
          </div>
          <ul class="divide-y divide-stone-200">
            @for (f of loaded()?.items ?? []; track f.id) {
              <li>
                <a
                  [routerLink]="[f.id]"
                  class="grid grid-cols-2 gap-x-4 gap-y-1 px-4 py-3 hover:bg-amber-50/60 md:grid-cols-[1.2fr_1.5fr_4rem_4rem_4rem_7rem] md:items-center"
                >
                  <span class="font-medium text-stone-900">{{ f.soprannome || '—' }}</span>
                  <span class="text-right text-sm text-stone-700 md:text-left">{{ f.nome }}</span>
                  <span class="text-sm text-stone-600 tabular-nums md:text-right">
                    <span class="md:hidden">Palii </span>{{ f.palii }}
                  </span>
                  <span class="text-right text-sm tabular-nums" [class.font-semibold]="f.vittorie > 0" [class.text-amber-900]="f.vittorie > 0">
                    <span class="font-normal text-stone-600 md:hidden">Vinti </span>{{ f.vittorie }}
                  </span>
                  <span class="text-sm text-stone-600 tabular-nums md:text-right">
                    @if (f.vittorie > 0) {
                      {{ rate(f) }}<span class="md:hidden"> di vittorie</span>
                    }
                  </span>
                  <span class="text-right text-sm text-stone-500 tabular-nums">
                    @if (f.firstYear) {
                      {{ f.firstYear === f.lastYear ? f.firstYear : f.firstYear + '–' + f.lastYear }}
                    }
                  </span>
                </a>
              </li>
            }
          </ul>
        </div>

        @if (pages() > 1) {
          <nav class="mt-4 flex items-center justify-between gap-2" aria-label="Pagine">
            <button type="button" [class]="secondary" [disabled]="page() <= 1" (click)="goToPage(page() - 1)">
              <app-icon [paths]="icons.chevronLeft" class="mr-1 size-4" /> Precedente
            </button>
            <span class="text-sm text-stone-600">Pagina {{ page() }} di {{ pages() }}</span>
            <button type="button" [class]="secondary" [disabled]="page() >= pages()" (click)="goToPage(page() + 1)">
              Successiva <app-icon [paths]="icons.chevronRight" class="ml-1 size-4" />
            </button>
          </nav>
        }
      }
    </section>
  `,
})
export class FantiniList {
  private readonly api = inject(FantiniApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  protected readonly field = FIELD;
  protected readonly primary = BUTTON_PRIMARY;
  protected readonly secondary = BUTTON_SECONDARY;
  protected readonly icons = ICONS;
  protected readonly rate = winRate;
  protected readonly canEdit = computed(() => this.auth.can('palii.edit'));

  protected readonly query = toSignal(
    this.route.queryParamMap.pipe(
      map(
        (params): FantiniQuery => ({
          q: params.get('q') ?? undefined,
          vincitori: params.get('vincitori') ?? undefined,
          pagina: params.get('pagina') ?? undefined,
        }),
      ),
    ),
    { initialValue: {} as FantiniQuery },
  );
  protected readonly fantini = this.api.list(this.query);
  protected readonly loaded = computed(() => valueOf(this.fantini));
  protected readonly page = computed(() => this.loaded()?.page ?? 1);
  protected readonly pages = computed(() => {
    const value = this.loaded();
    return value ? Math.max(1, Math.ceil(value.total / value.pageSize)) : 1;
  });

  protected readonly search = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => this.search.set(this.query().q ?? ''));
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.navigate({ q: value.trim() || null, pagina: null }), 300);
  }

  protected onWinners(only: boolean): void {
    this.navigate({ vincitori: only ? '1' : null, pagina: null });
  }

  protected goToPage(page: number): void {
    this.navigate({ pagina: page > 1 ? String(page) : null });
    globalThis.scrollTo?.({ top: 0 });
  }

  private navigate(queryParams: Record<string, string | null>): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge' });
  }
}
