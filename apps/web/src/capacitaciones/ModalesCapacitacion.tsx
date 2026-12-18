import { TrashCan } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  IconButton,
  InlineNotification,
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
  temaEdicionSchema,
  type TemaGuardado,
} from '@smo/shared';
import { type ReactNode, useState } from 'react';
import { type FieldPath, useFieldArray } from 'react-hook-form';
import { z } from 'zod';

import { descargar, ErrorApi } from '../lib/api';
import {
  useEditarCapacitacion,
  useEliminarCapacitacion,
  useGuardarAnexos,
  useTemasCapacitacion,
} from '../lib/consultas-capacitaciones';
import { formatearDia, formatearFechaHora } from '../lib/fecha';
import { duracionMinutos } from '../lib/formato';
import { useFormulario } from '../lib/formulario';
import { AnexosFotograficos } from './AnexosFotograficos';
import { EstadoError } from './EstadoError';
import { campoDelFormulario, duracionInicial, duracionSchema } from './formulario-capacitacion';
import { SelectorDuracion } from './SelectorDuracion';

/** Lo que se está haciendo con el modal abierto. */
export type Accion =
  { tipo: 'crear' } | { tipo: 'ver' | 'editar' | 'eliminar'; capacitacion: Capacitacion };

const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi
    ? (error.errores?.[0]?.mensaje ?? error.message)
    : 'No se pudo completar. Inténtalo de nuevo.';

/** Mañana, 'YYYY-MM-DD': la fecha más próxima a la que se puede mover una capacitación. */
const manana = () => fechaLocal(new Date(Date.now() + 86_400_000));

/**
 * Edición de los datos generales y los subtemas; la duración se elige en horas y minutos. El id
 * del subtema va como `idTema`: useFieldArray usa `id` para sus propias claves.
 */
const formularioSchema = capacitacionEdicionSchema
  .omit({ duracionMinutos: true, temas: true })
  .extend({
    duracion: duracionSchema,
    temas: z
      .array(temaEdicionSchema.omit({ id: true }).extend({ idTema: z.number() }))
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
    <ComposedModal
      open
      size="lg"
      className="smo-modal"
      aria-label={titulo}
      selectorPrimaryFocus="#capacitacion-tema"
      onClose={onCerrar}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        {/* Dentro del <form> Carbon no conecta la X sola: se le pasa closeModal */}
        <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onCerrar} />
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
                Al quitar un subtema se eliminan también su material de estudio y sus actividades.
              </p>
              {(errors.temas?.message ?? errors.temas?.root?.message) && (
                <p className="smo-matricula__error">
                  {errors.temas.message ?? errors.temas.root?.message}
                </p>
              )}
              {subtemas.fields.map((campo, i) => {
                const contenido = contenidoDe(porId.get(campo.idTema));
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
          <Button kind="secondary" disabled={isSubmitting} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || (!isDirty && !cambiosAnexos)}>
            Guardar cambios
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}

/** Detalle de una capacitación (opción «Ver»). */
export function ModalVer({
  capacitacion: c,
  onCerrar,
  onEditar,
}: {
  capacitacion: Capacitacion;
  onCerrar: () => void;
  onEditar: () => void;
}) {
  const filas: [string, ReactNode][] = [
    ['Fecha', formatearDia(c.fecha)],
    ['Duración', duracionMinutos(c.duracionMinutos)],
    ['Número de participantes', c.matriculados],
    ['Detalle', c.detalle ?? <span className="smo-admin__sin-dato">Sin detalle</span>],
    [
      'Registrada',
      `${formatearFechaHora(c.registradoEn)}${c.registradoPor ? ` por ${c.registradoPor}` : ''}`,
    ],
  ];
  const [descargando, setDescargando] = useState(false);
  const [errorInforme, setErrorInforme] = useState<string | null>(null);

  const descargarInforme = async () => {
    setErrorInforme(null);
    setDescargando(true);
    try {
      await descargar(`/capacitaciones/${c.id}/informe`, 'informe-capacitacion.pdf');
    } catch (error) {
      setErrorInforme(mensajeDeError(error));
    } finally {
      setDescargando(false);
    }
  };

  return (
    <ComposedModal open size="sm" className="smo-modal" aria-label={c.tema} onClose={onCerrar}>
      <ModalHeader label="Capacitación" title={c.tema} iconDescription="Cerrar" />
      <ModalBody>
        <dl className="smo-detalle-capacitacion">
          {filas.map(([etiqueta, valor]) => (
            <div key={etiqueta}>
              <dt>{etiqueta}</dt>
              <dd>{valor}</dd>
            </div>
          ))}
        </dl>
        {errorInforme && (
          <InlineNotification
            kind="error"
            lowContrast
            title="No se generó el informe"
            subtitle={errorInforme}
            onClose={() => setErrorInforme(null)}
          />
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" onClick={onCerrar}>
          Cerrar
        </Button>
        <Button kind="tertiary" disabled={descargando} onClick={() => void descargarInforme()}>
          {descargando ? 'Generando…' : 'Informe PDF'}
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
