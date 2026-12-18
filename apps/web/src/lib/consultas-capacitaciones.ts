import {
  type Capacitacion,
  type CapacitacionEdicion,
  capacitacionRespuestaSchema,
  listaAnexosCapacitacionSchema,
  listaCapacitacionesSchema,
  listaPersonalCapacitacionSchema,
  listaTemasGuardadosSchema,
} from '@smo/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { enviar, pedir, pedirBlob, pedirSinRespuesta } from './api';

// Capacitaciones del personal (contrato en @smo/shared, capacitaciones/capacitacion.schema.ts).

export const clavesCapacitaciones = {
  todas: ['capacitaciones'] as const,
  lista: (anio: number, mes?: number) => ['capacitaciones', anio, mes ?? 'anio'] as const,
  personal: ['capacitaciones', 'personal'] as const,
  temas: (id: number) => ['capacitaciones', 'temas', id] as const,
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
