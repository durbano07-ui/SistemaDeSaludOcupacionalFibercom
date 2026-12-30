import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type CodigoAncla,
  type CodigoPermiso,
  type CodigoRol,
  MODULOS_TUTORIAL,
  type ModuloTutorial,
  type Tutorial,
  type TutorialValidado,
} from '@smo/shared';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';

const MODULO = 'tutoriales';

export const ROL_EDITOR: CodigoRol = 'administrador';

/** Permiso que hace falta para ver los tutoriales de cada módulo; null: los ve cualquiera. */
const PERMISO_MODULO: Record<ModuloTutorial, CodigoPermiso | null> = {
  general: null,
  atenciones: 'datos_clinicos',
  reportes: 'reportes',
  capacitaciones: null,
  administracion: null,
};

/** Módulos cuyos tutoriales puede usar el usuario. El administrador ve todos, también borradores. */
export function modulosVisibles(usuario: Pick<UsuarioPeticion, 'rol' | 'permisos'>) {
  if (usuario.rol === ROL_EDITOR) return [...MODULOS_TUTORIAL];
  return MODULOS_TUTORIAL.filter((m) => {
    if (m === 'administracion') return false;
    const permiso = PERMISO_MODULO[m];
    return permiso === null || usuario.permisos.includes(permiso);
  });
}

const SELECCION = {
  idTutorial: true,
  titulo: true,
  modulo: true,
  resumen: true,
  orden: true,
  publicado: true,
  actualizadoEn: true,
  actualizadoPor: { select: { nombres: true, apellidos: true } },
  pasos: { select: { texto: true, ancla: true }, orderBy: { orden: 'asc' } },
} satisfies Prisma.TutorialSelect;

type TutorialLeido = Prisma.TutorialGetPayload<{ select: typeof SELECCION }>;

function aRespuesta(t: TutorialLeido): Tutorial {
  return {
    id: t.idTutorial,
    titulo: t.titulo,
    modulo: t.modulo as ModuloTutorial,
    resumen: t.resumen,
    orden: t.orden,
    publicado: t.publicado,
    actualizadoEn: t.actualizadoEn.toISOString(),
    actualizadoPor: t.actualizadoPor
      ? `${t.actualizadoPor.nombres} ${t.actualizadoPor.apellidos}`
      : null,
    pasos: t.pasos.map((p) => ({ texto: p.texto, ancla: p.ancla as CodigoAncla | null })),
  };
}

@Injectable()
export class TutorialesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listar(usuario: Pick<UsuarioPeticion, 'rol' | 'permisos'>): Promise<Tutorial[]> {
    const tutoriales = await this.prisma.tutorial.findMany({
      where: {
        modulo: { in: modulosVisibles(usuario) },
        ...(usuario.rol !== ROL_EDITOR && { publicado: true }),
      },
      select: SELECCION,
      orderBy: [{ orden: 'asc' }, { titulo: 'asc' }],
    });
    // Mismo orden de módulos que en la pantalla
    return tutoriales
      .map(aRespuesta)
      .sort((a, b) => MODULOS_TUTORIAL.indexOf(a.modulo) - MODULOS_TUTORIAL.indexOf(b.modulo));
  }

  async crear(datos: TutorialValidado, idUsuario: number): Promise<Tutorial> {
    const creado = await this.prisma.tutorial.create({
      data: { ...this.datosTutorial(datos, idUsuario), pasos: { create: this.datosPasos(datos) } },
      select: SELECCION,
    });
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'crear',
      entidad: 'tutorial',
      idEntidad: creado.idTutorial,
      descripcion: `Tutorial «${creado.titulo}»`,
      valorNuevo: datos,
    });
    return aRespuesta(creado);
  }

  async actualizar(id: number, datos: TutorialValidado, idUsuario: number): Promise<Tutorial> {
    const anterior = await this.prisma.tutorial.findUnique({
      where: { idTutorial: id },
      select: SELECCION,
    });
    if (!anterior) throw new NotFoundException('El tutorial no existe');

    const [, actualizado] = await this.prisma.$transaction([
      this.prisma.tutorialPaso.deleteMany({ where: { idTutorial: id } }),
      this.prisma.tutorial.update({
        where: { idTutorial: id },
        data: {
          ...this.datosTutorial(datos, idUsuario),
          pasos: { create: this.datosPasos(datos) },
        },
        select: SELECCION,
      }),
    ]);
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'actualizar',
      entidad: 'tutorial',
      idEntidad: id,
      descripcion: `Tutorial «${actualizado.titulo}»`,
      valorAnterior: aRespuesta(anterior),
      valorNuevo: datos,
    });
    return aRespuesta(actualizado);
  }

  async eliminar(id: number): Promise<void> {
    const anterior = await this.prisma.tutorial.findUnique({
      where: { idTutorial: id },
      select: SELECCION,
    });
    if (!anterior) throw new NotFoundException('El tutorial no existe');
    await this.prisma.tutorial.delete({ where: { idTutorial: id } });
    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'desactivar',
      entidad: 'tutorial',
      idEntidad: id,
      descripcion: `Tutorial «${anterior.titulo}» eliminado`,
      valorAnterior: aRespuesta(anterior),
    });
  }

  private datosTutorial(datos: TutorialValidado, idUsuario: number) {
    return {
      titulo: datos.titulo,
      modulo: datos.modulo,
      resumen: datos.resumen,
      orden: datos.orden,
      publicado: datos.publicado,
      actualizadoEn: new Date(),
      idUsuarioActualiza: idUsuario,
    };
  }

  private datosPasos(datos: TutorialValidado) {
    return datos.pasos.map((p, i) => ({ orden: i + 1, texto: p.texto, ancla: p.ancla }));
  }
}
