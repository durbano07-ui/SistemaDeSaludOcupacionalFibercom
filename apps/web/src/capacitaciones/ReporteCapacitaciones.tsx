import { Search, Tab, TabList, TabPanel, TabPanels, Tabs } from '@carbon/react';
import { NOMBRES_MES, type ReporteCapacitaciones as Reporte, textoHoras } from '@smo/shared';
import { useState } from 'react';

import { Grafico } from '../componentes/graficos/Grafico';
import { TarjetaIndicador } from '../componentes/TarjetaIndicador';
import { useReporteCapacitaciones } from '../lib/consultas-capacitaciones';
import { formatearDia } from '../lib/fecha';
import { plural } from '../lib/plural';
import { normalizar } from '../lib/texto';
import { CargandoReporte } from '../reportes/comunes';
import { textoPorcentaje } from '../reportes/formatos';
import { EstadoError } from './EstadoError';
import { PlanCapacitaciones } from './PlanCapacitaciones';
import { ReporteCalificaciones } from './ReporteCalificaciones';
import { Exportar, Seccion, Tabla } from './ReporteComun';

/** Capacitaciones con barra propia en «Más ausencias». */
const MAXIMO_BARRAS = 10;

const horas = (minutos: number) => (minutos ? textoHoras(minutos) : '—');
const mesCorto = (mes: number) => NOMBRES_MES[mes - 1]!.slice(0, 3);
/** Sin la asistencia tomada no son ceros, sino «—». */
const asistencia = (a: { asistieron: number; faltaron: number; porcentaje: number | null }) =>
  a.porcentaje === null
    ? ['—', '—', '—']
    : [a.asistieron, a.faltaron, textoPorcentaje(a.porcentaje)];

function PestanaCapacitaciones({ datos: d }: { datos: Reporte }) {
  const t = d.totales;
  const porMes = (grupo: string, valor: (m: Reporte['meses'][number]) => number) => ({
    datos: d.meses.map((m) => ({ grupo, clave: mesCorto(m.mes), valor: valor(m) })),
    tabla: {
      encabezados: ['Mes', grupo],
      filas: d.meses.map((m) => [NOMBRES_MES[m.mes - 1]!, valor(m)]),
    },
  });
  return (
    <>
      <div className="smo-indicadores">
        <TarjetaIndicador
          titulo="Capacitaciones"
          valor={String(t.capacitaciones)}
          detalle={`en ${d.anio}`}
          cargando={false}
        />
        <TarjetaIndicador
          titulo="Tiempo de capacitación"
          valor={horas(t.minutos)}
          detalle="sumando todas"
          cargando={false}
        />
        <TarjetaIndicador
          titulo="Personal matriculado"
          valor={String(t.personas)}
          detalle={`en ${plural(t.participantes, 'matrícula', 'matrículas')}`}
          cargando={false}
        />
      </div>
      <div className="smo-graficos smo-graficos--con-tabla">
        <Grafico
          titulo="Capacitaciones por mes"
          tipo="barras"
          ejeValores="Capacitaciones"
          {...porMes('Capacitaciones', (m) => m.capacitaciones)}
        />
        <Grafico
          titulo="Participantes por mes"
          tipo="barras"
          ejeValores="Participantes"
          {...porMes('Participantes', (m) => m.participantes)}
        />
      </div>
      <Seccion titulo="Resumen por mes" />
      <Tabla
        nombre={`Capacitaciones por mes en ${d.anio}`}
        encabezados={[
          'Mes',
          'Capacitaciones',
          'Duración total',
          'Participantes',
          '% de asistencia',
        ]}
        numericas={1}
        filas={d.meses.map((m) => ({
          id: m.mes,
          celdas: [
            NOMBRES_MES[m.mes - 1],
            m.capacitaciones,
            horas(m.minutos),
            m.participantes,
            textoPorcentaje(m.porcentaje),
          ],
        }))}
        total={[
          'Total',
          t.capacitaciones,
          horas(t.minutos),
          t.participantes,
          textoPorcentaje(t.porcentaje),
        ]}
      />
      <Seccion titulo="Detalle de las capacitaciones" />
      <Tabla
        nombre={`Capacitaciones de ${d.anio}`}
        encabezados={[
          'Fecha',
          'Tema',
          'Duración',
          'Participantes',
          'Asistieron',
          'Faltaron',
          '% de asistencia',
        ]}
        numericas={2}
        larga
        filas={d.capacitaciones.toReversed().map((c) => ({
          id: c.id,
          celdas: [
            formatearDia(c.fecha),
            c.tema,
            horas(c.minutos),
            c.participantes,
            ...asistencia(c),
          ],
        }))}
      />
    </>
  );
}

