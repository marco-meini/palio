import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, type OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  PaliiApi,
  PROVE,
  valueOf,
  type PalioEditDto,
  type PartecipazioneEditDto,
  type ProvaEditDto,
  type ProvaEditEntryDto,
  type PersonRefDto,
} from '../../core/api/palii-api';
import { toApiError } from '../../core/api/users-api';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../../core/layout/buttons';
import { Icon, ICONS } from '../../core/layout/icon';
import { DateInput } from './date-input';
import { PersonPicker } from './person-picker';
import { Spinner } from '../../core/layout/spinner';

const INPUT =
  'w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm text-stone-900 focus:border-amber-600 focus:ring-2 focus:ring-amber-600/20 focus:outline-none disabled:bg-stone-50 disabled:text-stone-400';
const CARD = 'mt-6 rounded-xl border border-stone-200 bg-white shadow-sm';
const CARD_TITLE = 'border-b border-stone-200 px-4 py-3 text-base font-semibold text-stone-900';
const TH = 'px-2 py-2 text-left text-xs font-medium tracking-wide text-stone-500 uppercase';
const TD = 'px-2 py-1.5 align-top';

const CANAPE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function emptyPartecipazione(contradaId: number): PartecipazioneEditDto {
  return {
    contradaId,
    vincitrice: false,
    nonPartecipa: false,
    canape: null,
    ordine: null,
    estratta: false,
    estrattaDaId: null,
    ordineAssegnazione: null,
    orecchio: null,
    coscia: null,
    cavallo: null,
    proprietarioCavallo: null,
    cavalloPresoDa: null,
    fantino: null,
    ordineArrivo: null,
    giroCaduta: null,
    capitano: null,
    priore: null,
    barbaresco: null,
    mangini: [],
  };
}

/**
 * Modifica di un Palio (`palii.edit`): stesse sezioni della scheda, salvate tutte insieme. Lo
 * storico registra i campi cambiati; lo scraper non reimporta più questo Palio.
 */
