import {
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalHeader,
  SkeletonText,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import type { DetalleAuditoria } from '@smo/shared';
import type { ReactNode } from 'react';

import { useDetalleAuditoria } from '../../lib/consultas-logs';
import { formatearFechaHora } from '../../lib/fecha';
import { AccionTag, CeldaUsuario } from './ComponentesLogs';
import { filasCambios, navegador, textoValor } from './formato-logs';

interface ModalDetalleAuditoriaProps {
  id: string;
  onCerrar: () => void;
}

/** Todo lo que guardó un registro de auditoría, con el cambio campo por campo. */
export function ModalDetalleAuditoria({ id, onCerrar }: ModalDetalleAuditoriaProps) {
  const detalle = useDetalleAuditoria(id);
  const titulo = `Registro de auditoría #${id}`;

  return (
    <ComposedModal open size="md" className="smo-modal" aria-label={titulo} onClose={onCerrar}>
      <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onCerrar} />
      <ModalBody className="smo-logs__detalle">
        {detalle.isPending ? (
          <SkeletonText paragraph lineCount={8} />
        ) : detalle.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se pudo cargar el registro"
            subtitle="Inténtalo de nuevo."
          />
        ) : (
          <ContenidoDetalle registro={detalle.data} />
        )}
      </ModalBody>
    </ComposedModal>
  );
}

function ContenidoDetalle({ registro: r }: { registro: DetalleAuditoria }) {
  const datos: [string, ReactNode][] = [
    ['Fecha y hora', formatearFechaHora(r.fecha)],
    ['Usuario', <CeldaUsuario key="u" usuario={r.usuario} usuarioIntentado={r.usuarioIntentado} />],
    ['Acción', <AccionTag key="a" accion={r.accion} />],
    ['Módulo', r.modulo],
    ...(r.entidad
      ? [['Registro', `${r.entidad}${r.idEntidad ? ` #${r.idEntidad}` : ''}`] as [string, string]]
      : []),
    ...(r.paciente
      ? [['Paciente', `${r.paciente.nombre} · ${r.paciente.cedula}`] as [string, string]]
      : []),
    ['Descripción', r.descripcion ?? '—'],
    ['IP', r.ip ?? '—'],
    ...(r.idSesion ? [['Sesión', `#${r.idSesion}`] as [string, string]] : []),
    ...(r.agenteUsuario
      ? [['Navegador', navegador(r.agenteUsuario) ?? r.agenteUsuario] as [string, string]]
      : []),
  ];
  const filas = filasCambios(r.valorAnterior, r.valorNuevo);
  const hayCambios = r.valorAnterior !== null || r.valorNuevo !== null;

  return (
    <>
      <dl className="smo-logs__datos">
        {datos.map(([termino, valor]) => (
          <div key={termino}>
            <dt>{termino}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>

      {hayCambios && (
        <section aria-labelledby="titulo-cambios">
          <h4 id="titulo-cambios" className="smo-logs__subtitulo">
            Cambios
          </h4>
          {filas ? (
            <Table size="sm" aria-labelledby="titulo-cambios">
              <TableHead>
                <TableRow>
                  <TableHeader>Campo</TableHeader>
                  <TableHeader>Antes</TableHeader>
                  <TableHeader>Después</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {filas.map((f) => (
                  <TableRow key={f.campo} className={f.cambio ? 'smo-logs__cambio' : undefined}>
                    <TableCell>{f.campo}</TableCell>
                    <TableCell>{f.antes}</TableCell>
                    <TableCell>{f.despues}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <dl className="smo-logs__datos">
              <div>
                <dt>Antes</dt>
                <dd>
                  <pre>{textoValor(r.valorAnterior)}</pre>
                </dd>
              </div>
              <div>
                <dt>Después</dt>
                <dd>
                  <pre>{textoValor(r.valorNuevo)}</pre>
                </dd>
              </div>
            </dl>
          )}
        </section>
      )}
    </>
  );
}
