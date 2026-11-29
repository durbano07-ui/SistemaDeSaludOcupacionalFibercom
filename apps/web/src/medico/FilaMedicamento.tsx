import { TrashCan } from '@carbon/icons-react';
import { Button, Select, SelectItem, TextInput } from '@carbon/react';
import {
  DURACIONES_RECETA,
  FRECUENCIAS_RECETA,
  medicamentoDelCatalogo,
  type NuevaAtencionEntrada,
} from '@smo/shared';
import { useEffect } from 'react';
import type { FieldErrors, UseFormRegister } from 'react-hook-form';

import { useBuscarMedicamentos, useRetardado } from '../lib/consultas-medico';

interface FilaMedicamentoProps {
  indice: number;
  /** Lo escrito en "Medicamento". */
  texto: string;
  register: UseFormRegister<NuevaAtencionEntrada>;
  errores: FieldErrors<NuevaAtencionEntrada>;
  /** Grupo farmacológico del catálogo reconocido en lo escrito (RN-06), o null. */
  onGrupo: (grupo: string | null) => void;
  onQuitar: () => void;
}

/**
 * Una fila de la receta: medicamento (texto libre), cantidad, dosis, frecuencia, duración e
 * indicaciones. Lo escrito se compara con el catálogo solo para la alerta de alergias.
 */
export function FilaMedicamento({
  indice,
  texto,
  register,
  errores,
  onGrupo,
  onQuitar,
}: FilaMedicamentoProps) {
  const primeraPalabra = texto.trim().split(/\s+/)[0] ?? '';
  const busqueda = useBuscarMedicamentos(useRetardado(primeraPalabra, 300));
  const grupo = medicamentoDelCatalogo(texto, busqueda.data ?? [])?.grupoFarmacologico ?? null;
  useEffect(() => onGrupo(grupo), [grupo, onGrupo]);

  const error = errores.receta?.medicamentos?.[indice];
  const campo = (
    nombre: 'medicamento' | 'cantidad' | 'dosis' | 'frecuencia' | 'duracion' | 'indicaciones',
  ) => `receta.medicamentos.${indice}.${nombre}` as const;

  return (
    <fieldset className="smo-fila-medicamento" aria-label={`Medicamento ${indice + 1}`}>
      <TextInput
        id={`medicamento-${indice}`}
        className="smo-fila-medicamento__nombre"
        labelText="Medicamento"
        placeholder="Ibuprofeno 400 mg tableta"
        maxLength={150}
        autoComplete="off"
        invalid={Boolean(error?.medicamento)}
        invalidText={error?.medicamento?.message}
        {...register(campo('medicamento'))}
      />
      <TextInput
        id={`cantidad-${indice}`}
        labelText="Cantidad"
        inputMode="numeric"
        invalid={Boolean(error?.cantidad)}
        invalidText={error?.cantidad?.message}
        {...register(campo('cantidad'))}
      />
      <TextInput
        id={`dosis-${indice}`}
        labelText="Dosis"
        placeholder="1 tableta"
        invalid={Boolean(error?.dosis)}
        invalidText={error?.dosis?.message}
        {...register(campo('dosis'))}
      />
      <Select
        id={`frecuencia-${indice}`}
        labelText="Frecuencia"
        invalid={Boolean(error?.frecuencia)}
        invalidText={error?.frecuencia?.message}
        {...register(campo('frecuencia'))}
      >
        {FRECUENCIAS_RECETA.map((f) => (
          <SelectItem key={f} value={f} text={f} />
        ))}
      </Select>
      <Select
        id={`duracion-${indice}`}
        labelText="Duración"
        invalid={Boolean(error?.duracion)}
        invalidText={error?.duracion?.message}
        {...register(campo('duracion'))}
      >
        {DURACIONES_RECETA.map((d) => (
          <SelectItem key={d} value={d} text={d} />
        ))}
      </Select>
      <TextInput
        id={`indicaciones-${indice}`}
        className="smo-fila-medicamento__indicaciones"
        labelText="Indicaciones (opcional)"
        invalid={Boolean(error?.indicaciones)}
        invalidText={error?.indicaciones?.message}
        {...register(campo('indicaciones'))}
      />
      <Button
        kind="ghost"
        size="md"
        hasIconOnly
        renderIcon={TrashCan}
        iconDescription={`Quitar medicamento ${indice + 1}`}
        tooltipPosition="left"
        onClick={onQuitar}
      />
    </fieldset>
  );
}
