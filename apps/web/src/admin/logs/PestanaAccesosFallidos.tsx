import {
  InlineNotification,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tile,
} from '@carbon/react';
import { ACCIONES_FALLIDAS } from '@smo/shared';
import { useMemo, useState } from 'react';

import { TarjetaIndicador } from '../../componentes/TarjetaIndicador';
import { type FiltrosAuditoriaWeb, useAccesosFallidos } from '../../lib/consultas-logs';
import { formatearFechaHora } from '../../lib/fecha';
import { CeldaUsuario, RangoFechas } from './ComponentesLogs';
import { ultimosDias } from './formato-logs';
import { TablaAuditoria } from './TablaAuditoria';

/** Inicios de sesión fallidos y cuentas bloqueadas: quién, desde dónde y cuántas veces. */
export function PestanaAccesosFallidos() {
  const [rango, setRango] = useState(() => ultimosDias(7));
  const consulta = useAccesosFallidos(rango.desde, rango.hasta);
  const datos = consulta.data;

  // Los mismos intentos, uno por uno, en la auditoría
  const filtros = useMemo<FiltrosAuditoriaWeb>(
    () => ({ ...rango, idUsuario: '', accion: [...ACCIONES_FALLIDAS], modulo: '', q: '' }),
    [rango],
  );

  return (
    <div className="smo-logs__pestana">
      <div className="smo-logs__filtros smo-logs__filtros--dos">
        <RangoFechas id="fallidos" desde={rango.desde} hasta={rango.hasta} onCambiar={setRango} />
      </div>

      {consulta.isError && (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title="No se pudo cargar el resumen de accesos fallidos"
          subtitle="Inténtalo de nuevo."
        />
      )}

      <div className="smo-indicadores smo-admin__resumen">
        <TarjetaIndicador
          titulo="Intentos fallidos"
          valor={datos ? datos.intentos.toLocaleString('es-EC') : '—'}
          detalle="Inicios de sesión y accesos a la base de datos"
          cargando={consulta.isPending}
        />
        <TarjetaIndicador
          titulo="Cuentas bloqueadas"
          valor={datos ? String(datos.cuentasBloqueadas) : '—'}
          detalle="Por superar los intentos permitidos"
          cargando={consulta.isPending}
        />
        <TarjetaIndicador
          titulo="IP distintas"
          valor={datos ? String(datos.ipsDistintas) : '—'}
          detalle="Desde donde se intentó"
          cargando={consulta.isPending}
        />
      </div>

      {datos && datos.intentos > 0 && (
        <div className="smo-logs__rankings">
          <Tile className="smo-contenedor">
            <h3 className="smo-grafico__titulo">Por usuario</h3>
            <Table size="sm" aria-label="Intentos fallidos por usuario">
              <TableHead>
                <TableRow>
                  <TableHeader>Usuario</TableHeader>
                  <TableHeader>Intentos</TableHeader>
                  <TableHeader>Último</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {datos.porUsuario.map((u) => (
                  <TableRow key={`${u.usuario?.id ?? ''}-${u.usuarioIntentado ?? ''}`}>
                    <TableCell>
                      <CeldaUsuario usuario={u.usuario} usuarioIntentado={u.usuarioIntentado} />
                    </TableCell>
                    <TableCell>{u.intentos}</TableCell>
                    <TableCell className="smo-logs__fecha">
                      {formatearFechaHora(u.ultimo)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Tile>
          <Tile className="smo-contenedor">
            <h3 className="smo-grafico__titulo">Por IP</h3>
            <Table size="sm" aria-label="Intentos fallidos por IP">
              <TableHead>
                <TableRow>
                  <TableHeader>IP</TableHeader>
                  <TableHeader>Intentos</TableHeader>
                  <TableHeader>Último</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {datos.porIp.map((i) => (
                  <TableRow key={i.ip ?? 'sin-ip'}>
                    <TableCell>{i.ip ?? 'Desconocida'}</TableCell>
                    <TableCell>{i.intentos}</TableCell>
                    <TableCell className="smo-logs__fecha">
                      {formatearFechaHora(i.ultimo)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Tile>
        </div>
      )}

      <h3 className="smo-grafico__titulo">Intentos, uno por uno</h3>
      <TablaAuditoria
        filtros={filtros}
        titulo="Intentos fallidos"
        vacio="No hubo accesos fallidos en el período."
      />
    </div>
  );
}
