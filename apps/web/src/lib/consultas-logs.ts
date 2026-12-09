import {
  accesosFallidosSchema,
  type AccionAuditoria,
  detalleAuditoriaSchema,
  listaAuditoriaSchema,
  listaSesionesSchema,
  opcionesLogsSchema,
  TAMANO_PAGINA_LOGS,
} from '@smo/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { descargar, pedir } from './api';

/** Filtros de la auditoría tal como están en la pantalla ('' = sin filtro). */
export interface FiltrosAuditoriaWeb {
  desde: string;
  hasta: string;
  idUsuario: string;
  accion: AccionAuditoria[];
  modulo: string;
  q: string;
}

export interface FiltrosSesionesWeb {
  estado: '' | 'abierta' | 'cerrada';
  idUsuario: string;
}

export const clavesLogs = {
  todo: ['logs'] as const,
  opciones: ['logs', 'opciones'] as const,
  auditoria: (filtros: FiltrosAuditoriaWeb, pagina: number) =>
    ['logs', 'auditoria', filtros, pagina] as const,
  detalle: (id: string) => ['logs', 'auditoria', 'detalle', id] as const,
  sesiones: (filtros: FiltrosSesionesWeb, pagina: number) =>
    ['logs', 'sesiones', filtros, pagina] as const,
  fallidos: (desde: string, hasta: string) => ['logs', 'accesos-fallidos', desde, hasta] as const,
};

/** Query string solo con los filtros que tienen valor. */
export function parametrosAuditoria(filtros: FiltrosAuditoriaWeb): URLSearchParams {
  const parametros = new URLSearchParams();
  if (filtros.desde) parametros.set('desde', filtros.desde);
  if (filtros.hasta) parametros.set('hasta', filtros.hasta);
  if (filtros.idUsuario) parametros.set('idUsuario', filtros.idUsuario);
  if (filtros.accion.length) parametros.set('accion', filtros.accion.join(','));
  if (filtros.modulo) parametros.set('modulo', filtros.modulo);
  if (filtros.q.trim()) parametros.set('q', filtros.q.trim());
  return parametros;
}

/** Un rango con "desde" posterior a "hasta" no se consulta (la pantalla lo marca). */
export const rangoValido = (desde: string, hasta: string) => !desde || !hasta || desde <= hasta;

export function useOpcionesLogs() {
  return useQuery({
    queryKey: clavesLogs.opciones,
    queryFn: () => pedir('/logs/opciones', opcionesLogsSchema),
    staleTime: 5 * 60_000,
  });
}

export function useAuditoria(filtros: FiltrosAuditoriaWeb, pagina: number) {
  const parametros = parametrosAuditoria(filtros);
  parametros.set('pagina', String(pagina));
  parametros.set('tamano', String(TAMANO_PAGINA_LOGS));
  return useQuery({
    queryKey: clavesLogs.auditoria(filtros, pagina),
    queryFn: () => pedir(`/logs/auditoria?${parametros.toString()}`, listaAuditoriaSchema),
    enabled: rangoValido(filtros.desde, filtros.hasta),
    // Al cambiar de página o de filtro se sigue viendo la tabla anterior
    placeholderData: keepPreviousData,
  });
}

export function useDetalleAuditoria(id: string) {
  return useQuery({
    queryKey: clavesLogs.detalle(id),
    queryFn: () => pedir(`/logs/auditoria/${id}`, detalleAuditoriaSchema),
    // Un registro de auditoría no cambia nunca
    staleTime: Infinity,
  });
}

export function useSesiones(filtros: FiltrosSesionesWeb, pagina: number) {
  const parametros = new URLSearchParams({
    pagina: String(pagina),
    tamano: String(TAMANO_PAGINA_LOGS),
  });
  if (filtros.estado) parametros.set('estado', filtros.estado);
  if (filtros.idUsuario) parametros.set('idUsuario', filtros.idUsuario);
  return useQuery({
    queryKey: clavesLogs.sesiones(filtros, pagina),
    queryFn: () => pedir(`/logs/sesiones?${parametros.toString()}`, listaSesionesSchema),
    placeholderData: keepPreviousData,
  });
}

export function useAccesosFallidos(desde: string, hasta: string) {
  const parametros = new URLSearchParams();
  if (desde) parametros.set('desde', desde);
  if (hasta) parametros.set('hasta', hasta);
  return useQuery({
    queryKey: clavesLogs.fallidos(desde, hasta),
    queryFn: () => pedir(`/logs/accesos-fallidos?${parametros.toString()}`, accesosFallidosSchema),
    enabled: rangoValido(desde, hasta),
    placeholderData: keepPreviousData,
  });
}

/** Descarga el Excel de la auditoría filtrada; devuelve el nombre del archivo. */
export function exportarAuditoria(filtros: FiltrosAuditoriaWeb): Promise<string> {
  return descargar(
    `/logs/auditoria/excel?${parametrosAuditoria(filtros).toString()}`,
    'auditoria.xlsx',
  );
}
