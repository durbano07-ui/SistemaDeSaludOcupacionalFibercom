import { Email } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput,
} from '@carbon/react';
import {
  type AtencionDetalle,
  envioDocumentoSchema,
  type EnvioRespuesta,
  type TipoDocumento,
} from '@smo/shared';
import { useState } from 'react';

import { ErrorApi } from '../lib/api';
import { useEnviarDocumento } from '../lib/consultas-medico';
import { formatearFechaHora } from '../lib/fecha';
import { useFormulario } from '../lib/formulario';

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
 * Confirma el correo al que se envía la receta o el certificado en PDF. Propone el correo
 * registrado del paciente; si no tiene, se escribe uno solo para este envío.
 */
export function ModalEnviarDocumento({
  detalle,
  tipo,
  onCancelar,
  onEnviado,
}: ModalEnviarDocumentoProps) {
  const envio = useEnviarDocumento(detalle.id, detalle.paciente.id);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useFormulario(envioDocumentoSchema, {
    defaultValues: { tipo, correo: detalle.paciente.correo ?? '' },
  });

  const codigo = tipo === 'receta' ? detalle.codigo : detalle.certificado?.codigo;
  const anterior = tipo === 'receta' ? detalle.recetaEnviada : detalle.certificadoEnviado;
  const titulo = `Enviar ${tipo} por correo`;

  const enviarFormulario = handleSubmit(async (datos) => {
    setErrorGeneral(null);
    try {
      onEnviado(await envio.mutateAsync(datos));
    } catch (error) {
      setErrorGeneral(
        error instanceof ErrorApi ? error.message : 'No se pudo enviar. Inténtalo de nuevo.',
      );
    }
  });

  return (
    <ComposedModal open onClose={onCancelar} size="sm" className="smo-modal" aria-label={titulo}>
      <ModalHeader label={codigo} title={titulo} closeModal={onCancelar} iconDescription="Cerrar" />
      <form noValidate onSubmit={(e) => void enviarFormulario(e)}>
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
          <p className="smo-ayuda">
            Se enviará {DOCUMENTO[tipo]} {codigo} en PDF a {detalle.paciente.nombres}{' '}
            {detalle.paciente.apellidos}.
          </p>
          {anterior && (
            <InlineNotification
              kind="info"
              lowContrast
              hideCloseButton
              title="Ya se envió"
              subtitle={`El ${formatearFechaHora(anterior.fecha).slice(0, 16)} a ${anterior.correo}. Se enviará otra vez.`}
            />
          )}
          <TextInput
            id="enviar-documento-correo"
            type="email"
            labelText="Correo del paciente"
            helperText={
              detalle.paciente.correo
                ? undefined
                : 'El paciente no tiene correo registrado: escríbelo para este envío.'
            }
            invalid={Boolean(errors.correo)}
            invalidText={errors.correo?.message}
            {...register('correo')}
          />
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={onCancelar}>
            Cancelar
          </Button>
          <Button type="submit" renderIcon={Email} disabled={isSubmitting}>
            {isSubmitting ? 'Enviando…' : 'Enviar'}
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}
