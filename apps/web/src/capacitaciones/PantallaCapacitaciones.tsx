import { Add, Education, Launch, Report } from '@carbon/icons-react';
import { Button, Heading, InlineNotification, Select, SelectItem, Tile } from '@carbon/react';
import { type Capacitacion, NOMBRES_MES } from '@smo/shared';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { useCrearEnMoodle, useEntrarAMoodle } from '../lib/consultas-capacitaciones';
import { dayjs, ZONA_HORARIA } from '../lib/fecha';
import { ancla } from '../tutoriales/ancla';
import { mensajeDeError } from './formulario-capacitacion';
import { ModalAsistencia } from './ModalAsistencia';
import { type Accion, ModalEditar, ModalEliminar, ModalVer } from './ModalesCapacitacion';
import { ModalNuevaCapacitacion } from './ModalNuevaCapacitacion';
import { ReporteCapacitaciones } from './ReporteCapacitaciones';
import { TablaCapacitaciones } from './TablaCapacitaciones';

// Otras funciones → Capacitaciones: las capacitaciones del mes (registrar, ver, editar,
// eliminar), con su curso de Moodle, y el reporte anual.

interface Aviso {
  tipo: 'success' | 'warning' | 'error';
  titulo: string;
  detalles: string[];
  /** Capacitación con su curso recién creado en Moodle: ahí se cargan el material y las evaluaciones. */
  curso?: number | null;
}

/** Selector de año y, en la vista de capacitaciones, de mes. Cambia al elegir. */
function SelectorPeriodo({
  anio,
  mes,
  onCambiar,
}: {
  anio: number;
  mes: number | null;
  onCambiar: (anio: number, mes: number | null) => void;
}) {
  const actual = dayjs().tz(ZONA_HORARIA).year();
  const anios = Array.from({ length: 5 }, (_, i) => actual - i);
  return (
    <div className="smo-capacitaciones__periodo" {...ancla('capacitaciones.periodo')}>
      {mes !== null && (
        <Select
          id="capacitaciones-mes"
          labelText="Mes"
          value={String(mes)}
          onChange={(e) => onCambiar(anio, Number(e.target.value))}
        >
          {NOMBRES_MES.map((m, i) => (
            <SelectItem key={m} value={String(i + 1)} text={m} />
          ))}
        </Select>
      )}
      <Select
        id="capacitaciones-anio"
        labelText="Año"
        value={String(anio)}
        onChange={(e) => onCambiar(Number(e.target.value), mes)}
      >
        {anios.map((a) => (
          <SelectItem key={a} value={String(a)} text={String(a)} />
        ))}
      </Select>
    </div>
  );
}

