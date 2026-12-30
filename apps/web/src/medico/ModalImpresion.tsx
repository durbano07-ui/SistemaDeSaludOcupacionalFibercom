import { Email, Printer } from '@carbon/icons-react';
import { Button, ComposedModal, ModalBody, ModalFooter, ModalHeader } from '@carbon/react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { ancla } from '../tutoriales/ancla';

interface ModalImpresionProps {
  titulo: string;
  onCerrar: () => void;
  /** Lo que se muestra mientras no hay documento (cargando, error, "no tiene…"). */
  aviso?: ReactNode;
  /** Documento con el formato FIBERCOM; null mientras no esté disponible. */
  documento: ReactNode | null;
  /** Nombre que el navegador propone al guardar como PDF. */
  nombreArchivo?: string;
  /** Aviso sobre el documento (enviado por correo…); se ve en el modal, no al imprimir. */
  notificacion?: ReactNode;
  /** Si se indica, el pie muestra "Enviar por correo". */
  onEnviar?: () => void;
}

/**
 * Modal con un documento listo para imprimir o guardar como PDF (desde el diálogo de impresión del
 * navegador). Al imprimir solo sale la copia montada en `.smo-zona-impresion` (ver _medico.scss).
 */
export function ModalImpresion({
  titulo,
  onCerrar,
  aviso,
  documento,
  nombreArchivo,
  notificacion,
  onEnviar,
}: ModalImpresionProps) {
  const imprimir = () => {
    // El navegador usa el título de la página como nombre del PDF
    const tituloAnterior = document.title;
    if (nombreArchivo) document.title = nombreArchivo;
    window.print();
    document.title = tituloAnterior;
  };

  return (
    <ComposedModal
      open
      onClose={onCerrar}
      size="lg"
      className="smo-modal smo-modal--documento"
      aria-label={titulo}
    >
      <ModalHeader title={titulo} closeModal={onCerrar} iconDescription="Cerrar" />
      <ModalBody>
        {documento && notificacion}
        {documento ? <div className="smo-impresion">{documento}</div> : aviso}
        {documento &&
          createPortal(
            // Copia que solo se ve al imprimir
            <div className="smo-zona-impresion" aria-hidden="true">
              {documento}
            </div>,
            document.body,
          )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" onClick={onCerrar}>
          Cerrar
        </Button>
        {onEnviar && (
          <Button
            {...ancla('atenciones.enviar-correo')}
            kind="tertiary"
            renderIcon={Email}
            disabled={!documento}
            onClick={onEnviar}
          >
            Enviar por correo
          </Button>
        )}
        <Button
          {...ancla('atenciones.imprimir')}
          kind="primary"
          renderIcon={Printer}
          disabled={!documento}
          onClick={imprimir}
        >
          Imprimir / Guardar PDF
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}
