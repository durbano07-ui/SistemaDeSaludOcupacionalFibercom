import {
  Button,
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  TextInput,
} from '@carbon/react';
import {
  type CargoDatos,
  type CargoRespuesta,
  cargoSchema,
  type DepartamentoRespuesta,
  departamentoSchema,
} from '@smo/shared';
import { type ReactNode, useState } from 'react';
import type { FieldPath } from 'react-hook-form';

import { ErrorApi } from '../lib/api';
import { useGuardarCargo, useGuardarDepartamento } from '../lib/consultas-organizacion';
import { useFormulario } from '../lib/formulario';
import { plural } from '../lib/plural';

// Modales de la página Departamentos y cargos. Los que tienen <form> pasan closeModal al
// ModalHeader: dentro de un formulario Carbon no conecta la X sola.

const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi ? error.message : 'No se pudo completar. Inténtalo de nuevo.';

// ------------------------------------------------------------ departamento

interface ModalDepartamentoProps {
  /** null: departamento nuevo. */
  departamento: DepartamentoRespuesta | null;
  onCerrar: () => void;
  onGuardado: (departamento: DepartamentoRespuesta) => void;
}

/** Crear un departamento o cambiarle el nombre. */
export function ModalDepartamento({ departamento, onCerrar, onGuardado }: ModalDepartamentoProps) {
  const guardar = useGuardarDepartamento();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const titulo = departamento ? 'Editar departamento' : 'Nuevo departamento';
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useFormulario(departamentoSchema, {
    defaultValues: { nombre: departamento?.nombre ?? '' },
  });

  const enviar = handleSubmit(async (datos) => {
    setErrorGeneral(null);
    try {
      onGuardado(await guardar.mutateAsync({ id: departamento?.id, datos }));
    } catch (error) {
      // El nombre repetido se muestra en el campo; lo demás, arriba del formulario
      if (error instanceof ErrorApi && error.status === 409) {
        setError('nombre', { message: error.message });
      } else {
        setErrorGeneral(mensajeDeError(error));
      }
    }
  });

  return (
    <ComposedModal
      open
      size="sm"
      className="smo-modal"
      aria-label={titulo}
      selectorPrimaryFocus="#departamento-nombre"
      onClose={onCerrar}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onCerrar} />
        <ModalBody>
          {errorGeneral && (
            <InlineNotification
              kind="error"
              lowContrast
              title="No se guardó el departamento"
              subtitle={errorGeneral}
              onClose={() => setErrorGeneral(null)}
            />
          )}
          <TextInput
            id="departamento-nombre"
            labelText="Nombre"
            placeholder="Por ejemplo, Operaciones"
            maxLength={100}
            autoComplete="off"
            invalid={Boolean(errors.nombre)}
            invalidText={errors.nombre?.message}
            {...register('nombre')}
          />
          {departamento && departamento.cantidadUsuarios > 0 && (
            <p className="smo-ayuda">
              El nuevo nombre se verá en los{' '}
              {plural(departamento.cantidadUsuarios, 'trabajador', 'trabajadores')} de este
              departamento.
            </p>
          )}
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || (departamento !== null && !isDirty)}>
            {departamento ? 'Guardar cambios' : 'Crear departamento'}
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}

// ------------------------------------------------------------ cargo

interface ModalCargoProps {
  /** null: cargo nuevo. */
  cargo: CargoRespuesta | null;
  /** Departamento elegido de entrada al crear (desde las opciones de un departamento). */
  idDepartamentoInicial?: number;
  departamentos: DepartamentoRespuesta[];
  onCerrar: () => void;
  onGuardado: (cargo: CargoRespuesta) => void;
}

