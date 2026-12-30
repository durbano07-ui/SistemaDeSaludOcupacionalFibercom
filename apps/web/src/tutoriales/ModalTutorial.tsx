import { Add, ArrowDown, ArrowUp, TrashCan } from '@carbon/icons-react';
import {
  Button,
  Checkbox,
  ComposedModal,
  IconButton,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  SelectItemGroup,
  TextArea,
  TextInput,
} from '@carbon/react';
import {
  ANCLAS_TUTORIAL,
  type CodigoAncla,
  CODIGOS_ANCLA,
  LIMITES_TUTORIAL,
  MODULOS_TUTORIAL,
  NOMBRE_MODULO_TUTORIAL,
  type Tutorial,
  type TutorialDatos,
  tutorialDatosSchema,
} from '@smo/shared';
import { useState } from 'react';
import { type FieldPath, useFieldArray } from 'react-hook-form';

import { ConfirmarCierre } from '../capacitaciones/ConfirmarCierre';
import { ErrorApi } from '../lib/api';
import { useGuardarTutorial } from '../lib/consultas-tutoriales';
import { useFormulario } from '../lib/formulario';

const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi
    ? (error.errores?.[0]?.mensaje ?? error.message)
    : 'No se pudo completar. Inténtalo de nuevo.';

/** Elementos que se pueden resaltar, agrupados por pantalla (en el orden de la lista). */
const GRUPOS_ANCLA = CODIGOS_ANCLA.reduce<{ pantalla: string; codigos: CodigoAncla[] }[]>(
  (grupos, codigo) => {
    const { pantalla } = ANCLAS_TUTORIAL[codigo];
    const grupo = grupos.find((g) => g.pantalla === pantalla);
    if (grupo) grupo.codigos.push(codigo);
    else grupos.push({ pantalla, codigos: [codigo] });
    return grupos;
  },
  [],
);

/** Valor del Select para «nada»: el mensaje sale en el centro. */
const SIN_ANCLA = '';

function valoresIniciales(t: Tutorial | null): TutorialDatos {
  return t
    ? {
        titulo: t.titulo,
        modulo: t.modulo,
        resumen: t.resumen ?? '',
        orden: t.orden,
        publicado: t.publicado,
        pasos: t.pasos.map((p) => ({ texto: p.texto, ancla: p.ancla })),
      }
    : {
        titulo: '',
        modulo: 'general',
        resumen: '',
        orden: 0,
        publicado: true,
        pasos: [{ texto: '', ancla: null }],
      };
}

