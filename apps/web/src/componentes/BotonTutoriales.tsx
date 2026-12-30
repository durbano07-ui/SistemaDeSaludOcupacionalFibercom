import { Help } from '@carbon/icons-react';
import { HeaderGlobalAction } from '@carbon/react';
import { useLocation, useNavigate } from 'react-router';

const RUTA = '/medico/tutoriales';

/** Botón del encabezado, junto a «Otras funciones»: abre los tutoriales. */
export function BotonTutoriales() {
  const navegar = useNavigate();
  const actual = useLocation().pathname === RUTA;
  return (
    <HeaderGlobalAction
      aria-label="Tutoriales"
      aria-current={actual ? 'page' : undefined}
      isActive={actual}
      tooltipAlignment="end"
      onClick={() => {
        if (!actual) void navegar(RUTA);
      }}
    >
      <Help size={20} />
    </HeaderGlobalAction>
  );
}
