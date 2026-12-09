import { InlineLoading, InlineNotification } from '@carbon/react';
import type { EnvioRespuesta, TipoDocumento } from '@smo/shared';
import { useState } from 'react';

import { usePermiso } from '../auth/useAuth';
import { useAtencionDetalle } from '../lib/consultas-medico';
import { formatearFechaHora } from '../lib/fecha';
import { Certificado, Receta } from './DocumentosClinicos';
import { ModalEnviarDocumento } from './ModalEnviarDocumento';
import { ModalImpresion } from './ModalImpresion';

interface ModalDocumentoProps {
  idAtencion: number;
  tipo: TipoDocumento;
  onCerrar: () => void;
}

/** "Receta enviada" / "Certificado enviado" */
const ENVIADO: Record<TipoDocumento, string> = {
  receta: 'Receta enviada',
  certificado: 'Certificado enviado',
};

/**
 * Ver receta / ver certificado: formato listo para imprimir y, con el permiso "atenciones",
 * "Enviar por correo" al paciente.
 */
export function ModalDocumento({ idAtencion, tipo, onCerrar }: ModalDocumentoProps) {
  const consulta = useAtencionDetalle(idAtencion);
  const puedeEnviar = usePermiso('atenciones');
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState<EnvioRespuesta | null>(null);
  const detalle = consulta.data;
  const receta = tipo === 'receta';
  const titulo = receta ? 'Receta médica' : 'Certificado médico';
  const disponible = detalle && (receta ? detalle.receta : detalle.certificado);
  const ultimoEnvio = detalle && (receta ? detalle.recetaEnviada : detalle.certificadoEnviado);

  if (enviando && detalle && disponible) {
    return (
      <ModalEnviarDocumento
        detalle={detalle}
        tipo={tipo}
        onCancelar={() => setEnviando(false)}
        onEnviado={(envio) => {
          setEnviado(envio);
          setEnviando(false);
        }}
      />
    );
  }

  return (
    <ModalImpresion
      titulo={titulo}
      onCerrar={onCerrar}
      nombreArchivo={
        detalle &&
        `${titulo} ${receta ? detalle.codigo : detalle.certificado?.codigo} - ${detalle.paciente.apellidos} ${detalle.paciente.nombres}`
      }
      onEnviar={
        puedeEnviar && disponible
          ? () => {
              setEnviado(null);
              setEnviando(true);
            }
          : undefined
      }
      notificacion={
        enviado ? (
          <InlineNotification
            kind="success"
            lowContrast
            role="status"
            title={ENVIADO[tipo]}
            subtitle={`Se envió a ${enviado.correo}.`}
            onClose={() => setEnviado(null)}
          />
        ) : ultimoEnvio ? (
          <p className="smo-ayuda smo-documento-enviado">
            {ENVIADO[tipo]} el {formatearFechaHora(ultimoEnvio.fecha).slice(0, 16)} a{' '}
            {ultimoEnvio.correo}.
          </p>
        ) : null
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
