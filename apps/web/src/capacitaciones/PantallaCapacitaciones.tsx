import { Add, Education, Report } from '@carbon/icons-react';
import { Button, Heading, InlineNotification, Select, SelectItem, Tile } from '@carbon/react';
import { NOMBRES_MES } from '@smo/shared';
import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { dayjs, ZONA_HORARIA } from '../lib/fecha';
import { type Accion, ModalEditar, ModalEliminar, ModalVer } from './ModalesCapacitacion';
import { ModalNuevaCapacitacion } from './ModalNuevaCapacitacion';
import { ReporteCapacitaciones } from './ReporteCapacitaciones';
import { TablaCapacitaciones } from './TablaCapacitaciones';

// Otras funciones → Capacitaciones: las capacitaciones del mes (registrar, ver, editar,
// eliminar) y el reporte anual. Más adelante, vinculada con Moodle.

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
    <div className="smo-capacitaciones__periodo">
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
  const [aviso, setAviso] = useState<string | null>(null);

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

  const terminar = (mensaje: string) => {
    setAccion(null);
    setAviso(mensaje);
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
      </Tile>

      <Tile className="smo-contenedor">
        <header className="smo-capacitaciones__cabecera">
          <div>
            <Heading className="smo-reporte__titulo">
              {vista === 'reportes' ? `Reporte de capacitaciones · ${anio}` : 'Capacitaciones'}
            </Heading>
            <p className="smo-ayuda">
              {vista === 'reportes'
                ? 'Resumen por mes de las capacitaciones registradas en el año.'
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

        {aviso && vista === 'capacitaciones' && (
          <InlineNotification
            kind="success"
            lowContrast
            role="status"
            title={aviso}
            onClose={() => setAviso(null)}
          />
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
          />
        )}
      </Tile>

      {accion?.tipo === 'ver' ? (
        <ModalVer
          capacitacion={accion.capacitacion}
          onCerrar={() => setAccion(null)}
          onEditar={() => setAccion({ tipo: 'editar', capacitacion: accion.capacitacion })}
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
            terminar(`Capacitación «${c.tema}» guardada`);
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
            terminar(`Capacitación «${c.tema}» registrada`);
            mostrarMesDe(c.fecha);
          }}
        />
      ) : null}
    </div>
  );
}
