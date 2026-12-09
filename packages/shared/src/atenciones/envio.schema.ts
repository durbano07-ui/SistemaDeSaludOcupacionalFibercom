import { z } from 'zod';

export const TIPOS_DOCUMENTO = ['receta', 'certificado'] as const;
export const tipoDocumentoSchema = z.enum(TIPOS_DOCUMENTO, {
  error: 'Elige receta o certificado',
});
export type TipoDocumento = z.infer<typeof tipoDocumentoSchema>;

export const NOMBRES_DOCUMENTO: Record<TipoDocumento, string> = {
  receta: 'Receta médica',
  certificado: 'Certificado médico',
};

/** Cuerpo de `POST /atenciones/:id/enviar`: se envía al correo registrado del paciente. */
export const envioDocumentoSchema = z.object({
  tipo: tipoDocumentoSchema,
});
export type EnvioDocumentoEntrada = z.input<typeof envioDocumentoSchema>;
export type EnvioDocumento = z.output<typeof envioDocumentoSchema>;

export const envioRealizadoSchema = z.object({
  correo: z.string(),
  fecha: z.string(),
});
export type EnvioRealizado = z.infer<typeof envioRealizadoSchema>;

export const envioRespuestaSchema = envioRealizadoSchema.extend({ tipo: tipoDocumentoSchema });
export type EnvioRespuesta = z.infer<typeof envioRespuestaSchema>;
