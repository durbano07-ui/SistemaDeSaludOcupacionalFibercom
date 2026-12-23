import { DocumentPdf, Xls } from '@carbon/icons-react';
import {
  Button,
  InlineLoading,
  InlineNotification,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@carbon/react';
import { type ReactNode, useState } from 'react';

import { descargar } from '../lib/api';
import { mensajeDeError } from './formulario-capacitacion';

// Piezas de los reportes de capacitaciones (Capacitaciones → Reportes).

/** Tabla de datos: las columnas desde `numericas` van alineadas a la derecha. */
export function Tabla({
  nombre,
  encabezados,
  filas,
  numericas,
  total,
  vacia,
  larga = false,
}: {
  nombre: string;
  encabezados: string[];
  filas: { id: string | number; celdas: ReactNode[] }[];
  numericas: number;
  total?: ReactNode[];
  vacia?: string;
  larga?: boolean;
}) {
  const clase = (i: number) => (i >= numericas ? 'smo-numero' : undefined);
  return (
    <div
      className={`smo-tabla-desplazable${larga ? ' smo-reporte-capacitaciones__lista' : ''}`}
      // Con desplazamiento propio, también se recorre con el teclado
      {...(larga && { tabIndex: 0, role: 'region', 'aria-label': `${nombre}, lista` })}
    >
      <Table size="sm" aria-label={nombre}>
        <TableHead>
          <TableRow>
            {encabezados.map((e, i) => (
              <TableHeader key={e} className={clase(i)}>
                {e}
              </TableHeader>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {filas.map((f) => (
            <TableRow key={f.id}>
              {f.celdas.map((c, i) => (
                <TableCell key={i} className={clase(i)}>
                  {c}
                </TableCell>
              ))}
            </TableRow>
          ))}
          {filas.length === 0 && (
            <TableRow>
              <TableCell colSpan={encabezados.length}>{vacia}</TableCell>
            </TableRow>
          )}
          {total && (
            <TableRow className="smo-fila-total">
              {total.map((c, i) => (
                <TableCell key={i} className={clase(i)}>
                  {c}
                </TableCell>
              ))}
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export function Seccion({ titulo }: { titulo: string }) {
  return <h3 className="smo-reporte-capacitaciones__seccion">{titulo}</h3>;
}

type Formato = 'excel' | 'pdf';

/** Botones para descargar el reporte del año en `/capacitaciones/<ruta>/<formato>`. */
export function Exportar({
  ruta,
  anio,
  formatos = ['excel', 'pdf'],
  children,
}: {
  ruta: string;
  anio: number;
  formatos?: Formato[];
  /** Otros botones, a la izquierda de los de descarga. */
  children?: ReactNode;
}) {
  const [exportando, setExportando] = useState<Formato | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error'; texto: string } | null>(null);

  const exportar = async (formato: Formato) => {
    setExportando(formato);
    setAviso(null);
    try {
      const nombre = await descargar(`/capacitaciones/${ruta}/${formato}?anio=${anio}`);
      setAviso({ tipo: 'success', texto: `Se descargó ${nombre}.` });
    } catch (error) {
      setAviso({ tipo: 'error', texto: mensajeDeError(error) });
    } finally {
      setExportando(null);
    }
  };
  const boton = (formato: Formato) => (
    <Button
      key={formato}
      kind="tertiary"
      size="md"
      renderIcon={exportando === formato ? undefined : formato === 'excel' ? Xls : DocumentPdf}
      disabled={exportando !== null}
      onClick={() => void exportar(formato)}
    >
      {exportando === formato ? (
        <InlineLoading description="Generando…" />
      ) : formato === 'excel' ? (
        'Exportar Excel'
      ) : (
        'Exportar PDF'
      )}
    </Button>
  );
  return (
    <>
      <div className="smo-reporte-capacitaciones__exportar">
        {children}
        {formatos.map(boton)}
      </div>
      {aviso && (
        <InlineNotification
          kind={aviso.tipo}
          lowContrast
          role={aviso.tipo === 'error' ? 'alert' : 'status'}
          title={aviso.tipo === 'error' ? 'No se pudo exportar' : 'Exportación lista'}
          subtitle={aviso.texto}
          onClose={() => setAviso(null)}
        />
      )}
    </>
  );
}
