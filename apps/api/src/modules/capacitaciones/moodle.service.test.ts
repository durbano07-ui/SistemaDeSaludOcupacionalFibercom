import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Entorno } from '../../config/entorno.js';
import { aFormulario, ErrorMoodle, MoodleService } from './moodle.service.js';

// MoodleService contra un Moodle simulado en memoria (las funciones web que usa el servicio).

interface SeccionFalsa {
  id: number;
  section: number;
  name: string;
  modules: unknown[];
}

class MoodleFalso {
  curso: { id: number; idnumber: string; fullname: string } | null = null;
  secciones: SeccionFalsa[] = [];
  cuentas: { id: number; username: string; email: string }[] = [];
  matriculados = new Set<string>();
  /** Marcas de asistencia: cuenta → estado. */
  marcas = new Map<number, number>();
  observaciones = new Map<number, string>();
  /** Si está instalado el complemento propio (local_smo). */
  conObservaciones = true;
  /** Si el complemento propio ya da enlaces para entrar (local_smo 1.3). */
  conAcceso = true;
  /** Cuentas de administración: no entran con enlace. */
  administradores = new Set<number>();
  sesiones: string[] = [];
  estados = [
    { id: 1, acronym: 'P' },
    { id: 2, acronym: 'FI' },
    { id: 3, acronym: 'R' },
    { id: 4, acronym: 'FJ' },
  ];
  llamadas: { url: string; funcion: string; datos: URLSearchParams }[] = [];
  notas: unknown[] = [];
  private siguiente = 100;

  agregarSeccion(name = 'New section', modules: unknown[] = []) {
    this.secciones.push({ id: this.siguiente++, section: this.secciones.length, name, modules });
  }

  /** Títulos de las secciones, sin la general. */
  titulos = () => this.secciones.slice(1).map((s) => s.name);

  veces = (funcion: string) => this.llamadas.filter((l) => l.funcion === funcion).length;

  fetch = (url: string, init: RequestInit) => {
    const d = init.body as URLSearchParams;
    const funcion = d.get('wsfunction')!;
    this.llamadas.push({ url, funcion, datos: d });
    return Promise.resolve(Response.json(this.responder(funcion, d) ?? null));
  };

  private responder(funcion: string, d: URLSearchParams): unknown {
    const valores = (prefijo: string) =>
      [...d].filter(([k]) => k.startsWith(prefijo)).map(([, v]) => v);
    switch (funcion) {
      case 'core_course_get_courses_by_field':
        return { courses: this.curso?.idnumber === d.get('value') ? [this.curso] : [] };
      case 'core_course_create_courses':
        this.curso = {
          id: 7,
          idnumber: d.get('courses[0][idnumber]')!,
          fullname: d.get('courses[0][fullname]')!,
        };
        this.agregarSeccion('General');
        for (let i = 0; i < Number(d.get('courses[0][numsections]')); i++) this.agregarSeccion();
        return [{ id: 7 }];
      case 'core_course_update_courses':
        this.curso!.fullname = d.get('courses[0][fullname]')!;
        return { warnings: [] };
      case 'core_course_get_contents':
        // Moodle entrega los nombres con entidades
        return this.secciones.map((s) => ({ ...s, name: s.name.replaceAll('&', '&amp;') }));
      case 'core_update_inplace_editable':
        this.secciones.find((s) => s.id === Number(d.get('itemid')))!.name = d.get('value')!;
        return {};
      case 'core_courseformat_update_course':
        if (d.get('action') === 'section_add') this.agregarSeccion();
        else this.secciones = this.secciones.filter((s) => s.id !== Number(d.get('ids[0]')));
        return '[]';
      case 'core_user_get_users_by_field': {
        const campo = d.get('field') as 'username' | 'email';
        return this.cuentas.filter((c) => valores('values').includes(c[campo]));
      }
      case 'core_user_create_users': {
        const email = d.get('users[0][email]')!;
        if (!email.includes('@')) return { exception: 'x', errorcode: 'invalidparameter' };
        const cuenta = { id: this.siguiente++, username: d.get('users[0][username]')!, email };
        this.cuentas.push(cuenta);
        return [cuenta];
      }
      case 'enrol_manual_enrol_users':
        for (const [k, v] of d) if (k.endsWith('[userid]')) this.matriculados.add(v);
        return null;
      case 'core_course_delete_courses':
        this.curso = null;
        return { warnings: [] };
      case 'mod_attendance_add_attendance':
        this.secciones[0]!.modules.push({ modname: 'attendance', instance: 50 });
        return { attendanceid: 50 };
      case 'mod_attendance_add_session':
        this.sesiones.push(d.get('description')!);
        return { sessionid: 60 };
      case 'mod_attendance_get_sessions':
        return this.sesiones.map((description, i) => ({
          id: 60 + i,
          description,
          statusset: 0,
          statuses: this.estados,
          attendance_log: [...this.marcas].map(([studentid, statusid]) => ({
            studentid,
            statusid: String(statusid),
            remarks: this.observaciones.get(studentid) ?? null,
          })),
          users: [...this.matriculados].map((id) => ({ id: Number(id) })),
        }));
      case 'mod_attendance_update_user_status':
        this.marcas.set(Number(d.get('studentid')), Number(d.get('statusid')));
        return null;
      case 'core_webservice_get_site_info':
        return {
          userid: 2,
          functions: [
            ...(this.conObservaciones ? [{ name: 'local_smo_guardar_observaciones' }] : []),
            ...(this.conAcceso ? [{ name: 'local_smo_enlace_acceso' }] : []),
          ],
        };
      case 'local_smo_enlace_acceso': {
        const userid = Number(d.get('userid'));
        if (!this.conAcceso) return { exception: 'x', errorcode: 'accessexception' };
        if (this.administradores.has(userid)) {
          return { exception: 'x', errorcode: 'cuentanopermitida' };
        }
        return {
          url: `https://moodle.example.com/local/smo/entrar.php?clave=k${userid}&curso=${d.get('courseid')}`,
        };
      }
      case 'local_smo_guardar_observaciones':
        for (let i = 0; d.has(`observaciones[${i}][studentid]`); i++) {
          this.observaciones.set(
            Number(d.get(`observaciones[${i}][studentid]`)),
            d.get(`observaciones[${i}][remarks]`)!,
          );
        }
        return 1;
      case 'gradereport_user_get_grade_items':
        return { usergrades: this.notas, warnings: [] };
      default:
        throw new Error(`Función no esperada: ${funcion}`);
    }
  }
}

