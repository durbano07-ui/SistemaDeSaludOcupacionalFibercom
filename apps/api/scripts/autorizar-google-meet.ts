/* eslint-disable no-console -- script de terminal: sus instrucciones van a la salida estándar */
// Autoriza UNA vez la cuenta de Google del consultorio para crear reuniones de Google Meet y
// muestra el refresh token que va en GOOGLE_MEET_REFRESH_TOKEN.
//
//   pnpm --filter @smo/api google:autorizar
//
// Requisitos (ver README → "Atención virtual"): GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en el
// .env, la API de Google Calendar habilitada y http://localhost:5555/oauth2callback entre los
// "URI de redireccionamiento autorizados" del cliente OAuth.

import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

import { config as cargarEnv } from 'dotenv';
import { OAuth2Client } from 'google-auth-library';

import { ALCANCE_CALENDARIO } from '../src/modules/atencion-virtual/google-meet.service.js';

cargarEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const PUERTO = Number(process.env.GOOGLE_AUTORIZAR_PUERTO ?? 5555);
const REDIRECCION = `http://localhost:${PUERTO}/oauth2callback`;
const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.error('Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en el .env de la raíz.');
  process.exit(1);
}

const cliente = new OAuth2Client({
  clientId: GOOGLE_CLIENT_ID,
  clientSecret: GOOGLE_CLIENT_SECRET,
  redirectUri: REDIRECCION,
});
const estado = randomBytes(16).toString('hex');
const url = cliente.generateAuthUrl({
  access_type: 'offline',
  // consent: Google siempre entrega un refresh token nuevo
  prompt: 'consent',
  // openid y email solo para mostrar qué cuenta autorizó
  scope: ['openid', 'email', ALCANCE_CALENDARIO],
  state: estado,
});

const pagina = (mensaje: string) =>
  `<!doctype html><meta charset="utf-8"><title>Google Meet</title>` +
  `<p style="font:16px sans-serif;margin:3rem">${mensaje}</p>`;

const servidor = createServer((peticion, respuesta) => {
  void (async () => {
    const recibida = new URL(peticion.url ?? '/', REDIRECCION);
    if (recibida.pathname !== '/oauth2callback') {
      respuesta.writeHead(404).end();
      return;
    }
    const codigo = recibida.searchParams.get('code');
    respuesta.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (recibida.searchParams.get('state') !== estado || !codigo) {
      respuesta.end(
        pagina('No se pudo autorizar (respuesta no válida). Vuelve a ejecutar el script.'),
      );
      console.error('Respuesta no válida de Google:', recibida.searchParams.get('error') ?? '');
      servidor.close();
      process.exitCode = 1;
      return;
    }
    try {
      const { tokens } = await cliente.getToken(codigo);
      if (!tokens.refresh_token) throw new Error('Google no entregó un refresh token');
      const ticket = tokens.id_token
        ? await cliente.verifyIdToken({ idToken: tokens.id_token, audience: GOOGLE_CLIENT_ID })
        : null;
      const cuenta = ticket?.getPayload()?.email ?? '(desconocida)';
      respuesta.end(pagina(`Listo: ${cuenta} quedó autorizada. Vuelve a la terminal.`));
      console.log(`\nCuenta autorizada: ${cuenta}`);
      console.log('Pega esta línea en el .env de la raíz y reinicia la API:\n');
      console.log(`GOOGLE_MEET_REFRESH_TOKEN=${tokens.refresh_token}\n`);
    } catch (error) {
      respuesta.end(pagina('No se pudo autorizar. Revisa la terminal.'));
      console.error(
        'No se pudo canjear el código:',
        error instanceof Error ? error.message : error,
      );
      process.exitCode = 1;
    } finally {
      servidor.close();
    }
  })();
});

servidor.listen(PUERTO, () => {
  console.log('1. Abre este enlace e inicia sesión con la cuenta de Google del consultorio:\n');
  console.log(`${url}\n`);
  console.log('2. Acepta el permiso para ver y editar eventos del calendario.');
  console.log(`   (Esperando la respuesta en ${REDIRECCION}…)`);
});
