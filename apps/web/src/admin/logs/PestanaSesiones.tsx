import {
  DataTableSkeleton,
  InlineNotification,
  Select,
  SelectItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
} from '@carbon/react';
import { type OpcionesLogs, type SesionRespuesta, TAMANO_PAGINA_LOGS } from '@smo/shared';
import { useState } from 'react';

import { TarjetaIndicador } from '../../componentes/TarjetaIndicador';
import { type FiltrosSesionesWeb, useSesiones } from '../../lib/consultas-logs';
import { formatearFechaHora } from '../../lib/fecha';
import { CeldaUsuario, Paginacion } from './ComponentesLogs';
import { navegador } from './formato-logs';

const MOTIVOS: Record<NonNullable<SesionRespuesta['motivoCierre']>, string> = {
  cerrada: 'La cerró el usuario',
  expirada: 'Venció por inactividad',
  revocada: 'Cerrada por el administrador',
};

function EstadoSesion({ sesion }: { sesion: SesionRespuesta }) {
  if (sesion.estado === 'abierta') {
    return (
      <Tag type="green" size="sm">
        Abierta
      </Tag>
    );
  }
  if (sesion.estado === 'vencida') {
    return (
      <Tag type="warm-gray" size="sm" title="Se dejó de usar y ya no se puede renovar">
        Vencida
      </Tag>
    );
  }
  return (
    <>
      <Tag type="gray" size="sm">
        Cerrada
      </Tag>
      {sesion.motivoCierre && (
        <span className="smo-logs__secundario">{MOTIVOS[sesion.motivoCierre]}</span>
      )}
    </>
  );
}

/** Sesiones de los usuarios, con las abiertas y activas ahora. */
export function PestanaSesiones({ opciones }: { opciones?: OpcionesLogs }) {
  const [filtros, setFiltros] = useState<FiltrosSesionesWeb>({ estado: '', idUsuario: '' });
  const [pagina, setPagina] = useState(1);
  const consulta = useSesiones(filtros, pagina);
  const datos = consulta.data;

  const filtrar = (cambio: Partial<FiltrosSesionesWeb>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
    setPagina(1);
  };

  return (
    <div className="smo-logs__pestana">
      <div className="smo-indicadores smo-admin__resumen">
        <TarjetaIndicador
          titulo="Sesiones abiertas"
          valor={datos ? String(datos.resumen.abiertas) : '—'}
          detalle="Sin cerrar y todavía renovables"
          cargando={consulta.isPending}
        />
        <TarjetaIndicador
          titulo="Activas ahora"
          valor={datos ? String(datos.resumen.activasAhora) : '—'}
          detalle="Con actividad en los últimos 15 minutos"
          cargando={consulta.isPending}
        />
        <TarjetaIndicador
          titulo="Usuarios conectados"
          valor={datos ? String(datos.resumen.usuariosConectados) : '—'}
          detalle="Distintos, en esas sesiones activas"
          cargando={consulta.isPending}
        />
      </div>

      <div className="smo-logs__filtros smo-logs__filtros--dos">
        <Select
          id="sesiones-estado"
          labelText="Estado"
          value={filtros.estado}
          onChange={(e) => filtrar({ estado: e.target.value as FiltrosSesionesWeb['estado'] })}
        >
          <SelectItem value="" text="Todas" />
          <SelectItem value="abierta" text="Abiertas" />
          <SelectItem value="cerrada" text="Cerradas o vencidas" />
        </Select>
        <Select
          id="sesiones-usuario"
          labelText="Usuario"
          value={filtros.idUsuario}
          onChange={(e) => filtrar({ idUsuario: e.target.value })}
        >
          <SelectItem value="" text="Todos" />
          {opciones?.usuarios.map((u) => (
            <SelectItem key={u.id} value={String(u.id)} text={u.nombre} />
          ))}
        </Select>
      </div>

      {consulta.isError ? (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title="No se pudieron cargar las sesiones"
          subtitle="Inténtalo de nuevo."
        />
      ) : !datos ? (
        <DataTableSkeleton columnCount={6} rowCount={8} showHeader={false} showToolbar={false} />
      ) : datos.total === 0 ? (
        <p className="smo-admin__vacio">Ninguna sesión coincide con los filtros.</p>
      ) : (
        <>
          <div className="smo-tabla-desplazable">
            <Table size="md" aria-label="Sesiones" className="smo-logs__tabla">
              <TableHead>
                <TableRow>
                  <TableHeader>Usuario</TableHeader>
                  <TableHeader>Inicio</TableHeader>
                  <TableHeader>Última actividad</TableHeader>
                  <TableHeader>Estado</TableHeader>
                  <TableHeader>Fin</TableHeader>
                  <TableHeader>IP y navegador</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {datos.sesiones.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell>
                      <CeldaUsuario usuario={s.usuario} />
                    </TableCell>
                    <TableCell className="smo-logs__fecha">
                      {formatearFechaHora(s.inicio)}
                    </TableCell>
                    <TableCell className="smo-logs__fecha">
                      {formatearFechaHora(s.ultimaActividad)}
                    </TableCell>
                    <TableCell>
                      <EstadoSesion sesion={s} />
                    </TableCell>
                    <TableCell className="smo-logs__fecha">
                      {s.fin ? formatearFechaHora(s.fin) : '—'}
                    </TableCell>
                    <TableCell>
                      {s.ip}
                      <span className="smo-logs__secundario" title={s.agenteUsuario ?? undefined}>
                        {navegador(s.agenteUsuario) ?? 'Navegador desconocido'}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Paginacion
            etiqueta="Paginación de sesiones"
            pagina={pagina}
            tamano={TAMANO_PAGINA_LOGS}
            total={datos.total}
            cargando={consulta.isPlaceholderData}
            onCambiar={setPagina}
          />
        </>
      )}
    </div>
  );
}
