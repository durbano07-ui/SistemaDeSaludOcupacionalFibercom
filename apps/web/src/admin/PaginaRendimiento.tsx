import { Meter } from '@carbon/icons-react';
import {
  ContentSwitcher,
  DataTableSkeleton,
  Heading,
  InlineNotification,
  Search,
  Section,
  SkeletonText,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  Tile,
} from '@carbon/react';
import type { RangoRendimiento, Recursos, RutaRendimiento } from '@smo/shared';
import { useState } from 'react';

import { Grafico } from '../componentes/graficos/Grafico';
import { TarjetaIndicador } from '../componentes/TarjetaIndicador';
import { useRecursos, useRendimiento, useRutasRendimiento } from '../lib/consultas-reportes';
import { dayjs, formatearFechaHora, ZONA_HORARIA } from '../lib/fecha';
import { decimal, duracion, gigabytes, megabytes, porcentaje } from '../lib/formato';

// Rendimiento de la API: cuánto tarda en responder (en total y por ruta), cuántas respuestas
// fallan y qué recursos usa el proceso. Todo se mide en memoria: se reinicia con la API.

/** Desde aquí una ruta se marca como lenta (p95). */
const UMBRAL_LENTA_MS = 1_000;

type Columna = 'peticiones' | 'promedioMs' | 'p95Ms' | 'maxMs' | 'errores4xx' | 'errores5xx';
type Orden = { columna: Columna; direccion: 'ASC' | 'DESC' } | null;

const COLUMNAS: { columna: Columna; titulo: string }[] = [
  { columna: 'peticiones', titulo: 'Peticiones' },
  { columna: 'promedioMs', titulo: 'Promedio (ms)' },
  { columna: 'p95Ms', titulo: 'p95 (ms)' },
  { columna: 'maxMs', titulo: 'Máximo (ms)' },
  { columna: 'errores4xx', titulo: 'Errores 4xx' },
  { columna: 'errores5xx', titulo: 'Errores 5xx' },
];

const nombreRuta = (r: RutaRendimiento) => r.ruta ?? 'Ruta inexistente (404)';

/** Bytes a MB enteros, para los gráficos. */
const aMb = (bytes: number | null) => (bytes === null ? null : Math.round(bytes / 1024 ** 2));

