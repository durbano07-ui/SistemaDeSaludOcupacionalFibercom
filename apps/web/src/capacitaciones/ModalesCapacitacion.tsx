import { Add, TrashCan } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  IconButton,
  InlineNotification,
  Loading,
  ModalBody,
  ModalFooter,
  ModalHeader,
  SkeletonText,
  TextArea,
  TextInput,
} from '@carbon/react';
import {
  type Capacitacion,
  capacitacionEdicionSchema,
  capacitacionIniciada,
  fechaLocal,
  LIMITES_CAPACITACION,
  temaEdicionSchema,
  type TemaGuardado,
} from '@smo/shared';
import { useEffect, useRef, useState } from 'react';
import { type FieldPath, useFieldArray } from 'react-hook-form';
import { z } from 'zod';

import { ErrorApi } from '../lib/api';
import {
  useEditarCapacitacion,
  useEliminarCapacitacion,
  useGuardarAnexos,
  useInformeCapacitacion,
  useTemasCapacitacion,
} from '../lib/consultas-capacitaciones';
import { formatearDia } from '../lib/fecha';
import { useFormulario } from '../lib/formulario';
import { AnexosFotograficos } from './AnexosFotograficos';
import { ConfirmarCierre } from './ConfirmarCierre';
import { EstadoError } from './EstadoError';
import {
  campoDelFormulario,
  duracionInicial,
  duracionSchema,
  mensajeDeError,
} from './formulario-capacitacion';
import { SelectorDuracion } from './SelectorDuracion';

/** Lo que se está haciendo con el modal abierto. */
export type Accion =
  | { tipo: 'crear' }
  | { tipo: 'ver' | 'asistencia' | 'editar' | 'eliminar'; capacitacion: Capacitacion };

/** Mañana, 'YYYY-MM-DD': la fecha más próxima a la que se puede mover una capacitación. */
const manana = () => fechaLocal(new Date(Date.now() + 86_400_000));

/**
 * Edición de los datos generales y los subtemas; la duración se elige en horas y minutos. El id
 * del subtema va como `idTema` (los nuevos no tienen): useFieldArray usa `id` para sus claves.
 */
const formularioSchema = capacitacionEdicionSchema
  .omit({ duracionMinutos: true, temas: true })
  .extend({
    duracion: duracionSchema,
    temas: z
      .array(temaEdicionSchema.omit({ id: true }).extend({ idTema: z.number().optional() }))
      .min(1, 'Debe quedar al menos un subtema'),
  })
  .transform(({ duracion, temas, ...resto }) => ({
    ...resto,
    duracionMinutos: duracion,
    temas: temas.map(({ idTema, ...tema }) => ({ id: idTema, ...tema })),
  }));
type CampoFormulario = FieldPath<z.input<typeof formularioSchema>>;

interface ModalEditarProps {
  capacitacion: Capacitacion;
  onCerrar: () => void;
  onGuardada: (capacitacion: Capacitacion) => void;
}

const TITULO_EDITAR = 'Editar capacitación';

/** Carga los subtemas y abre el formulario con ellos. */
export function ModalEditar(props: ModalEditarProps) {
  const temas = useTemasCapacitacion(props.capacitacion.id);
  if (temas.isSuccess) return <FormularioEditar {...props} temas={temas.data} />;
  return (
    <ComposedModal
      open
      size="lg"
      className="smo-modal"
      aria-label={TITULO_EDITAR}
      onClose={props.onCerrar}
    >
      <ModalHeader title={TITULO_EDITAR} iconDescription="Cerrar" />
      <ModalBody>
        {temas.isError ? (
          <EstadoError
            titulo="No se pudo cargar la capacitación"
            reintentando={temas.isFetching}
            onReintentar={() => void temas.refetch()}
          />
        ) : (
          <SkeletonText paragraph lineCount={8} />
        )}
      </ModalBody>
    </ComposedModal>
  );
}

/** Cuánto se pierde al quitar un subtema. */
function contenidoDe(tema: TemaGuardado | undefined): string | null {
  if (!tema || (tema.materiales === 0 && tema.actividades === 0)) return null;
  const partes = [
    tema.materiales > 0 &&
      `${tema.materiales} ${tema.materiales === 1 ? 'material' : 'materiales'}`,
    tema.actividades > 0 &&
      `${tema.actividades} ${tema.actividades === 1 ? 'actividad' : 'actividades'}`,
  ].filter(Boolean);
  return `Tiene ${partes.join(' y ')} de estudio y evaluación`;
}