@Component({
  selector: 'app-palio-edit',
  imports: [FormsModule, RouterLink, Icon, PersonPicker, DateInput, Spinner],
  template: `
    <section class="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <a [routerLink]="['/palii', id()]" class="inline-flex items-center text-sm text-amber-800 hover:underline">
        <app-icon [paths]="icons.chevronLeft" class="mr-1 size-4" /> Torna alla scheda
      </a>

      @if (loadError()) {
        <p class="mt-8 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {{ loadError() }}
        </p>
      } @else if (!draft()) {
        <app-spinner />
      } @else if (draft(); as d) {
        <h1 class="mt-3 text-2xl font-semibold tracking-tight text-stone-900">Modifica Palio</h1>
        <p class="mt-1 text-sm text-stone-600">
          Le modifiche restano nello storico del Palio, e l'import dal sito non lo sovrascrive più.
        </p>

        <form id="palio-edit" (ngSubmit)="save()" novalidate>
          <!-- Palio -->
          <section [class]="card">
            <h2 [class]="cardTitle">Palio</h2>
            <div class="grid gap-4 p-4 sm:grid-cols-3">
              <label class="block text-sm font-medium text-stone-700">
                Data
                <app-date-input [(value)]="d.date" label="Data" [field]="input + ' mt-1'" />
                @if (err('date'); as e) {
                  <span class="mt-1 block text-xs text-red-600">{{ e }}</span>
                }
              </label>
              <label class="block text-sm font-medium text-stone-700">
                Pittore del drappellone
                <input name="pittore" [(ngModel)]="d.pittore" [class]="input + ' mt-1'" />
              </label>
              <label class="flex items-center gap-2 self-end pb-2 text-sm text-stone-700">
                <input type="checkbox" name="straordinario" [(ngModel)]="d.straordinario" class="size-4 accent-amber-700" />
                Palio straordinario
              </label>
            </div>
          </section>

          <!-- Corsa -->
          <section [class]="card">
            <h2 [class]="cardTitle">Corsa</h2>
            <div class="overflow-x-auto">
              <table class="w-full min-w-[60rem]">
                <thead class="border-b border-stone-200 bg-stone-50">
                  <tr>
                    <th [class]="th">Contrada</th><th [class]="th">Corre</th><th [class]="th">Vince</th>
                    <th [class]="th + ' w-28'">Canape</th><th [class]="th">Fantino</th><th [class]="th">Cavallo</th>
                    <th [class]="th + ' w-20'">Arrivo</th><th [class]="th + ' w-24'">Caduta</th><th class="w-10"></th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-stone-100">
                  @for (c of d.contrade; track c.contradaId; let i = $index) {
                    <tr>
                      <td [class]="td + ' pt-3 text-sm font-medium text-stone-900'">{{ contradaName(c.contradaId) }}</td>
                      <td [class]="td + ' pt-2.5'">
                        <input
                          type="checkbox"
                          class="size-4 accent-amber-700"
                          [name]="'corre' + i"
                          [ngModel]="!c.nonPartecipa"
                          (ngModelChange)="setRuns(c, $event)"
                          [attr.aria-label]="contradaName(c.contradaId) + ' corre'"
                        />
                      </td>
                      <td [class]="td + ' pt-2.5'">
                        <input
                          type="radio"
                          name="vincitrice"
                          class="size-4 accent-amber-700"
                          [checked]="c.vincitrice"
                          [disabled]="c.nonPartecipa"
                          (change)="setWinner(c)"
                          [attr.aria-label]="contradaName(c.contradaId) + ' vince'"
                        />
                      </td>
                      <td [class]="td">
                        <select [name]="'canape' + i" [(ngModel)]="c.canape" [disabled]="c.nonPartecipa" [class]="input">
                          <option [ngValue]="null">—</option>
                          @for (n of canapeOptions; track n) {
                            <option [ngValue]="n">{{ n === 10 ? 'Rincorsa' : n }}</option>
                          }
                        </select>
                        @if (err('contrade.' + i + '.canape'); as e) {
                          <span class="text-xs text-red-600">{{ e }}</span>
                        }
                      </td>
                      <td [class]="td + ' min-w-44'">
                        @if (!c.nonPartecipa) {
                          <app-person-picker kind="fantini" [field]="input" [(value)]="c.fantino" [taken]="takenInPalio('fantino', c.contradaId)" [label]="'Fantino ' + contradaName(c.contradaId)" />
                        }
                        @if (err('contrade.' + i + '.fantino'); as e) {
                          <span class="text-xs text-red-600">{{ e }}</span>
                        }
                      </td>
                      <td [class]="td + ' min-w-44'">
                        @if (!c.nonPartecipa) {
                          <app-person-picker kind="cavalli" [field]="input" [(value)]="c.cavallo" [taken]="takenInPalio('cavallo', c.contradaId)" [label]="'Cavallo ' + contradaName(c.contradaId)" />
                        }
                        @if (err('contrade.' + i + '.cavallo'); as e) {
                          <span class="text-xs text-red-600">{{ e }}</span>
                        }
                      </td>
                      <td [class]="td">
                        <input type="number" min="1" max="10" [name]="'arrivo' + i" [(ngModel)]="c.ordineArrivo" [disabled]="c.nonPartecipa" [class]="input" />
                      </td>
                      <td [class]="td">
                        <select [name]="'caduta' + i" [(ngModel)]="c.giroCaduta" [disabled]="c.nonPartecipa" [class]="input">
                          <option [ngValue]="null">—</option>
                          @for (g of [1, 2, 3]; track g) {
                            <option [ngValue]="g">{{ g }}° giro</option>
                          }
                        </select>
                      </td>
                      <td [class]="td">
                        <button
                          type="button"
                          class="rounded-md p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
                          [attr.aria-label]="'Togli ' + contradaName(c.contradaId)"
                          title="Togli la contrada da questo Palio"
                          (click)="removeContrada(i)"
                        >
                          <app-icon [paths]="icons.close" class="size-4" />
                        </button>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (missingContrade().length > 0) {
              <div class="flex flex-wrap items-center gap-2 border-t border-stone-100 px-4 py-3">
                <select [class]="input + ' max-w-48'" #add aria-label="Contrada da aggiungere">
                  @for (c of missingContrade(); track c.id) {
                    <option [value]="c.id">{{ c.name }}</option>
                  }
                </select>
                <button type="button" [class]="secondary" (click)="addContrada(+add.value)">
                  <app-icon [paths]="icons.plus" class="mr-1 size-4" /> Aggiungi contrada
                </button>
              </div>
            }
            @if (err('contrade'); as e) {
              <p class="border-t border-stone-100 px-4 py-2 text-sm text-red-600">{{ e }}</p>
            }
          </section>

          <!-- Estrazione e tratta -->
          <section [class]="card">
            <h2 [class]="cardTitle">Estrazione e tratta</h2>
            <div class="overflow-x-auto">
              <table class="w-full min-w-[64rem]">
                <thead class="border-b border-stone-200 bg-stone-50">
                  <tr>
                    <th [class]="th">Contrada</th>
                    <th [class]="th + ' w-20'" title="Ordine di estrazione: posto alle trifore">Trifore</th>
                    <th [class]="th">Estratta</th><th [class]="th + ' w-36'">Estratta da</th>
                    <th [class]="th + ' w-20'" title="Ordine di assegnazione del cavallo">Assegn.</th>
                    <th [class]="th + ' w-20'">Orecchio</th><th [class]="th + ' w-20'">Coscia</th>
                    <th [class]="th">Proprietario</th><th [class]="th">Preso da</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-stone-100">
                  @for (c of d.contrade; track c.contradaId; let i = $index) {
                    <tr>
                      <td [class]="td + ' pt-3 text-sm font-medium text-stone-900'">{{ contradaName(c.contradaId) }}</td>
                      <td [class]="td"><input type="number" min="1" max="10" [name]="'ordine' + i" [(ngModel)]="c.ordine" [class]="input" /></td>
                      <td [class]="td + ' pt-2.5'">
                        <input type="checkbox" class="size-4 accent-amber-700" [name]="'estratta' + i" [(ngModel)]="c.estratta" [attr.aria-label]="contradaName(c.contradaId) + ' estratta'" />
                      </td>
                      <td [class]="td">
                        <select [name]="'estrattaDa' + i" [(ngModel)]="c.estrattaDaId" [class]="input">
                          <option [ngValue]="null">—</option>
                          @for (o of contrade(); track o.id) {
                            <option [ngValue]="o.id">{{ o.name }}</option>
                          }
                        </select>
                      </td>
                      <td [class]="td"><input type="number" min="1" max="10" [name]="'assegn' + i" [(ngModel)]="c.ordineAssegnazione" [disabled]="c.nonPartecipa" [class]="input" /></td>
                      <td [class]="td"><input type="number" min="1" [name]="'orecchio' + i" [(ngModel)]="c.orecchio" [disabled]="c.nonPartecipa" [class]="input" /></td>
                      <td [class]="td"><input type="number" min="1" [name]="'coscia' + i" [(ngModel)]="c.coscia" [disabled]="c.nonPartecipa" [class]="input" /></td>
                      <td [class]="td"><input [name]="'proprietario' + i" [(ngModel)]="c.proprietarioCavallo" [disabled]="c.nonPartecipa" [class]="input" /></td>
                      <td [class]="td"><input [name]="'presoDa' + i" [(ngModel)]="c.cavalloPresoDa" [disabled]="c.nonPartecipa" [class]="input" /></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>

          <!-- Dirigenze -->
          <section [class]="card">
            <h2 [class]="cardTitle">Dirigenze</h2>
            <div class="overflow-x-auto">
              <table class="w-full min-w-[56rem]">
                <thead class="border-b border-stone-200 bg-stone-50">
                  <tr>
                    <th [class]="th">Contrada</th><th [class]="th">Capitano</th><th [class]="th">Priore</th>
                    <th [class]="th">Barbaresco</th><th [class]="th">Mangini</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-stone-100">
                  @for (c of d.contrade; track c.contradaId; let i = $index) {
                    <tr>
                      <td [class]="td + ' pt-3 text-sm font-medium text-stone-900'">{{ contradaName(c.contradaId) }}</td>
                      <td [class]="td"><app-person-picker kind="capitani" [field]="input" [(value)]="c.capitano" [label]="'Capitano ' + contradaName(c.contradaId)" /></td>
                      <td [class]="td"><app-person-picker kind="priori" [field]="input" [(value)]="c.priore" [label]="'Priore ' + contradaName(c.contradaId)" /></td>
                      <td [class]="td"><app-person-picker kind="barbareschi" [field]="input" [(value)]="c.barbaresco" [label]="'Barbaresco ' + contradaName(c.contradaId)" /></td>
                      <td [class]="td + ' min-w-64'">
                        @if (c.mangini.length > 0) {
                          <ul class="mb-1.5 flex flex-wrap gap-1.5">
                            @for (m of c.mangini; track m.id) {
                              <li class="flex items-center gap-1 rounded-full bg-stone-100 py-0.5 pr-1 pl-2.5 text-sm text-stone-800">
                                {{ m.nome }}
                                <button
                                  type="button"
                                  class="rounded-full px-1 text-stone-500 hover:bg-stone-200 hover:text-stone-900"
                                  [attr.aria-label]="'Togli ' + m.nome"
                                  (click)="removeMangino(c, m.id)"
                                >×</button>
                              </li>
                            }
                          </ul>
                        }
                        <app-person-picker
                          kind="mangini"
                          [field]="input"
                          [clearOnPick]="true"
                          [taken]="manginiTaken(c)"
                          placeholder="Aggiungi un mangino"
                          [label]="'Mangini ' + contradaName(c.contradaId)"
                          (valueChange)="addMangino(c, $event)"
                        />
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>

          <!-- Prove -->
          <section [class]="card">
            <h2 [class]="cardTitle">Prove</h2>
            @for (p of d.prove; track p.numero; let pi = $index) {
              <div class="border-b border-stone-100 px-4 py-3">
                <div class="flex items-center justify-between">
                  <h3 class="text-sm font-semibold text-stone-800">{{ provaName(p.numero) }}</h3>
                  <button type="button" class="text-sm text-red-700 hover:underline" (click)="removeProva(pi)">
                    Togli la prova
                  </button>
                </div>
                <div class="mt-2 overflow-x-auto">
                  <table class="w-full min-w-[36rem]">
                    <tbody class="divide-y divide-stone-100">
                      @for (c of d.contrade; track c.contradaId) {
                        <tr>
                          <td [class]="td + ' w-36 pt-3 text-sm text-stone-900'">{{ contradaName(c.contradaId) }}</td>
                          @if (entryOf(p, c.contradaId); as e) {
                            <td [class]="td + ' w-20 pt-2.5'">
                              <label class="flex items-center gap-1 text-xs text-stone-600">
                                <input type="checkbox" class="size-4 accent-amber-700" [name]="'np' + pi + '-' + c.contradaId" [(ngModel)]="e.nonPartecipa" />
                                N.P.
                              </label>
                            </td>
                            <td [class]="td + ' w-28'">
                              <select [name]="'pc' + pi + '-' + c.contradaId" [(ngModel)]="e.canape" [disabled]="e.nonPartecipa" [class]="input" [attr.aria-label]="'Canape ' + contradaName(c.contradaId)">
                                <option [ngValue]="null">—</option>
                                @for (n of canapeOptions; track n) {
                                  <option [ngValue]="n">{{ n === 10 ? 'Rincorsa' : n }}</option>
                                }
                              </select>
                            </td>
                            <td [class]="td">
                              @if (!e.nonPartecipa) {
                                <app-person-picker kind="fantini" [field]="input" [(value)]="e.fantino" [taken]="takenInProva(p, c.contradaId)" [label]="'Fantino in prova ' + contradaName(c.contradaId)" />
                              }
                            </td>
                            <td [class]="td + ' w-10'">
                              <button
                                type="button"
                                class="rounded-md p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-700"
                                [attr.aria-label]="'Togli ' + contradaName(c.contradaId) + ' dalla prova'"
                                (click)="removeEntry(p, c.contradaId)"
                              >
                                <app-icon [paths]="icons.close" class="size-4" />
                              </button>
                            </td>
                          } @else {
                            <td [class]="td" colspan="4">
                              <button type="button" class="text-sm text-amber-800 hover:underline" (click)="addEntry(p, c)">
                                + Aggiungi alla prova
                              </button>
                            </td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            } @empty {
              <p class="px-4 py-3 text-sm text-stone-500">Nessuna prova registrata.</p>
            }
            @if (missingProve().length > 0) {
              <div class="flex flex-wrap items-center gap-2 px-4 py-3">
                <select [class]="input + ' max-w-48'" #addProvaSelect aria-label="Prova da aggiungere">
                  @for (n of missingProve(); track n) {
                    <option [value]="n">{{ provaName(n) }}</option>
                  }
                </select>
                <button type="button" [class]="secondary" (click)="addProva(+addProvaSelect.value)">
                  <app-icon [paths]="icons.plus" class="mr-1 size-4" /> Aggiungi prova
                </button>
              </div>
            }
          </section>
        </form>

        @if (errorList().length > 0) {
          <section class="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <h2 class="font-semibold">Da correggere</h2>
            <ul class="mt-1 list-disc pl-5">
              @for (e of errorList(); track e) {
                <li>{{ e }}</li>
              }
            </ul>
          </section>
        }

        <div class="sticky bottom-0 z-30 -mx-4 mt-6 border-t border-stone-200 bg-white/95 backdrop-blur sm:-mx-6">
          <div class="flex flex-wrap items-center justify-end gap-3 px-4 py-3 sm:px-6">
            @if (error(); as e) {
              <p class="mr-auto text-sm text-red-700" role="alert">{{ e }}</p>
            }
            <a [routerLink]="['/palii', id()]" [class]="secondary">Annulla</a>
            <button type="submit" form="palio-edit" [class]="primary" [disabled]="saving()">
              {{ saving() ? 'Salvataggio…' : 'Salva' }}
            </button>
          </div>
        </div>
      }
    </section>
  `,
})
export class PalioEdit implements OnInit {
  /** Path param `:id`. */
  readonly id = input.required<string>();

