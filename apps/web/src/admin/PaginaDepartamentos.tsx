import { Add, Enterprise } from '@carbon/icons-react';
import {
  Button,
  DataTableSkeleton,
  Heading,
  InlineNotification,
  OverflowMenu,
  OverflowMenuItem,
  Search,
  Section,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  Tile,
} from '@carbon/react';
import type { CargoRespuesta, DepartamentoRespuesta } from '@smo/shared';
import { useState } from 'react';

import {
  useCambiarEstadoOrganizacion,
  useDepartamentos,
  useEliminarOrganizacion,
} from '../lib/consultas-organizacion';
import { plural } from '../lib/plural';
import { ModalCargo, ModalConfirmar, ModalDepartamento } from './ModalesOrganizacion';

// Departamentos de la empresa y sus cargos. Cada trabajador tiene un cargo, y cada cargo
// pertenece a un departamento. El administrador los crea, renombra, mueve cargos entre
// departamentos, los activa o desactiva, y elimina los que nunca se usaron.

/** Departamento o cargo sobre el que se confirma una acción. */
type Objetivo =
  | { tipo: 'departamento'; departamento: DepartamentoRespuesta }
  | { tipo: 'cargo'; cargo: CargoRespuesta; departamento: DepartamentoRespuesta };

/** Lo que se está haciendo con el modal abierto. */
type Accion =
  | { tipo: 'departamento'; departamento: DepartamentoRespuesta | null }
  | { tipo: 'cargo'; cargo: CargoRespuesta | null; idDepartamento?: number }
  | { tipo: 'estado' | 'eliminar'; objetivo: Objetivo };

const trabajadores = (n: number) => plural(n, 'trabajador', 'trabajadores');

function EstadoTag({ estado }: { estado: 'activo' | 'inactivo' }) {
  return estado === 'activo' ? (
    <Tag type="green" size="sm">
      Activo
    </Tag>
  ) : (
    <Tag type="gray" size="sm">
      Inactivo
    </Tag>
  );
}

/** Texto y reglas del modal de confirmación (las mismas que aplica la API). */
function confirmacion(modo: 'estado' | 'eliminar', objetivo: Objetivo) {
  if (objetivo.tipo === 'departamento') {
    const d = objetivo.departamento;
    const activos = d.cargos.filter((c) => c.estado === 'activo').length;
    if (modo === 'eliminar') {
      return {
        titulo: 'Eliminar departamento',
        textoAccion: 'Eliminar',
        peligro: true,
        bloqueo:
          d.cargos.length > 0
            ? `${d.nombre} tiene ${plural(d.cargos.length, 'cargo', 'cargos')}. Elimínalos o muévelos a otro departamento primero, o desactívalo.`
            : undefined,
        mensaje: `¿Eliminar el departamento ${d.nombre}? Esta acción no se puede deshacer.`,
        hecho: `Departamento ${d.nombre} eliminado`,
      };
    }
    const desactivar = d.estado === 'activo';
    return {
      titulo: desactivar ? 'Desactivar departamento' : 'Activar departamento',
      textoAccion: desactivar ? 'Desactivar' : 'Activar',
      peligro: desactivar,
      bloqueo:
        desactivar && activos > 0
          ? `${d.nombre} tiene ${plural(activos, 'cargo activo', 'cargos activos')}: desactívalos o muévelos a otro departamento primero.`
          : undefined,
      mensaje: desactivar
        ? `¿Desactivar el departamento ${d.nombre}? No se podrán crear ni mover cargos a él.`
        : `¿Activar el departamento ${d.nombre}?`,
      hecho: `Departamento ${d.nombre} ${desactivar ? 'desactivado' : 'activado'}`,
    };
  }

  const { cargo: c, departamento: d } = objetivo;
  if (modo === 'eliminar') {
    return {
      titulo: 'Eliminar cargo',
      textoAccion: 'Eliminar',
      peligro: true,
      bloqueo:
        c.cantidadUsuarios > 0
          ? `${c.nombre} lo tienen ${trabajadores(c.cantidadUsuarios)}. Puedes desactivarlo en su lugar.`
          : undefined,
      mensaje: `¿Eliminar el cargo ${c.nombre}? Esta acción no se puede deshacer.`,
      hecho: `Cargo ${c.nombre} eliminado`,
    };
  }
  const desactivar = c.estado === 'activo';
  return {
    titulo: desactivar ? 'Desactivar cargo' : 'Activar cargo',
    textoAccion: desactivar ? 'Desactivar' : 'Activar',
    peligro: desactivar,
    bloqueo:
      !desactivar && d.estado === 'inactivo'
        ? `Su departamento ${d.nombre} está inactivo: actívalo primero.`
        : undefined,
    mensaje: desactivar
      ? `¿Desactivar el cargo ${c.nombre}? ${
          c.cantidadUsuarios > 0
            ? `Sus ${trabajadores(c.cantidadUsuarios)} lo conservan, pero ya`
            : 'Ya'
        } no se podrá elegir al registrar usuarios ni en los filtros de reportes.`
      : `¿Activar el cargo ${c.nombre}?`,
    hecho: `Cargo ${c.nombre} ${desactivar ? 'desactivado' : 'activado'}`,
  };
}

