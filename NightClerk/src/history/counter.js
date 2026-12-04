const responseTime = 164e-6;
export const lowExample = 2130;
export const highExample = 13300;
export const maximumInput = 25000;

/** Apparent counts per second in Ludwig's proposed Explorer I flight correction. */
export function apparentRate(inputRate) {
  return inputRate * Math.exp(-inputRate * responseTime);
}
