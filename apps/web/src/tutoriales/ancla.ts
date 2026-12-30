import type { CodigoAncla } from '@smo/shared';

/**
 * Atributos para marcar un elemento que los tutoriales pueden resaltar. El código tiene que estar
 * en ANCLAS_TUTORIAL (@smo/shared), que es la lista que ve el administrador.
 */
export const ancla = (codigo: CodigoAncla) => ({ 'data-tutorial': codigo });

export const ATRIBUTO_ANCLA = 'data-tutorial';
