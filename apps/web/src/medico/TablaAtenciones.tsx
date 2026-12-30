import {
  Link,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
} from '@carbon/react';
import type { AtencionListada, EnvioRealizado, TipoDocumento } from '@smo/shared';

import { formatearFecha, formatearFechaHora } from '../lib/fecha';
import { ancla } from '../tutoriales/ancla';

interface TablaAtencionesProps {
  atenciones: AtencionListada[];
  etiqueta: string;
  /** Pestaña "Atenciones": enlaces "Ver receta / Ver certificado". */
  onVer?: (idAtencion: number, tipo: TipoDocumento) => void;
  /**
   * Pestaña "Consultas anteriores": columna Fecha (solo la fecha) y, en vez de receta y
   * certificado, un enlace "Ver atención".
   */
  onVerAtencion?: (idAtencion: number) => void;
}

/** Etiqueta "Receta enviada" / "Certificado enviado" con la fecha y el correo al pasar el ratón. */
function EtiquetaEnviado({ envio, texto }: { envio: EnvioRealizado | null; texto: string }) {
  if (!envio) return null;
  return (
    // El title va en un span: Tag de Carbon reemplaza el suyo por el texto de la etiqueta
    <span title={`${texto} el ${formatearFechaHora(envio.fecha).slice(0, 16)} a ${envio.correo}`}>
      <Tag type="green" size="sm">
        {texto}
      </Tag>
    </span>
  );
}

/** Tabla de atenciones; se desplaza dentro de su caja en pantallas pequeñas. */
export function TablaAtenciones({
  atenciones,
  etiqueta,
  onVer,
  onVerAtencion,
}: TablaAtencionesProps) {
  const conFecha = onVerAtencion !== undefined;
  const enlace = (a: AtencionListada, tipo: TipoDocumento, texto: string) =>
    onVer ? (
      <Link
        href="#"
        onClick={(evento) => {
          evento.preventDefault();
          onVer(a.id, tipo);
        }}
      >
        {texto}
      </Link>
    ) : (
      'Sí'
    );

  return (
    <div className="smo-tabla-desplazable" {...ancla('atenciones.lista')}>
      <Table size="md" aria-label={etiqueta}>
        <TableHead>
          <TableRow>
            <TableHeader>{conFecha ? 'Paciente' : 'Nombre del paciente'}</TableHeader>
            <TableHeader>Cédula</TableHeader>
            {conFecha ? <TableHeader>Fecha</TableHeader> : <TableHeader>Cargo</TableHeader>}
            <TableHeader>Motivo</TableHeader>
            <TableHeader>Diagnóstico</TableHeader>
            {conFecha ? (
              <TableHeader>Atención</TableHeader>
            ) : (
              <>
                <TableHeader>Receta</TableHeader>
                <TableHeader>Certificado</TableHeader>
              </>
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {atenciones.map((a) => (
            <TableRow key={a.id}>
              <TableCell>
                {a.paciente.apellidos} {a.paciente.nombres}
              </TableCell>
              <TableCell>{a.paciente.cedula}</TableCell>
              <TableCell>{conFecha ? formatearFecha(a.fecha) : a.cargo}</TableCell>
              <TableCell>{a.motivo}</TableCell>
              <TableCell>
                <strong>{a.diagnostico.codigo}</strong> {a.diagnostico.descripcion}
                {a.diagnosticosAdicionales.map((d) => (
                  <span key={d.codigo} className="smo-diagnostico-secundario">
                    <strong>{d.codigo}</strong> {d.descripcion}
                  </span>
                ))}
              </TableCell>
              {conFecha ? (
                <TableCell>
                  <Link
                    href="#"
                    aria-label={`Ver atención ${a.codigo}`}
                    onClick={(evento) => {
                      evento.preventDefault();
                      onVerAtencion(a.id);
                    }}
                  >
                    Ver atención
                  </Link>
                </TableCell>
              ) : (
                <>
                  <TableCell>
                    {a.tieneReceta ? (
                      <span className="smo-celda-documento">
                        {enlace(a, 'receta', 'Ver receta')}
                        <EtiquetaEnviado envio={a.recetaEnviada} texto="Receta enviada" />
                      </span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>
                    {a.tieneCertificado ? (
                      <span className="smo-celda-documento">
                        {enlace(a, 'certificado', 'Ver certificado')}
                        <EtiquetaEnviado envio={a.certificadoEnviado} texto="Certificado enviado" />
                      </span>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                </>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
