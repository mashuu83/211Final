/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: data-agnostic helpers: seeded randomness, OkLCH color with gamut mapping, low-discrepancy hue ordering, easing and damping.

export type Rgb = readonly [number, number, number];

// ---------------------------------------------------------------------------
// Randomness
// ---------------------------------------------------------------------------
export const createRandom = (seed: number): (() => number) => {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const range = (count: number): number[] =>
  Array.from({ length: count }, (_, index) => index);

// ---------------------------------------------------------------------------
// Maths
// ---------------------------------------------------------------------------
export const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export const lerp = (a: number, b: number, t: number): number =>
  a + (b - a) * t;

export const smoothstep = (
  low: number,
  high: number,
  value: number
): number => {
  const t = clamp((value - low) / (high - low), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Frame-rate independent exponential approach toward a target. */
export const damp = (
  current: number,
  target: number,
  rate: number,
  dt: number
): number => lerp(current, target, 1 - Math.exp(-rate * dt));

export const circularDistance = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
};

/**
 * The step in hue (as a fraction of the wheel) that keeps every listed index
 * offset far apart, so items that sit next to each other never share a color.
 */
export const separatingHueStep = (offsets: readonly number[]): number => {
  const candidates = range(4000).map((index) => 0.05 + (index / 4000) * 0.9);
  const score = (step: number): number =>
    Math.min(
      ...offsets.map((offset) => circularDistance((offset * step) % 1, 0))
    );
  return candidates.reduce((best, step) =>
    score(step) > score(best) ? step : best
  );
};

// ---------------------------------------------------------------------------
// Color
// ---------------------------------------------------------------------------
const oklabToLinearSrgb = (l: number, a: number, b: number): Rgb => {
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3
  ];
};

const inGamut = (rgb: Rgb): boolean =>
  rgb.every((channel) => channel >= -1e-4 && channel <= 1.0001);

/** OkLCH to linear sRGB, lowering chroma until the color fits the sRGB gamut. */
export const oklchToLinear = (
  lightness: number,
  chroma: number,
  hueTurns: number
): Rgb => {
  const angle = hueTurns * Math.PI * 2;
  const toRgb = (c: number): Rgb =>
    oklabToLinearSrgb(lightness, c * Math.cos(angle), c * Math.sin(angle));
  const fitted = range(24).reduce(
    (found, step) => {
      if (found.done) return found;
      const c = chroma * (1 - step / 24);
      const rgb = toRgb(c);
      return inGamut(rgb) ? { done: true, rgb } : found;
    },
    { done: false, rgb: toRgb(0) }
  );
  return fitted.rgb.map((channel) => clamp(channel, 0, 1)) as unknown as Rgb;
};

// ---------------------------------------------------------------------------
// Motion
// ---------------------------------------------------------------------------
export const easeOutCubic = (t: number): number =>
  1 - (1 - clamp(t, 0, 1)) ** 3;

export const easeInOutSine = (t: number): number =>
  -(Math.cos(Math.PI * clamp(t, 0, 1)) - 1) / 2;
