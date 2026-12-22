import {
  InlineNotification,
  Search,
  Select,
  SelectItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import {
  type CalificacionesCapacitaciones as Datos,
  promedioGeneral,
  promedioNotas,
  textoNota,
} from '@smo/shared';
import { type ReactNode, useState } from 'react';

import { TarjetaIndicador } from '../componentes/TarjetaIndicador';
import { useCalificacionesCapacitaciones } from '../lib/consultas-capacitaciones';
import { formatearDia } from '../lib/fecha';
import { plural } from '../lib/plural';
import { normalizar } from '../lib/texto';
import { CargandoReporte } from '../reportes/comunes';
import { EstadoError } from './EstadoError';
import { Exportar, Seccion } from './ReporteComun';

type Persona = Datos['personas'][number];
type Capacitacion = Datos['capacitaciones'][number];

const conFecha = (c: Capacitacion) => `${c.tema} (${formatearDia(c.fecha)})`;
const FIJAS = ['Apellidos y nombres', 'Cédula', 'Base'];

/**
 * Tabla de notas: nombre, cédula y base, y luego una columna por nota. Las columnas de promedio van
 * resaltadas. La última fila es el promedio del grupo.
 */
function TablaNotas({
  nombre,
  columnas,
  personas,
  notas,
  vacia,
}: {
  nombre: string;
  columnas: { titulo: ReactNode; clave: string; promedio?: boolean }[];
  personas: Persona[];
  /** Las notas de una persona, en el orden de `columnas`. */
  notas: (p: Persona) => (number | null)[];
  vacia: string;
}) {
  const clase = (promedio?: boolean) =>
    `smo-numero${promedio ? ' smo-calificaciones__promedio' : ''}`;
  const filas = personas.map((p) => ({ p, valores: notas(p) }));
  return (
    <div
      className="smo-tabla-desplazable smo-calificaciones"
      tabIndex={0}
      role="region"
      aria-label={`${nombre}, tabla`}
    >
      <Table size="sm" aria-label={nombre}>
        <TableHead>
          <TableRow>
            {FIJAS.map((t, i) => (
              <TableHeader key={t} className={i === 0 ? 'smo-calificaciones__nombre' : undefined}>
                {t}
              </TableHeader>
            ))}
            {columnas.map((c) => (
              <TableHeader key={c.clave} className={clase(c.promedio)}>
                {c.titulo}
              </TableHeader>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {filas.map(({ p, valores }) => (
            <TableRow key={p.id}>
              <TableCell className="smo-calificaciones__nombre">{p.nombre}</TableCell>
              <TableCell>{p.cedula}</TableCell>
              <TableCell>{p.base}</TableCell>
              {columnas.map((c, i) => (
                <TableCell key={c.clave} className={clase(c.promedio)}>
                  {textoNota(valores[i] ?? null)}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {filas.length === 0 && (
            <TableRow>
              <TableCell colSpan={FIJAS.length + columnas.length}>{vacia}</TableCell>
            </TableRow>
          )}
          {filas.length > 0 && (
            <TableRow className="smo-fila-total">
              <TableCell className="smo-calificaciones__nombre">Promedio del grupo</TableCell>
              <TableCell />
              <TableCell />
              {columnas.map((c, i) => (
                <TableCell key={c.clave} className={clase(c.promedio)}>
                  {textoNota(promedioNotas(filas.map((f) => f.valores[i] ?? null)))}
                </TableCell>
              ))}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * Notas de las evaluaciones y tareas de Moodle, sobre 10: las de una capacitación (se elige cuál) y,
 * al final, el promedio de cada capacitación y el promedio general de cada persona.
 */
export function ReporteCalificaciones({ anio }: { anio: number }) {
  const consulta = useCalificacionesCapacitaciones(anio);
  const [busqueda, setBusqueda] = useState('');
  const [elegida, setElegida] = useState<number | null>(null);

  if (consulta.isPending) return <CargandoReporte columnas={4} />;
  if (consulta.isError) {
    return (
      <EstadoError
        titulo="No se pudieron leer las calificaciones de Moodle"
        reintentando={consulta.isFetching}
        onReintentar={() => void consulta.refetch()}
      />
    );
  }
  const d = consulta.data;
  if (!d.moodle) {
    return <p className="smo-vacio">La conexión con Moodle no está configurada.</p>;
  }

  const texto = normalizar(busqueda.trim());
  const coincide = (p: Persona) =>
    !texto || normalizar(`${p.nombre} ${p.cedula} ${p.base}`).includes(texto);
  // Por defecto, la más reciente
  const capacitacion =
    d.capacitaciones.find((c) => c.id === elegida) ?? d.capacitaciones[d.capacitaciones.length - 1];
  const general = promedioNotas(d.personas.map(promedioGeneral));
  const evaluadas = d.personas.filter((p) => promedioGeneral(p) !== null).length;

  return (
    <>
      {d.avisos.map((a) => (
        <InlineNotification key={a} kind="warning" lowContrast hideCloseButton title={a} />
      ))}
      {!capacitacion ? (
        <p className="smo-vacio">
          Sin calificaciones en {anio}: ninguna capacitación tiene evaluaciones o tareas en Moodle.
        </p>
      ) : (
        <>
          <Exportar key={anio} ruta="calificaciones" anio={anio} formatos={['excel']} />
          <div className="smo-indicadores">
            <TarjetaIndicador
              titulo="Capacitaciones evaluadas"
              valor={String(d.capacitaciones.length)}
              detalle={`con notas en Moodle en ${anio}`}
              cargando={false}
            />
            <TarjetaIndicador
              titulo="Personas con notas"
              valor={String(evaluadas)}
              detalle={`de ${plural(d.personas.length, 'matriculada', 'matriculadas')}`}
              cargando={false}
            />
            <TarjetaIndicador
              titulo="Promedio general"
              valor={textoNota(general)}
              detalle="sobre 10, de todas las capacitaciones"
              cargando={false}
            />
          </div>
          <div className="smo-calificaciones__filtros">
            <Select
              id="calificaciones-capacitacion"
              labelText="Capacitación"
              value={capacitacion.id}
              onChange={(e) => setElegida(Number(e.target.value))}
            >
              {d.capacitaciones.map((c) => (
                <SelectItem key={c.id} value={c.id} text={conFecha(c)} />
              ))}
            </Select>
            <Search
              id="calificaciones-buscar"
              size="md"
              labelText="Buscar persona"
              placeholder="Buscar por nombre, cédula o base"
              closeButtonLabelText="Limpiar búsqueda"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>

          <Seccion titulo={`${capacitacion.tema} · notas sobre 10`} />
          <TablaNotas
            nombre={`Calificaciones de ${capacitacion.tema}`}
            columnas={[
              ...capacitacion.items.map((i) => ({ titulo: i.nombre, clave: `i${i.id}` })),
              { titulo: 'Promedio', clave: 'promedio', promedio: true },
            ]}
            personas={d.personas.filter((p) => p.notas[capacitacion.id] && coincide(p))}
            notas={(p) => {
              const n = p.notas[capacitacion.id]!;
              return [...capacitacion.items.map((i) => n.items[i.id] ?? null), n.promedio];
            }}
            vacia="Nadie coincide con la búsqueda"
          />
          <p className="smo-ayuda smo-calificaciones__nota">
            El promedio es el total del curso que calcula Moodle. «—»: nota que todavía no tiene.
          </p>

          <Seccion titulo={`Promedio general de ${anio}`} />
          <TablaNotas
            nombre={`Promedio general de ${anio}`}
            columnas={[
              ...d.capacitaciones.map((c) => ({
                titulo: (
                  <>
                    {c.tema}
                    <span className="smo-ayuda smo-calificaciones__fecha">
                      {formatearDia(c.fecha)}
                    </span>
                  </>
                ),
                clave: `c${c.id}`,
              })),
              { titulo: 'Promedio general', clave: 'general', promedio: true },
            ]}
            personas={d.personas.filter(coincide)}
            notas={(p) => [
              ...d.capacitaciones.map((c) => p.notas[c.id]?.promedio ?? null),
              promedioGeneral(p),
            ]}
            vacia="Nadie coincide con la búsqueda"
          />
          <p className="smo-ayuda smo-calificaciones__nota">
            Promedio de cada capacitación y, al final, el promedio de todas. «—»: sin nota o no
            matriculado en esa capacitación.
          </p>
        </>
      )}
      {d.sinEvaluaciones.length > 0 && (
        <p className="smo-ayuda">
          Sin evaluaciones ni tareas en Moodle todavía:{' '}
          {d.sinEvaluaciones.map((c) => `${c.tema} (${formatearDia(c.fecha)})`).join(', ')}.
        </p>
      )}
    </>
  );
}