function PestanaAsistencia({ datos: d }: { datos: Reporte }) {
  const [busqueda, setBusqueda] = useState('');
  const t = d.totales;
  if (t.porcentaje === null) {
    return (
      <p className="smo-vacio">
        Todavía no se ha tomado la asistencia de ninguna capacitación de {d.anio}.
      </p>
    );
  }
  const termino = normalizar(busqueda.trim());
  const personas = d.personas.filter((p) =>
    normalizar(`${p.nombre} ${p.cedula} ${p.base} ${p.cargo}`).includes(termino),
  );
  const series = (clave: string, a: { asistieron: number; faltaron: number }) => [
    { grupo: 'Asistieron', clave, valor: a.asistieron },
    { grupo: 'Faltaron', clave, valor: a.faltaron },
  ];
  const bases = d.bases.filter((b) => b.porcentaje !== null);
  const conAusencias = d.capacitaciones
    .filter((c) => c.faltaron > 0)
    .sort((a, b) => b.faltaron - a.faltaron)
    .slice(0, MAXIMO_BARRAS);
  const alto = (barras: number) => `${Math.max(220, 80 + barras * 34)}px`;

  return (
    <>
      <div className="smo-indicadores">
        <TarjetaIndicador
          titulo="Asistencia"
          valor={textoPorcentaje(t.porcentaje)}
          detalle={`${t.asistieron} de ${t.asistieron + t.faltaron} registros`}
          cargando={false}
        />
        <TarjetaIndicador
          titulo="Ausencias"
          valor={String(t.faltaron)}
          detalle={`${d.ausencias.filter((a) => a.motivo).length} con motivo anotado`}
          cargando={false}
        />
        <TarjetaIndicador
          titulo="Asistencia tomada"
          valor={`${t.conAsistencia} de ${t.iniciadas}`}
          detalle="capacitaciones ya dictadas"
          cargando={false}
        />
      </div>
      <div className="smo-graficos smo-graficos--con-tabla">
        <Grafico
          titulo="Asistencia por mes"
          tipo="barras-apiladas"
          ejeValores="Personas"
          datos={d.meses.flatMap((m) => series(mesCorto(m.mes), m))}
          tabla={{
            encabezados: ['Mes', 'Asistieron', 'Faltaron', '% de asistencia'],
            filas: d.meses.map((m) => [NOMBRES_MES[m.mes - 1]!, ...asistencia(m)]),
          }}
        />
        <Grafico
          titulo="Asistencia general"
          tipo="dona"
          ejeValores="Registros"
          datos={series('Año', t).map((s) => ({ ...s, clave: s.grupo }))}
          tabla={{
            encabezados: ['Asistieron', 'Faltaron', '% de asistencia'],
            filas: [asistencia(t)],
          }}
        />
        <Grafico
          titulo="% de asistencia por base"
          tipo="barras-horizontales"
          ejeValores="% de asistencia"
          alto={alto(bases.length)}
          // El eje se dibuja de abajo hacia arriba
          datos={bases.toReversed().map((b) => ({
            grupo: '% de asistencia',
            clave: b.nombre,
            valor: b.porcentaje,
          }))}
          tabla={{
            encabezados: ['Base', 'Asistieron', 'Faltaron', '% de asistencia'],
            filas: bases.map((b) => [b.nombre, ...asistencia(b)]),
          }}
        />
        {conAusencias.length > 0 && (
          <Grafico
            titulo="Capacitaciones con más ausencias"
            tipo="barras-horizontales"
            ejeValores="Faltaron"
            alto={alto(conAusencias.length)}
            datos={conAusencias.toReversed().map((c) => ({
              grupo: 'Faltaron',
              // Con la fecha: un mismo tema puede repetirse en el año
              clave: `${formatearDia(c.fecha).slice(0, 5)} ${c.tema}`,
              valor: c.faltaron,
            }))}
            tabla={{
              encabezados: ['Fecha', 'Tema', 'Faltaron'],
              filas: conAusencias.map((c) => [formatearDia(c.fecha), c.tema, c.faltaron]),
            }}
          />
        )}
      </div>

      <Seccion titulo="Asistencia por persona" />
      <Search
        id="reporte-buscar-persona"
        className="smo-reporte-capacitaciones__buscar"
        size="md"
        labelText="Buscar persona"
        placeholder="Buscar por nombre, cédula, base o cargo"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        closeButtonLabelText="Limpiar búsqueda"
      />
      <Tabla
        nombre={`Asistencia por persona en ${d.anio}`}
        encabezados={[
          'Apellidos y nombres',
          'Base',
          'Cargo',
          'Matrículas',
          'Asistió',
          'Faltó',
          '% de asistencia',
          'Horas recibidas',
        ]}
        numericas={3}
        larga
        vacia="Nadie coincide con la búsqueda."
        filas={personas.map((p) => ({
          id: p.id,
          celdas: [p.nombre, p.base, p.cargo, p.capacitaciones, ...asistencia(p), horas(p.minutos)],
        }))}
      />

      <Seccion titulo="Ausencias" />
      <Tabla
        nombre={`Ausencias en ${d.anio}`}
        encabezados={['Fecha', 'Tema', 'Apellidos y nombres', 'Base', 'Motivo']}
        numericas={5}
        larga
        vacia="Sin ausencias registradas."
        filas={d.ausencias.toReversed().map((a) => ({
          id: `${a.idCapacitacion}-${a.idPersona}`,
          celdas: [formatearDia(a.fecha), a.tema, a.nombre, a.base, a.motivo ?? '—'],
        }))}
      />
    </>
  );
}

