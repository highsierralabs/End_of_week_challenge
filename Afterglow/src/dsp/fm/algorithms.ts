// These graphs drive both the panel diagrams and the phase modulation matrix.
// Operator numbers match the panel, and every modulation edge runs from a higher number to a lower one.

interface Algorithm {
  readonly carriers: readonly number[];
  readonly mods: readonly (readonly [from: number, to: number])[];
}

export const FM_ALGORITHMS: readonly Algorithm[] = [
  { carriers: [1], mods: [[4, 3], [3, 2], [2, 1]] }, // 4 -> 3 -> 2 -> 1 -> out
  { carriers: [1, 3], mods: [[2, 1], [4, 3]] },      // (2 -> 1) + (4 -> 3) -> out
  { carriers: [1], mods: [[4, 1], [3, 1], [2, 1]] }, // (4 + 3 + 2) -> 1 -> out
  { carriers: [1, 2, 3], mods: [[4, 1], [4, 2], [4, 3]] }, // 4 -> (1, 2, 3) -> out
  { carriers: [1, 2], mods: [[4, 3], [3, 2]] },      // (4 -> 3 -> 2) + 1 -> out
  { carriers: [1, 2, 3], mods: [[4, 3]] },           // (4 -> 3) + 2 + 1 -> out
  { carriers: [1, 2, 3, 4], mods: [] },               // 1 + 2 + 3 + 4 -> out
  { carriers: [1, 2], mods: [[4, 3], [3, 1], [3, 2]] }, // 4 -> 3 -> (1, 2) -> out
];

// A triangular matrix needs just six edge weights. The last four weights mix carriers 1 to 4.
export const ROUTES = FM_ALGORITHMS.map(({ carriers, mods }) => {
  const weights = new Float64Array(10);
  for (const [from, to] of mods) weights[((from - 1) * (from - 2)) / 2 + to - 1] = 1;
  for (const number of carriers) weights[6 + number - 1] = 1 / Math.sqrt(carriers.length);
  return weights;
});
