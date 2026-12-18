import { Edit, Education, TrashCan, View } from '@carbon/icons-react';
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
import { capacitacionIniciada, NOMBRES_MES } from '@smo/shared';

import { useCapacitaciones } from '../lib/consultas-capacitaciones';
import { formatearDia } from '../lib/fecha';
import { duracionMinutos } from '../lib/formato';
import { EstadoError } from './EstadoError';
import type { Accion } from './ModalesCapacitacion';

/** Tabla de las capacitaciones del mes, con Ver, Editar y Eliminar. */
export function TablaCapacitaciones({
  anio,
  mes,
  onAccion,
}: {
  anio: number;
  mes: number;
  onAccion: (accion: Accion) => void;
}) {
  const consulta = useCapacitaciones(anio, mes);
  const periodo = `${NOMBRES_MES[mes - 1]} ${anio}`;

  if (consulta.isPending) {
    return (
      <DataTableSkeleton columnCount={5} rowCount={4} showHeader={false} showToolbar={false} />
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

  const boton = (icono: typeof Edit, descripcion: string, accion: () => void, disabled = false) => (
    <Button
      kind="ghost"
      size="sm"
      hasIconOnly
      renderIcon={icono}
      iconDescription={descripcion}
      tooltipPosition="left"
      disabled={disabled}
      onClick={accion}
    />
  );

  return (
    <div className="smo-tabla-desplazable">
      <Table size="lg" aria-label={`Capacitaciones de ${periodo}`}>
        <TableHead>
          <TableRow>
            <TableHeader>Fecha de capacitación</TableHeader>
            <TableHeader>Tema</TableHeader>
            <TableHeader>Duración</TableHeader>
            <TableHeader>Número de participantes</TableHeader>
            <TableHeader>
              <span className="cds--visually-hidden">Opciones</span>
            </TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {lista.map((c) => (
            <TableRow key={c.id}>
              <TableCell>{formatearDia(c.fecha)}</TableCell>
              <TableCell className="smo-admin__nombre">{c.tema}</TableCell>
              <TableCell>{duracionMinutos(c.duracionMinutos)}</TableCell>
              <TableCell className="smo-numero">{c.matriculados}</TableCell>
              <TableCell className="smo-celda-accion">
                {boton(View, `Ver ${c.tema}`, () => onAccion({ tipo: 'ver', capacitacion: c }))}
                {boton(Edit, `Editar ${c.tema}`, () =>
                  onAccion({ tipo: 'editar', capacitacion: c }),
                )}
                {/* Desde el día de inicio el curso está abierto en Moodle: ya no se elimina */}
                {capacitacionIniciada(c.fecha)
                  ? boton(
                      TrashCan,
                      `No se puede eliminar ${c.tema}: ya empezó`,
                      () => undefined,
                      true,
                    )
                  : boton(TrashCan, `Eliminar ${c.tema}`, () =>
                      onAccion({ tipo: 'eliminar', capacitacion: c }),
                    )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
