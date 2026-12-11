import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import {
  canapeLabel,
  fantinoFullName,
  fantinoName,
  type PalioDetailDto,
  type PalioEditDto,
  type PartecipazioneDto,
} from '../../core/api/palii-api';
import { PaliiList } from './palii-list';
import { PalioDetail } from './palio-detail';
import { formatItalianDate, parseItalianDate } from './date-input';
import { PalioEdit } from './palio-edit';
import { PersonPicker } from './person-picker';

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('Palii: formati', () => {
  it('fantino col soprannome, canape 10 = rincorsa', () => {
    expect(fantinoName({ id: 1, nome: 'Andrea Degortes', soprannome: 'Aceto' })).toBe('Aceto');
    expect(fantinoName({ id: 2, nome: 'Mario Rossi', soprannome: null })).toBe('Mario Rossi');
    expect(fantinoFullName({ id: 1, nome: 'Andrea Degortes', soprannome: 'Aceto' })).toBe('Andrea Degortes detto Aceto');
    expect(canapeLabel(10)).toBe('Rincorsa');
    expect(canapeLabel(3)).toBe('3');
  });
});

describe('PaliiList', () => {
  it('chiede i Palii con i filtri della query string e li mostra', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { queryParamMap: of(convertToParamMap({ vincitrice: '12', q: 'Aceto' })) },
        },
      ],
    });
    const fixture = TestBed.createComponent(PaliiList);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await flush();

    http.expectOne('/api/palii/filtri').flush({ contrade: [{ id: 12, name: 'Onda' }], yearMin: 1633, yearMax: 2025 });
    const list = http.expectOne((r) => r.url === '/api/palii');
    expect(list.request.params.get('vincitrice')).toBe('12');
    expect(list.request.params.get('q')).toBe('Aceto');
    expect(list.request.params.has('annoDa')).toBe(false);
    list.flush({
      items: [
        {
          id: 1,
          date: '1990-08-16',
          name: "Palio dell'Assunta",
          straordinario: false,
          pittore: null,
          winner: { contrada: 'Onda', fantino: { nome: 'Andrea Degortes', soprannome: 'Aceto' }, cavallo: 'Uberta' },
        },
      ],
      total: 1,
      page: 1,
      pageSize: 50,
    });
    await flush();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('1 Palio');
    expect(text).toContain('Onda');
    expect(text).toContain('Aceto');
    expect(text).toContain('Azzera i filtri');
  });
});

