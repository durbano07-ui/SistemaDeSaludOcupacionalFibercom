import { z } from 'zod';

import { fechaSchema } from '../fechas/fechas.js';

export const CONSUMOS_TABACO = ['no', 'ocasional', 'diario', 'ex_fumador'] as const;
export const consumoTabacoSchema = z.enum(CONSUMOS_TABACO, {
  error: 'Elige el consumo de tabaco',
});
export type ConsumoTabaco = z.infer<typeof consumoTabacoSchema>;

export const CONSUMOS_ALCOHOL = ['no', 'ocasional', 'semanal', 'ex_consumidor'] as const;
export const consumoAlcoholSchema = z.enum(CONSUMOS_ALCOHOL, {
  error: 'Elige el consumo de alcohol',
});
export type ConsumoAlcohol = z.infer<typeof consumoAlcoholSchema>;

/** Textos para el select y la vista de la historia */
export const NOMBRES_CONSUMO_TABACO: Record<ConsumoTabaco, string> = {
  no: 'No fuma',
  ocasional: 'Ocasional',
  diario: 'Diario',
  ex_fumador: 'Ex fumador',
};

export const NOMBRES_CONSUMO_ALCOHOL: Record<ConsumoAlcohol, string> = {
  no: 'No bebe',
  ocasional: 'Ocasional',
  semanal: 'Semanal',
  ex_consumidor: 'Ex consumidor',
};

export const MAX_TEXTO_HISTORIA = 2000;
export const MAX_TEXTO_CORTO_HISTORIA = 255;

function textoHistoria(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .nullish()
    .transform((valor) => valor || null);
}

function enumOpcional<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (v === '' || v === undefined ? null : v), schema.nullable());
}

export const historiaEntradaSchema = z.object({
  antecedentesPersonales: textoHistoria(MAX_TEXTO_HISTORIA),
  antecedentesQuirurgicos: textoHistoria(MAX_TEXTO_HISTORIA),
  antecedentesFamiliares: textoHistoria(MAX_TEXTO_HISTORIA),
  alergias: textoHistoria(MAX_TEXTO_HISTORIA),
  consumoTabaco: enumOpcional(consumoTabacoSchema),
  consumoAlcohol: enumOpcional(consumoAlcoholSchema),
  otrasSustancias: textoHistoria(MAX_TEXTO_CORTO_HISTORIA),
  actividadFisica: textoHistoria(MAX_TEXTO_CORTO_HISTORIA),
  medicacionHabitual: textoHistoria(MAX_TEXTO_HISTORIA),
});

export type HistoriaEntrada = z.input<typeof historiaEntradaSchema>;
export type HistoriaDatos = z.output<typeof historiaEntradaSchema>;

export const historiaDetalleSchema = z.object({
  id: z.number().int(),
  numeroHistoria: z.string(),
  fechaApertura: fechaSchema,
  antecedentesPersonales: z.string().nullable(),
  antecedentesQuirurgicos: z.string().nullable(),
  antecedentesFamiliares: z.string().nullable(),
  alergias: z.string().nullable(),
  consumoTabaco: consumoTabacoSchema.nullable(),
  consumoAlcohol: consumoAlcoholSchema.nullable(),
  otrasSustancias: z.string().nullable(),
  actividadFisica: z.string().nullable(),
  medicacionHabitual: z.string().nullable(),
  actualizadoEn: z.string(),
});
export type HistoriaDetalle = z.infer<typeof historiaDetalleSchema>;

export function formatearNumeroHistoria(secuencia: number): string {
  if (!Number.isInteger(secuencia) || secuencia < 1 || secuencia > 999_999) {
    throw new RangeError('Número de historia inválido. Debe ser un entero entre 1 y 999999.');
  }
  return `HC-${String(secuencia).padStart(6, '0')}`;
}
