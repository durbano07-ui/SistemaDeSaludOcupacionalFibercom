import {
  type ColumnaEstructura,
  columnasEscribibles,
  type Registro,
  type TablaEstructura,
  type ValorCelda,
} from '@smo/shared';

/** Valor de un campo del formulario: texto en los inputs, booleano en los Toggle. */
export type ValorCampo = string | boolean;
export type ValoresFormulario = Record<string, ValorCampo>;

/** Texto de una celda de la tabla (NULL se muestra aparte). */
export function textoCelda(valor: ValorCelda): string {
  if (valor === null) return 'NULL';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  return String(valor);
}

/** "m:ss" de una cantidad de milisegundos. */
export function cuentaAtras(ms: number): string {
  const segundos = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
}

function valorInicial(columna: ColumnaEstructura, valor: ValorCelda | undefined): ValorCampo {
  if (columna.tipo === 'booleano') {
    if (typeof valor === 'boolean') return valor;
    return columna.porDefecto === '1';
  }
  if (valor === null || valor === undefined) {
    return columna.tipo === 'enum' && valor === undefined ? (columna.porDefecto ?? '') : '';
  }
  // datetime-local usa "T" entre la fecha y la hora
  return columna.tipo === 'fecha_hora' ? String(valor).replace(' ', 'T') : String(valor);
}

/** Valores iniciales del formulario: los del registro al editar, los por defecto al crear. */
export function valoresIniciales(
  estructura: TablaEstructura,
  registro: Registro | null,
): ValoresFormulario {
  const columnas = columnasEscribibles(estructura, registro ? 'editar' : 'crear');
  return Object.fromEntries(
    columnas.map((c) => [c.nombre, valorInicial(c, registro ? registro[c.nombre] : undefined)]),
  );
}

function valorParaApi(columna: ColumnaEstructura, valor: ValorCampo): unknown {
  if (typeof valor === 'boolean') return valor;
  if (valor === '') {
    // Vacío: NULL si la columna lo admite; en una obligatoria, que la validación lo marque
    if (!columna.obligatorio) return null;
    return columna.tipo === 'texto' || columna.tipo === 'texto_largo' ? '' : undefined;
  }
  if (columna.tipo === 'entero' || columna.tipo === 'decimal') {
    const numero = Number(valor);
    return Number.isNaN(numero) ? valor : numero;
  }
  return valor;
}

/**
 * Cuerpo para la API. Al crear se omiten los campos vacíos que la base llena sola; al editar
 * solo van los campos que cambiaron.
 */
export function datosParaApi(
  estructura: TablaEstructura,
  valores: ValoresFormulario,
  iniciales: ValoresFormulario,
  editando: boolean,
): Record<string, unknown> {
  const datos: Record<string, unknown> = {};
  for (const columna of columnasEscribibles(estructura, editando ? 'editar' : 'crear')) {
    const valor = valores[columna.nombre] ?? '';
    if (editando && valor === iniciales[columna.nombre]) continue;
    if (!editando && valor === '' && (columna.porDefecto !== null || !columna.obligatorio)) {
      continue;
    }
    datos[columna.nombre] = valorParaApi(columna, valor);
  }
  return datos;
}

/** Ayuda bajo cada campo: tipo exacto, valor por defecto y referencia. */
export function ayudaColumna(columna: ColumnaEstructura): string {
  const partes = [columna.tipoBd];
  if (columna.porDefecto !== null) partes.push(`por defecto ${columna.porDefecto}`);
  if (columna.referencia) {
    partes.push(`→ ${columna.referencia.tabla}.${columna.referencia.columna}`);
  }
  if (columna.comentario) partes.push(columna.comentario);
  return partes.join(' · ');
}
