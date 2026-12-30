import { z } from 'zod';

import { texto, textoOpcional } from '../capacitaciones/capacitacion.schema.js';
import { CODIGOS_ANCLA } from './anclas.js';

// Tutoriales: guías interactivas que llevan al usuario por la pantalla real, paso a paso (bd/16).
// Todos las usan; solo el administrador las escribe.
//
//   GET    /api/v1/tutoriales      → Tutorial[] (los que el usuario puede ver)
//   POST   /api/v1/tutoriales      → 201 Tutorial   (solo administrador)
//   PUT    /api/v1/tutoriales/:id  → Tutorial       (solo administrador)
//   DELETE /api/v1/tutoriales/:id  → 204            (solo administrador)

/**
 * Módulo del tutorial; decide quién lo ve. General y capacitaciones: todos. Atenciones: quien
 * tiene datos_clinicos. Reportes: quien tiene reportes. Administración: solo el administrador.
 */
export const MODULOS_TUTORIAL = [
  'general',
  'atenciones',
  'reportes',
  'capacitaciones',
  'administracion',
] as const;
export type ModuloTutorial = (typeof MODULOS_TUTORIAL)[number];

export const NOMBRE_MODULO_TUTORIAL: Record<ModuloTutorial, string> = {
  general: 'General',
  atenciones: 'Atenciones',
  reportes: 'Reportes',
  capacitaciones: 'Capacitaciones',
  administracion: 'Administración',
};

export const LIMITES_TUTORIAL = {
  titulo: 150,
  resumen: 500,
  pasos: 30,
  texto: 1000,
} as const;

const pasoSchema = z.object({
  texto: texto('Escribe el paso', 1, LIMITES_TUTORIAL.texto),
  /** Elemento que se resalta; null: el mensaje sale en el centro de la pantalla. */
  ancla: z.enum(CODIGOS_ANCLA, { error: 'Elige un elemento de la lista' }).nullable().default(null),
});
export type PasoTutorial = z.infer<typeof pasoSchema>;

/** Lo que se envía al crear o editar un tutorial. */
export const tutorialDatosSchema = z.object({
  titulo: texto('Escribe el título', 3, LIMITES_TUTORIAL.titulo),
  modulo: z.enum(MODULOS_TUTORIAL, { error: 'Elige el módulo' }),
  resumen: textoOpcional(LIMITES_TUTORIAL.resumen),
  orden: z.coerce
    .number({ error: 'Escribe un número' })
    .int('Escribe un número entero')
    .min(0, 'Mínimo 0')
    .max(999, 'Máximo 999')
    .default(0),
  publicado: z.boolean().default(true),
  pasos: z
    .array(pasoSchema)
    .min(1, 'Agrega al menos un paso')
    .max(LIMITES_TUTORIAL.pasos, `Máximo ${LIMITES_TUTORIAL.pasos} pasos`),
});
export type TutorialDatos = z.input<typeof tutorialDatosSchema>;
export type TutorialValidado = z.output<typeof tutorialDatosSchema>;

export const tutorialSchema = z.object({
  id: z.number().int(),
  titulo: z.string(),
  modulo: z.enum(MODULOS_TUTORIAL),
  resumen: z.string().nullable(),
  orden: z.number().int(),
  publicado: z.boolean(),
  /** Instante ISO. */
  actualizadoEn: z.string(),
  actualizadoPor: z.string().nullable(),
  pasos: z.array(z.object({ texto: z.string(), ancla: z.enum(CODIGOS_ANCLA).nullable() })),
});
export type Tutorial = z.infer<typeof tutorialSchema>;
export const listaTutorialesSchema = z.array(tutorialSchema);
