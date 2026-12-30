import { Report, UserMultiple } from '@carbon/icons-react';
import {
  Button,
  InlineNotification,
  Tab,
  TabList,
  TabPanel,
  TabPanels,
  Tabs,
  Tile,
} from '@carbon/react';
import type { AtencionRegistrada } from '@smo/shared';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { useAuth, usePermiso } from '../auth/useAuth';
import { SinPermiso } from '../componentes/SinPermiso';
import { useResumenPaciente } from '../lib/consultas-medico';
import { registrarReciente } from '../lib/pacientes-recientes';
import { ancla } from '../tutoriales/ancla';
import { ModalBuscarPaciente } from './ModalBuscarPaciente';
import { ModalNuevaAtencion } from './ModalNuevaAtencion';
import { PanelInicio } from './PanelInicio';
import { PestanaAtenciones } from './PestanaAtenciones';
import { PestanaConsultasAnteriores } from './PestanaConsultasAnteriores';
import { PestanaHistoria } from './PestanaHistoria';
import { TarjetaPaciente } from './TarjetaPaciente';

function ProximoModulo() {
  return <p className="smo-vacio">Disponible en el próximo módulo</p>;
}

/** Pantalla del médico: tarjeta del paciente, acciones y pestañas. */
export function PantallaMedico() {
  const verDatosClinicos = usePermiso('datos_clinicos');
  const verReportes = usePermiso('reportes');
  const idUsuario = useAuth().usuario?.id ?? 0;
  const navegar = useNavigate();
  const [parametros, setParametros] = useSearchParams();
  const idPaciente = Number(parametros.get('paciente')) || null;
  const resumen = useResumenPaciente(verDatosClinicos ? idPaciente : null);
  const [buscando, setBuscando] = useState(false);
  /** null: cerrado; con `idReunionVirtual` la atención sale de una atención virtual. */
  const [registrando, setRegistrando] = useState<{ idReunionVirtual?: number } | null>(null);
  const [registrada, setRegistrada] = useState<AtencionRegistrada | null>(null);
  const paciente = resumen.data;

  // Cada paciente que se abre pasa a encabezar la lista de recientes de la pantalla de inicio
  useEffect(() => {
    if (paciente) registrarReciente(idUsuario, paciente);
  }, [idUsuario, paciente]);

  if (!verDatosClinicos && !verReportes) {
    return (
      <SinPermiso mensaje="Todavía no tienes opciones habilitadas. Pide al administrador los permisos que necesitas." />
    );
  }

  const seleccionar = (id: number) => {
    setParametros({ paciente: String(id) });
    setBuscando(false);
    setRegistrada(null);
  };

  return (
    <div className="smo-medico">
      {verDatosClinicos && (
        <aside className="smo-medico__tarjeta" {...ancla('atenciones.tarjeta')}>
          <TarjetaPaciente
            paciente={paciente}
            cargando={idPaciente !== null && resumen.isPending}
            error={resumen.isError}
          />
        </aside>
      )}

      <div className="smo-medico__principal">
        <Tile className="smo-contenedor smo-acciones">
          {verDatosClinicos && (
            <Button
              {...ancla('atenciones.pacientes')}
              renderIcon={UserMultiple}
              onClick={() => setBuscando(true)}
            >
              Pacientes
            </Button>
          )}
          {verReportes && (
            <Button
              {...ancla('atenciones.reportes')}
              kind="tertiary"
              renderIcon={Report}
              onClick={() => void navegar('/medico/reportes')}
            >
              Reportes
            </Button>
          )}
        </Tile>

        {registrada && (
          <InlineNotification
            kind="success"
            lowContrast
            role="status"
            title={`Atención ${registrada.codigo} registrada`}
            subtitle={[
              registrada.codigoCertificado ? `Certificado ${registrada.codigoCertificado}.` : '',
              registrada.advertencias.signosVitales.length
                ? `Signos vitales fuera de lo normal: ${registrada.advertencias.signosVitales.map((a) => a.mensaje).join(', ')}.`
                : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onClose={() => setRegistrada(null)}
          />
        )}

        {verDatosClinicos && idPaciente === null && <PanelInicio onSeleccionar={seleccionar} />}

        {paciente && (
          <Tile className="smo-contenedor smo-pestanas">
            <Tabs>
              <TabList
                {...ancla('atenciones.secciones')}
                aria-label="Secciones del paciente"
                contained={false}
              >
                <Tab>Atenciones</Tab>
                <Tab>Historia clínica</Tab>
                <Tab>Fichas y matrices</Tab>
                <Tab>Consultas anteriores</Tab>
              </TabList>
              <TabPanels>
                <TabPanel>
                  <PestanaAtenciones
                    paciente={paciente}
                    onNuevaAtencion={(idReunionVirtual) => setRegistrando({ idReunionVirtual })}
                  />
                </TabPanel>
                <TabPanel>
                  <PestanaHistoria key={paciente.id} paciente={paciente} />
                </TabPanel>
                <TabPanel>
                  <ProximoModulo />
                </TabPanel>
                <TabPanel>
                  <PestanaConsultasAnteriores key={paciente.id} idPaciente={paciente.id} />
                </TabPanel>
              </TabPanels>
            </Tabs>
          </Tile>
        )}
      </div>

      <ModalBuscarPaciente
        abierto={buscando}
        onCerrar={() => setBuscando(false)}
        onSeleccionar={seleccionar}
      />
      {registrando && paciente && (
        <ModalNuevaAtencion
          paciente={paciente}
          idReunionVirtual={registrando.idReunionVirtual}
          onCerrar={() => setRegistrando(null)}
          onGuardada={(atencion) => {
            setRegistrando(null);
            setRegistrada(atencion);
          }}
        />
      )}
    </div>
  );
}
