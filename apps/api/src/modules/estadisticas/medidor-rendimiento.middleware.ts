import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { PREFIJO_API } from '../../app.setup.js';
import { RegistroRendimiento } from './registro-rendimiento.js';

/** No se miden: la salud (la consultan monitores) ni las exportaciones (son lentas a propósito). */
const EXCLUIDAS = [/\/salud(\?|$)/, /\/reportes\/[^/]+\/(excel|pdf)(\?|$)/];

/**
 * Patrón de la ruta que atendió la petición (p. ej. /usuarios/:id), sin el prefijo de la API,
 * para agrupar /usuarios/3 y /usuarios/7. null si ninguna ruta la atendió (404): ahí responde
 * el comodín de Nest (/api/v1*path); la API no tiene rutas con comodines.
 */
export function patronDeRuta(req: Pick<Request, 'baseUrl' | 'route'>): string | null {
  const ruta = (req.route as { path?: unknown } | undefined)?.path;
  if (typeof ruta !== 'string' || ruta.includes('*')) return null;
  const completa = `${req.baseUrl ?? ''}${ruta}`;
  return completa.replace(new RegExp(`^/${PREFIJO_API}(?=/|$)`), '') || '/';
}

/**
 * Mide el tiempo de respuesta de cada petición HTTP, de principio a fin: incluye los guards
 * (401/403) y las rutas que no existen (404), que un interceptor no ve.
 */
@Injectable()
export class MedidorRendimiento implements NestMiddleware {
  constructor(private readonly registro: RegistroRendimiento) {}

  use(req: Request, res: Response, siguiente: NextFunction): void {
    // OPTIONS: las consultas previas de CORS las responde el middleware de CORS, sin la API
    if (req.method === 'OPTIONS' || EXCLUIDAS.some((r) => r.test(req.originalUrl ?? ''))) {
      siguiente();
      return;
    }
    const inicio = process.hrtime.bigint();
    // 'finish': ya se envió la respuesta y la ruta (req.route) está resuelta
    res.once('finish', () => {
      this.registro.registrar({
        duracionMs: Number(process.hrtime.bigint() - inicio) / 1e6,
        metodo: req.method,
        ruta: patronDeRuta(req),
        estado: res.statusCode,
      });
    });
    siguiente();
  }
}
