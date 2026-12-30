import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { ContextoGuia } from './contexto-guia';
import type { DatosRecorrido, Recorrido } from './recorrido';

/** Da a las pantallas `useIniciarGuia()`; el recorrido sigue activo al cambiar de pantalla. */
export function ProveedorGuia({ children }: { children: ReactNode }) {
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const ruta = useRef(pathname);
  const activo = useRef<Recorrido | null>(null);

  useEffect(() => {
    ruta.current = pathname;
  }, [pathname]);

  // Al salir del layout (por ejemplo, al cerrar sesión) se termina
  useEffect(() => () => activo.current?.terminar(), []);

  const iniciar = useCallback(
    (datos: DatosRecorrido) => {
      activo.current?.terminar();
      // driver.js se descarga solo cuando alguien inicia un tutorial
      void import('./recorrido').then(({ Recorrido }) => {
        activo.current?.terminar();
        const recorrido = new Recorrido(datos, {
          ruta: () => ruta.current,
          navegar: (destino) => void navegar(destino),
          alTerminar: () => {
            if (activo.current === recorrido) activo.current = null;
          },
        });
        activo.current = recorrido;
        recorrido.iniciar();
      });
    },
    [navegar],
  );

  return <ContextoGuia.Provider value={iniciar}>{children}</ContextoGuia.Provider>;
}
