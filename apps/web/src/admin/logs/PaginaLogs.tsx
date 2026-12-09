import {
  Heading,
  InlineNotification,
  Section,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Tile,
} from '@carbon/react';
import { useState } from 'react';

import { useOpcionesLogs } from '../../lib/consultas-logs';
import { PestanaAccesosFallidos } from './PestanaAccesosFallidos';
import { PestanaAuditoria } from './PestanaAuditoria';
import { PestanaSesiones } from './PestanaSesiones';

// Logs del administrador: el registro de auditoría (quién hizo qué y cuándo), las sesiones y
// los accesos fallidos. Solo lectura: la auditoría no se puede modificar ni borrar.

export default function PaginaLogs() {
  const [pestana, setPestana] = useState(0);
  const opciones = useOpcionesLogs();

  return (
    <Section as="article" className="smo-admin smo-logs">
      <header className="smo-admin__cabecera">
        <div>
          <Heading className="smo-pagina__titulo">Logs</Heading>
          <p className="smo-admin__descripcion">
            Quién hizo qué y cuándo, las sesiones de los usuarios y los accesos fallidos. La
            auditoría no se puede modificar ni borrar.
          </p>
        </div>
      </header>

      {opciones.isError && (
        <InlineNotification
          kind="warning"
          lowContrast
          hideCloseButton
          title="No se cargaron los usuarios y módulos de los filtros"
          subtitle="Los registros se pueden consultar igual."
        />
      )}

      <Tile className="smo-contenedor smo-pestanas">
        <Tabs selectedIndex={pestana} onChange={({ selectedIndex }) => setPestana(selectedIndex)}>
          <TabList aria-label="Logs" contained={false}>
            <Tab>Auditoría</Tab>
            <Tab>Sesiones</Tab>
            <Tab>Accesos fallidos</Tab>
          </TabList>
          <TabPanels>
            <TabPanel>{pestana === 0 && <PestanaAuditoria opciones={opciones.data} />}</TabPanel>
            <TabPanel>{pestana === 1 && <PestanaSesiones opciones={opciones.data} />}</TabPanel>
            <TabPanel>{pestana === 2 && <PestanaAccesosFallidos />}</TabPanel>
          </TabPanels>
        </Tabs>
      </Tile>
    </Section>
  );
}
