import {
  capacitacionEdicionSchema,
  DURACION_MAXIMA_MINUTOS,
  fechaLocal,
  HORA_POR_DEFECTO,
  horaPasada,
  LIMITES_CAPACITACION,
  type NuevaCapacitacionEntrada,
  nuevaCapacitacionSchema,
  reglaDuracionMinutos,
  reglaHoraNoPasada,
  temaCapacitacionSchema,
} from '@smo/shared';
import { z } from 'zod';

import { ErrorApi } from '../lib/api';

// Formularios de capacitación. Usan las reglas de @smo/shared, pero la duración se elige en horas y
// minutos (la API la recibe en minutos). El material y las evaluaciones se cargan en Moodle.

/** Opciones del selector de duración. */
export const HORAS = Array.from({ length: DURACION_MAXIMA_MINUTOS / 60 + 1 }, (_, i) => i);
export const MINUTOS = [0, 15, 30, 45] as const;

/** Horarios de inicio que se pueden elegir: cada 15 minutos. */
export const HORARIOS = Array.from({ length: 24 * 4 }, (_, i) => {
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(Math.floor(i / 4))}:${dos((i % 4) * 15)}`;
});

/** Horarios de una fecha que aún no pasan (si es hoy, desde el próximo; otro día, todos). */
export const horariosDisponibles = (fecha: string, ahora = new Date()) =>
  HORARIOS.filter((h) => !horaPasada(fecha, h, ahora));

/** Hora que se propone para una fecha: las 08:00 si aún se puede; si no, el primer horario libre. */
export function horaSugerida(fecha: string, ahora = new Date()): string {
  const libres = horariosDisponibles(fecha, ahora);
  return libres.includes(HORA_POR_DEFECTO) ? HORA_POR_DEFECTO : (libres[0] ?? HORA_POR_DEFECTO);
}

/** Hoy en Ecuador, 'YYYY-MM-DD': lo mínimo que se puede elegir como fecha. */
export const hoyLocal = () => fechaLocal(new Date());

/** Horas y minutos elegidos → minutos, con las reglas de la API (de 15 min a 12 h). */
export const duracionSchema = z
  .object({
    horas: z.string().min(1, 'Elige las horas'),
    minutos: z.string(),
  })
  .transform(({ horas, minutos }) => Number(horas) * 60 + Number(minutos))
  .pipe(reglaDuracionMinutos);

/** Valor inicial del selector a partir de minutos (vacío: sin elegir). */
export const duracionInicial = (minutos?: number) =>
  minutos === undefined
    ? { horas: '', minutos: '0' }
    : { horas: String(Math.floor(minutos / 60)), minutos: String(minutos % 60) };

/** Como el de la API: también, que no empiece antes de ahora (el error va en la hora, en el paso 1). */
export const formularioNuevaSchema = z
  .object({
    tema: capacitacionEdicionSchema.shape.tema,
    fecha: nuevaCapacitacionSchema.shape.fecha,
    hora: capacitacionEdicionSchema.shape.hora,
    duracion: duracionSchema,
    detalle: capacitacionEdicionSchema.shape.detalle,
    temas: z
      .array(temaCapacitacionSchema.pick({ titulo: true, descripcion: true }))
      .min(1, 'Agrega al menos un subtema')
      .max(LIMITES_CAPACITACION.temas, `Máximo ${LIMITES_CAPACITACION.temas} subtemas`),
    personal: nuevaCapacitacionSchema.shape.personal,
  })
  .refine(reglaHoraNoPasada.revisar, reglaHoraNoPasada.opciones);
export type FormularioNuevaEntrada = z.input<typeof formularioNuevaSchema>;
export type FormularioNueva = z.output<typeof formularioNuevaSchema>;

/** Campos de cada paso, para validar solo ese paso al pulsar «Siguiente». */
export const PASOS = [
  { titulo: 'Datos', campos: ['tema', 'fecha', 'hora', 'duracion', 'detalle'] },
  { titulo: 'Subtemas', campos: ['temas'] },
  { titulo: 'Matrícula', campos: ['personal'] },
] as const;

/** Paso al que pertenece un campo de la API (`temas.0.titulo`, `duracionMinutos`…). */
export function pasoDeCampo(campo: string): number {
  if (campo.startsWith('temas')) return 1;
  if (campo.startsWith('personal')) return 2;
  return 0;
}

/** Nombre del campo del formulario para un campo de la API. */
export const campoDelFormulario = (campo: string) =>
  campo.startsWith('duracionMinutos') ? 'duracion' : campo;

/** Cuerpo del POST: multipart, con el JSON de la capacitación en `datos`. */
export function cuerpoNuevaCapacitacion({ duracion, ...f }: FormularioNueva): FormData {
  const datos: NuevaCapacitacionEntrada = { ...f, duracionMinutos: duracion };
  const cuerpo = new FormData();
  cuerpo.append('datos', JSON.stringify(datos));
  return cuerpo;
}

/** Lo que se muestra cuando falla una operación. */
export const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi
    ? (error.errores?.[0]?.mensaje ?? error.message)
    : 'No se pudo completar. Inténtalo de nuevo.';
