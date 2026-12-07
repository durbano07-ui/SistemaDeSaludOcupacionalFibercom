import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CargoDatos,
  CargoRespuesta,
  DepartamentoDatos,
  DepartamentoRespuesta,
  EstadoOrganizacion,
} from '@smo/shared';

import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';

const MODULO = 'organizacion';

const SELECCION_CARGO = {
  idCargo: true,
  idDepartamento: true,
  nombre: true,
  estado: true,
  creadoEn: true,
  _count: { select: { usuarios: true } },
} satisfies Prisma.CargoSelect;

const SELECCION_DEPARTAMENTO = {
  idDepartamento: true,
  nombre: true,
  estado: true,
  creadoEn: true,
  cargos: { select: SELECCION_CARGO, orderBy: { nombre: 'asc' } },
} satisfies Prisma.DepartamentoSelect;

type CargoLeido = Prisma.CargoGetPayload<{ select: typeof SELECCION_CARGO }>;
type DepartamentoLeido = Prisma.DepartamentoGetPayload<{ select: typeof SELECCION_DEPARTAMENTO }>;

function aCargo(c: CargoLeido): CargoRespuesta {
  return {
    id: c.idCargo,
    idDepartamento: c.idDepartamento,
    nombre: c.nombre,
    estado: c.estado,
    cantidadUsuarios: c._count.usuarios,
    creadoEn: c.creadoEn.toISOString(),
  };
}

function aDepartamento(d: DepartamentoLeido): DepartamentoRespuesta {
  const cargos = d.cargos.map(aCargo);
  const cantidadUsuarios = cargos.reduce((suma, c) => suma + c.cantidadUsuarios, 0);

  return {
    id: d.idDepartamento,
    nombre: d.nombre,
    estado: d.estado,
    creadoEn: d.creadoEn.toISOString(),
    cantidadUsuarios,
    cargos,
  };
}

const esError = (error: unknown, codigo: 'P2002' | 'P2003' | 'P2025') =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === codigo;

/** 409 con el error en el campo `nombre`, para que la web lo muestre debajo. */
const nombreRepetido = (tabla: 'departamento' | 'cargo') => {
  const mensaje = `Ya existe un ${tabla} con ese nombre`;
  return new ConflictException({ message: mensaje, errores: [{ campo: 'nombre', mensaje }] });
};

const plural = (n: number, singular: string, plural: string) =>
  `${n} ${n === 1 ? singular : plural}`;

