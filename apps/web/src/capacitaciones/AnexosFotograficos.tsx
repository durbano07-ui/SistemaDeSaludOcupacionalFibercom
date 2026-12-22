import { TrashCan } from '@carbon/icons-react';
import {
  FileUploaderDropContainer,
  IconButton,
  InlineNotification,
  SkeletonPlaceholder,
  Tag,
} from '@carbon/react';
import { type AnexoCapacitacion, EXTENSIONES_ANEXO, LIMITES_CAPACITACION } from '@smo/shared';
import { useEffect, useRef, useState } from 'react';

import { useAnexosCapacitacion, useImagenAnexo } from '../lib/consultas-capacitaciones';
import { EstadoError } from './EstadoError';

const BYTES_MAXIMOS = LIMITES_CAPACITACION.megabytesAnexo * 1024 ** 2;

const extension = (nombre: string) => /\.[^.]+$/.exec(nombre)?.[0].toLowerCase() ?? '';

/** Motivo por el que no se acepta una foto; null si se acepta. */
function problemaDeFoto(foto: File): string | null {
  if (!(EXTENSIONES_ANEXO as readonly string[]).includes(extension(foto.name))) {
    return `«${foto.name}» no es una foto JPG o PNG`;
  }
  if (foto.size > BYTES_MAXIMOS) {
    return `«${foto.name}» supera los ${LIMITES_CAPACITACION.megabytesAnexo} MB`;
  }
  return null;
}

/** Muestra un Blob con una URL temporal, que se libera al cambiar o desmontar. */
function ImagenBlob({ blob, alt }: { blob: Blob; alt: string }) {
  const imagen = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // jsdom (pruebas) no implementa createObjectURL
    if (!imagen.current || typeof URL.createObjectURL !== 'function') return;
    const url = URL.createObjectURL(blob);
    imagen.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <img ref={imagen} alt={alt} />;
}

function Tarjeta({
  nombre,
  blob,
  cargando,
  nueva,
  onQuitar,
}: {
  nombre: string;
  blob: Blob | undefined;
  cargando?: boolean;
  nueva?: boolean;
  onQuitar: () => void;
}) {
  return (
    <li className="smo-anexos__foto">
      {blob ? (
        <ImagenBlob blob={blob} alt={nombre} />
      ) : (
        <SkeletonPlaceholder className="smo-anexos__cargando" aria-busy={cargando} />
      )}
      <div className="smo-anexos__pie">
        <span className="smo-anexos__nombre" title={nombre}>
          {nombre}
        </span>
        {nueva && (
          <Tag size="sm" type="green">
            Nueva
          </Tag>
        )}
        <IconButton kind="ghost" size="sm" label={`Quitar la foto ${nombre}`} onClick={onQuitar}>
          <TrashCan />
        </IconButton>
      </div>
    </li>
  );
}

function FotoGuardada({
  idCapacitacion,
  anexo,
  onQuitar,
}: {
  idCapacitacion: number;
  anexo: AnexoCapacitacion;
  onQuitar: () => void;
}) {
  const imagen = useImagenAnexo(idCapacitacion, anexo.id);
  return (
    <Tarjeta
      nombre={anexo.nombreOriginal}
      blob={imagen.data}
      cargando={imagen.isPending}
      onQuitar={onQuitar}
    />
  );
}

interface AnexosFotograficosProps {
  idCapacitacion: number;
  /** Ids de los anexos guardados que se quitarán al guardar. */
  quitar: number[];
  onQuitar: (quitar: number[]) => void;
  /** Fotos nuevas que se subirán al guardar. */
  nuevas: File[];
  onNuevas: (nuevas: File[]) => void;
}

/** Anexos fotográficos (evidencia) en la edición; los cambios se aplican al guardar. */
export function AnexosFotograficos({
  idCapacitacion,
  quitar,
  onQuitar,
  nuevas,
  onNuevas,
}: AnexosFotograficosProps) {
  const consulta = useAnexosCapacitacion(idCapacitacion);
  const [rechazadas, setRechazadas] = useState<string[]>([]);

  const guardadas = (consulta.data ?? []).filter((a) => !quitar.includes(a.id));
  const disponibles = LIMITES_CAPACITACION.anexos - guardadas.length - nuevas.length;

  const agregar = (archivos: File[]) => {
    const problemas = archivos.map(problemaDeFoto).filter((p): p is string => p !== null);
    const validas = archivos.filter((a) => !problemaDeFoto(a));
    if (validas.length > disponibles) {
      problemas.push(`Máximo ${LIMITES_CAPACITACION.anexos} fotos por capacitación`);
    }
    setRechazadas(problemas);
    onNuevas([...nuevas, ...validas.slice(0, Math.max(disponibles, 0))]);
  };

  return (
    <fieldset className="smo-anexos smo-formulario-capacitacion__ancho">
      <legend className="cds--label">Anexos fotográficos (opcional)</legend>
      {consulta.isError ? (
        <EstadoError
          titulo="No se pudieron cargar los anexos"
          reintentando={consulta.isFetching}
          onReintentar={() => void consulta.refetch()}
        />
      ) : (
        <>
          {consulta.isPending ? (
            <SkeletonPlaceholder className="smo-anexos__cargando" />
          ) : (
            (guardadas.length > 0 || nuevas.length > 0) && (
              <ul className="smo-anexos__lista" aria-label="Fotos de la capacitación">
                {guardadas.map((a) => (
                  <FotoGuardada
                    key={a.id}
                    idCapacitacion={idCapacitacion}
                    anexo={a}
                    onQuitar={() => onQuitar([...quitar, a.id])}
                  />
                ))}
                {nuevas.map((foto, i) => (
                  <Tarjeta
                    // Un mismo archivo puede elegirse dos veces: la posición distingue
                    key={`${foto.name}-${foto.lastModified}-${String(i)}`}
                    nombre={foto.name}
                    blob={foto}
                    nueva
                    onQuitar={() => onNuevas(nuevas.filter((_, j) => j !== i))}
                  />
                ))}
              </ul>
            )
          )}
          {rechazadas.length > 0 && (
            <InlineNotification
              kind="warning"
              lowContrast
              title="Algunas fotos no se agregaron"
              subtitle={rechazadas.join(' · ')}
              onClose={() => setRechazadas([])}
            />
          )}
          <FileUploaderDropContainer
            id={`anexos-${idCapacitacion}`}
            labelText={`Arrastra fotos aquí o haz clic para elegirlas (JPG o PNG, hasta ${LIMITES_CAPACITACION.megabytesAnexo} MB)`}
            accept={[...EXTENSIONES_ANEXO]}
            multiple
            disabled={disponibles <= 0}
            onAddFiles={(_, { addedFiles }) => agregar(addedFiles as File[])}
          />
        </>
      )}
    </fieldset>
  );
}
