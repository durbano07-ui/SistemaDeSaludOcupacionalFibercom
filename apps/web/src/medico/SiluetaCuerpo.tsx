import { Close } from '@carbon/icons-react';
import { Button, TextInput } from '@carbon/react';
import { type ParteCuerpo, PARTES_CUERPO } from '@smo/shared';
import type { KeyboardEvent } from 'react';

// Silueta para el examen físico: se marcan una o varias partes del cuerpo y, por cada una, se
// escribe la novedad encontrada (o se deja vacía). Vista frontal y posterior.

/**
 * Óvalo como trazo SVG (para que todas las partes sean `<path>`). Radios y banderas van separados
 * por espacios: así `reflejar` solo mueve los puntos "x,y".
 */
const ovalo = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx},${cy} A${rx} ${ry} 0 1 0 ${cx + rx},${cy} A${rx} ${ry} 0 1 0 ${cx - rx},${cy}Z`;

/** Refleja un trazo de coordenadas absolutas (M, L, C, Q) respecto del eje central (x = 100). */
const reflejar = (d: string) =>
  d.replace(
    /(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g,
    (_t, x: string, y: string) => `${200 - Number(x)},${y}`,
  );

// Lado izquierdo del dibujo; el derecho es su reflejo.
const HOMBRO = 'M86,73 L76,82 L75,104 L53,104 C51,96 52,88 57,82 C62,77 72,74 86,73Z';
const BRAZO = 'M53,104 L75,104 C73,121 71,137 70,152 L52,152 C50,137 51,121 53,106Z';
const ANTEBRAZO = 'M52,152 L70,152 C69,172 67,190 64,209 L50,209 C48,190 49,172 52,152Z';
const MANO = [
  'M50,209 L64,209 C67,216 67,224 64,232 C62,238 58,241 55,241 C51,241 48,236 47,230 C46,223 47,215 50,210Z',
  'M50,214 C46,216 44,220 45,225 C46,227 48,227 49,225Z',
];
const MUSLO = 'M75,214 L99,214 C99,240 98,264 97,290 L79,290 C77,264 75,240 75,214Z';
const RODILLA = ovalo(88, 297, 10.5, 8.5);
const PIERNA =
  'M79,304 L97,304 C98,318 97,334 95,350 C94,362 93,372 92,378 L82,378 C80,370 79,360 79,350 C77,334 77,318 79,304Z';
const PIE = 'M82,378 L92,378 C94,386 94,392 92,396 C88,400 80,400 76,397 C74,394 77,388 82,378Z';

const CABEZA = [
  ovalo(79, 35, 4, 7), // orejas
  ovalo(121, 35, 4, 7),
  'M100,8 C113,8 121,18 121,32 C121,46 113,60 100,61 C87,60 79,46 79,32 C79,18 87,8 100,8Z',
];
const CUELLO = 'M92,57 C93,63 92,68 90,73 L110,73 C108,68 107,63 108,57Z';
const TRONCO_ALTO = 'M86,73 L114,73 L124,82 C124,100 123,120 121,137 L79,137 C77,120 76,100 76,82Z';
const TRONCO_BAJO = 'M79,137 L121,137 C120,152 120,166 122,181 L78,181 C80,166 80,152 79,137Z';
const CADERA =
  'M78,181 L122,181 C125,192 126,204 125,214 L101,214 L100,207 L99,214 L75,214 C74,204 75,192 78,181Z';

/**
 * Partes de una vista (viewBox 0 0 200 410), cada una con uno o más trazos. `izq`/`der` son las
 * partes del lado izquierdo y derecho del dibujo: de frente, el lado derecho del paciente queda a
 * la izquierda del dibujo.
 */
function formasVista(vista: 'frontal' | 'posterior'): [ParteCuerpo, string[]][] {
  const frente = vista === 'frontal';
  const izq = (derecha: ParteCuerpo, izquierda: ParteCuerpo) => (frente ? derecha : izquierda);
  const der = (derecha: ParteCuerpo, izquierda: ParteCuerpo) => (frente ? izquierda : derecha);
  const par = (
    derecha: ParteCuerpo,
    izquierda: ParteCuerpo,
    trazos: string[],
  ): [ParteCuerpo, string[]][] => [
    [izq(derecha, izquierda), trazos],
    [der(derecha, izquierda), trazos.map(reflejar)],
  ];
  return [
    ['cabeza', CABEZA],
    ['cuello', [CUELLO]],
    ...par('hombro_derecho', 'hombro_izquierdo', [HOMBRO]),
    [frente ? 'torax' : 'espalda_alta', [TRONCO_ALTO]],
    [frente ? 'abdomen' : 'espalda_baja', [TRONCO_BAJO]],
    [frente ? 'pelvis' : 'gluteos', [CADERA]],
    ...par('brazo_derecho', 'brazo_izquierdo', [BRAZO]),
    ...par('antebrazo_derecho', 'antebrazo_izquierdo', [ANTEBRAZO]),
    ...par('mano_derecha', 'mano_izquierda', MANO),
    ...par('muslo_derecho', 'muslo_izquierdo', [MUSLO]),
    ...par('rodilla_derecha', 'rodilla_izquierda', [RODILLA]),
    ...par('pierna_derecha', 'pierna_izquierda', [PIERNA]),
    ...par('pie_derecho', 'pie_izquierdo', [PIE]),
  ];
}

/** Rasgos que solo decoran (no se pueden tocar): cabello, rostro, ombligo, columna. */
function Rasgos({ vista }: { vista: 'frontal' | 'posterior' }) {
  if (vista === 'posterior') {
    return (
      <g className="smo-silueta__rasgos" aria-hidden="true">
        <path
          className="smo-silueta__cabello"
          d="M79,34 C79,15 88,7 100,7 C112,7 121,15 121,34 C121,44 118,50 114,55 C108,52 92,52 86,55 C82,50 79,44 79,34Z"
        />
        <path d="M100,78 L100,176" />
        <path d="M84,98 Q90,94 95,100 M116,98 Q110,94 105,100" />
      </g>
    );
  }
  return (
    <g className="smo-silueta__rasgos" aria-hidden="true">
      <path
        className="smo-silueta__cabello"
        d="M79,31 C78,15 88,7 100,7 C112,7 122,15 121,31 C117,22 110,17 100,18 C93,18 86,21 79,31Z"
      />
      <path d="M87,27 Q91,25 95,27 M105,27 Q109,25 113,27" />
      <ellipse className="smo-silueta__ojo" cx="91" cy="33" rx="2.2" ry="1.6" />
      <ellipse className="smo-silueta__ojo" cx="109" cy="33" rx="2.2" ry="1.6" />
      <path d="M100,35 L98,42 Q100,44 102,42" />
      <path d="M94,49 Q100,53 106,49" />
      <path d="M88,86 Q94,90 100,88 Q106,90 112,86" />
      <circle className="smo-silueta__ojo" cx="100" cy="166" r="1.3" />
    </g>
  );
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
        {formasVista(nombre).map(([parte, trazos]) => (
          <g
            key={parte}
            className={`smo-silueta__parte${marcada(parte) ? ' smo-silueta__parte--marcada' : ''}`}
            role="checkbox"
            aria-checked={marcada(parte)}
            aria-label={`${NOMBRES[parte]} (vista ${nombre})`}
            tabIndex={0}
            onClick={() => alternar(parte)}
            onKeyDown={teclado(parte)}
          >
            <title>{NOMBRES[parte]}</title>
            {trazos.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
        ))}
        <Rasgos vista={nombre} />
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