  private readonly api = inject(PaliiApi);
  private readonly router = inject(Router);

  protected readonly icons = ICONS;
  protected readonly input = INPUT;
  protected readonly card = CARD;
  protected readonly cardTitle = CARD_TITLE;
  protected readonly th = TH;
  protected readonly td = TD;
  protected readonly primary = BUTTON_PRIMARY;
  protected readonly secondary = BUTTON_SECONDARY;
  protected readonly canapeOptions = CANAPE;

  private readonly filters = this.api.filters();
  protected readonly contrade = computed(() => valueOf(this.filters)?.contrade ?? []);

  /** La scheda che si sta modificando (gli input la cambiano sul posto). */
  protected readonly draft = signal<PalioEditDto | null>(null);
  /** Cambia a ogni aggiunta o rimozione, per ricalcolare gli elenchi qui sotto. */
  private readonly shape = signal(0);
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  private readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly saving = signal(false);

  /** Errori del server, con la contrada e la prova al posto degli indici. */
  protected readonly errorList = computed(() =>
    Object.entries(this.fieldErrors()).map(([path, message]) => `${this.describe(path)}: ${message}`),
  );

  protected readonly missingContrade = computed(() => {
    this.shape();
    const used = new Set(this.draft()?.contrade.map((c) => c.contradaId));
    return this.contrade().filter((c) => !used.has(c.id));
  });
  protected readonly missingProve = computed(() => {
    this.shape();
    const used = new Set(this.draft()?.prove.map((p) => p.numero));
    return [1, 2, 3, 4, 5, 6].filter((n) => !used.has(n));
  });

