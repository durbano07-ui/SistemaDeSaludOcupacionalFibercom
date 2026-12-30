import { Add, Edit, Help, Play, TrashCan } from '@carbon/icons-react';
import {
  Button,
  ComposedModal,
  Heading,
  InlineNotification,
  ModalBody,
  ModalFooter,
  ModalHeader,
  Search,
  Section,
  SkeletonText,
  Tag,
  Tile,
} from '@carbon/react';
import {
  ANCLAS_TUTORIAL,
  MODULOS_TUTORIAL,
  NOMBRE_MODULO_TUTORIAL,
  type Tutorial,
} from '@smo/shared';
import { useState } from 'react';
import { useLocation } from 'react-router';

import { useAuth } from '../auth/useAuth';
import { ErrorApi } from '../lib/api';
import { useEliminarTutorial, useTutoriales } from '../lib/consultas-tutoriales';
import { ancla } from './ancla';
import { useIniciarGuia } from './contexto-guia';
import { ModalTutorial } from './ModalTutorial';

// Tutoriales: guías interactivas. El usuario elige uno y el sistema lo lleva por la pantalla real,
// paso a paso. Cada quien ve los de los módulos que tiene permitidos; el administrador además los
// crea, edita y elimina.

const mensajeDeError = (error: unknown) =>
  error instanceof ErrorApi ? error.message : 'No se pudo completar. Inténtalo de nuevo.';

/** Texto en minúsculas y sin tildes, para buscar «atencion» y encontrar «Atención». */
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es');

const coincide = (t: Tutorial, termino: string) =>
  [t.titulo, t.resumen ?? '', ...t.pasos.map((p) => p.texto)].some((texto) =>
    normalizar(texto).includes(termino),
  );

/** Un tutorial solo se recorre en las pantallas de este layout (/medico o /admin). */
const sePuedeRecorrer = (t: Tutorial, layout: string) =>
  t.pasos.every((p) => {
    const ruta = p.ancla ? ANCLAS_TUTORIAL[p.ancla].ruta : null;
    return ruta === null || ruta.startsWith(layout);
  });

const pasos = (n: number) => (n === 1 ? '1 paso' : `${n} pasos`);

type Accion = { tipo: 'crear' } | { tipo: 'editar' | 'eliminar'; tutorial: Tutorial };

