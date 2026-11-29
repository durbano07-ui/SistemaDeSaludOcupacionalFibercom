import { Close } from '@carbon/icons-react';
import { Button, TextInput } from '@carbon/react';
import { type ParteCuerpo, PARTES_CUERPO } from '@smo/shared';
import type { KeyboardEvent } from 'react';

// Silueta para el examen físico: se marcan una o varias partes del cuerpo y, por cada una, se
// escribe la novedad encontrada (o se deja vacía). Vista frontal y posterior.

type Forma =
  | { tipo: 'elipse'; cx: number; cy: number; rx: number; ry: number }
  | { tipo: 'rect'; x: number; y: number; w: number; h: number; r: number };

const elipse = (cx: number, cy: number, rx: number, ry: number): Forma => ({
  tipo: 'elipse',
  cx,
  cy,
  rx,
  ry,
});
const rect = (x: number, y: number, w: number, h: number, r: number): Forma => ({
  tipo: 'rect',
  x,
  y,
  w,
  h,
  r,
});

/**
 * Formas de una vista (viewBox 0 0 200 410). `izq`/`der` son las partes del lado izquierdo y
 * derecho del dibujo: de frente, el lado derecho del paciente queda a la izquierda del dibujo.
 */
function formasVista(vista: 'frontal' | 'posterior'): [ParteCuerpo, Forma][] {
  const frente = vista === 'frontal';
  const izq = (derecha: ParteCuerpo, izquierda: ParteCuerpo) => (frente ? derecha : izquierda);
  const der = (derecha: ParteCuerpo, izquierda: ParteCuerpo) => (frente ? izquierda : derecha);
  return [
    ['cabeza', elipse(100, 32, 22, 27)],
    ['cuello', rect(90, 57, 20, 15, 4)],
    [izq('hombro_derecho', 'hombro_izquierdo'), rect(50, 72, 26, 22, 10)],
    [der('hombro_derecho', 'hombro_izquierdo'), rect(124, 72, 26, 22, 10)],
    [frente ? 'torax' : 'espalda_alta', rect(78, 72, 44, 64, 8)],
    [frente ? 'abdomen' : 'espalda_baja', rect(78, 138, 44, 46, 6)],
    [frente ? 'pelvis' : 'gluteos', rect(76, 186, 48, 30, 9)],
    [izq('brazo_derecho', 'brazo_izquierdo'), rect(50, 96, 22, 56, 10)],
    [der('brazo_derecho', 'brazo_izquierdo'), rect(128, 96, 22, 56, 10)],
    [izq('antebrazo_derecho', 'antebrazo_izquierdo'), rect(46, 154, 21, 56, 10)],
    [der('antebrazo_derecho', 'antebrazo_izquierdo'), rect(133, 154, 21, 56, 10)],
    [izq('mano_derecha', 'mano_izquierda'), elipse(55, 224, 11, 13)],
    [der('mano_derecha', 'mano_izquierda'), elipse(145, 224, 11, 13)],
    [izq('muslo_derecho', 'muslo_izquierdo'), rect(76, 218, 23, 70, 11)],
    [der('muslo_derecho', 'muslo_izquierdo'), rect(101, 218, 23, 70, 11)],
    [izq('rodilla_derecha', 'rodilla_izquierda'), elipse(87, 299, 12, 10)],
    [der('rodilla_derecha', 'rodilla_izquierda'), elipse(113, 299, 12, 10)],
    [izq('pierna_derecha', 'pierna_izquierda'), rect(77, 310, 20, 68, 9)],
    [der('pierna_derecha', 'pierna_izquierda'), rect(103, 310, 20, 68, 9)],
    [izq('pie_derecho', 'pie_izquierdo'), elipse(85, 391, 13, 8)],
    [der('pie_derecho', 'pie_izquierdo'), elipse(115, 391, 13, 8)],
  ];
}

const NOMBRES = Object.fromEntries(PARTES_CUERPO.map((p) => [p.id, p.nombre])) as Record<
  ParteCuerpo,
  string
>;

export type NovedadesCuerpo = Partial<Record<ParteCuerpo, string>>;

interface SiluetaCuerpoProps {
  /** Partes marcadas → novedad escrita ('' si todavía no tiene). */
  valor: NovedadesCuerpo;
  onCambiar: (valor: NovedadesCuerpo) => void;
}

export function SiluetaCuerpo({ valor, onCambiar }: SiluetaCuerpoProps) {
  const marcada = (parte: ParteCuerpo) => parte in valor;

  const alternar = (parte: ParteCuerpo) => {
    const { [parte]: _quitada, ...resto } = valor;
    onCambiar(marcada(parte) ? resto : { ...valor, [parte]: '' });
  };

  const teclado = (parte: ParteCuerpo) => (evento: KeyboardEvent) => {
    if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      alternar(parte);
    }
  };

  const vista = (nombre: 'frontal' | 'posterior') => (
    <figure className="smo-silueta__vista">
      <svg viewBox="0 0 200 410" role="group" aria-label={`Vista ${nombre}`}>
        {formasVista(nombre).map(([parte, forma]) => {
          const propiedades = {
            className: `smo-silueta__parte${marcada(parte) ? ' smo-silueta__parte--marcada' : ''}`,
            role: 'checkbox',
            'aria-checked': marcada(parte),
            'aria-label': `${NOMBRES[parte]} (vista ${nombre})`,
            tabIndex: 0,
            onClick: () => alternar(parte),
            onKeyDown: teclado(parte),
          };
          return forma.tipo === 'elipse' ? (
            <ellipse
              key={parte}
              cx={forma.cx}
              cy={forma.cy}
              rx={forma.rx}
              ry={forma.ry}
              {...propiedades}
            >
              <title>{NOMBRES[parte]}</title>
            </ellipse>
          ) : (
            <rect
              key={parte}
              x={forma.x}
              y={forma.y}
              width={forma.w}
              height={forma.h}
              rx={forma.r}
              {...propiedades}
            >
              <title>{NOMBRES[parte]}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption>{nombre === 'frontal' ? 'Frente' : 'Espalda'}</figcaption>
    </figure>
  );

  const marcadas = PARTES_CUERPO.filter((p) => marcada(p.id));

  return (
    <div className="smo-silueta">
      <div className="smo-silueta__figuras">
        {vista('frontal')}
        {vista('posterior')}
      </div>
      <div className="smo-silueta__novedades">
        {marcadas.length === 0 ? (
          <p className="smo-ayuda">
            Toca una parte del cuerpo para registrar una novedad. Puedes marcar varias.
          </p>
        ) : (
          marcadas.map(({ id, nombre }) => (
            <div key={id} className="smo-silueta__novedad">
              <TextInput
                id={`examen-${id}`}
                labelText={nombre}
                placeholder="Novedad (déjala vacía si no hay)"
                maxLength={300}
                value={valor[id] ?? ''}
                onChange={(e) => onCambiar({ ...valor, [id]: e.target.value })}
              />
              <Button
                kind="ghost"
                size="md"
                hasIconOnly
                renderIcon={Close}
                iconDescription={`Quitar ${nombre}`}
                tooltipPosition="left"
                onClick={() => alternar(id)}
              />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
