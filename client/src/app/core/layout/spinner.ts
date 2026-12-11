import { Component, input } from '@angular/core';

/**
 * Indicatore di caricamento: un anello ambrato che gira con l'arco che si allunga e si accorcia.
 * `size="page"` lo centra nella pagina con la scritta sotto; `size="inline"` sta in una riga di
 * testo (es. nella chat). Con «riduci movimento» l'anello resta fermo e pulsa piano.
 */
@Component({
  selector: 'app-spinner',
  host: { role: 'status', '[class]': 'hostClass()' },
  styles: `
    @keyframes spinner-rotate {
      to {
        transform: rotate(360deg);
      }
    }
    @keyframes spinner-dash {
      0% {
        stroke-dasharray: 1 150;
        stroke-dashoffset: 0;
      }
      50% {
        stroke-dasharray: 90 150;
        stroke-dashoffset: -35;
      }
      100% {
        stroke-dasharray: 90 150;
        stroke-dashoffset: -124;
      }
    }
    .spinner-ring {
      animation: spinner-rotate 1.6s linear infinite;
    }
    .spinner-arc {
      animation: spinner-dash 1.4s ease-in-out infinite;
    }
    @media (prefers-reduced-motion: reduce) {
      .spinner-ring,
      .spinner-arc {
        animation: none;
      }
      .spinner-arc {
        stroke-dasharray: 60 150;
      }
      .spinner-ring {
        animation: spinner-pulse 1.6s ease-in-out infinite;
      }
    }
    @keyframes spinner-pulse {
      50% {
        opacity: 0.5;
      }
    }
  `,
  template: `
    <svg [class]="'spinner-ring shrink-0 ' + (size() === 'page' ? 'size-10' : 'size-5')" viewBox="0 0 50 50" aria-hidden="true">
      <circle cx="25" cy="25" r="20" fill="none" stroke-width="5" class="stroke-amber-100" />
      <circle cx="25" cy="25" r="20" fill="none" stroke-width="5" stroke-linecap="round" class="spinner-arc stroke-amber-700" />
    </svg>
    <span [class]="size() === 'page' ? 'text-sm text-stone-500' : 'text-sm text-stone-600'">{{ label() }}</span>
  `,
})
export class Spinner {
  readonly label = input('Caricamento…');
  readonly size = input<'page' | 'inline'>('page');

  protected hostClass() {
    return this.size() === 'page'
      ? 'flex flex-col items-center justify-center gap-3 py-16'
      : 'inline-flex items-center gap-3';
  }
}
