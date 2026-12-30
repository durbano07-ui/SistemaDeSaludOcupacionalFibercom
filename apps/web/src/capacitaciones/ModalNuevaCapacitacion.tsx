import { Add, TrashCan } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  IconButton,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ProgressIndicator,
  ProgressStep,
  TextArea,
  TextInput,
} from '@carbon/react';
import { type Capacitacion, LIMITES_CAPACITACION } from '@smo/shared';
import { useState } from 'react';
import {
  Controller,
  type FieldPath,
  FormProvider,
  useFieldArray,
  useFormContext,
} from 'react-hook-form';

import { ErrorApi } from '../lib/api';
import { useCrearCapacitacion } from '../lib/consultas-capacitaciones';
import { useFormulario } from '../lib/formulario';
import { ancla } from '../tutoriales/ancla';
import {
  campoDelFormulario,
  cuerpoNuevaCapacitacion,
  duracionInicial,
  type FormularioNuevaEntrada,
  formularioNuevaSchema,
  horaSugerida,
  hoyLocal,
  pasoDeCampo,
  PASOS,
} from './formulario-capacitacion';
import { MatriculaPersonal } from './MatriculaPersonal';
import { SelectorDuracion } from './SelectorDuracion';
import { SelectorHora } from './SelectorHora';

type Campo = FieldPath<FormularioNuevaEntrada>;

/** Mensaje de error de un campo anidado (`temas.0.titulo`). */
function useErrorDe() {
  const {
    formState: { errors },
  } = useFormContext<FormularioNuevaEntrada>();
  return (ruta: string): string | undefined => {
    let nodo: unknown = errors;
    for (const parte of ruta.split('.'))
      nodo = (nodo as Record<string, unknown> | undefined)?.[parte];
    const n = nodo as { message?: string; root?: { message?: string } } | undefined;
    return n?.message ?? n?.root?.message;
  };
}

function PasoDatos() {
  const { register } = useFormContext<FormularioNuevaEntrada>();
  const error = useErrorDe();
  return (
    <div className="smo-formulario-capacitacion">
      <TextInput
        id="capacitacion-tema"
        className="smo-formulario-capacitacion__ancho"
        labelText="Tema"
        placeholder="Por ejemplo, Trabajo seguro en altura"
        maxLength={200}
        autoComplete="off"
        invalid={Boolean(error('tema'))}
        invalidText={error('tema')}
        {...register('tema')}
      />
      <TextInput
        id="capacitacion-fecha"
        type="date"
        labelText="Fecha"
        // El calendario no deja elegir días pasados
        min={hoyLocal()}
        invalid={Boolean(error('fecha'))}
        invalidText={error('fecha')}
        {...register('fecha')}
      />
      <SelectorHora id="capacitacion-hora" error={error('hora')} />
      <SelectorDuracion
        id="capacitacion-duracion"
        horas={register('duracion.horas')}
        minutos={register('duracion.minutos')}
        error={error('duracion') ?? error('duracion.horas')}
      />
      <TextArea
        id="capacitacion-detalle"
        className="smo-formulario-capacitacion__ancho"
        labelText="Detalle (opcional)"
        placeholder="Objetivo, a quién va dirigida, instructor…"
        rows={4}
        maxCount={2000}
        enableCounter
        invalid={Boolean(error('detalle'))}
        invalidText={error('detalle')}
        {...register('detalle')}
      />
    </div>
  );
}

function PasoTemas() {
  const { register, control } = useFormContext<FormularioNuevaEntrada>();
  const { fields, append, remove } = useFieldArray({ control, name: 'temas' });
  const error = useErrorDe();

  return (
    <div className="smo-lista-capacitacion">
      <p className="smo-ayuda">
        Cada subtema es una sección del curso en Moodle. Allí se agregan, después de registrar la
        capacitación, el material de estudio, las tareas y las evaluaciones.
      </p>
      {error('temas') && <p className="smo-matricula__error">{error('temas')}</p>}
      {fields.map((campo, i) => (
        <fieldset key={campo.id} className="smo-lista-capacitacion__item">
          <legend className="smo-lista-capacitacion__numero">Subtema {i + 1}</legend>
          <TextInput
            id={`tema-${i}-titulo`}
            labelText="Título"
            maxLength={150}
            autoComplete="off"
            invalid={Boolean(error(`temas.${i}.titulo`))}
            invalidText={error(`temas.${i}.titulo`)}
            {...register(`temas.${i}.titulo`)}
          />
          <TextArea
            id={`tema-${i}-descripcion`}
            labelText="Descripción (opcional)"
            rows={2}
            maxCount={500}
            invalid={Boolean(error(`temas.${i}.descripcion`))}
            invalidText={error(`temas.${i}.descripcion`)}
            {...register(`temas.${i}.descripcion`)}
          />
          <div className="smo-lista-capacitacion__quitar">
            <IconButton
              kind="ghost"
              size="md"
              label={`Quitar el subtema ${i + 1}`}
              align="left"
              onClick={() => remove(i)}
            >
              <TrashCan />
            </IconButton>
          </div>
        </fieldset>
      ))}
      <Button
        kind="tertiary"
        size="md"
        renderIcon={Add}
        disabled={fields.length >= LIMITES_CAPACITACION.temas}
        onClick={() => append({ titulo: '', descripcion: '' })}
      >
        Agregar subtema
      </Button>
    </div>
  );
}

interface ModalNuevaCapacitacionProps {
  /** Fecha propuesta, 'YYYY-MM-DD'. */
  fechaInicial: string;
  onCerrar: () => void;
  onRegistrada: (capacitacion: Capacitacion) => void;
}