  ngOnInit(): void {
    this.api.getEdit(this.id()).then(
      (dto) => this.draft.set(dto),
      (error: unknown) =>
        this.loadError.set(
          error instanceof HttpErrorResponse && error.status === 404 ? 'Palio non trovato.' : toApiError(error).message,
        ),
    );
  }

  protected contradaName(id: number): string {
    return this.contrade().find((c) => c.id === id)?.name ?? `#${id}`;
  }

  /** Fantini o cavalli già scelti per le altre contrade del Palio. */
  protected takenInPalio(kind: 'fantino' | 'cavallo', contradaId: number): Map<number, string> {
    const others = (this.draft()?.contrade ?? []).filter((c) => c.contradaId !== contradaId);
    return this.takenBy(`${kind}:${contradaId}`, others.map((c) => ({ contradaId: c.contradaId, person: c[kind] })));
  }

  /** Fantini già scelti per le altre contrade nella stessa prova. */
  protected takenInProva(prova: ProvaEditDto, contradaId: number): Map<number, string> {
    const others = prova.entries.filter((e) => e.contradaId !== contradaId);
    return this.takenBy(
      `prova${prova.numero}:${contradaId}`,
      others.map((e) => ({ contradaId: e.contradaId, person: e.fantino })),
    );
  }

