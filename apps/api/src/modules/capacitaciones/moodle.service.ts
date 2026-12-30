import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  type EstadoAsistencia,
  instanteDeHoraLocal,
  NOMBRES_ASISTENCIA,
  notaSobre10,
} from '@smo/shared';

import { h } from '../../common/pdf/html.js';
import { ENTORNO, type Entorno } from '../../config/entorno.js';

export const MENSAJE_SIN_MOODLE = 'La conexión con Moodle no está configurada.';

/** Espera máxima de cada petición a Moodle. */
const ESPERA_MS = 20_000;
/** Cuentas que se crean, o asistencias que se marcan, a la vez. */
const EN_PARALELO = 4;

export interface PersonaMoodle {
  cedula: string;
  nombres: string;
  apellidos: string;
  correo: string | null;
}

export interface SubtemaMoodle {
  titulo: string;
  descripcion: string | null;
  /** Su sección en el curso, si ya se creó: se reconoce aunque se renombre en Moodle. */
  idSeccion: number | null;
  /** Si se le cambió el título en esta edición, el que tenía. */
  tituloAnterior?: string;
}

export interface CursoMoodle {
  idCapacitacion: number;
  tema: string;
  /** 'YYYY-MM-DD' */
  fecha: string;
  /** 'HH:MM' */
  hora: string;
  duracionMinutos: number;
  detalle: string | null;
  subtemas: SubtemaMoodle[];
}

/** Subtemas eliminados en una edición: se quita su sección, salvo que tenga contenido. */
export type SubtemasEliminados = Pick<SubtemaMoodle, 'titulo' | 'idSeccion'>[];

export interface MarcaAsistencia {
  persona: PersonaMoodle;
  asistencia: EstadoAsistencia;
  /** Motivo de la ausencia. */
  observacion: string | null;
}

/** Notas de una persona en un curso, sobre 10. */
export interface NotasCurso {
  items: Map<number, number | null>;
  total: number | null;
}

export interface CalificacionesCurso {
  /** Evaluaciones y tareas, en el orden del libro de calificaciones. */
  items: { id: number; nombre: string }[];
  /** Por id de cuenta de Moodle. */
  notas: Map<number, NotasCurso>;
}

interface ItemNotaMoodle {
  id: number;
  itemname: string | null;
  itemtype: string;
  itemmodule: string | null;
  graderaw: number | null;
  grademin: number;
  grademax: number;
}

interface NotasUsuarioMoodle {
  userid: number;
  gradeitems: ItemNotaMoodle[];
}

/** Siglas de los estados que crea el complemento Asistencia, en español y en inglés. */
const SIGLAS: Record<EstadoAsistencia, string[]> = {
  presente: ['P'],
  retraso: ['R', 'L'],
  falta_justificada: ['FJ', 'E'],
  falta_injustificada: ['FI', 'A'],
};
/** Así se reconoce la sesión que crea este sistema entre las que se agreguen en Moodle. */
const SESION = 'Registrada en el Sistema de Medicina Ocupacional';
/** Del complemento propio (docker/moodle/local_smo): mod_attendance no recibe observaciones. */
const GUARDAR_OBSERVACIONES = 'local_smo_guardar_observaciones';
/** Del complemento propio (local_smo 1.3): enlace de un solo uso para entrar sin contraseña. */
const ENLACE_ACCESO = 'local_smo_enlace_acceso';

interface SesionAsistencia {
  id: number;
  description: string;
  statusset: number;
  statuses: { id: number; acronym: string }[];
  attendance_log: { studentid: number; statusid: string; remarks: string | null }[];
  users: { id: number }[];
}

interface Seccion {
  id: number;
  section?: number;
  name: string;
  modules: { modname?: string; instance?: number }[];
}
interface UsuarioMoodle {
  id: number;
  username?: string;
  email?: string;
}

/** Error que devolvió Moodle (llega con HTTP 200 y `exception` en el cuerpo). */
export class ErrorMoodle extends BadGatewayException {
  constructor(
    readonly codigo: string,
    readonly funcion: string,
  ) {
    super('Moodle rechazó la operación. Inténtalo de nuevo o revisa la conexión con Moodle.');
  }
}

