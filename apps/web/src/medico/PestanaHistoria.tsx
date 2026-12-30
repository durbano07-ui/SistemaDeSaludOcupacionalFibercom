import { Edit, View } from '@carbon/icons-react';
import {
  Button,
  InlineLoading,
  InlineNotification,
  Select,
  SelectItem,
  TextArea,
  TextInput,
} from '@carbon/react';
import {
  CONSUMOS_ALCOHOL,
  CONSUMOS_TABACO,
  type HistoriaDetalle,
  historiaEntradaSchema,
  MAX_TEXTO_CORTO_HISTORIA,
  MAX_TEXTO_HISTORIA,
  NOMBRES_CONSUMO_ALCOHOL,
  NOMBRES_CONSUMO_TABACO,
  type ResumenPaciente,
} from '@smo/shared';
import { useState } from 'react';

import { useAuth, usePermiso } from '../auth/useAuth';
import { ErrorApi } from '../lib/api';
import { useGuardarHistoria, useHistoria } from '../lib/consultas-medico';
import { formatearDia } from '../lib/fecha';
import { useFormulario } from '../lib/formulario';
import { ancla } from '../tutoriales/ancla';
import { HistoriaClinica } from './DocumentosClinicos';
import { ModalImpresion } from './ModalImpresion';

// Pestaña "Historia clínica": antecedentes y hábitos del paciente. Una historia por paciente;
// se abre una vez y luego se edita. Abrir y editar requieren el permiso historia_clinica.

/** Campos de texto largo, en el orden en que se muestran. */
const TEXTOS = [
  ['antecedentesPersonales', 'Antecedentes personales'],
  ['antecedentesQuirurgicos', 'Antecedentes quirúrgicos'],
  ['antecedentesFamiliares', 'Antecedentes familiares'],
  ['alergias', 'Alergias'],
  ['medicacionHabitual', 'Medicación habitual'],
] as const;

const SIN_REGISTRAR = 'Sin registrar';

export function PestanaHistoria({ paciente }: { paciente: ResumenPaciente }) {
  const idPaciente = paciente.id;
  const puedeEditar = usePermiso('historia_clinica');
  const usuario = useAuth().usuario;
  const consulta = useHistoria(idPaciente);
  const [editando, setEditando] = useState(false);
  const [viendo, setViendo] = useState(false);

  if (consulta.isPending) return <InlineLoading description="Cargando historia clínica…" />;
  if (consulta.isError) {
    return (
      <InlineNotification
        kind="error"
        lowContrast
        hideCloseButton
        title="No se pudo cargar la historia clínica"
        subtitle="Inténtalo de nuevo."
      />
    );
  }

  const historia = consulta.data;

  if (editando) {
    return (
      <FormularioHistoria
        idPaciente={idPaciente}
        historia={historia}
        onTerminar={() => setEditando(false)}
      />
    );
  }

  if (historia === null) {
    return (
      <div className="smo-historia">
        <p className="smo-vacio">El paciente todavía no tiene historia clínica.</p>
        {puedeEditar && (
          <div>
            <Button {...ancla('atenciones.historia')} onClick={() => setEditando(true)}>
              Abrir historia clínica
            </Button>
          </div>
        )}
      </div>
    );
  }

  const datos: [string, string | null][] = [
    ...TEXTOS.map(([campo, etiqueta]): [string, string | null] => [etiqueta, historia[campo]]),
    ['Consumo de tabaco', historia.consumoTabaco && NOMBRES_CONSUMO_TABACO[historia.consumoTabaco]],
    [
      'Consumo de alcohol',
      historia.consumoAlcohol && NOMBRES_CONSUMO_ALCOHOL[historia.consumoAlcohol],
    ],
    ['Otras sustancias', historia.otrasSustancias],
    ['Actividad física', historia.actividadFisica],
  ];

  return (
    <div className="smo-historia">
      <header className="smo-historia__cabecera">
        <div>
          <h3>Historia {historia.numeroHistoria}</h3>
          <p className="smo-historia__apertura">
            Abierta el {formatearDia(historia.fechaApertura)}
          </p>
        </div>
        <div className="smo-historia__acciones">
          <Button kind="tertiary" size="md" renderIcon={View} onClick={() => setViendo(true)}>
            Ver historia clínica
          </Button>
          {puedeEditar && (
            <Button
              {...ancla('atenciones.historia')}
              kind="tertiary"
              size="md"
              renderIcon={Edit}
              onClick={() => setEditando(true)}
            >
              Editar
            </Button>
          )}
        </div>
      </header>
      <dl className="smo-historia__datos">
        {datos.map(([etiqueta, valor]) => (
          <div key={etiqueta}>
            <dt>{etiqueta}</dt>
            <dd className={valor ? undefined : 'smo-historia__vacio'}>{valor ?? SIN_REGISTRAR}</dd>
          </div>
        ))}
      </dl>

      {viendo && (
        <ModalImpresion
          titulo="Historia clínica"
          onCerrar={() => setViendo(false)}
          nombreArchivo={`Historia clínica ${historia.numeroHistoria} - ${paciente.apellidos} ${paciente.nombres}`}
          documento={
            <HistoriaClinica
              historia={historia}
              paciente={paciente}
              responsable={usuario ? `${usuario.nombres} ${usuario.apellidos}` : ''}
            />
          }
        />
      )}
    </div>
  );
}