/** Crear o editar un tutorial: datos generales y pasos, cada uno con lo que resalta. */
export function ModalTutorial({
  tutorial,
  onCerrar,
  onGuardado,
}: {
  /** null: tutorial nuevo. */
  tutorial: Tutorial | null;
  onCerrar: () => void;
  onGuardado: (t: Tutorial) => void;
}) {
  const guardar = useGuardarTutorial();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [confirmarCierre, setConfirmarCierre] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useFormulario(tutorialDatosSchema, { defaultValues: valoresIniciales(tutorial) });
  const pasos = useFieldArray({ control, name: 'pasos' });

  const titulo = tutorial ? 'Editar tutorial' : 'Nuevo tutorial';

  const enviar = handleSubmit(async (datos) => {
    setErrorGeneral(null);
    try {
      onGuardado(await guardar.mutateAsync({ id: tutorial?.id, datos }));
    } catch (error) {
      if (error instanceof ErrorApi && error.errores?.length) {
        for (const { campo, mensaje } of error.errores) {
          setError(campo as FieldPath<TutorialDatos>, { message: mensaje });
        }
      }
      setErrorGeneral(mensajeDeError(error));
    }
  });

  const cerrar = () => {
    if (isDirty) setConfirmarCierre(true);
    else onCerrar();
  };

  if (confirmarCierre) {
    return (
      <ConfirmarCierre
        titulo="¿Descartar los cambios?"
        texto="Hiciste cambios en el tutorial. Si los descartas, se perderán."
        textoGuardar="Guardar"
        onSeguir={() => setConfirmarCierre(false)}
        onDescartar={onCerrar}
        onGuardar={() => {
          setConfirmarCierre(false);
          void enviar();
        }}
      />
    );
  }

  return (
    <ComposedModal
      open
      size="lg"
      className="smo-modal"
      aria-label={titulo}
      selectorPrimaryFocus="#tutorial-titulo"
      preventCloseOnClickOutside
      onClose={() => {
        cerrar();
        // Carbon no cierra el modal: lo cierra el padre al llamar a onCerrar
        return false;
      }}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={cerrar} />
        <ModalBody hasScrollingContent className="smo-tutoriales__editor">
          {errorGeneral && (
            <InlineNotification
              kind="error"
              lowContrast
              title="No se guardó el tutorial"
              subtitle={errorGeneral}
              onClose={() => setErrorGeneral(null)}
            />
          )}
          <TextInput
            id="tutorial-titulo"
            labelText="Título"
            placeholder="Por ejemplo, Registrar una atención"
            maxLength={LIMITES_TUTORIAL.titulo}
            autoComplete="off"
            invalid={Boolean(errors.titulo)}
            invalidText={errors.titulo?.message}
            {...register('titulo')}
          />
          <div className="smo-tutoriales__fila">
            <Select
              id="tutorial-modulo"
              labelText="Módulo"
              helperText="Decide quién lo ve"
              invalid={Boolean(errors.modulo)}
              invalidText={errors.modulo?.message}
              {...register('modulo')}
            >
              {MODULOS_TUTORIAL.map((m) => (
                <SelectItem key={m} value={m} text={NOMBRE_MODULO_TUTORIAL[m]} />
              ))}
            </Select>
            <TextInput
              id="tutorial-orden"
              type="number"
              labelText="Orden en la lista"
              helperText="Los menores van primero"
              min={0}
              max={999}
              invalid={Boolean(errors.orden)}
              invalidText={errors.orden?.message}
              {...register('orden')}
            />
          </div>
          <TextArea
            id="tutorial-resumen"
            labelText="Resumen (opcional)"
            rows={2}
            maxCount={LIMITES_TUTORIAL.resumen}
            enableCounter
            invalid={Boolean(errors.resumen)}
            invalidText={errors.resumen?.message}
            {...register('resumen')}
          />
          <Checkbox
            id="tutorial-publicado"
            labelText="Publicado"
            helperText="Sin marcar es un borrador: solo lo ve el administrador"
            {...register('publicado')}
          />

          <fieldset className="smo-tutoriales__pasos-editor">
            <legend className="cds--label">Pasos</legend>
            {errors.pasos?.message && (
              <p className="smo-texto-error" role="alert">
                {errors.pasos.message}
              </p>
            )}
            <ol>
              {pasos.fields.map((campo, i) => (
                <li key={campo.id} className="smo-tutoriales__paso-editor">
                  <TextArea
                    id={`tutorial-paso-${campo.id}`}
                    labelText={`Paso ${i + 1}`}
                    rows={3}
                    maxCount={LIMITES_TUTORIAL.texto}
                    invalid={Boolean(errors.pasos?.[i]?.texto)}
                    invalidText={errors.pasos?.[i]?.texto?.message}
                    {...register(`pasos.${i}.texto`)}
                  />
                  <Select
                    id={`tutorial-ancla-${campo.id}`}
                    labelText={`Qué se resalta en el paso ${i + 1}`}
                    helperText="La guía lleva a esa pantalla y espera a que el elemento aparezca"
                    invalid={Boolean(errors.pasos?.[i]?.ancla)}
                    invalidText={errors.pasos?.[i]?.ancla?.message}
                    {...register(`pasos.${i}.ancla`, {
                      setValueAs: (v: string | null) => (v === SIN_ANCLA ? null : v),
                    })}
                  >
                    <SelectItem value={SIN_ANCLA} text="Nada: el mensaje sale en el centro" />
                    {GRUPOS_ANCLA.map(({ pantalla, codigos }) => (
                      <SelectItemGroup key={pantalla} label={pantalla}>
                        {codigos.map((c) => (
                          <SelectItem key={c} value={c} text={ANCLAS_TUTORIAL[c].nombre} />
                        ))}
                      </SelectItemGroup>
                    ))}
                  </Select>
                  <div className="smo-tutoriales__acciones-paso">
                    <IconButton
                      kind="ghost"
                      size="sm"
                      label={`Subir el paso ${i + 1}`}
                      disabled={i === 0}
                      onClick={() => pasos.move(i, i - 1)}
                    >
                      <ArrowUp />
                    </IconButton>
                    <IconButton
                      kind="ghost"
                      size="sm"
                      label={`Bajar el paso ${i + 1}`}
                      disabled={i === pasos.fields.length - 1}
                      onClick={() => pasos.move(i, i + 1)}
                    >
                      <ArrowDown />
                    </IconButton>
                    <IconButton
                      kind="ghost"
                      size="sm"
                      label={`Quitar el paso ${i + 1}`}
                      disabled={pasos.fields.length === 1}
                      onClick={() => pasos.remove(i)}
                    >
                      <TrashCan />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ol>
            <Button
              kind="tertiary"
              size="sm"
              renderIcon={Add}
              disabled={pasos.fields.length >= LIMITES_TUTORIAL.pasos}
              onClick={() => pasos.append({ texto: '', ancla: null })}
            >
              Agregar paso
            </Button>
          </fieldset>
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={cerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || (tutorial !== null && !isDirty)}>
            {isSubmitting ? 'Guardando…' : tutorial ? 'Guardar cambios' : 'Crear tutorial'}
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}
