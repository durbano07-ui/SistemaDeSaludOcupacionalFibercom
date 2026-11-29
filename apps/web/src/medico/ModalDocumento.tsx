import { Printer } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  InlineLoading,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from '@carbon/react';
import { createPortal } from 'react-dom';

import { useAtencionDetalle } from '../lib/consultas-medico';
import { Certificado, Receta } from './DocumentosClinicos';

export type TipoDocumento = 'receta' | 'certificado';

interface ModalDocumentoProps {
  idAtencion: number | null;
  tipo: TipoDocumento;
  onCerrar: () => void;
}

/** Ver receta / ver certificado: formato listo para imprimir. */
export function ModalDocumento({ idAtencion, tipo, onCerrar }: ModalDocumentoProps) {
  const consulta = useAtencionDetalle(idAtencion);
  const detalle = consulta.data;
  const titulo = tipo === 'receta' ? 'Receta médica' : 'Certificado médico';
  const disponible = detalle && (tipo === 'receta' ? detalle.receta : detalle.certificado);

  return (
    <ComposedModal
      open={idAtencion !== null}
      onClose={onCerrar}
      size="lg"
      className="smo-modal smo-modal--documento"
      aria-label={titulo}
    >
      <ModalHeader title={titulo} closeModal={onCerrar} iconDescription="Cerrar" />
      <ModalBody>
        {consulta.isPending ? (
          <InlineLoading description="Cargando…" />
        ) : consulta.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se pudo cargar el documento"
            subtitle="Inténtalo de nuevo."
          />
        ) : !disponible ? (
          <p>Esta atención no tiene {tipo === 'receta' ? 'receta' : 'certificado'}.</p>
        ) : (
          <div className="smo-impresion">
            {tipo === 'receta' ? <Receta detalle={detalle} /> : <Certificado detalle={detalle} />}
          </div>
        )}
        {disponible &&
          createPortal(
            // Copia que solo se ve al imprimir (ver _medico.scss)
            <div className="smo-zona-impresion" aria-hidden="true">
              {tipo === 'receta' ? <Receta detalle={detalle} /> : <Certificado detalle={detalle} />}
            </div>,
            document.body,
          )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" onClick={onCerrar}>
          Cerrar
        </Button>
        <Button
          kind="primary"
          renderIcon={Printer}
          disabled={!disponible}
          onClick={() => window.print()}
        >
          Imprimir
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}
