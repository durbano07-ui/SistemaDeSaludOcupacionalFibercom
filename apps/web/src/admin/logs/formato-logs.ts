import { type AccionAuditoria, fechaLocal, sumarDias } from '@smo/shared';

// Ayudantes de la página de Logs (sin componentes, para poder probarlos y compartirlos).

/** Color de la etiqueta de cada acción (tipos de Tag de Carbon). */
export const COLOR_ACCION: Record<
  AccionAuditoria,
  'red' | 'blue' | 'gray' | 'teal' | 'magenta' | 'purple' | 'green' | 'cyan'
> = {
  iniciar_sesion: 'blue',
  cerrar_sesion: 'blue',
  login_fallido: 'red',
  cuenta_bloqueada: 'red',
  acceso_bd_fallido: 'red',
  leer: 'gray',
  crear: 'green',
  actualizar: 'teal',
  activar: 'green',
  desactivar: 'magenta',
  otorgar_permiso: 'cyan',
  quitar_permiso: 'magenta',
  imprimir: 'purple',
  exportar: 'purple',
  importar: 'purple',
  enviar: 'purple',
  acceso_bd: 'cyan',
};

/** Rango de los últimos `dias` días de Ecuador, hoy incluido. */
export function ultimosDias(dias: number, ahora = new Date()): { desde: string; hasta: string } {
  const hoy = fechaLocal(ahora);
  return { desde: sumarDias(hoy, -(dias - 1)), hasta: hoy };
}

/** "Chrome 142 · Windows" a partir del User-Agent; null si no se reconoce nada. */
export function navegador(agente: string | null): string | null {
  if (!agente) return null;
  const version = (patron: RegExp) => patron.exec(agente)?.[1];
  const programa =
    (version(/Edg\/(\d+)/) && `Edge ${version(/Edg\/(\d+)/)}`) ||
    (version(/OPR\/(\d+)/) && `Opera ${version(/OPR\/(\d+)/)}`) ||
    (version(/Firefox\/(\d+)/) && `Firefox ${version(/Firefox\/(\d+)/)}`) ||
    (version(/Chrome\/(\d+)/) && `Chrome ${version(/Chrome\/(\d+)/)}`) ||
    (/Safari\//.test(agente) &&
      version(/Version\/(\d+)/) &&
      `Safari ${version(/Version\/(\d+)/)}`) ||
    null;
  const sistema = /Windows/.test(agente)
    ? 'Windows'
    : /Android/.test(agente)
      ? 'Android'
      : /iPhone|iPad/.test(agente)
        ? 'iOS'
        : /Mac OS X/.test(agente)
          ? 'macOS'
          : /Linux/.test(agente)
            ? 'Linux'
            : null;
  const partes = [programa, sistema].filter(Boolean);
  return partes.length ? partes.join(' · ') : null;
}

/** Un valor del JSON de auditoría, para mostrarlo en una celda. */
export function textoValor(valor: unknown): string {
  if (valor === undefined) return '—';
  if (valor === null) return 'vacío';
  if (typeof valor === 'string') return valor;
  return JSON.stringify(valor);
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export interface FilaCambio {
  campo: string;
  antes: string;
  despues: string;
  cambio: boolean;
}

/**
 * Campo por campo, si el valor anterior y el nuevo son objetos (o uno falta); null si no se
 * pueden comparar así (entonces se muestran tal cual).
 */
export function filasCambios(antes: unknown, despues: unknown): FilaCambio[] | null {
  const a = antes ?? {};
  const d = despues ?? {};
  if (!esObjeto(a) || !esObjeto(d)) return null;
  const campos = [...new Set([...Object.keys(a), ...Object.keys(d)])];
  return campos.map((campo) => {
    const textoAntes = antes === null ? '—' : textoValor(a[campo]);
    const textoDespues = despues === null ? '—' : textoValor(d[campo]);
    return { campo, antes: textoAntes, despues: textoDespues, cambio: textoAntes !== textoDespues };
  });
}
