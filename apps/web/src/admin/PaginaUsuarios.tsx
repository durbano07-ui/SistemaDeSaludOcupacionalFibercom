import { Add, Edit, Password, Power, UserAdmin, UserMultiple } from '@carbon/icons-react';
import {
  Button,
  DataTableSkeleton,
  Heading,
  InlineNotification,
  Search,
  Section,
  Select,
  SelectItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tag,
  Tile,
} from '@carbon/react';
import {
  type CodigoRol,
  type EstadoUsuario,
  TAMANO_PAGINA_USUARIOS,
  type UsuarioRespuesta,
} from '@smo/shared';
import { useEffect, useState } from 'react';

import { useAuth } from '../auth/useAuth';
import { type FiltrosUsuarios, useOpcionesUsuarios, useUsuarios } from '../lib/consultas-usuarios';
import { formatearFechaHora } from '../lib/fecha';
import { ModalContrasena, ModalEstado, ModalPermisos, ModalUsuario } from './ModalesUsuario';

// Usuarios del sistema (los que inician sesión). El administrador los crea, edita, activa o
// desactiva, les restablece la contraseña y les otorga permisos extra.

/** Lo que se está haciendo con el modal abierto. */
type Accion =
  | { tipo: 'crear' }
  | { tipo: 'editar' | 'permisos' | 'contrasena' | 'estado'; usuario: UsuarioRespuesta };

const FILTROS_INICIALES: FiltrosUsuarios = { q: '', rol: '', estado: '', pagina: 1 };

const nombreCompleto = (u: UsuarioRespuesta) => `${u.apellidos} ${u.nombres}`;

function EstadoUsuarioTag({ usuario }: { usuario: UsuarioRespuesta }) {
  return (
    <span className="smo-usuarios__estado">
      {usuario.estado === 'activo' ? (
        <Tag type="green" size="sm">
          Activo
        </Tag>
      ) : (
        <Tag type="gray" size="sm">
          Inactivo
        </Tag>
      )}
      {usuario.bloqueado && (
        <Tag type="red" size="sm" title="Bloqueado por intentos fallidos de inicio de sesión">
          Bloqueado
        </Tag>
      )}
    </span>
  );
}

