import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

import { middlewareContexto } from './common/contexto/contexto-peticion.js';
import { ProblemDetailsFilter } from './common/filters/problem-details.filter.js';
import type { Entorno } from './config/entorno.js';

export const PREFIJO_API = 'api/v1';

/** Configuración común de la aplicación (se usa en main.ts y en las pruebas de integración). */
export function configurarApp(app: INestApplication, entorno: Entorno): void {
  const esProduccion = entorno.NODE_ENV === 'production';

  app.setGlobalPrefix(PREFIJO_API);
  // En desarrollo se relaja la CSP para que funcione Swagger UI.
  const helmetApi = helmet({ contentSecurityPolicy: esProduccion ? undefined : false });
  if (entorno.WEB_DIR) {
    servirWeb(app, entorno.WEB_DIR, helmetApi);
  } else {
    app.use(helmetApi);
  }
  // En el hosting la petición llega por el proxy local (Apache/Passenger en 127.0.0.1), que pone
  // la IP real en X-Forwarded-For. Solo se cree esa cabecera si quien la envía es local: un
  // cliente de fuera no puede falsear su IP. Sin esto, todas las sesiones salen con 127.0.0.1 y
  // el límite de intentos de login se comparte entre todos los usuarios.
  (app as NestExpressApplication).set('trust proxy', 'loopback');
  app.enableCors({ origin: entorno.CORS_ORIGIN, credentials: true });
  app.use(cookieParser());
  app.use(middlewareContexto);
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableShutdownHooks();

  if (!esProduccion) {
    const documento = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Sistema de Medicina Ocupacional — API')
        .setDescription('API REST del Sistema de Medicina Ocupacional de FIBERCOM ECUADOR')
        .setVersion('0.1.0')
        .addBearerAuth()
        .addCookieAuth('smo_renovacion')
        .build(),
    );
    SwaggerModule.setup('api/docs', app, documento);
  }
}

/**
 * Política de seguridad de las páginas de la web: todo desde el mismo dominio, más el botón de
 * Google (script, estilos, iframe y llamadas de Google Identity Services).
 */
export const CSP_WEB = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client'],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
  frameSrc: ['https://accounts.google.com/gsi/'],
  connectSrc: ["'self'", 'https://accounts.google.com/gsi/'],
  imgSrc: ["'self'", 'data:', 'blob:'],
  fontSrc: ["'self'", 'data:'],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'self'"],
};

type Middleware = (peticion: Request, respuesta: Response, siguiente: NextFunction) => void;

/**
 * Sirve la web compilada desde la API (despliegue con una sola aplicación Node.js): los archivos
 * que existen se entregan tal cual (los de assets/ con caché larga, porque su nombre cambia en
 * cada versión) y cualquier otra ruta que no sea de la API devuelve index.html, que resuelve la
 * ruta en el navegador. Las páginas llevan su propia CSP; la API conserva la suya.
 */
function servirWeb(app: INestApplication, carpeta: string, helmetApi: Middleware): void {
  const raiz = resolve(carpeta);
  const indice = join(raiz, 'index.html');
  if (!existsSync(indice)) {
    throw new Error(`WEB_DIR no contiene la web compilada: no existe ${indice}`);
  }
  const helmetWeb = helmet({
    contentSecurityPolicy: { directives: CSP_WEB },
    // El inicio de sesión con Google abre una ventana emergente que debe poder responder
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  });
  const esApi = (ruta: string) => ruta === `/${PREFIJO_API}` || ruta.startsWith(`/${PREFIJO_API}/`);

  app.use((peticion: Request, respuesta: Response, siguiente: NextFunction) =>
    (esApi(peticion.path) ? helmetApi : helmetWeb)(peticion, respuesta, siguiente),
  );
  (app as NestExpressApplication).useStaticAssets(raiz, {
    index: false,
    setHeaders: (respuesta, ruta) => {
      const inmutable = ruta.startsWith(join(raiz, 'assets'));
      respuesta.setHeader(
        'Cache-Control',
        inmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
    },
  });
  app.use((peticion: Request, respuesta: Response, siguiente: NextFunction) => {
    if ((peticion.method !== 'GET' && peticion.method !== 'HEAD') || esApi(peticion.path)) {
      siguiente();
      return;
    }
    respuesta.setHeader('Cache-Control', 'no-cache');
    respuesta.sendFile(indice);
  });
}
