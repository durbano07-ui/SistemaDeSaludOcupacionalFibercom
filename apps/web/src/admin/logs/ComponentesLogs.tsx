import { Button, Tag, TextInput } from '@carbon/react';
import { type AccionAuditoria, NOMBRES_ACCION } from '@smo/shared';

import { COLOR_ACCION } from './formato-logs';

export function AccionTag({ accion }: { accion: AccionAuditoria }) {
  return (
    <Tag type={COLOR_ACCION[accion]} size="sm">
      {NOMBRES_ACCION[accion]}
    </Tag>
  );
}

interface CeldaUsuarioProps {
  usuario: { nombre: string; nombreUsuario: string | null } | null;
  /** Lo que se escribió en un inicio de sesión fallido con un usuario que no existe. */
  usuarioIntentado?: string | null;
}

/** Nombre y nombre de usuario; o lo que se intentó si el usuario no existe. */
export function CeldaUsuario({ usuario, usuarioIntentado }: CeldaUsuarioProps) {
  if (!usuario) {
    return (
      <span className="smo-logs__intentado">Usuario inexistente: «{usuarioIntentado ?? '—'}»</span>
    );
  }
  return (
    <>
      <span className="smo-admin__nombre">{usuario.nombre}</span>
      {usuario.nombreUsuario && (
        <span className="smo-logs__secundario">{usuario.nombreUsuario}</span>
      )}
    </>
  );
}

interface PaginacionProps {
  etiqueta: string;
  pagina: number;
  tamano: number;
  total: number;
  /** Mientras llega la página nueva no se puede seguir avanzando. */
  cargando: boolean;
  onCambiar: (pagina: number) => void;
}

export function Paginacion({
  etiqueta,
  pagina,
  tamano,
  total,
  cargando,
  onCambiar,
}: PaginacionProps) {
  if (total <= tamano) return null;
  const desde = (pagina - 1) * tamano + 1;
  const hasta = Math.min(pagina * tamano, total);
  return (
    <nav className="smo-paginacion" aria-label={etiqueta}>
      <span aria-live="polite">
        {desde.toLocaleString('es-EC')}–{hasta.toLocaleString('es-EC')} de{' '}
        {total.toLocaleString('es-EC')}
      </span>
      <Button
        kind="ghost"
        size="sm"
        disabled={pagina === 1 || cargando}
        onClick={() => onCambiar(pagina - 1)}
      >
        Anterior
      </Button>
      <Button
        kind="ghost"
        size="sm"
        disabled={hasta >= total || cargando}
        onClick={() => onCambiar(pagina + 1)}
      >
        Siguiente
      </Button>
    </nav>
  );
}

interface RangoFechasProps {
  id: string;
  desde: string;
  hasta: string;
  onCambiar: (rango: { desde: string; hasta: string }) => void;
}

/** "Desde" y "Hasta" (días de Ecuador); marca el rango al revés. */
export function RangoFechas({ id, desde, hasta, onCambiar }: RangoFechasProps) {
  const alReves = Boolean(desde && hasta && desde > hasta);
  return (
    <>
      <TextInput
        id={`${id}-desde`}
        type="date"
        labelText="Desde"
        value={desde}
        max={hasta || undefined}
        onChange={(e) => onCambiar({ desde: e.target.value, hasta })}
      />
      <TextInput
        id={`${id}-hasta`}
        type="date"
        labelText="Hasta"
        value={hasta}
        min={desde || undefined}
        invalid={alReves}
        invalidText='"Desde" no puede ser posterior a "Hasta"'
        onChange={(e) => onCambiar({ desde, hasta: e.target.value })}
      />
    </>
  );
}
