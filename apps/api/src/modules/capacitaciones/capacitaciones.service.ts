import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AnexoCapacitacion,
  type Capacitacion,
  type CapacitacionEdicion,
  capacitacionIniciada,
  type FiltrosCapacitaciones,
  type NuevaCapacitacion,
  type PersonalCapacitacion,
  type TemaGuardado,
} from '@smo/shared';

import { aFechaSql, deFechaSql } from '../../common/fechas.js';
import { firmaDe } from '../../common/firmas.js';
import { PdfService } from '../../common/pdf/pdf.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import {
  contenidoInforme,
  encabezadoInforme,
  MARGENES_INFORME,
  pieInforme,
} from './informe-capacitacion.js';
import {
  type ArchivoSubido,
  borrarArchivos,
  guardarArchivos,
  leerArchivo,
  tipoDeImagen,
  validarArchivos,
  validarFotos,
} from './material-capacitacion.js';

const MODULO = 'capacitaciones';
const ENTIDAD = 'capacitacion';

const SELECCION = {
  idCapacitacion: true,
  fecha: true,
  tema: true,
  duracionMinutos: true,
  detalle: true,
  registradoEn: true,
  registradoPor: { select: { nombres: true, apellidos: true } },
  _count: { select: { matriculas: true } },
} satisfies Prisma.CapacitacionSelect;

type Fila = Prisma.CapacitacionGetPayload<{ select: typeof SELECCION }>;

function aRespuesta(c: Fila): Capacitacion {
  return {
    id: c.idCapacitacion,
    fecha: deFechaSql(c.fecha),
    tema: c.tema,
    duracionMinutos: c.duracionMinutos,
    detalle: c.detalle,
    matriculados: c._count.matriculas,
    registradoPor: `${c.registradoPor.nombres} ${c.registradoPor.apellidos}`,
    registradoEn: c.registradoEn.toISOString(),
  };
}

