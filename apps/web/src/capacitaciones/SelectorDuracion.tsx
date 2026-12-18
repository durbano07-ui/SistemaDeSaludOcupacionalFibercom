import { Select, SelectItem } from '@carbon/react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import { HORAS, MINUTOS } from './formulario-capacitacion';

/** Duración elegida en horas y minutos (sin escribir): «2 h 30 min». */
export function SelectorDuracion({
  id,
  horas,
  minutos,
  error,
}: {
  id: string;
  horas: UseFormRegisterReturn;
  minutos: UseFormRegisterReturn;
  error?: string;
}) {
  return (
    <fieldset className="smo-duracion" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="cds--label">Duración</legend>
      <div className="smo-duracion__campos">
        <Select id={`${id}-horas`} labelText="Horas" hideLabel invalid={Boolean(error)} {...horas}>
          <SelectItem value="" text="Horas" />
          {HORAS.map((h) => (
            <SelectItem key={h} value={String(h)} text={`${h} h`} />
          ))}
        </Select>
        <Select
          id={`${id}-minutos`}
          labelText="Minutos"
          hideLabel
          invalid={Boolean(error)}
          {...minutos}
        >
          {MINUTOS.map((m) => (
            <SelectItem key={m} value={String(m)} text={`${String(m).padStart(2, '0')} min`} />
          ))}
        </Select>
      </div>
      {error && (
        <p id={`${id}-error`} className="smo-matricula__error">
          {error}
        </p>
      )}
    </fieldset>
  );
}
