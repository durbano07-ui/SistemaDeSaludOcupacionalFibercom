import type { INestApplication } from '@nestjs/common';
import {
  atencionDetalleSchema,
  atencionesDelMesSchema,
  atencionRegistradaSchema,
  envioRespuestaSchema,
  fechaLocal,
} from '@smo/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Correo, CorreoService } from '../src/common/correo/correo.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { catalogos, crearApp, pacienteNuevo, token, usuarioSistema } from './apoyo-clinico.js';

// Envío de la receta y el certificado al correo registrado del paciente (base smo_pruebas). El
// servidor de correo se sustituye por un espía: así la prueba no depende de Mailpit ni de un SMTP
// real, y puede simular que el servidor rechaza el correo o que no está configurado. El PDF sí se
// genera con Chrome, como en producción.

// Generar el PDF arranca Chrome la primera vez: más tiempo que el límite por defecto (5 s)
describe('Envío de documentos por correo (integración)', { timeout: 30_000 }, () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let servicioCorreo: CorreoService;
  let tokenMedico: string;
  let tokenApoyo: string;
  /** Correos que "se enviaron" en cada prueba. */
  let enviados: Correo[];

  const http = () => request(app.getHttpServer());
  const enviar = (idAtencion: number, tipo: string, tokenAcceso = tokenMedico) =>
    http()
      .post(`/api/v1/atenciones/${idAtencion}/enviar`)
      .set('Authorization', `Bearer ${tokenAcceso}`)
      .send({ tipo });
  const obtener = (ruta: string) =>
    http().get(`/api/v1${ruta}`).set('Authorization', `Bearer ${tokenMedico}`);

  /** Atención de hace 1 hora con receta (y, si se pide, certificado) de un paciente nuevo. */
  async function atencionConReceta({ certificado = false, conCorreo = true } = {}) {
    const idPaciente = await pacienteNuevo(prisma);
    // El correo es único: uno por paciente de prueba
    const correo = conCorreo ? `paciente${idPaciente}@ejemplo.ec` : null;
    await prisma.usuario.update({ where: { idUsuario: idPaciente }, data: { correo } });
    const respuesta = await http()
      .post('/api/v1/atenciones')
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({
        idPaciente,
        tipoAtencion: 'primera',
        fecha: new Date(Date.now() - 3_600_000).toISOString(),
        motivo: 'Dolor lumbar',
        enfermedadActual: 'Dolor de 3 días al levantar carga',
        idCie10: 'M54.5',
        tipoEvento: 'enfermedad_comun',
        receta: {
          medicamentos: [
            {
              medicamento: 'Paracetamol 500 mg tableta',
              cantidad: 10,
              dosis: '1 tableta',
              frecuencia: 'c/8 h',
              duracion: '3 días',
            },
          ],
        },
        ...(certificado && {
          certificado: { dias: 2, fechaInicio: fechaLocal(new Date()) },
        }),
      })
      .expect(201);
    return { idPaciente, correo, atencion: atencionRegistradaSchema.parse(respuesta.body) };
  }

  beforeAll(async () => {
    app = await crearApp();
    prisma = app.get(PrismaService);
    servicioCorreo = app.get(CorreoService);
    await catalogos(prisma);
    await usuarioSistema(prisma, 'prueba_envio_medico', 'medico_ocupacional', '0200000081');
    await usuarioSistema(prisma, 'prueba_envio_apoyo', 'apoyo', '0200000099');
    tokenMedico = await token(app, 'prueba_envio_medico');
    tokenApoyo = await token(app, 'prueba_envio_apoyo');
  });

  beforeEach(() => {
    enviados = [];
    vi.spyOn(servicioCorreo, 'configurado').mockReturnValue(true);
    vi.spyOn(servicioCorreo, 'enviar').mockImplementation(async (c) => {
      enviados.push(c);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('envía la receta en PDF al correo del paciente y queda como "Receta enviada"', async () => {
    const { idPaciente, correo, atencion } = await atencionConReceta();

    const respuesta = envioRespuestaSchema.parse(
      (await enviar(atencion.id, 'receta').expect(201)).body,
    );
    expect(respuesta).toMatchObject({ tipo: 'receta', correo });

    // El correo: destinatario, asunto con el código y el PDF adjunto
    expect(enviados).toHaveLength(1);
    const [enviado] = enviados;
    expect(enviado!.para).toBe(correo);
    expect(enviado!.asunto).toBe(`Receta médica ${atencion.codigo} – FIBERCOM ECUADOR`);
    const [adjunto] = enviado!.adjuntos!;
    expect(adjunto!.nombre).toBe(`receta-${atencion.codigo}.pdf`);
    expect(adjunto!.tipo).toBe('application/pdf');
    expect(adjunto!.contenido.subarray(0, 5).toString()).toBe('%PDF-');

    // Queda registrado el envío (con el correo usado) y la auditoría
    const filas = await prisma.envioDocumento.findMany({ where: { idAtencion: atencion.id } });
    expect(filas).toEqual([
      expect.objectContaining({ tipo: 'receta', correo, estado: 'enviado', error: null }),
    ]);
    const auditoria = await prisma.auditoria.findFirstOrThrow({
      where: { accion: 'enviar', entidad: 'envio_documento', idEntidad: String(filas[0]!.idEnvio) },
    });
    expect(auditoria.idPaciente).toBe(idPaciente);
    expect(auditoria.descripcion).toBe(`Envió receta médica ${atencion.codigo} a ${correo}`);

    // El listado y el detalle lo muestran; el certificado sigue sin enviar
    const mes = atencionesDelMesSchema.parse(
      (
        await obtener(
          `/pacientes/${idPaciente}/atenciones?mes=${fechaLocal(new Date()).slice(0, 7)}`,
        ).expect(200)
      ).body,
    );
    const fila = mes.atenciones.find((a) => a.id === atencion.id)!;
    expect(fila.recetaEnviada).toEqual({ correo, fecha: respuesta.fecha });
    expect(fila.certificadoEnviado).toBeNull();

    const detalle = atencionDetalleSchema.parse(
      (await obtener(`/atenciones/${atencion.id}`).expect(200)).body,
    );
    expect(detalle.paciente.correo).toBe(correo);
    expect(detalle.recetaEnviada?.correo).toBe(correo);
    expect(detalle.certificadoEnviado).toBeNull();
  });

  it('envía el certificado con su código y la marca solo en el certificado', async () => {
    const { correo, atencion } = await atencionConReceta({ certificado: true });

    await enviar(atencion.id, 'certificado').expect(201);

    expect(enviados[0]!.adjuntos![0]!.nombre).toBe(`certificado-${atencion.codigoCertificado}.pdf`);
    const detalle = atencionDetalleSchema.parse(
      (await obtener(`/atenciones/${atencion.id}`).expect(200)).body,
    );
    expect(detalle.certificadoEnviado?.correo).toBe(correo);
    expect(detalle.recetaEnviada).toBeNull();
  });

  it('un correo distinto en el cuerpo se ignora: siempre va al registrado', async () => {
    const { correo, atencion } = await atencionConReceta();

    await http()
      .post(`/api/v1/atenciones/${atencion.id}/enviar`)
      .set('Authorization', `Bearer ${tokenMedico}`)
      .send({ tipo: 'receta', correo: 'otro@ejemplo.ec' })
      .expect(201);
    expect(enviados[0]!.para).toBe(correo);
  });

  it('si el paciente no tiene correo registrado: 409 y no se intenta nada', async () => {
    const { atencion } = await atencionConReceta({ conCorreo: false });

    const respuesta = await enviar(atencion.id, 'receta').expect(409);
    expect(respuesta.body.detail).toBe('El paciente no tiene correo registrado');
    expect(enviados).toHaveLength(0);
    expect(await prisma.envioDocumento.count({ where: { idAtencion: atencion.id } })).toBe(0);
  });

  it('si el servidor de correo lo rechaza: 502, queda como fallido y no se marca enviada', async () => {
    const { atencion } = await atencionConReceta();
    vi.mocked(servicioCorreo.enviar).mockRejectedValueOnce(new Error('connect ECONNREFUSED'));

    const respuesta = await enviar(atencion.id, 'receta').expect(502);
    expect(respuesta.body.detail).toBe('No se pudo enviar el correo. Inténtalo de nuevo.');

    const filas = await prisma.envioDocumento.findMany({ where: { idAtencion: atencion.id } });
    expect(filas).toEqual([
      expect.objectContaining({ estado: 'fallido', error: 'connect ECONNREFUSED' }),
    ]);
    const detalle = atencionDetalleSchema.parse(
      (await obtener(`/atenciones/${atencion.id}`).expect(200)).body,
    );
    expect(detalle.recetaEnviada).toBeNull();
  });

  it('sin servidor de correo configurado: 503 y no se intenta nada', async () => {
    const { atencion } = await atencionConReceta();
    vi.mocked(servicioCorreo.configurado).mockReturnValue(false);

    await enviar(atencion.id, 'receta').expect(503);
    expect(enviados).toHaveLength(0);
    expect(await prisma.envioDocumento.count({ where: { idAtencion: atencion.id } })).toBe(0);
  });

  it('rechaza el documento que no tiene, el tipo inválido y la atención inexistente', async () => {
    const { atencion } = await atencionConReceta();

    await enviar(atencion.id, 'certificado').expect(409);
    await enviar(atencion.id, 'historia').expect(400);
    await enviar(999_999_999, 'receta').expect(404);
    expect(enviados).toHaveLength(0);
  });

  it('sin el permiso "atenciones" no se puede enviar (403)', async () => {
    const { atencion } = await atencionConReceta();

    await enviar(atencion.id, 'receta', tokenApoyo).expect(403);
    expect(enviados).toHaveLength(0);
  });
});
