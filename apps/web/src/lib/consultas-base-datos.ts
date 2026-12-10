import {
  CABECERA_ACCESO_BD,
  CODIGO_ACCESO_BD_REQUERIDO,
  listaTablasSchema,
  paginaRegistrosSchema,
  type Registro,
  registroSchema,
  solicitarCodigoRespuestaSchema,
  tablaEstructuraSchema,
  TAMANO_PAGINA_BD,
  verificarCodigoRespuestaSchema,
} from '@smo/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { enviar, ErrorApi, pedir } from './api';

// Pestaña Base de datos. El token de acceso (tras el código del correo) vive solo en el estado
// de la página: se manda en cada petición y no se guarda en ningún otro lado.

/** 403 de la API cuando falta o venció la verificación por correo. */
export const esAccesoBdRequerido = (error: unknown) =>
  error instanceof ErrorApi &&
  error.status === 403 &&
  error.extensiones.codigo === CODIGO_ACCESO_BD_REQUERIDO;

export const clavesBd = {
  todo: ['base-datos'] as const,
  tablas: ['base-datos', 'tablas'] as const,
  estructura: (tabla: string) => ['base-datos', 'estructura', tabla] as const,
  registros: (tabla: string) => ['base-datos', 'registros', tabla] as const,
};

export interface FiltrosRegistros {
  pagina: number;
  buscar: string;
  /** Columna; con `-` delante, descendente. */
  orden: string | null;
}

const conAcceso = (token: string, opciones: RequestInit = {}): RequestInit => ({
  ...opciones,
  headers: { ...opciones.headers, [CABECERA_ACCESO_BD]: token },
});

const tabla = (nombre: string) => `/base-datos/tablas/${encodeURIComponent(nombre)}`;

export function useSolicitarCodigo() {
  return useMutation({
    mutationFn: () => enviar('/base-datos/codigo', solicitarCodigoRespuestaSchema, {}),
  });
}

export function useVerificarCodigo() {
  return useMutation({
    mutationFn: (codigo: string) =>
      enviar('/base-datos/verificar', verificarCodigoRespuestaSchema, { codigo }),
  });
}

export function useTablasBd(token: string) {
  return useQuery({
    queryKey: clavesBd.tablas,
    queryFn: () => pedir('/base-datos/tablas', listaTablasSchema, conAcceso(token)),
    retry: false,
  });
}

export function useEstructuraBd(token: string, nombre: string) {
  return useQuery({
    queryKey: clavesBd.estructura(nombre),
    queryFn: () => pedir(tabla(nombre), tablaEstructuraSchema, conAcceso(token)),
    staleTime: Infinity,
    retry: false,
  });
}

export function useRegistrosBd(token: string, nombre: string, filtros: FiltrosRegistros) {
  return useQuery({
    queryKey: [...clavesBd.registros(nombre), filtros],
    queryFn: () => {
      const parametros = new URLSearchParams({
        pagina: String(filtros.pagina),
        tamano: String(TAMANO_PAGINA_BD),
      });
      if (filtros.buscar.trim()) parametros.set('buscar', filtros.buscar.trim());
      if (filtros.orden) parametros.set('orden', filtros.orden);
      return pedir(
        `${tabla(nombre)}/registros?${parametros.toString()}`,
        paginaRegistrosSchema,
        conAcceso(token),
      );
    },
    placeholderData: keepPreviousData,
    retry: false,
  });
}

/** Crea (sin `id`) o edita un registro. Refresca los registros y el número de filas. */
export function useGuardarRegistroBd(token: string, nombre: string) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      datos,
    }: {
      id?: string;
      datos: Record<string, unknown>;
    }): Promise<Registro> =>
      pedir(
        id === undefined
          ? `${tabla(nombre)}/registros`
          : `${tabla(nombre)}/registros/${encodeURIComponent(id)}`,
        registroSchema,
        conAcceso(token, {
          method: id === undefined ? 'POST' : 'PATCH',
          body: JSON.stringify(datos),
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    onSuccess: async () => {
      await Promise.all([
        cliente.invalidateQueries({ queryKey: clavesBd.registros(nombre) }),
        cliente.invalidateQueries({ queryKey: clavesBd.tablas }),
      ]);
    },
  });
}