@Injectable()
export class DepartamentosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // --- Lectura ---

  async listar(): Promise<DepartamentoRespuesta[]> {
    const departamentos = await this.prisma.departamento.findMany({
      select: SELECCION_DEPARTAMENTO,
      orderBy: { nombre: 'asc' },
    });
    return departamentos.map(aDepartamento);
  }

  // --- Helpers privados ---

  private async leerDepartamento(id: number): Promise<DepartamentoLeido> {
    const departamento = await this.prisma.departamento.findUnique({
      where: { idDepartamento: id },
      select: SELECCION_DEPARTAMENTO,
    });
    if (!departamento) {
      throw new NotFoundException('El departamento no existe');
    }
    return departamento;
  }

  private async leerCargo(id: number): Promise<CargoLeido> {
    const cargo = await this.prisma.cargo.findUnique({
      where: { idCargo: id },
      select: SELECCION_CARGO,
    });
    if (!cargo) {
      throw new NotFoundException('El cargo no existe');
    }
    return cargo;
  }

  private async asegurarNombreLibre(
    tabla: 'departamento' | 'cargo',
    nombre: string,
    idExcluido?: number,
  ): Promise<void> {
    const otro =
      tabla === 'departamento'
        ? await this.prisma.departamento.findFirst({
            where: {
              nombre,
              ...(idExcluido !== undefined && { NOT: { idDepartamento: idExcluido } }),
            },
            select: { idDepartamento: true },
          })
        : await this.prisma.cargo.findFirst({
            where: {
              nombre,
              ...(idExcluido !== undefined && { NOT: { idCargo: idExcluido } }),
            },
            select: { idCargo: true },
          });

    if (otro) throw nombreRepetido(tabla);
  }

  private async asegurarDepartamentoActivo(idDepartamento: number): Promise<void> {
    const departamento = await this.prisma.departamento.findFirst({
      where: { idDepartamento, estado: 'activo' },
    });
    if (!departamento) {
      const mensaje = 'El departamento no existe o está inactivo';
      throw new BadRequestException({
        message: mensaje,
        errores: [{ campo: 'idDepartamento', mensaje }],
      });
    }
  }

  // --- Departamentos ---

  async crearDepartamento(datos: DepartamentoDatos): Promise<DepartamentoRespuesta> {
    await this.asegurarNombreLibre('departamento', datos.nombre);

    try {
      const creado = await this.prisma.departamento.create({
        data: datos,
        select: SELECCION_DEPARTAMENTO,
      });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'crear',
        entidad: 'departamento',
        idEntidad: creado.idDepartamento,
        valorNuevo: datos,
        descripcion: `Crear departamento ${datos.nombre}`,
      });

      return aDepartamento(creado);
    } catch (error) {
      // Dos peticiones al mismo tiempo: la base de datos tiene la última palabra
      if (esError(error, 'P2002')) throw nombreRepetido('departamento');
      throw error;
    }
  }

  async renombrarDepartamento(
    id: number,
    datos: DepartamentoDatos,
  ): Promise<DepartamentoRespuesta> {
    const anterior = await this.leerDepartamento(id);

    if (anterior.nombre === datos.nombre) {
      return aDepartamento(anterior);
    }

    await this.asegurarNombreLibre('departamento', datos.nombre, id);

    try {
      const actualizado = await this.prisma.departamento.update({
        where: { idDepartamento: id },
        data: { nombre: datos.nombre },
        select: SELECCION_DEPARTAMENTO,
      });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'actualizar',
        entidad: 'departamento',
        idEntidad: id,
        valorAnterior: { nombre: anterior.nombre },
        valorNuevo: { nombre: datos.nombre },
        descripcion: `Editar departamento ${datos.nombre}`,
      });

      return aDepartamento(actualizado);
    } catch (error) {
      // Dos peticiones al mismo tiempo: la base de datos tiene la última palabra
      if (esError(error, 'P2002')) throw nombreRepetido('departamento');
      throw error;
    }
  }

  async cambiarEstadoDepartamento(
    id: number,
    estado: EstadoOrganizacion,
  ): Promise<DepartamentoRespuesta> {
    const anterior = await this.leerDepartamento(id);

    if (anterior.estado === estado) {
      return aDepartamento(anterior);
    }

    if (estado === 'inactivo') {
      const activos = anterior.cargos.filter((c) => c.estado === 'activo').length;
      if (activos > 0) {
        throw new ConflictException(
          `Tiene ${plural(activos, 'cargo activo', 'cargos activos')}: desactívalos o muévelos a otro departamento primero`,
        );
      }
    }

    const actualizado = await this.prisma.departamento.update({
      where: { idDepartamento: id },
      data: { estado },
      select: SELECCION_DEPARTAMENTO,
    });

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: estado === 'activo' ? 'activar' : 'desactivar',
      entidad: 'departamento',
      idEntidad: id,
      valorAnterior: { estado: anterior.estado },
      valorNuevo: { estado },
      descripcion: `${estado === 'activo' ? 'Activar' : 'Desactivar'} departamento ${anterior.nombre}`,
    });

    return aDepartamento(actualizado);
  }

  async eliminarDepartamento(id: number): Promise<void> {
    const anterior = await this.leerDepartamento(id);

    if (anterior.cargos.length > 0) {
      throw new ConflictException(
        `No se puede eliminar: tiene ${plural(anterior.cargos.length, 'cargo', 'cargos')}. Puedes desactivarlo`,
      );
    }

    try {
      await this.prisma.departamento.delete({ where: { idDepartamento: id } });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'desactivar',
        entidad: 'departamento',
        idEntidad: id,
        valorAnterior: { nombre: anterior.nombre },
        descripcion: `Eliminar departamento ${anterior.nombre}`,
      });
    } catch (error) {
      if (esError(error, 'P2003')) {
        throw new ConflictException(`No se puede eliminar: tiene cargos. Puedes desactivarlo`);
      }
      if (esError(error, 'P2025')) {
        throw new NotFoundException('El departamento no existe');
      }
      throw error;
    }
  }

  // --- Cargos ---

  async crearCargo(datos: CargoDatos): Promise<CargoRespuesta> {
    await this.asegurarDepartamentoActivo(datos.idDepartamento);
    await this.asegurarNombreLibre('cargo', datos.nombre);

    try {
      const creado = await this.prisma.cargo.create({
        data: datos,
        select: SELECCION_CARGO,
      });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'crear',
        entidad: 'cargo',
        idEntidad: creado.idCargo,
        valorNuevo: datos,
        descripcion: `Crear cargo ${datos.nombre}`,
      });

      return aCargo(creado);
    } catch (error) {
      // Dos peticiones al mismo tiempo: la base de datos tiene la última palabra
      if (esError(error, 'P2002')) throw nombreRepetido('cargo');
      throw error;
    }
  }

  async editarCargo(id: number, datos: CargoDatos): Promise<CargoRespuesta> {
    const anterior = await this.leerCargo(id);

    const cambios = (['nombre', 'idDepartamento'] as const).filter((c) => datos[c] !== anterior[c]);
    if (cambios.length === 0) {
      return aCargo(anterior);
    }

    if (cambios.includes('idDepartamento')) {
      await this.asegurarDepartamentoActivo(datos.idDepartamento);
    }
    if (cambios.includes('nombre')) {
      await this.asegurarNombreLibre('cargo', datos.nombre, id);
    }

    try {
      const actualizado = await this.prisma.cargo.update({
        where: { idCargo: id },
        data: datos,
        select: SELECCION_CARGO,
      });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'actualizar',
        entidad: 'cargo',
        idEntidad: id,
        valorAnterior: Object.fromEntries(cambios.map((c) => [c, anterior[c]])),
        valorNuevo: Object.fromEntries(cambios.map((c) => [c, datos[c]])),
        descripcion: `Editar cargo ${datos.nombre}`,
      });

      return aCargo(actualizado);
    } catch (error) {
      // Dos peticiones al mismo tiempo: la base de datos tiene la última palabra
      if (esError(error, 'P2002')) throw nombreRepetido('cargo');
      throw error;
    }
  }

  async cambiarEstadoCargo(id: number, estado: EstadoOrganizacion): Promise<CargoRespuesta> {
    const anterior = await this.leerCargo(id);

    if (anterior.estado === estado) {
      return aCargo(anterior);
    }

    if (estado === 'activo') {
      const departamento = await this.prisma.departamento.findUniqueOrThrow({
        where: { idDepartamento: anterior.idDepartamento },
        select: { nombre: true, estado: true },
      });

      if (departamento.estado === 'inactivo') {
        throw new ConflictException(
          `Su departamento ${departamento.nombre} está inactivo: actívalo primero`,
        );
      }
    }

    const actualizado = await this.prisma.cargo.update({
      where: { idCargo: id },
      data: { estado },
      select: SELECCION_CARGO,
    });

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: estado === 'activo' ? 'activar' : 'desactivar',
      entidad: 'cargo',
      idEntidad: id,
      valorAnterior: { estado: anterior.estado },
      valorNuevo: { estado },
      descripcion: `${estado === 'activo' ? 'Activar' : 'Desactivar'} cargo ${anterior.nombre}`,
    });

    return aCargo(actualizado);
  }

  async eliminarCargo(id: number): Promise<void> {
    const anterior = await this.leerCargo(id);

    if (anterior._count.usuarios > 0) {
      throw new ConflictException(
        `No se puede eliminar: lo tienen ${plural(anterior._count.usuarios, 'trabajador', 'trabajadores')}. Puedes desactivarlo`,
      );
    }

    try {
      await this.prisma.cargo.delete({ where: { idCargo: id } });

      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'desactivar',
        entidad: 'cargo',
        idEntidad: id,
        valorAnterior: { nombre: anterior.nombre },
        descripcion: `Eliminar cargo ${anterior.nombre}`,
      });
    } catch (error) {
      if (esError(error, 'P2003')) {
        throw new ConflictException(
          `No se puede eliminar: lo tienen trabajadores. Puedes desactivarlo`,
        );
      }
      if (esError(error, 'P2025')) {
        throw new NotFoundException('El cargo no existe');
      }
      throw error;
    }
  }
}
