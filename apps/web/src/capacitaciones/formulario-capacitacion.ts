import {
  actividadCapacitacionSchema,
  capacitacionEdicionSchema,
  DURACION_MAXIMA_MINUTOS,
  EXTENSIONES_MATERIAL,
  LIMITES_CAPACITACION,
  materialCapacitacionSchema,
  type NuevaCapacitacionEntrada,
  nuevaCapacitacionSchema,
  reglaDuracionMinutos,
  temaCapacitacionSchema,
} from '@smo/shared';
import { z } from 'zod';

// Formularios de capacitación. Usan las reglas de @smo/shared con dos diferencias: la duración
// se elige en horas y minutos (la API la recibe en minutos) y el material lleva el archivo
// (la API recibe su posición en `archivos`).

/** Opciones del selector de duración. */
export const HORAS = Array.from({ length: DURACION_MAXIMA_MINUTOS / 60 + 1 }, (_, i) => i);
export const MINUTOS = [0, 15, 30, 45] as const;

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

const extension = (nombre: string) => nombre.slice(nombre.lastIndexOf('.')).toLowerCase();

export const archivoMaterialSchema = z
  .instanceof(File, { error: 'Elige el archivo' })
  .refine(
    (f) => (EXTENSIONES_MATERIAL as readonly string[]).includes(extension(f.name)),
    `Tipo de archivo no permitido (${EXTENSIONES_MATERIAL.join(', ')})`,
  )
  .refine(
    (f) => f.size <= LIMITES_CAPACITACION.megabytesArchivo * 1024 ** 2,
    `El archivo supera los ${LIMITES_CAPACITACION.megabytesArchivo} MB`,
  );

const [enlace, archivo] = materialCapacitacionSchema.options;

export const formularioNuevaSchema = z.object({
  tema: capacitacionEdicionSchema.shape.tema,
  fecha: nuevaCapacitacionSchema.shape.fecha,
  duracion: duracionSchema,
  detalle: capacitacionEdicionSchema.shape.detalle,
  temas: z
    .array(
      temaCapacitacionSchema.extend({
        material: z
          .array(
            z.discriminatedUnion('tipo', [
              enlace,
              archivo.extend({ archivo: archivoMaterialSchema }),
            ]),
          )
          .max(
            LIMITES_CAPACITACION.material,
            `Máximo ${LIMITES_CAPACITACION.material} por subtema`,
          ),
        actividades: z
          .array(actividadCapacitacionSchema)
          .max(
            LIMITES_CAPACITACION.actividades,
            `Máximo ${LIMITES_CAPACITACION.actividades} por subtema`,
          ),
      }),
    )
    .min(1, 'Agrega al menos un subtema')
    .max(LIMITES_CAPACITACION.temas, `Máximo ${LIMITES_CAPACITACION.temas} subtemas`),
  personal: nuevaCapacitacionSchema.shape.personal,
});
export type FormularioNuevaEntrada = z.input<typeof formularioNuevaSchema>;
export type FormularioNueva = z.output<typeof formularioNuevaSchema>;

/** Campos de cada paso, para validar solo ese paso al pulsar «Siguiente». */
export const PASOS = [
  { titulo: 'Datos', campos: ['tema', 'fecha', 'duracion', 'detalle'] },
  { titulo: 'Subtemas', campos: ['temas'] },
  { titulo: 'Material de estudio', campos: ['temas'] },
  { titulo: 'Evaluación', campos: ['temas'] },
  { titulo: 'Matrícula', campos: ['personal'] },
] as const;

/** Paso al que pertenece un campo de la API (`temas.0.material.1.url`, `duracionMinutos`…). */
export function pasoDeCampo(campo: string): number {
  if (/^temas\.\d+\.material/.test(campo)) return 2;
  if (/^temas\.\d+\.actividades/.test(campo)) return 3;
  if (campo.startsWith('temas')) return 1;
  if (campo.startsWith('personal')) return 4;
  return 0;
}

/** Nombre del campo del formulario para un campo de la API. */
export const campoDelFormulario = (campo: string) =>
  campo.startsWith('duracionMinutos') ? 'duracion' : campo;

/**
 * Cuerpo multipart del POST: `datos` con el JSON de la capacitación y `archivos` con los archivos
 * del material, en el orden al que apunta cada `temas[].material[].archivo`.
 */
export function cuerpoNuevaCapacitacion(f: FormularioNueva): FormData {
  const archivos: File[] = [];
  const datos: NuevaCapacitacionEntrada = {
    tema: f.tema,
    fecha: f.fecha,
    duracionMinutos: f.duracion,
    detalle: f.detalle,
    temas: f.temas.map((t) => ({
      titulo: t.titulo,
      descripcion: t.descripcion,
      material: t.material.map((m) =>
        m.tipo === 'enlace' ? m : { ...m, archivo: archivos.push(m.archivo) - 1 },
      ),
      actividades: t.actividades,
    })),
    personal: f.personal,
  };
  const cuerpo = new FormData();
  cuerpo.append('datos', JSON.stringify(datos));
  for (const a of archivos) cuerpo.append('archivos', a, a.name);
  return cuerpo;
}