describe('PalioDetail', () => {
  const partecipazione = (over: Partial<PartecipazioneDto>): PartecipazioneDto => ({
    contrada: 'Onda',
    vincitrice: false,
    nonPartecipa: false,
    canape: null,
    ordine: null,
    estratta: false,
    estrattaDa: null,
    ordineAssegnazione: null,
    orecchio: null,
    coscia: null,
    cavallo: null,
    cavalloId: null,
    proprietarioCavallo: null,
    cavalloPresoDa: null,
    fantino: null,
    ordineArrivo: null,
    giroCaduta: null,
    capitano: null,
    priore: null,
    barbaresco: null,
    mangini: [],
    ...over,
  });

  it('ordine d\'arrivo con la vincitrice in testa e la caduta', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: '7' })) } },
      ],
    });
    const fixture = TestBed.createComponent(PalioDetail);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await flush();

    const detail: PalioDetailDto = {
      id: 7,
      date: '1990-08-16',
      name: "Palio dell'Assunta",
      straordinario: false,
      pittore: 'Un pittore',
      winner: { contrada: 'Onda', fantino: { id: 5, nome: 'Andrea Degortes', soprannome: 'Aceto' }, cavallo: 'Uberta', cavalloId: 8 },
      previousId: 6,
      nextId: null,
      contrade: [
        partecipazione({ contrada: 'Torre', canape: 10, ordineArrivo: 2, giroCaduta: 3 }),
        partecipazione({
          contrada: 'Onda',
          vincitrice: true,
          canape: 4,
          ordineArrivo: 1,
          fantino: { id: 5, nome: 'Andrea Degortes', soprannome: 'Aceto' },
          cavallo: 'Uberta',
          cavalloId: 8,
        }),
      ],
      prove: [],
    };
    http.expectOne('/api/palii/7').flush(detail);
    await flush();
    fixture.detectChanges();

    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');
    expect(rows[0]).toContain('Onda');
    expect(rows[0]).toContain('Vince');
    expect(rows[1]).toContain('Rincorsa');
    expect(rows[1]).toContain('Cade al 3° giro');
    expect(fixture.nativeElement.textContent).not.toContain('Prove');
    expect(fixture.nativeElement.textContent).toContain('Precedente');

    // fantino e cavallo portano alle loro schede, che poi tornano a questo Palio
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('a[href="/fantini/5"]').length).toBeGreaterThan(0);
    const cavallo = el.querySelector<HTMLAnchorElement>('a[href="/cavalli/8"]')!;
    cavallo.click();
    expect(navigate.mock.calls[0]?.[1]?.state).toEqual({ back: { url: '/palii/7', label: "Palio dell'Assunta 1990" } });
  });

  it('arrivando dalla scheda di un fantino si torna lì, non all\'elenco', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: '7' })) } },
      ],
    });
    history.replaceState({ back: { url: '/fantini/1', label: 'Aceto' } }, '');
    try {
      const fixture = TestBed.createComponent(PalioDetail);
      fixture.detectChanges();
      const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
      expect(link.getAttribute('href')).toBe('/fantini/1');
      expect(link.textContent).toContain('Aceto');
    } finally {
      history.replaceState(null, '');
    }
  });

  it('se lo storico non si legge la scheda resta intera (bandiera, righe)', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: '7' })) } },
      ],
    });
    const fixture = TestBed.createComponent(PalioDetail);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await flush();
    http.expectOne('/api/palii/7/storico').flush({ message: 'boom' }, { status: 500, statusText: 'Error' });
    http.expectOne('/api/palii/7').flush({
      id: 7,
      date: '2026-08-17',
      name: "Palio dell'Assunta",
      straordinario: false,
      pittore: null,
      winner: { contrada: 'Nicchio', fantino: null, cavallo: null, cavalloId: null },
      previousId: null,
      nextId: null,
      contrade: [partecipazione({ contrada: 'Nicchio', vincitrice: true, canape: 4, ordineArrivo: 1 })],
      prove: [],
    } satisfies PalioDetailDto);
    await flush();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('header img')?.getAttribute('src')).toBe('contrade/nicchio.webp');
    expect(el.querySelectorAll('tbody tr').length).toBeGreaterThan(0);
    expect(el.textContent).not.toContain('Storico modifiche');
  });
});

describe('Data in italiano', () => {
  it('gg/mm/aaaa ↔ YYYY-MM-DD', () => {
    expect(formatItalianDate('2026-08-18')).toBe('18/08/2026');
    expect(parseItalianDate('18/08/2026')).toBe('2026-08-18');
    expect(parseItalianDate(' 2.7.1990 ')).toBe('1990-07-02');
    expect(parseItalianDate('16-8-1990')).toBe('1990-08-16');
    expect(parseItalianDate('30/02/2026')).toBeNull();
    expect(parseItalianDate('08/18/2026')).toBeNull();
  });
});

describe('PersonPicker', () => {
  it('si sceglie solo dall\'anagrafica: niente risultati = nessuna scelta', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PersonPicker);
    fixture.componentRef.setInput('kind', 'fantini');
    fixture.componentRef.setInput('value', { id: 1, nome: 'Andrea Degortes', soprannome: 'Aceto' });
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;

    input.value = 'Zzz';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 300));
    http.expectOne((r) => r.url === '/api/palii/anagrafica/fantini').flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Nessun fantino trovato per «Zzz»');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(fixture.componentInstance.value()).toEqual({ id: 1, nome: 'Andrea Degortes', soprannome: 'Aceto' });
    expect(input.value).toBe('Aceto');
  });
});

describe('PersonPicker: già scelto', () => {
  it('il fantino di un\'altra contrada si vede ma non si sceglie', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PersonPicker);
    fixture.componentRef.setInput('kind', 'fantini');
    fixture.componentRef.setInput('taken', new Map([[1, 'Onda']]));
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;

    input.value = 'Ace';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 300));
    http
      .expectOne((r) => r.url === '/api/palii/anagrafica/fantini')
      .flush([{ id: 1, nome: 'Andrea Degortes', soprannome: 'Aceto', lastYear: 1996 }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('già con Onda');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    (fixture.nativeElement as HTMLElement).querySelector('li')!.dispatchEvent(new Event('mousedown'));
    expect(fixture.componentInstance.value()).toBeNull();
  });
});

