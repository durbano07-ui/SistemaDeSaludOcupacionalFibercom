import { readFile } from 'node:fs/promises';

/** Firma y sello escaneados de un médico, como data URI; null si no los tiene. */
export interface FirmaMedico {
  firma: string | null;
  sello: string | null;
}

// Carpeta privada junto a dist/ (apps/api/firmas; smo/firmas en el hosting). Está fuera de Git y de
// la carpeta pública. Archivos: <cédula>-firma.png y <cédula>-sello.png.
const CARPETA_FIRMAS = new URL('../../firmas/', import.meta.url);

async function leerPng(nombre: string, carpeta: URL): Promise<string | null> {
  try {
    return `data:image/png;base64,${(await readFile(new URL(nombre, carpeta))).toString('base64')}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Imágenes del médico con esa cédula: cada documento lleva solo las de quien lo emitió. */
export async function firmaDe(cedula: string, carpeta = CARPETA_FIRMAS): Promise<FirmaMedico> {
  if (!/^\d{10}$/.test(cedula)) return { firma: null, sello: null };
  const [firma, sello] = await Promise.all([
    leerPng(`${cedula}-firma.png`, carpeta),
    leerPng(`${cedula}-sello.png`, carpeta),
  ]);
  return { firma, sello };
}
