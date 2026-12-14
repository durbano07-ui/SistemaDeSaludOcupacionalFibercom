import {
  type CodigoPermiso,
  type CodigoRol,
  type EstadoUsuario,
  listaUsuariosSchema,
  opcionesUsuariosSchema,
  type PersonalEdicion,
  TAMANO_PAGINA_USUARIOS,
  type TipoUsuario,
  type UsuarioEdicion,
  type UsuarioNuevo,
  usuarioRespuestaSchema,
} from '@smo/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { enviar, pedir, pedirSinRespuesta } from './api';

// Consultas del administrador para los usuarios del sistema y el personal.

export interface FiltrosUsuarios {
  q: string;
  rol: CodigoRol | '';
  tipo: TipoUsuario | '';
  estado: EstadoUsuario | '';
  pagina: number;
}

export const clavesUsuarios = {
  todos: ['usuarios'] as const,
  lista: (filtros: FiltrosUsuarios) => ['usuarios', 'lista', filtros] as const,
  opciones: ['usuarios', 'opciones'] as const,
};

export function useUsuarios(filtros: FiltrosUsuarios) {
  const parametros = new URLSearchParams({
    pagina: String(filtros.pagina),
    tamano: String(TAMANO_PAGINA_USUARIOS),
  });
  if (filtros.q.trim()) parametros.set('q', filtros.q.trim());
  if (filtros.rol) parametros.set('rol', filtros.rol);
  if (filtros.tipo) parametros.set('tipo', filtros.tipo);
  if (filtros.estado) parametros.set('estado', filtros.estado);

  return useQuery({
    queryKey: clavesUsuarios.lista(filtros),
    queryFn: () => pedir(`/usuarios?${parametros.toString()}`, listaUsuariosSchema),
    // Al cambiar de página o de filtro se sigue viendo la tabla anterior
    placeholderData: keepPreviousData,
  });
}

/** Roles, bases, cargos y permisos para los formularios. Casi no cambian. */
export function useOpcionesUsuarios() {
  return useQuery({
    queryKey: clavesUsuarios.opciones,
    queryFn: () => pedir('/usuarios/opciones', opcionesUsuariosSchema),
    staleTime: 5 * 60_000,
  });
}

/** Después de cualquier cambio se vuelve a pedir la lista (orden, filtros y resumen). */
function useAlCambiar() {
  const cliente = useQueryClient();
  return () => cliente.invalidateQueries({ queryKey: clavesUsuarios.todos });
}

/** Crea un usuario (sin id) o edita sus datos (con id). */
export function useGuardarUsuario() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: (
      cambio: { id: undefined; datos: UsuarioNuevo } | { id: number; datos: UsuarioEdicion },
    ) =>
      cambio.id === undefined
        ? enviar('/usuarios', usuarioRespuestaSchema, cambio.datos)
        : enviar(`/usuarios/${cambio.id}`, usuarioRespuestaSchema, cambio.datos, 'PATCH'),
    onSuccess: alCambiar,
  });
}

/** Edita los datos de alguien del personal (no inicia sesión). */
export function useGuardarPersonal() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: ({ id, datos }: { id: number; datos: PersonalEdicion }) =>
      enviar(`/usuarios/${id}/personal`, usuarioRespuestaSchema, datos, 'PATCH'),
    onSuccess: alCambiar,
  });
}

export function useCambiarEstado() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: ({ id, estado }: { id: number; estado: EstadoUsuario }) =>
      enviar(`/usuarios/${id}/estado`, usuarioRespuestaSchema, { estado }, 'PATCH'),
    onSuccess: alCambiar,
  });
}

export function useRestablecerContrasena() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: ({ id, contrasena }: { id: number; contrasena: string }) =>
      pedirSinRespuesta(`/usuarios/${id}/contrasena`, {
        method: 'POST',
        body: JSON.stringify({ contrasena }),
        headers: { 'Content-Type': 'application/json' },
      }),
    // Puede haberse desbloqueado
    onSuccess: alCambiar,
  });
}

export function useGuardarPermisos() {
  const alCambiar = useAlCambiar();
  return useMutation({
    mutationFn: ({ id, permisos }: { id: number; permisos: CodigoPermiso[] }) =>
      enviar(`/usuarios/${id}/permisos`, usuarioRespuestaSchema, { permisos }, 'PUT'),
    onSuccess: alCambiar,
  });
}
