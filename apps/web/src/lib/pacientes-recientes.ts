import { z } from 'zod';

// Últimos pacientes que abrió el médico en este navegador (localStorage), para volver a ellos con
// un clic desde la pantalla de inicio. Es por médico, guarda solo lo necesario para la lista y se
// borra al cerrar sesión. No se envía a ningún servidor.

const PREFIJO = 'smo:pacientes-recientes:';
export const MAX_RECIENTES = 8;

const recienteSchema = z.object({
  id: z.number().int(),
  apellidos: z.string(),
  nombres: z.string(),
  base: z.string(),
});
export type PacienteReciente = z.infer<typeof recienteSchema>;

const clave = (idUsuario: number) => `${PREFIJO}${idUsuario}`;

/** Recientes del médico, el último abierto primero ([] si no hay o están dañados). */
export function leerRecientes(idUsuario: number): PacienteReciente[] {
  try {
    const texto = localStorage.getItem(clave(idUsuario));
    if (!texto) return [];
    const lista = z.array(recienteSchema).safeParse(JSON.parse(texto));
    if (lista.success) return lista.data.slice(0, MAX_RECIENTES);
  } catch {
    // JSON dañado o almacenamiento no disponible
  }
  borrarRecientes(idUsuario);
  return [];
}

/** Pone al paciente primero en la lista (sin repetirlo) y deja como máximo MAX_RECIENTES. */
export function registrarReciente(idUsuario: number, paciente: PacienteReciente): void {
  const { id, apellidos, nombres, base } = paciente;
  const lista = [
    { id, apellidos, nombres, base },
    ...leerRecientes(idUsuario).filter((p) => p.id !== id),
  ].slice(0, MAX_RECIENTES);
  try {
    localStorage.setItem(clave(idUsuario), JSON.stringify(lista));
  } catch {
    // Sin espacio o almacenamiento bloqueado: la lista es solo una ayuda
  }
}

function borrarRecientes(idUsuario: number): void {
  try {
    localStorage.removeItem(clave(idUsuario));
  } catch {
    // nada que borrar
  }
}

/** Borra los recientes de todos los médicos de este navegador (al cerrar sesión). */
export function borrarTodosLosRecientes(): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIJO))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    // nada que borrar
  }
}
