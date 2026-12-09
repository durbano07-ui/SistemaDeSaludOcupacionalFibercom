import { DocumentView } from '@carbon/icons-react';
import {
  Button,
  DataTableSkeleton,
  InlineNotification,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { TAMANO_PAGINA_LOGS } from '@smo/shared';
import { useState } from 'react';

import { type FiltrosAuditoriaWeb, useAuditoria } from '../../lib/consultas-logs';
import { formatearFechaHora } from '../../lib/fecha';
import { AccionTag, CeldaUsuario, Paginacion } from './ComponentesLogs';
import { ModalDetalleAuditoria } from './ModalDetalleAuditoria';

interface TablaAuditoriaProps {
  /** Al cambiar los filtros se vuelve a la página 1. */
  filtros: FiltrosAuditoriaWeb;
  titulo: string;
  /** Texto cuando no hay registros. */
  vacio: string;
}

/** Registros de auditoría paginados, con su detalle en un modal. */
export function TablaAuditoria({ filtros, titulo, vacio }: TablaAuditoriaProps) {
  // La página vale para unos filtros: si cambian, se vuelve a la 1
  const claveFiltros = JSON.stringify(filtros);
  const [paginaDe, setPaginaDe] = useState({ claveFiltros, pagina: 1 });
  const pagina = paginaDe.claveFiltros === claveFiltros ? paginaDe.pagina : 1;
  const setPagina = (nueva: number) => setPaginaDe({ claveFiltros, pagina: nueva });
  const [abierto, setAbierto] = useState<string | null>(null);
  const consulta = useAuditoria(filtros, pagina);

  if (consulta.isError) {
    return (
      <InlineNotification
        kind="error"
        lowContrast
        hideCloseButton
        title="No se pudo cargar la auditoría"
        subtitle="Revisa los filtros e inténtalo de nuevo."
      />
    );
  }
  if (!consulta.data) {
    // Pendiente, o deshabilitada por un rango al revés (lo marca el filtro)
    return consulta.isFetching || consulta.isPending ? (
      <DataTableSkeleton columnCount={6} rowCount={8} showHeader={false} showToolbar={false} />
    ) : null;
  }
  const { registros, total } = consulta.data;
  if (total === 0) {
    return <p className="smo-admin__vacio">{vacio}</p>;
  }

  return (
    <>
      <div className="smo-tabla-desplazable">
        <Table size="md" aria-label={titulo} className="smo-logs__tabla">
          <TableHead>
            <TableRow>
              <TableHeader>Fecha y hora</TableHeader>
              <TableHeader>Usuario</TableHeader>
              <TableHeader>Acción</TableHeader>
              <TableHeader>Módulo</TableHeader>
              <TableHeader>Descripción</TableHeader>
              <TableHeader>IP</TableHeader>
              <TableHeader>
                <span className="cds--visually-hidden">Detalle</span>
              </TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {registros.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="smo-logs__fecha">{formatearFechaHora(r.fecha)}</TableCell>
                <TableCell>
                  <CeldaUsuario usuario={r.usuario} usuarioIntentado={r.usuarioIntentado} />
                </TableCell>
                <TableCell>
                  <AccionTag accion={r.accion} />
                </TableCell>
                <TableCell>{r.modulo}</TableCell>
                <TableCell>
                  {r.descripcion ?? '—'}
                  {r.paciente && (
                    <span className="smo-logs__secundario">
                      Paciente: {r.paciente.nombre} · {r.paciente.cedula}
                    </span>
                  )}
                </TableCell>
                <TableCell>{r.ip ?? '—'}</TableCell>
                <TableCell className="smo-celda-accion">
                  <Button
                    kind="ghost"
                    size="sm"
                    hasIconOnly
                    renderIcon={DocumentView}
                    iconDescription={`Ver el detalle del registro #${r.id}${r.tieneCambios ? ' (con cambios)' : ''}`}
                    tooltipPosition="left"
                    className={r.tieneCambios ? 'smo-logs__con-cambios' : undefined}
                    onClick={() => setAbierto(r.id)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Paginacion
        etiqueta={`Paginación de ${titulo.toLowerCase()}`}
        pagina={pagina}
        tamano={TAMANO_PAGINA_LOGS}
        total={total}
        cargando={consulta.isPlaceholderData}
        onCambiar={setPagina}
      />
      {abierto && <ModalDetalleAuditoria id={abierto} onCerrar={() => setAbierto(null)} />}
    </>
  );
}
