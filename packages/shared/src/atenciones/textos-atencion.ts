// Textos que el formulario "Nueva atención" arma solo: el tratamiento (a partir de la receta) y el
// examen físico (a partir de las partes del cuerpo marcadas en la silueta).

/** Partes del cuerpo de la silueta del examen físico, en el orden en que se escriben. */
export const PARTES_CUERPO = [
  { id: 'cabeza', nombre: 'Cabeza' },
  { id: 'cuello', nombre: 'Cuello' },
  { id: 'hombro_derecho', nombre: 'Hombro derecho' },
  { id: 'hombro_izquierdo', nombre: 'Hombro izquierdo' },
  { id: 'torax', nombre: 'Tórax' },
  { id: 'espalda_alta', nombre: 'Espalda alta (dorsal)' },
  { id: 'abdomen', nombre: 'Abdomen' },
  { id: 'espalda_baja', nombre: 'Espalda baja (lumbar)' },
  { id: 'pelvis', nombre: 'Pelvis' },
  { id: 'gluteos', nombre: 'Glúteos' },
  { id: 'brazo_derecho', nombre: 'Brazo derecho' },
  { id: 'brazo_izquierdo', nombre: 'Brazo izquierdo' },
  { id: 'antebrazo_derecho', nombre: 'Antebrazo derecho' },
  { id: 'antebrazo_izquierdo', nombre: 'Antebrazo izquierdo' },
  { id: 'mano_derecha', nombre: 'Mano derecha' },
  { id: 'mano_izquierda', nombre: 'Mano izquierda' },
  { id: 'muslo_derecho', nombre: 'Muslo derecho' },
  { id: 'muslo_izquierdo', nombre: 'Muslo izquierdo' },
  { id: 'rodilla_derecha', nombre: 'Rodilla derecha' },
  { id: 'rodilla_izquierda', nombre: 'Rodilla izquierda' },
  { id: 'pierna_derecha', nombre: 'Pierna derecha' },
  { id: 'pierna_izquierda', nombre: 'Pierna izquierda' },
  { id: 'pie_derecho', nombre: 'Pie derecho' },
  { id: 'pie_izquierdo', nombre: 'Pie izquierdo' },
] as const;
export type ParteCuerpo = (typeof PARTES_CUERPO)[number]['id'];

/**
 * Examen físico que se guarda: lo general y, debajo, una línea por cada parte marcada que tenga
 * una novedad escrita ("Rodilla derecha: edema leve"). Las partes sin novedad no se escriben.
 */
export function textoExamenFisico(
  general: string,
  novedades: Partial<Record<ParteCuerpo, string>>,
): string {
  const lineas = PARTES_CUERPO.flatMap(({ id, nombre }) => {
    const novedad = novedades[id]?.trim();
    return novedad ? [`${nombre}: ${novedad}`] : [];
  });
  return [general.trim(), ...lineas].filter(Boolean).join('\n');
}

export interface LineaTratamiento {
  medicamento?: string;
  cantidad?: unknown;
  dosis?: string;
  frecuencia?: string;
  duracion?: string;
  indicaciones?: string;
}

/**
 * Tratamiento armado con la receta: una línea por medicamento escrito y, al final, las
 * recomendaciones. "Ibuprofeno 400 mg: 1 tableta cada 8 horas durante 3 días (9). Con comida."
 */
export function textoTratamiento(
  medicamentos: readonly LineaTratamiento[],
  recomendaciones?: string,
): string {
  const lineas = medicamentos.flatMap((m) => {
    const nombre = m.medicamento?.trim();
    if (!nombre) return [];
    const pauta = [
      m.dosis?.trim(),
      m.frecuencia?.trim(),
      m.duracion?.trim() && `durante ${m.duracion.trim()}`,
    ]
      .filter(Boolean)
      .join(' ');
    const cantidad = String(m.cantidad ?? '').trim();
    const indicaciones = m.indicaciones?.trim();
    return [
      `${nombre}${pauta ? `: ${pauta}` : ''}${cantidad ? ` (${cantidad})` : ''}.${indicaciones ? ` ${indicaciones}` : ''}`,
    ];
  });
  const extra = recomendaciones?.trim();
  return [...lineas, ...(extra ? [`Recomendaciones: ${extra}`] : [])].join('\n');
}
