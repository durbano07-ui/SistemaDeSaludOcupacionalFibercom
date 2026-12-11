import { z } from 'zod';

// Atención virtual: el médico inicia una reunión de Google Meet con el paciente desde la
// pantalla del médico. La reunión sale de la cuenta de Google del consultorio y el enlace llega
// al correo registrado del paciente.

/** Cuerpo de `POST /api/v1/atenciones-virtuales`. */
export const iniciarAtencionVirtualSchema = z.object({
  idPaciente: z.number({ error: 'Elige el paciente' }).int().positive(),
});
export type IniciarAtencionVirtual = z.infer<typeof iniciarAtencionVirtualSchema>;

/** Query de `GET /api/v1/atenciones-virtuales/pendiente`. */
export const consultaReunionPendienteSchema = z.object({
  idPaciente: z.coerce.number().int().positive(),
});

export const ESTADOS_ENVIO_REUNION = ['enviado', 'fallido'] as const;

export const reunionVirtualSchema = z.object({
  id: z.number().int(),
  idPaciente: z.number().int(),
  /** Atención registrada a partir de la reunión, o null si todavía no se registró. */
  idAtencion: z.number().int().nullable(),
  /** Enlace de Google Meet. */
  enlace: z.string(),
  /** Correo al que se envió el enlace. */
  correo: z.string(),
  estadoEnvio: z.enum(ESTADOS_ENVIO_REUNION),
  /** Motivo si el correo no se pudo enviar (el enlace igual sirve). */
  errorEnvio: z.string().nullable(),
  /** Fecha y hora ISO de inicio. */
  inicio: z.string(),
});
export type ReunionVirtual = z.infer<typeof reunionVirtualSchema>;

/**
 * Respuesta de `GET /atenciones-virtuales/pendiente`: la última reunión del médico con ese
 * paciente que todavía no tiene atención registrada (de las últimas horas), o null.
 */
export const reunionPendienteSchema = z.object({ reunion: reunionVirtualSchema.nullable() });
export type ReunionPendiente = z.infer<typeof reunionPendienteSchema>;

/** Horas durante las que una reunión sin atención registrada se ofrece para continuar. */
export const HORAS_REUNION_PENDIENTE = 4;
