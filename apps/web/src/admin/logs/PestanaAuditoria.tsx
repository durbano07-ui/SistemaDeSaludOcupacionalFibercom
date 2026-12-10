import { Download } from '@carbon/icons-react';
import { Button, InlineNotification, Search, Select, SelectItem } from '@carbon/react';
import {
  type AccionAuditoria,
  ACCIONES_AUDITORIA,
  NOMBRES_ACCION,
  type OpcionesLogs,
} from '@smo/shared';
import { useEffect, useState } from 'react';

import { ErrorApi } from '../../lib/api';
import { exportarAuditoria, type FiltrosAuditoriaWeb, rangoValido } from '../../lib/consultas-logs';
import { RangoFechas } from './ComponentesLogs';
import { ultimosDias } from './formato-logs';
import { TablaAuditoria } from './TablaAuditoria';

const filtrosIniciales = (): FiltrosAuditoriaWeb => ({
  ...ultimosDias(7),
  idUsuario: '',
  accion: [],
  modulo: '',
  q: '',
});

type Aviso = { tipo: 'success' | 'error'; texto: string };

/** Registro de auditoría con filtros completos y exportación a Excel. */
export function PestanaAuditoria({ opciones }: { opciones?: OpcionesLogs }) {
  const [filtros, setFiltros] = useState<FiltrosAuditoriaWeb>(filtrosIniciales);
  const [texto, setTexto] = useState('');
  const [exportando, setExportando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  // La búsqueda se aplica cuando se deja de escribir
  useEffect(() => {
    const espera = setTimeout(() => {
      setFiltros((f) => (f.q === texto ? f : { ...f, q: texto }));
    }, 300);
    return () => clearTimeout(espera);
  }, [texto]);

  const filtrar = (cambio: Partial<FiltrosAuditoriaWeb>) =>
    setFiltros((f) => ({ ...f, ...cambio }));
  const limpiar = () => {
    setTexto('');
    setFiltros(filtrosIniciales());
  };

  const exportar = async () => {
    setExportando(true);
    setAviso(null);
    try {
      const nombre = await exportarAuditoria(filtros);
      setAviso({ tipo: 'success', texto: `Se descargó ${nombre}.` });
    } catch (error) {
      setAviso({
        tipo: 'error',
        texto: error instanceof ErrorApi ? error.message : 'Inténtalo de nuevo.',
      });
    } finally {
      setExportando(false);
    }
  };

  return (
    <div className="smo-logs__pestana">
      <div className="smo-logs__filtros">
        <RangoFechas
          id="auditoria"
          desde={filtros.desde}
          hasta={filtros.hasta}
          onCambiar={(rango) => filtrar(rango)}
        />
        <Select
          id="auditoria-usuario"
          labelText="Usuario"
          value={filtros.idUsuario}
          onChange={(e) => filtrar({ idUsuario: e.target.value })}
        >
          <SelectItem value="" text="Todos" />
          {opciones?.usuarios.map((u) => (
            <SelectItem key={u.id} value={String(u.id)} text={u.nombre} />
          ))}
        </Select>
        <Select
          id="auditoria-accion"
          labelText="Acción"
          value={filtros.accion.join(',')}
          onChange={(e) =>
            filtrar({
              accion: e.target.value ? (e.target.value.split(',') as AccionAuditoria[]) : [],
            })
          }
        >
          <SelectItem value="" text="Todas" />
          {ACCIONES_AUDITORIA.map((a) => (
            <SelectItem key={a} value={a} text={NOMBRES_ACCION[a]} />
          ))}
        </Select>
        <Select
          id="auditoria-modulo"
          labelText="Módulo"
          value={filtros.modulo}
          onChange={(e) => filtrar({ modulo: e.target.value })}
        >
          <SelectItem value="" text="Todos" />
          {opciones?.modulos.map((m) => (
            <SelectItem key={m} value={m} text={m} />
          ))}
        </Select>
      </div>
      <div className="smo-logs__barra">
        <Search
          id="auditoria-buscar"
          size="lg"
          labelText="Buscar en la auditoría"
          placeholder="Buscar en la descripción, IP, usuario, registro o cédula del paciente"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          closeButtonLabelText="Limpiar búsqueda"
        />
        <Button kind="ghost" onClick={limpiar}>
          Limpiar filtros
        </Button>
        <Button
          kind="tertiary"
          renderIcon={Download}
          disabled={exportando || !rangoValido(filtros.desde, filtros.hasta)}
          onClick={() => void exportar()}
        >
          {exportando ? 'Exportando…' : 'Exportar a Excel'}
        </Button>
      </div>
      {aviso && (
        <InlineNotification
          kind={aviso.tipo}
          lowContrast
          role={aviso.tipo === 'error' ? 'alert' : 'status'}
          title={aviso.tipo === 'error' ? 'No se pudo exportar' : 'Exportación lista'}
          subtitle={aviso.texto}
          onClose={() => setAviso(null)}
        />
      )}
      <TablaAuditoria
        filtros={filtros}
        titulo="Registro de auditoría"
        vacio="Ningún registro coincide con los filtros."
      />
    </div>
  );
}
