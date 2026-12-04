import { Add, Building, Edit, TrashCan } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  DataTableSkeleton,
  Heading,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Search,
  Section,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TextInput,
  Tile,
} from '@carbon/react';
import { type BaseRespuesta, baseSchema } from '@smo/shared';
import { useState } from 'react';

import { ErrorApi } from '../lib/api';
import { useBases, useEliminarBase, useGuardarBase } from '../lib/consultas-organizacion';
import { formatearFecha } from '../lib/fecha';
import { useFormulario } from '../lib/formulario';

// Bases (lugares de trabajo): cada trabajador pertenece a una. El administrador las crea,
// les cambia el nombre y elimina las que no tienen trabajadores.

const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi ? error.message : 'No se pudo completar. Inténtalo de nuevo.';

const trabajadores = (cantidad: number) =>
  cantidad === 1 ? '1 trabajador' : `${cantidad} trabajadores`;

/** Lo que se está haciendo con el modal abierto. */
type Accion = { tipo: 'crear' } | { tipo: 'editar' | 'eliminar'; base: BaseRespuesta };

export default function PaginaBases() {
  const consulta = useBases();
  const [filtro, setFiltro] = useState('');
  const [accion, setAccion] = useState<Accion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const bases = consulta.data ?? [];
  const termino = filtro.trim().toLocaleLowerCase('es');
  const visibles = termino
    ? bases.filter((b) => b.nombre.toLocaleLowerCase('es').includes(termino))
    : bases;
  const totalTrabajadores = bases.reduce((suma, b) => suma + b.cantidadUsuarios, 0);

  const terminar = (mensaje: string) => {
    setAccion(null);
    setAviso(mensaje);
  };

  return (
    <Section as="article" className="smo-admin">
      <header className="smo-admin__cabecera">
        <div>
          <Heading className="smo-pagina__titulo">Bases</Heading>
          <p className="smo-admin__descripcion">
            Lugares de trabajo de la empresa. Cada trabajador pertenece a una base.
          </p>
        </div>
        <Button
          renderIcon={Add}
          onClick={() => {
            setAviso(null);
            setAccion({ tipo: 'crear' });
          }}
        >
          Nueva base
        </Button>
      </header>

      {aviso && (
        <InlineNotification
          kind="success"
          lowContrast
          role="status"
          title={aviso}
          onClose={() => setAviso(null)}
        />
      )}

      <div className="smo-indicadores smo-admin__resumen">
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Bases</span>
          <strong className="smo-indicador__valor">
            {consulta.isSuccess ? bases.length : '—'}
          </strong>
          <span className="smo-indicador__detalle">registradas</span>
        </Tile>
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Trabajadores</span>
          <strong className="smo-indicador__valor">
            {consulta.isSuccess ? totalTrabajadores : '—'}
          </strong>
          <span className="smo-indicador__detalle">asignados a alguna base</span>
        </Tile>
      </div>

      <Tile className="smo-contenedor smo-admin__tabla">
        <Search
          id="buscar-base"
          size="lg"
          labelText="Buscar base"
          placeholder="Buscar por nombre"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          closeButtonLabelText="Limpiar búsqueda"
        />

        {consulta.isPending ? (
          <DataTableSkeleton columnCount={5} rowCount={5} showHeader={false} showToolbar={false} />
        ) : consulta.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se pudieron cargar las bases"
            subtitle="Inténtalo de nuevo."
          />
        ) : visibles.length === 0 ? (
          <div className="smo-admin__vacio">
            <Building size={32} aria-hidden="true" />
            <p>
              {bases.length === 0
                ? 'Todavía no hay bases. Crea la primera con "Nueva base".'
                : `Ninguna base coincide con «${filtro.trim()}».`}
            </p>
          </div>
        ) : (
          <div className="smo-tabla-desplazable">
            <Table size="lg" aria-label="Bases">
              <TableHead>
                <TableRow>
                  <TableHeader>Nombre</TableHeader>
                  <TableHeader>Trabajadores</TableHeader>
                  <TableHeader>Creada por</TableHeader>
                  <TableHeader>Fecha de creación</TableHeader>
                  <TableHeader>
                    <span className="cds--visually-hidden">Acciones</span>
                  </TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {visibles.map((base) => (
                  <TableRow key={base.id}>
                    <TableCell className="smo-admin__nombre">{base.nombre}</TableCell>
                    <TableCell>{trabajadores(base.cantidadUsuarios)}</TableCell>
                    <TableCell>
                      {base.creadoPor ?? (
                        <span className="smo-admin__sin-dato" title="Creada en la carga inicial">
                          Carga inicial
                        </span>
                      )}
                    </TableCell>
                    <TableCell>{formatearFecha(base.creadoEn)}</TableCell>
                    <TableCell className="smo-celda-accion">
                      <Button
                        kind="ghost"
                        size="sm"
                        hasIconOnly
                        renderIcon={Edit}
                        iconDescription={`Editar ${base.nombre}`}
                        tooltipPosition="left"
                        onClick={() => {
                          setAviso(null);
                          setAccion({ tipo: 'editar', base });
                        }}
                      />
                      <Button
                        kind="ghost"
                        size="sm"
                        hasIconOnly
                        renderIcon={TrashCan}
                        iconDescription={
                          base.cantidadUsuarios > 0
                            ? `${base.nombre} tiene trabajadores: no se puede eliminar`
                            : `Eliminar ${base.nombre}`
                        }
                        tooltipPosition="left"
                        disabled={base.cantidadUsuarios > 0}
                        onClick={() => {
                          setAviso(null);
                          setAccion({ tipo: 'eliminar', base });
                        }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Tile>

      {accion?.tipo === 'eliminar' ? (
        <ModalEliminar
          base={accion.base}
          onCerrar={() => setAccion(null)}
          onEliminada={() => terminar(`Base ${accion.base.nombre} eliminada`)}
        />
      ) : accion ? (
        <ModalBase
          base={accion.tipo === 'editar' ? accion.base : null}
          onCerrar={() => setAccion(null)}
          onGuardada={(base) =>
            terminar(
              accion.tipo === 'crear'
                ? `Base ${base.nombre} creada`
                : `Base ${base.nombre} guardada`,
            )
          }
        />
      ) : null}
    </Section>
  );
}

interface ModalBaseProps {
  /** null: base nueva. */
  base: BaseRespuesta | null;
  onCerrar: () => void;
  onGuardada: (base: BaseRespuesta) => void;
}

/** Crear una base o cambiarle el nombre. */
function ModalBase({ base, onCerrar, onGuardada }: ModalBaseProps) {
  const guardar = useGuardarBase();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useFormulario(baseSchema, { defaultValues: { nombre: base?.nombre ?? '' } });

  const enviar = handleSubmit(async (datos) => {
    setErrorGeneral(null);
    try {
      onGuardada(await guardar.mutateAsync({ id: base?.id, datos }));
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
      aria-label={base ? 'Editar base' : 'Nueva base'}
      selectorPrimaryFocus="#base-nombre"
      onClose={onCerrar}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        {/* Dentro del <form> Carbon no conecta la X sola: se le pasa closeModal */}
        <ModalHeader
          title={base ? 'Editar base' : 'Nueva base'}
          iconDescription="Cerrar"
          closeModal={onCerrar}
        />
        <ModalBody>
          {errorGeneral && (
            <InlineNotification
              kind="error"
              lowContrast
              title="No se guardó la base"
              subtitle={errorGeneral}
              onClose={() => setErrorGeneral(null)}
            />
          )}
          <TextInput
            id="base-nombre"
            labelText="Nombre"
            placeholder="Por ejemplo, Guaranda"
            maxLength={80}
            autoComplete="off"
            invalid={Boolean(errors.nombre)}
            invalidText={errors.nombre?.message}
            {...register('nombre')}
          />
          {base && base.cantidadUsuarios > 0 && (
            <p className="smo-ayuda">
              El nuevo nombre se verá en los {trabajadores(base.cantidadUsuarios)} de esta base.
            </p>
          )}
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || (base !== null && !isDirty)}>
            {base ? 'Guardar cambios' : 'Crear base'}
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}

interface ModalEliminarProps {
  base: BaseRespuesta;
  onCerrar: () => void;
  onEliminada: () => void;
}

function ModalEliminar({ base, onCerrar, onEliminada }: ModalEliminarProps) {
  const eliminar = useEliminarBase();

  return (
    <ComposedModal
      open
      size="xs"
      className="smo-modal"
      aria-label="Eliminar base"
      onClose={onCerrar}
    >
      <ModalHeader title="Eliminar base" iconDescription="Cerrar" closeModal={onCerrar} />
      <ModalBody>
        <p>
          ¿Eliminar la base <strong>{base.nombre}</strong>? Esta acción no se puede deshacer.
        </p>
        {eliminar.isError && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se eliminó la base"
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
          onClick={() => eliminar.mutate(base.id, { onSuccess: onEliminada })}
        >
          Eliminar
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}
