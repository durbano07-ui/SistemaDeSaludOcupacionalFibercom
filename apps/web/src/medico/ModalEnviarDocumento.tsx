import { Email } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from '@carbon/react';
import type { AtencionDetalle, EnvioRespuesta, TipoDocumento } from '@smo/shared';
import { useState } from 'react';

import { ErrorApi } from '../lib/api';
import { useEnviarDocumento } from '../lib/consultas-medico';
import { formatearFechaHora } from '../lib/fecha';

/** "la receta médica ATE-…" / "el certificado médico CER-…" */
const DOCUMENTO: Record<TipoDocumento, string> = {
  receta: 'la receta médica',
  certificado: 'el certificado médico',
};

interface ModalEnviarDocumentoProps {
  detalle: AtencionDetalle;
  tipo: TipoDocumento;
  onCancelar: () => void;
  onEnviado: (envio: EnvioRespuesta) => void;
}

/**
 * Confirma el envío de la receta o el certificado en PDF al correo registrado del paciente (el
 * médico no lo escribe). Sin correo registrado no se puede enviar.
 */
export function ModalEnviarDocumento({
  detalle,
  tipo,
  onCancelar,
  onEnviado,
}: ModalEnviarDocumentoProps) {
  const envio = useEnviarDocumento(detalle.id, detalle.paciente.id);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const { correo, nombres, apellidos } = detalle.paciente;
  const codigo = tipo === 'receta' ? detalle.codigo : detalle.certificado?.codigo;
  const anterior = tipo === 'receta' ? detalle.recetaEnviada : detalle.certificadoEnviado;
  const titulo = `Enviar ${tipo} por correo`;

  const confirmar = async () => {
    setErrorGeneral(null);
    try {
      onEnviado(await envio.mutateAsync({ tipo }));
    } catch (error) {
      setErrorGeneral(
        error instanceof ErrorApi ? error.message : 'No se pudo enviar. Inténtalo de nuevo.',
      );
    }
  };

  return (
    <ComposedModal open onClose={onCancelar} size="sm" className="smo-modal" aria-label={titulo}>
      <ModalHeader label={codigo} title={titulo} closeModal={onCancelar} iconDescription="Cerrar" />
      <ModalBody className="smo-envio-documento">
        {errorGeneral && (
          <InlineNotification
            kind="error"
            lowContrast
            title="No se envió el correo"
            subtitle={errorGeneral}
            onClose={() => setErrorGeneral(null)}
          />
        )}
        {correo ? (
          <p>
            Se enviará {DOCUMENTO[tipo]} {codigo} en PDF a {nombres} {apellidos}, a su correo
            registrado: <strong>{correo}</strong>
          </p>
        ) : (
          <InlineNotification
            kind="warning"
            lowContrast
            hideCloseButton
            title="El paciente no tiene correo registrado"
            subtitle="Pide al administrador que lo registre en Usuarios para poder enviarle el documento."
          />
        )}
        {correo && anterior && (
          <InlineNotification
            kind="info"
            lowContrast
            hideCloseButton
            title="Ya se envió"
            subtitle={`El ${formatearFechaHora(anterior.fecha).slice(0, 16)} a ${anterior.correo}. Se enviará otra vez.`}
          />
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" disabled={envio.isPending} onClick={onCancelar}>
          Cancelar
        </Button>
        <Button
          renderIcon={Email}
          disabled={!correo || envio.isPending}
          onClick={() => void confirmar()}
        >
          {envio.isPending ? 'Enviando…' : 'Enviar'}
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}