export default function PaginaDepartamentos() {
  const consulta = useDepartamentos();
  const cambiarEstado = useCambiarEstadoOrganizacion();
  const eliminar = useEliminarOrganizacion();
  const [filtro, setFiltro] = useState('');
  const [accion, setAccion] = useState<Accion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const departamentos = consulta.data ?? [];
  const termino = filtro.trim().toLocaleLowerCase('es');
  const coincide = (nombre: string) => nombre.toLocaleLowerCase('es').includes(termino);
  // Si coincide el departamento se ven todos sus cargos; si no, solo los cargos que coinciden
  const visibles = departamentos.flatMap((d) => {
    if (!termino || coincide(d.nombre)) return [{ departamento: d, cargos: d.cargos }];
    const cargos = d.cargos.filter((c) => coincide(c.nombre));
    return cargos.length > 0 ? [{ departamento: d, cargos }] : [];
  });

  const todosLosCargos = departamentos.flatMap((d) => d.cargos);
  const totalTrabajadores = departamentos.reduce((suma, d) => suma + d.cantidadUsuarios, 0);
  const listo = consulta.isSuccess;

  const abrir = (nueva: Accion) => {
    setAviso(null);
    setAccion(nueva);
  };
  const terminar = (mensaje: string) => {
    setAccion(null);
    setAviso(mensaje);
  };

  const confirmar =
    accion?.tipo === 'estado' || accion?.tipo === 'eliminar'
      ? {
          modo: accion.tipo,
          objetivo: accion.objetivo,
          ...confirmacion(accion.tipo, accion.objetivo),
        }
      : null;

  const ejecutar = (modo: 'estado' | 'eliminar', objetivo: Objetivo) => {
    const tipo = objetivo.tipo;
    const elemento = objetivo.tipo === 'departamento' ? objetivo.departamento : objetivo.cargo;
    return modo === 'eliminar'
      ? eliminar.mutateAsync({ tipo, id: elemento.id })
      : cambiarEstado.mutateAsync({
          tipo,
          id: elemento.id,
          estado: elemento.estado === 'activo' ? 'inactivo' : 'activo',
        });
  };

  return (
    <Section as="article" className="smo-admin smo-organizacion">
      <header className="smo-admin__cabecera">
        <div>
          <Heading className="smo-pagina__titulo">Departamentos y cargos</Heading>
          <p className="smo-admin__descripcion">
            Cada trabajador tiene un cargo, y cada cargo pertenece a un departamento.
          </p>
        </div>
        <div className="smo-organizacion__botones">
          <Button
            kind="tertiary"
            renderIcon={Add}
            disabled={!departamentos.some((d) => d.estado === 'activo')}
            onClick={() => abrir({ tipo: 'cargo', cargo: null })}
          >
            Nuevo cargo
          </Button>
          <Button
            renderIcon={Add}
            onClick={() => abrir({ tipo: 'departamento', departamento: null })}
          >
            Nuevo departamento
          </Button>
        </div>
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

      <div className="smo-indicadores smo-admin__resumen">
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Departamentos</span>
          <strong className="smo-indicador__valor">{listo ? departamentos.length : '—'}</strong>
          <span className="smo-indicador__detalle">
            {listo
              ? `${departamentos.filter((d) => d.estado === 'activo').length} activos`
              : 'registrados'}
          </span>
        </Tile>
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Cargos activos</span>
          <strong className="smo-indicador__valor">
            {listo ? todosLosCargos.filter((c) => c.estado === 'activo').length : '—'}
          </strong>
          <span className="smo-indicador__detalle">
            {listo ? `de ${todosLosCargos.length} registrados` : 'registrados'}
          </span>
        </Tile>
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Trabajadores</span>
          <strong className="smo-indicador__valor">{listo ? totalTrabajadores : '—'}</strong>
          <span className="smo-indicador__detalle">con cargo asignado</span>
        </Tile>
      </div>

      <Tile className="smo-contenedor smo-admin__tabla">
        <Search
          id="buscar-departamento"
          size="lg"
          labelText="Buscar departamento o cargo"
          placeholder="Buscar por nombre de departamento o cargo"
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          closeButtonLabelText="Limpiar búsqueda"
        />

        {consulta.isPending ? (
          <DataTableSkeleton columnCount={4} rowCount={6} showHeader={false} showToolbar={false} />
        ) : consulta.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se pudieron cargar los departamentos"
            subtitle="Inténtalo de nuevo."
          />
        ) : visibles.length === 0 ? (
          <div className="smo-admin__vacio">
            <Enterprise size={32} aria-hidden="true" />
            <p>
              {departamentos.length === 0
                ? 'Todavía no hay departamentos. Crea el primero con "Nuevo departamento".'
                : `Ningún departamento ni cargo coincide con «${filtro.trim()}».`}
            </p>
          </div>
        ) : (
          <div className="smo-tabla-desplazable">
            <Table size="lg" aria-label="Departamentos y cargos">
              <TableHead>
                <TableRow>
                  <TableHeader>Nombre</TableHeader>
                  <TableHeader>Estado</TableHeader>
                  <TableHeader>Trabajadores</TableHeader>
                  <TableHeader>
                    <span className="cds--visually-hidden">Acciones</span>
                  </TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {visibles.map(({ departamento: d, cargos }) => (
                  <FilasDepartamento key={d.id} departamento={d} cargos={cargos} onAccion={abrir} />
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Tile>

      {accion?.tipo === 'departamento' && (
        <ModalDepartamento
          departamento={accion.departamento}
          onCerrar={() => setAccion(null)}
          onGuardado={(d) =>
            terminar(
              accion.departamento
                ? `Departamento ${d.nombre} guardado`
                : `Departamento ${d.nombre} creado`,
            )
          }
        />
      )}
      {accion?.tipo === 'cargo' && (
        <ModalCargo
          cargo={accion.cargo}
          idDepartamentoInicial={accion.idDepartamento}
          departamentos={departamentos}
          onCerrar={() => setAccion(null)}
          onGuardado={(c) =>
            terminar(accion.cargo ? `Cargo ${c.nombre} guardado` : `Cargo ${c.nombre} creado`)
          }
        />
      )}
      {confirmar && (
        <ModalConfirmar
          titulo={confirmar.titulo}
          mensaje={confirmar.mensaje}
          bloqueo={confirmar.bloqueo}
          textoAccion={confirmar.textoAccion}
          peligro={confirmar.peligro}
          accion={() => ejecutar(confirmar.modo, confirmar.objetivo)}
          onCerrar={() => setAccion(null)}
          onHecho={() => terminar(confirmar.hecho)}
        />
      )}
    </Section>
  );
}

interface FilasDepartamentoProps {
  departamento: DepartamentoRespuesta;
  /** Los cargos que se muestran (todos, o los que coinciden con la búsqueda). */
  cargos: CargoRespuesta[];
  onAccion: (accion: Accion) => void;
}

/** Fila del departamento y, debajo, una fila por cada cargo. */
function FilasDepartamento({ departamento: d, cargos, onAccion }: FilasDepartamentoProps) {
  return (
    <>
      <TableRow className="smo-organizacion__departamento">
        <TableCell>
          <span className="smo-admin__nombre">{d.nombre}</span>
          <span className="smo-organizacion__detalle">
            {d.cargos.length === 0 ? 'Sin cargos' : plural(d.cargos.length, 'cargo', 'cargos')}
          </span>
        </TableCell>
        <TableCell>
          <EstadoTag estado={d.estado} />
        </TableCell>
        <TableCell>{trabajadores(d.cantidadUsuarios)}</TableCell>
        <TableCell className="smo-celda-accion">
          <OverflowMenu
            iconDescription={`Opciones del departamento ${d.nombre}`}
            aria-label={`Opciones del departamento ${d.nombre}`}
            size="sm"
            flipped
            menuOptionsClass="smo-organizacion__menu"
          >
            <OverflowMenuItem
              itemText="Editar"
              onClick={() => onAccion({ tipo: 'departamento', departamento: d })}
            />
            <OverflowMenuItem
              itemText="Agregar cargo"
              // Un departamento inactivo no admite cargos nuevos
              disabled={d.estado === 'inactivo'}
              onClick={() => onAccion({ tipo: 'cargo', cargo: null, idDepartamento: d.id })}
            />
            <OverflowMenuItem
              hasDivider
              itemText={d.estado === 'activo' ? 'Desactivar' : 'Activar'}
              onClick={() =>
                onAccion({ tipo: 'estado', objetivo: { tipo: 'departamento', departamento: d } })
              }
            />
            <OverflowMenuItem
              isDelete
              itemText="Eliminar"
              onClick={() =>
                onAccion({ tipo: 'eliminar', objetivo: { tipo: 'departamento', departamento: d } })
              }
            />
          </OverflowMenu>
        </TableCell>
      </TableRow>
      {cargos.map((c) => (
        <TableRow key={c.id} className="smo-organizacion__cargo">
          <TableCell>{c.nombre}</TableCell>
          <TableCell>
            <EstadoTag estado={c.estado} />
          </TableCell>
          <TableCell>{trabajadores(c.cantidadUsuarios)}</TableCell>
          <TableCell className="smo-celda-accion">
            <OverflowMenu
              iconDescription={`Opciones del cargo ${c.nombre}`}
              aria-label={`Opciones del cargo ${c.nombre}`}
              size="sm"
              flipped
              menuOptionsClass="smo-organizacion__menu"
            >
              <OverflowMenuItem
                itemText="Editar"
                onClick={() => onAccion({ tipo: 'cargo', cargo: c })}
              />
              <OverflowMenuItem
                hasDivider
                itemText={c.estado === 'activo' ? 'Desactivar' : 'Activar'}
                onClick={() =>
                  onAccion({
                    tipo: 'estado',
                    objetivo: { tipo: 'cargo', cargo: c, departamento: d },
                  })
                }
              />
              <OverflowMenuItem
                isDelete
                itemText="Eliminar"
                onClick={() =>
                  onAccion({
                    tipo: 'eliminar',
                    objetivo: { tipo: 'cargo', cargo: c, departamento: d },
                  })
                }
              />
            </OverflowMenu>
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}
