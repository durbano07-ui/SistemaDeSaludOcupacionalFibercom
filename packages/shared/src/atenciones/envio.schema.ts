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

export const envioDocumentoSchema = z.object({
  tipo: tipoDocumentoSchema,
  correo: z
    .string({ error: 'Ingresa el correo' })
    .trim()
    .min(1, 'Ingresa el correo')
    .max(150, 'Máximo 150 caracteres')
    .pipe(z.email('El correo no es válido')),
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
