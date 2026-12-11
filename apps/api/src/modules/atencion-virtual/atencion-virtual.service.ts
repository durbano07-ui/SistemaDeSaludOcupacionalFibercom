import {
  BadGatewayException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  EMPRESA,
  HORAS_REUNION_PENDIENTE,
  type ReunionPendiente,
  type ReunionVirtual,
} from '@smo/shared';

import { CorreoService } from '../../common/correo/correo.service.js';
import { h } from '../../common/pdf/html.js';
import type { ReunionVirtual as FilaReunion } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import { GoogleMeetService, MENSAJE_SIN_CONFIGURAR } from './google-meet.service.js';

const MODULO = 'atencion_virtual';
/** Duración del evento en el calendario (la reunión puede durar más). */
const MINUTOS_REUNION = 60;

const aRespuesta = (r: FilaReunion): ReunionVirtual => ({
  id: r.idReunion,
  idPaciente: r.idUsuario,
  idAtencion: r.idAtencion,
  enlace: r.enlace,
  correo: r.correo,
  estadoEnvio: r.estadoEnvio,
  errorEnvio: r.errorEnvio,
  inicio: r.inicio.toISOString(),
});

const nombreCompleto = (p: { nombres: string; apellidos: string }) => `${p.nombres} ${p.apellidos}`;

