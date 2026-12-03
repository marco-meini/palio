import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { CavalloDetailDto } from '../../core/api/cavalli-api';
import { CavalliList } from './cavalli-list';
import { CavalloDetail } from './cavallo-detail';
import { CavalloForm } from './cavallo-form';

const flush = () => new Promise((resolve) => setTimeout(resolve));

const uberta: CavalloDetailDto = {
  id: 4,
  nome: 'Uberta',
  palii: 4,
  vittorie: 1,
  firstYear: 1985,
  lastYear: 1988,
  modificatoAMano: false,
  revision: 2,
  corsi: [
    {
      palioId: 9,
      date: '1985-08-16',
      name: "Palio dell'Assunta",
      contrada: 'Torre',
      vincitrice: true,
      nonPartecipa: false,
      fantino: { id: 1, nome: 'Andrea Degortes', soprannome: 'Aceto' },
      proprietario: 'Mario Rossi',
    },
  ],
};

function setup() {
  TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  return TestBed.inject(HttpTestingController);
}

describe('Cavalli', () => {
  it('elenco con percentuale di vittorie', async () => {
    const http = setup();
    const fixture = TestBed.createComponent(CavalliList);
    fixture.detectChanges();
    await flush();
    http.expectOne((r) => r.url === '/api/cavalli').flush({ items: [uberta], total: 1, page: 1, pageSize: 50 });
    await flush();
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toContain('Uberta');
    expect(text).toContain('25%');
    expect(text).toContain('1985–1988');
  });

  it('scheda: fantino con link alla sua pagina, proprietario, ritorno dal Palio', async () => {
    const http = setup();
    const fixture = TestBed.createComponent(CavalloDetail);
    fixture.componentRef.setInput('id', '4');
    fixture.detectChanges();
    await flush();
    http.expectOne('/api/cavalli/4').flush(uberta);
    http.expectOne('/api/cavalli/4/storico').flush([]);
    await flush();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('Uberta');
    expect(el.querySelector('a[href="/fantini/1"]')?.textContent).toContain('Aceto');
    expect(el.textContent).toContain('Mario Rossi');
    expect(el.querySelector('a[href="/palii/9"]')).not.toBeNull();
  });

  it('modifica del nome con la versione letta', async () => {
    const http = setup();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(CavalloForm);
    fixture.componentRef.setInput('id', '4');
    fixture.detectChanges();
    http.expectOne('/api/cavalli/4').flush(uberta);
    await flush();
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const nome = el.querySelector<HTMLInputElement>('input[name="nome"]')!;
    expect(nome.value).toBe('Uberta');
    nome.value = 'Uberta di Mores';
    nome.dispatchEvent(new Event('input'));
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    const req = http.expectOne('/api/cavalli/4');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ nome: 'Uberta di Mores', revision: 2 });
    req.flush({ ...uberta, nome: 'Uberta di Mores', revision: 3 });
    await flush();
    expect(navigate).toHaveBeenCalledWith(['/cavalli', 4]);
  });
});
