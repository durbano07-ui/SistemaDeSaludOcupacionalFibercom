import 'driver.js/dist/driver.css';

import { ANCLAS_TUTORIAL, type CodigoAncla } from '@smo/shared';
import { type Driver, driver } from 'driver.js';

import { ATRIBUTO_ANCLA } from './ancla';

// Recorrido de un tutorial por la pantalla real, con driver.js. Cada paso resalta un elemento
// marcado con data-tutorial="<código>" (o muestra el mensaje en el centro si no tiene ninguno).
//
// - Si el elemento está en otra pantalla, lleva al usuario a ella.
// - Si todavía no está (por ejemplo, dentro de una ventana que hay que abrir), lo espera y lo
//   resalta en cuanto aparece.
// - Cuando aparece el elemento del paso siguiente (el usuario pulsó lo resaltado), avanza solo.
// - La página se puede usar durante todo el recorrido: el oscurecido es solo visual.

export interface PasoRecorrido {
  texto: string;
  ancla: CodigoAncla | null;
}

export interface DatosRecorrido {
  titulo: string;
  pasos: PasoRecorrido[];
}

interface Entorno {
  /** Pantalla actual (pathname). */
  ruta: () => string;
  navegar: (ruta: string) => void;
  alTerminar: () => void;
}

function visible(elemento: HTMLElement): boolean {
  if (!elemento.isConnected || elemento.closest('[hidden]')) return false;
  // jsdom (pruebas) no calcula el diseño: ahí basta con que no esté oculto
  if (navigator.userAgent.includes('jsdom')) return true;
  return elemento.getClientRects().length > 0;
}

const DE_DRIVER = '.driver-popover, .driver-overlay, .driver-live-region, #driver-dummy-element';

const esDeDriver = (nodo: Node) =>
  nodo instanceof Element
    ? nodo.closest(DE_DRIVER) !== null
    : (nodo.parentElement?.closest(DE_DRIVER) ?? null) !== null;

/** Cambio de la página (no del resaltado y el globo que dibuja driver.js). */
function cambioDeLaPagina(registro: MutationRecord): boolean {
  if (esDeDriver(registro.target)) return false;
  if (registro.type !== 'childList') return true;
  const nodos = [...registro.addedNodes, ...registro.removedNodes];
  return nodos.length === 0 || nodos.some((n) => !(n instanceof Element && n.matches(DE_DRIVER)));
}

/** El elemento visible con ese código; si hay varios (una ventana sobre la pantalla), el último. */
export function buscarAncla(codigo: CodigoAncla): HTMLElement | null {
  const elementos = document.querySelectorAll<HTMLElement>(`[${ATRIBUTO_ANCLA}="${codigo}"]`);
  return [...elementos].filter(visible).at(-1) ?? null;
}

const escapar = (texto: string) =>
  texto.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export const NOTA_ESPERA =
  'Esta parte todavía no está en pantalla: sigue las indicaciones y aparecerá.';
export const NOTA_CLIC = 'Para continuar, pulsa lo que está resaltado.';

export class Recorrido {
  private indice = 0;
  private elemento: HTMLElement | null = null;
  /** El elemento del paso siguiente ya estaba al mostrar este paso: no se avanza solo. */
  private siguienteYaEstaba = false;
  private pedirClic = false;
  private terminado = false;
  private pendiente: number | null = null;
  private readonly driver: Driver;
  private readonly observador: MutationObserver;

  constructor(
    private readonly datos: DatosRecorrido,
    private readonly entorno: Entorno,
  ) {
    this.driver = driver({
      allowPageInteraction: true,
      overlayClickBehavior: 'none',
      allowKeyboardControl: false,
      popoverClass: 'smo-guia',
      stagePadding: 6,
      stageRadius: 4,
      closeBtnLabel: 'Cerrar el tutorial',
      onDestroyed: (_elemento, _paso, { reason }) => {
        // Al pasar de un paso a otro driver.js reemplaza el resaltado: eso no termina el recorrido
        if (reason !== 'replaced' && reason !== 'api') this.terminar();
      },
    });
    this.observador = new MutationObserver((registros) => {
      if (registros.some(cambioDeLaPagina)) this.programarRevision();
    });
  }

