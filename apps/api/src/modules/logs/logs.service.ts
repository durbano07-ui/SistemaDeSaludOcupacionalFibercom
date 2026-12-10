import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type AccesosFallidos,
  ACCIONES_FALLIDAS,
  type ConsultaAccesosFallidos,
  type ConsultaAuditoria,
  type ConsultaSesiones,
  type DetalleAuditoria,
  type FiltrosAuditoria,
  instanteDeHoraLocal,
  type ListaAuditoria,
  type ListaSesiones,
  MAXIMO_EXPORTACION_LOGS,
  type OpcionesLogs,
  type RegistroAuditoria,
  type SesionRespuesta,
  sumarDias,
} from '@smo/shared';

import { normalizarIp } from '../../common/contexto/contexto-peticion.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import { excelAuditoria } from './logs-excel.js';

const MODULO = 'logs';
/** Una sesión abierta con actividad en este lapso cuenta como "activa ahora". */
const ACTIVA_MS = 15 * 60_000;

const SELECCION_PERSONA = {
  idUsuario: true,
  nombres: true,
  apellidos: true,
  nombreUsuario: true,
} satisfies Prisma.UsuarioSelect;

type Persona = Prisma.UsuarioGetPayload<{ select: typeof SELECCION_PERSONA }>;

const aPersona = (u: Persona) => ({
  id: u.idUsuario,
  nombre: `${u.apellidos} ${u.nombres}`,
  nombreUsuario: u.nombreUsuario,
});

/** Lo que se lee de cada registro de la lista: sin los valores (pueden ser grandes). */
const SELECCION_REGISTRO = {
  idAuditoria: true,
  fecha: true,
  usuarioIntentado: true,
  accion: true,
  modulo: true,
  entidad: true,
  idEntidad: true,
  descripcion: true,
  ip: true,
  idSesion: true,
  usuario: { select: SELECCION_PERSONA },
  paciente: { select: { idUsuario: true, nombres: true, apellidos: true, cedula: true } },
} satisfies Prisma.AuditoriaSelect;

type Registro = Prisma.AuditoriaGetPayload<{ select: typeof SELECCION_REGISTRO }>;

function aRegistro(r: Registro, tieneCambios: boolean): RegistroAuditoria {
  return {
    id: r.idAuditoria.toString(),
    fecha: r.fecha.toISOString(),
    usuario: r.usuario ? aPersona(r.usuario) : null,
    usuarioIntentado: r.usuarioIntentado,
    accion: r.accion,
    modulo: r.modulo,
    entidad: r.entidad,
    idEntidad: r.idEntidad,
    paciente: r.paciente
      ? {
          id: r.paciente.idUsuario,
          nombre: `${r.paciente.apellidos} ${r.paciente.nombres}`,
          cedula: r.paciente.cedula,
        }
      : null,
    descripcion: r.descripcion,
    // Los registros anteriores pueden traer el prefijo ::ffff: (la auditoría no se corrige)
    ip: normalizarIp(r.ip),
    idSesion: r.idSesion?.toString() ?? null,
    tieneCambios,
  };
}

/** El JSON guardado; si no se puede leer, el texto tal cual. */
function leerJson(valor: string | null): unknown {
  if (valor === null) return null;
  try {
    return JSON.parse(valor) as unknown;
  } catch {
    return valor;
  }
}

/** Instante UTC en que empieza un día de Ecuador. */
const inicioDia = (dia: string) => instanteDeHoraLocal(`${dia}T00:00`);

/** Condición de fecha para un rango de días de Ecuador (ambos incluidos). */
function enRango(f: { desde?: string; hasta?: string }): Prisma.AuditoriaWhereInput[] {
  return [
    ...(f.desde ? [{ fecha: { gte: inicioDia(f.desde) } }] : []),
    ...(f.hasta ? [{ fecha: { lt: inicioDia(sumarDias(f.hasta, 1)) } }] : []),
  ];
}

/** Estado de una sesión: abierta si no se cerró y todavía se puede renovar. */
function estadoSesion(s: { fin: Date | null; renovacionExpira: Date | null }, ahora: Date) {
  if (s.fin) return 'cerrada' as const;
  return s.renovacionExpira && s.renovacionExpira > ahora
    ? ('abierta' as const)
    : ('vencida' as const);
}

/**
 * Logs del administrador: auditoría, sesiones y accesos fallidos. Solo lectura; consultarlos no
 * se audita (sí la exportación).
 */