describe('PersonPicker: dirigenze', () => {
  it('capitano non trovato: si aggiunge all\'anagrafica e resta scelto', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PersonPicker);
    fixture.componentRef.setInput('kind', 'capitani');
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;

    input.value = 'Mario  Rossi';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 300));
    http.expectOne((r) => r.url === '/api/palii/anagrafica/capitani').flush([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Aggiungi «Mario  Rossi» come nuovo capitano');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/palii/anagrafica/capitani');
    expect(req.request.body).toEqual({ nome: 'Mario Rossi' });
    req.flush({ id: 12, nome: 'Mario Rossi', soprannome: null, lastYear: null });
    expect(fixture.componentInstance.value()).toEqual({ id: 12, nome: 'Mario Rossi' });
  });

  it('chi c\'è già con lo stesso nome non si riaggiunge; i fantini non si aggiungono da qui', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    for (const [kind, nome] of [['mangini', 'Gigi'], ['fantini', 'Zzz']] as const) {
      const fixture = TestBed.createComponent(PersonPicker);
      fixture.componentRef.setInput('kind', kind);
      fixture.detectChanges();
      const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;
      input.value = nome;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve, 300));
      http
        .expectOne((r) => r.url === `/api/palii/anagrafica/${kind}`)
        .flush(kind === 'mangini' ? [{ id: 3, nome: 'gigi', soprannome: null, lastYear: 2024 }] : []);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).not.toContain('Aggiungi');
    }
  });
});

describe('PalioEdit', () => {
  const edit: PalioEditDto = {
    date: '1990-08-16',
    straordinario: false,
    pittore: null,
    revision: 3,
    prove: [],
    contrade: [
      {
        contradaId: 12,
        vincitrice: true,
        nonPartecipa: false,
        canape: 4,
        ordine: 2,
        estratta: false,
        estrattaDaId: null,
        ordineAssegnazione: null,
        orecchio: null,
        coscia: null,
        cavallo: { id: 1, nome: 'Uberta' },
        proprietarioCavallo: null,
        cavalloPresoDa: null,
        fantino: { id: 2, nome: 'Andrea Degortes', soprannome: 'Aceto' },
        ordineArrivo: 1,
        giroCaduta: null,
        capitano: null,
        priore: null,
        barbaresco: null,
        mangini: [],
      },
    ],
  };

  async function setup() {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(PalioEdit);
    fixture.componentRef.setInput('id', '7');
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    await flush();
    http.expectOne('/api/palii/filtri').flush({ contrade: [{ id: 12, name: 'Onda' }, { id: 16, name: 'Torre' }], yearMin: 1633, yearMax: 2025 });
    http.expectOne('/api/palii/7/modifica').flush(structuredClone(edit));
    await flush();
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, http, el: fixture.nativeElement as HTMLElement };
  }

  it('mostra la scheda e salva tutto con la versione letta', async () => {
    const { fixture, http, el } = await setup();
    expect(el.textContent).toContain('Onda');
    expect((el.querySelector('app-date-input input') as HTMLInputElement).value).toBe('16/08/1990');

    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await flush();
    const put = http.expectOne({ method: 'PUT', url: '/api/palii/7/modifica' });
    expect(put.request.body.revision).toBe(3);
    expect(put.request.body.contrade[0].fantino).toEqual({ id: 2, nome: 'Andrea Degortes', soprannome: 'Aceto' });
    put.flush(edit);
    fixture.detectChanges();
  });

  it('errori del server con il nome della contrada', async () => {
    const { fixture, http, el } = await setup();
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await flush();
    http
      .expectOne({ method: 'PUT', url: '/api/palii/7/modifica' })
      .flush({ message: 'Dati non validi', errors: { 'contrade.0.canape': 'Numero tra 1 e 10' } }, { status: 400, statusText: 'Bad Request' });
    await flush();
    fixture.detectChanges();
    expect(el.textContent).toContain('Onda · canape: Numero tra 1 e 10');
  });

  it('aggiungere una contrada', async () => {
    const { fixture, el } = await setup();
    const add = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Aggiungi contrada'))!;
    add.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.textContent).toContain('Torre');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.includes('Aggiungi contrada'))).toBe(false);
  });
});