/** Crear un cargo, cambiarle el nombre o moverlo a otro departamento. */
export function ModalCargo({
  cargo,
  idDepartamentoInicial,
  departamentos,
  onCerrar,
  onGuardado,
}: ModalCargoProps) {
  const guardar = useGuardarCargo();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const titulo = cargo ? 'Editar cargo' : 'Nuevo cargo';
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useFormulario(cargoSchema, {
    defaultValues: {
      nombre: cargo?.nombre ?? '',
      idDepartamento: String(cargo?.idDepartamento ?? idDepartamentoInicial ?? ''),
    },
  });

  // Solo se puede elegir un departamento activo; el actual del cargo se muestra aunque no lo esté
  const opciones = departamentos.filter(
    (d) => d.estado === 'activo' || d.id === cargo?.idDepartamento,
  );

  const enviar = handleSubmit(async (datos: CargoDatos) => {
    setErrorGeneral(null);
    try {
      onGuardado(await guardar.mutateAsync({ id: cargo?.id, datos }));
    } catch (error) {
      // Nombre repetido o departamento inactivo: en su campo
      if (error instanceof ErrorApi && error.errores?.length) {
        for (const { campo, mensaje } of error.errores) {
          setError(campo as FieldPath<CargoDatos>, { message: mensaje });
        }
      } else {
        setErrorGeneral(mensajeDeError(error));
      }
    }
  });

  return (
    <ComposedModal
      open
      size="sm"
      className="smo-modal"
      aria-label={titulo}
      selectorPrimaryFocus="#cargo-nombre"
      onClose={onCerrar}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onCerrar} />
        <ModalBody className="smo-organizacion__formulario">
          {errorGeneral && (
            <InlineNotification
              kind="error"
              lowContrast
              title="No se guardó el cargo"
              subtitle={errorGeneral}
              onClose={() => setErrorGeneral(null)}
            />
          )}
          <TextInput
            id="cargo-nombre"
            labelText="Nombre"
            placeholder="Por ejemplo, Técnico de campo"
            maxLength={120}
            autoComplete="off"
            invalid={Boolean(errors.nombre)}
            invalidText={errors.nombre?.message}
            {...register('nombre')}
          />
          <Select
            id="cargo-departamento"
            labelText="Departamento"
            helperText={cargo ? 'Cámbialo para mover el cargo a otro departamento' : undefined}
            invalid={Boolean(errors.idDepartamento)}
            invalidText={errors.idDepartamento?.message}
            {...register('idDepartamento')}
          >
            <SelectItem value="" text="Elige" />
            {opciones.map((d) => (
              <SelectItem
                key={d.id}
                value={String(d.id)}
                text={d.estado === 'activo' ? d.nombre : `${d.nombre} (inactivo)`}
              />
            ))}
          </Select>
          {cargo && cargo.cantidadUsuarios > 0 && (
            <p className="smo-ayuda">
              Los cambios se verán en los{' '}
              {plural(cargo.cantidadUsuarios, 'trabajador', 'trabajadores')} con este cargo.
            </p>
          )}
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || (cargo !== null && !isDirty)}>
            {cargo ? 'Guardar cambios' : 'Crear cargo'}
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}

// ------------------------------------------------------------ confirmar

interface ModalConfirmarProps {
  titulo: string;
  mensaje: ReactNode;
  /**
   * Si la acción no se puede hacer, por qué y qué hacer antes. Se muestra en lugar del botón
   * de confirmar, para no esperar el 409 de la API.
   */
  bloqueo?: string;
  textoAccion: string;
  peligro?: boolean;
  accion: () => Promise<unknown>;
  onCerrar: () => void;
  onHecho: () => void;
}

/** Confirmar activar, desactivar o eliminar un departamento o un cargo. */
export function ModalConfirmar({
  titulo,
  mensaje,
  bloqueo,
  textoAccion,
  peligro = false,
  accion,
  onCerrar,
  onHecho,
}: ModalConfirmarProps) {
  const [enCurso, setEnCurso] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmar = async () => {
    setEnCurso(true);
    setError(null);
    try {
      await accion();
      onHecho();
    } catch (e) {
      setError(mensajeDeError(e));
      setEnCurso(false);
    }
  };

  return (
    <ComposedModal open size="xs" className="smo-modal" aria-label={titulo} onClose={onCerrar}>
      <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onCerrar} />
      <ModalBody>
        {bloqueo ? (
          <InlineNotification
            kind="warning"
            lowContrast
            hideCloseButton
            title="No se puede todavía"
            subtitle={bloqueo}
          />
        ) : (
          <p>{mensaje}</p>
        )}
        {error && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se completó"
            subtitle={error}
          />
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" disabled={enCurso} onClick={onCerrar}>
          {bloqueo ? 'Cerrar' : 'Cancelar'}
        </Button>
        {!bloqueo && (
          <Button
            kind={peligro ? 'danger' : 'primary'}
            disabled={enCurso}
            onClick={() => void confirmar()}
          >
            {textoAccion}
          </Button>
        )}
      </ModalFooter>
    </ComposedModal>
  );
}
