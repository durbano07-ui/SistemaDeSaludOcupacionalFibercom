import {
  listaTutorialesSchema,
  type Tutorial,
  type TutorialDatos,
  tutorialSchema,
} from '@smo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { enviar, pedir, pedirSinRespuesta } from './api';

// Consultas de los tutoriales: todos los usan; solo el administrador los escribe.

export const clavesTutoriales = { lista: ['tutoriales'] as const };

export function useTutoriales() {
  return useQuery({
    queryKey: clavesTutoriales.lista,
    queryFn: () => pedir('/tutoriales', listaTutorialesSchema),
  });
}

/** Crea un tutorial (sin id) o lo reemplaza (con id). */
export function useGuardarTutorial() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: ({ id, datos }: { id?: number; datos: TutorialDatos }): Promise<Tutorial> =>
      id === undefined
        ? enviar('/tutoriales', tutorialSchema, datos)
        : enviar(`/tutoriales/${id}`, tutorialSchema, datos, 'PUT'),
    onSuccess: () => cliente.invalidateQueries({ queryKey: clavesTutoriales.lista, exact: true }),
  });
}

export function useEliminarTutorial() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => pedirSinRespuesta(`/tutoriales/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) =>
      cliente.setQueryData<Tutorial[]>(clavesTutoriales.lista, (lista = []) =>
        lista.filter((t) => t.id !== id),
      ),
  });
}