export default function PaginaUsuarios() {
  const { usuario: yo } = useAuth();
  const [texto, setTexto] = useState('');
  const [filtros, setFiltros] = useState<FiltrosUsuarios>(FILTROS_INICIALES);
  const [accion, setAccion] = useState<Accion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const consulta = useUsuarios(filtros);
  const opciones = useOpcionesUsuarios();

  // La búsqueda se aplica cuando se deja de escribir
  useEffect(() => {
    const espera = setTimeout(() => {
      setFiltros((f) => (f.q === texto ? f : { ...f, q: texto, pagina: 1 }));
    }, 300);
    return () => clearTimeout(espera);
  }, [texto]);

  const filtrar = (cambio: Partial<FiltrosUsuarios>) =>
    setFiltros((f) => ({ ...f, ...cambio, pagina: 1 }));

  const abrir = (nueva: Accion) => {
    setAviso(null);
    setAccion(nueva);
  };
  const terminar = (mensaje: string) => {
    setAccion(null);
    setAviso(mensaje);
  };

  const datos = consulta.data;
  const hayFiltros = Boolean(filtros.q.trim() || filtros.rol || filtros.estado);
  const desde = datos ? (datos.pagina - 1) * datos.tamano + 1 : 0;
  const hasta = datos ? Math.min(datos.pagina * datos.tamano, datos.total) : 0;

  return (
    <Section as="article" className="smo-admin smo-usuarios">
      <header className="smo-admin__cabecera">
        <div>
          <Heading className="smo-pagina__titulo">Usuarios</Heading>
          <p className="smo-admin__descripcion">
            Personas que inician sesión en el sistema, con su rol y sus permisos.
          </p>
        </div>
        <Button
          renderIcon={Add}
          disabled={!opciones.isSuccess}
          onClick={() => abrir({ tipo: 'crear' })}
        >
          Nuevo usuario
        </Button>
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
          <span className="smo-indicador__titulo">Usuarios</span>
          <strong className="smo-indicador__valor">{datos?.resumen.total ?? '—'}</strong>
          <span className="smo-indicador__detalle">del sistema</span>
        </Tile>
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Activos</span>
          <strong className="smo-indicador__valor">{datos?.resumen.activos ?? '—'}</strong>
          <span className="smo-indicador__detalle">pueden iniciar sesión</span>
        </Tile>
        <Tile className="smo-indicador">
          <span className="smo-indicador__titulo">Bloqueados</span>
          <strong className="smo-indicador__valor">{datos?.resumen.bloqueados ?? '—'}</strong>
          <span className="smo-indicador__detalle">por intentos fallidos</span>
        </Tile>
      </div>

      <Tile className="smo-contenedor smo-admin__tabla">
        <div className="smo-usuarios__filtros">
          <Search
            id="buscar-usuario"
            size="lg"
            labelText="Buscar usuario"
            placeholder="Buscar por cédula, nombre o usuario"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            closeButtonLabelText="Limpiar búsqueda"
          />
          <Select
            id="filtro-rol"
            labelText="Rol"
            value={filtros.rol}
            onChange={(e) => filtrar({ rol: e.target.value as CodigoRol | '' })}
          >
            <SelectItem value="" text="Todos los roles" />
            {opciones.data?.roles.map((r) => (
              <SelectItem key={r.codigo} value={r.codigo} text={r.nombre} />
            ))}
          </Select>
          <Select
            id="filtro-estado"
            labelText="Estado"
            value={filtros.estado}
            onChange={(e) => filtrar({ estado: e.target.value as EstadoUsuario | '' })}
          >
            <SelectItem value="" text="Todos" />
            <SelectItem value="activo" text="Activos" />
            <SelectItem value="inactivo" text="Inactivos" />
          </Select>
        </div>

        {consulta.isPending ? (
          <DataTableSkeleton columnCount={7} rowCount={5} showHeader={false} showToolbar={false} />
        ) : consulta.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se pudieron cargar los usuarios"
            subtitle="Inténtalo de nuevo."
          />
        ) : consulta.data.usuarios.length === 0 ? (
          <div className="smo-admin__vacio">
            <UserMultiple size={32} aria-hidden="true" />
            <p>
              {hayFiltros
                ? 'Ningún usuario coincide con la búsqueda.'
                : 'Todavía no hay usuarios. Crea el primero con "Nuevo usuario".'}
            </p>
          </div>
        ) : (
          <>
            <div className="smo-tabla-desplazable">
              <Table size="lg" aria-label="Usuarios">
                <TableHead>
                  <TableRow>
                    <TableHeader>Nombre</TableHeader>
                    <TableHeader>Usuario</TableHeader>
                    <TableHeader>Rol</TableHeader>
                    <TableHeader>Base</TableHeader>
                    <TableHeader>Estado</TableHeader>
                    <TableHeader>Último acceso</TableHeader>
                    <TableHeader>
                      <span className="cds--visually-hidden">Acciones</span>
                    </TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {consulta.data.usuarios.map((u) => {
                    const soyYo = u.id === yo?.id;
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <span className="smo-admin__nombre">{nombreCompleto(u)}</span>
                          <span className="smo-usuarios__cedula">{u.cedula}</span>
                        </TableCell>
                        <TableCell>{u.nombreUsuario}</TableCell>
                        <TableCell>
                          {u.rol?.nombre ?? <span className="smo-admin__sin-dato">Sin rol</span>}
                          {u.permisosExtra.length > 0 && (
                            <span className="smo-usuarios__extra">
                              +{u.permisosExtra.length}{' '}
                              {u.permisosExtra.length === 1 ? 'permiso extra' : 'permisos extra'}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>{u.base.nombre}</TableCell>
                        <TableCell>
                          <EstadoUsuarioTag usuario={u} />
                        </TableCell>
                        <TableCell>
                          {u.ultimoAcceso ? (
                            formatearFechaHora(u.ultimoAcceso)
                          ) : (
                            <span className="smo-admin__sin-dato">Nunca</span>
                          )}
                        </TableCell>
                        <TableCell className="smo-celda-accion">
                          <Button
                            kind="ghost"
                            size="sm"
                            hasIconOnly
                            renderIcon={Edit}
                            iconDescription={`Editar ${u.nombreUsuario}`}
                            tooltipPosition="left"
                            disabled={!opciones.isSuccess}
                            onClick={() => abrir({ tipo: 'editar', usuario: u })}
                          />
                          <Button
                            kind="ghost"
                            size="sm"
                            hasIconOnly
                            renderIcon={UserAdmin}
                            iconDescription={`Permisos de ${u.nombreUsuario}`}
                            tooltipPosition="left"
                            disabled={!opciones.isSuccess}
                            onClick={() => abrir({ tipo: 'permisos', usuario: u })}
                          />
                          <Button
                            kind="ghost"
                            size="sm"
                            hasIconOnly
                            renderIcon={Password}
                            iconDescription={`Restablecer contraseña de ${u.nombreUsuario}`}
                            tooltipPosition="left"
                            onClick={() => abrir({ tipo: 'contrasena', usuario: u })}
                          />
                          <Button
                            kind="ghost"
                            size="sm"
                            hasIconOnly
                            renderIcon={Power}
                            iconDescription={
                              soyYo
                                ? 'No puedes desactivar tu propia cuenta'
                                : `${u.estado === 'activo' ? 'Desactivar' : 'Activar'} ${u.nombreUsuario}`
                            }
                            tooltipPosition="left"
                            disabled={soyYo}
                            onClick={() => abrir({ tipo: 'estado', usuario: u })}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            {consulta.data.total > TAMANO_PAGINA_USUARIOS && (
              <nav className="smo-paginacion" aria-label="Paginación de usuarios">
                <span aria-live="polite">
                  {desde}–{hasta} de {consulta.data.total}
                </span>
                <Button
                  kind="ghost"
                  size="sm"
                  disabled={filtros.pagina === 1 || consulta.isPlaceholderData}
                  onClick={() => setFiltros((f) => ({ ...f, pagina: f.pagina - 1 }))}
                >
                  Anterior
                </Button>
                <Button
                  kind="ghost"
                  size="sm"
                  disabled={hasta >= consulta.data.total || consulta.isPlaceholderData}
                  onClick={() => setFiltros((f) => ({ ...f, pagina: f.pagina + 1 }))}
                >
                  Siguiente
                </Button>
              </nav>
            )}
          </>
        )}
      </Tile>

      {accion && opciones.data && (accion.tipo === 'crear' || accion.tipo === 'editar') && (
        <ModalUsuario
          usuario={accion.tipo === 'editar' ? accion.usuario : null}
          esUsuarioActual={accion.tipo === 'editar' && accion.usuario.id === yo?.id}
          opciones={opciones.data}
          onCerrar={() => setAccion(null)}
          onGuardado={(u) =>
            terminar(
              accion.tipo === 'crear'
                ? `Usuario ${u.nombreUsuario} creado`
                : `Usuario ${u.nombreUsuario} guardado`,
            )
          }
        />
      )}
      {accion?.tipo === 'permisos' && opciones.data && (
        <ModalPermisos
          usuario={accion.usuario}
          opciones={opciones.data}
          onCerrar={() => setAccion(null)}
          onGuardado={() => terminar(`Permisos de ${accion.usuario.nombreUsuario} guardados`)}
        />
      )}
      {accion?.tipo === 'contrasena' && (
        <ModalContrasena
          usuario={accion.usuario}
          onCerrar={() => setAccion(null)}
          onGuardada={() =>
            terminar(
              `Contraseña de ${accion.usuario.nombreUsuario} restablecida. Se cerraron sus sesiones abiertas.`,
            )
          }
        />
      )}
      {accion?.tipo === 'estado' && (
        <ModalEstado
          usuario={accion.usuario}
          onCerrar={() => setAccion(null)}
          onCambiado={(u) =>
            terminar(
              `Usuario ${u.nombreUsuario} ${u.estado === 'activo' ? 'activado' : 'desactivado'}`,
            )
          }
        />
      )}
    </Section>
  );
}
