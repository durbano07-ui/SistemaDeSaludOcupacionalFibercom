import {
  Button,
  ComposedModal,
  InlineLoading,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  TextInput,
} from '@carbon/react';
import {
  type AtencionDetalle,
  calcularFechaFin,
  certificadoSchema,
  fechaLocal,
  fechaSchema,
  NOMBRES_TIPO_EVENTO,
} from '@smo/shared';
import { type ReactNode, useState } from 'react';

import { usePermiso } from '../auth/useAuth';
import { ErrorApi } from '../lib/api';
import { useAtencionDetalle, useEmitirCertificado } from '../lib/consultas-medico';
import { formatearDia, formatearFechaHora } from '../lib/fecha';
import { useFormulario } from '../lib/formulario';
import type { TipoDocumento } from './ModalDocumento';

// "Ver atención" (pestaña Consultas anteriores): todo lo registrado en una atención, solo lectura.
// Desde aquí se abren la receta y el certificado, si la atención los tiene; si no tiene
// certificado, se puede emitir (permiso "atenciones").

const SIN_REGISTRAR = 'Sin registrar';

const TIPOS_ATENCION = { primera: 'Primera', subsecuente: 'Subsecuente' } as const;

/** Signos vitales registrados, con su unidad; los que no se tomaron no aparecen. */
function signosVitales({ evolucion: e }: AtencionDetalle): [string, string][] {
  const signos: [string, string | null][] = [
    [
      'Tensión arterial',
      e.presionSistolica !== null && e.presionDiastolica !== null
        ? `${e.presionSistolica}/${e.presionDiastolica} mmHg`
        : null,
    ],
    ['Frecuencia cardiaca', e.frecuenciaCardiaca !== null ? `${e.frecuenciaCardiaca} lpm` : null],
    [
      'Frecuencia respiratoria',
      e.frecuenciaRespiratoria !== null ? `${e.frecuenciaRespiratoria} rpm` : null,
    ],
    ['Saturación de O₂', e.saturacionO2 !== null ? `${e.saturacionO2} %` : null],
    ['Temperatura', e.temperatura !== null ? `${e.temperatura} °C` : null],
  ];
  return signos.filter((s): s is [string, string] => s[1] !== null);
}

/** Lista de datos etiqueta → valor; lo vacío se muestra como "Sin registrar". */
function Datos({ datos }: { datos: [string, ReactNode][] }) {
  return (
    <dl className="smo-historia__datos">
      {datos.map(([etiqueta, valor]) => (
        <div key={etiqueta}>
          <dt>{etiqueta}</dt>
          <dd className={valor ? undefined : 'smo-historia__vacio'}>{valor || SIN_REGISTRAR}</dd>
        </div>
      ))}
    </dl>
  );
}

function Apartado({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="smo-atencion__apartado" aria-label={titulo}>
      <h4>{titulo}</h4>
      {children}
    </section>
  );
}

function ContenidoAtencion({ detalle: d }: { detalle: AtencionDetalle }) {
  const signos = signosVitales(d);
  const medico = [d.medico.nombres, d.medico.apellidos].join(' ');

  return (
    <div className="smo-atencion">
      <Apartado titulo="Datos de la atención">
        <Datos
          datos={[
            ['Fecha', formatearFechaHora(d.fecha)],
            ['Tipo de atención', TIPOS_ATENCION[d.tipoAtencion]],
            ['Tipo de evento', NOMBRES_TIPO_EVENTO[d.tipoEvento]],
            ...(d.ocurrioEnTrabajo === null
              ? []
              : [
                  ['¿Ocurrió en el trabajo?', d.ocurrioEnTrabajo ? 'Sí' : 'No'] as [string, string],
                ]),
            ['Atendido por', medico],
            ['Próxima cita', d.proximaCita && formatearDia(d.proximaCita)],
          ]}
        />
      </Apartado>

      <Apartado titulo="Evolución">
        <Datos
          datos={[
            ['Motivo de consulta', d.evolucion.motivo],
            ['Enfermedad actual', d.evolucion.enfermedadActual],
          ]}
        />
      </Apartado>

      <Apartado titulo="Signos vitales">
        {signos.length > 0 ? (
          <Datos datos={signos} />
        ) : (
          <p className="smo-historia__vacio">{SIN_REGISTRAR}</p>
        )}
      </Apartado>

      <Apartado titulo="Examen físico y diagnóstico">
        <Datos
          datos={[
            ['Examen físico', d.evolucion.examenFisico],
            [
              d.diagnosticosAdicionales.length > 0 ? 'Diagnósticos' : 'Diagnóstico',
              <ul className="smo-atencion__diagnosticos">
                {[d.diagnostico, ...d.diagnosticosAdicionales].map((dx, i) => (
                  <li key={dx.codigo}>
                    <strong>{dx.codigo}</strong> {dx.descripcion}
                    {i === 0 && d.diagnosticosAdicionales.length > 0 && ' (principal)'}
                  </li>
                ))}
              </ul>,
            ],
            ['Tratamiento', d.evolucion.tratamiento],
            ['Observaciones', d.observaciones],
          ]}
        />
      </Apartado>

      {d.receta && (
        <Apartado titulo="Receta">
          <ul className="smo-atencion__medicamentos">
            {d.receta.medicamentos.map((m, i) => (
              <li key={i}>
                <strong>
                  {[m.nombre, m.presentacion, m.concentracion].filter(Boolean).join(' ')}
                </strong>{' '}
                · Cantidad: {m.cantidad} · {m.dosis}, {m.frecuencia}, {m.duracion}
                {m.indicaciones && <span className="smo-atencion__nota">{m.indicaciones}</span>}
              </li>
            ))}
          </ul>
          <Datos
            datos={[
              ['Recomendaciones', d.receta.recomendaciones],
              ['Signos de alarma', d.receta.signosAlarma],
              ['Advertencias', d.receta.advertencias],
            ]}
          />
        </Apartado>
      )}

      {d.certificado && (
        <Apartado titulo="Certificado de reposo">
          <Datos
            datos={[
              ['Código', d.certificado.codigo],
              ['Días de reposo', String(d.certificado.dias)],
              [
                'Desde – hasta',
                `${formatearDia(d.certificado.fechaInicio)} – ${formatearDia(d.certificado.fechaFin)}`,
              ],
              ['Observación', d.certificado.observacion],
            ]}
          />
        </Apartado>
      )}
    </div>
  );
}

