/** Escapa texto para insertarlo en HTML (los datos vienen de la base, nunca se confía en ellos). */
export const h = (valor: unknown): string =>
  String(valor ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
