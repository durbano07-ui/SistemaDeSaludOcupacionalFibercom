import { BadRequestException, Injectable } from '@nestjs/common';
import {
  filtrosBaseSchema,
  filtrosMorbilidadSchema,
  filtrosRegistroSchema,
  filtrosTrimestralSchema,
  NOMBRES_MES,
  type TipoReporte,
} from '@smo/shared';

import { firmaDe, type FirmaMedico } from '../../../common/firmas.js';
import { PdfService } from '../../../common/pdf/pdf.service.js';
import type { Content } from '../../../common/pdf/tipos.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { AuditoriaService } from '../../auditoria/auditoria.service.js';
import { ReportesService } from '../reportes.service.js';
import { type Encabezado, fechaHora } from './comun.js';
import {
  excelConsolidadoAnual,
  excelGestion,
  excelInformeTrimestral,
  excelMorbilidad,
  excelRegistroMensual,
} from './excel.js';
import {
  pdfConsolidadoAnual,
  pdfGestion,
  pdfInformeTrimestral,
  pdfMorbilidad,
  pdfRegistroMensual,
  TAMANO_REPORTE,
} from './pdf-plantillas.js';

export type Formato = 'excel' | 'pdf';

export interface ArchivoExportado {
  contenido: Buffer;
  nombre: string;
  tipoContenido: string;
}

export const TIPO_CONTENIDO: Record<Formato, string> = {
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};

const TITULOS: Record<TipoReporte, string> = {
  'registro-mensual': 'REGISTRO DE ATENCIONES MÉDICAS',
  'consolidado-anual': 'CONSOLIDADO ANUAL DE ATENCIONES',
  'informe-trimestral': 'INFORMES TRIMESTRALES DE INDICADORES SST',
  morbilidad: 'ESTADÍSTICAS Y MORBILIDAD',
  gestion: 'ESTADÍSTICAS DE GESTIÓN',
};

const valida = <T>(pipe: ZodValidationPipe<never>, consulta: unknown) =>
  pipe.transform(consulta) as T;

