import { Renew, WarningAlt } from '@carbon/icons-react';
import { Button, InlineLoading } from '@carbon/react';

/** Error al cargar datos: mensaje centrado y «Reintentar», sin perder lo que haya alrededor. */
export function EstadoError({
  titulo,
  detalle = 'Revisa tu conexión e inténtalo de nuevo.',
  reintentando,
  onReintentar,
}: {
  titulo: string;
  detalle?: string;
  reintentando: boolean;
  onReintentar: () => void;
}) {
  return (
    <div className="smo-estado-error" role="alert">
      <WarningAlt size={32} aria-hidden="true" className="smo-estado-error__icono" />
      <p className="smo-estado-error__titulo">{titulo}</p>
      <p className="smo-estado-error__detalle">{detalle}</p>
      {reintentando ? (
        <InlineLoading description="Reintentando…" />
      ) : (
        <Button kind="tertiary" size="md" renderIcon={Renew} onClick={onReintentar}>
          Reintentar
        </Button>
      )}
    </div>
  );
}