@Injectable()
export class AtencionVirtualService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly meet: GoogleMeetService,
    private readonly correo: CorreoService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /**
   * Crea la reunión de Meet, envía el enlace al correo registrado del paciente y la guarda.
   * Si el correo falla, la reunión igual queda creada (el médico puede compartir el enlace o
   * reenviarlo): la respuesta lo indica con `estadoEnvio: 'fallido'`.
   */
  async iniciar(idPaciente: number, idMedico: number): Promise<ReunionVirtual> {
    const paciente = await this.paciente(idPaciente);
    // Antes de crear nada en Google: sin Meet o sin SMTP no hay atención virtual
    if (!this.meet.configurado()) throw new ServiceUnavailableException(MENSAJE_SIN_CONFIGURAR);
    if (!this.correo.configurado()) {
      throw new ServiceUnavailableException('El envío de correos no está configurado');
    }
    const medico = await this.prisma.usuario.findUniqueOrThrow({
      where: { idUsuario: idMedico },
      select: { nombres: true, apellidos: true, correo: true },
    });

    const inicio = new Date();
    const { enlace, idEvento } = await this.meet.crearReunion({
      // Sin nombres ni diagnósticos: el evento vive en el calendario de la cuenta del consultorio
      titulo: `Atención médica virtual – ${EMPRESA.nombre}`,
      descripcion: 'Reunión creada por el Sistema de Medicina Ocupacional.',
      inicio,
      minutos: MINUTOS_REUNION,
      invitados: [paciente.correo, medico.correo].filter((c): c is string => Boolean(c)),
    });

    const error = await this.enviarEnlace(paciente, medico, enlace);
    const reunion = await this.prisma.reunionVirtual.create({
      data: {
        idUsuario: idPaciente,
        idUsuarioMedico: idMedico,
        enlace,
        idEventoGoogle: idEvento,
        correo: paciente.correo,
        estadoEnvio: error ? 'fallido' : 'enviado',
        errorEnvio: error,
        inicio,
      },
    });
    await this.auditoria.registrar({
      accion: 'crear',
      modulo: MODULO,
      entidad: 'reunion_virtual',
      idEntidad: reunion.idReunion,
      idPaciente,
      descripcion:
        `Inició una atención virtual (Google Meet) y ` +
        `${error ? 'falló el envío del enlace a' : 'envió el enlace a'} ${paciente.correo}`,
    });
    return aRespuesta(reunion);
  }

  /** Vuelve a enviar el enlace al correo registrado del paciente (502 si falla). */
  async reenviar(idReunion: number, idMedico: number): Promise<ReunionVirtual> {
    const existente = await this.prisma.reunionVirtual.findUnique({ where: { idReunion } });
    if (!existente) throw new NotFoundException('La atención virtual no existe');
    const paciente = await this.paciente(existente.idUsuario);
    if (!this.correo.configurado()) {
      throw new ServiceUnavailableException('El envío de correos no está configurado');
    }
    const medico = await this.prisma.usuario.findUniqueOrThrow({
      where: { idUsuario: idMedico },
      select: { nombres: true, apellidos: true },
    });

    const error = await this.enviarEnlace(paciente, medico, existente.enlace);
    const reunion = await this.prisma.reunionVirtual.update({
      where: { idReunion },
      data: {
        correo: paciente.correo,
        estadoEnvio: error ? 'fallido' : 'enviado',
        errorEnvio: error,
      },
    });
    await this.auditoria.registrar({
      accion: 'enviar',
      modulo: MODULO,
      entidad: 'reunion_virtual',
      idEntidad: idReunion,
      idPaciente: existente.idUsuario,
      descripcion: `${error ? 'Falló el reenvío' : 'Reenvió'} del enlace de la atención virtual a ${paciente.correo}`,
    });
    if (error) throw new BadGatewayException('No se pudo enviar el correo. Inténtalo de nuevo.');
    return aRespuesta(reunion);
  }

  /** Última reunión del médico con el paciente, sin atención registrada, de las últimas horas. */
  async pendiente(idPaciente: number, idMedico: number): Promise<ReunionPendiente> {
    const reunion = await this.prisma.reunionVirtual.findFirst({
      where: {
        idUsuario: idPaciente,
        idUsuarioMedico: idMedico,
        idAtencion: null,
        inicio: { gte: new Date(Date.now() - HORAS_REUNION_PENDIENTE * 3_600_000) },
      },
      orderBy: { inicio: 'desc' },
    });
    return { reunion: reunion ? aRespuesta(reunion) : null };
  }

  // ------------------------------------------------------------------ apoyo

  /** Paciente activo con correo registrado (404 / 409 si no). */
  private async paciente(idPaciente: number) {
    const paciente = await this.prisma.usuario.findFirst({
      where: { idUsuario: idPaciente, nombreUsuario: null },
      select: { nombres: true, apellidos: true, correo: true, estado: true },
    });
    if (!paciente) throw new NotFoundException('El paciente no existe');
    if (paciente.estado !== 'activo') throw new ConflictException('El paciente está inactivo');
    if (!paciente.correo) throw new ConflictException('El paciente no tiene correo registrado');
    return { ...paciente, correo: paciente.correo };
  }

  /** Envía el enlace; devuelve el motivo del fallo o null si salió bien. */
  private async enviarEnlace(
    paciente: { nombres: string; apellidos: string; correo: string },
    medico: { nombres: string; apellidos: string },
    enlace: string,
  ): Promise<string | null> {
    const nombrePaciente = nombreCompleto(paciente);
    const nombreMedico = nombreCompleto(medico);
    const recomendaciones = [
      'Busque un lugar privado, tranquilo y con buena luz.',
      'Use una conexión a internet estable y permita el acceso a la cámara y al micrófono.',
      'Desde el celular, abra el enlace con la aplicación Google Meet.',
    ];
    try {
      await this.correo.enviar({
        para: paciente.correo,
        asunto: `Atención médica virtual – ${EMPRESA.nombre}`,
        texto:
          `Estimado(a) ${nombrePaciente}:\n\n` +
          `${nombreMedico} le espera en una atención médica virtual por Google Meet.\n` +
          `Únase desde este enlace: ${enlace}\n\n` +
          `${recomendaciones.map((r) => `- ${r}`).join('\n')}\n\n` +
          `${EMPRESA.nombre} – ${EMPRESA.area}`,
        html:
          `<p>Estimado(a) ${h(nombrePaciente)}:</p>` +
          `<p><strong>${h(nombreMedico)}</strong> le espera en una atención médica virtual por ` +
          `Google Meet.</p>` +
          `<p><a href="${h(enlace)}" style="display:inline-block;padding:10px 18px;` +
          `background:#0f62fe;color:#ffffff;text-decoration:none;border-radius:4px">` +
          `Unirse a la reunión</a></p>` +
          `<p>O copie este enlace en su navegador: ${h(enlace)}</p>` +
          `<ul>${recomendaciones.map((r) => `<li>${h(r)}</li>`).join('')}</ul>` +
          `<p>${h(EMPRESA.nombre)} – ${h(EMPRESA.area)}</p>`,
      });
      return null;
    } catch (e) {
      return (e instanceof Error ? e.message : String(e)).slice(0, 255);
    }
  }
}
