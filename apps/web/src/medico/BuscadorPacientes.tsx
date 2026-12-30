import { ChevronRight, Search as IconoBuscar } from '@carbon/icons-react';
import { Button, InlineLoading, InlineNotification, TextInput } from '@carbon/react';
import { useState } from 'react';

import { useBusquedaPacientes, useRetardado } from '../lib/consultas-medico';
import { ancla } from '../tutoriales/ancla';

interface BuscadorPacientesProps {
  /** id del campo de búsqueda (único en la página: el modal y la pantalla de inicio conviven). */
  id: string;
  onSeleccionar: (idPaciente: number) => void;
  /** Recibe el foco al abrir el modal de Carbon. */
  focoEnModal?: boolean;
}

/** Búsqueda de pacientes en vivo (desde 2 caracteres, 300 ms) con la lista de resultados. */
export function BuscadorPacientes({ id, onSeleccionar, focoEnModal }: BuscadorPacientesProps) {
  const [texto, setTexto] = useState('');
  const [inmediato, setInmediato] = useState<string | null>(null);
  const retardado = useRetardado(texto, 300);
  // Enter o "Buscar" buscan sin esperar los 300 ms
  const termino = (inmediato ?? retardado).trim();
  const consulta = useBusquedaPacientes(termino);
  const escrito = texto.trim();
  const escribiendo = escrito !== termino && escrito.length >= 2;
  const resultados = consulta.data ?? [];

  return (
    <>
      <form
        {...ancla('atenciones.buscar-paciente')}
        role="search"
        className="smo-busqueda"
        onSubmit={(evento) => {
          evento.preventDefault();
          setInmediato(texto);
        }}
      >
        <TextInput
          id={id}
          labelText="Buscar por cédula, nombres o apellidos"
          placeholder="Escribe al menos 2 caracteres"
          value={texto}
          autoComplete="off"
          data-modal-primary-focus={focoEnModal || undefined}
          onChange={(evento) => {
            setTexto(evento.target.value);
            setInmediato(null);
          }}
        />
        <Button type="submit" kind="primary" size="md" renderIcon={IconoBuscar}>
          Buscar
        </Button>
      </form>

      <div className="smo-busqueda__estado" aria-live="polite">
        {escrito.length === 0 ? null : escrito.length < 2 ? (
          <p className="smo-ayuda">Escribe al menos 2 caracteres para buscar.</p>
        ) : escribiendo || consulta.isFetching ? (
          <InlineLoading description="Buscando…" />
        ) : consulta.isError ? (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se pudo buscar"
            subtitle="Revisa tu conexión e inténtalo de nuevo."
          />
        ) : consulta.isSuccess && resultados.length === 0 ? (
          <p className="smo-ayuda">Sin resultados para «{termino}».</p>
        ) : null}
      </div>

      {resultados.length > 0 && !escribiendo && escrito.length >= 2 && (
        <div className="smo-resultados">
          <div className="smo-resultados__cabecera" aria-hidden="true">
            <span>Apellidos y nombres</span>
            <span>Base</span>
          </div>
          {/* Cada fila es un botón: se abre el paciente con clic, Enter o espacio */}
          <ul aria-label="Pacientes encontrados">
            {resultados.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="smo-resultados__fila"
                  aria-label={`${p.apellidos} ${p.nombres}, base ${p.base}`}
                  onClick={() => onSeleccionar(p.id)}
                >
                  <span>
                    {p.apellidos} {p.nombres}
                  </span>
                  <span>{p.base}</span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
