import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { firmaDe } from './firmas.js';

describe('firmaDe', () => {
  let ruta: string;
  let carpeta: URL;

  beforeAll(async () => {
    ruta = await mkdtemp(join(tmpdir(), 'smo-firmas-'));
    carpeta = pathToFileURL(`${ruta}/`);
    await writeFile(join(ruta, '0200000016-firma.png'), 'imagen');
  });
  afterAll(() => rm(ruta, { recursive: true, force: true }));

  it('devuelve solo las imágenes del médico con esa cédula', async () => {
    const firma = `data:image/png;base64,${Buffer.from('imagen').toString('base64')}`;
    expect(await firmaDe('0200000016', carpeta)).toEqual({ firma, sello: null });
    expect(await firmaDe('0200000024', carpeta)).toEqual({ firma: null, sello: null });
    expect(await firmaDe('../0200000016', carpeta)).toEqual({ firma: null, sello: null });
  });
});
