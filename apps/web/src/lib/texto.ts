/** Sin tildes ni mayúsculas, para buscar. */
export const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('es');

/**
 * Texto del botón que marca o desmarca a todos los de una lista: «Marcar todo» / «Desmarcar todo»
 * y, con una búsqueda o un filtro, solo los mostrados. Igual en la matrícula y en la asistencia.
 */
export const textoMarcarTodo = (todosMarcados: boolean, filtrado: boolean, mostrados: number) =>
  `${todosMarcados ? 'Desmarcar' : 'Marcar'} ${filtrado ? `los ${mostrados} mostrados` : 'todo'}`;
