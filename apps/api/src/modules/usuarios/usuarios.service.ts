import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CodigoPermiso,
  type ConsultaUsuarios,
  type EstadoUsuario,
  type ListaUsuarios,
  type OpcionesUsuarios,
  type PersonalEdicion,
  ROL_SIN_BASE_NI_CARGO,
  type UsuarioEdicion,
  type UsuarioNuevo,
  type UsuarioRespuesta,
} from '@smo/shared';

import { aFechaSql, deFechaSql } from '../../common/fechas.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import type { UsuarioPeticion } from '../auth/auth.types.js';
import { ContrasenasService } from '../auth/contrasenas.service.js';
import { calcularPermisosEfectivos, rolDe } from '../auth/permisos.js';

const MODULO = 'usuarios';

/** Cargo y departamento que se asignan al médico (no los elige: atiende a todas las bases). */
const CARGO_MEDICO = 'Médico ocupacional';
const DEPARTAMENTO_MEDICO = 'Seguridad y Salud Ocupacional';
const ENTIDAD = 'usuario';

/** Solo los usuarios del sistema: el personal (pacientes) no tiene nombre de usuario. */
const DEL_SISTEMA = { nombreUsuario: { not: null } } satisfies Prisma.UsuarioWhereInput;
const DEL_PERSONAL = { nombreUsuario: null } satisfies Prisma.UsuarioWhereInput;

/** Cómo se nombra a alguien en la auditoría: su usuario o, si es del personal, su nombre. */
const nombreEnAuditoria = (u: {
  nombreUsuario: string | null;
  nombres: string;
  apellidos: string;
}) => u.nombreUsuario ?? `${u.nombres} ${u.apellidos}`;

/** Lo que se lee de un usuario. Nunca el hash de la contraseña ni el secreto TOTP. */
const SELECCION_USUARIO = {
  idUsuario: true,
  cedula: true,
  nombres: true,
  apellidos: true,
  sexo: true,
  fechaNacimiento: true,
  correo: true,
  nombreUsuario: true,
  codigoMedico: true,
  estado: true,
  bloqueadoHasta: true,
  ultimoAcceso: true,
  creadoEn: true,
  rol: {
    select: {
      codigo: true,
      nombre: true,
      permisos: { select: { permiso: { select: { codigo: true } } } },
    },
  },
  base: { select: { idBase: true, nombre: true } },
  cargo: { select: { idCargo: true, nombre: true } },
  permisosExtra: { select: { permiso: { select: { codigo: true } } } },
} satisfies Prisma.UsuarioSelect;

type UsuarioLeido = Prisma.UsuarioGetPayload<{ select: typeof SELECCION_USUARIO }>;

/** Campos editables, en la forma en que se comparan y se auditan. */
type Editables = Omit<UsuarioEdicion, never>;

const permisosDelRol = (u: UsuarioLeido) =>
  calcularPermisosEfectivos(u.rol?.permisos.map((rp) => rp.permiso.codigo) ?? [], []);

const permisosExtraDe = (u: UsuarioLeido) =>
  calcularPermisosEfectivos(
    [],
    u.permisosExtra.map((up) => up.permiso.codigo),
  );

function aRespuesta(u: UsuarioLeido, ahora = new Date()): UsuarioRespuesta {
  const rol = rolDe(u);
  return {
    id: u.idUsuario,
    cedula: u.cedula,
    nombres: u.nombres,
    apellidos: u.apellidos,
    sexo: u.sexo,
    fechaNacimiento: deFechaSql(u.fechaNacimiento),
    correo: u.correo,
    nombreUsuario: u.nombreUsuario,
    rol: rol ? { codigo: rol, nombre: u.rol?.nombre ?? rol } : null,
    base: { id: u.base.idBase, nombre: u.base.nombre },
    cargo: { id: u.cargo.idCargo, nombre: u.cargo.nombre },
    codigoMedico: u.codigoMedico,
    estado: u.estado,
    bloqueado: u.bloqueadoHasta !== null && u.bloqueadoHasta > ahora,
    ultimoAcceso: u.ultimoAcceso?.toISOString() ?? null,
    permisosRol: permisosDelRol(u),
    permisosExtra: permisosExtraDe(u),
    creadoEn: u.creadoEn.toISOString(),
  };
}

