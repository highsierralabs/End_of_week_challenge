// The post stage's front door (plan T06): what other plans may use of it. The layers
// themselves are found by the registry in layer.ts and need no import.
//
// The one thing to know before changing anything: `TONEMAP_CHUNK` is the chunk the contracts
// name `tonemap` (src/contracts/render.ts, `GLSL_CHUNKS`). A layer that draws after tone
// mapping and needs a colour to match the picture includes it; nothing else should tone map.
export { BLOOM_DISPLAY_CEILING, BLOOM_DOWN_TAPS, BLOOM_MAX_LEVELS, BLOOM_MIN_SIDE, BLOOM_SPREAD, BLOOM_UP_TAPS, BLOOM_WEIGHT, bloomCeiling, bloomLevelCount, bloomLimit, bloomSide, type Tap } from './bloom';
export {
  ADAPT_BRIGHTEN_S,
  ADAPT_DARKEN_S,
  EXPOSURE_KEY,
  EXPOSURE_LIMIT_STOPS,
  EXPOSURE_SKY_STOPS,
  EXPOSURE_STARS_STOPS,
  METER_DISPLAY_RANGE_STOPS,
  METER_RANGE_STOPS,
  STARFIELD_PATCH_MAX,
  autoExposureStops,
  clampStops,
  easeExposure,
  exposureFactor,
  exposureStops,
  luminance,
  meterFrame,
  meterLuminance,
  meterRangeStops,
  skyCeilingStops,
  type MeterReading,
} from './exposure';
export { TONEMAP_CHUNK } from './post.glsl';
export { runPostSelfTest } from './selftest';
export { postControls, type PostControls, type PostSettings } from './state';
export {
  CURVES,
  DEFAULT_CURVE,
  TONEMAP_DESATURATION,
  TONEMAP_MAX_IN,
  TONEMAP_START,
  ditherAmplitude,
  ditherTriangle,
  ditheredCode,
  hash32,
  linearToSrgb,
  tonemap,
  tonemapCurve,
  tonemapCurveFilmic,
  tonemapCurveNeutral,
  type CurveId,
  type Rgb,
} from './tonemap';
