import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type BaseDatos, type BaseRespuesta } from '@smo/shared';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';

const MODULO = 'organizacion';

function aRespuesta(
  base: { idBase: number; nombre: string; creadoEn: Date },
  cantidadUsuarios: number,
  creadoPor: string | null,
): BaseRespuesta {
  return {
    id: base.idBase,
    nombre: base.nombre,
    creadoPor,
    creadoEn: base.creadoEn.toISOString(),
    cantidadUsuarios,
  };
}

@Injectable()
export class BasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Quién creó la base, según la auditoría (las de la carga inicial no tienen registro). */
  private async creadorDe(idBase: number): Promise<string | null> {
    const registro = await this.prisma.auditoria.findFirst({
      where: { entidad: 'base', accion: 'crear', idEntidad: String(idBase) },
      select: { usuario: { select: { nombres: true, apellidos: true } } },
    });
    return registro?.usuario ? `${registro.usuario.nombres} ${registro.usuario.apellidos}` : null;
  }

  async listar(): Promise<BaseRespuesta[]> {
    const bases = await this.prisma.base.findMany({
      include: { _count: { select: { usuarios: true } } },
      orderBy: { nombre: 'asc' },
    });

    const idsBases = bases.map((b) => b.idBase);
    const auditorias = await this.prisma.auditoria.findMany({
      where: {
        entidad: 'base',
        accion: 'crear',
        idEntidad: { in: idsBases.map(String) },
      },
      include: { usuario: { select: { nombres: true, apellidos: true } } },
    });

    const creadores = new Map(auditorias.map((a) => [a.idEntidad, a.usuario]));

    return bases.map((base) => {
      const usuario = creadores.get(String(base.idBase));
      const creadoPor = usuario ? `${usuario.nombres} ${usuario.apellidos}` : null;
      return aRespuesta(base, base._count.usuarios, creadoPor);
    });
  }

  async crear(datos: BaseDatos, idUsuario: number): Promise<BaseRespuesta> {
    try {
      const nuevaBase = await this.prisma.base.create({
        data: { nombre: datos.nombre },
      });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'crear',
        entidad: 'base',
        idEntidad: nuevaBase.idBase,
        valorNuevo: datos,
        descripcion: `Crear base ${datos.nombre}`,
      });

      // Buscamos al usuario para devolver su nombre en el creadoPor
      const usuario = await this.prisma.usuario.findUnique({
        where: { idUsuario },
        select: { nombres: true, apellidos: true },
      });
      const creadoPor = usuario ? `${usuario.nombres} ${usuario.apellidos}` : null;

      return aRespuesta(nuevaBase, 0, creadoPor);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya existe una base con ese nombre');
      }
      throw error;
    }
  }

  async actualizar(id: number, datos: BaseDatos): Promise<BaseRespuesta> {
    try {
      const baseAnterior = await this.prisma.base.findUnique({
        where: { idBase: id },
        include: { _count: { select: { usuarios: true } } },
      });
      if (!baseAnterior) throw new NotFoundException('La base no existe');

      // Sin cambios: no se escribe nada ni se registra en la auditoría
      if (baseAnterior.nombre === datos.nombre) {
        return aRespuesta(baseAnterior, baseAnterior._count.usuarios, await this.creadorDe(id));
      }

      const baseActualizada = await this.prisma.base.update({
        where: { idBase: id },
        data: { nombre: datos.nombre },
      });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'actualizar',
        entidad: 'base',
        idEntidad: id,
        valorAnterior: { nombre: baseAnterior.nombre },
        valorNuevo: { nombre: baseActualizada.nombre },
        descripcion: `Editar base ${datos.nombre}`,
      });

      return aRespuesta(baseActualizada, baseAnterior._count.usuarios, await this.creadorDe(id));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya existe una base con ese nombre');
      }
      throw error;
    }
  }

  async eliminar(id: number): Promise<void> {
    try {
      const baseEliminada = await this.prisma.base.delete({ where: { idBase: id } });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'desactivar',
        entidad: 'base',
        idEntidad: id,
        valorAnterior: { nombre: baseEliminada.nombre },
        descripcion: `Eliminar base ${baseEliminada.nombre}`,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new ConflictException('No se puede eliminar: la base tiene usuarios');
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('La base no existe');
      }
      throw error;
    }
  }
}