export default function PantallaTutoriales() {
  const editor = useAuth().usuario?.rol.codigo === 'administrador';
  const layout = useLocation().pathname.startsWith('/admin') ? '/admin' : '/medico';
  const iniciarGuia = useIniciarGuia();
  const consulta = useTutoriales();
  const [filtro, setFiltro] = useState('');
  const [accion, setAccion] = useState<Accion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const tutoriales = consulta.data ?? [];
  const termino = normalizar(filtro.trim());
  const visibles = termino ? tutoriales.filter((t) => coincide(t, termino)) : tutoriales;
  const grupos = MODULOS_TUTORIAL.map((modulo) => ({
    modulo,
    lista: visibles.filter((t) => t.modulo === modulo),
  })).filter((g) => g.lista.length > 0);

  const terminar = (mensaje: string) => {
    setAccion(null);
    setAviso(mensaje);
  };

  return (
    <Section as="article" className="smo-admin smo-tutoriales">
      <header className="smo-admin__cabecera">
        <div>
          <Heading className="smo-pagina__titulo">Tutoriales</Heading>
          <p className="smo-admin__descripcion">
            Elige lo que necesitas hacer y pulsa «Iniciar»: el sistema te guía paso a paso en la
            pantalla.
          </p>
        </div>
        {editor && (
          <Button
            {...ancla('tutoriales.nuevo')}
            renderIcon={Add}
            onClick={() => {
              setAviso(null);
              setAccion({ tipo: 'crear' });
            }}
          >
            Nuevo tutorial
          </Button>
        )}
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

      <Search
        id="buscar-tutorial"
        size="lg"
        labelText="Buscar un tutorial"
        placeholder="¿Qué necesitas hacer? Por ejemplo, registrar una atención"
        value={filtro}
        onChange={(e) => setFiltro(e.target.value)}
        closeButtonLabelText="Limpiar búsqueda"
      />

      {consulta.isPending ? (
        <SkeletonText paragraph lineCount={6} />
      ) : consulta.isError ? (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title="No se pudieron cargar los tutoriales"
          subtitle="Inténtalo de nuevo."
        />
      ) : grupos.length === 0 ? (
        <div className="smo-admin__vacio">
          <Help size={32} aria-hidden="true" />
          <p>
            {tutoriales.length === 0
              ? 'Todavía no hay tutoriales.'
              : `Ningún tutorial coincide con «${filtro.trim()}».`}
          </p>
        </div>
      ) : (
        grupos.map(({ modulo, lista }) => (
          <Section key={modulo} as="section" className="smo-tutoriales__grupo">
            <Heading className="smo-tutoriales__modulo">{NOMBRE_MODULO_TUTORIAL[modulo]}</Heading>
            <ul className="smo-tutoriales__lista">
              {lista.map((t) => {
                const recorrible = sePuedeRecorrer(t, layout);
                return (
                  <li key={t.id}>
                    <Tile className="smo-contenedor smo-tutoriales__tarjeta">
                      <div className="smo-tutoriales__datos">
                        <h4 className="smo-tutoriales__titulo">{t.titulo}</h4>
                        {t.resumen && <p className="smo-tutoriales__resumen">{t.resumen}</p>}
                        <p className="smo-ayuda">
                          {pasos(t.pasos.length)}
                          {!recorrible && ' · Se prueba con una cuenta de médico'}
                        </p>
                      </div>
                      <div className="smo-tutoriales__acciones">
                        {!t.publicado && (
                          <Tag size="sm" type="warm-gray">
                            Borrador
                          </Tag>
                        )}
                        {editor && (
                          <>
                            <Button
                              kind="ghost"
                              size="sm"
                              hasIconOnly
                              renderIcon={Edit}
                              iconDescription={`Editar ${t.titulo}`}
                              tooltipPosition="left"
                              onClick={() => {
                                setAviso(null);
                                setAccion({ tipo: 'editar', tutorial: t });
                              }}
                            />
                            <Button
                              kind="ghost"
                              size="sm"
                              hasIconOnly
                              renderIcon={TrashCan}
                              iconDescription={`Eliminar ${t.titulo}`}
                              tooltipPosition="left"
                              onClick={() => {
                                setAviso(null);
                                setAccion({ tipo: 'eliminar', tutorial: t });
                              }}
                            />
                          </>
                        )}
                        <Button
                          size="sm"
                          renderIcon={Play}
                          disabled={!recorrible}
                          aria-label={`Iniciar ${t.titulo}`}
                          onClick={() => iniciarGuia({ titulo: t.titulo, pasos: t.pasos })}
                        >
                          Iniciar
                        </Button>
                      </div>
                    </Tile>
                  </li>
                );
              })}
            </ul>
          </Section>
        ))
      )}

      {accion?.tipo === 'eliminar' ? (
        <ModalEliminar
          tutorial={accion.tutorial}
          onCerrar={() => setAccion(null)}
          onEliminado={() => terminar(`Tutorial «${accion.tutorial.titulo}» eliminado`)}
        />
      ) : accion ? (
        <ModalTutorial
          tutorial={accion.tipo === 'editar' ? accion.tutorial : null}
          onCerrar={() => setAccion(null)}
          onGuardado={(t) =>
            terminar(
              accion.tipo === 'crear'
                ? `Tutorial «${t.titulo}» creado`
                : `Tutorial «${t.titulo}» guardado`,
            )
          }
        />
      ) : null}
    </Section>
  );
}

function ModalEliminar({
  tutorial,
  onCerrar,
  onEliminado,
}: {
  tutorial: Tutorial;
  onCerrar: () => void;
  onEliminado: () => void;
}) {
  const eliminar = useEliminarTutorial();
  return (
    <ComposedModal
      open
      size="xs"
      className="smo-modal"
      aria-label="Eliminar tutorial"
      onClose={onCerrar}
    >
      <ModalHeader title="Eliminar tutorial" iconDescription="Cerrar" closeModal={onCerrar} />
      <ModalBody>
        <p>
          ¿Eliminar el tutorial <strong>{tutorial.titulo}</strong>? Esta acción no se puede
          deshacer. Si solo quieres ocultarlo, edítalo y desmarca «Publicado».
        </p>
        {eliminar.isError && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="No se eliminó el tutorial"
            subtitle={mensajeDeError(eliminar.error)}
          />
        )}
      </ModalBody>
      <ModalFooter className="smo-modal__pie">
        <Button kind="secondary" disabled={eliminar.isPending} onClick={onCerrar}>
          Cancelar
        </Button>
        <Button
          kind="danger"
          disabled={eliminar.isPending}
          onClick={() => eliminar.mutate(tutorial.id, { onSuccess: onEliminado })}
        >
          Eliminar
        </Button>
      </ModalFooter>
    </ComposedModal>
  );
}
