import { Locked, Logout, UserAvatar } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  HeaderGlobalAction,
  HeaderPanel,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  PasswordInput,
} from '@carbon/react';
import { type CambioContrasenaPropia, cambioContrasenaPropiaSchema } from '@smo/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { FieldPath } from 'react-hook-form';
import { z } from 'zod';

import { useAuth } from '../auth/useAuth';
import { ErrorApi, pedirSinRespuesta } from '../lib/api';
import { useFormulario } from '../lib/formulario';
import { ancla } from '../tutoriales/ancla';

/**
 * Acciones del usuario en el encabezado: "Perfil" abre un panel con sus datos y "Cambiar
 * contraseña"; al lado, "Cerrar sesión".
 */
export function PanelPerfil() {
  const { usuario, cerrarSesion } = useAuth();
  const [abierto, setAbierto] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [cambiando, setCambiando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  return (
    <>
      <HeaderGlobalAction
        {...ancla('general.perfil')}
        aria-label="Perfil"
        aria-expanded={abierto}
        isActive={abierto}
        tooltipAlignment="end"
        onClick={() => {
          setAviso(null);
          setAbierto((valor) => !valor);
        }}
      >
        <UserAvatar size={20} />
      </HeaderGlobalAction>
      <HeaderGlobalAction
        {...ancla('general.cerrar-sesion')}
        aria-label="Cerrar sesión"
        tooltipAlignment="end"
        onClick={() => {
          if (cerrando) return;
          setCerrando(true);
          void cerrarSesion();
        }}
      >
        <Logout size={20} />
      </HeaderGlobalAction>
      <HeaderPanel
        aria-label="Perfil del usuario"
        expanded={abierto}
        onHeaderPanelFocus={() => setAbierto(false)}
        className="smo-perfil"
      >
        {abierto && usuario && (
          <div className="smo-perfil__contenido">
            <UserAvatar size={32} aria-hidden="true" />
            <p className="smo-perfil__nombre">
              {usuario.nombres} {usuario.apellidos}
            </p>
            <p className="smo-perfil__rol">{usuario.rol.nombre}</p>
            <p className="smo-perfil__usuario">Usuario: {usuario.nombreUsuario}</p>
            {aviso && (
              <InlineNotification
                kind="success"
                lowContrast
                role="status"
                title={aviso}
                onClose={() => setAviso(null)}
              />
            )}
            <Button
              {...ancla('general.cambiar-contrasena')}
              kind="tertiary"
              size="md"
              renderIcon={Locked}
              onClick={() => {
                setAviso(null);
                setCambiando(true);
              }}
            >
              Cambiar contraseña
            </Button>
          </div>
        )}
      </HeaderPanel>
      {cambiando && (
        <ModalCambiarContrasena
          onCerrar={() => setCambiando(false)}
          onCambiada={() => {
            setCambiando(false);
            // El panel pudo cerrarse al abrir el modal: se vuelve a mostrar con el aviso
            setAbierto(true);
            setAviso('Contraseña cambiada. Se cerraron tus sesiones en otros equipos.');
          }}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------ cambiar contraseña

const formularioSchema = cambioContrasenaPropiaSchema
  .and(z.object({ confirmacion: z.string() }))
  .refine((d) => d.nueva === d.confirmacion, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmacion'],
  });

type Formulario = z.input<typeof formularioSchema>;

const AYUDA_CONTRASENA = 'Mínimo 10 caracteres, con al menos una letra y un número.';

function ModalCambiarContrasena({
  onCerrar,
  onCambiada,
}: {
  onCerrar: () => void;
  onCambiada: () => void;
}) {
  const cambiar = useMutation({
    mutationFn: (datos: CambioContrasenaPropia) =>
      pedirSinRespuesta('/auth/contrasena', {
        method: 'POST',
        body: JSON.stringify(datos),
        headers: { 'Content-Type': 'application/json' },
      }),
  });
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useFormulario(formularioSchema, {
    defaultValues: { actual: '', nueva: '', confirmacion: '' },
  });

  const enviar = handleSubmit(async ({ actual, nueva }) => {
    setErrorGeneral(null);
    try {
      await cambiar.mutateAsync({ actual, nueva });
      onCambiada();
    } catch (error) {
      if (error instanceof ErrorApi && error.errores?.length) {
        for (const { campo, mensaje } of error.errores) {
          setError(campo as FieldPath<Formulario>, { message: mensaje });
        }
      } else {
        setErrorGeneral(
          error instanceof ErrorApi ? error.message : 'No se pudo completar. Inténtalo de nuevo.',
        );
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
      size="sm"
      className="smo-modal"
      aria-label="Cambiar contraseña"
      selectorPrimaryFocus="#contrasena-actual"
      onClose={onCerrar}
    >
      <form noValidate onSubmit={(e) => void enviar(e)}>
        <ModalHeader title="Cambiar contraseña" iconDescription="Cerrar" closeModal={onCerrar} />
        <ModalBody>
          {errorGeneral && (
            <InlineNotification
              kind="error"
              lowContrast
              title="No se cambió la contraseña"
              subtitle={errorGeneral}
              onClose={() => setErrorGeneral(null)}
            />
          )}
          <p className="smo-ayuda">
            Se cerrarán tus sesiones en otros equipos; en este seguirás conectado.
          </p>
          <PasswordInput
            id="contrasena-actual"
            labelText="Contraseña actual"
            autoComplete="current-password"
            showPasswordLabel="Mostrar contraseña"
            hidePasswordLabel="Ocultar contraseña"
            {...campo('actual')}
            {...register('actual')}
          />
          <PasswordInput
            id="contrasena-nueva-propia"
            labelText="Nueva contraseña"
            helperText={AYUDA_CONTRASENA}
            autoComplete="new-password"
            showPasswordLabel="Mostrar contraseña"
            hidePasswordLabel="Ocultar contraseña"
            {...campo('nueva')}
            {...register('nueva')}
          />
          <PasswordInput
            id="contrasena-confirmacion-propia"
            labelText="Repite la nueva contraseña"
            autoComplete="new-password"
            showPasswordLabel="Mostrar contraseña"
            hidePasswordLabel="Ocultar contraseña"
            {...campo('confirmacion')}
            {...register('confirmacion')}
          />
        </ModalBody>
        <ModalFooter className="smo-modal__pie">
          <Button kind="secondary" disabled={isSubmitting} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            Cambiar contraseña
          </Button>
        </ModalFooter>
      </form>
    </ComposedModal>
  );
}