/** Emitir el certificado de reposo que no se emitió al registrar la atención. */
function FormularioCertificado({
  detalle,
  onCancelar,
  onEmitido,
}: {
  detalle: AtencionDetalle;
  onCancelar: () => void;
  onEmitido: () => void;
}) {
  const emitir = useEmitirCertificado(detalle.id);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useFormulario(certificadoSchema, {
    // Por defecto el reposo empieza el día de la atención
    defaultValues: { dias: '1', fechaInicio: fechaLocal(detalle.fecha) },
  });

  const dias = Number(watch('dias'));
  const inicio = String(watch('fechaInicio'));
  const fechaFin =
    fechaSchema.safeParse(inicio).success && Number.isInteger(dias) && dias >= 1 && dias <= 365
      ? calcularFechaFin(inicio, dias)
      : null;

  const enviar = handleSubmit(async (datos) => {
    setErrorGeneral(null);
    try {
      await emitir.mutateAsync(datos);
      onEmitido();
    } catch (error) {
      setErrorGeneral(
        error instanceof ErrorApi ? error.message : 'No se pudo emitir. Inténtalo de nuevo.',
      );
    }
  });

  return (
    <form noValidate onSubmit={(e) => void enviar(e)}>
      <ModalBody>
        {errorGeneral && (
          <InlineNotification
            kind="error"
            lowContrast
            title="No se emitió el certificado"
            subtitle={errorGeneral}
            onClose={() => setErrorGeneral(null)}
          />
        )}
        <p className="smo-ayuda">
          Certificado de reposo de la atención del {formatearFechaHora(detalle.fecha)} (
          {detalle.diagnostico.codigo} {detalle.diagnostico.descripcion}).
        </p>
        <div className="smo-formulario__fila">
          <TextInput
            id="emitir-certificado-dias"
            labelText="Días de reposo"
            inputMode="numeric"
            invalid={Boolean(errors.dias)}
            invalidText={errors.dias?.message}
            {...register('dias')}
          />
          <TextInput
            id="emitir-certificado-inicio"
            type="date"
            labelText="Fecha de inicio"
            min={fechaLocal(detalle.fecha)}
            invalid={Boolean(errors.fechaInicio)}
            invalidText={errors.fechaInicio?.message}
            {...register('fechaInicio')}
          />
          <p className="smo-formulario__calculado" aria-live="polite">
            Fecha de fin: <strong>{fechaFin ? formatearDia(fechaFin) : '—'}</strong>
          </p>
        </div>
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" disabled={isSubmitting} onClick={onCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          Emitir certificado
        </Button>
      </ModalFooter>
    </form>
  );
}

interface ModalAtencionProps {
  idAtencion: number;
  onCerrar: () => void;
  onVerDocumento: (tipo: TipoDocumento) => void;
}

export function ModalAtencion({ idAtencion, onCerrar, onVerDocumento }: ModalAtencionProps) {
  const consulta = useAtencionDetalle(idAtencion);
  const detalle = consulta.data;
  const puedeEmitir = usePermiso('atenciones');
  const [emitiendo, setEmitiendo] = useState(false);
  const titulo = emitiendo ? 'Emitir certificado de reposo' : 'Detalle de la atención';

  return (
    <ComposedModal open onClose={onCerrar} size="lg" className="smo-modal" aria-label={titulo}>
      <ModalHeader
        label={detalle?.codigo}
        title={titulo}
        closeModal={onCerrar}
        iconDescription="Cerrar"
      />
      {emitiendo && detalle ? (
        <FormularioCertificado
          detalle={detalle}
          onCancelar={() => setEmitiendo(false)}
          // Recién emitido: se muestra listo para imprimir
          onEmitido={() => onVerDocumento('certificado')}
        />
      ) : (
        <>
          <ModalBody>
            {consulta.isPending ? (
              <InlineLoading description="Cargando atención…" />
            ) : consulta.isError ? (
              <InlineNotification
                kind="error"
                lowContrast
                hideCloseButton
                title="No se pudo cargar la atención"
                subtitle="Inténtalo de nuevo."
              />
            ) : (
              <ContenidoAtencion detalle={consulta.data} />
            )}
          </ModalBody>
          <ModalFooter className="smo-modal__pie">
            <Button kind="secondary" onClick={onCerrar}>
              Cerrar
            </Button>
            {detalle?.receta && (
              <Button kind="tertiary" onClick={() => onVerDocumento('receta')}>
                Ver receta
              </Button>
            )}
            {detalle?.certificado && (
              <Button kind="tertiary" onClick={() => onVerDocumento('certificado')}>
                Ver certificado
              </Button>
            )}
            {detalle && !detalle.certificado && puedeEmitir && (
              <Button kind="primary" onClick={() => setEmitiendo(true)}>
                Emitir certificado
              </Button>
            )}
          </ModalFooter>
        </>
      )}
    </ComposedModal>
  );
}
