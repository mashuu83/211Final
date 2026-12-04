/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: lays out the clock's anatomy: seeds in a phyllotactic spiral on the receptacle, each with its axis, roll, hue and quirks, plus the pappus bristle template.

import { Quaternion, Vector3 } from "three/webgpu";
import { config } from "../config.js";
import { tokens } from "../tokens.js";
import {
  createRandom,
  oklchToLinear,
  range,
  separatingHueStep,
  type Rgb
} from "../lib/utils.js";

export type SeedPlan = {
  index: number;
  anchor: Vector3;
  axis: Vector3;
  rest: Quaternion;
  tint: Rgb;
  husk: Rgb;
  rand: number;
  beakScale: number;
  openDelay: number;
  /** Breath force, 0 to 1, needed to pull this seed loose at once. */
  grip: number;
};

export type Bristle = {
  azimuth: number;
  elevation: number;
  length: number;
  curl: number;
};

export type Anatomy = {
  seeds: SeedPlan[];
  bristles: Bristle[];
  outerRadius: number;
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const up = new Vector3(0, 1, 0);
/** Index offsets of the spiral's visible parastichies, the seeds that end up side by side. */
const neighborOffsets = [1, 2, 3, 5, 8, 13, 21, 34, 55] as const;

// ---------------------------------------------------------------------------
// Seeds
// ---------------------------------------------------------------------------
const planRawSeeds = (variant: number): SeedPlan[] => {
  const random = createRandom(variant * 7919 + 17);
  const { seedCount } = config.plant;
  const { receptacleRadius, seedPolarLimit } = config.anatomy;
  const hueStep = separatingHueStep(neighborOffsets);
  const hueStart = random();
  const capCos = Math.cos(seedPolarLimit);

  return range(seedCount).map((index) => {
    const cosTheta = 1 - (1 - capCos) * ((index + 0.5) / seedCount);
    const sinTheta = Math.sqrt(1 - cosTheta * cosTheta);
    const phi = index * goldenAngle + (random() - 0.5) * 0.06;
    const radial = new Vector3(
      sinTheta * Math.cos(phi),
      cosTheta,
      sinTheta * Math.sin(phi)
    );

    // Seeds on the lower flank lean down and out, away from the stem.
    const droop = Math.max(
      0,
      (Math.acos(cosTheta) - 1.9) / (seedPolarLimit - 1.9)
    );
    const axis = radial
      .clone()
      .add(
        new Vector3(
          (random() - 0.5) * 0.09,
          (random() - 0.5) * 0.09 - droop * 0.12,
          (random() - 0.5) * 0.09
        )
      )
      .normalize();
    const anchor = radial
      .clone()
      .multiply(
        new Vector3(receptacleRadius, receptacleRadius * 0.86, receptacleRadius)
      );
    const roll = new Quaternion().setFromAxisAngle(up, random() * Math.PI * 2);
    const rest = new Quaternion().setFromUnitVectors(up, axis).multiply(roll);

    const hue = (hueStart + index * hueStep) % 1;
    const tint = oklchToLinear(
      tokens.seedHue.lightness + (random() - 0.5) * 0.06,
      tokens.seedHue.chroma * (0.85 + random() * 0.3),
      hue
    );
    const huskShade = 0.82 + random() * 0.36;
    const husk: Rgb = [
      huskShade,
      huskShade * (0.96 + random() * 0.06),
      huskShade * (0.9 + random() * 0.12)
    ];

    return {
      index,
      anchor,
      axis,
      rest,
      tint,
      husk,
      rand: random(),
      beakScale: 0.88 + random() * 0.22,
      openDelay: random(),
      grip:
        config.release.gripRange[0] +
        (config.release.gripRange[1] - config.release.gripRange[0]) *
          random() ** config.release.gripSkew
    };
  });
};

/**
 * Scales the tints so the whole set averages to neutral: where pappi overlap the
 * clock mixes to white, as a real one does, while each seed keeps its own hue.
 */
const balanceTints = (seeds: SeedPlan[]): SeedPlan[] => {
  const mean = [0, 1, 2].map(
    (channel) =>
      seeds.reduce((sum, seed) => sum + seed.tint[channel], 0) / seeds.length
  );
  const gray = (mean[0] + mean[1] + mean[2]) / 3;
  return seeds.map((seed) => ({
    ...seed,
    tint: seed.tint.map(
      (value, channel) => value * (gray / mean[channel])
    ) as unknown as Rgb
  }));
};

const planSeeds = (variant: number): SeedPlan[] =>
  balanceTints(planRawSeeds(variant));

// ---------------------------------------------------------------------------
// Pappus
// ---------------------------------------------------------------------------
const planBristles = (variant: number, count: number): Bristle[] => {
  const random = createRandom(variant * 104729 + 3);
  const { bristleOpenAngle } = config.anatomy;
  return range(count).map((index) => ({
    azimuth: ((index + (random() - 0.5) * 0.8) / count) * Math.PI * 2,
    elevation: bristleOpenAngle + (random() - 0.5) * 0.42,
    length: 0.84 + random() * 0.26,
    curl: 0.04 + random() * 0.16
  }));
};

export const planAnatomy = (
  variant: number,
  bristlesPerSeed: number
): Anatomy => {
  const { receptacleRadius, acheneLength, beakLength, bristleLength } =
    config.anatomy;
  return {
    seeds: planSeeds(variant),
    bristles: planBristles(variant, bristlesPerSeed),
    outerRadius:
      receptacleRadius + acheneLength + beakLength + bristleLength * 0.5
  };
};
