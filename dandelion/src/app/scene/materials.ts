/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: every material in the scene, built from the tokens: the pappus fibre shader (TSL), the achenes, receptacle, stem and bracts, and the uniforms they share.

import {
  Color,
  DoubleSide,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  Vector3
} from "three/webgpu";
import {
  Fn,
  abs,
  attribute,
  color,
  cos,
  cross,
  dot,
  float,
  hash,
  length,
  max,
  min,
  mix,
  normalView,
  normalize,
  positionViewDirection,
  pow,
  saturate,
  select,
  sin,
  smoothstep,
  sqrt,
  uniform,
  uv,
  varyingProperty,
  vec3,
  vertexColor
} from "three/tsl";
import type { Node } from "three/webgpu";
import { config } from "../config.js";
import { tokens } from "../tokens.js";

// ---------------------------------------------------------------------------
// Shared uniforms
// ---------------------------------------------------------------------------
export const createUniforms = (palette: Palette) => ({
  time: uniform(0),
  cameraLocal: uniform(new Vector3()),
  sunLocal: uniform(new Vector3(...tokens.sun.direction).normalize()),
  sunView: uniform(new Vector3(0, 0, -1)),
  windLocal: uniform(new Vector3()),
  breath: uniform(0),
  pixelAngle: uniform(0.0002),
  focus: uniform(17),
  aperture: uniform(config.lens.aperture),
  outerRadius: uniform(2),
  sunColor: uniform(
    new Vector3(...palette.sun.toArray()).multiplyScalar(tokens.sun.intensity)
  ),
  skyColor: uniform(new Vector3(...palette.sky.toArray()))
});

export type SceneUniforms = ReturnType<typeof createUniforms>;

// ---------------------------------------------------------------------------
// Palette, read from the CSS tokens
// ---------------------------------------------------------------------------
export type Palette = Record<
  | "sun"
  | "sky"
  | "ground"
  | "meadowShade"
  | "meadowGrass"
  | "meadowGrassLit"
  | "meadowGlow"
  | "meadowBokeh"
  | "stem"
  | "stemBase"
  | "bract"
  | "bractTip"
  | "receptacle"
  | "receptaclePit"
  | "achene"
  | "achenePale",
  Color
>;

export const readPalette = (): Palette => {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string): Color =>
    new Color(style.getPropertyValue(name).trim());
  return {
    sun: read("--light-sun"),
    sky: read("--light-sky"),
    ground: read("--light-ground"),
    meadowShade: read("--meadow-shade"),
    meadowGrass: read("--meadow-grass"),
    meadowGrassLit: read("--meadow-grass-lit"),
    meadowGlow: read("--meadow-glow"),
    meadowBokeh: read("--meadow-bokeh"),
    stem: read("--plant-stem"),
    stemBase: read("--plant-stem-base"),
    bract: read("--plant-bract"),
    bractTip: read("--plant-bract-tip"),
    receptacle: read("--plant-receptacle"),
    receptaclePit: read("--plant-receptacle-pit"),
    achene: read("--plant-achene"),
    achenePale: read("--plant-achene-pale")
  };
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const rotateByQuaternion = (v: Node<"vec3">, q: Node<"vec4">): Node<"vec3"> =>
  v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2)).toVec3();

// ---------------------------------------------------------------------------
// Pappus and beak fibres
// ---------------------------------------------------------------------------
/**
 * Each fibre is a ribbon that always faces the camera. Its drawn width is the
 * real width, widened to a pixel and to the lens blur at its depth; opacity
 * falls by the same ratio, so thin and defocused hairs keep their true weight.
 */
