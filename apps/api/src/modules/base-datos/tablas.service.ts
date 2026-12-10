import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type ColumnaEstructura,
  type ConsultaRegistros,
  esquemaRegistro,
  type PaginaRegistros,
  type Registro,
  type TablaEstructura,
  type TablaLista,
} from '@smo/shared';

import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';
import {
  columnaDe,
  type ColumnaInformationSchema,
  errorDeBase,
  id,
  patronLike,
  valorJson,
  valorSql,
} from './estructura-bd.js';
import { COLUMNAS_OCULTAS, TABLAS_PERMITIDAS } from './tablas-permitidas.js';

const MODULO = 'base_datos';

type Cliente = Pick<PrismaService, '$queryRawUnsafe' | '$executeRawUnsafe'>;

interface Metadatos {
  tablas: Map<string, TablaEstructura>;
  /** Índice único → columnas, para los mensajes de "ya existe". */
  indicesUnicos: Map<string, string[]>;
}

/**
 * CRUD genérico de las tablas permitidas, con SQL directo: la estructura sale de
 * INFORMATION_SCHEMA (se lee una vez) y los nombres de tabla y columna solo pueden ser los de
 * esa estructura. Los valores van siempre como parámetros.
 */
@Injectable()
export class TablasService {
  private metadatos: Promise<Metadatos> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listar(): Promise<TablaLista[]> {
    const { tablas } = await this.cargar();
    return Promise.all(
      [...tablas.values()].map(async (t) => ({
        nombre: t.nombre,
        modo: t.modo,
        comentario: t.comentario,
        filas: await this.contar(this.prisma, t, '', []),
      })),
    );
  }

  /** Estructura de la tabla. Se audita como "abrir la tabla" (una vez, no por página). */
  async estructura(nombre: string): Promise<TablaEstructura> {
    const tabla = await this.tabla(nombre);
    await this.auditoria.registrar({
      accion: 'leer',
      modulo: MODULO,
      entidad: tabla.nombre,
      descripcion: `Abrir la tabla ${tabla.nombre}`,
    });
    return tabla;
  }

