import { ComposedModal, ModalBody, ModalHeader } from '@carbon/react';

import { BuscadorPacientes } from './BuscadorPacientes';

interface ModalBuscarPacienteProps {
  abierto: boolean;
  onCerrar: () => void;
  onSeleccionar: (idPaciente: number) => void;
}

/** Modal "Pacientes": para cambiar de paciente cuando ya hay uno abierto. */
export function ModalBuscarPaciente({
  abierto,
  onCerrar,
  onSeleccionar,
}: ModalBuscarPacienteProps) {
  return (
    <ComposedModal
      open={abierto}
      onClose={onCerrar}
      size="md"
      className="smo-modal"
      aria-label="Pacientes"
    >
      <ModalHeader title="Pacientes" closeModal={onCerrar} iconDescription="Cerrar" />
      <ModalBody>
        {/* Se monta al abrir: cada apertura empieza con la búsqueda vacía */}
        {abierto && (
          <BuscadorPacientes id="buscar-paciente" onSeleccionar={onSeleccionar} focoEnModal />
        )}
      </ModalBody>
    </ComposedModal>
  );
}