const servicio = (cambios: Partial<Entorno> = {}) =>
  new MoodleService({
    MOODLE_URL: 'https://moodle.example.com/',
    MOODLE_TOKEN: 'token-de-prueba',
    MOODLE_CATEGORIA: 1,
    MOODLE_ROL_ESTUDIANTE: 5,
    MOODLE_ROL_PROFESOR: 3,
    ...cambios,
  } as Entorno);

type Subtema = { titulo: string; idSeccion?: number | null; tituloAnterior?: string };
const curso = (...subtemas: (string | Subtema)[]) => ({
  idCapacitacion: 3,
  tema: 'Riesgos & salud',
  fecha: '2027-01-15',
  hora: '14:30',
  duracionMinutos: 90,
  detalle: 'Con <b>práctica</b>',
  subtemas: subtemas.map((t) => ({
    descripcion: null,
    idSeccion: null,
    ...(typeof t === 'string' ? { titulo: t } : t),
  })),
});
const persona = (cedula: string, correo: string | null) => ({
  cedula,
  correo,
  nombres: 'Persona',
  apellidos: `Ficticia ${cedula}`,
});

describe('MoodleService', () => {
  let moodle: MoodleFalso;

  beforeEach(() => {
    moodle = new MoodleFalso();
    vi.stubGlobal('fetch', moodle.fetch);
    vi.spyOn(Logger.prototype, 'error').mockReturnValue(undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('da a los parámetros el formato de Moodle', () => {
    expect([...aFormulario({ a: [{ b: true, c: null }], d: ['x', 2] })]).toEqual([
      ['a[0][b]', '1'],
      ['d[0]', 'x'],
      ['d[1]', '2'],
    ]);
  });

  it('crea el curso con una sección por subtema y no lo duplica al repetir', async () => {
    const s = servicio();
    expect(await s.guardarCurso(curso('Uno & dos', 'Tres'))).toMatchObject({
      idCurso: 7,
      avisos: [],
    });
    expect(await s.guardarCurso(curso('Uno & dos', 'Tres'))).toMatchObject({
      idCurso: 7,
      avisos: [],
    });

    expect(moodle.veces('core_course_create_courses')).toBe(1);
    expect(moodle.titulos()).toEqual(['Uno & dos', 'Tres']);
    const { datos } = moodle.llamadas.find((l) => l.funcion === 'core_course_create_courses')!;
    expect(datos.get('courses[0][idnumber]')).toBe('smo-cap-3');
    // Medianoche en Ecuador (UTC-5)
    expect(datos.get('courses[0][startdate]')).toBe(
      String(Date.parse('2027-01-15T05:00:00Z') / 1000),
    );
    expect(datos.get('courses[0][summary]')).toBe(
      '<p>Con &lt;b&gt;práctica&lt;/b&gt;</p><p>Hora de inicio: 14:30 · Duración: 1 h 30 min</p>',
    );
    // El token nunca va en la dirección
    expect(moodle.llamadas.every((l) => !l.url.includes('token'))).toBe(true);
    expect(s.urlCurso(7)).toBe('https://moodle.example.com/course/view.php?id=7');
  });

  it('renombra y elimina secciones, pero conserva las que tienen contenido', async () => {
    const s = servicio();
    const { secciones } = await s.guardarCurso(curso('A', 'B', 'C', 'D'));
    const [a, b, c, d] = secciones;
    moodle.secciones.find((x) => x.name === 'D')!.modules.push({ id: 1 });

    // A y B intercambian sus títulos
    const { avisos, secciones: quedan } = await s.guardarCurso(
      curso(
        { titulo: 'B', idSeccion: a!, tituloAnterior: 'A' },
        { titulo: 'A', idSeccion: b!, tituloAnterior: 'B' },
      ),
      [
        { titulo: 'C', idSeccion: c! },
        { titulo: 'D', idSeccion: d! },
      ],
    );

    expect(quedan).toEqual([a, b]);
    expect(moodle.titulos()).toEqual(['B', 'A', 'D']);
    expect(avisos).toEqual([
      'La sección «D» sigue en Moodle porque ya tiene contenido: revísala allí.',
    ]);
  });

  it('reconoce la sección renombrada en Moodle y no le cambia el nombre', async () => {
    const s = servicio();
    const { secciones } = await s.guardarCurso(curso('A', 'B'));
    const [a, b] = secciones;
    moodle.secciones.find((x) => x.id === a)!.name = 'A (con ejercicios)';

    // Se edita otro subtema: la renombrada se respeta y no se duplica
    const editado = await s.guardarCurso(
      curso({ titulo: 'A', idSeccion: a! }, { titulo: 'B2', idSeccion: b!, tituloAnterior: 'B' }),
      [],
    );
    expect(editado.secciones).toEqual([a, b]);
    expect(moodle.titulos()).toEqual(['A (con ejercicios)', 'B2']);

    // Si se le cambia el título aquí, sí se renombra
    await s.guardarCurso(
      curso(
        { titulo: 'A nuevo', idSeccion: a!, tituloAnterior: 'A' },
        { titulo: 'B2', idSeccion: b! },
      ),
      [],
    );
    expect(moodle.titulos()).toEqual(['A nuevo', 'B2']);

    // Una sección borrada en Moodle se vuelve a crear
    moodle.secciones = moodle.secciones.filter((x) => x.id !== b);
    const repuesta = await s.guardarCurso(
      curso({ titulo: 'A nuevo', idSeccion: a! }, { titulo: 'B2', idSeccion: b! }),
    );
    expect(repuesta.secciones[0]).toBe(a);
    expect(repuesta.secciones[1]).not.toBe(b);
    expect(moodle.titulos()).toEqual(['A nuevo', 'B2']);
  });

  it('al reintentar completa lo que falta y avisa de lo que sobra', async () => {
    const s = servicio();
    await s.guardarCurso(curso('A', 'B'));
    const { avisos } = await s.guardarCurso(curso('A', 'Nuevo'));
    expect(moodle.titulos()).toEqual(['A', 'B', 'Nuevo']);
    expect(avisos).toEqual([
      'En Moodle hay secciones que no son de ningún subtema: «B». Revísalas allí.',
    ]);
  });

  it('matricula: reusa cuentas por cédula o correo, crea las que faltan y avisa del resto', async () => {
    moodle.cuentas = [
      { id: 1, username: '01', email: 'uno@example.com' },
      { id: 2, username: 'otro.usuario', email: 'dos@example.com' },
    ];
    const personas = [
      persona('01', 'uno@example.com'),
      persona('02', 'Dos@example.com'),
      persona('03', 'tres@example.com'),
      persona('04', null),
      persona('05', 'correo-malo'),
    ];
    const s = servicio();
    expect(await s.matricular(7, '2026-01-15', personas)).toEqual([
      '1 persona no se matriculó en Moodle porque no tiene correo registrado.',
      'Moodle no aceptó crear la cuenta de: Ficticia 05 Persona.',
    ]);
    expect(moodle.cuentas).toHaveLength(3);
    expect(moodle.matriculados.size).toBe(3);

    await s.matricular(7, '2026-01-15', personas.slice(0, 3));
    expect(moodle.cuentas).toHaveLength(3);
  });

  it('da el rol de profesor a quien registra, con la misma cuenta si también asiste', async () => {
    const s = servicio();
    const medico = persona('01', 'uno@example.com');
    expect(await s.asignarProfesor(7, '2026-01-15', medico)).toEqual([]);
    await s.matricular(7, '2026-01-15', [medico]);
    expect(moodle.cuentas).toHaveLength(1);
    expect(
      moodle.llamadas
        .filter((l) => l.funcion === 'enrol_manual_enrol_users')
        .map((l) => l.datos.get('enrolments[0][roleid]')),
    ).toEqual(['3', '5']);

    expect(await s.asignarProfesor(7, '2026-01-15', persona('02', null))).toEqual([
      'Persona Ficticia 02 no quedó como profesor en Moodle: revisa que tenga un correo válido registrado.',
    ]);
  });

  it('da el enlace para entrar a Moodle y crea la cuenta si falta', async () => {
    moodle.cuentas = [{ id: 1, username: '01', email: 'uno@example.com' }];
    const s = servicio();
    expect(await s.enlaceAcceso(persona('01', 'uno@example.com'), 7)).toBe(
      'https://moodle.example.com/local/smo/entrar.php?clave=k1&curso=7',
    );
    // Sin cuenta: se crea con la cédula, y sin curso lleva a la página principal
    expect(await s.enlaceAcceso(persona('02', 'dos@example.com'), null)).toMatch(/curso=0$/);
    expect(moodle.cuentas.map((c) => c.username)).toEqual(['01', '02']);

    await expect(s.enlaceAcceso(persona('03', null), null)).rejects.toThrow(
      'necesitas un correo registrado',
    );
    await expect(s.enlaceAcceso(persona('04', 'correo-malo'), null)).rejects.toThrow(
      BadRequestException,
    );
    moodle.administradores.add(1);
    await expect(s.enlaceAcceso(persona('01', 'uno@example.com'), 7)).rejects.toThrow(
      ForbiddenException,
    );
    moodle.conAcceso = false;
    await expect(s.enlaceAcceso(persona('02', 'dos@example.com'), 7)).rejects.toThrow(
      'local_smo 1.3',
    );
  });

  it('pasa la asistencia en una sola sesión y solo envía lo que cambia', async () => {
    const s = servicio();
    const { idCurso } = await s.guardarCurso(curso('A'));
    const personas = [persona('01', 'uno@example.com'), persona('02', 'dos@example.com')];
    await s.matricular(idCurso, '2026-01-15', personas);
    const [uno, dos] = moodle.cuentas.map((c) => c.id);
    const sinCuenta = persona('03', null);
    const pasar = (segunda: 'presente' | 'falta_justificada', observacion: string | null = null) =>
      s.pasarAsistencia(
        idCurso,
        { fecha: '2027-01-15', hora: '14:30', duracionMinutos: 90 },
        [
          { persona: personas[0]!, asistencia: 'retraso', observacion: null },
          { persona: personas[1]!, asistencia: segunda, observacion },
          { persona: sinCuenta, asistencia: 'presente', observacion: null },
        ],
        personas[0]!,
      );

    expect(await pasar('presente')).toEqual([
      'La asistencia de 1 persona queda solo en este sistema: no está matriculada en Moodle.',
    ]);
    expect([...moodle.marcas]).toEqual([
      [uno, 3],
      [dos, 1],
    ]);
    expect(moodle.veces('local_smo_guardar_observaciones')).toBe(0);
    await pasar('falta_justificada', 'Vacaciones');
    await pasar('falta_justificada', 'Vacaciones');
    expect([...moodle.observaciones]).toEqual([[dos, 'Vacaciones']]);
    expect(moodle.veces('local_smo_guardar_observaciones')).toBe(1);
    expect(moodle.marcas.get(dos!)).toBe(4);
    expect(moodle.veces('mod_attendance_update_user_status')).toBe(3);
    expect(moodle.veces('mod_attendance_add_attendance')).toBe(1);
    expect(moodle.sesiones).toHaveLength(1);
    // A la hora de la capacitación (Ecuador, UTC-5)
    const sesion = moodle.llamadas.find((l) => l.funcion === 'mod_attendance_add_session')!;
    expect(sesion.datos.get('sessiontime')).toBe(String(Date.parse('2027-01-15T19:30:00Z') / 1000));

    // Al corregirla, el motivo se borra
    await pasar('presente');
    expect(moodle.observaciones.get(dos!)).toBe('');

    moodle.conObservaciones = false;
    expect(await pasar('falta_justificada', 'Vacaciones')).toContain(
      'Los motivos de las ausencias no pasaron a Moodle: allí falta instalar el complemento del sistema (local_smo).',
    );

    moodle.estados = [];
    await expect(pasar('presente')).rejects.toThrow(ErrorMoodle);
  });

  it('la matrícula vale desde el día de la capacitación, si ya empezó', async () => {
    const s = servicio();
    const personas = [persona('01', 'uno@example.com')];
    await s.matricular(7, '2026-01-15', personas);
    await s.matricular(7, '2999-01-15', personas);
    expect(
      moodle.llamadas
        .filter((l) => l.funcion === 'enrol_manual_enrol_users')
        .map((l) => l.datos.get('enrolments[0][timestart]')),
    ).toEqual([String(Date.parse('2026-01-15T05:00:00Z') / 1000), null]);
  });

  it('elimina el curso si existe', async () => {
    const s = servicio();
    await s.guardarCurso(curso('A'));
    await s.eliminarCurso(3);
    await s.eliminarCurso(3);
    expect(moodle.curso).toBeNull();
    expect(moodle.veces('core_course_delete_courses')).toBe(1);
  });

  it('traduce los fallos de Moodle', async () => {
    const con = (respuesta: () => Promise<Response>) => {
      vi.stubGlobal('fetch', respuesta);
      return servicio().eliminarCurso(3);
    };
    const error = (errorcode: string) => () =>
      Promise.resolve(Response.json({ exception: 'x', errorcode, message: 'm' }));

    await expect(con(() => Promise.reject(new Error('red')))).rejects.toThrow(BadGatewayException);
    await expect(
      con(() => Promise.resolve(new Response('mantenimiento', { status: 503 }))),
    ).rejects.toThrow('Moodle no respondió');
    await expect(con(error('invalidtoken'))).rejects.toThrow(ServiceUnavailableException);
    await expect(con(error('otro'))).rejects.toThrow(ErrorMoodle);
  });

  it('sin dirección o sin token no está configurado', async () => {
    const s = servicio({ MOODLE_TOKEN: undefined });
    expect(s.configurado()).toBe(false);
    expect(s.urlCurso(7)).toBeNull();
    await expect(s.eliminarCurso(3)).rejects.toThrow('no está configurada');
    expect(moodle.llamadas).toHaveLength(0);
  });

  it('lee las notas sobre 10, sin la asistencia, con el total del curso', async () => {
    const item = (id: number, extra: object) => ({
      id,
      itemname: null,
      itemtype: 'mod',
      itemmodule: 'quiz',
      graderaw: null,
      grademin: 0,
      grademax: 10,
      ...extra,
    });
    moodle.notas = [
      {
        userid: 21,
        gradeitems: [
          item(1, { itemname: 'Evaluación', grademax: 20, graderaw: 15 }),
          item(2, { itemname: ' ', itemmodule: 'assign', graderaw: 9 }),
          item(3, {
            itemname: 'Asistencia',
            itemmodule: 'attendance',
            graderaw: 100,
            grademax: 100,
          }),
          item(4, { itemname: 'Parcial', itemtype: 'category', graderaw: 5 }),
          item(5, { itemtype: 'course', itemmodule: null, graderaw: 80, grademax: 100 }),
        ],
      },
      { userid: 22, gradeitems: [item(1, { itemname: 'Evaluación', grademax: 20 })] },
    ];
    const { items, notas } = await servicio().calificaciones(7);
    expect(items).toEqual([
      { id: 1, nombre: 'Evaluación' },
      { id: 2, nombre: 'Nota' },
    ]);
    expect(notas.get(21)).toEqual({
      items: new Map([
        [1, 7.5],
        [2, 9],
      ]),
      total: 8,
    });
    expect(notas.get(22)).toEqual({ items: new Map([[1, null]]), total: null });
    expect(moodle.llamadas[0]!.datos.get('courseid')).toBe('7');
  });
});
