import {
  CloudUpload,
  Edit,
  Education,
  Launch,
  ListChecked,
  TaskComplete,
  TrashCan,
  View,
} from '@carbon/icons-react';
import {
  Button,
  DataTableSkeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { type Capacitacion, capacitacionIniciada, NOMBRES_MES } from '@smo/shared';

import { useCapacitaciones } from '../lib/consultas-capacitaciones';
import { formatearDia } from '../lib/fecha';
import { duracionMinutos } from '../lib/formato';
import { ancla } from '../tutoriales/ancla';
import { EstadoError } from './EstadoError';
import type { Accion } from './ModalesCapacitacion';

/** Botón de solo ícono; el título aparece al pasar el cursor. */
function BotonIcono({
  icono,
  titulo,
  ...resto
}: {
  icono: typeof Edit;
  titulo: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <Button
      kind="ghost"
      size="sm"
      hasIconOnly
      renderIcon={icono}
      iconDescription={titulo}
      tooltipPosition="left"
      {...resto}
    />
  );
}

/**
 * El curso de Moodle: si está creado, el botón para abrirlo (con la cuenta propia, sin contraseña);
 * si quedó pendiente, el botón para crearlo.
 */
function CursoMoodle({
  capacitacion: { tema, moodle },
  creando,
  onCrear,
  onAbrir,
}: {
  capacitacion: Capacitacion;
  creando: boolean;
  onCrear: () => void;
  onAbrir: () => void;
}) {
  if (moodle.estado === 'no_configurado') return '—';
  if (moodle.url) {
    return <BotonIcono icono={Launch} titulo={`Abrir en Moodle ${tema}`} onClick={onAbrir} />;
  }
  return (
    <BotonIcono
      icono={CloudUpload}
      titulo={creando ? `Creando en Moodle ${tema}…` : `Pendiente: crear en Moodle ${tema}`}
      disabled={creando}
      onClick={onCrear}
    />
  );
}

/** Tabla de las capacitaciones del mes: su asistencia, su curso de Moodle y Ver, Editar y Eliminar. */
export function TablaCapacitaciones({
  anio,
  mes,
  onAccion,
  creandoEnMoodle,
  onCrearEnMoodle,
  onAbrirEnMoodle,
}: {
  anio: number;
  mes: number;
  onAccion: (accion: Accion) => void;
  /** Id de la capacitación que se está creando en Moodle. */
  creandoEnMoodle: number | null;
  onCrearEnMoodle: (capacitacion: Capacitacion) => void;
  /** Entra al curso de Moodle con la cuenta propia. */
  onAbrirEnMoodle: (capacitacion: Capacitacion) => void;
}) {
  const consulta = useCapacitaciones(anio, mes);
  const periodo = `${NOMBRES_MES[mes - 1]} ${anio}`;

  if (consulta.isPending) {
    return (
      <DataTableSkeleton columnCount={6} rowCount={4} showHeader={false} showToolbar={false} />
    );
  }
  if (consulta.isError) {
    return (
      <EstadoError
        titulo="No se pudieron cargar las capacitaciones"
        reintentando={consulta.isFetching}
        onReintentar={() => void consulta.refetch()}
      />
    );
  }

  const lista = consulta.data;
  if (lista.length === 0) {
    return (
      <div className="smo-admin__vacio">
        <Education size={32} aria-hidden="true" />
        <p>No hay capacitaciones registradas en {periodo}.</p>
      </div>
    );
  }

  const conMoodle = lista.some((c) => c.moodle.estado !== 'no_configurado');

  return (
    <div className="smo-tabla-desplazable" {...ancla('capacitaciones.tabla')}>
      <Table size="lg" aria-label={`Capacitaciones de ${periodo}`}>
        <TableHead>
          <TableRow>
            <TableHeader>Fecha y hora</TableHeader>
            <TableHeader>Tema</TableHeader>
            <TableHeader>Duración</TableHeader>
            <TableHeader>Número de participantes</TableHeader>
            <TableHeader>Asistencia</TableHeader>
            {conMoodle && <TableHeader>Moodle</TableHeader>}
            <TableHeader>
              <span className="cds--visually-hidden">Opciones</span>
            </TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {lista.map((c) => (
            <TableRow key={c.id}>
              <TableCell>
                {formatearDia(c.fecha)} <span className="smo-ayuda">{c.hora}</span>
              </TableCell>
              <TableCell className="smo-admin__nombre">{c.tema}</TableCell>
              <TableCell>{duracionMinutos(c.duracionMinutos)}</TableCell>
              <TableCell className="smo-numero">{c.matriculados}</TableCell>
              <TableCell>
                {/* Se toma desde el día de la capacitación */}
                {capacitacionIniciada(c.fecha) ? (
                  <BotonIcono
                    icono={c.asistieron === null ? ListChecked : TaskComplete}
                    titulo={
                      c.asistieron === null
                        ? `Registrar asistencia de ${c.tema}`
                        : `Asistencia de ${c.tema}: ${c.asistieron} de ${c.matriculados}`
                    }
                    onClick={() => onAccion({ tipo: 'asistencia', capacitacion: c })}
                  />
                ) : (
                  '—'
                )}
              </TableCell>
              {conMoodle && (
                <TableCell>
                  <CursoMoodle
                    capacitacion={c}
                    creando={creandoEnMoodle === c.id}
                    onCrear={() => onCrearEnMoodle(c)}
                    onAbrir={() => onAbrirEnMoodle(c)}
                  />
                </TableCell>
              )}
              <TableCell className="smo-celda-accion">
                <BotonIcono
                  icono={View}
                  titulo={`Ver ${c.tema}`}
                  onClick={() => onAccion({ tipo: 'ver', capacitacion: c })}
                />
                <BotonIcono
                  icono={Edit}
                  titulo={`Editar ${c.tema}`}
                  onClick={() => onAccion({ tipo: 'editar', capacitacion: c })}
                />
                {/* Desde el día de inicio el curso está abierto en Moodle: ya no se elimina */}
                {capacitacionIniciada(c.fecha) ? (
                  <BotonIcono
                    icono={TrashCan}
                    titulo={`No se puede eliminar ${c.tema}: ya empezó`}
                    disabled
                  />
                ) : (
                  <BotonIcono
                    icono={TrashCan}
                    titulo={`Eliminar ${c.tema}`}
                    onClick={() => onAccion({ tipo: 'eliminar', capacitacion: c })}
                  />
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
