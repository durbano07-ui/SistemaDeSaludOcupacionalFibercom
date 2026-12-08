import type { INestApplication } from '@nestjs/common';
import { recursosSchema, rendimientoSchema, rutasRendimientoSchema } from '@smo/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MonitorRecursos } from '../src/modules/estadisticas/monitor-recursos.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, token, usuarioSistema } from './apoyo-clinico.js';

// Rendimiento de la API: el middleware mide cada petición (también 401 y 404) y los
// endpoints de /admin/estadisticas/rendimiento las resumen. Todo está en memoria.

describe('Rendimiento (integración)', () => {
  let app: INestApplication;
  let tokenAdmin: string;
  let tokenMedico: string;

  const http = () => request(app.getHttpServer());
  const conToken = <T extends request.Test>(peticion: T, tokenAcceso = tokenAdmin) =>
    peticion.set('Authorization', `Bearer ${tokenAcceso}`);

  const rutas = async () =>
    rutasRendimientoSchema.parse(
      (await conToken(http().get('/api/v1/admin/estadisticas/rendimiento/rutas')).expect(200)).body,
    ).rutas;

  beforeAll(async () => {
    app = await crearApp();
    const prisma = app.get(PrismaService);
    await usuarioSistema(prisma, 'prueba_rend_admin', 'administrador', cedulaNueva());
    await usuarioSistema(prisma, 'prueba_rend_medico', 'medico_ocupacional', cedulaNueva());
    tokenAdmin = await token(app, 'prueba_rend_admin');
    tokenMedico = await token(app, 'prueba_rend_medico');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('agrupa por patrón de ruta y cuenta los 401 y los 404', async () => {
    await conToken(http().get('/api/v1/departamentos')).expect(200);
    await conToken(http().get('/api/v1/usuarios/999999999')).expect(404);
    await conToken(http().get('/api/v1/usuarios/999999998')).expect(404);
    await http().get('/api/v1/departamentos').expect(401);
    await http().get('/api/v1/no-existe').expect(404);
    // Las consultas previas de CORS y la salud no se miden
    await http().options('/api/v1/departamentos');
    await http().get('/api/v1/salud');

    const lista = await rutas();
    const de = (metodo: string, ruta: string | null) =>
      lista.find((r) => r.metodo === metodo && r.ruta === ruta);

    // /usuarios/999999999 y /usuarios/999999998 son la misma ruta
    expect(de('GET', '/usuarios/:id')).toMatchObject({ peticiones: 2, errores4xx: 2 });
    // La de sin sesión la rechaza el guard: también se mide
    expect(de('GET', '/departamentos')).toMatchObject({ peticiones: 2, errores4xx: 1 });
    // La ruta que no existe queda sin patrón
    expect(de('GET', null)).toMatchObject({ peticiones: 1, errores4xx: 1 });
    expect(lista.some((r) => r.metodo === 'OPTIONS')).toBe(false);
    expect(lista.some((r) => r.ruta?.startsWith('/salud'))).toBe(false);
    for (const r of lista) {
      expect(r.promedioMs).not.toBeNull();
      expect(r.maxMs).toBeGreaterThanOrEqual(r.p95Ms ?? 0);
    }
  });

  it('el resumen trae los errores en total y en la serie', async () => {
    const r = rendimientoSchema.parse(
      (await conToken(http().get('/api/v1/admin/estadisticas/rendimiento?rango=24h')).expect(200))
        .body,
    );
    expect(r.serie).toHaveLength(96);
    expect(r.errores4xx).toBeGreaterThanOrEqual(4);
    expect(r.serie.reduce((suma, p) => suma + p.errores4xx, 0)).toBe(r.errores4xx);
  });

  it('recursos: estado actual del proceso y serie con la muestra del minuto', async () => {
    app.get(MonitorRecursos).muestrear();
    const r = recursosSchema.parse(
      (await conToken(http().get('/api/v1/admin/estadisticas/rendimiento/recursos')).expect(200))
        .body,
    );
    expect(r.rango).toBe('1h');
    expect(r.serie).toHaveLength(60);
    expect(r.serie.at(-1)?.rss).toBeGreaterThan(0);
    expect(r.actual.memoria.rss).toBeGreaterThan(0);
    expect(r.actual.cpuPct).not.toBeNull();
  });

  it('valida el rango y exige el permiso de supervisión', async () => {
    await conToken(http().get('/api/v1/admin/estadisticas/rendimiento/rutas?rango=7d')).expect(400);
    await conToken(
      http().get('/api/v1/admin/estadisticas/rendimiento/recursos'),
      tokenMedico,
    ).expect(403);
  });
});