export const createFibreMaterial = (
  u: SceneUniforms
): MeshBasicNodeMaterial => {
  const anatomy = config.anatomy;
  const fibre = tokens.fibre;
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide
  });

  const along = attribute("aT", "float").toFloat();
  const side = attribute("aSide", "float").toFloat();
  const kind = attribute("aKind", "float").toFloat();
  const strand = attribute("aStrand", "vec4").toVec4();
  const origin = attribute("iOrigin", "vec3").toVec3();
  const turn = attribute("iQuat", "vec4").toVec4();
  const tint = attribute("iTint", "vec3").toVec3();
  const seedState = attribute("iState", "vec4").toVec4();

  const fibreColor = varyingProperty("vec3", "vFibreColor");
  const fibreAlpha = varyingProperty("float", "vFibreAlpha");

  material.positionNode = Fn(() => {
    const rand = seedState.x;
    const beakScale = seedState.y;
    const open = seedState.z;
    const presence = seedState.w;
    const isBeak = kind.greaterThan(0.5);

    // Seed-local shape: +Y runs from the achene up the beak to the pappus.
    const apexY = float(anatomy.acheneLength).add(
      float(anatomy.beakLength).mul(beakScale)
    );
    const beakCenter = vec3(
      0,
      mix(float(anatomy.acheneLength * 0.9), apexY, along),
      0
    );

    const azimuth = strand.x;
    const lengthJitter = hash(rand.mul(977.0).add(azimuth.mul(31.0)))
      .mul(0.14)
      .add(0.93);
    const reach = float(anatomy.bristleLength).mul(strand.z).mul(lengthJitter);
    const elevation = mix(float(0.08), strand.y, open);
    const direction = vec3(
      sin(elevation).mul(cos(azimuth)),
      cos(elevation),
      sin(elevation).mul(sin(azimuth))
    );
    const curl = strand.w.mul(open);
    const bristleCenter = vec3(0, apexY, 0)
      .add(direction.mul(reach.mul(along)))
      .add(vec3(0, reach.mul(curl).mul(along.mul(along)), 0));
    const bristleTangent = normalize(
      direction.add(vec3(0, curl.mul(along).mul(2), 0))
    );

    const localCenter = select(isBeak, beakCenter, bristleCenter).toVec3();
    const localTangent = select(isBeak, vec3(0, 1, 0), bristleTangent).toVec3();

    // Into head space, with the breeze bending the outer hairs most.
    const phase = u.time.mul(6.1).add(rand.mul(40.0)).add(azimuth.mul(2.7));
    const sway = sin(phase).mul(0.45).add(0.75);
    const bend = select(isBeak, along.mul(0.12), along.mul(along).add(0.12));
    const flutter = u.windLocal.mul(bend.mul(sway).mul(config.wind.flutter));
    const center = origin
      .add(rotateByQuaternion(localCenter, turn))
      .add(flutter);
    const tangent = normalize(rotateByQuaternion(localTangent, turn));

    // Width: real, pixel, and lens blur at this depth.
    const toCamera = u.cameraLocal.sub(center);
    const distance = length(toCamera);
    const view = toCamera.div(distance);
    const realWidth = select(
      isBeak,
      float(anatomy.beakRadius * 2).mul(mix(float(1), float(0.65), along)),
      float(anatomy.bristleRadius * 2).mul(mix(float(1), float(0.4), along))
    ).toFloat();
    const pixelWidth = distance.mul(u.pixelAngle).mul(1.35);
    const blur = min(
      abs(distance.sub(u.focus)).mul(u.aperture).div(u.focus),
      float(config.lens.maxBlur)
    );
    const width = max(
      realWidth,
      sqrt(pixelWidth.mul(pixelWidth).add(blur.mul(blur)))
    ).toFloat();
    const across = normalize(cross(tangent, view));

    // Light: Kajiya-Kay diffuse and sheen, plus strong forward scattering
    // through the fibre when the sun is behind it.
    const sun = u.sunLocal;
    const tl = dot(tangent, sun).toFloat();
    const tv = dot(tangent, view).toFloat();
    const sinTl = sqrt(max(float(0), float(1).sub(tl.mul(tl))));
    const sinTv = sqrt(max(float(0), float(1).sub(tv.mul(tv))));
    const diffuse = sinTl.mul(fibre.diffuse);
    const sheen = pow(
      max(float(0), sinTl.mul(sinTv).sub(tl.mul(tv))),
      float(fibre.sheenPower)
    ).mul(fibre.sheen);
    const forward = pow(
      saturate(dot(view, sun).negate()),
      float(fibre.transmissionPower)
    ).mul(fibre.transmission);

    // Light lost crossing the clock, and the dim core among the beaks.
    const radius = length(center);
    const outer = u.outerRadius;
    const crossing = smoothstep(
      outer.negate(),
      outer.mul(0.85),
      dot(center, sun)
    );
    const freed = smoothstep(outer, outer.mul(1.6), radius);
    const through = mix(mix(float(0.22), float(1), crossing), float(1), freed);
    const core = mix(
      float(fibre.coreShade),
      float(1),
      smoothstep(outer.mul(0.28), outer.mul(0.92), radius)
    );

    // Each pappus is most saturated at its center and silvery toward the tips,
    // where it crosses its neighbors, so every seed keeps its own color.
    const fade = pow(along, float(1.4));
    const whiteness = select(
      isBeak,
      float(0.8),
      fade.mul(tokens.seedHue.tipWhiteness).add(0.04)
    );
    const surface = mix(tint, vec3(1), whiteness);
    const luma = vec3(0.2126, 0.7152, 0.0722);
    const deep = tint.mul(tint);
    const balanced = deep.mul(
      dot(tint, luma).div(max(dot(deep, luma), float(0.001)))
    );
    const transmitted = mix(
      balanced,
      vec3(dot(tint, luma)),
      fade.mul(tokens.seedHue.tipWhiteness)
    )
      .mul(tokens.seedHue.backlitChroma)
      .mul(select(isBeak, float(0.35), float(1)));
    const glint = hash(rand.mul(613.0).add(azimuth.mul(17.0)))
      .mul(0.8)
      .add(0.6);

    const lit = u.sunColor
      .mul(surface.mul(diffuse).add(vec3(sheen)).add(transmitted.mul(forward)))
      .mul(through)
      .mul(glint);
    const ambient = u.skyColor.mul(surface).mul(fibre.ambient);
    fibreColor.assign(lit.add(ambient).mul(core));
    fibreAlpha.assign(
      float(realWidth)
        .div(float(width))
        .mul(presence)
        .mul(fibre.coverage)
        .mul(select(isBeak, float(1), float(smoothstep(0, 0.1, along))))
    );

    return center.add(across.mul(side.mul(width).mul(0.5)));
  })();

  material.colorNode = fibreColor;
  const profile = float(1).sub(side.mul(side));
  material.opacityNode = min(fibreAlpha.mul(profile).mul(1.5), float(1));
  return material;
};

