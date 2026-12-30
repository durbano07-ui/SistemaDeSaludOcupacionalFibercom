import {
  calificacionesCapacitacionesSchema,
  type Capacitacion,
  type CapacitacionEdicion,
  capacitacionRespuestaSchema,
  enlaceMoodleSchema,
  itemPlanSchema,
  listaAnexosCapacitacionSchema,
  listaAsistentesSchema,
  listaCapacitacionesSchema,
  listaPersonalCapacitacionSchema,
  listaTemasGuardadosSchema,
  type NuevoItemPlan,
  planAnualSchema,
  reporteCapacitacionesSchema,
  tomaAsistenciaSchema,
} from '@smo/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { z } from 'zod';

import { enviar, pedir, pedirBlob, pedirSinRespuesta } from './api';

// Capacitaciones del personal (contrato en @smo/shared, capacitaciones/capacitacion.schema.ts).

export const clavesCapacitaciones = {
  todas: ['capacitaciones'] as const,
  lista: (anio: number, mes?: number) => ['capacitaciones', anio, mes ?? 'anio'] as const,
  personal: ['capacitaciones', 'personal'] as const,
  temas: (id: number) => ['capacitaciones', 'temas', id] as const,
  asistencia: (id: number) => ['capacitaciones', 'asistencia', id] as const,
  reporte: (anio: number) => ['capacitaciones', 'reporte', anio] as const,
  calificaciones: (anio: number) => ['capacitaciones', 'calificaciones', anio] as const,
  plan: (anio: number) => ['capacitaciones', 'plan', anio] as const,
  informe: (id: number) => ['capacitaciones', 'informe', id] as const,
  anexos: (id: number) => ['capacitaciones', 'anexos', id] as const,
  imagen: (id: number, idAnexo: number) => ['capacitaciones', 'anexos', id, idAnexo] as const,
};

/** Capacitaciones de un mes o, sin mes, de todo el año (para el reporte). */
export function useCapacitaciones(anio: number, mes?: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.lista(anio, mes),
    queryFn: () =>
      pedir(
        `/capacitaciones?${new URLSearchParams({ anio: String(anio), ...(mes && { mes: String(mes) }) })}`,
        listaCapacitacionesSchema,
      ),
    placeholderData: keepPreviousData,
  });
}

/** Reporte del año: capacitaciones y asistencia. */
export function useReporteCapacitaciones(anio: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.reporte(anio),
    queryFn: () => pedir(`/capacitaciones/reporte?anio=${anio}`, reporteCapacitacionesSchema),
  });
}

/** Notas del año, sobre 10. Se leen de Moodle: no se vuelven a pedir en cada visita. */
export function useCalificacionesCapacitaciones(anio: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.calificaciones(anio),
    queryFn: () =>
      pedir(`/capacitaciones/calificaciones?anio=${anio}`, calificacionesCapacitacionesSchema),
    staleTime: 60_000,
  });
}

/** Plan anual: lo planificado por mes y su cumplimiento. */
export function usePlanCapacitaciones(anio: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.plan(anio),
    queryFn: () => pedir(`/capacitaciones/plan?anio=${anio}`, planAnualSchema),
  });
}

/** Agrega (sin id) o edita un punto del plan. */
export function useGuardarPlan() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: ({ id, ...datos }: { id?: number } & NuevoItemPlan) =>
      id
        ? enviar(`/capacitaciones/plan/${id}`, itemPlanSchema, datos, 'PATCH')
        : enviar('/capacitaciones/plan', itemPlanSchema, datos),
    onSuccess: alCambiar,
  });
}

export function useEliminarPlan() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: (id: number) =>
      pedirSinRespuesta(`/capacitaciones/plan/${id}`, { method: 'DELETE' }),
    onSuccess: alCambiar,
  });
}

/** Personal activo que se puede matricular. */
export function usePersonalCapacitacion() {
  return useQuery({
    queryKey: clavesCapacitaciones.personal,
    queryFn: () => pedir('/capacitaciones/personal', listaPersonalCapacitacionSchema),
    staleTime: 5 * 60_000,
  });
}

/** Al cambiar una, se vuelven a pedir las listas: puede cambiar de mes al editar la fecha. */
function useAlCambiar() {
  const cliente = useQueryClient();
  return () => cliente.invalidateQueries({ queryKey: ['capacitaciones'], exact: false });
}