/** Exportación a Excel (ExcelJS) y PDF (pdfmake) de los 5 reportes, con auditoría. */
@Injectable()
export class ExportacionesService {
  constructor(
    private readonly reportes: ReportesService,
    private readonly pdf: PdfService,
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Nombres de la base y el cargo filtrados ("Todas" / "Todos" sin filtro). */
  private async nombresFiltros(
    base?: number,
    cargo?: number,
  ): Promise<{ base: string; cargo: string }> {
    const [b, c] = await Promise.all([
      base ? this.prisma.base.findUnique({ where: { idBase: base } }) : null,
      cargo ? this.prisma.cargo.findUnique({ where: { idCargo: cargo } }) : null,
    ]);
    if (base && !b) throw new BadRequestException('La base no existe');
    if (cargo && !c) throw new BadRequestException('El cargo no existe');
    return { base: b?.nombre ?? 'Todas', cargo: c?.nombre ?? 'Todos' };
  }

  /** Quien genera el reporte, con su propia firma y sello (nunca los de otro médico). */
  private async responsable(
    idUsuario: number,
  ): Promise<{ responsable: string; firmas: FirmaMedico; identificacion: string }> {
    const u = await this.prisma.usuario.findUnique({
      where: { idUsuario },
      select: { nombres: true, apellidos: true, cedula: true, codigoMedico: true },
    });
    if (!u) {
      return {
        responsable: 'el sistema',
        firmas: { firma: null, sello: null },
        identificacion: '',
      };
    }
    return {
      responsable: `${u.nombres} ${u.apellidos}`,
      firmas: await firmaDe(u.cedula),
      identificacion: `CI: ${u.cedula}${u.codigoMedico ? ` · Código: ${u.codigoMedico}` : ''}`,
    };
  }

  /** Cabecera, firma y pie de un reporte, a nombre de quien lo genera. */
  async encabezado(
    titulo: string,
    periodo: string,
    nombres: { base: string; cargo: string },
    idUsuario: number,
  ): Promise<Encabezado> {
    const autor = await this.responsable(idUsuario);
    const emitido = fechaHora(new Date());
    return {
      titulo,
      periodo,
      ...nombres,
      filtros: `Base: ${nombres.base} · Cargo: ${nombres.cargo}`,
      ...autor,
      emitido,
      pie: `Generado el ${emitido} por ${autor.responsable}`,
    };
  }

  async exportar(
    tipo: TipoReporte,
    formato: Formato,
    consulta: unknown,
    idUsuario: number,
  ): Promise<ArchivoExportado> {
    const archivo = await this.generar(tipo, formato, consulta, idUsuario);
    await this.auditoria.registrar({
      accion: 'exportar',
      modulo: 'reportes',
      entidad: 'reporte',
      descripcion:
        `Exportar ${tipo} a ${formato === 'excel' ? 'Excel' : 'PDF'} (${archivo.nombre})`.slice(
          0,
          255,
        ),
      valorNuevo: { tipo, formato, filtros: consulta, archivo: archivo.nombre },
    });
    return archivo;
  }

  private async generar(
    tipo: TipoReporte,
    formato: Formato,
    consulta: unknown,
    idUsuario: number,
  ): Promise<ArchivoExportado> {
    const extension = formato === 'excel' ? 'xlsx' : 'pdf';
    const base = async (
      f: { anio: number; base?: number; cargo?: number },
      periodo: string,
    ): Promise<Encabezado> => {
      const nombres = await this.nombresFiltros(f.base, f.cargo);
      return this.encabezado(TITULOS[tipo], periodo, nombres, idUsuario);
    };

    const terminar = async (
      contenidoExcel: () => Promise<Buffer>,
      contenidoPdf: () => Content,
      nombre: string,
      horizontal: boolean,
      e: Encabezado,
    ): Promise<ArchivoExportado> => ({
      contenido:
        formato === 'excel'
          ? await contenidoExcel()
          : await this.pdf.generar(contenidoPdf(), {
              titulo: e.titulo,
              horizontal,
              pie: e.pie,
              tamano: TAMANO_REPORTE,
            }),
      nombre: `${nombre}.${extension}`,
      tipoContenido: TIPO_CONTENIDO[formato],
    });

    switch (tipo) {
      case 'registro-mensual': {
        const f = valida<{ anio: number; mes?: number; base?: number; cargo?: number }>(
          new ZodValidationPipe(filtrosRegistroSchema as never),
          consulta,
        );
        const e = await base(f, f.mes ? `${NOMBRES_MES[f.mes - 1]} ${f.anio}` : `Año ${f.anio}`);
        const datos = await this.reportes.registroMensual(f);
        const sufijo = f.mes ? `${f.anio}-${String(f.mes).padStart(2, '0')}` : `${f.anio}`;
        return terminar(
          () => excelRegistroMensual(datos, e),
          () => pdfRegistroMensual(datos, e),
          `reporte-registro-mensual-${sufijo}`,
          true,
          e,
        );
      }
      case 'consolidado-anual': {
        const f = valida<{ anio: number; base?: number; cargo?: number }>(
          new ZodValidationPipe(filtrosBaseSchema as never),
          consulta,
        );
        const e = await base(f, `Año ${f.anio}`);
        const datos = await this.reportes.consolidadoAnual(f);
        return terminar(
          () => excelConsolidadoAnual(datos, e),
          () => pdfConsolidadoAnual(datos, e),
          `reporte-consolidado-anual-${f.anio}`,
          false,
          e,
        );
      }
      case 'informe-trimestral': {
        const f = valida<{ anio: number; trimestre?: number; base?: number; cargo?: number }>(
          new ZodValidationPipe(filtrosTrimestralSchema as never),
          consulta,
        );
        const e = await base(
          f,
          f.trimestre ? `Trimestre ${f.trimestre} de ${f.anio}` : `Año ${f.anio} (4 trimestres)`,
        );
        const datos = await this.reportes.informeTrimestral(f);
        return terminar(
          () => excelInformeTrimestral(datos, e),
          () => pdfInformeTrimestral(datos, e),
          `informe-trimestral-sst-${f.anio}${f.trimestre ? `-T${f.trimestre}` : ''}`,
          true,
          e,
        );
      }
      case 'morbilidad': {
        const f = valida<{
          anio: number;
          mes?: number;
          trimestre?: number;
          limite: number;
          base?: number;
          cargo?: number;
        }>(new ZodValidationPipe(filtrosMorbilidadSchema as never), consulta);
        const datos = await this.reportes.morbilidad(f);
        const e = await base(f, datos.periodo);
        const sufijo = f.mes
          ? `${f.anio}-${String(f.mes).padStart(2, '0')}`
          : f.trimestre
            ? `${f.anio}-T${f.trimestre}`
            : `${f.anio}`;
        return terminar(
          () => excelMorbilidad(datos, e),
          () => pdfMorbilidad(datos, e),
          `reporte-morbilidad-${sufijo}`,
          false,
          e,
        );
      }
      case 'gestion': {
        const f = valida<{ anio: number; base?: number; cargo?: number }>(
          new ZodValidationPipe(filtrosBaseSchema as never),
          consulta,
        );
        const e = await base(f, `Año ${f.anio}`);
        const datos = await this.reportes.gestion(f);
        return terminar(
          () => excelGestion(datos, e),
          () => pdfGestion(datos, e),
          `estadisticas-gestion-${f.anio}`,
          false,
          e,
        );
      }
    }
  }
}
