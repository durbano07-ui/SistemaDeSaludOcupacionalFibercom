import { Add, TrashCan } from '@carbon/icons-react';
import {
  Accordion,
  AccordionItem,
  Button,
  Checkbox,
  ComposedModal,
  FormGroup,
  InlineLoading,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  RadioButton,
  RadioButtonGroup,
  Select,
  SelectItem,
  Stack,
  TextArea,
  TextInput,
} from '@carbon/react';
import {
  alertasSignosVitales,
  algunoRequierePreguntaTrabajo,
  type AtencionRegistrada,
  calcularFechaFin,
  type Cie10,
  coincidenciasAlergia,
  DOSIS_PREDETERMINADA,
  DURACION_PREDETERMINADA,
  fechaLocal,
  fechaSchema,
  FRECUENCIAS_RECETA,
  horaLocalDeInstante,
  MAX_DIAGNOSTICOS_ADICIONALES,
  NOMBRES_TIPO_EVENTO,
  type NuevaAtencion,
  type NuevaAtencionEntrada,
  nuevaAtencionSchema,
  type ResumenPaciente,
  type SignosVitales,
  textoExamenFisico,
  textoTratamiento,
  TIPOS_EVENTO,
} from '@smo/shared';
import { type ChangeEvent, type ReactNode, useCallback, useEffect, useState } from 'react';
import { type FieldPath, useFieldArray } from 'react-hook-form';

import { useAuth } from '../auth/useAuth';
import { ErrorApi } from '../lib/api';
import {
  borrarBorrador,
  type DatosBorrador,
  guardarBorrador,
  leerBorrador,
} from '../lib/borrador-atencion';
import { useRegistrarAtencion } from '../lib/consultas-medico';
import { formatearDia, formatearFechaHora } from '../lib/fecha';
import { useFormulario } from '../lib/formulario';
import { ancla } from '../tutoriales/ancla';
import { BuscadorCie10 } from './BuscadorCie10';
import { FilaMedicamento } from './FilaMedicamento';
import { type NovedadesCuerpo, SiluetaCuerpo } from './SiluetaCuerpo';

interface ModalNuevaAtencionProps {
  paciente: ResumenPaciente;
  /** Reunión de Google Meet de la que sale la atención (atención virtual). */
  idReunionVirtual?: number;
  onCerrar: () => void;
  onGuardada: (atencion: AtencionRegistrada) => void;
}

const FORMULARIO = 'form-nueva-atencion';

const CAMPOS_SIGNOS: { nombre: keyof SignosVitales; etiqueta: string }[] = [
  { nombre: 'presionSistolica', etiqueta: 'TA sistólica (mmHg)' },
  { nombre: 'presionDiastolica', etiqueta: 'TA diastólica (mmHg)' },
  { nombre: 'frecuenciaCardiaca', etiqueta: 'FC (lpm)' },
  { nombre: 'frecuenciaRespiratoria', etiqueta: 'FR (rpm)' },
  { nombre: 'saturacionO2', etiqueta: 'SatO2 (%)' },
  { nombre: 'temperatura', etiqueta: 'Temperatura (°C)' },
];

const comoNumero = (valor: unknown) => {
  if (valor === '' || valor === null || valor === undefined) return undefined;
  const numero = Number(String(valor).replace(',', '.'));
  return Number.isNaN(numero) ? undefined : numero;
};

/** Etapas del formulario, en el orden de la consulta. */
const ETAPAS = [
  'Consulta',
  'Examen físico',
  'Diagnóstico',
  'Receta',
  'Certificado y cita',
] as const;

/** Etapa (0–4) donde está cada campo del formulario, para abrirla cuando tiene un error. */
const ETAPA_DE_CAMPO: Record<string, number> = {
  tipoAtencion: 0,
  fecha: 0,
  tipoEvento: 0,
  motivo: 0,
  enfermedadActual: 0,
  signosVitales: 0,
  examenFisico: 1,
  idCie10: 2,
  diagnosticosAdicionales: 2,
  ocurrioEnTrabajo: 2,
  observaciones: 2,
  receta: 3,
  tratamiento: 3,
  certificado: 4,
  proximaCita: 4,
};

/** Primera etapa (en orden) que contiene alguno de los campos ("receta.medicamentos.0.dosis"). */
function etapaDeCampos(campos: readonly string[]): number {
  const etapas = campos.map((c) => ETAPA_DE_CAMPO[c.split('.')[0]!] ?? 0);
  return etapas.length ? Math.min(...etapas) : 0;
}