/**
 * Editar los datos generales, los subtemas y los anexos fotográficos. Desde el día de inicio la
 * fecha ya no se cambia (el curso está abierto en Moodle).
 */
function FormularioEditar({
  capacitacion: c,
  temas: temasGuardados,
  onCerrar,
  onGuardada,
}: ModalEditarProps & { temas: TemaGuardado[] }) {
  const guardar = useEditarCapacitacion();
  const guardarAnexos = useGuardarAnexos();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [quitar, setQuitar] = useState<number[]>([]);
  const [nuevas, setNuevas] = useState<File[]>([]);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const iniciada = capacitacionIniciada(c.fecha);
  const cambiosAnexos = quitar.length > 0 || nuevas.length > 0;
  const titulo = TITULO_EDITAR;
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useFormulario(formularioSchema, {
    defaultValues: {
      fecha: c.fecha,
      hora: c.hora,
      tema: c.tema,
      duracion: duracionInicial(c.duracionMinutos),
      detalle: c.detalle ?? '',
      temas: temasGuardados.map((t) => ({
        idTema: t.id,
        titulo: t.titulo,
        descripcion: t.descripcion ?? '',
      })),
    },
  });
  const subtemas = useFieldArray({ control, name: 'temas' });
  const porId = new Map(temasGuardados.map((t) => [t.id, t]));

  /** Con cambios sin guardar, se pregunta antes de cerrar. */
  const intentarCerrar = () => {
    if (isSubmitting) return;
    if (isDirty || cambiosAnexos) setConfirmarCierre(true);
    else onCerrar();
  };

  const enviar = handleSubmit(async (datos) => {
    setErrorGeneral(null);
    if (datos.fecha !== c.fecha && capacitacionIniciada(datos.fecha)) {
      setError('fecha', { message: 'La nueva fecha debe ser posterior a hoy' });
      return;
    }
    let guardada = c;
    try {
      if (isDirty) guardada = await guardar.mutateAsync({ id: c.id, datos });
    } catch (error) {
      // Errores de validación de la API: en su campo (la duración se muestra en horas)
      const errores = error instanceof ErrorApi ? (error.errores ?? []) : [];
      if (errores.length) {
        for (const { campo, mensaje } of errores) {
          setError(campoDelFormulario(campo) as CampoFormulario, { message: mensaje });
        }
      } else {
        setErrorGeneral(mensajeDeError(error));
      }
      return;
    }
    if (cambiosAnexos) {
      try {
        await guardarAnexos.mutateAsync({ id: c.id, quitar, fotos: nuevas });
      } catch (error) {
        // Las que se alcanzaron a quitar ya no están en la lista; las nuevas quedan para reintentar
        setQuitar([]);
        setErrorGeneral(mensajeDeError(error));
        return;
      }
    }
    onGuardada(guardada);
  });

  return (
    <>
      <ComposedModal
        open
        size="lg"
        className="smo-modal"
        aria-label={titulo}
        selectorPrimaryFocus="#capacitacion-tema"
        preventCloseOnClickOutside
        onClose={() => {
          intentarCerrar();
          // Carbon no cierra el modal: lo cierra el padre al llamar a onCerrar
          return false;
        }}
      >
        <form noValidate onSubmit={(e) => void enviar(e)}>
          {/* Dentro del <form> Carbon no conecta la X sola: se le pasa closeModal */}
          <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={intentarCerrar} />
          <ModalBody hasScrollingContent>
            {errorGeneral && (
              <InlineNotification
                kind="error"
                lowContrast
                title="No se guardó la capacitación"
                subtitle={errorGeneral}
                onClose={() => setErrorGeneral(null)}
              />
            )}
            <div className="smo-formulario-capacitacion">
              <TextInput
                id="capacitacion-tema"
                className="smo-formulario-capacitacion__ancho"
                labelText="Tema"
                placeholder="Por ejemplo, Uso correcto del EPP en trabajos en altura"
                maxLength={200}
                autoComplete="off"
                invalid={Boolean(errors.tema)}
                invalidText={errors.tema?.message}
                {...register('tema')}
              />
              <TextInput
                id="capacitacion-fecha"
                type="date"
                labelText="Fecha de capacitación"
                // readOnly y no disabled: RHF no envía los campos deshabilitados
                readOnly={iniciada}
                min={iniciada ? undefined : manana()}
                helperText={
                  iniciada ? 'La capacitación ya empezó: la fecha no se puede cambiar' : undefined
                }
                invalid={Boolean(errors.fecha)}
                invalidText={errors.fecha?.message}
                {...register('fecha')}
              />
              <TextInput
                id="capacitacion-hora"
                type="time"
                labelText="Hora de inicio"
                readOnly={iniciada}
                helperText={
                  iniciada ? 'La capacitación ya empezó: la hora no se puede cambiar' : undefined
                }
                invalid={Boolean(errors.hora)}
                invalidText={errors.hora?.message}
                {...register('hora')}
              />
              <SelectorDuracion
                id="capacitacion-duracion"
                horas={register('duracion.horas')}
                minutos={register('duracion.minutos')}
                error={errors.duracion?.message ?? errors.duracion?.horas?.message}
              />
              <TextArea
                id="capacitacion-detalle"
                className="smo-formulario-capacitacion__ancho"
                labelText="Detalle (opcional)"
                rows={4}
                maxCount={2000}
                enableCounter
                invalid={Boolean(errors.detalle)}
                invalidText={errors.detalle?.message}
                {...register('detalle')}
              />
              <fieldset className="smo-lista-capacitacion smo-formulario-capacitacion__ancho">
                <legend className="cds--label">Subtemas</legend>
                <p className="smo-ayuda">
                  Cada subtema es una sección del curso en Moodle. Al quitar uno se elimina también
                  su sección, salvo que ya tenga contenido.
                </p>
                {(errors.temas?.message ?? errors.temas?.root?.message) && (
                  <p className="smo-matricula__error">
                    {errors.temas.message ?? errors.temas.root?.message}
                  </p>
                )}
                {subtemas.fields.map((campo, i) => {
                  const contenido = contenidoDe(
                    campo.idTema === undefined ? undefined : porId.get(campo.idTema),
                  );
                  return (
                    <fieldset key={campo.id} className="smo-lista-capacitacion__item">
                      <legend className="smo-lista-capacitacion__numero">Subtema {i + 1}</legend>
                      <TextInput
                        id={`editar-tema-${i}-titulo`}
                        labelText="Título"
                        maxLength={150}
                        autoComplete="off"
                        invalid={Boolean(errors.temas?.[i]?.titulo)}
                        invalidText={errors.temas?.[i]?.titulo?.message}
                        {...register(`temas.${i}.titulo`)}
                      />
                      <TextArea
                        id={`editar-tema-${i}-descripcion`}
                        labelText="Descripción (opcional)"
                        rows={2}
                        maxCount={500}
                        helperText={contenido ?? undefined}
                        invalid={Boolean(errors.temas?.[i]?.descripcion)}
                        invalidText={errors.temas?.[i]?.descripcion?.message}
                        {...register(`temas.${i}.descripcion`)}
                      />
                      <div className="smo-lista-capacitacion__quitar">
                        <IconButton
                          kind="ghost"
                          size="md"
                          label={`Quitar el subtema ${i + 1}`}
                          align="left"
                          disabled={subtemas.fields.length === 1}
                          onClick={() => subtemas.remove(i)}
                        >
                          <TrashCan />
                        </IconButton>
                      </div>
                    </fieldset>
                  );
                })}
                <Button
                  kind="tertiary"
                  size="md"
                  renderIcon={Add}
                  disabled={subtemas.fields.length >= LIMITES_CAPACITACION.temas}
                  onClick={() => subtemas.append({ titulo: '', descripcion: '' })}
                >
                  Agregar subtema
                </Button>
              </fieldset>
              <AnexosFotograficos
                idCapacitacion={c.id}
                quitar={quitar}
                onQuitar={setQuitar}
                nuevas={nuevas}
                onNuevas={setNuevas}
              />
            </div>
          </ModalBody>
          <ModalFooter className="smo-modal__pie">
            <Button kind="secondary" disabled={isSubmitting} onClick={intentarCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isSubmitting || (!isDirty && !cambiosAnexos)}>
              Guardar cambios
            </Button>
          </ModalFooter>
        </form>
      </ComposedModal>
      {confirmarCierre && (
        <ConfirmarCierre
          titulo="¿Guardar los cambios?"
          texto="Hiciste cambios en la capacitación. Si los descartas, se perderán."
          textoGuardar="Guardar cambios"
          onSeguir={() => setConfirmarCierre(false)}
          onDescartar={onCerrar}
          onGuardar={() => {
            // Si algo no es válido, el formulario sigue abierto con el error en su campo
            setConfirmarCierre(false);
            void enviar();
          }}
        />
      )}
    </>
  );
}

