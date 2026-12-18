import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@carbon/react';
import { type Morbilidad, porcentajeDe } from '@smo/shared';

import { Grafico } from '../componentes/graficos/Grafico';
import { type FiltrosAplicados, useMorbilidad } from '../lib/consultas-reportes';
import { EstadoReporte } from './comunes';
import { textoPorcentaje } from './formatos';

/** Diagnósticos con barra propia y porciones de la dona; el resto se agrupa en «Otros». */
const MAXIMO_BARRAS = 10;
const MAXIMO_PORCIONES = 5;

function GraficosMorbilidad({ datos }: { datos: Morbilidad }) {
  const barras = datos.filas.slice(0, MAXIMO_BARRAS);
  const porciones = datos.filas.slice(0, MAXIMO_PORCIONES);
  // Sobre el total real: también cuenta los diagnósticos que no entran en el ranking
  const otros = datos.totalPrimeras - porciones.reduce((s, f) => s + f.casos, 0);
  const partes = [
    ...porciones.map((f) => ({ grupo: f.codigo, nombre: f.descripcion, valor: f.casos })),
    ...(otros > 0 ? [{ grupo: 'Otros', nombre: 'Otros diagnósticos', valor: otros }] : []),
  ];

  return (
    <div className="smo-graficos smo-graficos--con-tabla">
      <Grafico
        titulo={
          datos.filas.length > MAXIMO_BARRAS
            ? `Casos por diagnóstico (los ${MAXIMO_BARRAS} más frecuentes)`
            : 'Casos por diagnóstico'
        }
        tipo="barras-horizontales"
        ejeValores="Casos"
        alto={`${Math.max(220, 80 + barras.length * 34)}px`}
        // El eje se dibuja de abajo hacia arriba: invertido, el más frecuente queda arriba
        datos={barras.toReversed().map((f) => ({
          grupo: 'Casos',
          clave: `${f.codigo} ${f.descripcion}`,
          valor: f.casos,
        }))}
        tabla={{
          encabezados: ['Código', 'Descripción', 'Casos'],
          filas: barras.map((f) => [f.codigo, f.descripcion, f.casos]),
        }}
      />
      <Grafico
        titulo="Distribución de los casos"
        tipo="dona"
        ejeValores="Casos"
        datos={partes.map((p) => ({ grupo: p.grupo, clave: p.grupo, valor: p.valor }))}
        tabla={{
          encabezados: ['Código', 'Descripción', 'Casos', '% del total'],
          filas: partes.map((p) => [
            p.grupo,
            p.nombre,
            p.valor,
            textoPorcentaje(porcentajeDe(p.valor, datos.totalPrimeras)),
          ]),
        }}
      />
    </div>
  );
}

/** Morbilidad CIE-10: gráficos y ranking (solo atenciones primeras) con barra horizontal de %. */
export function PestanaMorbilidad({ filtros }: { filtros: FiltrosAplicados }) {
  const consulta = useMorbilidad(filtros);
  const datos = consulta.data;

  return (
    <section aria-label="Morbilidad CIE-10">
      <h2 className="smo-reporte__titulo">
        Estadísticas y morbilidad CIE-10 · {datos?.periodo ?? filtros.anio}
      </h2>
      <p className="smo-ayuda">
        Cuenta solo las atenciones primeras (cada caso una vez), por diagnóstico principal.
      </p>
      <EstadoReporte
        cargando={consulta.isPending}
        error={consulta.isError}
        vacio={!datos || datos.totalPrimeras === 0}
        onReintentar={() => void consulta.refetch()}
        columnas={5}
      >
        {datos && (
          <>
            <GraficosMorbilidad datos={datos} />
            <div className="smo-tabla-desplazable">
              <Table size="sm" aria-label="Ranking de morbilidad CIE-10">
                <TableHead>
                  <TableRow>
                    {['N°', 'Código', 'Descripción', 'Total casos', '% del total'].map((e) => (
                      <TableHeader key={e}>{e}</TableHeader>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {datos.filas.map((f, i) => (
                    <TableRow key={f.codigo}>
                      <TableCell className="smo-numero">{i + 1}</TableCell>
                      <TableCell>
                        <strong>{f.codigo}</strong>
                      </TableCell>
                      <TableCell>{f.descripcion}</TableCell>
                      <TableCell className="smo-numero">{f.casos}</TableCell>
                      <TableCell>
                        <div className="smo-barra-porcentaje">
                          <span className="smo-barra-porcentaje__pista" aria-hidden="true">
                            <span
                              className="smo-barra-porcentaje__relleno"
                              style={{ inlineSize: `${f.porcentaje ?? 0}%` }}
                            />
                          </span>
                          <span className="smo-barra-porcentaje__texto">
                            {textoPorcentaje(f.porcentaje)}
                          </span>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="smo-fila-total">
                    <TableCell />
                    <TableCell />
                    <TableCell>Total de atenciones primeras</TableCell>
                    <TableCell className="smo-numero">{datos.totalPrimeras}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </EstadoReporte>
    </section>
  );
}