/** «Nueva capacitación»: datos, subtemas y matrícula, por pasos. */
export function ModalNuevaCapacitacion({
  fechaInicial,
  onCerrar,
  onRegistrada,
}: ModalNuevaCapacitacionProps) {
  const crear = useCrearCapacitacion();
  const [paso, setPaso] = useState(0);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [confirmarCierre, setConfirmarCierre] = useState(false);
  const formulario = useFormulario(formularioNuevaSchema, {
    // Al salir de cada campo: con «onTouched», agregar o quitar un tema validaría la lista entera
    // y marcaría como error los temas recién agregados, todavía vacíos
    mode: 'onBlur',
    defaultValues: {
      tema: '',
      fecha: fechaInicial,
      hora: horaSugerida(fechaInicial),
      duracion: duracionInicial(),
      detalle: '',
      temas: [{ titulo: '', descripcion: '' }],
      personal: [],
    },
  });
  const {
    handleSubmit,
    trigger,
    setError,
    control,
    formState: { isSubmitting, isDirty },
  } = formulario;
  const ultimo = paso === PASOS.length - 1;

  /** Con algo ya ingresado, se pide confirmar antes de descartarlo. */
  const intentarCerrar = () => {
    if (isSubmitting) return;
    if (isDirty) setConfirmarCierre(true);
    else onCerrar();
  };

  const irA = async (destino: number) => {
    // Hacia adelante solo si el paso actual está completo
    if (destino > paso && !(await trigger([...PASOS[paso]!.campos]))) return;
    setPaso(destino);
  };

  const registrar = handleSubmit(async (datos) => {
    setErrorGeneral(null);
    try {
      onRegistrada(await crear.mutateAsync(cuerpoNuevaCapacitacion(datos)));
    } catch (error) {
      const errores = error instanceof ErrorApi ? (error.errores ?? []) : [];
      if (!errores.length) {
        setErrorGeneral(
          error instanceof ErrorApi ? error.message : 'No se pudo completar. Inténtalo de nuevo.',
        );
        return;
      }
      // Cada error en su campo, y se vuelve al primer paso con errores
      for (const { campo, mensaje } of errores) {
        setError(campoDelFormulario(campo) as Campo, { message: mensaje });
      }
      setPaso(Math.min(...errores.map((e) => pasoDeCampo(e.campo))));
    }
  });

  return (
    <>
      <ComposedModal
        open
        size="lg"
        className="smo-modal smo-modal-capacitacion"
        aria-label="Nueva capacitación"
        preventCloseOnClickOutside
        onClose={() => {
          intentarCerrar();
          // Carbon no cierra el modal: lo cierra el padre al llamar a onCerrar
          return false;
        }}
      >
        <FormProvider {...formulario}>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (ultimo) void registrar(e);
              else void irA(paso + 1);
            }}
          >
            <ModalHeader
              title="Nueva capacitación"
              iconDescription="Cerrar"
              closeModal={intentarCerrar}
            />
            <ModalBody hasScrollingContent>
              <ProgressIndicator
                {...ancla('capacitaciones.pasos')}
                className="smo-modal-capacitacion__pasos"
                currentIndex={paso}
                spaceEqually
                onChange={(i) => void irA(i)}
              >
                {PASOS.map((p, i) => (
                  <ProgressStep key={p.titulo} label={p.titulo} complete={i < paso} />
                ))}
              </ProgressIndicator>
              {errorGeneral && (
                <InlineNotification
                  kind="error"
                  lowContrast
                  title="No se registró la capacitación"
                  subtitle={errorGeneral}
                  onClose={() => setErrorGeneral(null)}
                />
              )}
              <section {...ancla('capacitaciones.formulario')} aria-label={PASOS[paso]!.titulo}>
                {paso === 0 && <PasoDatos />}
                {paso === 1 && <PasoTemas />}
                {paso === 2 && (
                  <Controller
                    control={control}
                    name="personal"
                    render={({ field, fieldState }) => (
                      <MatriculaPersonal
                        seleccion={field.value}
                        onCambiar={field.onChange}
                        error={fieldState.error?.message}
                      />
                    )}
                  />
                )}
              </section>
            </ModalBody>
            <ModalFooter className="smo-modal__pie">
              <Button kind="secondary" disabled={isSubmitting} onClick={intentarCerrar}>
                Cancelar
              </Button>
              <Button
                kind="tertiary"
                disabled={paso === 0 || isSubmitting}
                onClick={() => setPaso(paso - 1)}
              >
                Anterior
              </Button>
              <Button
                {...ancla(ultimo ? 'capacitaciones.registrar' : 'capacitaciones.siguiente')}
                type="submit"
                disabled={isSubmitting}
              >
                {ultimo ? (isSubmitting ? 'Registrando…' : 'Registrar capacitación') : 'Siguiente'}
              </Button>
            </ModalFooter>
          </form>
        </FormProvider>
      </ComposedModal>
      {confirmarCierre && (
        <ComposedModal
          open
          size="xs"
          className="smo-modal smo-confirmar"
          aria-label="¿Descartar la capacitación?"
          onClose={() => setConfirmarCierre(false)}
        >
          <ModalHeader
            title="¿Descartar la capacitación?"
            iconDescription="Cerrar"
            closeModal={() => setConfirmarCierre(false)}
          />
          <ModalBody>
            <p>Se perderá lo que ingresaste en el formulario. Esta acción no se puede deshacer.</p>
          </ModalBody>
          <ModalFooter className="smo-modal__pie">
            <Button kind="secondary" onClick={() => setConfirmarCierre(false)}>
              Seguir editando
            </Button>
            <Button kind="danger" onClick={onCerrar}>
              Descartar
            </Button>
          </ModalFooter>
        </ComposedModal>
      )}
    </>
  );
}
