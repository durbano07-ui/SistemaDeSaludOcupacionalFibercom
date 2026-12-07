/** "1 cargo" / "3 cargos". */
export const plural = (n: number, singular: string, varios: string) =>
  `${n} ${n === 1 ? singular : varios}`;