@Injectable()
export class LogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async opciones(): Promise<OpcionesLogs> {
    const [usuarios, modulos] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { nombreUsuario: { not: null } },
        select: SELECCION_PERSONA,
        orderBy: [{ apellidos: 'asc' }, { nombres: 'asc' }],
      }),
      // GROUP BY en la base (distinct de Prisma traería todas las filas)
      this.prisma.auditoria.groupBy({ by: ['modulo'], orderBy: { modulo: 'asc' } }),
    ]);
    return { usuarios: usuarios.map(aPersona), modulos: modulos.map((m) => m.modulo) };
  }

  // ------------------------------------------------------------ auditoría

  private dondeAuditoria(f: FiltrosAuditoria): Prisma.AuditoriaWhereInput {
    const q = f.q;
    return {
      AND: [
        ...enRango(f),
        ...(f.idUsuario ? [{ idUsuario: f.idUsuario }] : []),
        ...(f.accion?.length ? [{ accion: { in: f.accion } }] : []),
        ...(f.modulo ? [{ modulo: f.modulo }] : []),
        ...(q
          ? [
              {
                OR: [
                  { descripcion: { contains: q } },
                  { ip: { contains: q } },
                  { usuarioIntentado: { contains: q } },
                  { entidad: { contains: q } },
                  { idEntidad: { contains: q } },
                  { usuario: { is: { nombreUsuario: { contains: q } } } },
                  { paciente: { is: { cedula: { contains: q } } } },
                ],
              },
            ]
          : []),
      ],
    };
  }

  /** Ids (de los dados) que guardaron un valor anterior o nuevo, sin leer los valores. */
  private async conCambios(ids: bigint[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const filas = await this.prisma.$queryRaw<{ id: bigint }[]>`
      SELECT id_auditoria AS id FROM auditoria
      WHERE id_auditoria IN (${Prisma.join(ids)})
        AND (valor_anterior IS NOT NULL OR valor_nuevo IS NOT NULL)`;
    return new Set(filas.map((f) => f.id.toString()));
  }

  async auditoriaLista(consulta: ConsultaAuditoria): Promise<ListaAuditoria> {
    const { pagina, tamano, ...filtros } = consulta;
    const where = this.dondeAuditoria(filtros);
    const [total, filas] = await this.prisma.$transaction([
      this.prisma.auditoria.count({ where }),
      this.prisma.auditoria.findMany({
        where,
        select: SELECCION_REGISTRO,
        orderBy: [{ fecha: 'desc' }, { idAuditoria: 'desc' }],
        skip: (pagina - 1) * tamano,
        take: tamano,
      }),
    ]);
    const cambios = await this.conCambios(filas.map((f) => f.idAuditoria));
    return {
      pagina,
      tamano,
      total,
      registros: filas.map((f) => aRegistro(f, cambios.has(f.idAuditoria.toString()))),
    };
  }

  async auditoriaDetalle(id: bigint): Promise<DetalleAuditoria> {
    const fila = await this.prisma.auditoria.findUnique({
      where: { idAuditoria: id },
      select: {
        ...SELECCION_REGISTRO,
        valorAnterior: true,
        valorNuevo: true,
        sesion: { select: { agenteUsuario: true } },
      },
    });
    if (!fila) throw new NotFoundException('El registro no existe');
    const valorAnterior = leerJson(fila.valorAnterior);
    const valorNuevo = leerJson(fila.valorNuevo);
    return {
      ...aRegistro(fila, valorAnterior !== null || valorNuevo !== null),
      valorAnterior,
      valorNuevo,
      agenteUsuario: fila.sesion?.agenteUsuario ?? null,
    };
  }

  /** Excel con la auditoría filtrada (hasta MAXIMO_EXPORTACION_LOGS filas). Queda auditado. */
  async exportar(filtros: FiltrosAuditoria, idUsuario: number) {
    const where = this.dondeAuditoria(filtros);
    const [total, filas, responsable] = await Promise.all([
      this.prisma.auditoria.count({ where }),
      this.prisma.auditoria.findMany({
        where,
        select: SELECCION_REGISTRO,
        orderBy: [{ fecha: 'desc' }, { idAuditoria: 'desc' }],
        take: MAXIMO_EXPORTACION_LOGS,
      }),
      this.prisma.usuario.findUnique({ where: { idUsuario }, select: SELECCION_PERSONA }),
    ]);
    const nombresUsuario = filtros.idUsuario
      ? await this.prisma.usuario.findUnique({
          where: { idUsuario: filtros.idUsuario },
          select: SELECCION_PERSONA,
        })
      : null;

    const archivo = await excelAuditoria({
      registros: filas.map((f) => aRegistro(f, false)),
      total,
      filtros,
      usuarioFiltrado: nombresUsuario ? aPersona(nombresUsuario).nombre : undefined,
      responsable: responsable ? aPersona(responsable).nombre : 'el sistema',
    });
    await this.auditoria.registrar({
      accion: 'exportar',
      modulo: MODULO,
      entidad: 'auditoria',
      descripcion: `Exportar la auditoría a Excel (${filas.length} de ${total} registros)`,
      valorNuevo: { filtros, archivo: archivo.nombre, registros: filas.length },
    });
    return archivo;
  }

  // ------------------------------------------------------------ sesiones

  async sesiones(consulta: ConsultaSesiones): Promise<ListaSesiones> {
    const { pagina, tamano, estado, idUsuario } = consulta;
    const ahora = new Date();
    const abiertas: Prisma.SesionWhereInput = { fin: null, renovacionExpira: { gt: ahora } };
    const where: Prisma.SesionWhereInput = {
      AND: [
        ...(idUsuario ? [{ idUsuario }] : []),
        ...(estado === 'abierta' ? [abiertas] : estado === 'cerrada' ? [{ NOT: abiertas }] : []),
      ],
    };
    const activas: Prisma.SesionWhereInput = {
      ...abiertas,
      ultimaActividad: { gte: new Date(ahora.getTime() - ACTIVA_MS) },
    };

    const [total, filas, cuantasAbiertas, activasAhora, conectados] =
      await this.prisma.$transaction([
        this.prisma.sesion.count({ where }),
        this.prisma.sesion.findMany({
          where,
          select: {
            idSesion: true,
            inicio: true,
            ultimaActividad: true,
            fin: true,
            motivoCierre: true,
            renovacionExpira: true,
            ip: true,
            agenteUsuario: true,
            usuario: { select: SELECCION_PERSONA },
          },
          orderBy: [{ inicio: 'desc' }, { idSesion: 'desc' }],
          skip: (pagina - 1) * tamano,
          take: tamano,
        }),
        this.prisma.sesion.count({ where: abiertas }),
        this.prisma.sesion.count({ where: activas }),
        this.prisma.sesion.groupBy({
          by: ['idUsuario'],
          where: activas,
          orderBy: { idUsuario: 'asc' },
        }),
      ]);

    return {
      pagina,
      tamano,
      total,
      sesiones: filas.map((s): SesionRespuesta => ({
        id: s.idSesion.toString(),
        usuario: aPersona(s.usuario),
        inicio: s.inicio.toISOString(),
        ultimaActividad: s.ultimaActividad.toISOString(),
        fin: s.fin?.toISOString() ?? null,
        estado: estadoSesion(s, ahora),
        motivoCierre: s.motivoCierre,
        ip: normalizarIp(s.ip),
        agenteUsuario: s.agenteUsuario,
      })),
      resumen: { abiertas: cuantasAbiertas, activasAhora, usuariosConectados: conectados.length },
    };
  }

  // ------------------------------------------------------------ accesos fallidos

  async accesosFallidos(f: ConsultaAccesosFallidos): Promise<AccesosFallidos> {
    const rango = enRango(f);
    // Intentos: inicios de sesión y accesos a la base fallidos (el bloqueo es su consecuencia)
    const intentos: Prisma.AuditoriaWhereInput = {
      AND: [
        ...rango,
        { accion: { in: ACCIONES_FALLIDAS.filter((a) => a !== 'cuenta_bloqueada') } },
      ],
    };

    const [cuantos, bloqueos, porUsuario, gruposIp] = await Promise.all([
      this.prisma.auditoria.count({ where: intentos }),
      this.prisma.auditoria.count({ where: { AND: [...rango, { accion: 'cuenta_bloqueada' }] } }),
      this.prisma.auditoria.groupBy({
        by: ['idUsuario', 'usuarioIntentado'],
        where: intentos,
        _count: { _all: true },
        _max: { fecha: true },
        orderBy: [{ _count: { idAuditoria: 'desc' } }, { _max: { fecha: 'desc' } }],
        take: 10,
      }),
      // Todas las IP (son pocas): las anteriores a la normalización pueden estar dos veces,
      // como ::ffff:10.0.0.9 y 10.0.0.9, y se juntan aquí
      this.prisma.auditoria.groupBy({
        by: ['ip'],
        where: intentos,
        _count: { _all: true },
        _max: { fecha: true },
        orderBy: { ip: 'asc' },
      }),
    ]);

    const porIp = new Map<string | null, { ip: string | null; intentos: number; ultimo: Date }>();
    for (const g of gruposIp) {
      const ip = normalizarIp(g.ip);
      const previo = porIp.get(ip);
      const ultimo = g._max.fecha!;
      porIp.set(ip, {
        ip,
        intentos: (previo?.intentos ?? 0) + g._count._all,
        ultimo: previo && previo.ultimo > ultimo ? previo.ultimo : ultimo,
      });
    }

    const ids = porUsuario.flatMap((u) => (u.idUsuario ? [u.idUsuario] : []));
    const personas = new Map(
      (
        await this.prisma.usuario.findMany({
          where: { idUsuario: { in: ids } },
          select: SELECCION_PERSONA,
        })
      ).map((p) => [p.idUsuario, aPersona(p)]),
    );

    return {
      intentos: cuantos,
      cuentasBloqueadas: bloqueos,
      ipsDistintas: [...porIp.keys()].filter((ip) => ip !== null).length,
      porUsuario: porUsuario.map((u) => ({
        usuario: u.idUsuario ? (personas.get(u.idUsuario) ?? null) : null,
        usuarioIntentado: u.usuarioIntentado,
        intentos: u._count._all,
        ultimo: u._max.fecha!.toISOString(),
      })),
      porIp: [...porIp.values()]
        .sort((a, b) => b.intentos - a.intentos || b.ultimo.getTime() - a.ultimo.getTime())
        .slice(0, 10)
        .map((i) => ({ ...i, ultimo: i.ultimo.toISOString() })),
    };
  }
}
