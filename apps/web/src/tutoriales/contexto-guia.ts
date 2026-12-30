import { createContext, useContext } from 'react';

import type { DatosRecorrido } from './recorrido';

export const ContextoGuia = createContext<((datos: DatosRecorrido) => void) | null>(null);

/** Inicia un tutorial (dentro de <ProveedorGuia>, que está en los layouts). */
export function useIniciarGuia(): (datos: DatosRecorrido) => void {
  const iniciar = useContext(ContextoGuia);
  if (!iniciar) throw new Error('useIniciarGuia() debe usarse dentro de <ProveedorGuia>');
  return iniciar;
}
