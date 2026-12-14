import {
  Button,
  Checkbox,
  ComposedModal,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  PasswordInput,
  Select,
  SelectItem,
  TextInput,
} from '@carbon/react';
import {
  cambioContrasenaSchema,
  type CodigoPermiso,
  type OpcionesUsuarios,
  type PersonalEdicion,
  personalEdicionSchema,
  ROL_SIN_BASE_NI_CARGO,
  usuarioEdicionSchema,
  type UsuarioNuevo,
  usuarioNuevoSchema,
  type UsuarioRespuesta,
} from '@smo/shared';
import { useState } from 'react';
import type { FieldPath } from 'react-hook-form';
import { z } from 'zod';

import { ErrorApi } from '../lib/api';
import {
  useCambiarEstado,
  useGuardarPermisos,
  useGuardarPersonal,
  useGuardarUsuario,
  useRestablecerContrasena,
} from '../lib/consultas-usuarios';
import { useFormulario } from '../lib/formulario';

// Modales de la página Usuarios. Los que tienen <form> pasan closeModal al ModalHeader:
// dentro de un formulario Carbon no conecta la X sola.

const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi ? error.message : 'No se pudo completar. Inténtalo de nuevo.';

const AYUDA_CONTRASENA = 'Mínimo 10 caracteres, con al menos una letra y un número.';

// ------------------------------------------------------------ crear / editar

interface ModalUsuarioProps {
  /** null: usuario nuevo. */
  usuario: UsuarioRespuesta | null;
  /** El administrador editándose a sí mismo: no puede cambiarse el rol. */
  esUsuarioActual: boolean;
  opciones: OpcionesUsuarios;
  onCerrar: () => void;
  onGuardado: (usuario: UsuarioRespuesta) => void;
}