/** Objetos y listas al formato de los servicios web de Moodle: `courses[0][fullname]=…`. */
export function aFormulario(datos: unknown, clave = '', f = new URLSearchParams()) {
  if (datos === undefined || datos === null) return f;
  if (typeof datos === 'object') {
    for (const [k, v] of Object.entries(datos)) aFormulario(v, clave ? `${clave}[${k}]` : k, f);
  } else {
    f.append(clave, typeof datos === 'boolean' ? String(Number(datos)) : String(datos));
  }
  return f;
}

/** Moodle devuelve los nombres con entidades HTML (`Riesgos &amp; salud`). */
const ENTIDADES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&#039;': "'",
};
const limpiar = (nombre: string) =>
  nombre
    .replace(/&(?:amp|lt|gt|quot|#0?39);/g, (e) => ENTIDADES[e] ?? e)
    .replace(/\s+/g, ' ')
    .trim();

/** Nombre que Moodle pone a una sección recién creada, todavía sin título. */
const SIN_TITULO = /^(New section|Nueva sección|Topic \d+|Tema \d+)$/i;

const correoDe = (p: PersonaMoodle) => p.correo!.trim().toLowerCase();

const numeroId = (idCapacitacion: number) => `smo-cap-${idCapacitacion}`;

function resumen(c: CursoMoodle): string {
  const horas = Math.floor(c.duracionMinutos / 60);
  const minutos = c.duracionMinutos % 60;
  const duracion = [horas && `${horas} h`, minutos && `${minutos} min`].filter(Boolean).join(' ');
  const conDescripcion = c.subtemas.filter((t) => t.descripcion);
  return [
    c.detalle && `<p>${h(c.detalle)}</p>`,
    `<p>Hora de inicio: ${c.hora} · Duración: ${duracion}</p>`,
    conDescripcion.length > 0 &&
      `<ul>${conDescripcion
        .map((t) => `<li><strong>${h(t.titulo)}:</strong> ${h(t.descripcion)}</li>`)
        .join('')}</ul>`,
  ]
    .filter(Boolean)
    .join('');
}

/**
 * Cursos de Moodle de las capacitaciones, por sus servicios web (REST). El curso se reconoce por su
 * número de identificación (`smo-cap-<id>`), así que repetir la sincronización completa lo que
 * falte sin duplicar el curso, las cuentas ni las matrículas. El material y las evaluaciones se
 * cargan en Moodle: este servicio no los toca.
 */
@Injectable()
export class MoodleService {
  private readonly logger = new Logger(MoodleService.name);
  private readonly url: string | null;
  private readonly token: string;
  private readonly categoria: number;
  private readonly rolEstudiante: number;
  private readonly rolProfesor: number;

  constructor(@Inject(ENTORNO) entorno: Entorno) {
    this.token = entorno.MOODLE_TOKEN ?? '';
    this.url = entorno.MOODLE_URL && this.token ? entorno.MOODLE_URL.replace(/\/+$/, '') : null;
    this.categoria = entorno.MOODLE_CATEGORIA;
    this.rolEstudiante = entorno.MOODLE_ROL_ESTUDIANTE;
    this.rolProfesor = entorno.MOODLE_ROL_PROFESOR;
  }

  configurado(): boolean {
    return this.url !== null;
  }

  urlCurso(idCurso: number): string | null {
    return this.url && `${this.url}/course/view.php?id=${idCurso}`;
  }

  /**
   * Crea el curso (o lo actualiza si ya existe) con una sección por subtema. Devuelve también el id
   * de la sección de cada subtema, en su orden. Los avisos son cosas que alguien debe revisar en
   * Moodle. Sin `eliminados` es un reintento: no se sabe qué cambió.
   */
  async guardarCurso(
    c: CursoMoodle,
    eliminados?: SubtemasEliminados,
  ): Promise<{ idCurso: number; avisos: string[]; secciones: number[] }> {
    const datos = {
      fullname: c.tema,
      startdate: instanteDeHoraLocal(`${c.fecha}T00:00`).getTime() / 1000,
      summary: resumen(c),
      summaryformat: 1,
    };
    let idCurso = await this.buscarCurso(c.idCapacitacion);
    if (idCurso) {
      const { warnings } = await this.llamar<{ warnings?: { warningcode: string }[] }>(
        'core_course_update_courses',
        { courses: [{ id: idCurso, ...datos }] },
      );
      // Esta función no falla: informa los errores como advertencias
      if (warnings?.length) {
        this.logger.error(`core_course_update_courses: ${warnings[0]!.warningcode}`);
        throw new ErrorMoodle(warnings[0]!.warningcode, 'core_course_update_courses');
      }
    } else {
      const [creado] = await this.llamar<{ id: number }[]>('core_course_create_courses', {
        courses: [
          {
            ...datos,
            shortname: `CAP-${c.idCapacitacion}`,
            idnumber: numeroId(c.idCapacitacion),
            categoryid: this.categoria,
            format: 'topics',
            numsections: c.subtemas.length,
          },
        ],
      });
      idCurso = creado!.id;
    }
    const { avisos, secciones } = await this.ordenarSecciones(idCurso, c.subtemas, eliminados);
    return { idCurso, avisos, secciones };
  }

  /** Matricula al personal como estudiantes, desde la fecha dada. Sin correo no hay cuenta. */
  async matricular(idCurso: number, fecha: string, personas: PersonaMoodle[]): Promise<string[]> {
    const conCorreo = personas.filter((p) => p.correo);
    const avisos: string[] = [];
    const sinCorreo = personas.length - conCorreo.length;
    if (sinCorreo > 0) {
      avisos.push(
        sinCorreo === 1
          ? '1 persona no se matriculó en Moodle porque no tiene correo registrado.'
          : `${sinCorreo} personas no se matricularon en Moodle porque no tienen correo registrado.`,
      );
    }
    const { ids, fallidas } = await this.cuentas(conCorreo);
    if (fallidas.length > 0) {
      avisos.push(`Moodle no aceptó crear la cuenta de: ${fallidas.sort().join(', ')}.`);
    }
    await this.inscribir(idCurso, fecha, ids, this.rolEstudiante);
    return avisos;
  }

  /** Quien registra la capacitación es profesor del curso: carga el material y las evaluaciones. */
  async asignarProfesor(idCurso: number, fecha: string, persona: PersonaMoodle): Promise<string[]> {
    const { ids } = persona.correo ? await this.cuentas([persona]) : { ids: [] };
    if (ids.length === 0) {
      return [
        `${persona.nombres} ${persona.apellidos} no quedó como profesor en Moodle: revisa que tenga un correo válido registrado.`,
      ];
    }
    await this.inscribir(idCurso, fecha, ids, this.rolProfesor);
    return [];
  }

  private async inscribir(
    courseid: number,
    fecha: string,
    ids: number[],
    roleid: number,
  ): Promise<void> {
    if (ids.length === 0) return;
    // Si la capacitación ya empezó, la matrícula vale desde ese día: con una fecha posterior a la
    // sesión, Moodle no deja marcar la asistencia. Si es futura, desde ahora (sin fecha).
    const inicio = instanteDeHoraLocal(`${fecha}T00:00`).getTime();
    const timestart = inicio < Date.now() ? inicio / 1000 : undefined;
    await this.llamar('enrol_manual_enrol_users', {
      enrolments: [...new Set(ids)].map((userid) => ({ roleid, userid, courseid, timestart })),
    });
  }

  /** Cuentas de las personas (todas con correo); crea las que falten, con la cédula de usuario. */
  private async cuentas(
    conCorreo: PersonaMoodle[],
  ): Promise<{ ids: number[]; fallidas: string[] }> {
    const existentes = await this.buscarCuentas(conCorreo);
    const ids = [...existentes.values()];
    const nuevas = conCorreo.filter((p) => !existentes.has(p.cedula));
    const fallidas: string[] = [];
    for (let i = 0; i < nuevas.length; i += EN_PARALELO) {
      await Promise.all(
        nuevas.slice(i, i + EN_PARALELO).map(async (p) => {
          try {
            const [cuenta] = await this.llamar<{ id: number }[]>('core_user_create_users', {
              users: [
                {
                  username: p.cedula,
                  firstname: p.nombres,
                  lastname: p.apellidos,
                  email: correoDe(p),
                  // Moodle genera la contraseña, la envía por correo y pide cambiarla al entrar
                  createpassword: true,
                },
              ],
            });
            ids.push(cuenta!.id);
          } catch (error) {
            // Un dato que Moodle no acepta no impide matricular a los demás
            if (!(error instanceof ErrorMoodle)) throw error;
            fallidas.push(`${p.apellidos} ${p.nombres}`);
          }
        }),
      );
    }
    return { ids, fallidas };
  }

  /**
   * Notas de un curso, sobre 10: las de cada evaluación o tarea (no la de la asistencia, que se
   * reporta aparte) y el total del curso que calcula Moodle. Por id de cuenta de Moodle.
   */
  async calificaciones(idCurso: number): Promise<CalificacionesCurso> {
    const { usergrades } = await this.llamar<{ usergrades: NotasUsuarioMoodle[] }>(
      'gradereport_user_get_grade_items',
      { courseid: idCurso },
    );
    const evaluable = (i: ItemNotaMoodle) =>
      i.itemtype !== 'course' && i.itemtype !== 'category' && i.itemmodule !== 'attendance';
    const items = new Map<number, string>();
    const notas = new Map<number, NotasCurso>();
    for (const u of usergrades) {
      const propias = new Map<number, number | null>();
      let total: number | null = null;
      for (const i of u.gradeitems) {
        const valor = notaSobre10(i.graderaw, i.grademin, i.grademax);
        if (i.itemtype === 'course') total = valor;
        else if (evaluable(i)) {
          items.set(i.id, i.itemname?.trim() || 'Nota');
          propias.set(i.id, valor);
        }
      }
      notas.set(u.userid, { items: propias, total });
    }
    return { items: [...items].map(([id, nombre]) => ({ id, nombre })), notas };
  }

  /**
   * Enlace de un solo uso (vale un minuto) para que la persona entre a Moodle con su cuenta sin
   * escribir la contraseña: quien lo pide ya inició sesión en el sistema. Lleva al curso si se
   * indica. Si aún no tiene cuenta, se le crea (como al matricularla).
   */
  async enlaceAcceso(persona: PersonaMoodle, idCurso: number | null): Promise<string> {
    let id = (await this.buscarCuentas([persona])).get(persona.cedula);
    if (!id) {
      if (!persona.correo) {
        throw new BadRequestException(
          'Para entrar a Moodle necesitas un correo registrado en tu usuario.',
        );
      }
      id = (await this.cuentas([persona])).ids[0];
      if (!id) {
        throw new BadRequestException(
          'Moodle no aceptó crear tu cuenta: revisa que tu correo registrado sea válido.',
        );
      }
    }
    try {
      const { url } = await this.llamar<{ url: string }>(ENLACE_ACCESO, {
        userid: id,
        courseid: idCurso ?? 0,
      });
      return url;
    } catch (error) {
      if (error instanceof ErrorMoodle && error.codigo === 'cuentanopermitida') {
        throw new ForbiddenException(
          'Tu cuenta de Moodle es de administración: entra a Moodle con su usuario y contraseña.',
        );
      }
      // Sin el complemento actualizado, Moodle rechaza la función como si faltara un permiso
      if (
        error instanceof ServiceUnavailableException &&
        !(await this.sitio()).functions.some((f) => f.name === ENLACE_ACCESO)
      ) {
        throw new ServiceUnavailableException(
          'Para entrar desde el sistema hay que actualizar en Moodle el complemento del sistema (local_smo 1.3).',
        );
      }
      throw error;
    }
  }

  /** Id de la cuenta de Moodle de cada persona que ya la tiene, por cédula. */
  cuentasDe(personas: PersonaMoodle[]): Promise<Map<string, number>> {
    return this.buscarCuentas(personas);
  }

  /** Id de la cuenta de cada persona que ya la tiene, por cédula. */
  private async buscarCuentas(personas: PersonaMoodle[]): Promise<Map<string, number>> {
    const buscar = async (field: 'username' | 'email', values: string[]) =>
      values.length === 0
        ? []
        : this.llamar<UsuarioMoodle[]>('core_user_get_users_by_field', { field, values });
    const cuentas = new Map<string, number>();
    for (const u of await buscar(
      'username',
      personas.map((p) => p.cedula),
    )) {
      cuentas.set(u.username!, u.id);
    }
    // Puede tener ya una cuenta con otro nombre de usuario: se reconoce por el correo
    const sinUsuario = personas.filter((p) => p.correo && !cuentas.has(p.cedula));
    const porCorreo = new Map(
      (await buscar('email', sinUsuario.map(correoDe))).map((u) => [u.email?.toLowerCase(), u.id]),
    );
    for (const p of sinUsuario) {
      const id = porCorreo.get(correoDe(p));
      if (id) cuentas.set(p.cedula, id);
    }
    return cuentas;
  }

  /**
   * Copia la asistencia en el complemento Asistencia (mod_attendance), en una sesión propia; solo
   * envía las marcas que cambian. Quien no está matriculado en Moodle queda solo en este sistema.
   */
  async pasarAsistencia(
    idCurso: number,
    { fecha, hora, duracionMinutos }: { fecha: string; hora: string; duracionMinutos: number },
    marcas: MarcaAsistencia[],
    tomadaPor: PersonaMoodle,
  ): Promise<string[]> {
    const contenido = await this.llamar<Seccion[]>('core_course_get_contents', {
      courseid: idCurso,
    });
    const attendanceid =
      contenido.flatMap((s) => s.modules).find((m) => m.modname === 'attendance')?.instance ??
      (
        await this.llamar<{ attendanceid: number }>('mod_attendance_add_attendance', {
          courseid: idCurso,
          name: 'Asistencia',
        })
      ).attendanceid;

    const buscarSesion = async () =>
      (await this.llamar<SesionAsistencia[]>('mod_attendance_get_sessions', { attendanceid })).find(
        (s) => s.description.includes(SESION),
      );
    let sesion = await buscarSesion();
    if (!sesion) {
      await this.llamar('mod_attendance_add_session', {
        attendanceid,
        description: SESION,
        sessiontime: instanteDeHoraLocal(`${fecha}T${hora}`).getTime() / 1000,
        duration: duracionMinutos * 60,
        addcalendarevent: false,
      });
      sesion = await buscarSesion();
      if (!sesion) throw new ErrorMoodle('sesion_no_creada', 'mod_attendance_add_session');
    }

    const { id: sessionid, statusset, statuses } = sesion;
    const estado = (e: EstadoAsistencia) => {
      const encontrado = statuses.find((s) => SIGLAS[e].includes(s.acronym));
      if (!encontrado) {
        this.logger.error(`mod_attendance: falta el estado ${NOMBRES_ASISTENCIA[e]}`);
        throw new ErrorMoodle('estado_no_encontrado', 'mod_attendance_get_sessions');
      }
      return encontrado.id;
    };
    const cuentas = await this.buscarCuentas([...marcas.map((m) => m.persona), tomadaPor]);
    const matriculados = new Set(sesion.users.map((u) => u.id));
    const actuales = new Map(sesion.attendance_log.map((l) => [l.studentid, l]));

    const pendientes: { studentid: number; statusid: number }[] = [];
    const observaciones: { studentid: number; remarks: string }[] = [];
    let fuera = 0;
    for (const { persona, asistencia, observacion } of marcas) {
      const studentid = cuentas.get(persona.cedula);
      if (!studentid || !matriculados.has(studentid)) {
        fuera++;
        continue;
      }
      const statusid = estado(asistencia);
      const actual = actuales.get(studentid);
      if (Number(actual?.statusid) !== statusid) pendientes.push({ studentid, statusid });
      const remarks = observacion ?? '';
      if ((actual?.remarks ?? '') !== remarks) observaciones.push({ studentid, remarks });
    }
    if (pendientes.length > 0) {
      // Quien la tomó; si no tiene cuenta en Moodle, la de la integración
      const takenbyid = cuentas.get(tomadaPor.cedula) ?? (await this.sitio()).userid;
      for (let i = 0; i < pendientes.length; i += EN_PARALELO) {
        await Promise.all(
          pendientes.slice(i, i + EN_PARALELO).map((p) =>
            this.llamar('mod_attendance_update_user_status', {
              sessionid,
              takenbyid,
              statusset,
              ...p,
            }),
          ),
        );
      }
    }
    const avisos: string[] = [];
    if (fuera > 0) {
      avisos.push(
        fuera === 1
          ? 'La asistencia de 1 persona queda solo en este sistema: no está matriculada en Moodle.'
          : `La asistencia de ${fuera} personas queda solo en este sistema: no están matriculadas en Moodle.`,
      );
    }
    // Después de las marcas: la observación se guarda en el registro de cada una
    if (observaciones.length > 0) {
      if ((await this.sitio()).functions.some((f) => f.name === GUARDAR_OBSERVACIONES)) {
        await this.llamar(GUARDAR_OBSERVACIONES, { sessionid, observaciones });
      } else {
        avisos.push(
          'Los motivos de las ausencias no pasaron a Moodle: allí falta instalar el complemento del sistema (local_smo).',
        );
      }
    }
    return avisos;
  }

  /** Cuenta de la integración y funciones que tiene permitidas. */
  private sitio() {
    return this.llamar<{ userid: number; functions: { name: string }[] }>(
      'core_webservice_get_site_info',
      {},
    );
  }

  /** Elimina el curso de la capacitación, si existe. */
  async eliminarCurso(idCapacitacion: number): Promise<void> {
    const idCurso = await this.buscarCurso(idCapacitacion);
    if (!idCurso) return;
    await this.llamar('core_course_delete_courses', { courseids: [idCurso] });
    // También informa los errores como advertencias: se comprueba que ya no esté
    if (await this.buscarCurso(idCapacitacion)) {
      throw new ErrorMoodle('curso_no_eliminado', 'core_course_delete_courses');
    }
  }

  private async buscarCurso(idCapacitacion: number): Promise<number | null> {
    const { courses } = await this.llamar<{ courses: { id: number }[] }>(
      'core_course_get_courses_by_field',
      { field: 'idnumber', value: numeroId(idCapacitacion) },
    );
    return courses[0]?.id ?? null;
  }

  private async secciones(idCurso: number): Promise<Seccion[]> {
    const todas = await this.llamar<Seccion[]>('core_course_get_contents', { courseid: idCurso });
    // La sección 0 es la general del curso
    return todas.filter((s) => s.section !== 0).map((s) => ({ ...s, name: limpiar(s.name) }));
  }

  /**
   * Deja una sección por subtema. Cada subtema se ubica por el id de su sección; si no lo tiene (o
   * ya no existe), por su título. Solo se renombra la sección si el título cambió aquí: lo que se
   * renombre en Moodle se respeta. Nunca elimina una sección que ya tenga contenido.
   */
  private async ordenarSecciones(
    idCurso: number,
    subtemas: SubtemaMoodle[],
    eliminados?: SubtemasEliminados,
  ): Promise<{ avisos: string[]; secciones: number[] }> {
    const avisos: string[] = [];
    const libres = await this.secciones(idCurso);
    const tomar = (cumple: (s: Seccion) => boolean) => {
      const i = libres.findIndex(cumple);
      return i < 0 ? undefined : libres.splice(i, 1)[0];
    };
    const conNombre = (titulo: string) => (s: Seccion) => s.name === limpiar(titulo);

    // Se ubican todas antes de cambiar nada: dos subtemas pueden intercambiar sus títulos
    const asignadas = subtemas.map((t) =>
      t.idSeccion === null ? undefined : tomar((s) => s.id === t.idSeccion),
    );
    const porEliminar = (eliminados ?? []).flatMap(
      (t) =>
        (t.idSeccion === null ? undefined : tomar((s) => s.id === t.idSeccion)) ??
        tomar(conNombre(t.titulo)) ??
        [],
    );
    // Sin id (creadas antes de guardarlo, o borradas en Moodle): por el título que tenían
    subtemas.forEach((t, i) => {
      if (!asignadas[i] && t.tituloAnterior) asignadas[i] = tomar(conNombre(t.tituloAnterior));
    });
    subtemas.forEach((t, i) => {
      asignadas[i] ??= tomar(conNombre(t.titulo));
    });

    for (const [i, seccion] of asignadas.entries()) {
      const { titulo, tituloAnterior } = subtemas[i]!;
      if (seccion && tituloAnterior !== undefined && seccion.name !== limpiar(titulo)) {
        await this.titular(seccion.id, limpiar(titulo));
      }
    }
    for (const seccion of porEliminar) {
      if (seccion.modules.length > 0) {
        avisos.push(
          `La sección «${seccion.name}» sigue en Moodle porque ya tiene contenido: revísala allí.`,
        );
      } else {
        await this.editarSecciones('section_delete', idCurso, [seccion.id]);
      }
    }
    const secciones: number[] = [];
    for (const [i, asignada] of asignadas.entries()) {
      let seccion = asignada;
      if (!seccion) {
        seccion = tomar((s) => SIN_TITULO.test(s.name) && s.modules.length === 0);
        if (!seccion) {
          const antes = new Set((await this.secciones(idCurso)).map((s) => s.id));
          await this.editarSecciones('section_add', idCurso, []);
          seccion = (await this.secciones(idCurso)).find((s) => !antes.has(s.id));
          if (!seccion) {
            throw new ErrorMoodle('seccion_no_creada', 'core_courseformat_update_course');
          }
        }
        await this.titular(seccion.id, limpiar(subtemas[i]!.titulo));
      }
      secciones.push(seccion.id);
    }
    // Al reintentar no se sabe qué subtemas se eliminaron: lo que sobra se revisa a mano
    if (!eliminados && libres.length > 0) {
      avisos.push(
        `En Moodle hay secciones que no son de ningún subtema: ${libres.map((s) => `«${s.name}»`).join(', ')}. Revísalas allí.`,
      );
    }
    return { avisos, secciones };
  }

  private titular(idSeccion: number, titulo: string) {
    return this.llamar('core_update_inplace_editable', {
      component: 'format_topics',
      itemtype: 'sectionname',
      itemid: idSeccion,
      value: titulo,
    });
  }

  private editarSecciones(action: string, courseid: number, ids: number[]) {
    return this.llamar('core_courseformat_update_course', { action, courseid, ids });
  }

  /** Llama a una función de Moodle. El token va en el cuerpo: así no queda en registros de URL. */
  private async llamar<T>(funcion: string, parametros: object): Promise<T> {
    if (!this.url) throw new ServiceUnavailableException(MENSAJE_SIN_MOODLE);
    const cuerpo = aFormulario(parametros);
    cuerpo.set('wstoken', this.token);
    cuerpo.set('wsfunction', funcion);
    cuerpo.set('moodlewsrestformat', 'json');

    let datos: unknown;
    try {
      const respuesta = await fetch(`${this.url}/webservice/rest/server.php`, {
        method: 'POST',
        body: cuerpo,
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
      datos = await respuesta.json();
    } catch (error) {
      this.logger.error(`${funcion}: ${error instanceof Error ? error.message : 'sin respuesta'}`);
      throw new BadGatewayException('Moodle no respondió. Inténtalo de nuevo en unos minutos.');
    }

    const fallo = datos as { exception?: string; errorcode?: string; message?: string } | null;
    if (fallo?.exception) {
      this.logger.error(`${funcion}: ${fallo.errorcode} · ${fallo.message?.slice(0, 300)}`);
      if (fallo.errorcode === 'invalidtoken' || fallo.errorcode === 'accessexception') {
        throw new ServiceUnavailableException(
          'Moodle no aceptó el acceso del sistema: hay que revisar el token y sus permisos.',
        );
      }
      throw new ErrorMoodle(fallo.errorcode ?? 'desconocido', funcion);
    }
    return datos as T;
  }
}
