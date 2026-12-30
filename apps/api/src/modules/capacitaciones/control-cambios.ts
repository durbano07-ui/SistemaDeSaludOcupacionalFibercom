import { fechaLocal, NOMBRES_MES } from '@smo/shared';

// «Control de cambios» del informe de cada capacitación: una versión por cada cambio que quedó en la
// auditoría (crearla, editar sus datos, tomar o corregir la asistencia, subir o quitar fotos). No
// hay un paso de aprobación: cada versión se toma como aprobada al guardarse.

/** Una fila del control de cambios. Fechas 'DD/MM/AAAA'. */
export interface VersionInforme {
  version: string;
  fecha: string;
  descripcion: string;
  aprobacion: string;
  /** Para el encabezado: '28-Diciembre-2026'. */
  vigencia: string;
}

/** Lo que se lee de la auditoría (`valorAnterior` y `valorNuevo` son JSON). */
export interface RegistroCambio {
  fecha: Date;
  accion: string;
  entidad: string | null;
  valorAnterior: string | null;
  valorNuevo: string | null;
}

/** Descripción más larga que cabe bien en la tabla, que se repite al pie de cada página. */
const LARGO_DESCRIPCION = 250;

interface TemaAuditado {
  id?: number;
  titulo: string;
  descripcion: string | null;
}
interface DatosAuditados {
  tema?: string;
  fecha?: string;
  hora?: string;
  duracionMinutos?: number;
  detalle?: string | null;
  temas?: TemaAuditado[];
  asistencia?: { asistencia: string | null }[];
  fotos?: string[];
  foto?: string;
}

const leer = (json: string | null): DatosAuditados => {
  try {
    return (json && (JSON.parse(json) as DatosAuditados)) || {};
  } catch {
    return {};
  }
};

/** Instante → 'DD/MM/AAAA' en hora de Ecuador. */
export const diaInforme = (instante: Date) => fechaLocal(instante).split('-').reverse().join('/');

/** Instante → '28-Diciembre-2026', como la vigencia del formato. */
export function vigenciaInforme(instante: Date): string {
  const [anio, mes, dia] = fechaLocal(instante).split('-');
  return `${dia}-${NOMBRES_MES[Number(mes) - 1]}-${anio}`;
}

const duracion = (minutos: number) => {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return [h > 0 && `${h} h`, m > 0 && `${m} min`].filter(Boolean).join(' ');
};
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const recortar = (texto: string) =>
  texto.length > LARGO_DESCRIPCION ? `${texto.slice(0, LARGO_DESCRIPCION - 1)}…` : texto;

/**
 * Qué cambió al editar los datos: «Hora de 08:00 a 10:00; Subtema agregado: «Rescate»». Sin flechas:
 * la fuente del PDF no las tiene.
 */
function cambiosDeDatos(antes: DatosAuditados, despues: DatosAuditados): string[] {
  const partes: string[] = [];
  if (antes.tema !== despues.tema) partes.push(`Tema de «${antes.tema}» a «${despues.tema}»`);
  if (antes.fecha !== despues.fecha && antes.fecha && despues.fecha) {
    const dia = (f: string) => f.split('-').reverse().join('/');
    partes.push(`Fecha del ${dia(antes.fecha)} al ${dia(despues.fecha)}`);
  }
  if (antes.hora !== despues.hora) partes.push(`Hora de ${antes.hora} a ${despues.hora}`);
  if (antes.duracionMinutos !== despues.duracionMinutos && despues.duracionMinutos) {
    partes.push(
      `Duración de ${duracion(antes.duracionMinutos ?? 0)} a ${duracion(despues.duracionMinutos)}`,
    );
  }
  if ((antes.detalle ?? null) !== (despues.detalle ?? null)) partes.push('Detalle actualizado');

  const previos = new Map((antes.temas ?? []).map((t) => [t.id, t]));
  const nuevos = despues.temas ?? antes.temas ?? [];
  const quedan = new Set(nuevos.flatMap((t) => (t.id === undefined ? [] : [t.id])));
  for (const t of antes.temas ?? []) {
    if (!quedan.has(t.id!)) partes.push(`Subtema eliminado: «${t.titulo}»`);
  }
  for (const t of nuevos) {
    const previo = t.id === undefined ? undefined : previos.get(t.id);
    if (!previo) partes.push(`Subtema agregado: «${t.titulo}»`);
    else if (previo.titulo !== t.titulo)
      partes.push(`Subtema «${previo.titulo}» cambió a «${t.titulo}»`);
    else if ((previo.descripcion ?? null) !== (t.descripcion ?? null)) {
      partes.push(`Descripción del subtema «${t.titulo}»`);
    }
  }
  return partes;
}

/** Descripción de un registro de la auditoría; `null` si no cambia el informe (p. ej., Moodle). */
function describir({ accion, entidad, valorAnterior, valorNuevo }: RegistroCambio): string | null {
  const antes = leer(valorAnterior);
  const despues = leer(valorNuevo);
  if (entidad === 'capacitacion_anexo') {
    if (accion === 'crear') {
      const n = despues.fotos?.length ?? 1;
      return `Anexo fotográfico: ${plural(n, 'foto agregada', 'fotos agregadas')}`;
    }
    if (accion === 'desactivar') {
      return `Anexo fotográfico: foto quitada${antes.foto ? ` (${antes.foto})` : ''}`;
    }
    return null;
  }
  if (accion === 'crear') return 'Versión inicial';
  if (accion !== 'actualizar') return null;
  if (despues.asistencia) {
    const n = despues.asistencia.length;
    const primera = (antes.asistencia ?? []).every((a) => a.asistencia === null);
    return primera
      ? `Registro de la asistencia (${plural(n, 'persona', 'personas')})`
      : `Corrección de la asistencia (${plural(n, 'persona', 'personas')})`;
  }
  // Crear o completar el curso de Moodle no cambia el informe
  if (despues.tema === undefined) return null;
  const partes = cambiosDeDatos(antes, despues);
  return partes.length > 0 ? partes.join('; ') : null;
}

/**
 * Versiones del informe a partir de la auditoría de la capacitación, de la más antigua a la más
 * reciente. Si la creación no quedó registrada (capacitaciones anteriores a la auditoría), la
 * versión 1 es la fecha de registro.
 */
export function controlDeCambios(registros: RegistroCambio[], registrada: Date): VersionInforme[] {
  const cambios = [...registros]
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .flatMap((r) => {
      const descripcion = describir(r);
      return descripcion ? [{ fecha: r.fecha, descripcion }] : [];
    });
  if (cambios[0]?.descripcion !== 'Versión inicial') {
    cambios.unshift({ fecha: registrada, descripcion: 'Versión inicial' });
  }
  return cambios.map((c, i) => ({
    version: String(i + 1),
    fecha: diaInforme(c.fecha),
    descripcion: recortar(c.descripcion),
    aprobacion: diaInforme(c.fecha),
    vigencia: vigenciaInforme(c.fecha),
  }));
}