export function ModalUsuario({
  usuario,
  esUsuarioActual,
  opciones,
  onCerrar,
  onGuardado,
}: ModalUsuarioProps) {
  const guardar = useGuardarUsuario();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const titulo = usuario ? 'Editar usuario' : 'Nuevo usuario';

  // Al editar no hay contraseña: el esquema de edición es el de creación sin ese campo
  const esquema = (
    usuario ? usuarioEdicionSchema : usuarioNuevoSchema
  ) as typeof usuarioNuevoSchema;
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isDirty, isSubmitting },
  } = useFormulario(esquema, {
    defaultValues: usuario
      ? {
          cedula: usuario.cedula,
          nombres: usuario.nombres,
          apellidos: usuario.apellidos,
          sexo: usuario.sexo,
          fechaNacimiento: usuario.fechaNacimiento,
          correo: usuario.correo ?? '',
          nombreUsuario: usuario.nombreUsuario ?? '',
          rol: usuario.rol?.codigo,
          idBase: String(usuario.base.id),
          idCargo: String(usuario.cargo.id),
          codigoMedico: usuario.codigoMedico ?? '',
        }
      : { correo: '', codigoMedico: '', idBase: '', idCargo: '' },
  });

  // El médico no elige base ni cargo: atiende al personal de todas las bases
  const esMedico = watch('rol') === ROL_SIN_BASE_NI_CARGO;
  // Si su cargo ya está inactivo, igual debe aparecer para no cambiarlo sin querer
  const cargos =
    usuario && !opciones.cargos.some((c) => c.id === usuario.cargo.id)
      ? [...opciones.cargos, usuario.cargo]
      : opciones.cargos;

  const enviar = handleSubmit(async (datos: UsuarioNuevo) => {
    setErrorGeneral(null);
    try {
      onGuardado(
        await (usuario
          ? guardar.mutateAsync({ id: usuario.id, datos: usuarioEdicionSchema.parse(datos) })
          : guardar.mutateAsync({ id: undefined, datos })),
      );
    } catch (error) {
      // Cédula, usuario o correo repetidos, base o cargo inválidos: en su campo
      if (error instanceof ErrorApi && error.errores?.length) {
        for (const { campo, mensaje } of error.errores) {
          setError(campo as FieldPath<UsuarioNuevo>, { message: mensaje });
        }
      } else {
        setErrorGeneral(mensajeDeError(error));
      }
    }
  });

  const campo = (nombre: keyof typeof errors) => ({
    invalid: Boolean(errors[nombre]),
    invalidText: errors[nombre]?.message,
  });

  return (
    <ComposedModal
      open
      size="md"
      className="smo-modal"
      aria-label={titulo}
      selectorPrimaryFocus="#usuario-cedula"
      onClose={onCerrar}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onCerrar} />
        <ModalBody className="smo-usuarios__formulario">
          {errorGeneral && (
            <InlineNotification
              kind="error"
              lowContrast
              title="No se guardó el usuario"
              subtitle={errorGeneral}
              onClose={() => setErrorGeneral(null)}
            />
          )}

          <fieldset>
            <legend>Datos personales</legend>
            <div className="smo-formulario__fila">
              <TextInput
                id="usuario-cedula"
                labelText="Cédula"
                inputMode="numeric"
                maxLength={10}
                autoComplete="off"
                {...campo('cedula')}
                {...register('cedula')}
              />
              <TextInput
                id="usuario-fecha-nacimiento"
                type="date"
                labelText="Fecha de nacimiento"
                {...campo('fechaNacimiento')}
                {...register('fechaNacimiento')}
              />
              <Select id="usuario-sexo" labelText="Sexo" {...campo('sexo')} {...register('sexo')}>
                <SelectItem value="" text="Elige" />
                <SelectItem value="mujer" text="Mujer" />
                <SelectItem value="hombre" text="Hombre" />
              </Select>
            </div>
            <div className="smo-formulario__fila">
              <TextInput
                id="usuario-nombres"
                labelText="Nombres"
                maxLength={100}
                {...campo('nombres')}
                {...register('nombres')}
              />
              <TextInput
                id="usuario-apellidos"
                labelText="Apellidos"
                maxLength={100}
                {...campo('apellidos')}
                {...register('apellidos')}
              />
            </div>
          </fieldset>

          <fieldset>
            <legend>Acceso</legend>
            <div className="smo-formulario__fila">
              <TextInput
                id="usuario-nombre-usuario"
                labelText="Nombre de usuario"
                helperText="Con el que inicia sesión"
                maxLength={50}
                autoComplete="off"
                {...campo('nombreUsuario')}
                {...register('nombreUsuario')}
              />
              <TextInput
                id="usuario-correo"
                type="email"
                labelText="Correo (opcional)"
                maxLength={150}
                {...campo('correo')}
                {...register('correo')}
              />
            </div>
            <div className="smo-formulario__fila">
              <Select
                id="usuario-rol"
                labelText="Rol"
                helperText={
                  esUsuarioActual
                    ? 'No puedes cambiar tu propio rol'
                    : opciones.roles.find((r) => r.codigo === watch('rol'))?.descripcion
                }
                {...campo('rol')}
                {...register('rol')}
              >
                <SelectItem value="" text="Elige" />
                {opciones.roles.map((r) => (
                  <SelectItem key={r.codigo} value={r.codigo} text={r.nombre} />
                ))}
              </Select>
              {!usuario && (
                <PasswordInput
                  id="usuario-contrasena"
                  labelText="Contraseña"
                  helperText={AYUDA_CONTRASENA}
                  autoComplete="new-password"
                  showPasswordLabel="Mostrar contraseña"
                  hidePasswordLabel="Ocultar contraseña"
                  {...campo('contrasena')}
                  {...register('contrasena')}
                />
              )}
            </div>
          </fieldset>

          <fieldset>
            <legend>Trabajo</legend>
            <div className="smo-formulario__fila">
              {!esMedico && (
                <>
                  <Select
                    id="usuario-base"
                    labelText="Base"
                    {...campo('idBase')}
                    {...register('idBase')}
                  >
                    <SelectItem value="" text="Elige" />
                    {opciones.bases.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)} text={b.nombre} />
                    ))}
                  </Select>
                  <Select
                    id="usuario-cargo"
                    labelText="Cargo"
                    {...campo('idCargo')}
                    {...register('idCargo')}
                  >
                    <SelectItem value="" text="Elige" />
                    {cargos.map((c) => (
                      <SelectItem key={c.id} value={String(c.id)} text={c.nombre} />
                    ))}
                  </Select>
                </>
              )}
              {esMedico && (
                <TextInput
                  id="usuario-codigo-medico"
                  labelText="Código del médico"
                  helperText="Sale en las recetas y certificados"
                  maxLength={20}
                  {...campo('codigoMedico')}
                  {...register('codigoMedico')}
                />
              )}
            </div>
          </fieldset>
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || (usuario !== null && !isDirty)}>
            {usuario ? 'Guardar cambios' : 'Crear usuario'}
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}

