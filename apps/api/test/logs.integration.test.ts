import type { INestApplication } from '@nestjs/common';
import {
  accesosFallidosSchema,
  detalleAuditoriaSchema,
  fechaLocal,
  listaAuditoriaSchema,
  listaSesionesSchema,
  opcionesLogsSchema,
} from '@smo/shared';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, pacienteNuevo, token, usuarioSistema } from './apoyo-clinico.js';

// Logs del administrador contra MariaDB (base smo_pruebas). La auditoría no se puede borrar:
// cada corrida usa un marcador único en la descripción y fechas de 2001 para no mezclarse con
// las anteriores.

describe('Logs (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let idAdmin: number;
  let idPaciente: number;
  let tokenAdmin: string;
  let tokenMedico: string;
  const marcador = `logs-prueba-${Date.now()}`;
  /** Ids de los registros insertados, del más antiguo al más reciente. */
  const ids: string[] = [];

  const http = () => request(app.getHttpServer());
  const conToken = <T extends request.Test>(peticion: T, tokenAcceso = tokenAdmin) =>
    peticion.set('Authorization', `Bearer ${tokenAcceso}`);
  const auditoria = async (query: Record<string, string>) =>
    listaAuditoriaSchema.parse(
      (
        await conToken(
          http()
            .get('/api/v1/logs/auditoria')
            .query({ q: marcador, ...query }),
        ).expect(200)
      ).body,
    );

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    idAdmin = await usuarioSistema(prisma, 'prueba_logs_admin', 'administrador', cedulaNueva());
    await usuarioSistema(prisma, 'prueba_logs_medico', 'medico_ocupacional', cedulaNueva());
    tokenAdmin = await token(app, 'prueba_logs_admin');
    tokenMedico = await token(app, 'prueba_logs_medico');
    idPaciente = await pacienteNuevo(prisma, { nombres: 'Lucía', apellidos: 'Auditada' });

    // Hora de Ecuador = UTC − 5
    const filas = [
      // 1 de enero de 2001, 08:00 en Ecuador
      {
        fecha: new Date('2001-01-01T13:00:00Z'),
        accion: 'leer' as const,
        modulo: 'pacientes',
        idPaciente,
        descripcion: `Ver paciente ${marcador}`,
      },
      // 1 de enero, 23:30 en Ecuador (ya es 2 de enero en UTC)
      {
        fecha: new Date('2001-01-02T04:30:00Z'),
        accion: 'actualizar' as const,
        modulo: 'usuarios',
        entidad: 'usuario',
        idEntidad: '77',
        descripcion: `Editar usuario ${marcador}`,
        valorAnterior: JSON.stringify({ correo: 'antes@prueba.ec' }),
        valorNuevo: JSON.stringify({ correo: 'despues@prueba.ec' }),
      },
      // 2 de enero, 00:10 en Ecuador
      {
        fecha: new Date('2001-01-02T05:10:00Z'),
        accion: 'exportar' as const,
        modulo: 'reportes',
        descripcion: `Exportar ${marcador}`,
        ip: '10.9.8.7',
      },
    ];
    for (const fila of filas) {
      const creada = await prisma.auditoria.create({ data: { ...fila, idUsuario: idAdmin } });
      ids.push(creada.idAuditoria.toString());
    }
  });

  afterAll(async () => {
    await app?.close();
  });

  it('lista la auditoría del más reciente al más antiguo, con usuario y paciente', async () => {
    const lista = await auditoria({});
    expect(lista.total).toBe(3);
    expect(lista.registros.map((r) => r.id)).toEqual([...ids].reverse());

    const [exportacion, edicion, lectura] = lista.registros;
    expect(exportacion).toMatchObject({ accion: 'exportar', ip: '10.9.8.7', tieneCambios: false });
    expect(edicion).toMatchObject({
      accion: 'actualizar',
      entidad: 'usuario',
      idEntidad: '77',
      tieneCambios: true,
      usuario: { id: idAdmin, nombreUsuario: 'prueba_logs_admin' },
    });
    expect(lectura?.paciente).toMatchObject({ id: idPaciente, nombre: 'Auditada Lucía' });
  });

  it('filtra por días de Ecuador, acciones, módulo, usuario y texto, y pagina', async () => {
    // El 1 de enero en Ecuador incluye las 23:30 (ya 2 de enero en UTC) y no las 00:10 del 2
    expect((await auditoria({ desde: '2001-01-01', hasta: '2001-01-01' })).total).toBe(2);
    expect((await auditoria({ desde: '2001-01-02' })).registros.map((r) => r.id)).toEqual([ids[2]]);
    expect((await auditoria({ accion: 'leer,exportar' })).total).toBe(2);
    expect((await auditoria({ modulo: 'usuarios' })).registros[0]?.id).toBe(ids[1]);
    expect((await auditoria({ idUsuario: String(idAdmin + 100_000) })).total).toBe(0);
    // El texto también busca en la IP
    expect(
      (await auditoria({ q: '10.9.8.7', desde: '2001-01-01', hasta: '2001-01-02' })).total,
    ).toBeGreaterThanOrEqual(1);

    const pagina2 = await auditoria({ tamano: '2', pagina: '2' });
    expect(pagina2).toMatchObject({ pagina: 2, tamano: 2, total: 3 });
    expect(pagina2.registros.map((r) => r.id)).toEqual([ids[0]]);

    await conToken(http().get('/api/v1/logs/auditoria').query({ accion: 'borrar' })).expect(400);
    await conToken(
      http().get('/api/v1/logs/auditoria').query({ desde: '2001-01-05', hasta: '2001-01-01' }),
    ).expect(400);
  });

  it('el detalle trae el valor anterior y el nuevo', async () => {
    const detalle = detalleAuditoriaSchema.parse(
      (await conToken(http().get(`/api/v1/logs/auditoria/${ids[1]}`)).expect(200)).body,
    );
    expect(detalle).toMatchObject({
      valorAnterior: { correo: 'antes@prueba.ec' },
      valorNuevo: { correo: 'despues@prueba.ec' },
    });
    await conToken(http().get('/api/v1/logs/auditoria/999999999999')).expect(404);
    await conToken(http().get('/api/v1/logs/auditoria/abc')).expect(400);
  });

  it('exporta a Excel lo filtrado y deja la exportación en la auditoría', async () => {
    const respuesta = await conToken(
      http().get('/api/v1/logs/auditoria/excel').query({ q: marcador }),
    )
      .buffer(true)
      .parse((res, listo) => {
        const partes: Buffer[] = [];
        res.on('data', (parte: Buffer) => partes.push(parte));
        res.on('end', () => listo(null, Buffer.concat(partes)));
      })
      .expect(200)
      .expect('Content-Type', /spreadsheetml/)
      .expect('Content-Disposition', /auditoria-\d{4}-\d{2}-\d{2}\.xlsx/);

    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(respuesta.body as Parameters<typeof libro.xlsx.load>[0]);
    const hoja = libro.getWorksheet('Auditoría')!;
    expect(hoja.getRow(1).getCell(1).value).toBe('REGISTRO DE AUDITORÍA');
    expect(String(hoja.getRow(3).getCell(1).value)).toContain(`Texto: «${marcador}»`);
    expect(hoja.getRow(5).getCell(3).value).toBe('Acción');
    // Más reciente primero: 02/01/2001 00:10 en Ecuador
    expect(hoja.getRow(6).getCell(1).value).toBe('02/01/2001 00:10');
    expect(hoja.getRow(8).getCell(6).value).toMatch(/^Auditada Lucía · \d{10}$/);

    const exportacion = await prisma.auditoria.findFirst({
      where: { modulo: 'logs', accion: 'exportar', idUsuario: idAdmin },
      orderBy: { idAuditoria: 'desc' },
    });
    expect(exportacion?.descripcion).toBe('Exportar la auditoría a Excel (3 de 3 registros)');
  });

  it('lista las sesiones con su estado y el resumen', async () => {
    const ayer = new Date(Date.now() - 86_400_000);
    await prisma.sesion.createMany({
      data: [
        // Cerrada por el usuario
        {
          idUsuario: idAdmin,
          ip: '10.0.0.1',
          inicio: ayer,
          ultimaActividad: ayer,
          fin: ayer,
          motivoCierre: 'cerrada',
        },
        // Sin cerrar, pero ya no se puede renovar
        {
          idUsuario: idAdmin,
          ip: '10.0.0.2',
          inicio: ayer,
          ultimaActividad: ayer,
          renovacionExpira: ayer,
        },
      ],
    });

    const consultar = async (query: Record<string, string>) =>
      listaSesionesSchema.parse(
        (
          await conToken(
            http()
              .get('/api/v1/logs/sesiones')
              .query({ idUsuario: String(idAdmin), ...query }),
          ).expect(200)
        ).body,
      );

    const todas = await consultar({});
    // La del login de esta prueba es la más reciente y está abierta
    expect(todas.sesiones[0]).toMatchObject({
      estado: 'abierta',
      fin: null,
      // Se guarda sin el prefijo ::ffff: de las IPv4 mapeadas en IPv6
      ip: '127.0.0.1',
      usuario: { id: idAdmin, nombreUsuario: 'prueba_logs_admin' },
    });
    expect(todas.resumen.abiertas).toBeGreaterThanOrEqual(1);
    expect(todas.resumen.usuariosConectados).toBeGreaterThanOrEqual(1);

    const abiertas = await consultar({ estado: 'abierta' });
    expect(abiertas.sesiones.every((s) => s.estado === 'abierta')).toBe(true);
    const cerradas = await consultar({ estado: 'cerrada' });
    expect(cerradas.sesiones.map((s) => s.estado)).toEqual(
      expect.arrayContaining(['cerrada', 'vencida']),
    );
    expect(cerradas.sesiones.find((s) => s.ip === '10.0.0.1')).toMatchObject({
      estado: 'cerrada',
      motivoCierre: 'cerrada',
    });
    expect(cerradas.total + abiertas.total).toBe(todas.total);
  });

  it('resume los accesos fallidos por usuario escrito y por IP', async () => {
    const inexistente = `nadie${Date.now()}`.slice(0, 50);
    for (let i = 0; i < 2; i++) {
      await http()
        .post('/api/v1/auth/login')
        .send({ usuario: inexistente, contrasena: 'Equivocada.2026' })
        .expect(401);
    }
    const hoy = fechaLocal(new Date());
    const resumen = accesosFallidosSchema.parse(
      (
        await conToken(
          http().get('/api/v1/logs/accesos-fallidos').query({ desde: hoy, hasta: hoy }),
        ).expect(200)
      ).body,
    );
    expect(resumen.intentos).toBeGreaterThanOrEqual(2);
    expect(resumen.ipsDistintas).toBeGreaterThanOrEqual(1);
    expect(resumen.porIp.length).toBeGreaterThanOrEqual(1);
    // Puede no estar entre los 10 primeros si hubo muchas corridas hoy; si está, con 2 intentos
    const suyo = resumen.porUsuario.find((u) => u.usuarioIntentado === inexistente);
    if (suyo) expect(suyo).toMatchObject({ usuario: null, intentos: 2 });

    // La misma búsqueda en la auditoría, filtrando las acciones fallidas
    const lista = listaAuditoriaSchema.parse(
      (
        await conToken(
          http()
            .get('/api/v1/logs/auditoria')
            .query({ q: inexistente, accion: 'login_fallido,cuenta_bloqueada' }),
        ).expect(200)
      ).body,
    );
    expect(lista.registros).toHaveLength(2);
    expect(lista.registros[0]).toMatchObject({ usuario: null, usuarioIntentado: inexistente });
  });

  it('muestra sin el prefijo ::ffff: las IP guardadas antes y las junta con las nuevas', async () => {
    // Una IP única de esta corrida: 10.x.y.z
    const n = Date.now();
    const ip = `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
    const intentado = `ip${n}`;
    const ahora = new Date();
    await prisma.auditoria.createMany({
      data: [`::ffff:${ip}`, `::ffff:${ip}`, ip].map((cual) => ({
        fecha: ahora,
        usuarioIntentado: intentado,
        accion: 'login_fallido' as const,
        modulo: 'auth',
        descripcion: `Usuario inexistente ${marcador}`,
        ip: cual,
      })),
    });

    const lista = await auditoria({ q: intentado });
    expect(lista.registros.map((r) => r.ip)).toEqual([ip, ip, ip]);

    const hoy = fechaLocal(new Date());
    const resumen = accesosFallidosSchema.parse(
      (
        await conToken(
          http().get('/api/v1/logs/accesos-fallidos').query({ desde: hoy, hasta: hoy }),
        ).expect(200)
      ).body,
    );
    expect(resumen.porIp.some((i) => i.ip?.startsWith('::ffff:'))).toBe(false);
    // Si está entre las 10 primeras, con los 3 intentos juntos
    const suya = resumen.porIp.find((i) => i.ip === ip);
    if (suya) expect(suya.intentos).toBe(3);
  });

  it('opciones: usuarios del sistema y módulos; exige el permiso de supervisión', async () => {
    const opciones = opcionesLogsSchema.parse(
      (await conToken(http().get('/api/v1/logs/opciones')).expect(200)).body,
    );
    expect(opciones.usuarios.some((u) => u.id === idAdmin)).toBe(true);
    // Los pacientes no inician sesión: no aparecen
    expect(opciones.usuarios.some((u) => u.id === idPaciente)).toBe(false);
    expect(opciones.modulos).toEqual(expect.arrayContaining(['pacientes', 'reportes', 'usuarios']));

    await conToken(http().get('/api/v1/logs/auditoria'), tokenMedico).expect(403);
    await conToken(http().get('/api/v1/logs/sesiones'), tokenMedico).expect(403);
    await http().get('/api/v1/logs/opciones').expect(401);
  });
});
