import { Add, Document, Link as IconoEnlace, TrashCan } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  FileUploaderDropContainer,
  IconButton,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ProgressIndicator,
  ProgressStep,
  Select,
  SelectItem,
  TextArea,
  TextInput,
} from '@carbon/react';
import {
  type Capacitacion,
  EXTENSIONES_MATERIAL,
  LIMITES_CAPACITACION,
  NOMBRES_TIPO_ACTIVIDAD,
  TIPOS_ACTIVIDAD,
} from '@smo/shared';
import { type ReactNode, useState } from 'react';
import {
  Controller,
  type FieldPath,
  FormProvider,
  useFieldArray,
  useFormContext,
  useWatch,
} from 'react-hook-form';

import { ErrorApi } from '../lib/api';
import { useCrearCapacitacion } from '../lib/consultas-capacitaciones';
import { useFormulario } from '../lib/formulario';
import {
  campoDelFormulario,
  cuerpoNuevaCapacitacion,
  duracionInicial,
  type FormularioNuevaEntrada,
  formularioNuevaSchema,
  pasoDeCampo,
  PASOS,
} from './formulario-capacitacion';
import { MatriculaPersonal } from './MatriculaPersonal';
import { SelectorDuracion } from './SelectorDuracion';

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
        invalid={Boolean(error('fecha'))}
        invalidText={error('fecha')}
        {...register('fecha')}
      />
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
        Cada subtema será una sección del curso en Moodle. En los pasos siguientes se agrega el
        material de estudio y las actividades de cada subtema.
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
        onClick={() => append({ titulo: '', descripcion: '', material: [], actividades: [] })}
      >
        Agregar subtema
      </Button>
    </div>
  );
}

/** Encabezado del grupo de un tema en los pasos de material y evaluación. */
function TituloTema({ indice }: { indice: number }) {
  const { control } = useFormContext<FormularioNuevaEntrada>();
  const titulo = useWatch({ control, name: `temas.${indice}.titulo` });
  return (
    <h3 className="smo-grupo-tema__titulo">
      Subtema {indice + 1}: {titulo.trim() || 'sin título'}
    </h3>
  );
}

/** Uno o más grupos, uno por tema. */
function PorTema({ children }: { children: (indice: number) => ReactNode }) {
  const { control } = useFormContext<FormularioNuevaEntrada>();
  const temas = useWatch({ control, name: 'temas' });
  return (
    <>
      {temas.map((_, i) => (
        // El grupo es la posición del tema
        <section key={i} className="smo-grupo-tema" aria-label={`Subtema ${i + 1}`}>
          <TituloTema indice={i} />
          {children(i)}
        </section>
      ))}
    </>
  );
}

function MaterialDeTema({ tema }: { tema: number }) {
  const { register, control } = useFormContext<FormularioNuevaEntrada>();
  const nombre = `temas.${tema}.material` as const;
  const { fields, append, remove } = useFieldArray({ control, name: nombre });
  const material = useWatch({ control, name: nombre });
  const error = useErrorDe();
  const lleno = fields.length >= LIMITES_CAPACITACION.material;

  return (
    <div className="smo-lista-capacitacion">
      {fields.map((campo, i) => {
        const m = material[i];
        const esArchivo = m?.tipo === 'archivo';
        const ruta = `${nombre}.${i}`;
        return (
          <fieldset key={campo.id} className="smo-lista-capacitacion__item">
            <legend className="smo-lista-capacitacion__numero">
              {esArchivo ? <Document aria-hidden="true" /> : <IconoEnlace aria-hidden="true" />}
              {esArchivo ? `Archivo: ${(m.archivo as File | undefined)?.name ?? ''}` : 'Enlace'}
            </legend>
            <TextInput
              id={`material-${tema}-${i}-titulo`}
              labelText="Nombre"
              maxLength={150}
              autoComplete="off"
              invalid={Boolean(error(`${ruta}.titulo`))}
              invalidText={error(`${ruta}.titulo`)}
              {...register(`${nombre}.${i}.titulo`)}
            />
            {esArchivo ? (
              error(`${ruta}.archivo`) && (
                <p className="smo-matricula__error">{error(`${ruta}.archivo`)}</p>
              )
            ) : (
              <TextInput
                id={`material-${tema}-${i}-url`}
                type="url"
                labelText="Enlace"
                placeholder="https://"
                maxLength={500}
                autoComplete="off"
                invalid={Boolean(error(`${ruta}.url`))}
                invalidText={error(`${ruta}.url`)}
                {...register(`${nombre}.${i}.url`)}
              />
            )}
            <div className="smo-lista-capacitacion__quitar">
              <IconButton
                kind="ghost"
                size="md"
                label={`Quitar el material ${i + 1} del subtema ${tema + 1}`}
                align="left"
                onClick={() => remove(i)}
              >
                <TrashCan />
              </IconButton>
            </div>
          </fieldset>
        );
      })}
      <div className="smo-lista-capacitacion__agregar">
        <FileUploaderDropContainer
          id={`material-${tema}-archivos`}
          labelText="Arrastra archivos aquí o haz clic para elegirlos"
          accept={[...EXTENSIONES_MATERIAL]}
          multiple
          disabled={lleno}
          onAddFiles={(_, { addedFiles }) =>
            append(
              addedFiles.slice(0, LIMITES_CAPACITACION.material - fields.length).map((a) => ({
                tipo: 'archivo' as const,
                // El nombre sin la extensión, para que lo ajusten si hace falta
                titulo: a.name.replace(/\.[^.]+$/, '').slice(0, 150),
                archivo: a as File,
              })),
            )
          }
        />
        <Button
          kind="tertiary"
          size="md"
          renderIcon={IconoEnlace}
          disabled={lleno}
          onClick={() => append({ tipo: 'enlace', titulo: '', url: '' })}
        >
          Agregar enlace
        </Button>
      </div>
    </div>
  );
}

