import { Select, SelectItem } from '@carbon/react';
import { useEffect } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';

import type { FormularioNuevaEntrada } from './formulario-capacitacion';
import { horariosDisponibles, horaSugerida } from './formulario-capacitacion';

/**
 * Hora de inicio de una capacitación nueva, elegida de una lista cada 15 minutos. Si la fecha es
 * hoy, solo están los horarios que aún no pasan; si la hora elegida ya pasó, se cambia sola.
 */
export function SelectorHora({ id, error }: { id: string; error?: string }) {
  const { register, getValues, setValue } = useFormContext<FormularioNuevaEntrada>();
  const fecha = useWatch<FormularioNuevaEntrada, 'fecha'>({ name: 'fecha' });
  const horarios = horariosDisponibles(fecha);

  useEffect(() => {
    if (horarios.length > 0 && !horarios.includes(String(getValues('hora') ?? ''))) {
      setValue('hora', horaSugerida(fecha), { shouldDirty: true });
    }
  }, [fecha, horarios, getValues, setValue]);

  return (
    <Select
      id={id}
      labelText="Hora de inicio"
      invalid={Boolean(error)}
      invalidText={error}
      disabled={horarios.length === 0}
      helperText={horarios.length === 0 ? 'Elige primero una fecha de hoy en adelante' : undefined}
      {...register('hora')}
    >
      {horarios.map((h) => (
        <SelectItem key={h} value={h} text={h} />
      ))}
    </Select>
  );
}