/** Registra una capacitación: `datos` (JSON) y los archivos del material, en un multipart. */
export function useCrearCapacitacion() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: (formulario: FormData): Promise<Capacitacion> =>
      pedir('/capacitaciones', capacitacionRespuestaSchema, { method: 'POST', body: formulario }),
    onSuccess: alCambiar,
  });
}

export function useEditarCapacitacion() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: ({ id, datos }: { id: number; datos: CapacitacionEdicion }) =>
      enviar(`/capacitaciones/${id}`, capacitacionRespuestaSchema, datos, 'PATCH'),
    onSuccess: alCambiar,
  });
}

/** Crea (o completa) el curso de Moodle de una capacitación pendiente. */
export function useCrearEnMoodle() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: (id: number) =>
      pedir(`/capacitaciones/${id}/moodle`, capacitacionRespuestaSchema, { method: 'POST' }),
    onSuccess: alCambiar,
  });
}

/**
 * Enlace de un solo uso para entrar a Moodle con la cuenta propia, sin escribir la contraseña; con
 * el id de una capacitación, a su curso.
 */
export function useEntrarAMoodle() {
  return useMutation({
    mutationFn: (idCapacitacion: number | null) =>
      enviar('/capacitaciones/moodle/acceso', enlaceMoodleSchema, { idCapacitacion }),
  });
}

/** Personal matriculado, con su asistencia. Se pide cada vez que se abre: no se edita sobre datos viejos. */
export function useAsistencia(id: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.asistencia(id),
    queryFn: () => pedir(`/capacitaciones/${id}/asistencia`, listaAsistentesSchema),
    gcTime: 0,
    staleTime: Infinity,
  });
}

/** Guarda la asistencia de todos los matriculados; la API la pasa a Moodle. */
export function useGuardarAsistencia() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: ({ id, ...datos }: { id: number } & z.input<typeof tomaAsistenciaSchema>) =>
      enviar(
        `/capacitaciones/${id}/asistencia`,
        capacitacionRespuestaSchema,
        tomaAsistenciaSchema.parse(datos),
        'PUT',
      ),
    onSuccess: alCambiar,
  });
}

export function useEliminarCapacitacion() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: (id: number) => pedirSinRespuesta(`/capacitaciones/${id}`, { method: 'DELETE' }),
    onSuccess: alCambiar,
  });
}

/**
 * Informe en PDF. Se genera cada vez que se abre (siempre con los datos y fotos actuales) y no se
 * guarda en caché al cerrar.
 */
export function useInformeCapacitacion(id: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.informe(id),
    queryFn: () => pedirBlob(`/capacitaciones/${id}/informe`),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
}

/** Subtemas guardados de una capacitación (para editarlos). */
export function useTemasCapacitacion(id: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.temas(id),
    queryFn: () => pedir(`/capacitaciones/${id}/temas`, listaTemasGuardadosSchema),
  });
}

/** Anexos fotográficos de una capacitación. */
export function useAnexosCapacitacion(id: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.anexos(id),
    queryFn: () => pedir(`/capacitaciones/${id}/anexos`, listaAnexosCapacitacionSchema),
  });
}

/** La foto de un anexo (la API la entrega solo con el access token). No cambia nunca. */
export function useImagenAnexo(id: number, idAnexo: number) {
  return useQuery({
    queryKey: clavesCapacitaciones.imagen(id, idAnexo),
    queryFn: () => pedirBlob(`/capacitaciones/${id}/anexos/${idAnexo}`),
    staleTime: Infinity,
  });
}

/**
 * Cambios en los anexos al guardar la edición: primero se quitan los marcados y luego se suben
 * las fotos nuevas.
 */
export function useGuardarAnexos() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, quitar, fotos }: { id: number; quitar: number[]; fotos: File[] }) => {
      for (const idAnexo of quitar) {
        await pedirSinRespuesta(`/capacitaciones/${id}/anexos/${idAnexo}`, { method: 'DELETE' });
      }
      if (fotos.length === 0) return;
      const formulario = new FormData();
      for (const foto of fotos) formulario.append('fotos', foto);
      await pedir(`/capacitaciones/${id}/anexos`, listaAnexosCapacitacionSchema, {
        method: 'POST',
        body: formulario,
      });
    },
    onSettled: (_, __, { id }) =>
      cliente.invalidateQueries({ queryKey: clavesCapacitaciones.anexos(id), exact: true }),
  });
}
