import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EMPRESA, fechaLocal, instanteDeHoraLocal, sumarDias, textoHoras } from '@smo/shared';

import { CorreoService } from '../../common/correo/correo.service.js';
import { aFechaSql, deFechaSql } from '../../common/fechas.js';
import { h } from '../../common/pdf/html.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { deHoraSql } from './capacitaciones.service.js';
import { MoodleService } from './moodle.service.js';

const HORA = 60 * 60 * 1000;
/** Antes del inicio: el del día anterior y el del mismo día. */
const ANTES = { dia: 24 * HORA, hora: 2 * HORA } as const;
type Tipo = keyof typeof ANTES;
const CAMPO = { dia: 'recordatorioDia', hora: 'recordatorioHora' } as const;

const dia = (fecha: string) => fecha.split('-').reverse().join('/');

/**
 * Tarea programada: recuerda por correo a los matriculados cada capacitación, 24 horas y 2 horas
 * antes de que empiece. Cada recordatorio se envía una sola vez: se marca antes de enviarlo.
 */
@Injectable()
export class RecordatoriosTarea {
  private readonly logger = new Logger(RecordatoriosTarea.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly correo: CorreoService,
    private readonly moodle: MoodleService,
  ) {}

  @Cron('0 */10 * * * *', { name: 'recordatorios-capacitaciones' })
  async enviar(ahora = new Date()): Promise<number> {
    if (!this.correo.configurado()) return 0;
    const hoy = fechaLocal(ahora);
    const candidatas = await this.prisma.capacitacion.findMany({
      where: {
        fecha: { gte: aFechaSql(hoy), lte: aFechaSql(sumarDias(hoy, 1)) },
        OR: [{ recordatorioDia: null }, { recordatorioHora: null }],
      },
      select: {
        idCapacitacion: true,
        tema: true,
        fecha: true,
        hora: true,
        duracionMinutos: true,
        idCursoMoodle: true,
        recordatorioDia: true,
        recordatorioHora: true,
        temas: { select: { titulo: true }, orderBy: { orden: 'asc' } },
        matriculas: {
          select: { usuario: { select: { nombres: true, apellidos: true, correo: true } } },
        },
      },
    });

    let enviados = 0;
    for (const c of candidatas) {
      const fecha = deFechaSql(c.fecha);
      const hora = deHoraSql(c.hora);
      const faltan = instanteDeHoraLocal(`${fecha}T${hora}`).getTime() - ahora.getTime();
      if (faltan <= 0) continue;
      const tipo: Tipo | null =
        faltan <= ANTES.hora
          ? c.recordatorioHora === null
            ? 'hora'
            : null
          : faltan <= ANTES.dia && c.recordatorioDia === null
            ? 'dia'
            : null;
      if (!tipo) continue;
      // Se marca primero: si otra ejecución llega a la vez, solo una lo envía
      const { count } = await this.prisma.capacitacion.updateMany({
        where: { idCapacitacion: c.idCapacitacion, [CAMPO[tipo]]: null },
        data: { [CAMPO[tipo]]: ahora },
      });
      if (count === 0) continue;

      const cuando = fecha === hoy ? 'hoy' : 'mañana';
      const curso = c.idCursoMoodle ? this.moodle.urlCurso(c.idCursoMoodle) : null;
      const destinatarios = c.matriculas.flatMap(({ usuario: u }) =>
        u.correo ? [{ ...u, correo: u.correo }] : [],
      );
      let fallidos = 0;
      for (const u of destinatarios) {
        try {
          await this.correo.enviar({
            para: u.correo,
            ...mensaje({
              nombre: `${u.nombres} ${u.apellidos}`,
              tema: c.tema,
              cuando,
              fecha,
              hora,
              duracion: textoHoras(c.duracionMinutos),
              subtemas: c.temas.map((t) => t.titulo),
              curso,
            }),
          });
          enviados++;
        } catch (error) {
          fallidos++;
          this.logger.error(
            `Recordatorio de la capacitación ${c.idCapacitacion}: ${error instanceof Error ? error.message : error}`,
          );
        }
      }
      this.logger.log(
        `Recordatorio (${tipo === 'dia' ? 'día anterior' : 'mismo día'}) de la capacitación ` +
          `${c.idCapacitacion}: ${destinatarios.length - fallidos} enviados` +
          (fallidos ? `, ${fallidos} fallidos` : ''),
      );
    }
    return enviados;
  }
}

interface DatosMensaje {
  nombre: string;
  tema: string;
  cuando: 'hoy' | 'mañana';
  fecha: string;
  hora: string;
  duracion: string;
  subtemas: string[];
  curso: string | null;
}

/** Asunto y cuerpo (HTML y texto plano) del recordatorio. */
export function mensaje(d: DatosMensaje): { asunto: string; html: string; texto: string } {
  const datos: [string, string][] = [
    ['Fecha', dia(d.fecha)],
    ['Hora de inicio', d.hora],
    ['Duración', d.duracion],
  ];
  return {
    asunto: `Recordatorio: capacitación «${d.tema}» ${d.cuando} a las ${d.hora}`,
    texto:
      `Estimado(a) ${d.nombre}:\n\n` +
      `Le recordamos que ${d.cuando} tiene la capacitación «${d.tema}».\n\n` +
      datos.map(([k, v]) => `${k}: ${v}`).join('\n') +
      (d.subtemas.length ? `\n\nSubtemas:\n${d.subtemas.map((s) => `- ${s}`).join('\n')}` : '') +
      (d.curso ? `\n\nMaterial y evaluaciones en Moodle: ${d.curso}` : '') +
      `\n\n${EMPRESA.nombre} – ${EMPRESA.area}`,
    html:
      `<p>Estimado(a) ${h(d.nombre)}:</p>` +
      `<p>Le recordamos que <strong>${d.cuando}</strong> tiene la capacitación ` +
      `<strong>«${h(d.tema)}»</strong>.</p>` +
      `<table style="border-collapse:collapse">${datos
        .map(
          ([k, v]) =>
            `<tr><td style="padding:2px 12px 2px 0;color:#525252">${h(k)}</td>` +
            `<td style="padding:2px 0"><strong>${h(v)}</strong></td></tr>`,
        )
        .join('')}</table>` +
      (d.subtemas.length
        ? `<p>Subtemas:</p><ul>${d.subtemas.map((s) => `<li>${h(s)}</li>`).join('')}</ul>`
        : '') +
      (d.curso
        ? `<p><a href="${h(d.curso)}" style="display:inline-block;padding:10px 18px;` +
          `background:#C14130;color:#ffffff;text-decoration:none;border-radius:4px">` +
          `Abrir el curso en Moodle</a></p>`
        : '') +
      `<p>${h(EMPRESA.nombre)} – ${h(EMPRESA.area)}</p>`,
  };
}