interface FormularioHistoriaProps {
  idPaciente: number;
  historia: HistoriaDetalle | null;
  onTerminar: () => void;
}

function FormularioHistoria({ idPaciente, historia, onTerminar }: FormularioHistoriaProps) {
  const guardar = useGuardarHistoria(idPaciente, historia !== null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, isSubmitting },
  } = useFormulario(historiaEntradaSchema, {
    // Los inputs no aceptan null: lo vacío viaja como '' y el esquema lo vuelve null.
    defaultValues: {
      antecedentesPersonales: historia?.antecedentesPersonales ?? '',
      antecedentesQuirurgicos: historia?.antecedentesQuirurgicos ?? '',
      antecedentesFamiliares: historia?.antecedentesFamiliares ?? '',
      alergias: historia?.alergias ?? '',
      consumoTabaco: historia?.consumoTabaco ?? '',
      consumoAlcohol: historia?.consumoAlcohol ?? '',
      otrasSustancias: historia?.otrasSustancias ?? '',
      actividadFisica: historia?.actividadFisica ?? '',
      medicacionHabitual: historia?.medicacionHabitual ?? '',
    },
  });

  const enviar = handleSubmit(async (datos) => {
    setErrorGeneral(null);
    try {
      await guardar.mutateAsync(datos);
      onTerminar();
    } catch (error) {
      setErrorGeneral(
        error instanceof ErrorApi ? error.message : 'No se pudo guardar. Inténtalo de nuevo.',
      );
    }
  });

  return (
    <form className="smo-historia" noValidate onSubmit={(e) => void enviar(e)}>
      <h3>{historia ? `Editar historia ${historia.numeroHistoria}` : 'Abrir historia clínica'}</h3>

      {errorGeneral && (
        <InlineNotification
          kind="error"
          lowContrast
          title="No se guardó la historia clínica"
          subtitle={errorGeneral}
          onClose={() => setErrorGeneral(null)}
        />
      )}

      {TEXTOS.map(([campo, etiqueta]) => (
        <TextArea
          key={campo}
          id={`historia-${campo}`}
          labelText={etiqueta}
          rows={3}
          maxCount={MAX_TEXTO_HISTORIA}
          invalid={Boolean(errors[campo])}
          invalidText={errors[campo]?.message}
          {...register(campo)}
        />
      ))}

      <div className="smo-formulario__fila">
        <Select
          id="historia-tabaco"
          labelText="Consumo de tabaco"
          invalid={Boolean(errors.consumoTabaco)}
          invalidText={errors.consumoTabaco?.message}
          {...register('consumoTabaco')}
        >
          <SelectItem value="" text={SIN_REGISTRAR} />
          {CONSUMOS_TABACO.map((c) => (
            <SelectItem key={c} value={c} text={NOMBRES_CONSUMO_TABACO[c]} />
          ))}
        </Select>
        <Select
          id="historia-alcohol"
          labelText="Consumo de alcohol"
          invalid={Boolean(errors.consumoAlcohol)}
          invalidText={errors.consumoAlcohol?.message}
          {...register('consumoAlcohol')}
        >
          <SelectItem value="" text={SIN_REGISTRAR} />
          {CONSUMOS_ALCOHOL.map((c) => (
            <SelectItem key={c} value={c} text={NOMBRES_CONSUMO_ALCOHOL[c]} />
          ))}
        </Select>
      </div>

      <div className="smo-formulario__fila">
        <TextInput
          id="historia-sustancias"
          labelText="Otras sustancias"
          maxLength={MAX_TEXTO_CORTO_HISTORIA}
          invalid={Boolean(errors.otrasSustancias)}
          invalidText={errors.otrasSustancias?.message}
          {...register('otrasSustancias')}
        />
        <TextInput
          id="historia-actividad"
          labelText="Actividad física"
          maxLength={MAX_TEXTO_CORTO_HISTORIA}
          invalid={Boolean(errors.actividadFisica)}
          invalidText={errors.actividadFisica?.message}
          {...register('actividadFisica')}
        />
      </div>

      <div className="smo-historia__botones">
        <Button kind="secondary" disabled={isSubmitting} onClick={onTerminar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isSubmitting || (historia !== null && !isDirty)}>
          {historia ? 'Guardar cambios' : 'Abrir historia'}
        </Button>
      </div>
    </form>
  );
}