/** Pantalla Capacitaciones (/medico/capacitaciones). Se carga de forma perezosa. */
export default function PantallaCapacitaciones() {
  const hoy = dayjs().tz(ZONA_HORARIA);
  // La vista, el año y el mes van en la URL: se conservan al recargar o volver
  const [parametros, setParametros] = useSearchParams();
  const vista = parametros.get('vista') === 'reportes' ? 'reportes' : 'capacitaciones';
  const anio = Number(parametros.get('anio')) || hoy.year();
  const mes = Math.min(12, Math.max(1, Number(parametros.get('mes')) || hoy.month() + 1));

  const [accion, setAccion] = useState<Accion | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const crearEnMoodle = useCrearEnMoodle();
  const entrarAMoodle = useEntrarAMoodle();

  const ir = (cambios: Record<string, string>) =>
    setParametros(
      (actuales) => {
        const nuevos = new URLSearchParams(actuales);
        for (const [clave, valor] of Object.entries(cambios)) nuevos.set(clave, valor);
        return nuevos;
      },
      { replace: true },
    );

  /** Si la capacitación quedó en otro mes, se muestra ese mes. */
  const mostrarMesDe = (fecha: string) => {
    const [a, m] = fecha.split('-').map(Number);
    if (a !== anio || m !== mes) ir({ anio: String(a), mes: String(m) });
  };

  /** `detalles`: lo que hay que revisar en Moodle, aunque la operación haya salido bien. */
  const terminar = (titulo: string, detalles: string[] = [], curso?: number | null) => {
    setAccion(null);
    setAviso({ tipo: detalles.length > 0 ? 'warning' : 'success', titulo, detalles, curso });
  };

  const llevarAMoodle = (c: Capacitacion) => {
    setAviso(null);
    crearEnMoodle.mutate(c.id, {
      onSuccess: ({ avisos, moodle }) =>
        terminar(`Curso de «${c.tema}» creado en Moodle`, avisos, moodle.url ? c.id : null),
      onError: (error) =>
        setAviso({
          tipo: 'error',
          titulo: `No se creó en Moodle el curso de «${c.tema}»`,
          detalles: [mensajeDeError(error)],
        }),
    });
  };

  /** Entra a Moodle con la cuenta propia, sin contraseña; con una capacitación, a su curso. */
  const irAMoodle = (idCapacitacion: number | null) => {
    // La pestaña se abre al hacer clic (después, el navegador la bloquearía) y luego va al enlace
    const pestana = window.open('', '_blank');
    if (pestana) pestana.opener = null;
    entrarAMoodle.mutate(idCapacitacion, {
      onSuccess: ({ url }) => {
        if (pestana) pestana.location.href = url;
        else window.location.assign(url);
      },
      onError: (error) => {
        pestana?.close();
        setAviso({
          tipo: 'error',
          titulo: 'No se pudo entrar a Moodle',
          detalles: [mensajeDeError(error)],
        });
      },
    });
  };

  return (
    <div className="smo-capacitaciones">
      <Tile className="smo-contenedor smo-acciones">
        <Button
          kind={vista === 'capacitaciones' ? 'primary' : 'tertiary'}
          renderIcon={Education}
          aria-current={vista === 'capacitaciones' ? 'page' : undefined}
          onClick={() => ir({ vista: 'capacitaciones' })}
        >
          Capacitaciones
        </Button>
        <Button
          {...ancla('capacitaciones.reportes')}
          kind={vista === 'reportes' ? 'primary' : 'tertiary'}
          renderIcon={Report}
          aria-current={vista === 'reportes' ? 'page' : undefined}
          onClick={() => {
            setAviso(null);
            ir({ vista: 'reportes' });
          }}
        >
          Reportes
        </Button>
        <Button
          {...ancla('capacitaciones.ir-moodle')}
          kind="tertiary"
          renderIcon={Launch}
          disabled={entrarAMoodle.isPending}
          onClick={() => {
            setAviso(null);
            irAMoodle(null);
          }}
        >
          {entrarAMoodle.isPending ? 'Entrando a Moodle…' : 'Ir a Moodle'}
        </Button>
      </Tile>

      <Tile className="smo-contenedor">
        <header className="smo-capacitaciones__cabecera">
          <div>
            <Heading className="smo-reporte__titulo">
              {vista === 'reportes' ? `Reporte de capacitaciones · ${anio}` : 'Capacitaciones'}
            </Heading>
            <p className="smo-ayuda">
              {vista === 'reportes'
                ? 'Datos y gráficos de las capacitaciones del año y de la asistencia del personal.'
                : 'Capacitaciones dictadas al personal en el mes elegido.'}
            </p>
          </div>
          <div className="smo-capacitaciones__herramientas">
            <SelectorPeriodo
              anio={anio}
              mes={vista === 'reportes' ? null : mes}
              onCambiar={(a, m) => ir({ anio: String(a), ...(m && { mes: String(m) }) })}
            />
            {vista === 'capacitaciones' && (
              <Button
                {...ancla('capacitaciones.nueva')}
                renderIcon={Add}
                onClick={() => {
                  setAviso(null);
                  setAccion({ tipo: 'crear' });
                }}
              >
                Nueva capacitación
              </Button>
            )}
          </div>
        </header>

        {aviso && (
          <div className="smo-aviso-capacitacion">
            <InlineNotification
              kind={aviso.tipo}
              lowContrast
              role="status"
              title={aviso.titulo}
              subtitle={aviso.detalles.join(' ')}
              onClose={() => setAviso(null)}
            />
            {aviso.curso && (
              <Button
                kind="tertiary"
                size="md"
                renderIcon={Launch}
                disabled={entrarAMoodle.isPending}
                onClick={() => irAMoodle(aviso.curso!)}
              >
                Agregar material y evaluaciones en Moodle
              </Button>
            )}
          </div>
        )}

        {vista === 'reportes' ? (
          <ReporteCapacitaciones anio={anio} />
        ) : (
          <TablaCapacitaciones
            anio={anio}
            mes={mes}
            onAccion={(a) => {
              setAviso(null);
              setAccion(a);
            }}
            creandoEnMoodle={crearEnMoodle.isPending ? crearEnMoodle.variables : null}
            onCrearEnMoodle={llevarAMoodle}
            onAbrirEnMoodle={(c) => irAMoodle(c.id)}
          />
        )}
      </Tile>

      {accion?.tipo === 'ver' ? (
        <ModalVer
          capacitacion={accion.capacitacion}
          onCerrar={() => setAccion(null)}
          onEditar={() => setAccion({ tipo: 'editar', capacitacion: accion.capacitacion })}
        />
      ) : accion?.tipo === 'asistencia' ? (
        <ModalAsistencia
          capacitacion={accion.capacitacion}
          onCerrar={() => setAccion(null)}
          onGuardada={(c) =>
            terminar(
              `Asistencia de «${c.tema}» guardada: ${c.asistieron} de ${c.matriculados}`,
              c.avisos,
            )
          }
        />
      ) : accion?.tipo === 'eliminar' ? (
        <ModalEliminar
          capacitacion={accion.capacitacion}
          onCerrar={() => setAccion(null)}
          onEliminada={() => terminar(`Capacitación «${accion.capacitacion.tema}» eliminada`)}
        />
      ) : accion?.tipo === 'editar' ? (
        <ModalEditar
          capacitacion={accion.capacitacion}
          onCerrar={() => setAccion(null)}
          onGuardada={(c) => {
            terminar(`Capacitación «${c.tema}» guardada`, c.avisos);
            mostrarMesDe(c.fecha);
          }}
        />
      ) : accion ? (
        <ModalNuevaCapacitacion
          // Hoy, o el primer día del mes elegido si es un mes futuro
          fechaInicial={[hoy.format('YYYY-MM-DD'), `${anio}-${String(mes).padStart(2, '0')}-01`]
            .sort()
            .at(-1)!}
          onCerrar={() => setAccion(null)}
          onRegistrada={(c) => {
            terminar(`Capacitación «${c.tema}» registrada`, c.avisos, c.moodle.url ? c.id : null);
            mostrarMesDe(c.fecha);
          }}
        />
      ) : null}
    </div>
  );
}