// ------------------------------------------------------------ editar personal

interface ModalPersonalProps {
  persona: UsuarioRespuesta;
  opciones: OpcionesUsuarios;
  onCerrar: () => void;
  onGuardado: (persona: UsuarioRespuesta) => void;
}

/** Datos de alguien del personal: no inicia sesión, así que no tiene usuario, rol ni contraseña. */
export function ModalPersonal({ persona, opciones, onCerrar, onGuardado }: ModalPersonalProps) {
  const guardar = useGuardarPersonal();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useFormulario(personalEdicionSchema, {
    defaultValues: {
      cedula: persona.cedula,
      nombres: persona.nombres,
      apellidos: persona.apellidos,
      sexo: persona.sexo,
      fechaNacimiento: persona.fechaNacimiento,
      correo: persona.correo ?? '',
      idBase: String(persona.base.id),
      idCargo: String(persona.cargo.id),
    },
  });
  // Si su cargo ya está inactivo, igual debe aparecer para no cambiarlo sin querer
  const cargos = opciones.cargos.some((c) => c.id === persona.cargo.id)
    ? opciones.cargos
    : [...opciones.cargos, persona.cargo];

  const enviar = handleSubmit(async (datos: PersonalEdicion) => {
    setErrorGeneral(null);
    try {
      onGuardado(await guardar.mutateAsync({ id: persona.id, datos }));
    } catch (error) {
      if (error instanceof ErrorApi && error.errores?.length) {
        for (const { campo, mensaje } of error.errores) {
          setError(campo as FieldPath<PersonalEdicion>, { message: mensaje });
        }
      } else {
        setErrorGeneral(mensajeDeError(error));
      }
    }
  });

  const campo = (nombre: keyof typeof errors) => ({
    invalid: Boolean(errors[nombre]),
    invalidText: errors[nombre]?.message,
  });

  return (
    <ComposedModal
      open
      size="md"
      className="smo-modal"
      aria-label="Editar persona"
      selectorPrimaryFocus="#personal-cedula"
      onClose={onCerrar}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        <ModalHeader
          label="Personal sin acceso al sistema"
          title="Editar persona"
          iconDescription="Cerrar"
          closeModal={onCerrar}
        />
        <ModalBody className="smo-usuarios__formulario">
          {errorGeneral && (
            <InlineNotification
              kind="error"
              lowContrast
              title="No se guardaron los datos"
              subtitle={errorGeneral}
              onClose={() => setErrorGeneral(null)}
            />
          )}
          <fieldset>
            <legend>Datos personales</legend>
            <div className="smo-formulario__fila">
              <TextInput
                id="personal-cedula"
                labelText="Cédula"
                inputMode="numeric"
                maxLength={10}
                autoComplete="off"
                {...campo('cedula')}
                {...register('cedula')}
              />
              <TextInput
                id="personal-fecha-nacimiento"
                type="date"
                labelText="Fecha de nacimiento"
                {...campo('fechaNacimiento')}
                {...register('fechaNacimiento')}
              />
              <Select id="personal-sexo" labelText="Sexo" {...campo('sexo')} {...register('sexo')}>
                <SelectItem value="mujer" text="Mujer" />
                <SelectItem value="hombre" text="Hombre" />
              </Select>
            </div>
            <div className="smo-formulario__fila">
              <TextInput
                id="personal-nombres"
                labelText="Nombres"
                maxLength={100}
                {...campo('nombres')}
                {...register('nombres')}
              />
              <TextInput
                id="personal-apellidos"
                labelText="Apellidos"
                maxLength={100}
                {...campo('apellidos')}
                {...register('apellidos')}
              />
            </div>
            <div className="smo-formulario__fila">
              <TextInput
                id="personal-correo"
                type="email"
                labelText="Correo (opcional)"
                maxLength={150}
                {...campo('correo')}
                {...register('correo')}
              />
            </div>
          </fieldset>
          <fieldset>
            <legend>Trabajo</legend>
            <div className="smo-formulario__fila">
              <Select
                id="personal-base"
                labelText="Base"
                {...campo('idBase')}
                {...register('idBase')}
              >
                <SelectItem value="" text="Elige" />
                {opciones.bases.map((b) => (
                  <SelectItem key={b.id} value={String(b.id)} text={b.nombre} />
                ))}
              </Select>
              <Select
                id="personal-cargo"
                labelText="Cargo"
                {...campo('idCargo')}
                {...register('idCargo')}
              >
                <SelectItem value="" text="Elige" />
                {cargos.map((c) => (
                  <SelectItem key={c.id} value={String(c.id)} text={c.nombre} />
                ))}
              </Select>
            </div>
          </fieldset>
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || !isDirty}>
            Guardar cambios
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}