/** Lo del borrador que no está en React Hook Form (diagnósticos elegidos, silueta, etapa…). */
type Extras = Omit<DatosBorrador, 'valores'>;
const EXTRAS_VACIOS: Extras = {
  cie10: null,
  adicionales: [],
  conCertificado: false,
  examenGeneral: '',
  novedades: {},
  tratamientoEditado: false,
  etapa: 0,
};
/**
 * Texto comparable de los extras (claves siempre en el mismo orden). No incluye la etapa:
 * moverse entre pestañas no es "haber escrito algo".
 */
const textoExtras = (e: Omit<Extras, 'etapa'>) =>
  JSON.stringify({
    cie10: e.cie10,
    adicionales: e.adicionales,
    conCertificado: e.conCertificado,
    examenGeneral: e.examenGeneral,
    novedades: e.novedades,
    tratamientoEditado: e.tratamientoEditado,
  });

/** Formulario vacío de una atención nueva para el paciente (ahora, primera, enfermedad común). */
function valoresIniciales(idPaciente: number): NuevaAtencionEntrada {
  return {
    idPaciente,
    tipoAtencion: 'primera',
    fecha: horaLocalDeInstante(new Date()),
    motivo: '',
    enfermedadActual: '',
    idCie10: '',
    diagnosticosAdicionales: [],
    tipoEvento: 'enfermedad_comun',
    ocurrioEnTrabajo: undefined,
    signosVitales: Object.fromEntries(CAMPOS_SIGNOS.map((c) => [c.nombre, ''])),
    examenFisico: '',
    tratamiento: '',
    observaciones: '',
    receta: {
      medicamentos: [],
      recomendaciones: '',
      signosAlarma: '',
      recetarDeTodosModos: false,
    },
    proximaCita: '',
  };
}

/** Panel de una etapa: siempre montado (no se pierde lo escrito), visible solo si es la actual. */
function Etapa({
  indice,
  actual,
  children,
}: {
  indice: number;
  actual: number;
  children: ReactNode;
}) {
  return (
    <div
      id={`etapa-${indice}`}
      role="tabpanel"
      aria-labelledby={`pestana-etapa-${indice}`}
      hidden={indice !== actual}
    >
      <Stack gap={6}>{children}</Stack>
    </div>
  );
}