function PasoMaterial() {
  return (
    <div className="smo-grupos-tema">
      <p className="smo-ayuda">
        Archivos ({EXTENSIONES_MATERIAL.join(', ')}; hasta {LIMITES_CAPACITACION.megabytesArchivo}{' '}
        MB cada uno) o enlaces de cada subtema. Es opcional.
      </p>
      <PorTema>{(i) => <MaterialDeTema tema={i} />}</PorTema>
    </div>
  );
}

function ActividadesDeTema({ tema }: { tema: number }) {
  const { register, control } = useFormContext<FormularioNuevaEntrada>();
  const nombre = `temas.${tema}.actividades` as const;
  const { fields, append, remove } = useFieldArray({ control, name: nombre });
  const error = useErrorDe();

  return (
    <div className="smo-lista-capacitacion">
      {fields.map((campo, i) => {
        const ruta = `${nombre}.${i}`;
        return (
          <fieldset key={campo.id} className="smo-lista-capacitacion__item">
            <legend className="smo-lista-capacitacion__numero">Actividad {i + 1}</legend>
            <div className="smo-lista-capacitacion__fila">
              <Select
                id={`actividad-${tema}-${i}-tipo`}
                labelText="Tipo"
                {...register(`${nombre}.${i}.tipo`)}
              >
                {TIPOS_ACTIVIDAD.map((t) => (
                  <SelectItem key={t} value={t} text={NOMBRES_TIPO_ACTIVIDAD[t]} />
                ))}
              </Select>
              <TextInput
                id={`actividad-${tema}-${i}-titulo`}
                labelText="Nombre"
                maxLength={150}
                autoComplete="off"
                invalid={Boolean(error(`${ruta}.titulo`))}
                invalidText={error(`${ruta}.titulo`)}
                {...register(`${nombre}.${i}.titulo`)}
              />
            </div>
            <TextArea
              id={`actividad-${tema}-${i}-instrucciones`}
              labelText="Instrucciones (opcional)"
              rows={2}
              maxCount={1000}
              invalid={Boolean(error(`${ruta}.instrucciones`))}
              invalidText={error(`${ruta}.instrucciones`)}
              {...register(`${nombre}.${i}.instrucciones`)}
            />
            <div className="smo-lista-capacitacion__quitar">
              <IconButton
                kind="ghost"
                size="md"
                label={`Quitar la actividad ${i + 1} del subtema ${tema + 1}`}
                align="left"
                onClick={() => remove(i)}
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
        disabled={fields.length >= LIMITES_CAPACITACION.actividades}
        onClick={() => append({ tipo: 'cuestionario', titulo: '', instrucciones: '' })}
      >
        Agregar actividad
      </Button>
    </div>
  );
}

function PasoActividades() {
  return (
    <div className="smo-grupos-tema">
      <p className="smo-ayuda">
        Se crean en Moodle, en la sección de su subtema; allí se agregan las preguntas del
        cuestionario o se revisan las entregas de la tarea. Es opcional.
      </p>
      <PorTema>{(i) => <ActividadesDeTema tema={i} />}</PorTema>
    </div>
  );
}

interface ModalNuevaCapacitacionProps {
  /** Fecha propuesta, 'YYYY-MM-DD'. */
  fechaInicial: string;
  onCerrar: () => void;
  onRegistrada: (capacitacion: Capacitacion) => void;
}

/** «Nueva capacitación»: datos, temas, material, evaluación y matrícula, por pasos. */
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
      duracion: duracionInicial(),
      detalle: '',
      temas: [{ titulo: '', descripcion: '', material: [], actividades: [] }],
      personal: [],
    },
  });
  const {
    handleSubmit,
    trigger,
    getValues,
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

  /** Lo que se valida al salir de un paso (los temas, por partes: títulos, material, actividades). */
  const camposDelPaso = (p: number): Campo[] => {
    const temas = getValues('temas').map((_, i) => i);
    switch (p) {
      case 1:
        return [
          'temas',
          ...temas.flatMap((i) => [`temas.${i}.titulo`, `temas.${i}.descripcion`] as Campo[]),
        ];
      case 2:
        return temas.map((i) => `temas.${i}.material` as Campo);
      case 3:
        return temas.map((i) => `temas.${i}.actividades` as Campo);
      default:
        return [...PASOS[p]!.campos] as Campo[];
    }
  };

  const irA = async (destino: number) => {
    // Hacia adelante solo si el paso actual está completo
    if (destino > paso && !(await trigger(camposDelPaso(paso)))) return;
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
              label="Se creará también como curso en Moodle"
              title="Nueva capacitación"
              iconDescription="Cerrar"
              closeModal={intentarCerrar}
            />
            <ModalBody hasScrollingContent>
              <ProgressIndicator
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
              <section aria-label={PASOS[paso]!.titulo}>
                {paso === 0 && <PasoDatos />}
                {paso === 1 && <PasoTemas />}
                {paso === 2 && <PasoMaterial />}
                {paso === 3 && <PasoActividades />}
                {paso === 4 && (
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
              <Button type="submit" disabled={isSubmitting}>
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
          className="smo-modal"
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