  async registros(nombre: string, consulta: ConsultaRegistros): Promise<PaginaRegistros> {
    const tabla = await this.tabla(nombre);
    const { pagina, tamano } = consulta;

    let where = '';
    const parametros: unknown[] = [];
    if (consulta.buscar) {
      const buscables = tabla.columnas.filter(
        (c) =>
          c.tipo === 'texto' || c.tipo === 'texto_largo' || c.tipo === 'enum' || c.clavePrimaria,
      );
      if (buscables.length) {
        where = `WHERE ${buscables.map((c) => `CAST(${id(c.nombre)} AS CHAR) LIKE ?`).join(' OR ')}`;
        parametros.push(...buscables.map(() => patronLike(consulta.buscar!)));
      }
    }

    const orden: string[] = [];
    if (consulta.orden) {
      const descendente = consulta.orden.startsWith('-');
      const columna = this.columna(tabla, consulta.orden.replace(/^-/, ''));
      orden.push(`${id(columna.nombre)} ${descendente ? 'DESC' : 'ASC'}`);
    }
    // La clave primaria desempata para que las páginas no repitan filas.
    orden.push(...tabla.clavePrimaria.map((c) => `${id(c)} ASC`));

    const [total, filas] = await Promise.all([
      this.contar(this.prisma, tabla, where, parametros),
      this.prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT ${this.seleccion(tabla)} FROM ${id(tabla.nombre)} ${where}` +
          (orden.length ? ` ORDER BY ${orden.join(', ')}` : '') +
          ` LIMIT ${tamano} OFFSET ${(pagina - 1) * tamano}`,
        ...parametros,
      ),
    ]);
    return { total, pagina, tamano, registros: filas.map((f) => this.aJson(tabla, f)) };
  }

  async crear(nombre: string, cuerpo: unknown): Promise<Registro> {
    const tabla = await this.tablaEditable(nombre);
    const datos = this.validar(tabla, 'crear', cuerpo);
    const columnas = Object.keys(datos);

    const creado = await this.escribir(async (tx) => {
      await tx.$executeRawUnsafe(
        `INSERT INTO ${id(tabla.nombre)} (${columnas.map(id).join(', ')}) ` +
          `VALUES (${columnas.map(() => '?').join(', ')})`,
        ...columnas.map((c) => valorSql(datos[c])),
      );
      const clave = this.clave(tabla);
      let valorClave = datos[clave.nombre];
      if (clave.autoincremental) {
        const [fila] = await tx.$queryRawUnsafe<{ id: bigint }[]>('SELECT LAST_INSERT_ID() AS id');
        valorClave = fila?.id;
      }
      return this.leerFila(tx, tabla, valorClave);
    });

    const idEntidad = String(creado?.[this.clave(tabla).nombre]);
    await this.auditoria.registrar({
      accion: 'crear',
      modulo: MODULO,
      entidad: tabla.nombre,
      idEntidad,
      descripcion: `Crear registro ${idEntidad} en ${tabla.nombre}`,
      valorNuevo: creado,
    });
    return creado!;
  }

  async actualizar(nombre: string, idRegistro: string, cuerpo: unknown): Promise<Registro> {
    const tabla = await this.tablaEditable(nombre);
    const datos = this.validar(tabla, 'editar', cuerpo);
    const clave = this.clave(tabla);
    const valorClave = this.valorDeClave(clave, idRegistro);
    const columnas = Object.keys(datos);

    const { anterior, nuevo } = await this.escribir(async (tx) => {
      const anterior = await this.leerFila(tx, tabla, valorClave, true);
      if (!anterior) throw this.noEncontrado(tabla, idRegistro);
      await tx.$executeRawUnsafe(
        `UPDATE ${id(tabla.nombre)} SET ${columnas.map((c) => `${id(c)} = ?`).join(', ')} ` +
          `WHERE ${id(clave.nombre)} = ?`,
        ...columnas.map((c) => valorSql(datos[c])),
        valorClave,
      );
      return { anterior, nuevo: (await this.leerFila(tx, tabla, valorClave))! };
    });

    // Solo lo que cambió, para que el log se lea fácil.
    const cambiadas = columnas.filter((c) => anterior[c] !== nuevo[c]);
    await this.auditoria.registrar({
      accion: 'actualizar',
      modulo: MODULO,
      entidad: tabla.nombre,
      idEntidad: idRegistro,
      descripcion: `Editar registro ${idRegistro} de ${tabla.nombre}`,
      valorAnterior: Object.fromEntries(cambiadas.map((c) => [c, anterior[c]])),
      valorNuevo: Object.fromEntries(cambiadas.map((c) => [c, nuevo[c]])),
    });
    return nuevo;
  }

  // ------------------------------------------------------------------ apoyo

  private cargar(): Promise<Metadatos> {
    this.metadatos ??= this.leerMetadatos().catch((error: unknown) => {
      this.metadatos = null; // Se reintenta en la próxima petición
      throw error;
    });
    return this.metadatos;
  }

  private async leerMetadatos(): Promise<Metadatos> {
    const nombres = Object.keys(TABLAS_PERMITIDAS);
    const marcadores = nombres.map(() => '?').join(', ');
    const [tablas, columnas, referencias, indices] = await Promise.all([
      this.prisma.$queryRawUnsafe<{ nombre: string; comentario: string }[]>(
        `SELECT TABLE_NAME AS nombre, TABLE_COMMENT AS comentario FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${marcadores})`,
        ...nombres,
      ),
      this.prisma.$queryRawUnsafe<ColumnaInformationSchema[]>(
        `SELECT TABLE_NAME AS tabla, COLUMN_NAME AS nombre, DATA_TYPE AS tipoDato,
                COLUMN_TYPE AS tipoBd, IS_NULLABLE AS nulable, COLUMN_DEFAULT AS porDefecto,
                EXTRA AS extra, COLUMN_KEY AS clave, CHARACTER_MAXIMUM_LENGTH AS maxLargo,
                COLUMN_COMMENT AS comentario
         FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${marcadores})
         ORDER BY TABLE_NAME, ORDINAL_POSITION`,
        ...nombres,
      ),
      this.prisma.$queryRawUnsafe<
        { tabla: string; columna: string; tablaRef: string; columnaRef: string }[]
      >(
        `SELECT TABLE_NAME AS tabla, COLUMN_NAME AS columna,
                REFERENCED_TABLE_NAME AS tablaRef, REFERENCED_COLUMN_NAME AS columnaRef
         FROM information_schema.KEY_COLUMN_USAGE
         WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL`,
      ),
      this.prisma.$queryRawUnsafe<{ indice: string; columna: string }[]>(
        `SELECT INDEX_NAME AS indice, COLUMN_NAME AS columna FROM information_schema.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND NON_UNIQUE = 0 ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
      ),
    ]);

    const referencia = new Map(
      referencias.map((r) => [
        `${r.tabla}.${r.columna}`,
        { tabla: r.tablaRef, columna: r.columnaRef },
      ]),
    );
    const resultado = new Map<string, TablaEstructura>();
    // En el orden de la lista blanca: primero los catálogos editables
    for (const nombre of nombres) {
      const info = tablas.find((t) => t.nombre === nombre);
      if (!info) continue; // La tabla no existe en esta base
      const ocultas = COLUMNAS_OCULTAS[nombre] ?? [];
      const suyas: ColumnaEstructura[] = columnas
        .filter((c) => c.tabla === nombre && !ocultas.includes(c.nombre))
        .map((c) => columnaDe(c, referencia.get(`${nombre}.${c.nombre}`) ?? null));
      resultado.set(nombre, {
        nombre,
        modo: TABLAS_PERMITIDAS[nombre]!,
        comentario: info.comentario,
        clavePrimaria: suyas.filter((c) => c.clavePrimaria).map((c) => c.nombre),
        columnas: suyas,
      });
    }

    const indicesUnicos = new Map<string, string[]>();
    for (const { indice, columna } of indices) {
      indicesUnicos.set(indice, [...(indicesUnicos.get(indice) ?? []), columna]);
    }
    return { tablas: resultado, indicesUnicos };
  }

  private async tabla(nombre: string): Promise<TablaEstructura> {
    const tabla = (await this.cargar()).tablas.get(nombre);
    if (!tabla) throw new NotFoundException(`La tabla ${nombre} no existe o no está disponible`);
    return tabla;
  }

  private async tablaEditable(nombre: string): Promise<TablaEstructura> {
    const tabla = await this.tabla(nombre);
    if (tabla.modo !== 'edicion') {
      throw new ForbiddenException(`La tabla ${nombre} es de solo lectura`);
    }
    return tabla;
  }

  private columna(tabla: TablaEstructura, nombre: string): ColumnaEstructura {
    const columna = tabla.columnas.find((c) => c.nombre === nombre);
    if (!columna)
      throw new BadRequestException(`La tabla ${tabla.nombre} no tiene la columna ${nombre}`);
    return columna;
  }

  /** Clave primaria simple (todas las tablas editables tienen una). */
  private clave(tabla: TablaEstructura): ColumnaEstructura {
    if (tabla.clavePrimaria.length !== 1) {
      throw new BadRequestException(`La tabla ${tabla.nombre} no tiene una clave primaria simple`);
    }
    return this.columna(tabla, tabla.clavePrimaria[0]!);
  }

  private valorDeClave(clave: ColumnaEstructura, valor: string): string | number {
    if (clave.tipo !== 'entero') return valor;
    if (!/^\d{1,15}$/.test(valor)) throw new NotFoundException(`No existe el registro ${valor}`);
    return Number(valor);
  }

  private validar(tabla: TablaEstructura, modo: 'crear' | 'editar', cuerpo: unknown) {
    const resultado = esquemaRegistro(tabla, modo).safeParse(cuerpo);
    if (!resultado.success) {
      throw new BadRequestException({
        message: 'Revisa los datos del registro',
        errores: resultado.error.issues.map((i) => ({
          campo: i.path.join('.') || '(registro)',
          mensaje: i.message,
        })),
      });
    }
    return resultado.data as Record<string, unknown>;
  }

  private seleccion(tabla: TablaEstructura): string {
    return tabla.columnas.map((c) => id(c.nombre)).join(', ');
  }

  private aJson(tabla: TablaEstructura, fila: Record<string, unknown>): Registro {
    return Object.fromEntries(tabla.columnas.map((c) => [c.nombre, valorJson(fila[c.nombre], c)]));
  }

  private async contar(
    cliente: Cliente,
    tabla: TablaEstructura,
    where: string,
    parametros: unknown[],
  ): Promise<number> {
    const [fila] = await cliente.$queryRawUnsafe<{ total: bigint }[]>(
      `SELECT COUNT(*) AS total FROM ${id(tabla.nombre)} ${where}`,
      ...parametros,
    );
    return Number(fila?.total ?? 0);
  }

  private async leerFila(
    cliente: Cliente,
    tabla: TablaEstructura,
    valorClave: unknown,
    bloquear = false,
  ): Promise<Registro | null> {
    const [fila] = await cliente.$queryRawUnsafe<Record<string, unknown>[]>(
      `SELECT ${this.seleccion(tabla)} FROM ${id(tabla.nombre)} ` +
        `WHERE ${id(this.clave(tabla).nombre)} = ?${bloquear ? ' FOR UPDATE' : ''}`,
      valorSql(valorClave),
    );
    return fila ? this.aJson(tabla, fila) : null;
  }

  /** Transacción (misma conexión para LAST_INSERT_ID) con los errores de MariaDB traducidos. */
  private async escribir<T>(trabajo: (tx: Cliente) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction((tx) => trabajo(tx));
    } catch (error) {
      const { indicesUnicos } = await this.cargar();
      throw errorDeBase(error, (indice) => indicesUnicos.get(indice)) ?? error;
    }
  }

  private noEncontrado(tabla: TablaEstructura, idRegistro: string) {
    return new NotFoundException(`No existe el registro ${idRegistro} en ${tabla.nombre}`);
  }
}
