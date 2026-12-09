import { z } from 'zod';

/** Inicio de sesión con Google: el ID token que entrega Google Identity Services. */
export const loginGoogleSchema = z.object({
  credencial: z.string().min(1, 'La credencial de Google es obligatoria'),
});
export type DatosLoginGoogle = z.infer<typeof loginGoogleSchema>;
