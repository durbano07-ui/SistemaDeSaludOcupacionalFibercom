import { useEffect, useRef } from 'react';

/** Lo mínimo que usamos de Google Identity Services (https://accounts.google.com/gsi/client). */
interface GoogleIdentity {
  accounts: {
    id: {
      initialize: (opciones: {
        client_id: string;
        callback: (respuesta: { credential: string }) => void;
      }) => void;
      renderButton: (contenedor: HTMLElement, opciones: Record<string, unknown>) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

const URL_SCRIPT = 'https://accounts.google.com/gsi/client';

/** ID de cliente OAuth de Google. Sin él no se muestra el botón. */
function idClienteGoogle(): string | undefined {
  const valor = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  return valor?.trim() || undefined;
}

let cargaScript: Promise<GoogleIdentity> | null = null;

/** Carga el script de Google una sola vez. */
function cargarGoogle(): Promise<GoogleIdentity> {
  if (window.google) return Promise.resolve(window.google);
  cargaScript ??= new Promise((resolver, rechazar) => {
    const script = document.createElement('script');
    script.src = URL_SCRIPT;
    script.async = true;
    script.onload = () => (window.google ? resolver(window.google) : rechazar(new Error()));
    script.onerror = () => {
      cargaScript = null;
      rechazar(new Error('No se pudo cargar Google'));
    };
    document.head.append(script);
  });
  return cargaScript;
}

interface BotonGoogleProps {
  /** Recibe el ID token de Google para enviarlo a la API. */
  onCredencial: (credencial: string) => void;
  /** Si no se pudo cargar el script de Google (sin conexión, bloqueado…). */
  onError: () => void;
}

/** Botón oficial «Continuar con Google». No se muestra si falta VITE_GOOGLE_CLIENT_ID. */
export function BotonGoogle({ onCredencial, onError }: BotonGoogleProps) {
  const contenedor = useRef<HTMLDivElement>(null);
  const idCliente = idClienteGoogle();
  // El callback de Google se registra una vez: así siempre llama a la versión actual.
  const alRecibir = useRef(onCredencial);
  const alFallar = useRef(onError);
  useEffect(() => {
    alRecibir.current = onCredencial;
    alFallar.current = onError;
  });

  useEffect(() => {
    if (!idCliente) return;
    let vigente = true;
    cargarGoogle()
      .then((google) => {
        if (!vigente || !contenedor.current) return;
        google.accounts.id.initialize({
          client_id: idCliente,
          callback: ({ credential }) => alRecibir.current(credential),
        });
        google.accounts.id.renderButton(contenedor.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          locale: 'es',
          width: contenedor.current.offsetWidth || 320,
        });
      })
      .catch(() => {
        if (vigente) alFallar.current();
      });
    return () => {
      vigente = false;
    };
  }, [idCliente]);

  if (!idCliente) return null;
  return <div ref={contenedor} className="smo-login__google" />;
}
