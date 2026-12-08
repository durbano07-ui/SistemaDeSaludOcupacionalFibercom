import { SkeletonText, Tile } from '@carbon/react';

interface TarjetaIndicadorProps {
  titulo: string;
  valor: string;
  detalle: string;
  cargando: boolean;
}

/** Tarjeta con un número destacado (estadísticas y rendimiento). */
export function TarjetaIndicador({ titulo, valor, detalle, cargando }: TarjetaIndicadorProps) {
  return (
    <Tile className="smo-indicador">
      <span className="smo-indicador__titulo">{titulo}</span>
      {cargando ? (
        <SkeletonText heading width="40%" />
      ) : (
        <strong className="smo-indicador__valor">{valor}</strong>
      )}
      <span className="smo-indicador__detalle">{detalle}</span>
    </Tile>
  );
}