/** Modal "Nueva atención": atención, evolución, signos vitales, receta, certificado y próxima cita. */
export function ModalNuevaAtencion({
  paciente,
  idReunionVirtual,
  onCerrar,
  onGuardada,
}: ModalNuevaAtencionProps) {
  const caso = paciente.casoAbierto;
  const registrar = useRegistrarAtencion(paciente.id);
  const idUsuario = useAuth().usuario?.id ?? 0;
  // Lo que quedó sin guardar de este paciente (recarga, pestaña cerrada, sesión caducada…)
  const [borrador, setBorrador] = useState(() => leerBorrador(idUsuario, paciente.id));
  const [errorGeneral, setErrorGeneral] = useState<{ titulo: string; detalle?: string } | null>(
    null,
  );
  const [cie10, setCie10] = useState<Cie10 | null>(borrador?.cie10 ?? null);
  const [adicionales, setAdicionales] = useState<(Cie10 | null)[]>(borrador?.adicionales ?? []);
  /** Grupo farmacológico reconocido en cada fila de la receta (por id de fila), para RN-06. */
  const [grupos, setGrupos] = useState<Record<string, string | null>>({});
  const [examenGeneral, setExamenGeneral] = useState(borrador?.examenGeneral ?? '');
  const [novedades, setNovedades] = useState<NovedadesCuerpo>(
    (borrador?.novedades ?? {}) as NovedadesCuerpo,
  );
  /** El médico escribió el tratamiento a mano: deja de llenarse solo. */
  const [tratamientoEditado, setTratamientoEditado] = useState(
    borrador?.tratamientoEditado ?? false,
  );
  const [etapa, setEtapa] = useState(borrador?.etapa ?? 0);
  const [conCertificado, setConCertificado] = useState(borrador?.conCertificado ?? false);

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    setError,
    clearErrors,
    unregister,
    reset,
    getValues,
    formState: { errors, isSubmitting, isSubmitted },
  } = useFormulario(nuevaAtencionSchema, {
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: borrador
      ? { ...(borrador.valores as NuevaAtencionEntrada), idPaciente: paciente.id }
      : valoresIniciales(paciente.id),
  });
  const filas = useFieldArray({ control, name: 'receta.medicamentos' });

  const tipoAtencion = watch('tipoAtencion');
  const idCie10 = watch('idCie10');
  const tipoEvento = watch('tipoEvento');
  const ocurrio = watch('ocurrioEnTrabajo');
  const signos = watch('signosVitales');
  const filasReceta = watch('receta.medicamentos');
  const recetarDeTodosModos = watch('receta.recetarDeTodosModos');
  const fecha = watch('fecha');
  const certificadoDias = watch('certificado.dias');
  const certificadoInicio = watch('certificado.fechaInicio');

  const opciones = { shouldValidate: isSubmitted, shouldDirty: true } as const;
  const preguntaTrabajo =
    algunoRequierePreguntaTrabajo([idCie10, ...adicionales.map((c) => c?.codigo)]) ||
    tipoEvento === 'accidente_trabajo';

  const cambiarAdicionales = (nuevos: (Cie10 | null)[]) => {
    setAdicionales(nuevos);
    setValue(
      'diagnosticosAdicionales',
      nuevos.map((c) => c?.codigo ?? ''),
      opciones,
    );
  };

  // La pregunta "¿Ocurrió en el trabajo?" solo aplica a S/T o accidentes de trabajo
  useEffect(() => {
    if (!preguntaTrabajo && ocurrio !== undefined) setValue('ocurrioEnTrabajo', undefined);
  }, [preguntaTrabajo, ocurrio, setValue]);

  // RN-06: alergias del paciente contra los medicamentos escritos (y su grupo, si se reconoce)
  const alertasAlergia = coincidenciasAlergia(
    paciente.alergias,
    filas.fields.map((fila, indice) => ({
      nombre: String(filasReceta?.[indice]?.medicamento ?? ''),
      grupoFarmacologico: grupos[fila.id],
    })),
  );
  const cambiarGrupo = useCallback((idFila: string, grupo: string | null) => {
    setGrupos((actuales) =>
      actuales[idFila] === grupo ? actuales : { ...actuales, [idFila]: grupo },
    );
  }, []);

  // El tratamiento se arma con la receta y las recomendaciones mientras el médico no lo edite.
  const recomendaciones = watch('receta.recomendaciones');
  const tratamientoSugerido = textoTratamiento(
    (filasReceta ?? []).map((m) => ({ ...m, medicamento: String(m?.medicamento ?? '') })),
    String(recomendaciones ?? ''),
  );
  useEffect(() => {
    if (!tratamientoEditado) setValue('tratamiento', tratamientoSugerido);
  }, [tratamientoEditado, tratamientoSugerido, setValue]);

  // El examen físico que se guarda: lo general y las novedades de la silueta.
  useEffect(() => {
    setValue('examenFisico', textoExamenFisico(examenGeneral, novedades));
  }, [examenGeneral, novedades, setValue]);

  // RN-09: alertas (no impiden guardar)
  const alertasSignos = alertasSignosVitales(
    Object.fromEntries(CAMPOS_SIGNOS.map((c) => [c.nombre, comoNumero(signos?.[c.nombre])])),
  );

  const fechaFin =
    conCertificado &&
    fechaSchema.safeParse(certificadoInicio).success &&
    Number(certificadoDias) >= 1 &&
    Number(certificadoDias) <= 365 &&
    Number.isInteger(Number(certificadoDias))
      ? calcularFechaFin(String(certificadoInicio), Number(certificadoDias))
      : null;

  const sugerirSubsecuente = caso && tipoAtencion === 'primera' && idCie10 === caso.cie10.codigo;

  const alternarCertificado = (marcado: boolean) => {
    setConCertificado(marcado);
    if (marcado) {
      const dia = /^\d{4}-\d{2}-\d{2}/.test(String(fecha))
        ? String(fecha).slice(0, 10)
        : fechaLocal(new Date());
      setValue('certificado', { dias: '1', fechaInicio: dia });
    } else {
      unregister('certificado');
    }
  };

  const guardar = handleSubmit(
    async (datos: NuevaAtencion) => {
      setErrorGeneral(null);
      if (alertasAlergia.length > 0 && !datos.receta?.recetarDeTodosModos) {
        setError('receta.recetarDeTodosModos', {
          message: 'Confirma marcando «Recetar de todos modos» o quita el medicamento.',
        });
        return;
      }
      try {
        const guardada = await registrar.mutateAsync(
          idReunionVirtual === undefined ? datos : { ...datos, idReunionVirtual },
        );
        borrarBorrador(idUsuario, paciente.id);
        onGuardada(guardada);
      } catch (error) {
        if (error instanceof ErrorApi) {
          const campos = (error.errores ?? []).map((e) => e.campo);
          for (const { campo, mensaje } of error.errores ?? []) {
            setError(campo as FieldPath<typeof datos>, { message: mensaje });
          }
          if (campos.length) irA(etapaDeCampos(campos));
          setErrorGeneral({ titulo: 'No se pudo guardar la atención', detalle: error.detalle });
        } else {
          setErrorGeneral({
            titulo: 'No se pudo guardar la atención',
            detalle: 'Revisa tu conexión e inténtalo de nuevo.',
          });
        }
      }
    },
    // Errores de validación: abre la primera etapa que tiene alguno
    (invalidos) => irA(etapaDeCampos(Object.keys(invalidos))),
  );

  // -------- borrador: se guarda solo, medio segundo después del último cambio. Se suscribe a
  // los cambios del formulario sin volver a dibujarlo en cada tecla.
  const extras = textoExtras({
    cie10,
    adicionales,
    conCertificado,
    examenGeneral,
    novedades,
    tratamientoEditado,
  });
  // Lo que había al abrir (o al empezar de nuevo): si nada cambió, no se crea un borrador
  const [alAbrir, setAlAbrir] = useState(() => JSON.stringify(getValues()) + extras);
  /** El médico escribió o eligió algo (o abrió un borrador recuperado). */
  const hayContenido = useCallback(
    () => borrador !== null || JSON.stringify(getValues()) + extras !== alAbrir,
    [borrador, getValues, extras, alAbrir],
  );
  const guardarAhora = useCallback(() => {
    const valores = getValues();
    if (JSON.stringify(valores) + extras === alAbrir) return;
    guardarBorrador(idUsuario, paciente.id, { valores, ...JSON.parse(extras), etapa });
  }, [getValues, extras, alAbrir, etapa, idUsuario, paciente.id]);
  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const programar = () => {
      clearTimeout(temporizador);
      temporizador = setTimeout(guardarAhora, 500);
    };
    programar(); // cambió algo fuera del formulario (diagnóstico, silueta, etapa…)
    const suscripcion = watch(programar);
    return () => {
      suscripcion.unsubscribe();
      clearTimeout(temporizador);
    };
  }, [guardarAhora, watch]);

  // -------- cerrar: si ya escribió algo, se confirma
  const [confirmacion, setConfirmacion] = useState<'cerrar' | 'cancelar' | null>(null);
  /** X o Escape. Con el diálogo abierto, Escape solo cierra el diálogo. */
  const pedirCierre = useCallback(() => {
    if (confirmacion) setConfirmacion(null);
    else if (hayContenido()) setConfirmacion('cerrar');
    else onCerrar();
  }, [confirmacion, hayContenido, onCerrar, setConfirmacion]);
  const pedirCancelar = () => {
    if (hayContenido()) setConfirmacion('cancelar');
    else onCerrar();
  };
  /** Descartar: se pierde lo escrito (y el borrador). */
  const descartar = () => {
    borrarBorrador(idUsuario, paciente.id);
    onCerrar();
  };
  /** Cerrar y continuar después: guarda ya el borrador (sin esperar el medio segundo). */
  const continuarDespues = () => {
    guardarAhora();
    onCerrar();
  };
  useEffect(() => {
    if (confirmacion) document.getElementById('confirmacion-seguir')?.focus();
  }, [confirmacion]);

  /** "Empezar de nuevo" desde el aviso del borrador recuperado. */
  const descartarBorrador = () => {
    borrarBorrador(idUsuario, paciente.id);
    setBorrador(null);
    reset(valoresIniciales(paciente.id));
    setAlAbrir(JSON.stringify(getValues()) + textoExtras(EXTRAS_VACIOS));
    setEtapa(0);
    setCie10(null);
    setAdicionales([]);
    setExamenGeneral('');
    setNovedades({});
    setTratamientoEditado(false);
    setConCertificado(false);
    setErrorGeneral(null);
    irA(0);
  };

  // -------- navegación por etapas y atajos de teclado
  const irA = useCallback((destino: number, enfocar = true) => {
    const indice = Math.min(Math.max(destino, 0), ETAPAS.length - 1);
    setEtapa(indice);
    // Muestra la etapa desde arriba y lleva el cursor a su primer campo
    requestAnimationFrame(() => {
      const contenido = document.querySelector('.smo-modal--atencion .cds--modal-content');
      if (contenido) contenido.scrollTop = 0;
      if (!enfocar) return;
      document
        .getElementById(`etapa-${indice}`)
        ?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), textarea, select')
        ?.focus();
    });
  }, []);
  const etapasConError = new Set(Object.keys(errors).map((campo) => etapaDeCampos([campo])));
  if (alertasAlergia.length > 0 && errors.receta?.recetarDeTodosModos) etapasConError.add(3);

  const agregarMedicamento = useCallback(() => {
    filas.append({
      medicamento: '',
      cantidad: '',
      dosis: DOSIS_PREDETERMINADA,
      frecuencia: FRECUENCIAS_RECETA[0],
      duracion: DURACION_PREDETERMINADA,
      indicaciones: '',
    });
  }, [filas]);

  useEffect(() => {
    const teclado = (evento: KeyboardEvent) => {
      // Escape se maneja aquí (Carbon guarda su propio manejador con un estado viejo)
      if (evento.key === 'Escape') {
        evento.preventDefault();
        pedirCierre();
        return;
      }
      if (confirmacion) return; // con el diálogo de confirmación abierto no hay atajos
      if ((evento.ctrlKey || evento.metaKey) && evento.key === 'Enter') {
        evento.preventDefault();
        (document.getElementById(FORMULARIO) as HTMLFormElement | null)?.requestSubmit();
        return;
      }
      if (!evento.altKey || evento.ctrlKey || evento.metaKey) return;
      // Alt+1…5 (por la tecla física, sirve con cualquier distribución de teclado)
      const numero = /^Digit(\d)$/.exec(evento.code)?.[1];
      if (numero && Number(numero) >= 1 && Number(numero) <= ETAPAS.length) {
        evento.preventDefault();
        irA(Number(numero) - 1);
      } else if (evento.code === 'KeyM') {
        evento.preventDefault();
        irA(3, false); // el cursor va al medicamento nuevo (lo enfoca useFieldArray)
        agregarMedicamento();
      }
    };
    window.addEventListener('keydown', teclado);
    return () => window.removeEventListener('keydown', teclado);
  }, [irA, agregarMedicamento, confirmacion, pedirCierre]);

  const avisoCaso =
    tipoAtencion === 'subsecuente' && caso
      ? `Se sumará al caso abierto ${caso.cie10.codigo} (${caso.cie10.descripcion}), abierto el ${formatearDia(caso.fechaApertura)}.`
      : caso
        ? `Se cerrará el caso abierto ${caso.cie10.codigo} y se abrirá uno nuevo con el diagnóstico elegido.`
        : 'Se abrirá un caso nuevo con el diagnóstico elegido.';

  return (
    <ComposedModal
      open
      onClose={(evento) => {
        // La X pasa por aquí; Escape lo maneja el atajo de teclado (estado siempre al día)
        if (evento?.type !== 'keydown') pedirCierre();
        return false; // lo cierra el padre (onCerrar), si corresponde
      }}
      size="lg"
      className="smo-modal smo-modal--atencion"
      aria-label="Nueva atención"
      preventCloseOnClickOutside
      selectorPrimaryFocus="#atencion-motivo"
    >
      <ModalHeader
        title={idReunionVirtual === undefined ? 'Nueva atención' : 'Nueva atención virtual'}
        label={`${paciente.apellidos} ${paciente.nombres}`}
        closeModal={pedirCierre}
        iconDescription="Cerrar"
      />
      <ModalBody hasForm>
        <div
          {...ancla('atenciones.etapas')}
          className="smo-etapas"
          role="tablist"
          aria-label="Etapas de la atención"
        >
          {ETAPAS.map((nombre, i) => (
            <button
              key={nombre}
              type="button"
              role="tab"
              id={`pestana-etapa-${i}`}
              aria-selected={etapa === i}
              aria-controls={`etapa-${i}`}
              className={[
                'smo-etapas__pestana',
                etapa === i && 'smo-etapas__pestana--activa',
                etapasConError.has(i) && 'smo-etapas__pestana--error',
              ]
                .filter(Boolean)
                .join(' ')}
              title={`Alt+${i + 1}`}
              onClick={() => irA(i)}
            >
              <span className="smo-etapas__numero">{i + 1}</span>
              {nombre}
              {etapasConError.has(i) && (
                <span className="cds--visually-hidden"> (con errores)</span>
              )}
            </button>
          ))}
        </div>
        <form
          {...ancla('atenciones.formulario')}
          id={FORMULARIO}
          noValidate
          onSubmit={guardar}
          aria-label="Nueva atención"
        >
          <Stack gap={6}>
            {borrador && (
              <div className="smo-borrador">
                <InlineNotification
                  kind="info"
                  lowContrast
                  hideCloseButton
                  title="Se recuperó lo que escribiste"
                  subtitle={`Esta atención no se guardó (último cambio: ${formatearFechaHora(new Date(borrador.guardadoEn)).slice(0, 16)}). Revisa y guárdala, o empieza de nuevo.`}
                />
                <Button kind="ghost" size="sm" onClick={descartarBorrador}>
                  Empezar de nuevo
                </Button>
              </div>
            )}
            {errorGeneral && (
              <InlineNotification
                kind="error"
                role="alert"
                lowContrast
                title={errorGeneral.titulo}
                subtitle={errorGeneral.detalle}
                onClose={() => setErrorGeneral(null)}
              />
            )}

            <Etapa indice={0} actual={etapa}>
              {/* Tipo de atención */}
              <RadioButtonGroup
                legendText="Tipo de atención"
                name="tipoAtencion"
                valueSelected={tipoAtencion}
                onChange={(valor) =>
                  setValue('tipoAtencion', valor as 'primera' | 'subsecuente', opciones)
                }
              >
                <RadioButton id="tipo-primera" labelText="Primera" value="primera" />
                <RadioButton
                  id="tipo-subsecuente"
                  labelText="Subsecuente"
                  value="subsecuente"
                  disabled={!caso}
                />
              </RadioButtonGroup>
              <InlineNotification
                kind="info"
                lowContrast
                hideCloseButton
                title="Caso"
                subtitle={avisoCaso}
              />

              <div className="smo-formulario__fila">
                <TextInput
                  id="atencion-fecha"
                  type="datetime-local"
                  labelText="Fecha y hora"
                  max={horaLocalDeInstante(new Date())}
                  invalid={Boolean(errors.fecha)}
                  invalidText={errors.fecha?.message}
                  {...register('fecha')}
                />
                <Select
                  id="atencion-tipo-evento"
                  labelText="Tipo de evento"
                  invalid={Boolean(errors.tipoEvento)}
                  invalidText={errors.tipoEvento?.message}
                  {...register('tipoEvento')}
                >
                  {TIPOS_EVENTO.map((t) => (
                    <SelectItem key={t} value={t} text={NOMBRES_TIPO_EVENTO[t]} />
                  ))}
                </Select>
              </div>

              <TextInput
                id="atencion-motivo"
                labelText="Motivo"
                invalid={Boolean(errors.motivo)}
                invalidText={errors.motivo?.message}
                {...register('motivo')}
              />
              <TextArea
                id="atencion-enfermedad"
                labelText="Enfermedad actual"
                rows={3}
                invalid={Boolean(errors.enfermedadActual)}
                invalidText={errors.enfermedadActual?.message}
                {...register('enfermedadActual')}
              />

              {/* Signos vitales */}
              <Accordion>
                <AccordionItem title="Signos vitales (opcional)">
                  <div className="smo-formulario__signos">
                    {CAMPOS_SIGNOS.map(({ nombre, etiqueta }) => (
                      <TextInput
                        key={nombre}
                        id={`signo-${nombre}`}
                        labelText={etiqueta}
                        inputMode="decimal"
                        invalid={Boolean(errors.signosVitales?.[nombre])}
                        invalidText={errors.signosVitales?.[nombre]?.message}
                        {...register(`signosVitales.${nombre}`)}
                      />
                    ))}
                  </div>
                  {alertasSignos.length > 0 && (
                    <InlineNotification
                      kind="warning"
                      lowContrast
                      hideCloseButton
                      title="Valores fuera de lo normal"
                      subtitle={alertasSignos.map((a) => a.mensaje).join(' · ')}
                    />
                  )}
                </AccordionItem>
              </Accordion>
            </Etapa>

            <Etapa indice={1} actual={etapa}>
              <FormGroup legendText="Examen físico" className="smo-formulario__seccion">
                <Stack gap={5}>
                  <TextArea
                    id="atencion-examen"
                    labelText="Hallazgos generales (opcional)"
                    rows={2}
                    value={examenGeneral}
                    onChange={(e) => setExamenGeneral(e.target.value)}
                    invalid={Boolean(errors.examenFisico)}
                    invalidText={errors.examenFisico?.message}
                  />
                  <SiluetaCuerpo valor={novedades} onCambiar={setNovedades} />
                </Stack>
              </FormGroup>
            </Etapa>

            <Etapa indice={2} actual={etapa}>
              {/* Diagnóstico */}
              <BuscadorCie10
                id="atencion-cie10"
                titulo="Diagnóstico principal (CIE-10)"
                ayuda="Abre o continúa el caso. Escribe el código o el diagnóstico."
                elegido={cie10}
                onElegir={(elegido) => {
                  setCie10(elegido);
                  setValue('idCie10', elegido?.codigo ?? '', opciones);
                }}
                error={errors.idCie10?.message}
              />
              {adicionales.map((adicional, indice) => (
                <div key={indice} className="smo-diagnostico-adicional">
                  <BuscadorCie10
                    id={`atencion-cie10-adicional-${indice}`}
                    titulo={`Diagnóstico adicional ${indice + 1} (CIE-10)`}
                    elegido={adicional}
                    onElegir={(elegido) =>
                      cambiarAdicionales(adicionales.map((c, i) => (i === indice ? elegido : c)))
                    }
                    error={errors.diagnosticosAdicionales?.[indice]?.message}
                  />
                  <Button
                    kind="ghost"
                    size="md"
                    hasIconOnly
                    renderIcon={TrashCan}
                    iconDescription={`Quitar diagnóstico adicional ${indice + 1}`}
                    tooltipPosition="left"
                    onClick={() => cambiarAdicionales(adicionales.filter((_, i) => i !== indice))}
                  />
                </div>
              ))}
              <div>
                <Button
                  kind="tertiary"
                  size="sm"
                  renderIcon={Add}
                  disabled={adicionales.length >= MAX_DIAGNOSTICOS_ADICIONALES}
                  onClick={() => cambiarAdicionales([...adicionales, null])}
                >
                  Agregar diagnóstico
                </Button>
                {adicionales.length >= MAX_DIAGNOSTICOS_ADICIONALES && (
                  <p className="smo-ayuda">
                    Máximo {MAX_DIAGNOSTICOS_ADICIONALES} diagnósticos adicionales.
                  </p>
                )}
              </div>
              {sugerirSubsecuente && (
                <div className="smo-sugerencia">
                  <InlineNotification
                    kind="info"
                    lowContrast
                    hideCloseButton
                    title="Sugerencia"
                    subtitle={`${caso.cie10.codigo} coincide con el caso abierto: se sugiere «Subsecuente».`}
                  />
                  <Button
                    kind="tertiary"
                    size="sm"
                    onClick={() => setValue('tipoAtencion', 'subsecuente', opciones)}
                  >
                    Cambiar a Subsecuente
                  </Button>
                </div>
              )}

              {preguntaTrabajo && (
                <RadioButtonGroup
                  legendText="¿Ocurrió en el trabajo?"
                  name="ocurrioEnTrabajo"
                  valueSelected={ocurrio === true ? 'si' : ocurrio === false ? 'no' : ''}
                  onChange={(valor) => setValue('ocurrioEnTrabajo', valor === 'si', opciones)}
                  invalid={Boolean(errors.ocurrioEnTrabajo)}
                  invalidText={errors.ocurrioEnTrabajo?.message}
                >
                  <RadioButton id="trabajo-si" labelText="Sí" value="si" />
                  <RadioButton id="trabajo-no" labelText="No" value="no" />
                </RadioButtonGroup>
              )}
              <TextArea
                id="atencion-observaciones"
                labelText="Observaciones"
                rows={2}
                {...register('observaciones')}
              />
            </Etapa>

            <Etapa indice={3} actual={etapa}>
              {/* Receta */}
              <FormGroup legendText="Receta" className="smo-formulario__seccion">
                <Stack gap={5}>
                  {filas.fields.map((fila, indice) => (
                    <FilaMedicamento
                      key={fila.id}
                      indice={indice}
                      texto={String(filasReceta?.[indice]?.medicamento ?? '')}
                      register={register}
                      errores={errors}
                      onGrupo={(grupo) => cambiarGrupo(fila.id, grupo)}
                      onQuitar={() => filas.remove(indice)}
                    />
                  ))}
                  <div>
                    <Button
                      kind="tertiary"
                      size="sm"
                      renderIcon={Add}
                      title="Alt+M"
                      onClick={agregarMedicamento}
                    >
                      Agregar medicamento
                    </Button>
                  </div>

                  {alertasAlergia.length > 0 && (
                    <div className="smo-alerta-alergia">
                      <InlineNotification
                        kind="error"
                        role="alert"
                        lowContrast
                        hideCloseButton
                        title="Alerta de alergia"
                        subtitle={`El paciente tiene alergias registradas: ${paciente.alergias}. Coincide con: ${alertasAlergia
                          .map(
                            (a) =>
                              `${a.medicamento} (${a.por === 'grupo' ? 'grupo farmacológico' : 'nombre'})`,
                          )
                          .join(', ')}.`}
                      />
                      <Checkbox
                        id="recetar-de-todos-modos"
                        labelText="Recetar de todos modos"
                        checked={Boolean(recetarDeTodosModos)}
                        onChange={(_evento, { checked }) => {
                          setValue('receta.recetarDeTodosModos', checked);
                          if (checked) clearErrors('receta.recetarDeTodosModos');
                        }}
                        invalid={Boolean(errors.receta?.recetarDeTodosModos)}
                        invalidText={errors.receta?.recetarDeTodosModos?.message}
                      />
                    </div>
                  )}

                  <TextArea
                    id="receta-recomendaciones"
                    labelText="Recomendaciones"
                    rows={2}
                    invalid={Boolean(errors.receta?.recomendaciones)}
                    invalidText={errors.receta?.recomendaciones?.message}
                    {...register('receta.recomendaciones')}
                  />
                  <TextArea
                    id="receta-signos-alarma"
                    labelText="Signos de alarma"
                    rows={2}
                    {...register('receta.signosAlarma')}
                  />
                  <TextArea
                    id="atencion-tratamiento"
                    labelText="Tratamiento"
                    helperText={
                      tratamientoEditado
                        ? 'Editado a mano: ya no se actualiza con la receta.'
                        : 'Se llena solo con los medicamentos y las recomendaciones; puedes corregirlo.'
                    }
                    rows={3}
                    invalid={Boolean(errors.tratamiento)}
                    invalidText={errors.tratamiento?.message}
                    {...register('tratamiento', {
                      onChange: (e: ChangeEvent<HTMLTextAreaElement>) =>
                        setTratamientoEditado(
                          e.target.value !== '' && e.target.value !== tratamientoSugerido,
                        ),
                    })}
                  />
                </Stack>
              </FormGroup>
            </Etapa>

            <Etapa indice={4} actual={etapa}>
              {/* Certificado de reposo */}
              <FormGroup legendText="Certificado de reposo" className="smo-formulario__seccion">
                <Checkbox
                  id="con-certificado"
                  labelText="Emitir certificado de reposo"
                  checked={conCertificado}
                  onChange={(_evento, { checked }) => alternarCertificado(checked)}
                />
                {conCertificado && (
                  <div className="smo-formulario__fila">
                    <TextInput
                      id="certificado-dias"
                      labelText="Días de reposo"
                      inputMode="numeric"
                      invalid={Boolean(errors.certificado?.dias)}
                      invalidText={errors.certificado?.dias?.message}
                      {...register('certificado.dias')}
                    />
                    <TextInput
                      id="certificado-inicio"
                      type="date"
                      labelText="Fecha de inicio"
                      invalid={Boolean(errors.certificado?.fechaInicio)}
                      invalidText={errors.certificado?.fechaInicio?.message}
                      {...register('certificado.fechaInicio')}
                    />
                    <p className="smo-formulario__calculado" aria-live="polite">
                      Fecha de fin: <strong>{fechaFin ? formatearDia(fechaFin) : '—'}</strong>
                    </p>
                  </div>
                )}
              </FormGroup>

              <TextInput
                id="atencion-proxima-cita"
                type="date"
                labelText="Próxima cita (opcional)"
                invalid={Boolean(errors.proximaCita)}
                invalidText={errors.proximaCita?.message}
                {...register('proximaCita')}
              />
            </Etapa>
          </Stack>
        </form>
      </ModalBody>
      <ModalFooter className="smo-modal__pie smo-modal__pie--etapas">
        <p className="smo-etapas__atajos">
          <kbd>Alt</kbd>+<kbd>1</kbd>…<kbd>5</kbd> etapas · <kbd>Alt</kbd>+<kbd>M</kbd> medicamento
          · <kbd>Ctrl</kbd>+<kbd>Enter</kbd> guardar
        </p>
        <Button kind="secondary" onClick={pedirCancelar}>
          Cancelar
        </Button>
        <Button kind="tertiary" disabled={etapa === 0} onClick={() => irA(etapa - 1)}>
          Anterior
        </Button>
        {etapa < ETAPAS.length - 1 && (
          <Button {...ancla('atenciones.siguiente')} kind="tertiary" onClick={() => irA(etapa + 1)}>
            Siguiente
          </Button>
        )}
        <Button
          {...ancla('atenciones.guardar')}
          kind="primary"
          type="submit"
          form={FORMULARIO}
          disabled={isSubmitting}
        >
          {isSubmitting ? <InlineLoading description="Guardando…" /> : 'Guardar atención'}
        </Button>
      </ModalFooter>

      {confirmacion && (
        <div
          className="smo-confirmacion"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirmacion-titulo"
          aria-describedby="confirmacion-texto"
        >
          <div className="smo-confirmacion__caja">
            <h3 id="confirmacion-titulo">
              {confirmacion === 'cancelar'
                ? '¿Descartar esta atención?'
                : '¿Cerrar la atención sin guardarla?'}
            </h3>
            <p id="confirmacion-texto">
              {confirmacion === 'cancelar'
                ? 'Se perderá todo lo que escribiste para este paciente.'
                : 'Puedes continuar después: lo escrito queda en este equipo hasta por 24 horas. O descártalo.'}
            </p>
            <div className="smo-confirmacion__botones">
              <Button
                id="confirmacion-seguir"
                kind="secondary"
                onClick={() => setConfirmacion(null)}
              >
                Seguir editando
              </Button>
              <Button kind="danger" onClick={descartar}>
                Descartar
              </Button>
              {confirmacion === 'cerrar' && (
                <Button kind="primary" onClick={continuarDespues}>
                  Cerrar y continuar después
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </ComposedModal>
  );
}
