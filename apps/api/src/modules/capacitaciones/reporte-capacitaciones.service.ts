import { Injectable } from '@nestjs/common';
import {
  calcularReporteCapacitaciones,
  type CalificacionesCapacitaciones,
  capacitacionIniciada,
  type ReporteCapacitaciones,
} from '@smo/shared';

import { deFechaSql } from '../../common/fechas.js';
import { PdfService } from '../../common/pdf/pdf.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import {
  type ArchivoExportado,
  ExportacionesService,
  type Formato,
  TIPO_CONTENIDO,
} from '../reportes/exportacion/exportaciones.service.js';
import { TAMANO_REPORTE } from '../reportes/exportacion/pdf-plantillas.js';
import { rango } from './capacitaciones.service.js';
import { type CalificacionesCurso, ErrorMoodle, MoodleService } from './moodle.service.js';
import { excelCalificaciones } from './reporte-calificaciones.js';
import { excelCapacitaciones, pdfCapacitaciones } from './reporte-capacitaciones.js';

/** Cursos de Moodle que se leen a la vez. */
const EN_PARALELO = 4;

/** Reporte anual de capacitaciones y asistencia: datos, Excel y PDF. */
@Injectable()
export class ReporteCapacitacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exportaciones: ExportacionesService,
    private readonly pdf: PdfService,
    private readonly auditoria: AuditoriaService,
    private readonly moodle: MoodleService,
  ) {}

  async reporte(anio: number): Promise<ReporteCapacitaciones> {
    const filas = await this.prisma.capacitacion.findMany({
      where: { fecha: rango({ anio }) },
      select: {
        idCapacitacion: true,
        fecha: true,
        tema: true,
        duracionMinutos: true,
        matriculas: {
          select: {
            asistencia: true,
            asistenciaObservacion: true,
            usuario: {
              select: {
                idUsuario: true,
                nombres: true,
                apellidos: true,
                cedula: true,
                base: { select: { nombre: true } },
                cargo: { select: { nombre: true } },
              },
            },
          },
        },
      },
      orderBy: [{ fecha: 'asc' }, { idCapacitacion: 'asc' }],
    });
    return calcularReporteCapacitaciones(
      anio,
      filas.map((c) => {
        const fecha = deFechaSql(c.fecha);
        return {
          id: c.idCapacitacion,
          fecha,
          tema: c.tema,
          minutos: c.duracionMinutos,
          iniciada: capacitacionIniciada(fecha),
          matriculas: c.matriculas.map((m) => ({
            persona: {
              id: m.usuario.idUsuario,
              nombre: `${m.usuario.apellidos} ${m.usuario.nombres}`,
              cedula: m.usuario.cedula,
              base: m.usuario.base.nombre,
              cargo: m.usuario.cargo.nombre,
            },
            asistencia: m.asistencia,
            observacion: m.asistenciaObservacion,
          })),
        };
      }),
    );
  }

  async exportar(anio: number, formato: Formato, idUsuario: number): Promise<ArchivoExportado> {
    const [datos, e] = await Promise.all([
      this.reporte(anio),
      this.exportaciones.encabezado(
        'REPORTE DE CAPACITACIONES Y ASISTENCIA',
        `Año ${anio}`,
        { base: 'Todas', cargo: 'Todos' },
        idUsuario,
      ),
    ]);
    const contenido =
      formato === 'excel'
        ? await excelCapacitaciones(datos, e)
        : await this.pdf.generar(pdfCapacitaciones(datos, e), {
            titulo: e.titulo,
            pie: e.pie,
            tamano: TAMANO_REPORTE,
          });
    const nombre = `reporte-capacitaciones-${anio}.${formato === 'excel' ? 'xlsx' : 'pdf'}`;
    await this.auditoria.registrar({
      accion: 'exportar',
      modulo: 'capacitaciones',
      entidad: 'reporte',
      descripcion: `Exportar capacitaciones ${anio} a ${formato === 'excel' ? 'Excel' : 'PDF'}`,
      valorNuevo: { formato, filtros: { anio }, archivo: nombre },
    });
    return { contenido, nombre, tipoContenido: TIPO_CONTENIDO[formato] };
  }

  /**
   * Notas del año, sobre 10, de las capacitaciones con curso en Moodle. Se leen de Moodle en cada
   * consulta: allí se califican las evaluaciones y tareas.
   */
  async calificaciones(anio: number): Promise<CalificacionesCapacitaciones> {
    const vacio = { anio, capacitaciones: [], personas: [], sinEvaluaciones: [], avisos: [] };
    if (!this.moodle.configurado()) return { ...vacio, moodle: false };
    const cursos = await this.prisma.capacitacion.findMany({
      where: { fecha: rango({ anio }), idCursoMoodle: { not: null } },
      select: {
        idCapacitacion: true,
        tema: true,
        fecha: true,
        idCursoMoodle: true,
        matriculas: {
          select: {
            usuario: {
              select: {
                idUsuario: true,
                nombres: true,
                apellidos: true,
                cedula: true,
                correo: true,
                base: { select: { nombre: true } },
              },
            },
          },
        },
      },
      orderBy: [{ fecha: 'asc' }, { idCapacitacion: 'asc' }],
    });

    const leidas = new Map<number, CalificacionesCurso>();
    const avisos: string[] = [];
    for (let i = 0; i < cursos.length; i += EN_PARALELO) {
      await Promise.all(
        cursos.slice(i, i + EN_PARALELO).map(async (c) => {
          try {
            leidas.set(c.idCapacitacion, await this.moodle.calificaciones(c.idCursoMoodle!));
          } catch (error) {
            // Un curso borrado en Moodle no impide ver los demás
            if (!(error instanceof ErrorMoodle)) throw error;
            avisos.push(`No se pudieron leer las notas de «${c.tema}» en Moodle.`);
          }
        }),
      );
    }

    const usuarios = new Map(
      cursos.flatMap((c) => c.matriculas.map((m) => [m.usuario.idUsuario, m.usuario] as const)),
    );
    const cuentas = await this.moodle.cuentasDe([...usuarios.values()]);
    const conNotas = cursos.filter((c) => (leidas.get(c.idCapacitacion)?.items.length ?? 0) > 0);
    const personas = new Map<number, CalificacionesCapacitaciones['personas'][number]>();
    for (const c of conNotas) {
      const { items, notas } = leidas.get(c.idCapacitacion)!;
      for (const { usuario: u } of c.matriculas) {
        const persona = personas.get(u.idUsuario) ?? {
          id: u.idUsuario,
          nombre: `${u.apellidos} ${u.nombres}`,
          cedula: u.cedula,
          base: u.base.nombre,
          notas: {},
        };
        const cuenta = cuentas.get(u.cedula);
        const propias = cuenta === undefined ? undefined : notas.get(cuenta);
        persona.notas[c.idCapacitacion] = {
          items: Object.fromEntries(items.map((i) => [i.id, propias?.items.get(i.id) ?? null])),
          promedio: propias?.total ?? null,
        };
        personas.set(u.idUsuario, persona);
      }
    }

    const resumen = (c: (typeof cursos)[number]) => ({
      id: c.idCapacitacion,
      tema: c.tema,
      fecha: deFechaSql(c.fecha),
    });
    return {
      ...vacio,
      moodle: true,
      capacitaciones: conNotas.map((c) => ({
        ...resumen(c),
        items: leidas.get(c.idCapacitacion)!.items,
      })),
      personas: [...personas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
      sinEvaluaciones: cursos
        .filter((c) => leidas.get(c.idCapacitacion)?.items.length === 0)
        .map(resumen),
      avisos,
    };
  }

  async exportarCalificaciones(anio: number, idUsuario: number): Promise<ArchivoExportado> {
    const [datos, e] = await Promise.all([
      this.calificaciones(anio),
      this.exportaciones.encabezado(
        'REPORTE DE CALIFICACIONES DE CAPACITACIONES',
        `Año ${anio}`,
        { base: 'Todas', cargo: 'Todos' },
        idUsuario,
      ),
    ]);
    const contenido = await excelCalificaciones(datos, e);
    const nombre = `calificaciones-capacitaciones-${anio}.xlsx`;
    await this.auditoria.registrar({
      accion: 'exportar',
      modulo: 'capacitaciones',
      entidad: 'reporte',
      descripcion: `Exportar calificaciones ${anio} a Excel`,
      valorNuevo: { formato: 'excel', filtros: { anio }, archivo: nombre },
    });
    return { contenido, nombre, tipoContenido: TIPO_CONTENIDO.excel };
  }
}
