import { Launch, VideoChat } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  InlineLoading,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from '@carbon/react';
import type { ResumenPaciente, ReunionVirtual } from '@smo/shared';
import { useState } from 'react';

import { ErrorApi } from '../lib/api';
import {
  useIniciarAtencionVirtual,
  useReenviarEnlace,
  useReunionPendiente,
} from '../lib/consultas-atencion-virtual';
import { dayjs, ZONA_HORARIA } from '../lib/fecha';
import { ancla } from '../tutoriales/ancla';

// Atención virtual: el médico crea una reunión de Google Meet (desde la cuenta del consultorio),
// el enlace le llega al paciente por correo y, al terminar, registra la atención enlazada.

const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi ? error.message : 'No se pudo completar. Inténtalo de nuevo.';

const hora = (instante: string) => dayjs(instante).tz(ZONA_HORARIA).format('HH:mm');

/** Abre Google Meet en otra pestaña (un enlace: no lo bloquea el navegador). */
function BotonAbrirMeet({
  enlace,
  tipo = 'primary',
}: {
  enlace: string;
  tipo?: 'primary' | 'tertiary';
}) {
  return (
    <Button
      kind={tipo}
      size="md"
      href={enlace}
      target="_blank"
      rel="noopener noreferrer"
      renderIcon={Launch}
    >
      Abrir Google Meet
    </Button>
  );
}

/** Estado del envío del enlace, con "Reenviar enlace" si falló. */
function EstadoEnvio({ reunion, idPaciente }: { reunion: ReunionVirtual; idPaciente: number }) {
  const reenviar = useReenviarEnlace(idPaciente);
  if (reunion.estadoEnvio === 'enviado') {
    return (
      <p className="smo-virtual__envio">
        Enlace enviado a <strong>{reunion.correo}</strong>.
      </p>
    );
  }
  return (
    <div className="smo-virtual__envio">
      <InlineNotification
        kind="warning"
        lowContrast
        hideCloseButton
        title={`No se pudo enviar el enlace a ${reunion.correo}.`}
        subtitle={
          reenviar.isError
            ? mensajeDeError(reenviar.error)
            : 'La reunión está creada: reenvía el enlace o compártelo por otro medio.'
        }
      />
      <Button
        kind="ghost"
        size="sm"
        disabled={reenviar.isPending}
        onClick={() => reenviar.mutate(reunion.id)}
      >
        {reenviar.isPending ? 'Reenviando…' : 'Reenviar enlace'}
      </Button>
    </div>
  );
}

interface ModalAtencionVirtualProps {
  paciente: ResumenPaciente;
  onCerrar: () => void;
  onRegistrar: (idReunion: number) => void;
}

function ModalAtencionVirtual({ paciente, onCerrar, onRegistrar }: ModalAtencionVirtualProps) {
  const iniciar = useIniciarAtencionVirtual(paciente.id);
  const reunion = iniciar.data;
  const nombre = `${paciente.nombres} ${paciente.apellidos}`;

  return (
    <ComposedModal
      open
      size="sm"
      className="smo-modal"
      aria-label="Atención virtual"
      onClose={onCerrar}
    >
      <ModalHeader title="Atención virtual" label={nombre} iconDescription="Cerrar" />
      <ModalBody className="smo-virtual__cuerpo">
        {reunion ? (
          <>
            <InlineNotification
              kind="success"
              lowContrast
              hideCloseButton
              title="Reunión de Google Meet creada"
            />
            <EstadoEnvio reunion={reunion} idPaciente={paciente.id} />
            <p className="smo-virtual__enlace">
              <a href={reunion.enlace} target="_blank" rel="noopener noreferrer">
                {reunion.enlace}
              </a>
            </p>
            <p>Al terminar la consulta, registra la atención: quedará enlazada a esta reunión.</p>
          </>
        ) : !paciente.correo ? (
          <InlineNotification
            kind="warning"
            lowContrast
            hideCloseButton
            title="El paciente no tiene correo registrado"
            subtitle="Pide al administrador que lo agregue en Usuarios para enviarle el enlace."
          />
        ) : (
          <>
            <p>
              Se creará una reunión de <strong>Google Meet</strong> y el enlace se enviará a{' '}
              <strong>{paciente.correo}</strong>.
            </p>
            <p className="smo-virtual__nota">
              Confirma con el paciente que puede conectarse ahora y que está en un lugar privado.
            </p>
            {iniciar.isError && (
              <InlineNotification
                kind="error"
                lowContrast
                hideCloseButton
                title="No se pudo crear la reunión"
                subtitle={mensajeDeError(iniciar.error)}
              />
            )}
          </>
        )}
      </ModalBody>
      <ModalFooter>
        {reunion ? (
          <>
            <Button kind="secondary" onClick={() => onRegistrar(reunion.id)}>
              Registrar la atención
            </Button>
            <BotonAbrirMeet enlace={reunion.enlace} />
          </>
        ) : (
          <>
            <Button kind="secondary" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button
              disabled={!paciente.correo || iniciar.isPending}
              onClick={() => iniciar.mutate()}
            >
              {iniciar.isPending ? (
                <InlineLoading description="Creando la reunión…" />
              ) : (
                'Crear reunión y enviar enlace'
              )}
            </Button>
          </>
        )}
      </ModalFooter>
    </ComposedModal>
  );
}

interface AtencionVirtualProps {
  paciente: ResumenPaciente;
  /** Abre "Nueva atención" enlazada a la reunión. */
  onRegistrar: (idReunion: number) => void;
}

/** Botón "Atención virtual" (va en la barra de la pestaña Atenciones). */
export function BotonAtencionVirtual({ paciente, onRegistrar }: AtencionVirtualProps) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button
        {...ancla('atenciones.virtual')}
        kind="tertiary"
        renderIcon={VideoChat}
        onClick={() => setAbierto(true)}
      >
        Atención virtual
      </Button>
      {abierto && (
        <ModalAtencionVirtual
          paciente={paciente}
          onCerrar={() => setAbierto(false)}
          onRegistrar={(idReunion) => {
            setAbierto(false);
            onRegistrar(idReunion);
          }}
        />
      )}
    </>
  );
}

/** Aviso de la reunión en curso (sin atención registrada) para volver a Meet o registrarla. */
export function ReunionEnCurso({ paciente, onRegistrar }: AtencionVirtualProps) {
  const pendiente = useReunionPendiente(paciente.id, true);
  const reunion = pendiente.data?.reunion;
  if (!reunion) return null;
  return (
    <section className="smo-virtual" aria-label="Atención virtual en curso">
      <VideoChat size={24} aria-hidden="true" />
      <div className="smo-virtual__texto">
        <strong>Atención virtual en curso</strong>
        <span>Iniciada a las {hora(reunion.inicio)}.</span>
        <EstadoEnvio reunion={reunion} idPaciente={paciente.id} />
      </div>
      <div className="smo-virtual__acciones">
        <BotonAbrirMeet enlace={reunion.enlace} tipo="tertiary" />
        <Button size="md" onClick={() => onRegistrar(reunion.id)}>
          Registrar la atención
        </Button>
      </div>
    </section>
  );
}
