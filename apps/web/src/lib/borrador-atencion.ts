import type { Cie10 } from '@smo/shared';
import { z } from 'zod';

// Borrador de "Nueva atención" en el navegador (localStorage): lo escrito sobrevive a una recarga,
// a cerrar la pestaña o a que caduque la sesión. Es por médico y por paciente, caduca a las 24 h y
// se borra al cancelar, al guardar la atención o al cerrar sesión. No se envía a ningún servidor.

const PREFIJO = 'smo:borrador-atencion:';
export const VIGENCIA_BORRADOR_MS = 24 * 60 * 60 * 1000;

const cie10Schema = z.object({ codigo: z.string(), descripcion: z.string() });

const borradorSchema = z.object({
  version: z.literal(1),
  guardadoEn: z.number(),
  /** Valores del formulario tal como los tiene React Hook Form. */
  valores: z.record(z.string(), z.unknown()),
  cie10: cie10Schema.nullable(),
  adicionales: z.array(cie10Schema.nullable()),
  conCertificado: z.boolean(),
  examenGeneral: z.string(),
  novedades: z.record(z.string(), z.string()),
  tratamientoEditado: z.boolean(),
  etapa: z.number().int(),
});
export type BorradorAtencion = z.infer<typeof borradorSchema>;
export type DatosBorrador = Omit<BorradorAtencion, 'version' | 'guardadoEn'> & {
  cie10: Cie10 | null;
};

const clave = (idUsuario: number, idPaciente: number) => `${PREFIJO}${idUsuario}:${idPaciente}`;

/** Borrador vigente del médico para el paciente, o null (si caducó o está dañado, lo borra). */
export function leerBorrador(
  idUsuario: number,
  idPaciente: number,
  ahora = Date.now(),
): BorradorAtencion | null {
  try {
    const texto = localStorage.getItem(clave(idUsuario, idPaciente));
    if (!texto) return null;
    const borrador = borradorSchema.safeParse(JSON.parse(texto));
    if (borrador.success && ahora - borrador.data.guardadoEn < VIGENCIA_BORRADOR_MS) {
      return borrador.data;
    }
  } catch {
    // JSON dañado o almacenamiento no disponible: se trata como "sin borrador"
  }
  borrarBorrador(idUsuario, idPaciente);
  return null;
}

export function guardarBorrador(
  idUsuario: number,
  idPaciente: number,
  datos: DatosBorrador,
  ahora = Date.now(),
): void {
  try {
    const borrador: BorradorAtencion = { version: 1, guardadoEn: ahora, ...datos };
    localStorage.setItem(clave(idUsuario, idPaciente), JSON.stringify(borrador));
  } catch {
    // Sin espacio o almacenamiento bloqueado: la atención sigue funcionando sin borrador
  }
}

export function borrarBorrador(idUsuario: number, idPaciente: number): void {
  try {
    localStorage.removeItem(clave(idUsuario, idPaciente));
  } catch {
    // nada que borrar
  }
}

/** Borra todos los borradores de atención de este navegador (al cerrar sesión). */
export function borrarBorradores(): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIJO))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // nada que borrar
  }
}
