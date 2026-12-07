import {
  type BaseDatos,
  type BaseRespuesta,
  baseRespuestaSchema,
  type CargoDatos,
  cargoRespuestaSchema,
  type DepartamentoDatos,
  departamentoRespuestaSchema,
  type EstadoOrganizacion,
  listaBasesSchema,
  listaDepartamentosSchema,
} from '@smo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { enviar, pedir, pedirSinRespuesta } from './api';

// Consultas del administrador para la organización: bases, departamentos y cargos.

export const clavesOrganizacion = {
  bases: ['bases'] as const,
  departamentos: ['departamentos'] as const,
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

// ------------------------------------------------------------ departamentos y cargos

export function useDepartamentos() {
  return useQuery({
    queryKey: clavesOrganizacion.departamentos,
    queryFn: () => pedir('/departamentos', listaDepartamentosSchema),
  });
}

/**
 * Después de cualquier cambio se vuelve a pedir la lista (los cargos van anidados y los
 * totales cambian) y las opciones de usuarios, que ofrecen solo los cargos activos.
 */
function useAlCambiarOrganizacion() {
  const cliente = useQueryClient();
  return () =>
    Promise.all([
      cliente.invalidateQueries({ queryKey: clavesOrganizacion.departamentos }),
      cliente.invalidateQueries({ queryKey: ['usuarios', 'opciones'] }),
    ]);
}

/** Crea un departamento (sin id) o lo renombra (con id). */
export function useGuardarDepartamento() {
  const alCambiar = useAlCambiarOrganizacion();
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: DepartamentoDatos }) =>
      id === undefined
        ? enviar('/departamentos', departamentoRespuestaSchema, datos)
        : enviar(`/departamentos/${id}`, departamentoRespuestaSchema, datos, 'PATCH'),
    onSuccess: alCambiar,
  });
}

/** Crea un cargo (sin id) o lo renombra o mueve de departamento (con id). */
export function useGuardarCargo() {
  const alCambiar = useAlCambiarOrganizacion();
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: CargoDatos }) =>
      id === undefined
        ? enviar('/cargos', cargoRespuestaSchema, datos)
        : enviar(`/cargos/${id}`, cargoRespuestaSchema, datos, 'PATCH'),
    onSuccess: alCambiar,
  });
}

export type TipoOrganizacion = 'departamento' | 'cargo';

const RUTAS: Record<TipoOrganizacion, string> = {
  departamento: '/departamentos',
  cargo: '/cargos',
};

export function useCambiarEstadoOrganizacion() {
  const alCambiar = useAlCambiarOrganizacion();
  return useMutation({
    mutationFn: ({
      tipo,
      id,
      estado,
    }: {
      tipo: TipoOrganizacion;
      id: number;
      estado: EstadoOrganizacion;
    }) =>
      pedirSinRespuesta(`${RUTAS[tipo]}/${id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ estado }),
        headers: { 'Content-Type': 'application/json' },
      }),
    onSuccess: alCambiar,
  });
}

export function useEliminarOrganizacion() {
  const alCambiar = useAlCambiarOrganizacion();
  return useMutation({
    mutationFn: ({ tipo, id }: { tipo: TipoOrganizacion; id: number }) =>
      pedirSinRespuesta(`${RUTAS[tipo]}/${id}`, { method: 'DELETE' }),
    onSuccess: alCambiar,
  });
}
