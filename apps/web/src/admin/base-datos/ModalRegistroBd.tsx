import {
  Button,
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  TextArea,
  TextInput,
  Toggle,
} from '@carbon/react';
import {
  type ColumnaEstructura,
  columnasEscribibles,
  esquemaRegistro,
  type Registro,
  type TablaEstructura,
} from '@smo/shared';
import { useMemo, useState } from 'react';

import { ErrorApi } from '../../lib/api';
import { esAccesoBdRequerido, useGuardarRegistroBd } from '../../lib/consultas-base-datos';
import { ayudaColumna, datosParaApi, type ValorCampo, valoresIniciales } from './formato-bd';

interface ModalRegistroBdProps {
  token: string;
  estructura: TablaEstructura;
  /** null: registro nuevo. */
  registro: Registro | null;
  onCerrar: () => void;
  onGuardado: (mensaje: string) => void;
  onVencido: () => void;
}

/** Formulario generado a partir de la estructura de la tabla. */
export function ModalRegistroBd({
  token,
  estructura,
  registro,
  onCerrar,
  onGuardado,
  onVencido,
}: ModalRegistroBdProps) {
  const editando = registro !== null;
  const clave = estructura.clavePrimaria[0] ?? '';
  const idRegistro = registro ? String(registro[clave]) : undefined;
  const guardar = useGuardarRegistroBd(token, estructura.nombre);
  const columnas = columnasEscribibles(estructura, editando ? 'editar' : 'crear');
  const iniciales = useMemo(() => valoresIniciales(estructura, registro), [estructura, registro]);
  const [valores, setValores] = useState(iniciales);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const titulo = editando
    ? `Editar ${estructura.nombre} ${idRegistro}`
    : `Nuevo registro en ${estructura.nombre}`;
  const cambiar = (nombre: string, valor: ValorCampo) => {
    setValores((actuales) => ({ ...actuales, [nombre]: valor }));
    setErrores(({ [nombre]: _quitado, ...resto }) => resto);
  };

  const enviar = async () => {
    setErrorGeneral(null);
    const datos = datosParaApi(estructura, valores, iniciales, editando);
    // Las mismas reglas que aplica la API
    const validacion = esquemaRegistro(estructura, editando ? 'editar' : 'crear').safeParse(datos);
    if (!validacion.success) {
      const porCampo: Record<string, string> = {};
      for (const problema of validacion.error.issues) {
        const campo = problema.path[0];
        if (typeof campo === 'string') porCampo[campo] ??= problema.message;
        else setErrorGeneral(problema.message);
      }
      setErrores(porCampo);
      return;
    }
    try {
      const guardado = await guardar.mutateAsync({ id: idRegistro, datos });
      onGuardado(
        editando
          ? `Se guardaron los cambios del registro ${idRegistro}.`
          : `Se creó el registro ${String(guardado[clave])}.`,
      );
    } catch (error) {
      if (esAccesoBdRequerido(error)) return onVencido();
      if (error instanceof ErrorApi && error.errores?.length) {
        setErrores(Object.fromEntries(error.errores.map((e) => [e.campo, e.mensaje])));
      }
      setErrorGeneral(
        error instanceof ErrorApi ? error.message : 'No se pudo guardar. Inténtalo de nuevo.',
      );
    }
  };

  const campo = (columna: ColumnaEstructura) => {
    const id = `bd-campo-${columna.nombre}`;
    const valor = valores[columna.nombre] ?? '';
    const opcional = !columna.obligatorio || columna.porDefecto !== null;
    const etiqueta = `${columna.nombre}${opcional && !editando ? ' (opcional)' : ''}`;
    const comunes = {
      id,
      labelText: etiqueta,
      helperText: ayudaColumna(columna),
      invalid: Boolean(errores[columna.nombre]),
      invalidText: errores[columna.nombre],
    };
    switch (columna.tipo) {
      case 'booleano':
        return (
          <Toggle
            key={columna.nombre}
            id={id}
            labelText={columna.nombre}
            labelA="No"
            labelB="Sí"
            toggled={valor === true}
            onToggle={(activo) => cambiar(columna.nombre, activo)}
          />
        );
      case 'enum':
        return (
          <Select
            key={columna.nombre}
            {...comunes}
            value={String(valor)}
            onChange={(e) => cambiar(columna.nombre, e.target.value)}
          >
            {(!columna.obligatorio || valor === '') && (
              <SelectItem value="" text={columna.obligatorio ? 'Elige una opción' : 'NULL'} />
            )}
            {(columna.opciones ?? []).map((opcion) => (
              <SelectItem key={opcion} value={opcion} text={opcion} />
            ))}
          </Select>
        );
      case 'texto_largo':
        return (
          <TextArea
            key={columna.nombre}
            {...comunes}
            rows={3}
            value={String(valor)}
            onChange={(e) => cambiar(columna.nombre, e.target.value)}
          />
        );
      default:
        return (
          <TextInput
            key={columna.nombre}
            {...comunes}
            type={
              columna.tipo === 'fecha'
                ? 'date'
                : columna.tipo === 'fecha_hora'
                  ? 'datetime-local'
                  : columna.tipo === 'entero' || columna.tipo === 'decimal'
                    ? 'number'
                    : 'text'
            }
            step={
              columna.tipo === 'decimal' ? 'any' : columna.tipo === 'fecha_hora' ? 1 : undefined
            }
            maxLength={columna.maxLargo ?? undefined}
            value={String(valor)}
            onChange={(e) => cambiar(columna.nombre, e.target.value)}
          />
        );
    }
  };

  return (
    <ComposedModal open size="md" className="smo-modal" aria-label={titulo} onClose={onCerrar}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onCerrar} />
        <ModalBody hasForm className="smo-bd-formulario">
          {errorGeneral && (
            <InlineNotification kind="error" lowContrast hideCloseButton title={errorGeneral} />
          )}
          {columnas.map(campo)}
        </ModalBody>
        <ModalFooter>
          <Button kind="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : editando ? 'Guardar cambios' : 'Crear registro'}
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}
