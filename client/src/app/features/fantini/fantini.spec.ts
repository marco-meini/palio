import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FantinoDetailDto } from '../../core/api/fantini-api';
import { FantinoDetail } from './fantino-detail';
import { FantiniList } from './fantini-list';
import { FantinoForm } from './fantino-form';

const flush = () => new Promise((resolve) => setTimeout(resolve));

const aceto: FantinoDetailDto = {
  id: 1,
  nome: 'Andrea Degortes',
  soprannome: 'Aceto',
  palii: 57,
  vittorie: 14,
  firstYear: 1964,
  lastYear: 1996,
  modificatoAMano: false,
  revision: 3,
  corsi: [
    {
      palioId: 9,
      date: '1985-08-16',
      name: "Palio dell'Assunta",
      contrada: 'Torre',
      vincitrice: true,
      nonPartecipa: false,
      cavallo: 'Uberta',
    },
  ],
};

function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  });
  return TestBed.inject(HttpTestingController);
}

describe('FantiniList', () => {
  it('«Solo chi ha vinto» va nella query string e nella richiesta', async () => {
    const http = setup();
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(FantiniList);
    fixture.detectChanges();
    await flush();
    http.expectOne((r) => r.url === '/api/fantini' && !r.params.has('vincitori')).flush({ items: [], total: 0, page: 1, pageSize: 50 });

    const box = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await flush();
    fixture.detectChanges();
    await flush();
    expect(router.url).toBe('/?vincitori=1');
    http.expectOne((r) => r.url === '/api/fantini' && r.params.get('vincitori') === '1');
    expect(box.checked).toBe(true);
  });
});

describe('FantinoDetail', () => {
  it('dati, Palii con link e storico che non blocca la scheda', async () => {
    const http = setup();
    const fixture = TestBed.createComponent(FantinoDetail);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    await flush();
    http.expectOne('/api/fantini/1').flush(aceto);
    http.expectOne('/api/fantini/1/storico').flush({ message: 'x' }, { status: 500, statusText: 'Errore' });
    await flush();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Aceto');
    expect(el.textContent).toContain('1964–1996');
    expect(el.textContent).toContain('% vittorie25%');
    expect(el.querySelector('a[href="/palii/9"]')).not.toBeNull();
    expect(el.textContent).toContain('Vinto');
  });
});

describe('FantinoDetail: indietro', () => {
  it('arrivando da un Palio si torna a quel Palio', () => {
    setup();
    history.replaceState({ back: { url: '/palii/7', label: "Palio dell'Assunta 1990" } }, '');
    try {
      const fixture = TestBed.createComponent(FantinoDetail);
      fixture.componentRef.setInput('id', '1');
      fixture.detectChanges();
      const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
      expect(link.getAttribute('href')).toBe('/palii/7');
      expect(link.textContent).toContain("Palio dell'Assunta 1990");
    } finally {
      history.replaceState(null, '');
    }
  });
});

describe('FantinoForm', () => {
  it('modifica: manda la versione, poi torna alla scheda', async () => {
    const http = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(FantinoForm);
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    http.expectOne('/api/fantini/1').flush(aceto);
    await flush();
    fixture.detectChanges();
    await fixture.whenStable();

    const soprannome = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[name="soprannome"]')!;
    expect(soprannome.value).toBe('Aceto');
    soprannome.value = 'Aceto II';
    soprannome.dispatchEvent(new Event('input'));
    (fixture.nativeElement as HTMLElement).querySelector('form')!.dispatchEvent(new Event('submit'));

    const req = http.expectOne('/api/fantini/1');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ nome: 'Andrea Degortes', soprannome: 'Aceto II', revision: 3 });
    req.flush({ ...aceto, soprannome: 'Aceto II', revision: 4 });
    await flush();
    expect(navigate).toHaveBeenCalledWith(['/fantini', 1]);
  });

  it('nuovo: un doppione mostra il messaggio del server', async () => {
    const http = setup();
    const fixture = TestBed.createComponent(FantinoForm);
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const nome = el.querySelector<HTMLInputElement>('input[name="nome"]')!;
    nome.value = 'Andrea Degortes';
    nome.dispatchEvent(new Event('input'));
    el.querySelector('form')!.dispatchEvent(new Event('submit'));

    const req = http.expectOne('/api/fantini');
    expect(req.request.body).toEqual({ nome: 'Andrea Degortes', soprannome: null });
    req.flush({ message: 'Esiste già un fantino Andrea Degortes senza soprannome.' }, { status: 409, statusText: 'Conflict' });
    await flush();
    fixture.detectChanges();
    expect(el.textContent).toContain('Esiste già un fantino');
  });
});