/** Días [desde, hasta) del año o del mes pedido (columna DATE). */
function rango({ anio, mes }: FiltrosCapacitaciones): { gte: Date; lt: Date } {
  const dos = (n: number) => String(n).padStart(2, '0');
  if (!mes) return { gte: aFechaSql(`${anio}-01-01`), lt: aFechaSql(`${anio + 1}-01-01`) };
  const siguiente = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${dos(mes + 1)}-01`;
  return { gte: aFechaSql(`${anio}-${dos(mes)}-01`), lt: aFechaSql(siguiente) };
}

@Injectable()
export class CapacitacionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly pdf: PdfService,
  ) {}

  /** Informe de capacitación en PDF: datos, temas tratados, firma de quien lo genera y fotos. */
  async informe(id: number, idUsuario: number): Promise<{ contenido: Buffer; nombre: string }> {
    const c = await this.prisma.capacitacion.findUnique({
      where: { idCapacitacion: id },
      select: {
        tema: true,
        fecha: true,
        duracionMinutos: true,
        detalle: true,
        _count: { select: { matriculas: true } },
        temas: { select: { titulo: true }, orderBy: { orden: 'asc' } },
        anexos: { select: { archivo: true }, orderBy: { idAnexo: 'asc' } },
      },
    });
    if (!c) throw new NotFoundException('La capacitación no existe');

    const usuario = await this.prisma.usuario.findUnique({
      where: { idUsuario },
      select: { nombres: true, apellidos: true, cedula: true },
    });
    const fotos: string[] = [];
    for (const anexo of c.anexos) {
      const contenido = await leerArchivo(anexo.archivo);
      const tipo = contenido && tipoDeImagen(contenido);
      if (contenido && tipo) fotos.push(`data:${tipo};base64,${contenido.toString('base64')}`);
    }

    const fecha = deFechaSql(c.fecha);
    const contenido = await this.pdf.generar(
      contenidoInforme({
        tema: c.tema,
        fecha,
        duracionMinutos: c.duracionMinutos,
        detalle: c.detalle,
        participantes: c._count.matriculas,
        subtemas: c.temas.map((t) => t.titulo),
        elaboradoPor: usuario && {
          nombre: `${usuario.nombres} ${usuario.apellidos}`,
          cedula: usuario.cedula,
          firmas: await firmaDe(usuario.cedula),
        },
        fotos,
      }),
      {
        titulo: `Informe de capacitación — ${c.tema}`,
        pie: '',
        margenes: MARGENES_INFORME,
        encabezadoPagina: encabezadoInforme,
        piePagina: pieInforme,
      },
    );

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'imprimir',
      entidad: ENTIDAD,
      idEntidad: id,
      descripcion: `Informe de la capacitación ${c.tema}`,
    });
    return { contenido, nombre: `informe-capacitacion-${fecha}-${id}.pdf` };
  }

  async listar(filtros: FiltrosCapacitaciones): Promise<Capacitacion[]> {
    const filas = await this.prisma.capacitacion.findMany({
      where: { fecha: rango(filtros) },
      select: SELECCION,
      orderBy: [{ fecha: 'desc' }, { idCapacitacion: 'desc' }],
    });
    return filas.map(aRespuesta);
  }

  /** Personal activo, el que se puede matricular. */
  async personal(): Promise<PersonalCapacitacion[]> {
    const personas = await this.prisma.usuario.findMany({
      where: { estado: 'activo' },
      select: {
        idUsuario: true,
        nombres: true,
        apellidos: true,
        cedula: true,
        correo: true,
        base: { select: { nombre: true } },
        cargo: { select: { nombre: true } },
      },
      orderBy: [{ apellidos: 'asc' }, { nombres: 'asc' }],
    });
    return personas.map((p) => ({
      id: p.idUsuario,
      nombres: p.nombres,
      apellidos: p.apellidos,
      cedula: p.cedula,
      correo: p.correo,
      base: p.base.nombre,
      cargo: p.cargo.nombre,
    }));
  }

  async crear(
    datos: NuevaCapacitacion,
    archivos: ArchivoSubido[],
    idUsuario: number,
  ): Promise<Capacitacion> {
    validarArchivos(datos, archivos);
    await this.validarPersonal(datos.personal);

    const guardados = await guardarArchivos(archivos);
    try {
      const creada = await this.prisma.capacitacion.create({
        data: {
          tema: datos.tema,
          fecha: aFechaSql(datos.fecha),
          duracionMinutos: datos.duracionMinutos,
          detalle: datos.detalle,
          idUsuarioRegistro: idUsuario,
          temas: {
            create: datos.temas.map((tema, t) => ({
              orden: t + 1,
              titulo: tema.titulo,
              descripcion: tema.descripcion,
              material: {
                create: tema.material.map((m, i) =>
                  m.tipo === 'enlace'
                    ? { orden: i + 1, tipo: 'enlace' as const, titulo: m.titulo, url: m.url }
                    : {
                        orden: i + 1,
                        tipo: 'archivo' as const,
                        titulo: m.titulo,
                        archivo: guardados[m.archivo]!.archivo,
                        nombreOriginal: guardados[m.archivo]!.nombreOriginal,
                      },
                ),
              },
              actividades: {
                create: tema.actividades.map((a, i) => ({
                  orden: i + 1,
                  tipo: a.tipo,
                  titulo: a.titulo,
                  instrucciones: a.instrucciones,
                })),
              },
            })),
          },
          matriculas: { create: datos.personal.map((id) => ({ idUsuario: id })) },
        },
        select: SELECCION,
      });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'crear',
        entidad: ENTIDAD,
        idEntidad: creada.idCapacitacion,
        valorNuevo: {
          tema: datos.tema,
          fecha: datos.fecha,
          duracionMinutos: datos.duracionMinutos,
          temas: datos.temas.length,
          matriculados: datos.personal.length,
        },
        descripcion: `Crear capacitación ${datos.tema}`,
      });

      return aRespuesta(creada);
    } catch (error) {
      // Sin registro en la base, los archivos quedarían huérfanos.
      await borrarArchivos(guardados.map((g) => g.archivo));
      throw error;
    }
  }

  /** Subtemas de una capacitación, en orden. */
  async temas(id: number): Promise<TemaGuardado[]> {
    await this.existe(id);
    const temas = await this.prisma.capacitacionTema.findMany({
      where: { idCapacitacion: id },
      select: {
        idTema: true,
        titulo: true,
        descripcion: true,
        _count: { select: { material: true, actividades: true } },
      },
      orderBy: { orden: 'asc' },
    });
    return temas.map((t) => ({
      id: t.idTema,
      titulo: t.titulo,
      descripcion: t.descripcion,
      materiales: t._count.material,
      actividades: t._count.actividades,
    }));
  }

  async actualizar(id: number, datos: CapacitacionEdicion): Promise<Capacitacion> {
    const anterior = await this.prisma.capacitacion.findUnique({
      where: { idCapacitacion: id },
      select: {
        ...SELECCION,
        temas: {
          select: {
            idTema: true,
            titulo: true,
            descripcion: true,
            material: { select: { archivo: true } },
          },
          orderBy: { orden: 'asc' },
        },
      },
    });
    if (!anterior) throw new NotFoundException('La capacitación no existe');

    const { temas: temasNuevos, ...generales } = datos;
    const antes = {
      tema: anterior.tema,
      fecha: deFechaSql(anterior.fecha),
      duracionMinutos: anterior.duracionMinutos,
      detalle: anterior.detalle,
    };
    const cambianGenerales = JSON.stringify(antes) !== JSON.stringify(generales);

    // Subtemas: los que no vienen se eliminan; de los demás cambia el título o la descripción
    const temasAntes = anterior.temas.map((t) => ({
      id: t.idTema,
      titulo: t.titulo,
      descripcion: t.descripcion,
    }));
    const porId = new Map(anterior.temas.map((t) => [t.idTema, t]));
    if (temasNuevos?.some((t) => !porId.has(t.id))) {
      throw new BadRequestException({
        message: 'Los datos enviados no son válidos',
        errores: [{ campo: 'temas', mensaje: 'Hay subtemas que ya no existen; vuelve a abrirla' }],
      });
    }
    const quedan = new Set(temasNuevos?.map((t) => t.id) ?? porId.keys());
    const eliminados = anterior.temas.filter((t) => !quedan.has(t.idTema));
    const editados = (temasNuevos ?? []).filter((t) => {
      const previo = porId.get(t.id)!;
      return previo.titulo !== t.titulo || previo.descripcion !== t.descripcion;
    });

    if (!cambianGenerales && eliminados.length === 0 && editados.length === 0) {
      return aRespuesta(anterior);
    }

    // Desde el día de inicio el curso está abierto en Moodle: la fecha ya no se mueve.
    if (generales.fecha !== antes.fecha) {
      const mensaje = capacitacionIniciada(antes.fecha)
        ? 'La capacitación ya empezó: no se puede cambiar la fecha'
        : capacitacionIniciada(generales.fecha)
          ? 'La nueva fecha debe ser posterior a hoy'
          : null;
      if (mensaje) {
        throw new BadRequestException({
          message: 'Los datos enviados no son válidos',
          errores: [{ campo: 'fecha', mensaje }],
        });
      }
    }

    const actualizada = await this.prisma.$transaction(async (tx) => {
      if (eliminados.length > 0) {
        // Su material y sus actividades se borran en cascada
        await tx.capacitacionTema.deleteMany({
          where: { idTema: { in: eliminados.map((t) => t.idTema) } },
        });
      }
      for (const t of editados) {
        await tx.capacitacionTema.update({
          where: { idTema: t.id },
          data: { titulo: t.titulo, descripcion: t.descripcion },
        });
      }
      return tx.capacitacion.update({
        where: { idCapacitacion: id },
        data: {
          tema: generales.tema,
          fecha: aFechaSql(generales.fecha),
          duracionMinutos: generales.duracionMinutos,
          detalle: generales.detalle,
        },
        select: SELECCION,
      });
    });
    await borrarArchivos(
      eliminados.flatMap((t) => t.material.flatMap((m) => (m.archivo ? [m.archivo] : []))),
    );

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'actualizar',
      entidad: ENTIDAD,
      idEntidad: id,
      valorAnterior: { ...antes, temas: temasAntes },
      valorNuevo: { ...generales, temas: temasNuevos ?? temasAntes },
      descripcion: `Editar capacitación ${generales.tema}`,
    });

    return aRespuesta(actualizada);
  }

  async eliminar(id: number): Promise<void> {
    const capacitacion = await this.prisma.capacitacion.findUnique({
      where: { idCapacitacion: id },
      select: {
        tema: true,
        fecha: true,
        temas: { select: { material: { select: { archivo: true } } } },
        anexos: { select: { archivo: true } },
      },
    });
    if (!capacitacion) throw new NotFoundException('La capacitación no existe');
    // Eliminarla después implicaría deshacer el curso en Moodle.
    if (capacitacionIniciada(deFechaSql(capacitacion.fecha))) {
      throw new ConflictException('La capacitación ya empezó: no se puede eliminar');
    }

    // Temas, material, actividades, anexos y matrículas se borran en cascada.
    await this.prisma.capacitacion.delete({ where: { idCapacitacion: id } });
    await borrarArchivos([
      ...capacitacion.temas.flatMap((t) =>
        t.material.flatMap((m) => (m.archivo ? [m.archivo] : [])),
      ),
      ...capacitacion.anexos.map((a) => a.archivo),
    ]);

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'desactivar',
      entidad: ENTIDAD,
      idEntidad: id,
      valorAnterior: { tema: capacitacion.tema, fecha: deFechaSql(capacitacion.fecha) },
      descripcion: `Eliminar capacitación ${capacitacion.tema}`,
    });
  }

  async anexos(id: number): Promise<AnexoCapacitacion[]> {
    await this.existe(id);
    const anexos = await this.prisma.capacitacionAnexo.findMany({
      where: { idCapacitacion: id },
      select: {
        idAnexo: true,
        nombreOriginal: true,
        subidoEn: true,
        subidoPor: { select: { nombres: true, apellidos: true } },
      },
      orderBy: { idAnexo: 'asc' },
    });
    return anexos.map((a) => ({
      id: a.idAnexo,
      nombreOriginal: a.nombreOriginal,
      subidoPor: `${a.subidoPor.nombres} ${a.subidoPor.apellidos}`,
      subidoEn: a.subidoEn.toISOString(),
    }));
  }

  /** La foto de un anexo, con su tipo (según su contenido). */
  async imagenAnexo(
    id: number,
    idAnexo: number,
  ): Promise<{ contenido: Buffer; tipo: string; nombre: string }> {
    const anexo = await this.prisma.capacitacionAnexo.findFirst({
      where: { idAnexo, idCapacitacion: id },
      select: { archivo: true, nombreOriginal: true },
    });
    const contenido = anexo && (await leerArchivo(anexo.archivo));
    if (!anexo || !contenido) throw new NotFoundException('El anexo no existe');
    return {
      contenido,
      tipo: tipoDeImagen(contenido) ?? 'application/octet-stream',
      nombre: anexo.nombreOriginal,
    };
  }

  async subirAnexos(
    id: number,
    fotos: ArchivoSubido[],
    idUsuario: number,
  ): Promise<AnexoCapacitacion[]> {
    await this.existe(id);
    validarFotos(
      fotos,
      await this.prisma.capacitacionAnexo.count({ where: { idCapacitacion: id } }),
    );

    const guardados = await guardarArchivos(fotos);
    try {
      await this.prisma.capacitacionAnexo.createMany({
        data: guardados.map((g) => ({
          idCapacitacion: id,
          archivo: g.archivo,
          nombreOriginal: g.nombreOriginal,
          idUsuarioSubida: idUsuario,
        })),
      });
    } catch (error) {
      await borrarArchivos(guardados.map((g) => g.archivo));
      throw error;
    }

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'crear',
      entidad: 'capacitacion_anexo',
      idEntidad: id,
      valorNuevo: { fotos: guardados.map((g) => g.nombreOriginal) },
      descripcion: `Subir ${guardados.length} anexo(s) a la capacitación ${id}`,
    });
    return this.anexos(id);
  }

  async eliminarAnexo(id: number, idAnexo: number): Promise<void> {
    const anexo = await this.prisma.capacitacionAnexo.findFirst({
      where: { idAnexo, idCapacitacion: id },
      select: { archivo: true, nombreOriginal: true },
    });
    if (!anexo) throw new NotFoundException('El anexo no existe');

    await this.prisma.capacitacionAnexo.delete({ where: { idAnexo } });
    await borrarArchivos([anexo.archivo]);
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'desactivar',
      entidad: 'capacitacion_anexo',
      idEntidad: idAnexo,
      valorAnterior: { capacitacion: id, foto: anexo.nombreOriginal },
      descripcion: `Eliminar anexo ${anexo.nombreOriginal}`,
    });
  }

  private async existe(id: number): Promise<void> {
    const encontrada = await this.prisma.capacitacion.count({ where: { idCapacitacion: id } });
    if (!encontrada) throw new NotFoundException('La capacitación no existe');
  }

  /** Solo se matricula a personal activo que existe. */
  private async validarPersonal(ids: number[]): Promise<void> {
    const activos = await this.prisma.usuario.count({
      where: { idUsuario: { in: ids }, estado: 'activo' },
    });
    if (activos !== ids.length) {
      throw new BadRequestException({
        message: 'Los datos enviados no son válidos',
        errores: [
          { campo: 'personal', mensaje: 'Hay personas que ya no están activas; vuelve a elegir' },
        ],
      });
    }
  }
}
