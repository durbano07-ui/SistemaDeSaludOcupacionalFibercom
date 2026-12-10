import { Heading, Section } from '@carbon/react';
import type { VerificarCodigoRespuesta } from '@smo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { clavesBd } from '../../lib/consultas-base-datos';
import { ExploradorBd } from './ExploradorBd';
import { VerificacionBd } from './VerificacionBd';

// Base de datos: CRUD de los catálogos y consulta del resto de tablas, sin entrar a MariaDB.
// Cada vez que se entra se pide un código enviado al correo; el token que se obtiene vive solo
// en el estado de esta página y se descarta al salir (junto con los datos en caché).

export default function PaginaBaseDatos() {
  const cliente = useQueryClient();
  const [acceso, setAcceso] = useState<VerificarCodigoRespuesta | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const olvidar = useCallback(() => cliente.removeQueries({ queryKey: clavesBd.todo }), [cliente]);
  const vencido = useCallback(() => {
    setAcceso(null);
    setAviso('La verificación venció. Ingresa el código nuevo que te enviamos.');
    olvidar();
  }, [olvidar]);

  // Al salir de la pestaña no queda nada en memoria
  useEffect(() => olvidar, [olvidar]);

  // El token vence a los 15 minutos aunque se siga en la pestaña
  useEffect(() => {
    if (!acceso) return;
    const espera = setTimeout(vencido, Math.max(0, Date.parse(acceso.expira) - Date.now()));
    return () => clearTimeout(espera);
  }, [acceso, vencido]);

  return (
    <Section as="article" className="smo-admin smo-admin--ancho">
      <header className="smo-admin__cabecera">
        <div>
          <Heading className="smo-pagina__titulo">Base de datos</Heading>
          <p className="smo-admin__descripcion">
            Tablas del sistema tal como están en la base. Los catálogos se pueden editar; el resto
            es de solo lectura. Todo queda en la auditoría.
          </p>
        </div>
      </header>

      {acceso ? (
        <ExploradorBd token={acceso.token} onVencido={vencido} />
      ) : (
        // key: al vencer se monta de nuevo y pide otro código
        <VerificacionBd
          key={aviso ?? 'inicio'}
          aviso={aviso}
          onVerificado={(nuevo) => {
            setAviso(null);
            setAcceso(nuevo);
          }}
        />
      )}
    </Section>
  );
}
