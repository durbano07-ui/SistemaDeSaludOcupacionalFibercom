import { Add, Edit, Link, TrashCan } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  IconButton,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Select,
  SelectItem,
  Tag,
  TextInput,
} from '@carbon/react';
import {
  type EstadoPlan,
  type FormularioItemPlan,
  type ItemPlan,
  NOMBRES_ESTADO_PLAN,
  NOMBRES_MES,
  nuevoItemPlanSchema,
  type PlanAnual,
  textoHoras,
} from '@smo/shared';
import { useState } from 'react';

import { Grafico } from '../componentes/graficos/Grafico';
import { TarjetaIndicador } from '../componentes/TarjetaIndicador';
import { ErrorApi } from '../lib/api';
import {
  useEliminarPlan,
  useGuardarPlan,
  usePlanCapacitaciones,
} from '../lib/consultas-capacitaciones';
import { formatearDia } from '../lib/fecha';
import { useFormulario } from '../lib/formulario';
import { CargandoReporte } from '../reportes/comunes';
import { textoPorcentaje } from '../reportes/formatos';
import { ConfirmarCierre } from './ConfirmarCierre';
import { EstadoError } from './EstadoError';
import { mensajeDeError } from './formulario-capacitacion';
import { Exportar, Seccion, Tabla } from './ReporteComun';

type Capacitacion = PlanAnual['noPlanificadas'][number];

const COLOR_ESTADO: Record<EstadoPlan, 'green' | 'blue' | 'gray' | 'red'> = {
  ejecutada: 'green',
  programada: 'blue',
  pendiente: 'gray',
  atrasada: 'red',
};

const horas = (valor: number) => valor.toLocaleString('es-EC', { maximumFractionDigits: 1 });
const conFecha = (c: Capacitacion) => `${c.tema} (${formatearDia(c.fecha)})`;

/** Lo que se abre: un punto nuevo (quizá desde una capacitación ya hecha) o uno a editar. */
type Edicion = { item: ItemPlan } | { desde?: Capacitacion };

