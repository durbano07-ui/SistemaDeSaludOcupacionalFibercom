// Números como se escriben en Ecuador (coma decimal, punto de miles).

/** 1.234,5 · '—' si no hay valor. */
export function decimal(valor: number | null | undefined, decimales = 1): string {
  return valor === null || valor === undefined
    ? '—'
    : valor.toLocaleString('es-EC', { maximumFractionDigits: decimales });
}

/** 12,5 % · '—' si no hay valor. */
export function porcentaje(valor: number | null | undefined, decimales = 1): string {
  return valor === null || valor === undefined ? '—' : `${decimal(valor, decimales)} %`;
}

/** Megabytes, a partir de bytes: 154 MB. */
export function megabytes(bytes: number | null | undefined): string {
  return bytes === null || bytes === undefined ? '—' : `${decimal(bytes / 1024 ** 2, 0)} MB`;
}

/** Gigabytes, a partir de bytes: 15,5 GB. */
export function gigabytes(bytes: number): string {
  return `${decimal(bytes / 1024 ** 3)} GB`;
}

/** Duración legible: 45 s · 12 min · 3 h 5 min · 2 d 4 h. */
export function duracion(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  if (s < 60) return `${s} s`;
  const minutos = Math.floor(s / 60);
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return minutos % 60 ? `${horas} h ${minutos % 60} min` : `${horas} h`;
  const dias = Math.floor(horas / 24);
  return horas % 24 ? `${dias} d ${horas % 24} h` : `${dias} d`;
}

/** Duración a partir de minutos: 45 min · 1 h 30 min. */
export const duracionMinutos = (minutos: number) => duracion(minutos * 60);