/** Los campos editables tal como están guardados, para compararlos con lo que llega. */
function editablesDe(u: UsuarioLeido): Editables {
  const sinBaseNiCargo = rolDe(u) === ROL_SIN_BASE_NI_CARGO;
  return {
    cedula: u.cedula,
    nombres: u.nombres,
    apellidos: u.apellidos,
    sexo: u.sexo,
    fechaNacimiento: deFechaSql(u.fechaNacimiento),
    correo: u.correo,
    nombreUsuario: u.nombreUsuario ?? '',
    // Un rol fuera de los del sistema nunca coincide: obliga a guardar uno válido
    rol: rolDe(u) ?? ('' as Editables['rol']),
    // El médico no elige base ni cargo: se comparan como null, igual que llegan del formulario
    idBase: sinBaseNiCargo ? null : u.base.idBase,
    idCargo: sinBaseNiCargo ? null : u.cargo.idCargo,
    codigoMedico: u.codigoMedico,
  };
}

/** Busca por palabras: cada una debe aparecer en la cédula, los nombres, apellidos o usuario. */
function filtroBusqueda(q: string | undefined): Prisma.UsuarioWhereInput[] {
  if (!q) return [];
  return q
    .split(/\s+/)
    .filter(Boolean)
    .map((palabra) => ({
      OR: [
        { cedula: { contains: palabra } },
        { nombres: { contains: palabra } },
        { apellidos: { contains: palabra } },
        { nombreUsuario: { contains: palabra } },
      ],
    }));
}

const esConflictoUnico = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

