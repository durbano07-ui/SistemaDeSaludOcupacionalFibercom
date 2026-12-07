import { z } from 'zod';

import { idElegido } from '../validadores/formulario.js';

// Departamentos de la empresa y sus cargos. El administrador los crea, renombra, activa o
// desactiva, y elimina los que nunca se usaron.

// ------------------------------------------------------------ entrada

export const departamentoSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(100, 'Máximo 100 caracteres'),
});

export const cargoSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(120, 'Máximo 120 caracteres'),
  idDepartamento: idElegido('Elige el departamento'),
});

export const estadoOrganizacionSchema = z.object({
  estado: z.enum(['activo', 'inactivo'], { error: 'Elige el estado' }),
});

export type DepartamentoDatos = z.output<typeof departamentoSchema>;
export type CargoDatos = z.output<typeof cargoSchema>;
export type EstadoOrganizacion = z.output<typeof estadoOrganizacionSchema>['estado'];

// ------------------------------------------------------------ respuestas

export const cargoRespuestaSchema = z.object({
  id: z.number().int(),
  nombre: z.string(),
  estado: z.enum(['activo', 'inactivo']),
  idDepartamento: z.number().int(),
  cantidadUsuarios: z.number().int(),
  creadoEn: z.string(),
});

export const departamentoRespuestaSchema = z.object({
  id: z.number().int(),
  nombre: z.string(),
  estado: z.enum(['activo', 'inactivo']),
  creadoEn: z.string(),
  /** Suma de los usuarios de sus cargos. */
  cantidadUsuarios: z.number().int(),
  cargos: z.array(cargoRespuestaSchema),
});

export const listaDepartamentosSchema = z.array(departamentoRespuestaSchema);

export type CargoRespuesta = z.output<typeof cargoRespuestaSchema>;
export type DepartamentoRespuesta = z.output<typeof departamentoRespuestaSchema>;
