import { Add, DataBase, Edit } from '@carbon/icons-react';
import {
  Button,
  DataTableSkeleton,
  InlineNotification,
  Search,
  SkeletonText,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  Tile,
} from '@carbon/react';
import { type Registro, TAMANO_PAGINA_BD } from '@smo/shared';
import { useEffect, useState } from 'react';

import {
  esAccesoBdRequerido,
  type FiltrosRegistros,
  useEstructuraBd,
  useRegistrosBd,
  useTablasBd,
} from '../../lib/consultas-base-datos';
import { Paginacion } from '../logs/ComponentesLogs';
import { textoCelda } from './formato-bd';
import { ModalRegistroBd } from './ModalRegistroBd';

interface PropsConAcceso {
  token: string;
  /** La API pidió volver a verificar (token vencido o de otra sesión). */
  onVencido: () => void;
}

/** Llama a `onVencido` si alguno de los errores es "verificación requerida". */
function useVencidoSi(errores: unknown[], onVencido: () => void) {
  const vencido = errores.some(esAccesoBdRequerido);
  useEffect(() => {
    if (vencido) onVencido();
  }, [vencido, onVencido]);
}

export function ExploradorBd({ token, onVencido }: PropsConAcceso) {
  const tablas = useTablasBd(token);
  const [elegida, setElegida] = useState<string | null>(null);
  useVencidoSi([tablas.error], onVencido);

  const lista = tablas.data ?? [];
  const actual = elegida ?? lista[0]?.nombre ?? null;

  return (
    <div className="smo-bd">
      <Tile className="smo-contenedor smo-bd__tablas">
        <h2 className="smo-bd__subtitulo">Tablas</h2>
        {tablas.isPending ? (
          <SkeletonText paragraph lineCount={8} />
        ) : tablas.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se pudieron cargar las tablas"
          />
        ) : (
          <nav aria-label="Tablas de la base de datos">
            <ul>
              {lista.map((t) => (
                <li key={t.nombre}>
                  <button
                    type="button"
                    className="smo-bd__tabla"
                    aria-current={t.nombre === actual ? 'true' : undefined}
                    title={t.comentario || undefined}
                    onClick={() => setElegida(t.nombre)}
                  >
                    <span className="smo-bd__tabla-nombre">{t.nombre}</span>
                    <span className="smo-bd__tabla-filas">{t.filas.toLocaleString('es-EC')}</span>
                    {t.modo === 'lectura' && (
                      <Tag size="sm" type="gray">
                        Solo lectura
                      </Tag>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </Tile>

      {actual && <VistaTabla key={actual} token={token} tabla={actual} onVencido={onVencido} />}
    </div>
  );
}

type Edicion = { registro: Registro | null } | null;

function VistaTabla({ token, tabla, onVencido }: PropsConAcceso & { tabla: string }) {
  const estructura = useEstructuraBd(token, tabla);
  const [texto, setTexto] = useState('');
  const [filtros, setFiltros] = useState<FiltrosRegistros>({ pagina: 1, buscar: '', orden: null });
  const registros = useRegistrosBd(token, tabla, filtros);
  const [edicion, setEdicion] = useState<Edicion>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  useVencidoSi([estructura.error, registros.error], onVencido);

  // Búsqueda al dejar de escribir
  useEffect(() => {
    const espera = setTimeout(
      () => setFiltros((f) => (f.buscar === texto ? f : { ...f, buscar: texto, pagina: 1 })),
      300,
    );
    return () => clearTimeout(espera);
  }, [texto]);

  const ordenarPor = (columna: string) =>
    setFiltros((f) => ({
      ...f,
      pagina: 1,
      orden: f.orden === columna ? `-${columna}` : f.orden === `-${columna}` ? null : columna,
    }));

  if (estructura.isPending) {
    return (
      <Tile className="smo-contenedor smo-bd__contenido">
        <DataTableSkeleton columnCount={4} rowCount={6} showHeader={false} showToolbar={false} />
      </Tile>
    );
  }
  if (estructura.isError) {
    return (
      <Tile className="smo-contenedor smo-bd__contenido">
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title={`No se pudo abrir la tabla ${tabla}`}
          subtitle={estructura.error.message}
        />
      </Tile>
    );
  }

  const { columnas, modo, comentario } = estructura.data;
  const editable = modo === 'edicion' && estructura.data.clavePrimaria.length === 1;
  const pagina = registros.data;

  return (
    <Tile className="smo-contenedor smo-bd__contenido">
      <header className="smo-bd__cabecera">
        <div>
          <h2 className="smo-bd__subtitulo">
            {tabla}{' '}
            <Tag size="sm" type={editable ? 'green' : 'gray'}>
              {editable ? 'Editable' : 'Solo lectura'}
            </Tag>
          </h2>
          {comentario && <p className="smo-admin__descripcion">{comentario}</p>}
        </div>
        {editable && (
          <Button
            size="md"
            renderIcon={Add}
            onClick={() => {
              setAviso(null);
              setEdicion({ registro: null });
            }}
          >
            Nuevo registro
          </Button>
        )}
      </header>

      {aviso && (
        <InlineNotification
          kind="success"
          lowContrast
          role="status"
          title={aviso}
          onClose={() => setAviso(null)}
        />
      )}

      <Search
        id={`buscar-${tabla}`}
        size="md"
        labelText={`Buscar en ${tabla}`}
        placeholder="Buscar en las columnas de texto"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        closeButtonLabelText="Limpiar búsqueda"
      />

      {registros.isError ? (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title="No se pudieron cargar los registros"
          subtitle={registros.error.message}
        />
      ) : !pagina ? (
        <DataTableSkeleton
          columnCount={Math.min(columnas.length, 6)}
          rowCount={6}
          showHeader={false}
          showToolbar={false}
        />
      ) : pagina.registros.length === 0 ? (
        <div className="smo-admin__vacio">
          <DataBase size={32} aria-hidden="true" />
          <p>
            {filtros.buscar
              ? `Ningún registro coincide con «${filtros.buscar}».`
              : 'La tabla no tiene registros.'}
          </p>
        </div>
      ) : (
        <>
          <div className="smo-tabla-desplazable">
            <Table size="sm" aria-label={`Registros de ${tabla}`} className="smo-bd__registros">
              <TableHead>
                <TableRow>
                  {columnas.map((c) => (
                    <TableHeader
                      key={c.nombre}
                      isSortable
                      isSortHeader={filtros.orden?.replace(/^-/, '') === c.nombre}
                      sortDirection={
                        filtros.orden === c.nombre
                          ? 'ASC'
                          : filtros.orden === `-${c.nombre}`
                            ? 'DESC'
                            : 'NONE'
                      }
                      onClick={() => ordenarPor(c.nombre)}
                      title={c.tipoBd}
                    >
                      {c.nombre}
                    </TableHeader>
                  ))}
                  {editable && (
                    <TableHeader>
                      <span className="cds--visually-hidden">Acciones</span>
                    </TableHeader>
                  )}
                </TableRow>
              </TableHead>
              <TableBody>
                {pagina.registros.map((fila, indice) => (
                  <TableRow
                    key={
                      estructura.data.clavePrimaria.map((c) => String(fila[c])).join('|') || indice
                    }
                  >
                    {columnas.map((c) => (
                      <TableCell
                        key={c.nombre}
                        className={fila[c.nombre] === null ? 'smo-bd__nulo' : undefined}
                      >
                        {textoCelda(fila[c.nombre] ?? null)}
                      </TableCell>
                    ))}
                    {editable && (
                      <TableCell className="smo-bd__acciones">
                        <Button
                          kind="ghost"
                          size="sm"
                          hasIconOnly
                          renderIcon={Edit}
                          iconDescription={`Editar registro ${String(fila[estructura.data.clavePrimaria[0]!])}`}
                          tooltipPosition="left"
                          onClick={() => {
                            setAviso(null);
                            setEdicion({ registro: fila });
                          }}
                        />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Paginacion
            etiqueta={`Páginas de ${tabla}`}
            pagina={filtros.pagina}
            tamano={TAMANO_PAGINA_BD}
            total={pagina.total}
            cargando={registros.isFetching}
            onCambiar={(p) => setFiltros((f) => ({ ...f, pagina: p }))}
          />
        </>
      )}

      {edicion && (
        <ModalRegistroBd
          token={token}
          estructura={estructura.data}
          registro={edicion.registro}
          onCerrar={() => setEdicion(null)}
          onGuardado={(mensaje) => {
            setEdicion(null);
            setAviso(mensaje);
          }}
          onVencido={onVencido}
        />
      )}
    </Tile>
  );
}