export default function PaginaRendimiento() {
  const [rango, setRango] = useState<RangoRendimiento>('1h');
  const [filtro, setFiltro] = useState('');
  const [orden, setOrden] = useState<Orden>(null);
  const rendimiento = useRendimiento(rango);
  const rutas = useRutasRendimiento(rango);
  const recursos = useRecursos(rango);
  const error = rendimiento.isError || rutas.isError || recursos.isError;

  const periodo = rango === '1h' ? 'la última hora' : 'las últimas 24 horas';
  const hora = (iso: string) =>
    dayjs(iso)
      .tz(ZONA_HORARIA)
      .format(rango === '1h' ? 'HH:mm' : 'DD/MM HH:mm');

  const r = rendimiento.data;
  const errores = r ? r.errores4xx + r.errores5xx : 0;
  const actual = recursos.data?.actual;

  // Rutas: búsqueda por método o ruta y orden por columna (sin orden: el de la API, por
  // tiempo total consumido)
  const termino = filtro.trim().toLowerCase();
  const filtradas = (rutas.data?.rutas ?? []).filter(
    (ruta) => !termino || `${ruta.metodo} ${nombreRuta(ruta)}`.toLowerCase().includes(termino),
  );
  const ordenadas = orden
    ? [...filtradas].sort((a, b) => {
        const diferencia = (a[orden.columna] ?? -1) - (b[orden.columna] ?? -1);
        return orden.direccion === 'ASC' ? diferencia : -diferencia;
      })
    : filtradas;
  // Primer clic: de mayor a menor; el segundo invierte; el tercero vuelve al orden original
  const ordenarPor = (columna: Columna) =>
    setOrden((actualOrden) =>
      actualOrden?.columna !== columna
        ? { columna, direccion: 'DESC' }
        : actualOrden.direccion === 'DESC'
          ? { columna, direccion: 'ASC' }
          : null,
    );

  return (
    <Section as="article" className="smo-admin smo-rendimiento">
      <header className="smo-admin__cabecera">
        <div>
          <Heading className="smo-pagina__titulo">Rendimiento</Heading>
          <p className="smo-admin__descripcion">
            Tiempos de respuesta, errores y recursos de la API. Se actualiza cada 30 segundos.
          </p>
        </div>
        <div className="smo-rendimiento__rango">
          <ContentSwitcher
            size="sm"
            selectedIndex={rango === '1h' ? 0 : 1}
            onChange={({ name }) => setRango(name as RangoRendimiento)}
            aria-label="Periodo"
          >
            <Switch name="1h" text="Última hora" />
            <Switch name="24h" text="Últimas 24 horas" />
          </ContentSwitcher>
        </div>
      </header>

      {error && (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title="No se pudieron cargar todos los datos de rendimiento"
          subtitle="Se reintentará en el próximo refresco."
        />
      )}

      <div className="smo-indicadores smo-admin__resumen">
        <TarjetaIndicador
          titulo="Peticiones"
          valor={r ? decimal(r.peticiones, 0) : '—'}
          detalle={
            r ? `${decimal(r.peticiones / (rango === '1h' ? 60 : 1_440))} por minuto` : periodo
          }
          cargando={rendimiento.isPending}
        />
        <TarjetaIndicador
          titulo="Tiempo de respuesta"
          valor={r && r.promedioMs !== null ? `${decimal(r.promedioMs)} ms` : '—'}
          detalle={r ? `Promedio · p95 ${decimal(r.p95Ms)} ms` : ''}
          cargando={rendimiento.isPending}
        />
        <TarjetaIndicador
          titulo="Respuestas con error"
          valor={r && r.peticiones > 0 ? porcentaje((errores / r.peticiones) * 100) : '—'}
          detalle={
            r
              ? `${decimal(r.errores5xx, 0)} del servidor · ${decimal(r.errores4xx, 0)} del cliente`
              : ''
          }
          cargando={rendimiento.isPending}
        />
        <TarjetaIndicador
          titulo="Memoria de la API"
          valor={megabytes(actual?.memoria.rss)}
          detalle={
            actual
              ? `CPU ${porcentaje(actual.cpuPct)} · encendida hace ${duracion(actual.encendidaS)}`
              : ''
          }
          cargando={recursos.isPending}
        />
      </div>

      {r && (
        <p className="smo-ayuda">
          Datos desde el {formatearFechaHora(r.desde)}: se guardan en memoria y se pierden al
          reiniciar la API.
        </p>
      )}

      <div className="smo-graficos smo-rendimiento__graficos">
        {r && (
          <Grafico
            titulo="Tiempo de respuesta (ms)"
            tipo="linea"
            ejeValores="Milisegundos"
            datos={r.serie.flatMap((p) => [
              { grupo: 'Promedio', clave: p.inicio, valor: p.promedioMs },
              { grupo: 'Percentil 95', clave: p.inicio, valor: p.p95Ms },
            ])}
            tabla={{
              encabezados: ['Hora', 'Peticiones', 'Promedio (ms)', 'p95 (ms)'],
              filas: r.serie
                .filter((p) => p.peticiones > 0)
                .map((p) => [
                  hora(p.inicio),
                  p.peticiones,
                  decimal(p.promedioMs),
                  decimal(p.p95Ms),
                ]),
            }}
          />
        )}
        {r && (
          <Grafico
            titulo="Respuestas con error"
            tipo="barras-apiladas"
            ejeValores="Respuestas"
            datos={r.serie.flatMap((p) => [
              { grupo: 'Del cliente (4xx)', clave: hora(p.inicio), valor: p.errores4xx },
              { grupo: 'Del servidor (5xx)', clave: hora(p.inicio), valor: p.errores5xx },
            ])}
            tabla={{
              encabezados: ['Hora', 'Peticiones', 'Errores 4xx', 'Errores 5xx'],
              filas: r.serie
                .filter((p) => p.errores4xx + p.errores5xx > 0)
                .map((p) => [hora(p.inicio), p.peticiones, p.errores4xx, p.errores5xx]),
            }}
          />
        )}
        {recursos.data && (
          <Grafico
            titulo="Memoria de la API (MB)"
            tipo="linea"
            ejeValores="MB"
            datos={recursos.data.serie.flatMap((p) => [
              { grupo: 'Total del proceso', clave: p.inicio, valor: aMb(p.rss) },
              { grupo: 'Heap de JavaScript', clave: p.inicio, valor: aMb(p.heapUsado) },
            ])}
            tabla={{
              encabezados: ['Hora', 'Total del proceso', 'Heap de JavaScript'],
              filas: recursos.data.serie
                .filter((p) => p.rss !== null)
                .map((p) => [hora(p.inicio), megabytes(p.rss), megabytes(p.heapUsado)]),
            }}
          />
        )}
        {recursos.data && (
          <Grafico
            titulo="CPU de la API (%)"
            tipo="linea"
            ejeValores="% de un núcleo"
            datos={recursos.data.serie.map((p) => ({
              grupo: 'CPU',
              clave: p.inicio,
              valor: p.cpuPct,
            }))}
            tabla={{
              encabezados: ['Hora', 'CPU', 'Event loop p99 (ms)'],
              filas: recursos.data.serie
                .filter((p) => p.cpuPct !== null)
                .map((p) => [hora(p.inicio), porcentaje(p.cpuPct), decimal(p.eventLoopP99Ms)]),
            }}
          />
        )}
      </div>

      <Tile className="smo-contenedor smo-admin__tabla">
        <div>
          <h3 className="smo-grafico__titulo">Rutas de la API</h3>
          <p className="smo-ayuda">
            Ordenadas por el tiempo total que consumieron en {periodo}. Haz clic en una columna para
            ordenar por ella.
          </p>
        </div>
        <Search
          id="buscar-ruta"
          size="lg"
          labelText="Buscar ruta"
          placeholder="Buscar por método o ruta, por ejemplo GET /pacientes"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          closeButtonLabelText="Limpiar búsqueda"
        />
        {rutas.isPending ? (
          <DataTableSkeleton columnCount={7} rowCount={6} showHeader={false} showToolbar={false} />
        ) : ordenadas.length === 0 ? (
          <div className="smo-admin__vacio">
            <Meter size={32} aria-hidden="true" />
            <p>
              {termino
                ? `Ninguna ruta coincide con «${filtro.trim()}».`
                : `Todavía no hay peticiones en ${periodo}.`}
            </p>
          </div>
        ) : (
          <div className="smo-tabla-desplazable">
            <Table size="md" aria-label="Rutas de la API" className="smo-rendimiento__rutas">
              <TableHead>
                <TableRow>
                  <TableHeader>Ruta</TableHeader>
                  {COLUMNAS.map(({ columna, titulo }) => (
                    <TableHeader
                      key={columna}
                      isSortable
                      isSortHeader={orden?.columna === columna}
                      sortDirection={orden?.columna === columna ? orden.direccion : 'NONE'}
                      onClick={() => ordenarPor(columna)}
                    >
                      {titulo}
                    </TableHeader>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {ordenadas.map((ruta) => (
                  <TableRow key={`${ruta.metodo} ${ruta.ruta ?? ''}`}>
                    <TableCell>
                      <span className="smo-rendimiento__ruta">
                        <Tag size="sm" type="cool-gray">
                          {ruta.metodo}
                        </Tag>
                        {ruta.ruta === null ? (
                          <span className="smo-admin__sin-dato">{nombreRuta(ruta)}</span>
                        ) : (
                          <code>{ruta.ruta}</code>
                        )}
                      </span>
                    </TableCell>
                    <TableCell>{decimal(ruta.peticiones, 0)}</TableCell>
                    <TableCell>{decimal(ruta.promedioMs)}</TableCell>
                    <TableCell className="smo-rendimiento__p95">
                      {decimal(ruta.p95Ms)}
                      {(ruta.p95Ms ?? 0) >= UMBRAL_LENTA_MS && (
                        <Tag size="sm" type="red" className="smo-rendimiento__lenta">
                          Lenta
                        </Tag>
                      )}
                    </TableCell>
                    <TableCell>{decimal(ruta.maxMs)}</TableCell>
                    <TableCell>{ruta.errores4xx || '—'}</TableCell>
                    <TableCell
                      className={ruta.errores5xx > 0 ? 'smo-rendimiento__falla' : undefined}
                    >
                      {ruta.errores5xx || '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Tile>

      <ServidorApi recursos={recursos.data} cargando={recursos.isPending} />
    </Section>
  );
}

/** Datos del proceso y del equipo donde corre la API. */
function ServidorApi({ recursos, cargando }: { recursos?: Recursos; cargando: boolean }) {
  const actual = recursos?.actual;
  const usadaSistema = actual ? actual.memoria.sistemaTotal - actual.memoria.sistemaLibre : 0;
  const datos: [string, string][] = actual
    ? [
        ['Encendida hace', duracion(actual.encendidaS)],
        ['Versión de Node.js', actual.versionNode],
        ['CPU del proceso (último minuto)', `${porcentaje(actual.cpuPct)} de un núcleo`],
        ['Núcleos del equipo', String(actual.nucleos)],
        [
          'Carga del sistema (1, 5 y 15 min)',
          actual.cargaSistema.map((c) => decimal(c, 2)).join(' · '),
        ],
        ['Memoria del proceso', megabytes(actual.memoria.rss)],
        [
          'Heap de JavaScript',
          `${megabytes(actual.memoria.heapUsado)} de ${megabytes(actual.memoria.heapTotal)}`,
        ],
        [
          'Memoria del equipo en uso',
          `${gigabytes(usadaSistema)} de ${gigabytes(actual.memoria.sistemaTotal)} (${porcentaje(
            (usadaSistema / actual.memoria.sistemaTotal) * 100,
            0,
          )})`,
        ],
        [
          'Retraso del event loop',
          `p50 ${decimal(actual.eventLoop.p50Ms)} ms · p99 ${decimal(actual.eventLoop.p99Ms)} ms · máximo ${decimal(actual.eventLoop.maxMs)} ms`,
        ],
      ]
    : [];

  return (
    <Tile className="smo-contenedor smo-rendimiento__servidor">
      <h3 className="smo-grafico__titulo">Servidor de la API</h3>
      {cargando ? (
        <SkeletonText paragraph lineCount={5} />
      ) : (
        <dl aria-label="Servidor de la API">
          {datos.map(([termino, valor]) => (
            <div key={termino}>
              <dt>{termino}</dt>
              <dd>{valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </Tile>
  );
}