function ModalItemPlan({
  anio,
  edicion,
  disponibles,
  onCerrar,
}: {
  anio: number;
  edicion: Edicion;
  /** Capacitaciones del año que todavía no cumplen ningún punto del plan. */
  disponibles: Capacitacion[];
  onCerrar: () => void;
}) {
  const item = 'item' in edicion ? edicion.item : null;
  const desde = 'desde' in edicion ? edicion.desde : undefined;
  const opciones = item?.capacitacion ? [item.capacitacion, ...disponibles] : disponibles;
  const guardar = useGuardarPlan();
  const [confirmar, setConfirmar] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useFormulario(nuevoItemPlanSchema, {
    defaultValues: {
      anio,
      mes: item?.mes ?? (desde ? Number(desde.fecha.slice(5, 7)) : undefined),
      tema: item?.tema ?? desde?.tema ?? '',
      dirigidoA: item?.dirigidoA ?? '',
      horasPlanificadas:
        item?.horasPlanificadas ?? (desde ? Math.round((desde.minutos / 60) * 10) / 10 : undefined),
      responsable: item?.responsable ?? '',
      idCapacitacion: item?.capacitacion?.id ?? desde?.id ?? null,
    } satisfies Partial<FormularioItemPlan>,
  });

  const enviar = handleSubmit(async (datos) => {
    try {
      await guardar.mutateAsync({ id: item?.id, ...datos });
      onCerrar();
    } catch (error) {
      for (const { campo, mensaje } of error instanceof ErrorApi ? (error.errores ?? []) : []) {
        setError(campo as keyof FormularioItemPlan, { message: mensaje });
      }
    }
  });
  const intentarCerrar = () => (isDirty ? setConfirmar(true) : onCerrar());
  const titulo = item ? 'Editar capacitación planificada' : 'Agregar al plan anual';

  return (
    <>
      <ComposedModal
        open
        size="sm"
        className="smo-modal"
        aria-label={titulo}
        preventCloseOnClickOutside
        onClose={() => {
          intentarCerrar();
          return false;
        }}
      >
        <form onSubmit={(e) => void enviar(e)} noValidate>
          <ModalHeader label={`Plan ${anio}`} title={titulo} closeModal={intentarCerrar} />
          <ModalBody className="smo-formulario">
            {guardar.isError && !(guardar.error instanceof ErrorApi && guardar.error.errores) && (
              <InlineNotification
                kind="error"
                lowContrast
                hideCloseButton
                title="No se guardó"
                subtitle={mensajeDeError(guardar.error)}
              />
            )}
            <div className="smo-formulario__fila">
              <Select
                id="plan-mes"
                labelText="Mes"
                invalid={!!errors.mes}
                invalidText={errors.mes?.message}
                {...register('mes')}
              >
                <SelectItem value="" text="Elige el mes" />
                {NOMBRES_MES.map((m, i) => (
                  <SelectItem key={m} value={i + 1} text={m} />
                ))}
              </Select>
              <TextInput
                id="plan-horas"
                labelText="Horas planificadas"
                type="number"
                inputMode="decimal"
                min={0.5}
                step={0.5}
                invalid={!!errors.horasPlanificadas}
                invalidText={errors.horasPlanificadas?.message}
                {...register('horasPlanificadas')}
              />
            </div>
            <TextInput
              id="plan-tema"
              labelText="Tema"
              maxLength={200}
              invalid={!!errors.tema}
              invalidText={errors.tema?.message}
              {...register('tema')}
            />
            <TextInput
              id="plan-dirigido"
              labelText="Dirigido a (opcional)"
              placeholder="Cargos, bases o grupos"
              maxLength={200}
              invalid={!!errors.dirigidoA}
              invalidText={errors.dirigidoA?.message}
              {...register('dirigidoA')}
            />
            <TextInput
              id="plan-responsable"
              labelText="Responsable (opcional)"
              maxLength={150}
              invalid={!!errors.responsable}
              invalidText={errors.responsable?.message}
              {...register('responsable')}
            />
            <Select
              id="plan-capacitacion"
              labelText="Capacitación con que se cumple"
              helperText={
                opciones.length
                  ? 'Elige la capacitación ya registrada que cumple este punto del plan.'
                  : `No hay capacitaciones de ${anio} sin enlazar.`
              }
              invalid={!!errors.idCapacitacion}
              invalidText={errors.idCapacitacion?.message}
              {...register('idCapacitacion', {
                setValueAs: (v) => (v === '' || v === null ? null : Number(v)),
              })}
            >
              <SelectItem value="" text="Todavía no se ejecuta" />
              {opciones.map((c) => (
                <SelectItem key={c.id} value={c.id} text={conFecha(c)} />
              ))}
            </Select>
          </ModalBody>
          <ModalFooter className="smo-modal__pie">
            <Button kind="secondary" disabled={guardar.isPending} onClick={intentarCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={guardar.isPending}>
              {guardar.isPending ? 'Guardando…' : 'Guardar'}
            </Button>
          </ModalFooter>
        </form>
      </ComposedModal>
      {confirmar && (
        <ConfirmarCierre
          titulo="¿Guardar los cambios?"
          texto="Hiciste cambios en la capacitación planificada. Si los descartas, se perderán."
          textoGuardar="Guardar"
          onSeguir={() => setConfirmar(false)}
          onDescartar={onCerrar}
          onGuardar={() => {
            setConfirmar(false);
            void enviar();
          }}
        />
      )}
    </>
  );
}

function ModalQuitar({ item, onCerrar }: { item: ItemPlan; onCerrar: () => void }) {
  const eliminar = useEliminarPlan();
  return (
    <ComposedModal
      open
      size="xs"
      className="smo-modal smo-confirmar"
      aria-label="Quitar del plan"
      onClose={onCerrar}
    >
      <ModalHeader title="¿Quitar del plan?" closeModal={onCerrar} />
      <ModalBody>
        <p>
          Se quita <strong>{item.tema}</strong> ({NOMBRES_MES[item.mes - 1]}) del plan.
          {item.capacitacion && ' La capacitación ejecutada no se elimina.'}
        </p>
        {eliminar.isError && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se quitó"
            subtitle={mensajeDeError(eliminar.error)}
          />
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button
          kind="secondary"
          data-modal-primary-focus
          disabled={eliminar.isPending}
          onClick={onCerrar}
        >
          Cancelar
        </Button>
        <Button
          kind="danger"
          disabled={eliminar.isPending}
          onClick={() => eliminar.mutate(item.id, { onSuccess: onCerrar })}
        >
          Quitar
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}

/** Plan anual: lo planificado por mes, su cumplimiento y las capacitaciones fuera del plan. */
export function PlanCapacitaciones({ anio }: { anio: number }) {
  const consulta = usePlanCapacitaciones(anio);
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [quitar, setQuitar] = useState<ItemPlan | null>(null);

  if (consulta.isPending) return <CargandoReporte columnas={5} />;
  if (consulta.isError) {
    return (
      <EstadoError
        titulo="No se pudo cargar el plan"
        reintentando={consulta.isFetching}
        onReintentar={() => void consulta.refetch()}
      />
    );
  }
  const d = consulta.data;
  const t = d.totales;
  const series = (m: PlanAnual['meses'][number]) => {
    const clave = NOMBRES_MES[m.mes - 1]!.slice(0, 3);
    return [
      { grupo: 'Ejecutadas', clave, valor: m.ejecutadas },
      { grupo: 'Sin ejecutar', clave, valor: m.planificadas - m.ejecutadas },
    ];
  };

  return (
    <>
      <Exportar key={anio} ruta="plan" anio={anio} formatos={t.planificadas > 0 ? undefined : []}>
        <Button size="md" renderIcon={Add} onClick={() => setEdicion({})}>
          Agregar al plan
        </Button>
      </Exportar>
      {t.planificadas === 0 ? (
        <p className="smo-vacio">
          Todavía no hay capacitaciones planificadas para {anio}. Usa «Agregar al plan» para armar
          el plan del año.
        </p>
      ) : (
        <>
          <div className="smo-indicadores">
            <TarjetaIndicador
              titulo="Planificadas"
              valor={String(t.planificadas)}
              detalle={`${t.programadas} programadas · ${t.pendientes} pendientes`}
              cargando={false}
            />
            <TarjetaIndicador
              titulo="Ejecutadas"
              valor={String(t.ejecutadas)}
              detalle={`${textoPorcentaje(t.porcentaje)} de cumplimiento`}
              cargando={false}
            />
            <TarjetaIndicador
              titulo="Atrasadas"
              valor={String(t.atrasadas)}
              detalle="su mes ya pasó sin ejecutarse"
              cargando={false}
            />
            <TarjetaIndicador
              titulo="Horas ejecutadas"
              valor={horas(t.horasEjecutadas)}
              detalle={`de ${horas(t.horasPlanificadas)} planificadas`}
              cargando={false}
            />
          </div>
          <div className="smo-graficos">
            <Grafico
              titulo="Planificadas por mes"
              tipo="barras-apiladas"
              ejeValores="Capacitaciones"
              datos={d.meses.flatMap(series)}
              tabla={{
                encabezados: ['Mes', 'Planificadas', 'Ejecutadas', '% de cumplimiento'],
                filas: d.meses.map((m) => [
                  NOMBRES_MES[m.mes - 1]!,
                  m.planificadas,
                  m.ejecutadas,
                  textoPorcentaje(m.porcentaje),
                ]),
              }}
            />
          </div>
          <Seccion titulo="Avance por mes" />
          <Tabla
            nombre={`Avance del plan por mes en ${anio}`}
            encabezados={[
              'Mes',
              'Planificadas',
              'Ejecutadas',
              '% de cumplimiento',
              'Horas plan.',
              'Horas ejec.',
            ]}
            numericas={1}
            filas={d.meses
              .filter((m) => m.planificadas > 0)
              .map((m) => ({
                id: m.mes,
                celdas: [
                  NOMBRES_MES[m.mes - 1]!,
                  m.planificadas,
                  m.ejecutadas,
                  textoPorcentaje(m.porcentaje),
                  horas(m.horasPlanificadas),
                  horas(m.horasEjecutadas),
                ],
              }))}
            total={[
              'Total',
              t.planificadas,
              t.ejecutadas,
              textoPorcentaje(t.porcentaje),
              horas(t.horasPlanificadas),
              horas(t.horasEjecutadas),
            ]}
          />
          <Seccion titulo={`Plan de ${anio}`} />
          <Tabla
            nombre={`Capacitaciones planificadas en ${anio}`}
            encabezados={[
              'Mes',
              'Tema',
              'Dirigido a',
              'Responsable',
              'Horas',
              'Estado',
              'Ejecutada con',
              'Acciones',
            ]}
            numericas={99}
            larga
            filas={d.items.map((i) => ({
              id: i.id,
              celdas: [
                NOMBRES_MES[i.mes - 1]!,
                i.tema,
                i.dirigidoA ?? '—',
                i.responsable ?? '—',
                horas(i.horasPlanificadas),
                <Tag key="estado" size="sm" type={COLOR_ESTADO[i.estado]}>
                  {NOMBRES_ESTADO_PLAN[i.estado]}
                </Tag>,
                i.capacitacion ? conFecha(i.capacitacion) : '—',
                <span key="acciones" className="smo-plan__acciones">
                  <IconButton
                    kind="ghost"
                    size="sm"
                    label={`Editar ${i.tema}`}
                    onClick={() => setEdicion({ item: i })}
                  >
                    <Edit />
                  </IconButton>
                  <IconButton
                    kind="ghost"
                    size="sm"
                    label={`Quitar ${i.tema} del plan`}
                    onClick={() => setQuitar(i)}
                  >
                    <TrashCan />
                  </IconButton>
                </span>,
              ],
            }))}
          />
        </>
      )}
      {d.noPlanificadas.length > 0 && (
        <>
          <Seccion titulo="Ejecutadas fuera del plan" />
          <p className="smo-ayuda">
            Capacitaciones de {anio} que no cumplen ningún punto del plan. Agrégalas para que
            cuenten en el cumplimiento.
          </p>
          <Tabla
            nombre={`Capacitaciones de ${anio} fuera del plan`}
            encabezados={['Fecha', 'Tema', 'Duración', 'Acciones']}
            numericas={99}
            filas={d.noPlanificadas.map((c) => ({
              id: c.id,
              celdas: [
                formatearDia(c.fecha),
                c.tema,
                textoHoras(c.minutos),
                <Button
                  key="agregar"
                  kind="ghost"
                  size="sm"
                  renderIcon={Link}
                  onClick={() => setEdicion({ desde: c })}
                >
                  Agregar al plan
                </Button>,
              ],
            }))}
          />
        </>
      )}
      {edicion && (
        <ModalItemPlan
          anio={anio}
          edicion={edicion}
          disponibles={d.noPlanificadas}
          onCerrar={() => setEdicion(null)}
        />
      )}
      {quitar && <ModalQuitar item={quitar} onCerrar={() => setQuitar(null)} />}
    </>
  );
}
