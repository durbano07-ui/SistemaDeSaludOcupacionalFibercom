import { AsyncLocalStorage } from 'node:async_hooks';

import type { NextFunction, Request, Response } from 'express';

/** Datos de la petición en curso que necesitan los servicios (por ejemplo, la auditoría). */
export interface ContextoPeticion {
  ip: string;
  agenteUsuario?: string;
  /** Se completan cuando JwtAuthGuard valida el access token. */
  idUsuario?: number;
  idSesion?: bigint;
}

const almacen = new AsyncLocalStorage<ContextoPeticion>();

/** Contexto de la petición en curso, o `undefined` fuera de una petición HTTP (tareas, pruebas). */
export function contextoActual(): ContextoPeticion | undefined {
  return almacen.getStore();
}

/**
 * Quita el prefijo de las IPv4 mapeadas en IPv6: la API escucha en IPv4 e IPv6 a la vez, y Node
 * entrega una conexión IPv4 como `::ffff:192.168.1.20`. Las demás IP quedan igual.
 */
export function normalizarIp(ip: string): string;
export function normalizarIp(ip: string | null): string | null;
export function normalizarIp(ip: string | null): string | null {
  return ip?.replace(/^::ffff:(?=\d{1,3}(\.\d{1,3}){3}$)/i, '') ?? null;
}

/** IP del cliente tal como la ve Express (respeta `trust proxy` si se configura). */
export function ipDe(req: Request): string {
  return normalizarIp(req.ip ?? req.socket.remoteAddress ?? 'desconocida').slice(0, 45);
}

/** Middleware de Express: abre un contexto por petición. */
export function middlewareContexto(req: Request, _res: Response, next: NextFunction): void {
  const agente = req.get('user-agent');
  almacen.run({ ip: ipDe(req), agenteUsuario: agente?.slice(0, 255) }, next);
}
