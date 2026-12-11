import type { Star } from '../contracts.ts';
import { stars } from './stars.ts';

// Original chart joins between these Hipparcos entries. These are visual
// guides to prominent patterns. They do not delimit official IAU regions.
const chains: readonly (readonly number[])[] = [
  // Aries, Taurus (horns and the Hyades V), Gemini and Cancer.
  [8832, 8903, 9884, 13209],
  [25428, 20889, 20455, 20205, 20894, 21421, 26451],
  [20205, 18724, 15900],
  [29655, 30343, 32246, 36850, 37826, 35550, 34088, 31681],
  [35550, 35350, 32362],
  [40526, 42911, 42806, 43103],
  [42911, 44066],
  // Leo's sickle and hindquarters, Virgo, Libra.
  [47908, 48455, 50335, 50583, 49583, 49669, 54879, 57632, 54872, 50583],
  [54872, 54879],
  [57757, 60129, 61941, 63090, 63608],
  [61941, 65474, 66249, 63090],
  [72622, 74785, 76333, 72622, 73714],
  [76333, 76470],
  // Scorpius, Ophiuchus and Sagittarius's teapot.
  [78820, 78401, 78265],
  [78401, 80112, 80763, 81266, 82396, 82514, 82729, 84143, 86228, 87073, 86670, 85927],
  [79593, 80883, 83000, 86032, 86742, 88048, 84012, 81377, 79882, 79593],
  [88635, 89931, 90496, 92041, 92855, 93506, 90185, 89931],
  [88635, 90185],
  [92041, 93506],
  // Capricornus, Aquarius and Pisces (circlet, cords, northern fish).
  [100064, 100345, 102485, 102978, 104234, 105881, 106985, 107556, 105515, 104139, 100345],
  [102618, 106278, 109074, 110395, 110960, 111497],
  [110960, 112961, 113136, 114341],
  [114971, 115830, 116771, 118268, 116928, 114971],
  [118268, 3786, 4906, 7884, 9487, 8198, 7097],
  // Two recognizable adjoining constellations near the opening plate.
  [27989, 26727, 26311, 25930, 25336, 26207, 27989],
  [25930, 24436, 27366, 26727],
  [24608, 28360, 28380, 25428, 23015, 24608],
];
const byHip = new Map(stars.filter((star) => star.hip !== 0).map((star) => [star.hip, star]));
export const asterisms: readonly (readonly [Star, Star])[] = chains.flatMap((chain) =>
  chain.slice(1).map((id, index) => {
    const start = byHip.get(chain[index]);
    const end = byHip.get(id);
    if (!start || !end) throw new Error(`Missing asterism endpoint ${chain[index]}–${id}`);
    return [start, end] as const;
  }),
);