/** URL temporal de un Blob en el `src` del elemento; se libera al cambiar o desmontar. */
function useSrcDeBlob<T extends HTMLIFrameElement>(blob: Blob | undefined) {
  const elemento = useRef<T>(null);
  useEffect(() => {
    if (!blob || !elemento.current) return;
    const url = URL.createObjectURL(blob);
    elemento.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return elemento;
}

/** Visor del informe en PDF (el del navegador, con guardar e imprimir). */
function VisorInforme({ blob, titulo }: { blob: Blob; titulo: string }) {
  const visor = useSrcDeBlob<HTMLIFrameElement>(blob);
  return <iframe ref={visor} className="smo-visor-pdf" title={titulo} />;
}

/** «Ver»: el informe de la capacitación en PDF, listo para guardar o imprimir. */
export function ModalVer({
  capacitacion: c,
  onCerrar,
  onEditar,
}: {
  capacitacion: Capacitacion;
  onCerrar: () => void;
  onEditar: () => void;
}) {
  const informe = useInformeCapacitacion(c.id);
  const titulo = `Informe de capacitación ${c.tema}`;

  return (
    <ComposedModal open size="lg" className="smo-modal" aria-label={c.tema} onClose={onCerrar}>
      <ModalHeader label="Informe de capacitación" title={c.tema} iconDescription="Cerrar" />
      <ModalBody className="smo-modal-visor">
        {informe.isError ? (
          <EstadoError
            titulo="No se pudo generar el informe"
            detalle={mensajeDeError(informe.error)}
            reintentando={informe.isFetching}
            onReintentar={() => void informe.refetch()}
          />
        ) : informe.data ? (
          <VisorInforme blob={informe.data} titulo={titulo} />
        ) : (
          <div className="smo-visor-pdf smo-visor-pdf--cargando">
            <Loading small withOverlay={false} description="Generando el informe" />
            <span>Generando el informe…</span>
          </div>
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" onClick={onCerrar}>
          Cerrar
        </Button>
        <Button onClick={onEditar}>Editar</Button>
      </ModalFooter>
    </ComposedModal>
  );
}

export function ModalEliminar({
  capacitacion: c,
  onCerrar,
  onEliminada,
}: {
  capacitacion: Capacitacion;
  onCerrar: () => void;
  onEliminada: () => void;
}) {
  const eliminar = useEliminarCapacitacion();

  return (
    <ComposedModal
      open
      size="xs"
      className="smo-modal"
      aria-label="Eliminar capacitación"
      onClose={onCerrar}
    >
      <ModalHeader title="Eliminar capacitación" iconDescription="Cerrar" closeModal={onCerrar} />
      <ModalBody>
        <p>
          ¿Eliminar la capacitación <strong>{c.tema}</strong> del {formatearDia(c.fecha)}? Esta
          acción no se puede deshacer.
        </p>
        {c.moodle.estado === 'creado' && (
          <p className="smo-ayuda">
            También se elimina su curso en Moodle, con el material y las evaluaciones que se hayan
            cargado allí.
          </p>
        )}
        {eliminar.isError && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se eliminó la capacitación"
            subtitle={mensajeDeError(eliminar.error)}
          />
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" disabled={eliminar.isPending} onClick={onCerrar}>
          Cancelar
        </Button>
        <Button
          kind="danger"
          disabled={eliminar.isPending}
          onClick={() => eliminar.mutate(c.id, { onSuccess: onEliminada })}
        >
          Eliminar
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}
