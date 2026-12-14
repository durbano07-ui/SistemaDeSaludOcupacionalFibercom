import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { configurarApp } from '../src/app.setup.js';
import { validarEntorno } from '../src/config/entorno.js';

// Con WEB_DIR la API también sirve la web compilada (despliegue en cPanel con una sola app Node.js).
describe('Web servida por la API (WEB_DIR)', () => {
  let app: INestApplication;
  let carpeta: string;

  beforeAll(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'smo-web-'));
    writeFileSync(join(carpeta, 'index.html'), '<!doctype html><title>SMO</title>');
    mkdirSync(join(carpeta, 'assets'));
    writeFileSync(join(carpeta, 'assets', 'app-1234.js'), 'console.log(1);');
    writeFileSync(join(carpeta, 'favicon.svg'), '<svg/>');

    const entorno = validarEntorno({ ...process.env, WEB_DIR: carpeta });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(entorno)],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    configurarApp(app, entorno);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  it('la raíz y cualquier ruta de la web devuelven index.html, sin caché', async () => {
    for (const ruta of ['/', '/medico', '/admin/bases?pagina=2']) {
      const respuesta = await request(app.getHttpServer()).get(ruta).expect(200);
      expect(respuesta.headers['content-type']).toContain('text/html');
      expect(respuesta.text).toContain('<title>SMO</title>');
      expect(respuesta.headers['cache-control']).toBe('no-cache');
    }
  });

  it('las páginas permiten el botón de Google y sus ventanas emergentes', async () => {
    const respuesta = await request(app.getHttpServer()).get('/');
    const csp = respuesta.headers['content-security-policy'];
    expect(csp).toContain("script-src 'self' https://accounts.google.com/gsi/client");
    expect(csp).toContain('frame-src https://accounts.google.com/gsi/');
    expect(respuesta.headers['cross-origin-opener-policy']).toBe('same-origin-allow-popups');
  });

  it('los archivos de assets/ se sirven con caché larga y los demás sin caché', async () => {
    const js = await request(app.getHttpServer()).get('/assets/app-1234.js').expect(200);
    expect(js.text).toBe('console.log(1);');
    expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable');

    const icono = await request(app.getHttpServer()).get('/favicon.svg').expect(200);
    expect(icono.headers['cache-control']).toBe('no-cache');
  });

  it('la API sigue respondiendo JSON y una ruta de la API que no existe no devuelve la web', async () => {
    const salud = await request(app.getHttpServer()).get('/api/v1/salud').expect(200);
    expect(salud.body).toMatchObject({ estado: 'ok' });
    expect(salud.headers['cross-origin-opener-policy']).toBe('same-origin');

    const noExiste = await request(app.getHttpServer()).get('/api/v1/no-existe').expect(404);
    expect(noExiste.headers['content-type']).toContain('application/problem+json');
  });

  it('si WEB_DIR no tiene index.html, la API no arranca y dice por qué', () => {
    const vacia = mkdtempSync(join(tmpdir(), 'smo-web-vacia-'));
    const entorno = validarEntorno({ ...process.env, WEB_DIR: vacia });
    const falsa = {
      setGlobalPrefix: () => undefined,
      use: () => undefined,
    } as unknown as INestApplication;
    try {
      expect(() => configurarApp(falsa, entorno)).toThrow('WEB_DIR no contiene la web compilada');
    } finally {
      rmSync(vacia, { recursive: true, force: true });
    }
  });
});
