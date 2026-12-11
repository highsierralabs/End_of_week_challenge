import type { Star } from '../contracts.ts';
import rows from './stars-data.json' with { type: 'json' };

/** HYG 4.1 subset, CC BY-SA 4.0. Provenance and transformation in references/sky. */
export interface CatalogStar extends Star {
  hip: number;
}

export const stars: readonly CatalogStar[] = rows.map((row) => {
  const [ra, dec, mag, name, group, hip] = row as [number, number, number, string, string, number];
  return { ra, dec, mag, name, group, hip };
});
