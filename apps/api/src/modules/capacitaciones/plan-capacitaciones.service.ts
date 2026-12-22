import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  calcularPlanAnual,
  estadoPlan,
  type FilaPlan,
  type ItemPlan,
  type NuevoItemPlan,
  type PlanAnual,
} from '@smo/shared';

import { deFechaSql } from '../../common/fechas.js';
import { PdfService } from '../../common/pdf/pdf.service.js';
import { Prisma } from '../../generated/prisma/client.js';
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
import { excelPlan, pdfPlan } from './reporte-plan.js';

const MODULO = 'capacitaciones';
const ENTIDAD = 'capacitacion_plan';

const CAPACITACION = {
  idCapacitacion: true,
  tema: true,
  fecha: true,
  duracionMinutos: true,
} satisfies Prisma.CapacitacionSelect;

const SELECCION = {
  idPlan: true,
  anio: true,
  mes: true,
  tema: true,
  dirigidoA: true,
  horasPlanificadas: true,
  responsable: true,
  capacitacion: { select: CAPACITACION },
} satisfies Prisma.CapacitacionPlanSelect;

type Capacitacion = Prisma.CapacitacionGetPayload<{ select: typeof CAPACITACION }>;
type Fila = Prisma.CapacitacionPlanGetPayload<{ select: typeof SELECCION }>;

const resumen = (c: Capacitacion) => ({
  id: c.idCapacitacion,
  tema: c.tema,
  fecha: deFechaSql(c.fecha),
  minutos: c.duracionMinutos,
});

const filaDe = (f: Fila): FilaPlan => ({
  id: f.idPlan,
  anio: f.anio,
  mes: f.mes,
  tema: f.tema,
  dirigidoA: f.dirigidoA,
  horasPlanificadas: f.horasPlanificadas.toNumber(),
  responsable: f.responsable,
  capacitacion: f.capacitacion && resumen(f.capacitacion),
});

const invalido = (campo: string, mensaje: string) =>
  new BadRequestException({
    message: 'Los datos enviados no son válidos',
    errores: [{ campo, mensaje }],
  });

/** Plan anual de capacitaciones: lo planificado por mes y su cumplimiento. */
@Injectable()
export class PlanCapacitacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly exportaciones: ExportacionesService,
    private readonly pdf: PdfService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async plan(anio: number): Promise<PlanAnual> {
    const [filas, capacitaciones] = await Promise.all([
      this.prisma.capacitacionPlan.findMany({ where: { anio }, select: SELECCION }),
      this.prisma.capacitacion.findMany({
        where: { fecha: rango({ anio }) },
        select: CAPACITACION,
      }),
    ]);
    return calcularPlanAnual(anio, filas.map(filaDe), capacitaciones.map(resumen));
  }

  async crear(datos: NuevoItemPlan): Promise<ItemPlan> {
    await this.validarCapacitacion(datos);
    const fila = await this.guardar(() =>
      this.prisma.capacitacionPlan.create({ data: this.datosDe(datos), select: SELECCION }),
    );
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'crear',
      entidad: ENTIDAD,
      idEntidad: fila.idPlan,
      valorNuevo: datos,
      descripcion: `Planificar la capacitación ${datos.tema} (${datos.mes}/${datos.anio})`,
    });
    return this.aRespuesta(fila);
  }

  async actualizar(id: number, datos: NuevoItemPlan): Promise<ItemPlan> {
    const anterior = await this.buscar(id);
    await this.validarCapacitacion(datos, id);
    const fila = await this.guardar(() =>
      this.prisma.capacitacionPlan.update({
        where: { idPlan: id },
        data: this.datosDe(datos),
        select: SELECCION,
      }),
    );
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'actualizar',
      entidad: ENTIDAD,
      idEntidad: id,
      valorAnterior: filaDe(anterior),
      valorNuevo: datos,
      descripcion: `Editar la capacitación planificada ${datos.tema}`,
    });
    return this.aRespuesta(fila);
  }

  async eliminar(id: number): Promise<void> {
    const anterior = await this.buscar(id);
    await this.prisma.capacitacionPlan.delete({ where: { idPlan: id } });
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'desactivar',
      entidad: ENTIDAD,
      idEntidad: id,
      valorAnterior: filaDe(anterior),
      descripcion: `Quitar del plan la capacitación ${anterior.tema}`,
    });
  }

  async exportar(anio: number, formato: Formato, idUsuario: number): Promise<ArchivoExportado> {
    const [datos, e] = await Promise.all([
      this.plan(anio),
      this.exportaciones.encabezado(
        'PLAN ANUAL DE CAPACITACIONES',
        `Año ${anio}`,
        { base: 'Todas', cargo: 'Todos' },
        idUsuario,
      ),
    ]);
    const contenido =
      formato === 'excel'
        ? await excelPlan(datos, e)
        : await this.pdf.generar(pdfPlan(datos, e), {
            titulo: e.titulo,
            pie: e.pie,
            tamano: TAMANO_REPORTE,
          });
    const nombre = `plan-capacitaciones-${anio}.${formato === 'excel' ? 'xlsx' : 'pdf'}`;
    await this.auditoria.registrar({
      accion: 'exportar',
      modulo: MODULO,
      entidad: 'reporte',
      descripcion: `Exportar plan de capacitaciones ${anio} a ${formato === 'excel' ? 'Excel' : 'PDF'}`,
      valorNuevo: { formato, filtros: { anio }, archivo: nombre },
    });
    return { contenido, nombre, tipoContenido: TIPO_CONTENIDO[formato] };
  }

  private datosDe(d: NuevoItemPlan) {
    return {
      anio: d.anio,
      mes: d.mes,
      tema: d.tema,
      dirigidoA: d.dirigidoA,
      horasPlanificadas: new Prisma.Decimal(d.horasPlanificadas),
      responsable: d.responsable,
      idCapacitacion: d.idCapacitacion,
    };
  }

  private async buscar(id: number): Promise<Fila> {
    const fila = await this.prisma.capacitacionPlan.findUnique({
      where: { idPlan: id },
      select: SELECCION,
    });
    if (!fila) throw new NotFoundException('La capacitación planificada no existe');
    return fila;
  }

  /** La capacitación enlazada debe existir, ser del mismo año y no cumplir otro punto del plan. */
  private async validarCapacitacion(d: NuevoItemPlan, idPlan?: number): Promise<void> {
    if (d.idCapacitacion === null) return;
    const c = await this.prisma.capacitacion.findUnique({
      where: { idCapacitacion: d.idCapacitacion },
      select: { fecha: true, plan: { select: { idPlan: true } } },
    });
    if (!c) throw invalido('idCapacitacion', 'La capacitación no existe');
    if (c.fecha.getUTCFullYear() !== d.anio) {
      throw invalido('idCapacitacion', 'La capacitación debe ser del mismo año del plan');
    }
    if (c.plan && c.plan.idPlan !== idPlan) {
      throw invalido('idCapacitacion', 'Esa capacitación ya cumple otro punto del plan');
    }
  }

  /** Si otra petición enlazó la misma capacitación a la vez, responde como la validación. */
  private async guardar(operacion: () => Promise<Fila>): Promise<Fila> {
    try {
      return await operacion();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw invalido('idCapacitacion', 'Esa capacitación ya cumple otro punto del plan');
      }
      throw error;
    }
  }

  private aRespuesta(f: Fila): ItemPlan {
    const fila = filaDe(f);
    return { ...fila, estado: estadoPlan(fila) };
  }
}