@Injectable()
export class UsuariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contrasenas: ContrasenasService,
    private readonly auditoria: AuditoriaService,
  ) {}

  // ------------------------------------------------------------ consultas

  async opciones(): Promise<OpcionesUsuarios> {
    const [roles, bases, cargos, permisos] = await Promise.all([
      this.prisma.rol.findMany({
        select: {
          codigo: true,
          nombre: true,
          descripcion: true,
          permisos: { select: { permiso: { select: { codigo: true } } } },
        },
        orderBy: { idRol: 'asc' },
      }),
      this.prisma.base.findMany({
        select: { idBase: true, nombre: true },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.cargo.findMany({
        where: { estado: 'activo' },
        select: { idCargo: true, nombre: true },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.permiso.findMany({
        select: { codigo: true, nombre: true, descripcion: true },
        orderBy: { idPermiso: 'asc' },
      }),
    ]);

    return {
      roles: roles.flatMap((r) => {
        const codigo = rolDe({ rol: r });
        return codigo
          ? [
              {
                codigo,
                nombre: r.nombre,
                descripcion: r.descripcion,
                permisos: calcularPermisosEfectivos(
                  r.permisos.map((rp) => rp.permiso.codigo),
                  [],
                ),
              },
            ]
          : [];
      }),
      bases: bases.map((b) => ({ id: b.idBase, nombre: b.nombre })),
      cargos: cargos.map((c) => ({ id: c.idCargo, nombre: c.nombre })),
      permisos: permisos.flatMap((p) => {
        const [codigo] = calcularPermisosEfectivos([p.codigo], []);
        return codigo ? [{ codigo, nombre: p.nombre, descripcion: p.descripcion }] : [];
      }),
    };
  }

  async listar(consulta: ConsultaUsuarios): Promise<ListaUsuarios> {
    const { q, rol, tipo, estado, pagina, tamano } = consulta;
    const where: Prisma.UsuarioWhereInput = {
      AND: [
        ...(tipo === 'sistema' ? [DEL_SISTEMA] : tipo === 'personal' ? [DEL_PERSONAL] : []),
        ...(rol ? [{ rol: { codigo: rol } }] : []),
        ...(estado ? [{ estado }] : []),
        ...filtroBusqueda(q),
      ],
    };
    const ahora = new Date();

    const [total, usuarios, todos, conAcceso, activos, bloqueados] = await this.prisma.$transaction(
      [
        this.prisma.usuario.count({ where }),
        this.prisma.usuario.findMany({
          where,
          select: SELECCION_USUARIO,
          orderBy: [{ apellidos: 'asc' }, { nombres: 'asc' }, { idUsuario: 'asc' }],
          skip: (pagina - 1) * tamano,
          take: tamano,
        }),
        this.prisma.usuario.count(),
        this.prisma.usuario.count({ where: DEL_SISTEMA }),
        this.prisma.usuario.count({ where: { estado: 'activo' } }),
        this.prisma.usuario.count({ where: { ...DEL_SISTEMA, bloqueadoHasta: { gt: ahora } } }),
      ],
    );

    return {
      pagina,
      tamano,
      total,
      usuarios: usuarios.map((u) => aRespuesta(u, ahora)),
      resumen: { total: todos, conAcceso, activos, bloqueados },
    };
  }

  async detalle(id: number): Promise<UsuarioRespuesta> {
    return aRespuesta(await this.leer(id, 'todos'));
  }

  // ------------------------------------------------------------ escritura

  async crear(datos: UsuarioNuevo): Promise<UsuarioRespuesta> {
    await this.asegurarUnicos(datos);
    const organizacion = await this.organizacionDe(datos, true);
    const idRol = await this.idRol(datos.rol);
    const {
      contrasena,
      rol: _rol,
      fechaNacimiento,
      idBase: _base,
      idCargo: _cargo,
      ...resto
    } = datos;

    let creado: UsuarioLeido;
    try {
      creado = await this.prisma.usuario.create({
        data: {
          ...resto,
          ...organizacion,
          idRol,
          fechaNacimiento: aFechaSql(fechaNacimiento),
          contrasenaHash: await this.contrasenas.hash(contrasena),
        },
        select: SELECCION_USUARIO,
      });
    } catch (error) {
      // Dos altas iguales al mismo tiempo: la base de datos tiene la última palabra
      if (esConflictoUnico(error))
        throw new ConflictException('Ya existe un usuario con esos datos');
      throw error;
    }

    const { contrasena: _c, ...auditable } = datos;
    await this.auditoria.registrar({
      accion: 'crear',
      modulo: MODULO,
      entidad: ENTIDAD,
      idEntidad: creado.idUsuario,
      descripcion: `Crear usuario ${datos.nombreUsuario} (${datos.rol})`,
      valorNuevo: auditable,
    });
    return aRespuesta(creado);
  }

  async actualizar(
    id: number,
    datos: UsuarioEdicion,
    actual: UsuarioPeticion,
  ): Promise<UsuarioRespuesta> {
    const anterior = await this.leer(id);
    const guardados = editablesDe(anterior);
    const cambiados = (Object.keys(datos) as (keyof Editables)[]).filter(
      (campo) => datos[campo] !== guardados[campo],
    );

    // Sin cambios: no se escribe nada ni se registra en la auditoría
    if (cambiados.length === 0) return aRespuesta(anterior);

    const cambiaRol = cambiados.includes('rol');
    if (cambiaRol && id === actual.idUsuario) {
      throw new ConflictException('No puedes cambiar tu propio rol');
    }
    if (cambiaRol && guardados.rol === 'administrador' && anterior.estado === 'activo') {
      await this.asegurarOtroAdministrador(id);
    }
    await this.asegurarUnicos(datos, id);
    const organizacion =
      cambiados.includes('idBase') || cambiados.includes('idCargo')
        ? await this.organizacionDe(datos, cambiados.includes('idCargo'))
        : {};

    const { rol, fechaNacimiento, idBase: _base, idCargo: _cargo, ...resto } = datos;
    const idRol = cambiaRol ? await this.idRol(rol) : undefined;
    let actualizado: UsuarioLeido;
    try {
      actualizado = await this.prisma.$transaction(async (tx) => {
        const guardado = await tx.usuario.update({
          where: { idUsuario: id },
          data: {
            ...resto,
            ...organizacion,
            fechaNacimiento: aFechaSql(fechaNacimiento),
            ...(idRol !== undefined && { idRol }),
          },
          select: SELECCION_USUARIO,
        });
        // Con otro rol cambia toda la interfaz: que vuelva a iniciar sesión
        if (cambiaRol) await this.cerrarSesiones(tx, id);
        return guardado;
      });
    } catch (error) {
      if (esConflictoUnico(error))
        throw new ConflictException('Ya existe un usuario con esos datos');
      throw error;
    }

    await this.auditoria.registrar({
      accion: 'actualizar',
      modulo: MODULO,
      entidad: ENTIDAD,
      idEntidad: id,
      descripcion: `Editar usuario ${datos.nombreUsuario}`,
      valorAnterior: Object.fromEntries(cambiados.map((c) => [c, guardados[c]])),
      valorNuevo: Object.fromEntries(cambiados.map((c) => [c, datos[c]])),
    });
    return aRespuesta(actualizado);
  }

  /** Datos de alguien del personal (no inicia sesión): sin usuario, rol ni contraseña. */
  async actualizarPersonal(id: number, datos: PersonalEdicion): Promise<UsuarioRespuesta> {
    const anterior = await this.leer(id, 'personal');
    const guardados: PersonalEdicion = {
      cedula: anterior.cedula,
      nombres: anterior.nombres,
      apellidos: anterior.apellidos,
      sexo: anterior.sexo,
      fechaNacimiento: deFechaSql(anterior.fechaNacimiento),
      correo: anterior.correo,
      idBase: anterior.base.idBase,
      idCargo: anterior.cargo.idCargo,
    };
    const cambiados = (Object.keys(datos) as (keyof PersonalEdicion)[]).filter(
      (campo) => datos[campo] !== guardados[campo],
    );
    if (cambiados.length === 0) return aRespuesta(anterior);

    await this.asegurarUnicos({ ...datos, nombreUsuario: null }, id);
    if (cambiados.includes('idBase') || cambiados.includes('idCargo')) {
      await this.asegurarOrganizacion(datos.idBase, datos.idCargo, cambiados.includes('idCargo'));
    }

    const { fechaNacimiento, ...resto } = datos;
    let actualizado: UsuarioLeido;
    try {
      actualizado = await this.prisma.usuario.update({
        where: { idUsuario: id },
        data: { ...resto, fechaNacimiento: aFechaSql(fechaNacimiento) },
        select: SELECCION_USUARIO,
      });
    } catch (error) {
      if (esConflictoUnico(error))
        throw new ConflictException('Ya existe una persona con esos datos');
      throw error;
    }

    await this.auditoria.registrar({
      accion: 'actualizar',
      modulo: MODULO,
      entidad: ENTIDAD,
      idEntidad: id,
      descripcion: `Editar datos de ${datos.nombres} ${datos.apellidos} (personal)`,
      valorAnterior: Object.fromEntries(cambiados.map((c) => [c, guardados[c]])),
      valorNuevo: Object.fromEntries(cambiados.map((c) => [c, datos[c]])),
    });
    return aRespuesta(actualizado);
  }

  async cambiarEstado(
    id: number,
    estado: EstadoUsuario,
    actual: UsuarioPeticion,
  ): Promise<UsuarioRespuesta> {
    const anterior = await this.leer(id, 'todos');
    if (anterior.estado === estado) return aRespuesta(anterior);

    if (estado === 'inactivo') {
      if (id === actual.idUsuario) {
        throw new ConflictException('No puedes desactivar tu propia cuenta');
      }
      if (rolDe(anterior) === 'administrador') await this.asegurarOtroAdministrador(id);
    }

    const actualizado = await this.prisma.$transaction(async (tx) => {
      const guardado = await tx.usuario.update({
        where: { idUsuario: id },
        data: { estado },
        select: SELECCION_USUARIO,
      });
      if (estado === 'inactivo') await this.cerrarSesiones(tx, id);
      return guardado;
    });

    await this.auditoria.registrar({
      accion: estado === 'activo' ? 'activar' : 'desactivar',
      modulo: MODULO,
      entidad: ENTIDAD,
      idEntidad: id,
      descripcion: `${estado === 'activo' ? 'Activar' : 'Desactivar'} usuario ${nombreEnAuditoria(anterior)}`,
      valorAnterior: { estado: anterior.estado },
      valorNuevo: { estado },
    });
    return aRespuesta(actualizado);
  }

  /** Nueva contraseña: desbloquea la cuenta y cierra sus sesiones (menos la de quien la cambia). */
  async restablecerContrasena(
    id: number,
    contrasena: string,
    actual: UsuarioPeticion,
  ): Promise<void> {
    const usuario = await this.leer(id);
    const contrasenaHash = await this.contrasenas.hash(contrasena);

    await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { idUsuario: id },
        data: { contrasenaHash, intentosFallidos: 0, bloqueadoHasta: null },
      });
      await this.cerrarSesiones(tx, id, id === actual.idUsuario ? actual.idSesion : undefined);
    });

    // Nunca se guarda la contraseña: solo que se restableció
    await this.auditoria.registrar({
      accion: 'actualizar',
      modulo: MODULO,
      entidad: ENTIDAD,
      idEntidad: id,
      descripcion: `Restablecer contraseña de ${usuario.nombreUsuario}`,
    });
  }

  /** Deja al usuario con exactamente estos permisos extra (los de su rol no se guardan aparte). */
  async guardarPermisos(
    id: number,
    permisos: CodigoPermiso[],
    actual: UsuarioPeticion,
  ): Promise<UsuarioRespuesta> {
    const usuario = await this.leer(id);
    const delRol = new Set(permisosDelRol(usuario));
    const deseados = new Set(permisos.filter((p) => !delRol.has(p)));
    const actuales = new Set(permisosExtraDe(usuario));

    const otorgar = [...deseados].filter((p) => !actuales.has(p));
    const quitar = [...actuales].filter((p) => !deseados.has(p));
    if (otorgar.length === 0 && quitar.length === 0) return aRespuesta(usuario);

    if (id === actual.idUsuario && quitar.includes('usuarios')) {
      throw new ConflictException('No puedes quitarte el permiso de gestionar usuarios');
    }

    const ids = new Map(
      (
        await this.prisma.permiso.findMany({
          where: { codigo: { in: [...otorgar, ...quitar] } },
          select: { idPermiso: true, codigo: true },
        })
      ).map((p) => [p.codigo, p.idPermiso]),
    );
    const idDe = (codigo: CodigoPermiso) => {
      const idPermiso = ids.get(codigo);
      if (idPermiso === undefined) throw new BadRequestException(`El permiso ${codigo} no existe`);
      return idPermiso;
    };

    const actualizado = await this.prisma.$transaction(async (tx) => {
      if (quitar.length > 0) {
        await tx.usuarioPermiso.deleteMany({
          where: { idUsuario: id, idPermiso: { in: quitar.map(idDe) } },
        });
      }
      if (otorgar.length > 0) {
        await tx.usuarioPermiso.createMany({
          data: otorgar.map((codigo) => ({
            idUsuario: id,
            idPermiso: idDe(codigo),
            idUsuarioOtorga: actual.idUsuario,
          })),
        });
      }
      return tx.usuario.findUniqueOrThrow({ where: { idUsuario: id }, select: SELECCION_USUARIO });
    });

    for (const [accion, codigos] of [
      ['otorgar_permiso', otorgar],
      ['quitar_permiso', quitar],
    ] as const) {
      for (const codigo of codigos) {
        await this.auditoria.registrar({
          accion,
          modulo: MODULO,
          entidad: ENTIDAD,
          idEntidad: id,
          descripcion: `${accion === 'otorgar_permiso' ? 'Otorgar' : 'Quitar'} permiso ${codigo} a ${usuario.nombreUsuario}`,
          ...(accion === 'otorgar_permiso'
            ? { valorNuevo: { permiso: codigo } }
            : { valorAnterior: { permiso: codigo } }),
        });
      }
    }
    return aRespuesta(actualizado);
  }

  // ------------------------------------------------------------ apoyo

  /** Por defecto solo usuarios del sistema: contraseña, permisos y rol no aplican al personal. */
  private async leer(
    id: number,
    tipo: 'sistema' | 'personal' | 'todos' = 'sistema',
  ): Promise<UsuarioLeido> {
    const usuario = await this.prisma.usuario.findFirst({
      where: {
        idUsuario: id,
        ...(tipo === 'sistema' && DEL_SISTEMA),
        ...(tipo === 'personal' && DEL_PERSONAL),
      },
      select: SELECCION_USUARIO,
    });
    if (!usuario) {
      throw new NotFoundException(
        tipo === 'personal'
          ? 'La persona no existe o tiene acceso al sistema'
          : 'El usuario no existe',
      );
    }
    return usuario;
  }

  private async idRol(codigo: string): Promise<number> {
    const rol = await this.prisma.rol.findUnique({ where: { codigo }, select: { idRol: true } });
    if (!rol) throw new BadRequestException('El rol no existe');
    return rol.idRol;
  }

  /** 409 con el campo repetido; la cédula de un paciente tiene su propio mensaje. */
  private async asegurarUnicos(
    datos: Pick<UsuarioEdicion, 'cedula' | 'correo'> & { nombreUsuario: string | null },
    idExcluido?: number,
  ): Promise<void> {
    const existentes = await this.prisma.usuario.findMany({
      where: {
        OR: [
          { cedula: datos.cedula },
          ...(datos.nombreUsuario ? [{ nombreUsuario: datos.nombreUsuario }] : []),
          ...(datos.correo ? [{ correo: datos.correo }] : []),
        ],
        ...(idExcluido !== undefined && { NOT: { idUsuario: idExcluido } }),
      },
      select: { cedula: true, correo: true, nombreUsuario: true },
    });

    const errores: { campo: string; mensaje: string }[] = [];
    const conCedula = existentes.find((u) => u.cedula === datos.cedula);
    if (conCedula) {
      errores.push({
        campo: 'cedula',
        mensaje:
          conCedula.nombreUsuario === null && datos.nombreUsuario !== null
            ? 'Esa cédula es de un paciente registrado; todavía no se puede darle acceso al sistema'
            : 'Ya existe una persona con esa cédula',
      });
    }
    if (datos.nombreUsuario && existentes.some((u) => u.nombreUsuario === datos.nombreUsuario)) {
      errores.push({ campo: 'nombreUsuario', mensaje: 'Ese nombre de usuario ya está en uso' });
    }
    if (
      datos.correo &&
      existentes.some((u) => u.correo?.toLowerCase() === datos.correo?.toLowerCase())
    ) {
      errores.push({ campo: 'correo', mensaje: 'Ya existe una persona con ese correo' });
    }
    if (errores.length > 0) {
      throw new ConflictException({ message: errores.map((e) => e.mensaje).join('. '), errores });
    }
  }

  /**
   * Base y cargo que se guardan. El médico no los elige (llegan en null): se le pone el cargo
   * «Médico ocupacional» (se crea si no existe) y la primera base, porque la tabla exige una.
   */
  private async organizacionDe(
    datos: Pick<UsuarioEdicion, 'idBase' | 'idCargo'>,
    validarCargo: boolean,
  ): Promise<{ idBase: number; idCargo: number }> {
    if (datos.idBase !== null && datos.idCargo !== null) {
      await this.asegurarOrganizacion(datos.idBase, datos.idCargo, validarCargo);
      return { idBase: datos.idBase, idCargo: datos.idCargo };
    }
    const base = await this.prisma.base.findFirst({
      select: { idBase: true },
      orderBy: { idBase: 'asc' },
    });
    if (!base) throw new BadRequestException('No hay bases registradas');
    const existente = await this.prisma.cargo.findUnique({
      where: { nombre: CARGO_MEDICO },
      select: { idCargo: true },
    });
    if (existente) return { idBase: base.idBase, idCargo: existente.idCargo };
    const departamento = await this.prisma.departamento.upsert({
      where: { nombre: DEPARTAMENTO_MEDICO },
      update: {},
      create: { nombre: DEPARTAMENTO_MEDICO },
      select: { idDepartamento: true },
    });
    const cargo = await this.prisma.cargo.upsert({
      where: { nombre: CARGO_MEDICO },
      update: {},
      create: { nombre: CARGO_MEDICO, idDepartamento: departamento.idDepartamento },
      select: { idCargo: true },
    });
    return { idBase: base.idBase, idCargo: cargo.idCargo };
  }

  /** La base debe existir; el cargo, existir y estar activo (si se está eligiendo). */
  private async asegurarOrganizacion(
    idBase: number,
    idCargo: number,
    validarCargo: boolean,
  ): Promise<void> {
    const [base, cargo] = await Promise.all([
      this.prisma.base.findUnique({ where: { idBase }, select: { idBase: true } }),
      validarCargo
        ? this.prisma.cargo.findFirst({
            where: { idCargo, estado: 'activo' },
            select: { idCargo: true },
          })
        : Promise.resolve({ idCargo }),
    ]);
    const errores = [
      ...(base ? [] : [{ campo: 'idBase', mensaje: 'La base no existe' }]),
      ...(cargo ? [] : [{ campo: 'idCargo', mensaje: 'El cargo no existe o está inactivo' }]),
    ];
    if (errores.length > 0) {
      throw new BadRequestException({
        message: errores.map((e) => e.mensaje).join('. '),
        errores,
      });
    }
  }

  /** Siempre debe quedar al menos un administrador activo además de `idExcluido`. */
  private async asegurarOtroAdministrador(idExcluido: number): Promise<void> {
    const otros = await this.prisma.usuario.count({
      where: {
        ...DEL_SISTEMA,
        idUsuario: { not: idExcluido },
        estado: 'activo',
        rol: { codigo: 'administrador' },
      },
    });
    if (otros === 0) {
      throw new ConflictException('Debe quedar al menos un administrador activo');
    }
  }

  /** Cierra las sesiones abiertas del usuario (motivo «revocada»), salvo `excepto`. */
  private cerrarSesiones(tx: Prisma.TransactionClient, idUsuario: number, excepto?: bigint) {
    return tx.sesion.updateMany({
      where: {
        idUsuario,
        fin: null,
        ...(excepto !== undefined && { idSesion: { not: excepto } }),
      },
      data: { fin: new Date(), motivoCierre: 'revocada', tokenRenovacionHash: null },
    });
  }
}
