import { z } from 'zod';

import { idElegido } from '../validadores/formulario.js';

// Esquemas de entrada
export const departamentoSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(20, 'Máximo 20 caracteres'),
});

export const cargoSchema = z.object({
  nombre: z.string().trim().min(2, 'Mínimo 2 caracteres').max(20, 'Máximo 20 caracteres'),
  idDepartamento: idElegido('Elige el departamento'),
});

export const estadoOrganizacionSchema = z.object({
  estado: z.enum(['activo', 'inactivo'], { error: 'Elige el estado' }),
});

//Tipos
export type DepartamentoDatos = z.output<typeof departamentoSchema>;
export type CargoDatos = z.output<typeof cargoSchema>;
export type EstadoOganizacion = z.output<typeof estadoOrganizacionSchema>['estado'];

//Esquemas de respuesta
export const cargoRespuestaSchema = z.object({
  id: z.number(),
  nombre: z.string(),
  estado: z.enum(['activo', 'inactivo']),
  idDepartamento: z.number(),
  cantidadUsuarios: z.number(),
  creadoEn: z.string(),
});

export const listaDepartamentosSchema = z.array(departamentoSchema);
