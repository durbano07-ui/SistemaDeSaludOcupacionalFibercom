import { Education, Stethoscope, Switcher as IconoSwitcher } from '@carbon/icons-react';
import { HeaderGlobalAction, HeaderPanel, Switcher, SwitcherItem } from '@carbon/react';
import type { CodigoPermiso } from '@smo/shared';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { useAuth } from '../auth/useAuth';
import { ancla } from '../tutoriales/ancla';

/**
 * Módulos del sistema. Atenciones agrupa pacientes y reportes; se muestra a quien tiene alguno de
 * sus permisos. Capacitaciones todavía no tiene permiso propio. Los tutoriales tienen su propio botón
 * en el encabezado (BotonTutoriales).
 */
const MODULOS: {
  ruta: string;
  titulo: string;
  icono: typeof Education;
  /** Rutas que pertenecen al módulo, además de `ruta`. */
  incluye?: string[];
  permisos?: CodigoPermiso[];
}[] = [
  {
    ruta: '/medico',
    titulo: 'Atenciones',
    icono: Stethoscope,
    incluye: ['/medico/reportes'],
    permisos: ['datos_clinicos', 'reportes'],
  },
  { ruta: '/medico/capacitaciones', titulo: 'Capacitaciones', icono: Education },
];

/** Botón «Otras funciones» del encabezado: los módulos del sistema, con el actual marcado. */
export function PanelOtrasFunciones() {
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const permisos = useAuth().usuario?.permisos ?? [];
  const [abierto, setAbierto] = useState(false);

  const disponibles = MODULOS.filter(
    (m) => !m.permisos || m.permisos.some((p) => permisos.includes(p)),
  );
  const actual = disponibles.find(
    (m) => pathname === m.ruta || m.incluye?.some((r) => pathname.startsWith(r)),
  )?.ruta;

  return (
    <>
      <HeaderGlobalAction
        {...ancla('general.otras-funciones')}
        aria-label="Otras funciones"
        aria-expanded={abierto}
        isActive={abierto}
        tooltipAlignment="end"
        onClick={() => setAbierto((valor) => !valor)}
      >
        <IconoSwitcher size={20} />
      </HeaderGlobalAction>
      <HeaderPanel
        aria-label="Otras funciones"
        expanded={abierto}
        onHeaderPanelFocus={() => setAbierto(false)}
      >
        <Switcher aria-label="Otras funciones" expanded={abierto}>
          {disponibles.map(({ ruta, titulo, icono: Icono }) => (
            <SwitcherItem
              key={ruta}
              aria-label={titulo}
              href={ruta}
              isSelected={ruta === actual}
              aria-current={ruta === actual ? 'page' : undefined}
              onClick={(evento) => {
                evento.preventDefault();
                setAbierto(false);
                if (ruta !== actual) void navegar(ruta);
              }}
            >
              <span className="smo-otras-funciones__item">
                <Icono size={16} aria-hidden="true" />
                {titulo}
              </span>
            </SwitcherItem>
          ))}
        </Switcher>
      </HeaderPanel>
    </>
  );
}