/** Capacitaciones y asistencia del año: comparten los datos y la descarga. */
function ReporteAnual({
  anio,
  pestana,
}: {
  anio: number;
  pestana: 'capacitaciones' | 'asistencia';
}) {
  const consulta = useReporteCapacitaciones(anio);
  if (consulta.isPending) return <CargandoReporte columnas={5} />;
  if (consulta.isError) {
    return (
      <EstadoError
        titulo="No se pudo cargar el reporte"
        reintentando={consulta.isFetching}
        onReintentar={() => void consulta.refetch()}
      />
    );
  }
  if (consulta.data.totales.capacitaciones === 0) {
    return <p className="smo-vacio">Sin capacitaciones en {anio}</p>;
  }
  return (
    <>
      <Exportar key={anio} ruta="reporte" anio={anio} />
      {pestana === 'capacitaciones' ? (
        <PestanaCapacitaciones datos={consulta.data} />
      ) : (
        <PestanaAsistencia datos={consulta.data} />
      )}
    </>
  );
}

/** Reportes del año: capacitaciones, asistencia, calificaciones de Moodle y plan anual. */
export function ReporteCapacitaciones({ anio }: { anio: number }) {
  const [pestana, setPestana] = useState(0);
  return (
    <Tabs selectedIndex={pestana} onChange={({ selectedIndex }) => setPestana(selectedIndex)}>
      <TabList aria-label="Reportes de capacitaciones" contained={false}>
        <Tab>Capacitaciones</Tab>
        <Tab>Asistencia</Tab>
        <Tab>Calificaciones</Tab>
        <Tab>Plan anual</Tab>
      </TabList>
      <TabPanels>
        {/* Solo la abierta: un gráfico oculto se dibujaría sin tamaño */}
        <TabPanel>
          {pestana === 0 && <ReporteAnual anio={anio} pestana="capacitaciones" />}
        </TabPanel>
        <TabPanel>{pestana === 1 && <ReporteAnual anio={anio} pestana="asistencia" />}</TabPanel>
        <TabPanel>{pestana === 2 && <ReporteCalificaciones anio={anio} />}</TabPanel>
        <TabPanel>{pestana === 3 && <PlanCapacitaciones anio={anio} />}</TabPanel>
      </TabPanels>
    </Tabs>
  );
}
