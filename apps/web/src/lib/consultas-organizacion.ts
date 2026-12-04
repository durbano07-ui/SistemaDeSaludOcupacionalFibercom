import {
  type BaseDatos,
  type BaseRespuesta,
  baseRespuestaSchema,
  listaBasesSchema,
} from '@smo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { enviar, pedir, pedirSinRespuesta } from './api';

// Consultas del administrador para la organización (bases; luego departamentos y cargos).

export const clavesOrganizacion = {
  bases: ['bases'] as const,
};

export function useBases() {
  return useQuery({
    queryKey: clavesOrganizacion.bases,
    queryFn: () => pedir('/bases', listaBasesSchema),
  });
}

/** Crea una base (sin id) o la renombra (con id); la tabla se actualiza con la respuesta. */
export function useGuardarBase() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: BaseDatos }): Promise<BaseRespuesta> =>
      id === undefined
        ? enviar('/bases', baseRespuestaSchema, datos)
        : enviar(`/bases/${id}`, baseRespuestaSchema, datos, 'PATCH'),
    onSuccess: (base) =>
      cliente.setQueryData<BaseRespuesta[]>(clavesOrganizacion.bases, (bases = []) =>
        [...bases.filter((b) => b.id !== base.id), base].sort((a, b) =>
          a.nombre.localeCompare(b.nombre, 'es'),
        ),
      ),
  });
}

export function useEliminarBase() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => pedirSinRespuesta(`/bases/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) =>
      cliente.setQueryData<BaseRespuesta[]>(clavesOrganizacion.bases, (bases = []) =>
        bases.filter((b) => b.id !== id),
      ),
  });
}
