import {
  DataTableSkeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tile,
} from '@carbon/react';
import { NOMBRES_MES } from '@smo/shared';

import { useCapacitaciones } from '../lib/consultas-capacitaciones';
import { duracionMinutos } from '../lib/formato';
import { EstadoError } from './EstadoError';

interface Resumen {
  capacitaciones: number;
  minutos: number;
  participantes: number;
}

const CERO: Resumen = { capacitaciones: 0, minutos: 0, participantes: 0 };

/** Resumen anual: por mes, cuántas capacitaciones, cuántas horas y cuántos participantes. */
export function ReporteCapacitaciones({ anio }: { anio: number }) {
  const consulta = useCapacitaciones(anio);

  if (consulta.isPending) {
    return (
      <DataTableSkeleton columnCount={4} rowCount={6} showHeader={false} showToolbar={false} />
    );
  }
  if (consulta.isError) {
    return (
      <EstadoError
        titulo="No se pudo cargar el reporte"
        reintentando={consulta.isFetching}
        onReintentar={() => void consulta.refetch()}
      />
    );
  }

  const meses: Resumen[] = NOMBRES_MES.map(() => ({ ...CERO }));
  for (const c of consulta.data) {
    const m = meses[Number(c.fecha.slice(5, 7)) - 1];
    if (!m) continue;
    m.capacitaciones += 1;
    m.minutos += c.duracionMinutos;
    m.participantes += c.matriculados;
  }
  const total = meses.reduce(
    (t, m) => ({
      capacitaciones: t.capacitaciones + m.capacitaciones,
      minutos: t.minutos + m.minutos,
      participantes: t.participantes + m.participantes,
    }),
    CERO,
  );
  const horas = (minutos: number) => (minutos ? duracionMinutos(minutos) : '—');

  return (
    <>
      <div className="smo-indicadores">
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Capacitaciones</span>
          <strong className="smo-indicador__valor">{total.capacitaciones}</strong>
          <span className="smo-indicador__detalle">en {anio}</span>
        </Tile>
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Tiempo de capacitación</span>
          <strong className="smo-indicador__valor">{horas(total.minutos)}</strong>
          <span className="smo-indicador__detalle">sumando todas</span>
        </Tile>
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Participantes</span>
          <strong className="smo-indicador__valor">{total.participantes}</strong>
          <span className="smo-indicador__detalle">matriculados en el año</span>
        </Tile>
      </div>

      <div className="smo-tabla-desplazable">
        <Table size="sm" aria-label={`Capacitaciones por mes en ${anio}`}>
          <TableHead>
            <TableRow>
              <TableHeader>Mes</TableHeader>
              <TableHeader>Capacitaciones</TableHeader>
              <TableHeader>Duración total</TableHeader>
              <TableHeader>Participantes</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {meses.map((m, i) => (
              <TableRow key={NOMBRES_MES[i]}>
                <TableCell>{NOMBRES_MES[i]}</TableCell>
                <TableCell className="smo-numero">{m.capacitaciones}</TableCell>
                <TableCell className="smo-numero">{horas(m.minutos)}</TableCell>
                <TableCell className="smo-numero">{m.participantes}</TableCell>
              </TableRow>
            ))}
            <TableRow className="smo-fila-total">
              <TableCell>Total</TableCell>
              <TableCell className="smo-numero">{total.capacitaciones}</TableCell>
              <TableCell className="smo-numero">{horas(total.minutos)}</TableCell>
              <TableCell className="smo-numero">{total.participantes}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </>
  );
}
