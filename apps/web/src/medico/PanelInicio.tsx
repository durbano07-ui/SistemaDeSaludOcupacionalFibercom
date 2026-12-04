import { ChevronRight, Time } from '@carbon/icons-react';
import { Tile } from '@carbon/react';
import { useState } from 'react';

import { useAuth } from '../auth/useAuth';
import { leerRecientes } from '../lib/pacientes-recientes';
import { BuscadorPacientes } from './BuscadorPacientes';

/** Lo que ve el médico antes de elegir paciente: la búsqueda y sus pacientes recientes. */
export function PanelInicio({ onSeleccionar }: { onSeleccionar: (idPaciente: number) => void }) {
  const idUsuario = useAuth().usuario?.id ?? 0;
  // Se lee al montar: el panel se vuelve a montar cada vez que no hay paciente abierto
  const [recientes] = useState(() => leerRecientes(idUsuario));

  return (
    <>
      <Tile className="smo-contenedor smo-panel-inicio">
        <h2 className="smo-panel-inicio__titulo">Buscar paciente</h2>
        <BuscadorPacientes id="buscar-paciente-inicio" onSeleccionar={onSeleccionar} />
      </Tile>

      <Tile className="smo-contenedor smo-panel-inicio">
        <h2 className="smo-panel-inicio__titulo">
          <Time size={20} aria-hidden="true" />
          Pacientes recientes
        </h2>
        {recientes.length === 0 ? (
          <p className="smo-ayuda">
            Aquí aparecerán los últimos pacientes que abras, para volver a ellos con un clic.
          </p>
        ) : (
          <ul className="smo-recientes" aria-label="Pacientes recientes">
            {recientes.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="smo-recientes__paciente"
                  onClick={() => onSeleccionar(p.id)}
                >
                  <span>
                    <span className="smo-recientes__nombre">
                      {p.apellidos} {p.nombres}
                    </span>
                    <span className="smo-recientes__base">{p.base}</span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Tile>
    </>
  );
}
