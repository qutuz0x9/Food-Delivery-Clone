// LIKE and ILIKE treat %, _ and \ as special: escape them so user text matches only itself.
const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export const exactPattern = (value: string): string => escapeLike(value);

export const containsPattern = (value: string): string => `%${escapeLike(value)}%`;
