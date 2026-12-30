import { CheckmarkOutline } from '@carbon/icons-react';
import {
  Button,
  Checkbox,
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Search,
  SkeletonText,
  TextInput,
} from '@carbon/react';
import { type AsistenteCapacitacion, asistio, type Capacitacion } from '@smo/shared';
import { useEffect, useState } from 'react';

import { useAsistencia, useGuardarAsistencia } from '../lib/consultas-capacitaciones';
import { formatearDia } from '../lib/fecha';
import { normalizar, textoMarcarTodo } from '../lib/texto';
import { ancla } from '../tutoriales/ancla';
import { ConfirmarCierre } from './ConfirmarCierre';
import { EstadoError } from './EstadoError';
import { mensajeDeError } from './formulario-capacitacion';

interface ModalAsistenciaProps {
  capacitacion: Capacitacion;
  onCerrar: () => void;
  onGuardada: (capacitacion: Capacitacion) => void;
}

/** Tomar la asistencia de una capacitación: se marca a quienes asistieron y se anota el
 * motivo de los demás. */
export function ModalAsistencia(props: ModalAsistenciaProps) {
  const { capacitacion: c, onCerrar } = props;
  const consulta = useAsistencia(c.id);
  const [sinGuardar, setSinGuardar] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  /** Con marcas o motivos sin guardar, se pregunta antes de cerrar. */
  const intentarCerrar = () => (sinGuardar ? setConfirmar(true) : onCerrar());
  return (
    <ComposedModal
      open
      size="lg"
      className="smo-modal smo-modal--asistencia"
      aria-label={`Asistencia de ${c.tema}`}
      preventCloseOnClickOutside
      onClose={() => {
        intentarCerrar();
        // Carbon no cierra el modal: lo cierra el padre al llamar a onCerrar
        return false;
      }}
    >
      <ModalHeader
        label={`Asistencia · ${formatearDia(c.fecha)}`}
        title={c.tema}
        iconDescription="Cerrar"
        closeModal={intentarCerrar}
      />
      {consulta.isSuccess ? (
        <Lista
          {...props}
          asistentes={consulta.data}
          onIntentarCerrar={intentarCerrar}
          onSinGuardar={setSinGuardar}
          confirmar={confirmar}
          onSeguir={() => setConfirmar(false)}
        />
      ) : (
        <ModalBody>
          {consulta.isError ? (
            <EstadoError
              titulo="No se pudo cargar el personal matriculado"
              reintentando={consulta.isFetching}
              onReintentar={() => void consulta.refetch()}
            />
          ) : (
            <SkeletonText paragraph lineCount={10} />
          )}
        </ModalBody>
      )}
    </ComposedModal>
  );
}