// ---------------------------------------------------------------------------
// Opaque tissue
// ---------------------------------------------------------------------------
/** Light passing through thin living tissue, seen when the sun is behind it. */
const backlight = (u: SceneUniforms, strength: number): Node<"vec3"> => {
  const rim = pow(
    float(1).sub(abs(dot(normalView, positionViewDirection))),
    float(1.6)
  );
  const behind = pow(
    saturate(dot(positionViewDirection, u.sunView.negate())),
    float(2)
  );
  return u.sunColor.mul(rim.mul(rim).mul(behind).mul(strength)).toVec3();
};

export const createAcheneMaterial = (
  palette: Palette
): MeshStandardNodeMaterial => {
  const material = new MeshStandardNodeMaterial({
    roughness: tokens.finish.acheneRoughness
  });
  material.colorNode = mix(
    color(palette.achene),
    color(palette.achenePale),
    vertexColor().r
  );
  return material;
};

export const createReceptacleMaterial = (): MeshStandardNodeMaterial => {
  const material = new MeshStandardNodeMaterial({
    roughness: tokens.finish.receptacleRoughness,
    vertexColors: true
  });
  return material;
};

export const createStemMaterial = (
  u: SceneUniforms
): MeshStandardNodeMaterial => {
  const material = new MeshStandardNodeMaterial({
    roughness: tokens.finish.stemRoughness,
    vertexColors: true
  });
  const striation = sin(uv().x.mul(Math.PI * 2 * 26))
    .mul(0.035)
    .add(0.965);
  material.colorNode = vertexColor().rgb.mul(striation);
  material.emissiveNode = vertexColor().rgb.mul(
    backlight(u, tokens.finish.stemTranslucency)
  );
  return material;
};

export const createBractMaterial = (
  u: SceneUniforms
): MeshStandardNodeMaterial => {
  const material = new MeshStandardNodeMaterial({
    roughness: tokens.finish.bractRoughness,
    side: DoubleSide,
    vertexColors: true
  });
  const vein = float(1)
    .sub(smoothstep(0, 0.08, abs(uv().x.sub(0.5))))
    .mul(0.12);
  material.colorNode = vertexColor().rgb.mul(float(1).add(vein));
  material.emissiveNode = vertexColor().rgb.mul(
    backlight(u, tokens.finish.bractTranslucency)
  );
  return material;
};
