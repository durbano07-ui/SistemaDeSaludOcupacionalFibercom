import { z } from 'zod';

export const baseSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(80, 'Máximo 80 caracteres'),
});

export type BaseDatos = z.infer<typeof baseSchema>;

export const baseRespuestaSchema = z.object({
  id: z.number().int(),
  nombre: z.string(),
  creadoPor: z.string().nullable(),
  creadoEn: z.string(),
  cantidadUsuarios: z.number().int(),
});

export type BaseRespuesta = z.infer<typeof baseRespuestaSchema>;
export const listaBasesSchema = z.array(baseRespuestaSchema);
