import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';

import { BadRequestException } from '@nestjs/common';
import {
  EXTENSIONES_ANEXO,
  EXTENSIONES_MATERIAL,
  LIMITES_CAPACITACION,
  type NuevaCapacitacion,
} from '@smo/shared';

import type { ErrorCampo } from '../../common/pipes/zod-validation.pipe.js';

// Carpeta privada junto a dist/ (apps/api/capacitaciones; smo/capacitaciones en el hosting), fuera
// de Git y de la carpeta pública. Cada archivo se guarda con un nombre aleatorio: el original solo
// queda en la base (nombre_original), así nunca se usa como ruta.
export const CARPETA_MATERIAL = new URL('../../../capacitaciones/', import.meta.url);

/** Archivo recibido por multer (en memoria). */
export interface ArchivoSubido {
  originalname: string;
  size: number;
  buffer: Buffer;
}

/** Archivo ya guardado en disco. */
export interface ArchivoGuardado {
  archivo: string;
  nombreOriginal: string;
}

/** Máximo de archivos por petición: todo el material posible de una capacitación. */
export const MAXIMO_ARCHIVOS = LIMITES_CAPACITACION.temas * LIMITES_CAPACITACION.material;
export const MAXIMO_BYTES_ARCHIVO = LIMITES_CAPACITACION.megabytesArchivo * 1024 * 1024;

export const MAXIMO_BYTES_ANEXO = LIMITES_CAPACITACION.megabytesAnexo * 1024 * 1024;

const EXTENSIONES = new Set<string>(EXTENSIONES_MATERIAL);
const EXTENSIONES_FOTO = new Set<string>(EXTENSIONES_ANEXO);

/** Tipo de imagen según sus primeros bytes (no se confía en la extensión). */
export function tipoDeImagen(contenido: Buffer): 'image/jpeg' | 'image/png' | null {
  if (contenido.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (
    contenido.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  return null;
}

/** Fotos para los anexos: JPG o PNG de verdad, sin pasar del tamaño ni del máximo por capacitación. */
export function validarFotos(fotos: ArchivoSubido[], yaGuardadas: number): void {
  const error = (mensaje: string) =>
    new BadRequestException({
      message: 'Los datos enviados no son válidos',
      errores: [{ campo: 'fotos', mensaje }],
    });
  if (fotos.length === 0) throw error('Elige al menos una foto');
  if (yaGuardadas + fotos.length > LIMITES_CAPACITACION.anexos) {
    throw error(`Máximo ${LIMITES_CAPACITACION.anexos} fotos por capacitación`);
  }
  for (const foto of fotos) {
    const nombre = nombreUtf8(foto.originalname);
    if (!EXTENSIONES_FOTO.has(extname(nombre).toLowerCase()) || !tipoDeImagen(foto.buffer)) {
      throw error(`«${nombre}» no es una foto JPG o PNG`);
    }
    if (foto.size > MAXIMO_BYTES_ANEXO) {
      throw error(`«${nombre}» supera los ${LIMITES_CAPACITACION.megabytesAnexo} MB`);
    }
  }
}

/** Multer entrega el nombre en latin1; el navegador lo envía en UTF-8. */
function nombreUtf8(nombre: string): string {
  return Buffer.from(nombre, 'latin1').toString('utf8');
}

/**
 * Cada material de tipo archivo debe apuntar a un archivo enviado, sin repetirlo, y no puede
 * sobrar ninguno. Revisa también la extensión y el tamaño.
 */
export function validarArchivos(datos: NuevaCapacitacion, archivos: ArchivoSubido[]): void {
  const errores: ErrorCampo[] = [];
  const usados = new Set<number>();

  datos.temas.forEach((tema, t) => {
    tema.material.forEach((material, m) => {
      if (material.tipo !== 'archivo') return;
      const campo = `temas.${t}.material.${m}.archivo`;
      const archivo = archivos[material.archivo];
      if (!archivo || usados.has(material.archivo)) {
        errores.push({ campo, mensaje: 'Vuelve a elegir el archivo' });
        return;
      }
      usados.add(material.archivo);
      if (!EXTENSIONES.has(extname(archivo.originalname).toLowerCase())) {
        errores.push({ campo, mensaje: 'Tipo de archivo no permitido' });
      } else if (archivo.size === 0) {
        errores.push({ campo, mensaje: 'El archivo está vacío' });
      } else if (archivo.size > MAXIMO_BYTES_ARCHIVO) {
        errores.push({
          campo,
          mensaje: `El archivo supera los ${LIMITES_CAPACITACION.megabytesArchivo} MB`,
        });
      }
    });
  });

  if (usados.size !== archivos.length && errores.length === 0) {
    errores.push({ campo: 'temas', mensaje: 'Se enviaron archivos que no son parte del material' });
  }
  if (errores.length > 0) {
    throw new BadRequestException({ message: 'Los datos enviados no son válidos', errores });
  }
}

/** Guarda los archivos (en el orden recibido). Si uno falla, borra los ya escritos. */
export async function guardarArchivos(
  archivos: ArchivoSubido[],
  carpeta = CARPETA_MATERIAL,
): Promise<ArchivoGuardado[]> {
  if (archivos.length === 0) return [];
  await mkdir(carpeta, { recursive: true, mode: 0o700 });
  const guardados: ArchivoGuardado[] = [];
  try {
    for (const archivo of archivos) {
      const original = nombreUtf8(archivo.originalname);
      const nombre = `${randomUUID()}${extname(original).toLowerCase()}`;
      await writeFile(new URL(nombre, carpeta), archivo.buffer, { mode: 0o600, flag: 'wx' });
      guardados.push({ archivo: nombre, nombreOriginal: original.slice(0, 255) });
    }
    return guardados;
  } catch (error) {
    await borrarArchivos(
      guardados.map((g) => g.archivo),
      carpeta,
    );
    throw error;
  }
}

/** Borra archivos del material; los que ya no existen se ignoran. */
export async function borrarArchivos(nombres: string[], carpeta = CARPETA_MATERIAL): Promise<void> {
  await Promise.all(nombres.map((n) => rm(new URL(n, carpeta), { force: true })));
}

/** Contenido de un archivo guardado; null si ya no está en disco. */
export async function leerArchivo(
  nombre: string,
  carpeta = CARPETA_MATERIAL,
): Promise<Buffer | null> {
  try {
    return await readFile(new URL(nombre, carpeta));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
