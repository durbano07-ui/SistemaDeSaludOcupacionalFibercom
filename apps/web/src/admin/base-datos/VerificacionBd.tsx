import { Email } from '@carbon/icons-react';
import { Button, InlineLoading, InlineNotification, TextInput, Tile } from '@carbon/react';
import type { VerificarCodigoRespuesta } from '@smo/shared';
import { useEffect, useRef, useState } from 'react';

import { ErrorApi } from '../../lib/api';
import { useSolicitarCodigo, useVerificarCodigo } from '../../lib/consultas-base-datos';
import { cuentaAtras } from './formato-bd';

const ESPERA_REENVIO_MS = 30_000;

const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi ? error.message : 'No se pudo completar. Inténtalo de nuevo.';

interface Envio {
  correo: string;
  expira: number;
  enviado: number;
}

/** Hora actual que se actualiza cada segundo (para la cuenta atrás). */
function useAhora(): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const intervalo = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(intervalo);
  }, []);
  return ahora;
}

interface VerificacionBdProps {
  /** Por qué se vuelve a pedir el código (por ejemplo, la verificación venció). */
  aviso: string | null;
  onVerificado: (acceso: VerificarCodigoRespuesta) => void;
}

/** Pide el código al entrar y lo verifica. Cada entrada a la pestaña pide uno nuevo. */
export function VerificacionBd({ aviso, onVerificado }: VerificacionBdProps) {
  const solicitar = useSolicitarCodigo();
  const verificar = useVerificarCodigo();
  const ahora = useAhora();
  const [envio, setEnvio] = useState<Envio | null>(null);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);

  const pedirCodigo = () => {
    setError(null);
    solicitar.mutate(undefined, {
      onSuccess: (respuesta) => {
        setCodigo('');
        setEnvio({
          correo: respuesta.correoEnmascarado,
          expira: Date.parse(respuesta.expira),
          enviado: Date.now(),
        });
      },
      onError: (e) => setError(mensajeDeError(e)),
    });
  };

  // Un solo pedido al entrar (en modo estricto React monta dos veces el efecto)
  const pedido = useRef(false);
  useEffect(() => {
    if (pedido.current) return;
    pedido.current = true;
    pedirCodigo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const restante = envio ? envio.expira - ahora : 0;
  const vencido = envio !== null && restante <= 0;
  const esperaReenvio = envio ? Math.max(0, envio.enviado + ESPERA_REENVIO_MS - ahora) : 0;
  const codigoValido = /^\d{6}$/.test(codigo);

  const enviarCodigo = () => {
    if (!codigoValido || vencido || verificar.isPending) return;
    setError(null);
    verificar.mutate(codigo, {
      onSuccess: onVerificado,
      onError: (e) => {
        setCodigo('');
        setError(mensajeDeError(e));
      },
    });
  };

  return (
    <Tile className="smo-contenedor smo-bd-verificacion">
      <Email size={32} aria-hidden="true" />
      <h2 className="smo-bd-verificacion__titulo">Verifica tu identidad</h2>

      {aviso && <InlineNotification kind="warning" lowContrast hideCloseButton title={aviso} />}

      {solicitar.isPending && !envio ? (
        <InlineLoading description="Enviando el código a tu correo…" />
      ) : envio ? (
        <p>
          Te enviamos un código de 6 dígitos a <strong>{envio.correo}</strong>.{' '}
          {vencido ? (
            <span className="smo-bd-verificacion__vencido">El código venció. Pide uno nuevo.</span>
          ) : (
            <span aria-live="off">
              Vence en <strong>{cuentaAtras(restante)}</strong>.
            </span>
          )}
        </p>
      ) : null}

      {error && (
        <InlineNotification kind="error" lowContrast title={error} onClose={() => setError(null)} />
      )}

      {envio && (
        <form
          noValidate
          className="smo-bd-verificacion__formulario"
          onSubmit={(e) => {
            e.preventDefault();
            enviarCodigo();
          }}
        >
          <TextInput
            id="codigo-bd"
            labelText="Código de verificación"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="000000"
            value={codigo}
            disabled={vencido}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))}
          />
          <Button type="submit" disabled={!codigoValido || vencido || verificar.isPending}>
            {verificar.isPending ? 'Verificando…' : 'Verificar'}
          </Button>
        </form>
      )}

      {(envio || error) && (
        <Button
          kind="ghost"
          size="sm"
          disabled={solicitar.isPending || esperaReenvio > 0}
          onClick={pedirCodigo}
        >
          {esperaReenvio > 0
            ? `Reenviar código en ${Math.ceil(esperaReenvio / 1000)} s`
            : envio
              ? 'Reenviar código'
              : 'Pedir código'}
        </Button>
      )}
    </Tile>
  );
}
