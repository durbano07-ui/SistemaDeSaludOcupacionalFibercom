import type { Request } from 'express';
import { describe, expect, it } from 'vitest';

import { ipDe, normalizarIp } from './contexto-peticion.js';

describe('normalizarIp', () => {
  it('quita el prefijo de una IPv4 mapeada en IPv6', () => {
    expect(normalizarIp('::ffff:127.0.0.1')).toBe('127.0.0.1');
    expect(normalizarIp('::FFFF:192.168.1.20')).toBe('192.168.1.20');
  });

  it('deja igual las IPv4, las IPv6 de verdad y los valores vacíos', () => {
    expect(normalizarIp('10.0.0.9')).toBe('10.0.0.9');
    expect(normalizarIp('::1')).toBe('::1');
    expect(normalizarIp('2001:db8::ffff:1')).toBe('2001:db8::ffff:1');
    expect(normalizarIp('::ffff:abcd')).toBe('::ffff:abcd');
    expect(normalizarIp(null)).toBeNull();
  });

  it('ipDe guarda la IP ya normalizada', () => {
    expect(ipDe({ ip: '::ffff:127.0.0.1', socket: {} } as Request)).toBe('127.0.0.1');
    expect(ipDe({ ip: undefined, socket: {} } as unknown as Request)).toBe('desconocida');
  });
});
