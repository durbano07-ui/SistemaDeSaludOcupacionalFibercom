import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  type AccesoMoodle,
  type AnexoCapacitacion,
  type AsistenteCapacitacion,
  asistio,
  type Capacitacion,
  type CapacitacionEdicion,
  capacitacionIniciada,
  type EnlaceMoodle,
  type FiltrosCapacitaciones,
  type NuevaCapacitacion,
  type PersonalCapacitacion,
  type TemaGuardado,
  type TomaAsistencia,
} from '@smo/shared';

import { aFechaSql, deFechaSql } from '../../common/fechas.js';
import { firmaDe } from '../../common/firmas.js';
import { PdfService } from '../../common/pdf/pdf.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import { controlDeCambios, type RegistroCambio } from './control-cambios.js';
import {
  contenidoInforme,
  encabezadoInforme,
  margenesInforme,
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
import {
  type MarcaAsistencia,
  MENSAJE_SIN_MOODLE,
  MoodleService,
  type PersonaMoodle,
  type SubtemasEliminados,
} from './moodle.service.js';

/** Cambios de los subtemas en una edición: así se ubica y se renombra su sección en Moodle. */
interface CambiosSubtemas {
  /** Id del subtema → el título que tenía. */
  renombrados: Map<number, string>;
  eliminados: SubtemasEliminados;
}

/** Columnas TIME: Prisma las representa como Date del 1970-01-01 en UTC. */
export const deHoraSql = (hora: Date) => hora.toISOString().slice(11, 16);
const aHoraSql = (hora: string) => new Date(`1970-01-01T${hora}:00.000Z`);

const MODULO = 'capacitaciones';
const ENTIDAD = 'capacitacion';

const SELECCION = {
  idCapacitacion: true,
  fecha: true,
  hora: true,
  tema: true,
  duracionMinutos: true,
  detalle: true,
  idCursoMoodle: true,
  registradoEn: true,
  registradoPor: { select: { nombres: true, apellidos: true } },
  matriculas: { select: { asistencia: true } },
} satisfies Prisma.CapacitacionSelect;

const SELECCION_ASISTENTES = {
  select: {
    asistencia: true,
    asistenciaObservacion: true,
    usuario: {
      select: {
        idUsuario: true,
        nombres: true,
        apellidos: true,
        cedula: true,
        cargo: { select: { nombre: true } },
      },
    },
  },
  orderBy: [{ usuario: { apellidos: 'asc' } }, { usuario: { nombres: 'asc' } }],
} satisfies Prisma.Capacitacion$matriculasArgs;

type FilaAsistente = Prisma.CapacitacionMatriculaGetPayload<{
  select: (typeof SELECCION_ASISTENTES)['select'];
}>;

const aAsistente = (m: FilaAsistente): AsistenteCapacitacion => ({
  id: m.usuario.idUsuario,
  nombres: m.usuario.nombres,
  apellidos: m.usuario.apellidos,
  cedula: m.usuario.cedula,
  cargo: m.usuario.cargo.nombre,
  asistencia: m.asistencia,
  observacion: m.asistenciaObservacion,
});

const PERSONA_MOODLE = {
  cedula: true,
  nombres: true,
  apellidos: true,
  correo: true,
} satisfies Prisma.UsuarioSelect;

type Fila = Prisma.CapacitacionGetPayload<{ select: typeof SELECCION }>;

function datosDe(c: Fila): Omit<Capacitacion, 'moodle' | 'avisos'> {
  return {
    id: c.idCapacitacion,
    fecha: deFechaSql(c.fecha),
    hora: deHoraSql(c.hora),
    tema: c.tema,
    duracionMinutos: c.duracionMinutos,
    detalle: c.detalle,
    matriculados: c.matriculas.length,
    asistieron: c.matriculas.some((m) => m.asistencia)
      ? c.matriculas.filter((m) => asistio(m.asistencia)).length
      : null,
    registradoPor: `${c.registradoPor.nombres} ${c.registradoPor.apellidos}`,
    registradoEn: c.registradoEn.toISOString(),
  };
}

/** Días [desde, hasta) del año o del mes pedido (columna DATE). */
export function rango({ anio, mes }: FiltrosCapacitaciones): { gte: Date; lt: Date } {
  const dos = (n: number) => String(n).padStart(2, '0');
  if (!mes) return { gte: aFechaSql(`${anio}-01-01`), lt: aFechaSql(`${anio + 1}-01-01`) };
  const siguiente = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${dos(mes + 1)}-01`;
  return { gte: aFechaSql(`${anio}-${dos(mes)}-01`), lt: aFechaSql(siguiente) };
}

@Injectable()
export class CapacitacionesService {
  private readonly logger = new Logger(CapacitacionesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly pdf: PdfService,
    private readonly moodle: MoodleService,
  ) {}

  private aRespuesta(c: Fila, avisos: string[] = []): Capacitacion {
    const url = c.idCursoMoodle && this.moodle.urlCurso(c.idCursoMoodle);
    return {
      ...datosDe(c),
      moodle: !this.moodle.configurado()
        ? { estado: 'no_configurado', url: null }
        : url
          ? { estado: 'creado', url }
          : { estado: 'pendiente', url: null },
      avisos,
    };
  }

  /**
   * Enlace de un solo uso para que quien usa el sistema entre a Moodle con su cuenta sin escribir
   * la contraseña; con `idCapacitacion`, al curso de esa capacitación (si ya está creado).
   */
  async accesoMoodle(idUsuario: number, { idCapacitacion }: AccesoMoodle): Promise<EnlaceMoodle> {
    if (!this.moodle.configurado()) throw new ServiceUnavailableException(MENSAJE_SIN_MOODLE);
    let idCurso: number | null = null;
    if (idCapacitacion) {
      const c = await this.prisma.capacitacion.findUnique({
        where: { idCapacitacion },
        select: { idCursoMoodle: true },
      });
      if (!c) throw new NotFoundException('La capacitación no existe');
      idCurso = c.idCursoMoodle;
    }
    const persona = await this.prisma.usuario.findUniqueOrThrow({
      where: { idUsuario },
      select: PERSONA_MOODLE,
    });
    const url = await this.moodle.enlaceAcceso(persona, idCurso);
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'iniciar_sesion',
      entidad: 'moodle',
      ...(idCapacitacion && { idEntidad: idCapacitacion }),
      descripcion: 'Entrar a Moodle desde el sistema',
    });
    return { url };
  }

  /**
   * Crea o completa el curso de Moodle. `id_curso_moodle` solo se guarda cuando todo salió bien: sin
   * él, la capacitación está pendiente y se puede reintentar (no duplica nada).
   */
  async sincronizar(id: number): Promise<Capacitacion> {
    if (!this.moodle.configurado()) throw new ServiceUnavailableException(MENSAJE_SIN_MOODLE);
    await this.existe(id);
    const avisos = await this.llevarAMoodle(id, { matricular: true });
    const c = await this.prisma.capacitacion.findUniqueOrThrow({
      where: { idCapacitacion: id },
      select: SELECCION,
    });
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'actualizar',
      entidad: ENTIDAD,
      idEntidad: id,
      valorNuevo: { idCursoMoodle: c.idCursoMoodle },
      descripcion: `Crear en Moodle la capacitación ${c.tema}`,
    });
    return this.aRespuesta(c, avisos);
  }

  private async llevarAMoodle(
    id: number,
    opciones: { matricular: boolean; cambios?: CambiosSubtemas },
  ): Promise<string[]> {
    const c = await this.prisma.capacitacion.findUniqueOrThrow({
      where: { idCapacitacion: id },
      select: {
        tema: true,
        fecha: true,
        hora: true,
        duracionMinutos: true,
        detalle: true,
        temas: {
          select: { idTema: true, titulo: true, descripcion: true, idSeccionMoodle: true },
          orderBy: { orden: 'asc' },
        },
        registradoPor: { select: PERSONA_MOODLE },
        matriculas: {
          select: {
            asistencia: true,
            asistenciaObservacion: true,
            usuario: { select: PERSONA_MOODLE },
          },
        },
      },
    });
    const { idCurso, avisos, secciones } = await this.moodle.guardarCurso(
      {
        idCapacitacion: id,
        tema: c.tema,
        fecha: deFechaSql(c.fecha),
        hora: deHoraSql(c.hora),
        duracionMinutos: c.duracionMinutos,
        detalle: c.detalle,
        subtemas: c.temas.map((t) => ({
          titulo: t.titulo,
          descripcion: t.descripcion,
          idSeccion: t.idSeccionMoodle,
          tituloAnterior: opciones.cambios?.renombrados.get(t.idTema),
        })),
      },
      opciones.cambios?.eliminados,
    );
    // Las secciones recién creadas, o las que se volvieron a crear porque se borraron en Moodle
    const nuevas = c.temas.flatMap((t, i) =>
      t.idSeccionMoodle === secciones[i] ? [] : [{ idTema: t.idTema, idSeccion: secciones[i]! }],
    );
    if (nuevas.length > 0) {
      await this.prisma.$transaction(
        nuevas.map(({ idTema, idSeccion }) =>
          this.prisma.capacitacionTema.update({
            where: { idTema },
            data: { idSeccionMoodle: idSeccion },
          }),
        ),
      );
    }
    if (opciones.matricular) {
      const fecha = deFechaSql(c.fecha);
      // Uno después del otro: quien registra puede estar también en la lista, y es una sola cuenta
      avisos.push(...(await this.moodle.asignarProfesor(idCurso, fecha, c.registradoPor)));
      avisos.push(
        ...(await this.moodle.matricular(
          idCurso,
          fecha,
          c.matriculas.map((m) => m.usuario),
        )),
      );
      // La que se tomó mientras el curso estaba pendiente
      const marcas = c.matriculas.flatMap((m) =>
        m.asistencia
          ? [
              {
                persona: m.usuario,
                asistencia: m.asistencia,
                observacion: m.asistenciaObservacion,
              },
            ]
          : [],
      );
      if (marcas.length > 0) {
        avisos.push(...(await this.pasarAsistencia(idCurso, c, marcas, c.registradoPor)));
      }
    }
    await this.prisma.capacitacion.update({
      where: { idCapacitacion: id },
      data: { idCursoMoodle: idCurso },
    });
    return avisos;
  }

  /** Copia la asistencia en Moodle. Si falla, aquí ya está guardada: solo se avisa. */
  private async pasarAsistencia(
    idCurso: number,
    c: { fecha: Date; hora: Date; duracionMinutos: number },
    marcas: MarcaAsistencia[],
    tomadaPor: PersonaMoodle,
  ): Promise<string[]> {
    try {
      return await this.moodle.pasarAsistencia(
        idCurso,
        { fecha: deFechaSql(c.fecha), hora: deHoraSql(c.hora), duracionMinutos: c.duracionMinutos },
        marcas,
        tomadaPor,
      );
    } catch (error) {
      this.logger.error(`Asistencia del curso ${idCurso} sin pasar a Moodle: ${String(error)}`);
      return [
        `La asistencia se guardó aquí, pero no pasó a Moodle. ${error instanceof HttpException ? error.message : ''} Vuelve a guardarla para reintentar.`,
      ];
    }
  }

  /** Personal matriculado, por apellidos, con su asistencia. */
  async asistencia(id: number): Promise<AsistenteCapacitacion[]> {
    const c = await this.prisma.capacitacion.findUnique({
      where: { idCapacitacion: id },
      select: { matriculas: SELECCION_ASISTENTES },
    });
    if (!c) throw new NotFoundException('La capacitación no existe');
    return c.matriculas.map(aAsistente);
  }

  /** Guarda la asistencia de todos los matriculados y la pasa a Moodle. */
  async tomarAsistencia(
    id: number,
    { asistencia }: TomaAsistencia,
    idUsuario: number,
  ): Promise<Capacitacion> {
    const c = await this.prisma.capacitacion.findUnique({
      where: { idCapacitacion: id },
      select: {
        tema: true,
        fecha: true,
        hora: true,
        duracionMinutos: true,
        idCursoMoodle: true,
        matriculas: {
          select: {
            idUsuario: true,
            asistencia: true,
            asistenciaObservacion: true,
            usuario: { select: PERSONA_MOODLE },
          },
        },
      },
    });
    if (!c) throw new NotFoundException('La capacitación no existe');
    if (!capacitacionIniciada(deFechaSql(c.fecha))) {
      throw new ConflictException('La asistencia se toma desde el día de la capacitación');
    }
    const marcas = new Map(asistencia.map((a) => [a.id, a]));
    if (
      marcas.size !== asistencia.length ||
      marcas.size !== c.matriculas.length ||
      c.matriculas.some((m) => !marcas.has(m.idUsuario))
    ) {
      throw new BadRequestException({
        message: 'Los datos enviados no son válidos',
        errores: [
          { campo: 'asistencia', mensaje: 'La lista no coincide con el personal matriculado' },
        ],
      });
    }

    const cambian = c.matriculas.filter((m) => {
      const nueva = marcas.get(m.idUsuario)!;
      return m.asistencia !== nueva.asistencia || m.asistenciaObservacion !== nueva.observacion;
    });
    if (cambian.length > 0) {
      await this.prisma.$transaction(
        cambian.map((m) => {
          const nueva = marcas.get(m.idUsuario)!;
          return this.prisma.capacitacionMatricula.update({
            where: { idCapacitacion_idUsuario: { idCapacitacion: id, idUsuario: m.idUsuario } },
            data: { asistencia: nueva.asistencia, asistenciaObservacion: nueva.observacion },
          });
        }),
      );
      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'actualizar',
        entidad: ENTIDAD,
        idEntidad: id,
        valorAnterior: {
          asistencia: cambian.map((m) => ({
            id: m.idUsuario,
            asistencia: m.asistencia,
            observacion: m.asistenciaObservacion,
          })),
        },
        valorNuevo: { asistencia: cambian.map((m) => marcas.get(m.idUsuario)!) },
        descripcion: `Tomar asistencia de la capacitación ${c.tema}`,
      });
    }

    let avisos: string[] = [];
    if (this.moodle.configurado()) {
      avisos = c.idCursoMoodle
        ? await this.pasarAsistencia(
            c.idCursoMoodle,
            c,
            c.matriculas.map((m) => {
              const { asistencia, observacion } = marcas.get(m.idUsuario)!;
              return { persona: m.usuario, asistencia, observacion };
            }),
            await this.prisma.usuario.findUniqueOrThrow({
              where: { idUsuario },
              select: PERSONA_MOODLE,
            }),
          )
        : ['Pasará a Moodle cuando se cree su curso.'];
    }
    const actual = await this.prisma.capacitacion.findUniqueOrThrow({
      where: { idCapacitacion: id },
      select: SELECCION,
    });
    return this.aRespuesta(actual, avisos);
  }

  /**
   * Tras guardar aquí: si Moodle falla, el cambio no se pierde; la capacitación queda pendiente y
   * se avisa.
   */
  private async intentarMoodle(
    c: Fila,
    opciones: { matricular: boolean; cambios?: CambiosSubtemas },
  ): Promise<Capacitacion> {
    if (!this.moodle.configurado()) return this.aRespuesta(c);
    const id = c.idCapacitacion;
    let avisos: string[];
    try {
      avisos = await this.llevarAMoodle(id, opciones);
    } catch (error) {
      this.logger.error(`Capacitación ${id} pendiente en Moodle: ${String(error)}`);
      await this.prisma.capacitacion.update({
        where: { idCapacitacion: id },
        data: { idCursoMoodle: null },
      });
      avisos = [
        `Se guardó aquí, pero quedó pendiente en Moodle. ${error instanceof HttpException ? error.message : ''}`.trim(),
      ];
    }
    const actual = await this.prisma.capacitacion.findUniqueOrThrow({
      where: { idCapacitacion: id },
      select: SELECCION,
    });
    return this.aRespuesta(actual, avisos);
  }

  /** Informe de capacitación en PDF: datos, temas tratados, firma de quien lo genera y fotos. */
  async informe(id: number, idUsuario: number): Promise<{ contenido: Buffer; nombre: string }> {
    const c = await this.prisma.capacitacion.findUnique({
      where: { idCapacitacion: id },
      select: {
        tema: true,
        fecha: true,
        hora: true,
        duracionMinutos: true,
        detalle: true,
        matriculas: SELECCION_ASISTENTES,
        temas: { select: { titulo: true }, orderBy: { orden: 'asc' } },
        anexos: { select: { archivo: true }, orderBy: { idAnexo: 'asc' } },
        registradoEn: true,
      },
    });
    if (!c) throw new NotFoundException('La capacitación no existe');
    const cambios = controlDeCambios(await this.historial(id), c.registradoEn);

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
        hora: deHoraSql(c.hora),
        duracionMinutos: c.duracionMinutos,
        detalle: c.detalle,
        asistentes: c.matriculas.map(aAsistente),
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
        margenes: margenesInforme(cambios),
        encabezadoPagina: encabezadoInforme(cambios.at(-1)!),
        piePagina: pieInforme(cambios),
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

  /**
   * Lo que cambió la capacitación, según la auditoría: crearla, editarla, la asistencia y las fotos
   * (al quitar una foto se registra con el id de la foto; la capacitación va en el valor anterior).
   */
  private historial(id: number): Promise<RegistroCambio[]> {
    return this.prisma.auditoria.findMany({
      where: {
        modulo: MODULO,
        OR: [
          { entidad: ENTIDAD, idEntidad: String(id), accion: { in: ['crear', 'actualizar'] } },
          { entidad: 'capacitacion_anexo', idEntidad: String(id), accion: 'crear' },
          {
            entidad: 'capacitacion_anexo',
            accion: 'desactivar',
            valorAnterior: { startsWith: `{"capacitacion":${id},` },
          },
        ],
      },
      select: { fecha: true, accion: true, entidad: true, valorAnterior: true, valorNuevo: true },
      orderBy: [{ fecha: 'asc' }, { idAuditoria: 'asc' }],
    });
  }

  async listar(filtros: FiltrosCapacitaciones): Promise<Capacitacion[]> {
    const filas = await this.prisma.capacitacion.findMany({
      where: { fecha: rango(filtros) },
      select: SELECCION,
      orderBy: [{ fecha: 'desc' }, { idCapacitacion: 'desc' }],
    });
    return filas.map((c) => this.aRespuesta(c));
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
    let creada: Fila;
    try {
      creada = await this.prisma.capacitacion.create({
        data: {
          tema: datos.tema,
          fecha: aFechaSql(datos.fecha),
          hora: aHoraSql(datos.hora),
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
    } catch (error) {
      // Sin registro en la base, los archivos quedarían huérfanos.
      await borrarArchivos(guardados.map((g) => g.archivo));
      throw error;
    }

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'crear',
      entidad: ENTIDAD,
      idEntidad: creada.idCapacitacion,
      valorNuevo: {
        tema: datos.tema,
        fecha: datos.fecha,
        hora: datos.hora,
        duracionMinutos: datos.duracionMinutos,
        temas: datos.temas.length,
        matriculados: datos.personal.length,
      },
      descripcion: `Crear capacitación ${datos.tema}`,
    });

    return this.intentarMoodle(creada, { matricular: true });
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
            orden: true,
            titulo: true,
            descripcion: true,
            idSeccionMoodle: true,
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
      hora: deHoraSql(anterior.hora),
      duracionMinutos: anterior.duracionMinutos,
      detalle: anterior.detalle,
    };
    const cambianGenerales = JSON.stringify(antes) !== JSON.stringify(generales);

    // Subtemas: los que no vienen se eliminan, los que no tienen id son nuevos y de los demás cambia
    // el título o la descripción
    const temasAntes = anterior.temas.map((t) => ({
      id: t.idTema,
      titulo: t.titulo,
      descripcion: t.descripcion,
    }));
    const porId = new Map(anterior.temas.map((t) => [t.idTema, t]));
    const conId = temasNuevos?.flatMap(({ id: idTema, ...t }) =>
      idTema === undefined ? [] : [{ id: idTema, ...t }],
    );
    const agregados = (temasNuevos ?? []).filter((t) => t.id === undefined);
    if (conId?.some((t) => !porId.has(t.id))) {
      throw new BadRequestException({
        message: 'Los datos enviados no son válidos',
        errores: [{ campo: 'temas', mensaje: 'Hay subtemas que ya no existen; vuelve a abrirla' }],
      });
    }
    const quedan = new Set(conId?.map((t) => t.id) ?? porId.keys());
    const eliminados = anterior.temas.filter((t) => !quedan.has(t.idTema));
    const editados = (conId ?? []).filter((t) => {
      const previo = porId.get(t.id)!;
      return previo.titulo !== t.titulo || previo.descripcion !== t.descripcion;
    });

    // Al final de la lista, como su sección en Moodle
    const ultimoOrden = Math.max(
      0,
      ...anterior.temas.filter((t) => quedan.has(t.idTema)).map((t) => t.orden),
    );

    if (!cambianGenerales && !eliminados.length && !editados.length && !agregados.length) {
      return this.aRespuesta(anterior);
    }

    // Desde el día de inicio el curso está abierto en Moodle: la fecha ya no se mueve.
    if (generales.hora !== antes.hora && capacitacionIniciada(antes.fecha)) {
      throw new BadRequestException({
        message: 'Los datos enviados no son válidos',
        errores: [
          { campo: 'hora', mensaje: 'La capacitación ya empezó: no se puede cambiar la hora' },
        ],
      });
    }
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
      if (agregados.length > 0) {
        await tx.capacitacionTema.createMany({
          data: agregados.map((t, i) => ({
            idCapacitacion: id,
            orden: ultimoOrden + 1 + i,
            titulo: t.titulo,
            descripcion: t.descripcion,
          })),
        });
      }
      return tx.capacitacion.update({
        where: { idCapacitacion: id },
        data: {
          tema: generales.tema,
          fecha: aFechaSql(generales.fecha),
          hora: aHoraSql(generales.hora),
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

    // Una que no está en Moodle no se crea al editarla: eso se pide aparte (matricula al personal)
    if (!anterior.idCursoMoodle) return this.aRespuesta(actualizada);
    return this.intentarMoodle(actualizada, {
      matricular: false,
      cambios: {
        renombrados: new Map(
          editados.flatMap((t) => {
            const antesTitulo = porId.get(t.id)!.titulo;
            return antesTitulo === t.titulo ? [] : [[t.id, antesTitulo] as const];
          }),
        ),
        eliminados: eliminados.map((t) => ({ titulo: t.titulo, idSeccion: t.idSeccionMoodle })),
      },
    });
  }

  async eliminar(id: number): Promise<void> {
    const capacitacion = await this.prisma.capacitacion.findUnique({
      where: { idCapacitacion: id },
      select: {
        tema: true,
        fecha: true,
        idCursoMoodle: true,
        temas: { select: { material: { select: { archivo: true } } } },
        anexos: { select: { archivo: true } },
      },
    });
    if (!capacitacion) throw new NotFoundException('La capacitación no existe');
    // Eliminarla después implicaría deshacer el curso en Moodle.
    if (capacitacionIniciada(deFechaSql(capacitacion.fecha))) {
      throw new ConflictException('La capacitación ya empezó: no se puede eliminar');
    }

    // Primero el curso: si Moodle falla no se elimina nada y se puede reintentar. Una pendiente puede
    // tener el curso a medio crear, así que también se busca.
    if (capacitacion.idCursoMoodle || this.moodle.configurado()) {
      await this.moodle.eliminarCurso(id);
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