  iniciar(): void {
    this.observador.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden', ATRIBUTO_ANCLA],
    });
    this.mostrar(0);
  }

  terminar(): void {
    if (this.terminado) return;
    this.terminado = true;
    this.observador.disconnect();
    if (this.pendiente !== null) cancelAnimationFrame(this.pendiente);
    this.driver.destroy();
    this.entorno.alTerminar();
  }

  private get paso(): PasoRecorrido {
    return this.datos.pasos[this.indice]!;
  }

  private mostrar(indice: number): void {
    this.indice = indice;
    const { ancla } = this.paso;
    this.elemento = ancla ? buscarAncla(ancla) : null;
    if (ancla && !this.elemento) {
      const ruta = ANCLAS_TUTORIAL[ancla].ruta;
      if (ruta && this.entorno.ruta() !== ruta) this.entorno.navegar(ruta);
    }
    const siguiente = this.datos.pasos[indice + 1];
    this.siguienteYaEstaba = !siguiente?.ancla || buscarAncla(siguiente.ancla) !== null;
    this.pedirClic = false;
    this.pintar();
  }

  private pintar(): void {
    const total = this.datos.pasos.length;
    const ultimo = this.indice === total - 1;
    const notas = [
      this.paso.ancla && !this.elemento ? NOTA_ESPERA : null,
      this.pedirClic ? NOTA_CLIC : null,
    ].filter(Boolean);
    this.driver.highlight({
      element: this.elemento ?? undefined,
      popover: {
        title: escapar(this.datos.titulo),
        description:
          `<p>${escapar(this.paso.texto)}</p>` +
          notas.map((n) => `<p class="smo-guia__nota">${n}</p>`).join(''),
        progressText: `Paso ${this.indice + 1} de ${total}`,
        showProgress: true,
        showButtons: ['next', 'previous', 'close'],
        disableButtons: this.indice === 0 ? ['previous'] : [],
        prevBtnText: 'Anterior',
        nextBtnText: ultimo ? 'Terminar' : 'Siguiente',
        doneBtnText: 'Terminar',
        onNextClick: () => this.siguiente(),
        onPrevClick: () => this.mostrar(Math.max(0, this.indice - 1)),
        onCloseClick: () => this.terminar(),
      },
    });
  }

  private siguiente(): void {
    const siguiente = this.datos.pasos[this.indice + 1];
    if (!siguiente) {
      this.terminar();
      return;
    }
    // Lo siguiente aparece al pulsar lo resaltado (en esta misma pantalla): se pide que lo pulse
    const ruta = siguiente.ancla && ANCLAS_TUTORIAL[siguiente.ancla].ruta;
    const mismaPantalla = !ruta || ruta === this.entorno.ruta();
    if (siguiente.ancla && !buscarAncla(siguiente.ancla) && this.elemento && mismaPantalla) {
      this.pedirClic = true;
      this.pintar();
      return;
    }
    this.mostrar(this.indice + 1);
  }

  private programarRevision(): void {
    if (this.terminado || this.pendiente !== null) return;
    this.pendiente = requestAnimationFrame(() => {
      this.pendiente = null;
      this.revisar();
    });
  }

  /** Tras un cambio en la pantalla: avanza, resalta lo que apareció o sigue al elemento. */
  private revisar(): void {
    if (this.terminado) return;
    const siguiente = this.datos.pasos[this.indice + 1];
    if (siguiente?.ancla && !this.siguienteYaEstaba && buscarAncla(siguiente.ancla)) {
      this.mostrar(this.indice + 1);
      return;
    }
    const { ancla } = this.paso;
    if (!ancla) return;
    const actual = buscarAncla(ancla);
    if (actual !== this.elemento) {
      this.elemento = actual;
      this.pintar();
    } else if (actual) {
      this.driver.refresh();
    }
  }
}