  /** Stessa mappa finché il contenuto non cambia (il template la chiede a ogni controllo). */
  private readonly takenCache = new Map<string, { key: string; map: Map<number, string> }>();

  private takenBy(slot: string, rows: { contradaId: number; person: PersonRefDto | null }[]): Map<number, string> {
    const taken = new Map<number, string>();
    for (const r of rows) if (r.person) taken.set(r.person.id, this.contradaName(r.contradaId));
    const key = [...taken].join(';');
    const cached = this.takenCache.get(slot);
    if (cached?.key === key) return cached.map;
    this.takenCache.set(slot, { key, map: taken });
    return taken;
  }

  protected provaName(numero: number): string {
    return PROVE[numero - 1] ?? `Prova ${numero}`;
  }

  private describe(path: string): string {
    const d = this.draft();
    const parts = path.split('.');
    if (parts[0] === 'contrade' && parts[1] !== undefined && d) {
      const c = d.contrade[Number(parts[1])];
      return [c ? this.contradaName(c.contradaId) : 'Contrada', ...parts.slice(2)].join(' · ');
    }
    if (parts[0] === 'prove' && parts[1] !== undefined && d) {
      const p = d.prove[Number(parts[1])];
      const e = parts[2] === 'entries' && p ? p.entries[Number(parts[3])] : undefined;
      return [
        p ? this.provaName(p.numero) : 'Prova',
        ...(e ? [this.contradaName(e.contradaId), ...parts.slice(4)] : parts.slice(2)),
      ].join(' · ');
    }
    return { date: 'Data', pittore: 'Pittore', revision: 'Versione', contrade: 'Contrade' }[path] ?? path;
  }

