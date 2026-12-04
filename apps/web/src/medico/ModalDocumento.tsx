import { InlineLoading, InlineNotification } from '@carbon/react';

import { useAtencionDetalle } from '../lib/consultas-medico';
import { Certificado, Receta } from './DocumentosClinicos';
import { ModalImpresion } from './ModalImpresion';

export type TipoDocumento = 'receta' | 'certificado';

interface ModalDocumentoProps {
  idAtencion: number;
  tipo: TipoDocumento;
  onCerrar: () => void;
}

/** Ver receta / ver certificado: formato listo para imprimir. */
export function ModalDocumento({ idAtencion, tipo, onCerrar }: ModalDocumentoProps) {
  const consulta = useAtencionDetalle(idAtencion);
  const detalle = consulta.data;
  const receta = tipo === 'receta';
  const titulo = receta ? 'Receta médica' : 'Certificado médico';
  const disponible = detalle && (receta ? detalle.receta : detalle.certificado);

  return (
    <ModalImpresion
      titulo={titulo}
      onCerrar={onCerrar}
      nombreArchivo={
        detalle &&
        `${titulo} ${receta ? detalle.codigo : detalle.certificado?.codigo} - ${detalle.paciente.apellidos} ${detalle.paciente.nombres}`
      }
      aviso={
        consulta.isPending ? (
          <InlineLoading description="Cargando…" />
        ) : consulta.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se pudo cargar el documento"
            subtitle="Inténtalo de nuevo."
          />
        ) : (
          <p>Esta atención no tiene {receta ? 'receta' : 'certificado'}.</p>
        )
      }
      documento={
        disponible ? (
          receta ? (
            <Receta detalle={detalle} />
          ) : (
            <Certificado detalle={detalle} />
          )
        ) : null
      }
    />
  );
}
