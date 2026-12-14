// Zod prueba `new Function` para optimizar la validación y la CSP de producción lo bloquea (la web
// no permite eval), lo que deja un error en la consola. Este script normal corre antes que los
// módulos de la app, así que Zod ya empieza sin esa prueba. Valida igual, sin eval.
globalThis.__zod_globalConfig = Object.assign(globalThis.__zod_globalConfig || {}, {
  jitless: true,
});
