import { Button, ComposedModal, ModalBody, ModalFooter, ModalHeader } from '@carbon/react';

/** Al cerrar una ventana con cambios sin guardar: seguir, descartarlos o guardarlos. */
export function ConfirmarCierre({
  titulo,
  texto,
  textoGuardar,
  puedeGuardar = true,
  onSeguir,
  onDescartar,
  onGuardar,
}: {
  titulo: string;
  texto: string;
  textoGuardar: string;
  /** Si lo ingresado todavía no se puede guardar, solo se ofrece seguir o descartar. */
  puedeGuardar?: boolean;
  onSeguir: () => void;
  onDescartar: () => void;
  onGuardar: () => void;
}) {
  return (
    <ComposedModal
      open
      size="sm"
      className="smo-modal smo-confirmar"
      aria-label={titulo}
      onClose={onSeguir}
    >
      <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onSeguir} />
      <ModalBody>
        <p>{texto}</p>
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" data-modal-primary-focus onClick={onSeguir}>
          Seguir editando
        </Button>
        <Button kind="danger--tertiary" onClick={onDescartar}>
          Descartar
        </Button>
        {puedeGuardar && <Button onClick={onGuardar}>{textoGuardar}</Button>}
      </ModalFooter>
    </ComposedModal>
  );
}
