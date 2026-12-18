import { WarningAlt } from '@carbon/icons-react';
import {
  Button,
  Checkbox,
  DataTableSkeleton,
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
  Tag,
} from '@carbon/react';
import { useState } from 'react';

import { usePersonalCapacitacion } from '../lib/consultas-capacitaciones';
import { plural } from '../lib/plural';
import { EstadoError } from './EstadoError';

const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es');

const unicos = (lista: string[]) => [...new Set(lista)].sort((a, b) => a.localeCompare(b, 'es'));

/** Elegir del personal del sistema a quién matricular; «Seleccionar a todos» los mostrados. */
export function MatriculaPersonal({
  seleccion,
  onCambiar,
  error,
}: {
  seleccion: number[];
  onCambiar: (ids: number[]) => void;
  error?: string;
}) {
  const consulta = usePersonalCapacitacion();
  const [busqueda, setBusqueda] = useState('');
  const [base, setBase] = useState('');
  const [cargo, setCargo] = useState('');

  if (consulta.isPending) {
    return (
      <DataTableSkeleton columnCount={4} rowCount={5} showHeader={false} showToolbar={false} />
    );
  }
  if (consulta.isError) {
    return (
      <EstadoError
        titulo="No se pudo cargar el personal"
        reintentando={consulta.isFetching}
        onReintentar={() => void consulta.refetch()}
      />
    );
  }

  const personal = consulta.data;
  const elegidos = new Set(seleccion);
  const termino = normalizar(busqueda.trim());
  const visibles = personal.filter(
    (p) =>
      (!base || p.base === base) &&
      (!cargo || p.cargo === cargo) &&
      (!termino || normalizar(`${p.apellidos} ${p.nombres} ${p.cedula}`).includes(termino)),
  );
  const filtrado = visibles.length !== personal.length;
  const todosVisibles = visibles.length > 0 && visibles.every((p) => elegidos.has(p.id));
  const sinCorreo = personal.filter((p) => elegidos.has(p.id) && !p.correo).length;

  const alternar = (id: number) =>
    onCambiar(elegidos.has(id) ? seleccion.filter((x) => x !== id) : [...seleccion, id]);
  const alternarVisibles = () => {
    const ids = new Set(visibles.map((p) => p.id));
    onCambiar(
      todosVisibles
        ? seleccion.filter((id) => !ids.has(id))
        : [...seleccion, ...visibles.filter((p) => !elegidos.has(p.id)).map((p) => p.id)],
    );
  };

  return (
    <div className="smo-matricula">
      <div className="smo-matricula__filtros">
        <Search
          id="matricula-buscar"
          size="md"
          labelText="Buscar persona"
          placeholder="Buscar por nombre o cédula"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          closeButtonLabelText="Limpiar búsqueda"
        />
        <Select
          id="matricula-base"
          labelText="Base"
          hideLabel
          value={base}
          onChange={(e) => setBase(e.target.value)}
        >
          <SelectItem value="" text="Todas las bases" />
          {unicos(personal.map((p) => p.base)).map((b) => (
            <SelectItem key={b} value={b} text={b} />
          ))}
        </Select>
        <Select
          id="matricula-cargo"
          labelText="Cargo"
          hideLabel
          value={cargo}
          onChange={(e) => setCargo(e.target.value)}
        >
          <SelectItem value="" text="Todos los cargos" />
          {unicos(personal.map((p) => p.cargo)).map((c) => (
            <SelectItem key={c} value={c} text={c} />
          ))}
        </Select>
      </div>

      <div className="smo-matricula__barra">
        <span aria-live="polite">
          <strong>
            {plural(seleccion.length, 'persona seleccionada', 'personas seleccionadas')}
          </strong>{' '}
          de {personal.length}
        </span>
        <Button kind="ghost" size="sm" disabled={visibles.length === 0} onClick={alternarVisibles}>
          {todosVisibles
            ? filtrado
              ? 'Quitar a los mostrados'
              : 'Quitar a todos'
            : filtrado
              ? `Seleccionar a los ${visibles.length} mostrados`
              : 'Seleccionar a todos'}
        </Button>
      </div>

      {error && <p className="smo-matricula__error">{error}</p>}
      {sinCorreo > 0 && (
        <InlineNotification
          kind="warning"
          lowContrast
          hideCloseButton
          title={`${plural(sinCorreo, 'persona elegida no tiene', 'personas elegidas no tienen')} correo`}
          subtitle="Sin correo no se les puede crear la cuenta de Moodle. Regístralo en Usuarios."
        />
      )}

      <div className="smo-matricula__lista">
        <Table size="sm" aria-label="Personal para matricular">
          <TableHead>
            <TableRow>
              <TableHeader>
                <span className="cds--visually-hidden">Matricular</span>
              </TableHeader>
              <TableHeader>Apellidos y nombres</TableHeader>
              <TableHeader>Base</TableHeader>
              <TableHeader>Cargo</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {visibles.map((p) => {
              const nombre = `${p.apellidos} ${p.nombres}`;
              return (
                <TableRow key={p.id}>
                  <TableCell className="smo-matricula__casilla">
                    <Checkbox
                      id={`matricular-${p.id}`}
                      labelText={`Matricular a ${nombre}`}
                      hideLabel
                      checked={elegidos.has(p.id)}
                      onChange={() => alternar(p.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <span className="smo-matricula__nombre">{nombre}</span>
                    {!p.correo && (
                      <Tag type="warm-gray" size="sm" renderIcon={WarningAlt}>
                        Sin correo
                      </Tag>
                    )}
                  </TableCell>
                  <TableCell>{p.base}</TableCell>
                  <TableCell>{p.cargo}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {visibles.length === 0 && (
          <p className="smo-admin__sin-dato smo-matricula__vacio">
            {personal.length === 0 ? 'No hay personal activo.' : 'Nadie coincide con la búsqueda.'}
          </p>
        )}
      </div>
    </div>
  );
}
