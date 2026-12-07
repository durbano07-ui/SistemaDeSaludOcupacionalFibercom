import { z } from 'zod';

import { type cargoRespuestaSchema, departamentoSchema } from './departamento.schema.js';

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

export const listaDepartamentosSchema = z.array(departamentoSchema);

export type CargoRespuesta = z.output<typeof cargoRespuestaSchema>;
export type DepartamentoRespuesta = z.output<typeof departamentoSchema>;