  protected err(path: string): string | undefined {
    return this.fieldErrors()[path];
  }

  protected addMangino(c: PartecipazioneEditDto, mangino: PersonRefDto | null): void {
    if (mangino && !c.mangini.some((m) => m.id === mangino.id)) c.mangini = [...c.mangini, mangino];
  }

  protected removeMangino(c: PartecipazioneEditDto, id: number): void {
    c.mangini = c.mangini.filter((m) => m.id !== id);
  }

  /** Mangini già nella contrada: nell'elenco si vedono ma non si scelgono di nuovo. */
  protected manginiTaken(c: PartecipazioneEditDto): Map<number, string> {
    return this.takenBy(
      `mangini:${c.contradaId}`,
      c.mangini.map((m) => ({ contradaId: c.contradaId, person: m })),
    );
  }

  protected setRuns(c: PartecipazioneEditDto, runs: boolean): void {
    c.nonPartecipa = !runs;
    if (!runs) c.vincitrice = false;
  }

  protected setWinner(winner: PartecipazioneEditDto): void {
    for (const c of this.draft()!.contrade) c.vincitrice = c === winner;
  }

  protected addContrada(id: number): void {
    if (!id) return;
    this.draft()!.contrade.push(emptyPartecipazione(id));
    this.shape.update((n) => n + 1);
  }

  protected removeContrada(index: number): void {
    const d = this.draft()!;
    const [removed] = d.contrade.splice(index, 1);
    for (const p of d.prove) p.entries = p.entries.filter((e) => e.contradaId !== removed?.contradaId);
    this.fieldErrors.set({});
    this.shape.update((n) => n + 1);
  }

  protected entryOf(prova: ProvaEditDto, contradaId: number): ProvaEditEntryDto | undefined {
    return prova.entries.find((e) => e.contradaId === contradaId);
  }

  protected addEntry(prova: ProvaEditDto, c: PartecipazioneEditDto): void {
    prova.entries.push({
      contradaId: c.contradaId,
      canape: null,
      nonPartecipa: c.nonPartecipa,
      fantino: c.fantino ? { ...c.fantino } : null,
    });
  }

  protected removeEntry(prova: ProvaEditDto, contradaId: number): void {
    prova.entries = prova.entries.filter((e) => e.contradaId !== contradaId);
  }

  /** Prova nuova con tutte le contrade del Palio e i loro fantini. */
  protected addProva(numero: number): void {
    if (!numero) return;
    const d = this.draft()!;
    d.prove.push({ numero, entries: [] });
    const prova = d.prove[d.prove.length - 1]!;
    for (const c of d.contrade) this.addEntry(prova, c);
    d.prove.sort((a, b) => a.numero - b.numero);
    this.shape.update((n) => n + 1);
  }

  protected removeProva(index: number): void {
    this.draft()!.prove.splice(index, 1);
    this.shape.update((n) => n + 1);
  }

  protected async save(): Promise<void> {
    const d = this.draft();
    if (!d || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.fieldErrors.set({});
    try {
      await this.api.save(this.id(), d);
      await this.router.navigate(['/palii', this.id()]);
    } catch (error) {
      const { message, fields } = toApiError(error);
      this.fieldErrors.set(fields);
      const count = Object.keys(fields).length;
      this.error.set(count > 0 ? `${message}: vedi «Da correggere».` : message);
    } finally {
      this.saving.set(false);
    }
  }
}
