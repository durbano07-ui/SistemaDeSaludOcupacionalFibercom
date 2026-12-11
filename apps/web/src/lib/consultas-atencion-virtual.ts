import { type ReunionPendiente, reunionPendienteSchema, reunionVirtualSchema } from '@smo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { enviar, pedir } from './api';
import { claves } from './consultas-medico';

// Atención virtual con Google Meet. La reunión pendiente cuelga de la clave del paciente: al
// registrar la atención (que invalida ['paciente', id]) se vuelve a consultar y desaparece.

const clavePendiente = (idPaciente: number) =>
  [...claves.paciente(idPaciente), 'reunion-pendiente'] as const;

export function useReunionPendiente(idPaciente: number, habilitada: boolean) {
  return useQuery({
    queryKey: clavePendiente(idPaciente),
    queryFn: () =>
      pedir(`/atenciones-virtuales/pendiente?idPaciente=${idPaciente}`, reunionPendienteSchema),
    enabled: habilitada,
  });
}

/** Crea la reunión y envía el enlace; la deja como pendiente del paciente. */
export function useIniciarAtencionVirtual(idPaciente: number) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: () => enviar('/atenciones-virtuales', reunionVirtualSchema, { idPaciente }),
    onSuccess: (reunion) =>
      cliente.setQueryData<ReunionPendiente>(clavePendiente(idPaciente), { reunion }),
  });
}

export function useReenviarEnlace(idPaciente: number) {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (idReunion: number) =>
      enviar(`/atenciones-virtuales/${idReunion}/reenviar`, reunionVirtualSchema, {}),
    onSuccess: (reunion) =>
      cliente.setQueryData<ReunionPendiente>(clavePendiente(idPaciente), { reunion }),
    // Si falla, el estado del envío cambió en la base: se vuelve a leer
    onError: () => cliente.invalidateQueries({ queryKey: clavePendiente(idPaciente) }),
  });
}
