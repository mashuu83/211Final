/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: the meadow behind the clock, far out of focus: shaded grass, the low sun's glow, and soft bokeh discs from light caught in the grass.

import {
  Fn,
  color,
  exp,
  float,
  floor,
  fract,
  hash,
  length,
  mix,
  mx_noise_float,
  screenUV,
  sin,
  smoothstep,
  uniform,
  vec2,
  vec3
} from "three/tsl";
import { Vector2 } from "three/webgpu";
import type { Palette, SceneUniforms } from "./materials.js";

export const createMeadowUniforms = () => ({
  aspect: uniform(1),
  orbit: uniform(new Vector2())
});

export type MeadowUniforms = ReturnType<typeof createMeadowUniforms>;

export const createMeadow = (
  palette: Palette,
  scene: SceneUniforms,
  meadow: MeadowUniforms
) =>
  Fn(() => {
    const view = screenUV.sub(0.5).mul(vec2(meadow.aspect, 1));
    const p = view.add(meadow.orbit.mul(vec2(0.42, 0.3)));
    const drift = scene.time.mul(0.012);

    // Grass in shade, lit patches, and the sun's glow from the upper left.
    const low = mx_noise_float(vec3(p.mul(1.3), drift))
      .mul(0.5)
      .add(0.5);
    const fine = mx_noise_float(vec3(p.mul(3.4).add(7.1), drift.mul(1.6)))
      .mul(0.5)
      .add(0.5);
    const patches = smoothstep(0.35, 0.85, low.mul(0.7).add(fine.mul(0.3)));
    const sunSpot = p.sub(vec2(-0.62, -0.42));
    const glow = exp(length(sunSpot).mul(length(sunSpot)).mul(-2.4));
    const depth = smoothstep(-0.55, 0.6, p.y);

    const grass = mix(
      color(palette.meadowGrass),
      color(palette.meadowShade),
      depth.mul(0.75)
    );
    const lit = mix(
      grass,
      color(palette.meadowGrassLit),
      patches.mul(glow.mul(0.8).add(0.2))
    );
    const sky = color(palette.meadowGlow).mul(glow.mul(glow).mul(1.35));

    // Bokeh: two layers of soft-edged discs, brightest near the sun.
    const bokeh = (
      scale: number,
      offset: number,
      threshold: number,
      strength: number
    ) => {
      const q = p.mul(scale).add(offset);
      const cell = floor(q);
      const local = fract(q).sub(0.5);
      const seed = cell.x.mul(127.1).add(cell.y.mul(311.7)).add(offset);
      const present = smoothstep(threshold, threshold + 0.05, hash(seed));
      const center = vec2(hash(seed.add(1.3)), hash(seed.add(2.9)))
        .sub(0.5)
        .mul(0.52);
      const radius = hash(seed.add(4.7)).mul(0.1).add(0.12);
      const reach = length(local.sub(center));
      const disc = float(1).sub(smoothstep(radius.mul(0.82), radius, reach));
      const rim = smoothstep(radius.mul(0.7), radius.mul(0.95), reach)
        .mul(disc)
        .mul(0.35);
      const shimmer = sin(scene.time.mul(0.7).add(seed)).mul(0.15).add(0.85);
      return disc.add(rim).mul(present).mul(shimmer).mul(strength);
    };
    const near = glow.mul(0.85).add(0.15);
    const discs = bokeh(2.6, 0.37, 0.6, 0.5)
      .add(bokeh(5.3, 5.1, 0.7, 0.28))
      .mul(near);
    const bokehTone = mix(
      color(palette.meadowGrassLit),
      color(palette.meadowBokeh),
      glow
    );

    return lit.add(sky).add(bokehTone.mul(discs)).mul(float(1));
  })();
