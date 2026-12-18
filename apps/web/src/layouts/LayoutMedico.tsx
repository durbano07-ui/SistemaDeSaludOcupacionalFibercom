import { Settings } from '@carbon/icons-react';
import { Header, HeaderGlobalAction, HeaderGlobalBar } from '@carbon/react';
import { Outlet } from 'react-router';

import { Logo } from '../componentes/Logo';
import { PanelOtrasFunciones } from '../componentes/PanelOtrasFunciones';
import { PanelPerfil } from '../componentes/PanelPerfil';

/** Layout del médico; el personal de apoyo lo usa viendo solo lo que sus permisos permiten. */
export function LayoutMedico() {
  return (
    <>
      <Header aria-label="Consultorio médico" className="smo-encabezado">
        <Logo inicio="/medico" />
        <HeaderGlobalBar>
          <PanelOtrasFunciones />
          <HeaderGlobalAction aria-label="Configuración" tooltipAlignment="end">
            <Settings size={20} />
          </HeaderGlobalAction>
          <PanelPerfil />
        </HeaderGlobalBar>
      </Header>

      <main className="smo-medico-contenido">
        <Outlet />
      </main>
    </>
  );
}