function Lista({
  capacitacion: c,
  asistentes,
  onCerrar,
  onGuardada,
  onIntentarCerrar,
  onSinGuardar,
  confirmar,
  onSeguir,
}: ModalAsistenciaProps & {
  asistentes: AsistenteCapacitacion[];
  onIntentarCerrar: () => void;
  onSinGuardar: (sinGuardar: boolean) => void;
  confirmar: boolean;
  onSeguir: () => void;
}) {
  const guardar = useGuardarAsistencia();
  const [busqueda, setBusqueda] = useState('');
  const [presentes, setPresentes] = useState(
    () => new Set(asistentes.filter((a) => asistio(a.asistencia)).map((a) => a.id)),
  );
  const [motivos, setMotivos] = useState(
    () => new Map(asistentes.map((a) => [a.id, a.observacion ?? ''])),
  );
  const sinGuardar =
    asistentes.some((a) => asistio(a.asistencia) !== presentes.has(a.id)) ||
    asistentes.some((a) => (a.observacion ?? '') !== motivos.get(a.id));
  useEffect(() => onSinGuardar(sinGuardar), [sinGuardar, onSinGuardar]);
  const termino = normalizar(busqueda.trim());
  const visibles = asistentes.filter((a) =>
    normalizar(`${a.apellidos} ${a.nombres} ${a.cedula}`).includes(termino),
  );
  const filtrado = visibles.length !== asistentes.length;
  const todos = visibles.length > 0 && visibles.every((a) => presentes.has(a.id));

  const marcar = (ids: number[], presente: boolean) =>
    setPresentes((actuales) => {
      const nuevos = new Set(actuales);
      for (const id of ids) {
        if (presente) nuevos.add(id);
        else nuevos.delete(id);
      }
      return nuevos;
    });

  const enviar = () =>
    guardar.mutate(
      {
        id: c.id,
        asistencia: asistentes.map((a) => {
          const presente = presentes.has(a.id);
          // Si no cambia, se conserva el estado que ya tenía (un retraso o una falta justificada)
          const igual = a.asistencia !== null && asistio(a.asistencia) === presente;
          return {
            id: a.id,
            asistencia: igual ? a.asistencia! : presente ? 'presente' : 'falta_injustificada',
            observacion: presente ? (igual ? a.observacion : null) : motivos.get(a.id)!,
          };
        }),
      },
      { onSuccess: onGuardada },
    );

  return (
    <>
      <ModalBody>
        <div className="smo-matricula">
          {guardar.isError && (
            <InlineNotification
              kind="error"
              lowContrast
              hideCloseButton
              title="No se guardó la asistencia"
              subtitle={mensajeDeError(guardar.error)}
            />
          )}
          <div className="smo-asistencia__cabecera">
            <div className="smo-asistencia__barra">
              <Search
                id="asistencia-buscar"
                size="md"
                labelText="Buscar persona"
                placeholder="Buscar por nombre o cédula"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                closeButtonLabelText="Limpiar búsqueda"
              />
              <Button
                kind="tertiary"
                size="md"
                renderIcon={todos ? undefined : CheckmarkOutline}
                disabled={visibles.length === 0}
                onClick={() =>
                  marcar(
                    visibles.map((a) => a.id),
                    !todos,
                  )
                }
              >
                {textoMarcarTodo(todos, filtrado, visibles.length)}
              </Button>
            </div>
            <p aria-live="polite">
              <strong>
                Asistieron {presentes.size} de {asistentes.length}
              </strong>
            </p>
          </div>
          {visibles.length === 0 ? (
            <p className="smo-admin__sin-dato smo-matricula__vacio">
              Nadie coincide con la búsqueda.
            </p>
          ) : (
            <fieldset className="smo-asistencia__lista">
              <legend className="cds--visually-hidden">Marca a quienes asistieron</legend>
              {visibles.map((a) => (
                <div key={a.id} className="smo-asistencia__fila">
                  <Checkbox
                    id={`asistencia-${a.id}`}
                    labelText={`${a.apellidos} ${a.nombres}`}
                    checked={presentes.has(a.id)}
                    onChange={(_, { checked }) => marcar([a.id], checked)}
                  />
                  {/* Mientras no se marque a nadie, todavía no se sabe quién faltó */}
                  {presentes.size > 0 && !presentes.has(a.id) && (
                    <TextInput
                      id={`motivo-${a.id}`}
                      size="sm"
                      hideLabel
                      labelText={`Motivo de la ausencia de ${a.apellidos} ${a.nombres}`}
                      placeholder="Motivo de la ausencia"
                      maxLength={255}
                      value={motivos.get(a.id)}
                      onChange={(e) => {
                        const { value } = e.target;
                        setMotivos((actuales) => new Map(actuales).set(a.id, value));
                      }}
                    />
                  )}
                </div>
              ))}
            </fieldset>
          )}
        </div>
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" disabled={guardar.isPending} onClick={onIntentarCerrar}>
          Cancelar
        </Button>
        <Button
          {...ancla('capacitaciones.guardar-asistencia')}
          disabled={guardar.isPending || presentes.size === 0}
          onClick={enviar}
        >
          {guardar.isPending ? 'Guardando…' : 'Guardar asistencia'}
        </Button>
      </ModalFooter>
      {confirmar && (
        <ConfirmarCierre
          titulo="¿Guardar la asistencia?"
          texto={
            presentes.size === 0
              ? 'No marcaste a nadie como presente, así que la asistencia todavía no se puede guardar. Si cierras, se perderán los cambios.'
              : 'Hiciste cambios en la asistencia. Si los descartas, se perderán.'
          }
          textoGuardar="Guardar asistencia"
          puedeGuardar={presentes.size > 0}
          onSeguir={onSeguir}
          onDescartar={onCerrar}
          onGuardar={() => {
            onSeguir();
            enviar();
          }}
        />
      )}
    </>
  );
}