// ------------------------------------------------------------ permisos extra

interface ModalPermisosProps {
  usuario: UsuarioRespuesta;
  opciones: OpcionesUsuarios;
  onCerrar: () => void;
  onGuardado: () => void;
}

export function ModalPermisos({ usuario, opciones, onCerrar, onGuardado }: ModalPermisosProps) {
  const guardar = useGuardarPermisos();
  const [extra, setExtra] = useState<Set<CodigoPermiso>>(() => new Set(usuario.permisosExtra));
  const delRol = new Set(usuario.permisosRol);
  const sinCambios =
    extra.size === usuario.permisosExtra.length && usuario.permisosExtra.every((p) => extra.has(p));

  const alternar = (codigo: CodigoPermiso, marcado: boolean) =>
    setExtra((anterior) => {
      const siguiente = new Set(anterior);
      if (marcado) siguiente.add(codigo);
      else siguiente.delete(codigo);
      return siguiente;
    });

  return (
    <ComposedModal
      open
      size="sm"
      className="smo-modal"
      aria-label="Permisos del usuario"
      onClose={onCerrar}
    >
      <ModalHeader
        label={usuario.nombreUsuario ?? ''}
        title="Permisos del usuario"
        iconDescription="Cerrar"
        closeModal={onCerrar}
      />
      <ModalBody>
        <p className="smo-ayuda">
          Los permisos de su rol ({usuario.rol?.nombre ?? 'sin rol'}) no se pueden quitar. Los extra
          se aplican desde su siguiente acción en el sistema.
        </p>
        <fieldset className="smo-usuarios__permisos">
          <legend className="cds--visually-hidden">Permisos</legend>
          {opciones.permisos.map((p) => (
            <Checkbox
              key={p.codigo}
              id={`permiso-${p.codigo}`}
              labelText={p.nombre}
              helperText={
                delRol.has(p.codigo) ? 'Incluido en el rol' : (p.descripcion ?? undefined)
              }
              checked={delRol.has(p.codigo) || extra.has(p.codigo)}
              disabled={delRol.has(p.codigo) || guardar.isPending}
              onChange={(_, { checked }) => alternar(p.codigo, checked)}
            />
          ))}
        </fieldset>
        {guardar.isError && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se guardaron los permisos"
            subtitle={mensajeDeError(guardar.error)}
          />
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" disabled={guardar.isPending} onClick={onCerrar}>
          Cancelar
        </Button>
        <Button
          disabled={guardar.isPending || sinCambios}
          onClick={() =>
            guardar.mutate(
              { id: usuario.id, permisos: [...extra].sort() },
              { onSuccess: onGuardado },
            )
          }
        >
          Guardar permisos
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}

// ------------------------------------------------------------ contraseña

const formularioContrasenaSchema = cambioContrasenaSchema
  .extend({ confirmacion: z.string() })
  .refine((d) => d.contrasena === d.confirmacion, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmacion'],
  });

interface ModalContrasenaProps {
  usuario: UsuarioRespuesta;
  onCerrar: () => void;
  onGuardada: () => void;
}

export function ModalContrasena({ usuario, onCerrar, onGuardada }: ModalContrasenaProps) {
  const restablecer = useRestablecerContrasena();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useFormulario(formularioContrasenaSchema, {
    defaultValues: { contrasena: '', confirmacion: '' },
  });

  const enviar = handleSubmit(async ({ contrasena }) => {
    setErrorGeneral(null);
    try {
      await restablecer.mutateAsync({ id: usuario.id, contrasena });
      onGuardada();
    } catch (error) {
      setErrorGeneral(mensajeDeError(error));
    }
  });

  return (
    <ComposedModal
      open
      size="sm"
      className="smo-modal"
      aria-label="Restablecer contraseña"
      selectorPrimaryFocus="#contrasena-nueva"
      onClose={onCerrar}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        <ModalHeader
          label={usuario.nombreUsuario ?? ''}
          title="Restablecer contraseña"
          iconDescription="Cerrar"
          closeModal={onCerrar}
        />
        <ModalBody>
          {errorGeneral && (
            <InlineNotification
              kind="error"
              lowContrast
              title="No se restableció la contraseña"
              subtitle={errorGeneral}
              onClose={() => setErrorGeneral(null)}
            />
          )}
          <p className="smo-ayuda">
            {usuario.bloqueado && 'La cuenta está bloqueada: se desbloqueará. '}
            Se cerrarán sus sesiones abiertas y tendrá que entrar con la nueva contraseña.
          </p>
          <PasswordInput
            id="contrasena-nueva"
            labelText="Nueva contraseña"
            helperText={AYUDA_CONTRASENA}
            autoComplete="new-password"
            showPasswordLabel="Mostrar contraseña"
            hidePasswordLabel="Ocultar contraseña"
            invalid={Boolean(errors.contrasena)}
            invalidText={errors.contrasena?.message}
            {...register('contrasena')}
          />
          <PasswordInput
            id="contrasena-confirmacion"
            labelText="Repite la contraseña"
            autoComplete="new-password"
            showPasswordLabel="Mostrar contraseña"
            hidePasswordLabel="Ocultar contraseña"
            invalid={Boolean(errors.confirmacion)}
            invalidText={errors.confirmacion?.message}
            {...register('confirmacion')}
          />
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            Restablecer
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}

// ------------------------------------------------------------ activar / desactivar

interface ModalEstadoProps {
  usuario: UsuarioRespuesta;
  onCerrar: () => void;
  onCambiado: (usuario: UsuarioRespuesta) => void;
}

export function ModalEstado({ usuario, onCerrar, onCambiado }: ModalEstadoProps) {
  const cambiar = useCambiarEstado();
  const desactivar = usuario.estado === 'activo';
  const personal = usuario.nombreUsuario === null;
  const titulo = desactivar
    ? personal
      ? 'Desactivar persona'
      : 'Desactivar usuario'
    : personal
      ? 'Activar persona'
      : 'Activar usuario';
  const consecuencia = personal
    ? desactivar
      ? 'Quedará como inactiva (por ejemplo, si ya no trabaja en la empresa).'
      : 'Volverá a estar activa.'
    : desactivar
      ? 'No podrá iniciar sesión y se cerrarán sus sesiones abiertas.'
      : 'Podrá volver a iniciar sesión.';

  return (
    <ComposedModal open size="xs" className="smo-modal" aria-label={titulo} onClose={onCerrar}>
      <ModalHeader title={titulo} iconDescription="Cerrar" closeModal={onCerrar} />
      <ModalBody>
        <p>
          {desactivar ? '¿Desactivar a ' : '¿Activar a '}
          <strong>
            {usuario.nombres} {usuario.apellidos}
          </strong>
          {personal ? '?' : ` (${usuario.nombreUsuario})?`} {consecuencia}
        </p>
        {cambiar.isError && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se cambió el estado"
            subtitle={mensajeDeError(cambiar.error)}
          />
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" disabled={cambiar.isPending} onClick={onCerrar}>
          Cancelar
        </Button>
        <Button
          kind={desactivar ? 'danger' : 'primary'}
          disabled={cambiar.isPending}
          onClick={() =>
            cambiar.mutate(
              { id: usuario.id, estado: desactivar ? 'inactivo' : 'activo' },
              { onSuccess: onCambiado },
            )
          }
        >
          {desactivar ? 'Desactivar' : 'Activar'}
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}
