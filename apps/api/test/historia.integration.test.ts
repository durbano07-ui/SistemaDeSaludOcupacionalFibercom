import type { INestApplication } from '@nestjs/common';
import { fechaLocal, formatearNumeroHistoria, historiaDetalleSchema } from '@smo/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrismaService } from '../src/prisma/prisma.service.js';
import { cedulaNueva, crearApp, pacienteNuevo, token, usuarioSistema } from './apoyo-clinico.js';

// Integración de la historia clínica contra MariaDB (base smo_pruebas).

describe('Historia clínica (integración)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let idMedico: number;
  let tokenMedico: string;
  let tokenLectura: string;
  let tokenEditor: string;
  let tokenSinPermisos: string;

  const completa = {
    antecedentesPersonales: 'Hipertensión arterial desde 2020',
    antecedentesQuirurgicos: 'Apendicectomía en 2015',
    antecedentesFamiliares: 'Padre con diabetes tipo 2',
    alergias: 'Penicilina',
    consumoTabaco: 'ex_fumador',
    consumoAlcohol: 'ocasional',
    otrasSustancias: 'Niega',
    actividadFisica: 'Camina 3 veces por semana',
    medicacionHabitual: 'Losartán 50 mg cada 24 horas',
  };

  const http = () => request(app.getHttpServer());
  const ruta = (idPaciente: number) => `/api/v1/pacientes/${idPaciente}/historia`;
  const obtener = (idPaciente: number, tokenAcceso = tokenMedico) =>
    http().get(ruta(idPaciente)).set('Authorization', `Bearer ${tokenAcceso}`);
  const abrir = (idPaciente: number, cuerpo: object, tokenAcceso = tokenMedico) =>
    http().post(ruta(idPaciente)).set('Authorization', `Bearer ${tokenAcceso}`).send(cuerpo);
  const editar = (idPaciente: number, cuerpo: object, tokenAcceso = tokenMedico) =>
    http().patch(ruta(idPaciente)).set('Authorization', `Bearer ${tokenAcceso}`).send(cuerpo);

  const ultimaAuditoria = (idPaciente: number) =>
    prisma.auditoria.findFirst({
      where: { modulo: 'historia_clinica', idPaciente },
      orderBy: { idAuditoria: 'desc' },
    });

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    idMedico = await usuarioSistema(
      prisma,
      'prueba_hc_medico',
      'medico_ocupacional',
      cedulaNueva(),
    );
    // Personal de apoyo con permisos extra: uno que ve y registra atenciones (pero no edita la
    // historia), otro que ve y edita la historia, y otro sin nada
    const otorgar = async (idUsuario: number, codigos: string[]) => {
      for (const codigo of codigos) {
        const { idPermiso } = await prisma.permiso.findUniqueOrThrow({ where: { codigo } });
        await prisma.usuarioPermiso.create({
          data: { idUsuario, idPermiso, idUsuarioOtorga: idMedico },
        });
      }
    };
    await otorgar(await usuarioSistema(prisma, 'prueba_hc_lectura', 'apoyo', cedulaNueva()), [
      'datos_clinicos',
      'atenciones',
    ]);
    await otorgar(await usuarioSistema(prisma, 'prueba_hc_editor', 'apoyo', cedulaNueva()), [
      'datos_clinicos',
      'historia_clinica',
    ]);
    await usuarioSistema(prisma, 'prueba_hc_sin_permisos', 'apoyo', cedulaNueva());
    tokenMedico = await token(app, 'prueba_hc_medico');
    tokenLectura = await token(app, 'prueba_hc_lectura');
    tokenEditor = await token(app, 'prueba_hc_editor');
    tokenSinPermisos = await token(app, 'prueba_hc_sin_permisos');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('abre la historia con número HC-, fecha de hoy y los datos normalizados', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    const historia = historiaDetalleSchema.parse(
      (
        await abrir(idPaciente, {
          ...completa,
          alergias: '  Penicilina  ',
          otrasSustancias: '',
        }).expect(201)
      ).body,
    );

    expect(historia).toMatchObject({
      numeroHistoria: formatearNumeroHistoria(idPaciente),
      fechaApertura: fechaLocal(new Date()),
      alergias: 'Penicilina', // sin espacios sobrantes
      otrasSustancias: null, // vacío → null
      consumoTabaco: 'ex_fumador',
    });

    const auditoria = await ultimaAuditoria(idPaciente);
    expect(auditoria).toMatchObject({
      accion: 'crear',
      entidad: 'historia_clinica',
      idEntidad: String(historia.id),
      idUsuario: idMedico,
    });
    expect(auditoria?.descripcion).toContain(historia.numeroHistoria);
  });

  it('una historia sin datos también se puede abrir', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    const historia = historiaDetalleSchema.parse((await abrir(idPaciente, {}).expect(201)).body);
    expect(historia.antecedentesPersonales).toBeNull();
    expect(historia.consumoAlcohol).toBeNull();
  });

  it('no se abre dos veces la historia del mismo paciente (409)', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    await abrir(idPaciente, completa).expect(201);
    const respuesta = await abrir(idPaciente, completa).expect(409);
    expect(respuesta.body.detail).toBe('El paciente ya tiene historia clínica');
    expect(await prisma.historiaClinica.count({ where: { idUsuario: idPaciente } })).toBe(1);
  });

  it('consulta la historia y registra la lectura en la auditoría', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    await abrir(idPaciente, completa).expect(201);

    const historia = historiaDetalleSchema.parse((await obtener(idPaciente).expect(200)).body);
    expect(historia).toMatchObject(completa);
    expect(await ultimaAuditoria(idPaciente)).toMatchObject({ accion: 'leer' });
  });

  it('404 si el paciente no tiene historia, si no existe o si es un usuario del sistema', async () => {
    const sinHistoria = await pacienteNuevo(prisma);
    await obtener(sinHistoria).expect(404);
    await editar(sinHistoria, completa).expect(404);

    await obtener(999_999_999).expect(404);
    await abrir(999_999_999, completa).expect(404);

    // El médico es un usuario del sistema, no un paciente
    await abrir(idMedico, completa).expect(404);
  });

  it('edita y la auditoría guarda solo los campos que cambiaron', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    await abrir(idPaciente, completa).expect(201);

    const editada = historiaDetalleSchema.parse(
      (
        await editar(idPaciente, {
          ...completa,
          consumoAlcohol: 'no',
          alergias: 'Penicilina, ibuprofeno',
        }).expect(200)
      ).body,
    );
    expect(editada).toMatchObject({ consumoAlcohol: 'no', alergias: 'Penicilina, ibuprofeno' });

    const auditoria = await ultimaAuditoria(idPaciente);
    expect(auditoria).toMatchObject({ accion: 'actualizar', idEntidad: String(editada.id) });
    expect(JSON.parse(auditoria!.valorAnterior!)).toEqual({
      alergias: 'Penicilina',
      consumoAlcohol: 'ocasional',
    });
    expect(JSON.parse(auditoria!.valorNuevo!)).toEqual({
      alergias: 'Penicilina, ibuprofeno',
      consumoAlcohol: 'no',
    });
  });

  it('guardar sin cambios no escribe nada ni lo registra en la auditoría', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    const abierta = historiaDetalleSchema.parse(
      (await abrir(idPaciente, completa).expect(201)).body,
    );
    const antes = await ultimaAuditoria(idPaciente);

    const igual = historiaDetalleSchema.parse(
      (await editar(idPaciente, completa).expect(200)).body,
    );
    expect(igual.actualizadoEn).toBe(abierta.actualizadoEn);
    expect((await ultimaAuditoria(idPaciente))?.idAuditoria).toBe(antes?.idAuditoria);
  });

  it('valida los datos con el esquema compartido (400)', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    const respuesta = await abrir(idPaciente, {
      consumoTabaco: 'a_veces',
      actividadFisica: 'x'.repeat(256),
    }).expect(400);
    const campos = (respuesta.body.errores as { campo: string }[]).map((e) => e.campo);
    expect(campos).toEqual(expect.arrayContaining(['consumoTabaco', 'actividadFisica']));
    expect(await prisma.historiaClinica.count({ where: { idUsuario: idPaciente } })).toBe(0);
  });

  it('permisos: ver requiere datos_clinicos; abrir y editar requieren historia_clinica', async () => {
    const idPaciente = await pacienteNuevo(prisma);
    // Registrar atenciones no basta para abrir o editar la historia
    await abrir(idPaciente, completa, tokenLectura).expect(403);
    await abrir(idPaciente, completa, tokenEditor).expect(201);

    await obtener(idPaciente, tokenLectura).expect(200);
    await editar(idPaciente, { ...completa, alergias: 'Ninguna' }, tokenLectura).expect(403);
    await editar(idPaciente, { ...completa, alergias: 'Ninguna' }, tokenEditor).expect(200);

    await obtener(idPaciente, tokenSinPermisos).expect(403);
    await http().get(ruta(idPaciente)).expect(401);
  });
});
