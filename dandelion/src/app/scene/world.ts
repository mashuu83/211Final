/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: builds the dandelion and its light on the stage, then each frame sways it in the breeze, feeds the breath to the seeds and keeps the store's seed count current.

import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  Quaternion,
  Vector3
} from "three/webgpu";
import { config } from "../config.js";
import { tokens } from "../tokens.js";
import { damp } from "../lib/utils.js";
import type { Store } from "../state.js";
import { planAnatomy } from "./anatomy.js";
import type { CameraRig } from "./camera.js";
import { createSeedSystem, type Air } from "./flight.js";
import {
  createAcheneMaterial,
  createBractMaterial,
  createFibreMaterial,
  createReceptacleMaterial,
  createStemMaterial,
  createUniforms,
  readPalette
} from "./materials.js";
import { createMeadow, createMeadowUniforms } from "./meadow.js";
import { createPlant } from "./plant.js";
import { createSeedMeshes } from "./seeds.js";
import type { Stage } from "./stage.js";

export type HeadOnScreen = { x: number; y: number; radius: number };

export type WorldInput = {
  /** Where the clock sits on screen each frame, in CSS pixels, for the caption beside it. */
  onHead: (head: HeadOnScreen) => void;
  /** Breath strength this frame, 0 to 1. */
  breath: (dt: number) => number;
};

export type World = {
  update: (seconds: number, dt: number) => void;
};

export const createWorld = (
  stage: Stage,
  rig: CameraRig,
  store: Store,
  input: WorldInput,
  bristlesPerSeed: number
): World => {
  const { scene, camera, renderer } = stage;
  const { view } = store.get();
  const palette = readPalette();
  const uniforms = createUniforms(palette);
  const meadowUniforms = createMeadowUniforms();
  scene.backgroundNode = createMeadow(palette, uniforms, meadowUniforms);

  // -------------------------------------------------------------------------
  // Light: low sun behind the clock, open sky above the meadow
  // -------------------------------------------------------------------------
  const sunDirection = new Vector3(...tokens.sun.direction).normalize();
  const sun = new DirectionalLight(palette.sun, tokens.sun.intensity);
  sun.position.copy(sunDirection).multiplyScalar(30);
  scene.add(
    sun,
    new HemisphereLight(palette.sky, palette.ground, tokens.sky.intensity)
  );

  // -------------------------------------------------------------------------
  // Plant
  // -------------------------------------------------------------------------
  const anatomy = planAnatomy(view.variant, bristlesPerSeed);
  uniforms.outerRadius.value = anatomy.outerRadius;
  const plant = createPlant(anatomy, view.variant, palette, {
    receptacle: createReceptacleMaterial(),
    stem: createStemMaterial(uniforms),
    bract: createBractMaterial(uniforms)
  });
  const seeds = createSeedMeshes(
    anatomy,
    createFibreMaterial(uniforms),
    createAcheneMaterial(palette)
  );
  plant.head.add(seeds.achenes, seeds.fibres);

  const sway = new Group();
  sway.add(plant.stem, plant.head);
  scene.add(sway);

  const clock = {
    now: 0,
    breath: 0,
    visibleRadius: anatomy.outerRadius * config.caption.headReach
  };
  const puff = { active: false, attachedAtStart: 0, peak: 0 };
  const system = createSeedSystem(anatomy);
  store.onRegrow(() => system.regrow(clock.now));

  // -------------------------------------------------------------------------
  // Frame
  // -------------------------------------------------------------------------
  const base = new Vector3(
    ...config.anatomy.stemCurve[config.anatomy.stemCurve.length - 1]
  );
  const scratch = {
    tilt: new Quaternion(),
    nod: new Quaternion(),
    inverse: new Matrix4(),
    rotation: new Quaternion(),
    breathDirection: new Vector3(),
    wind: new Vector3(),
    local: new Vector3(),
    target: new Vector3(...config.camera.target),
    screen: new Vector3(),
    rim: new Vector3()
  };

  const update = (_seconds: number, dt: number): void => {
    const still = view.still;
    const step = still ? 0 : dt;
    clock.now += step;
    const t = clock.now;
    clock.breath = input.breath(dt);
    if (clock.breath > 0.15) store.markBlown();

    // A puff runs from breath rising to breath fading; it counts if it took seeds.
    if (puff.active) puff.peak = Math.max(puff.peak, clock.breath);
    if (!puff.active && clock.breath > config.puff.start) {
      puff.active = true;
      puff.peak = 0;
      puff.attachedAtStart = system.attachedCount();
    } else if (puff.active && clock.breath < config.puff.end) {
      puff.active = false;
      system.loosen(puff.peak);
      if (system.attachedCount() < puff.attachedAtStart) store.addPuff();
    }
    rig.update(dt);

    // Breeze: a slow sway about the stem's base, gusting, plus a small nod of the head.
    const { swayAngle, swayPeriod, gustPeriod } = config.wind;
    const gust = 0.6 + 0.4 * Math.sin((t * Math.PI * 2) / gustPeriod) ** 2;
    const swayX = swayAngle * gust * Math.sin((t * Math.PI * 2) / swayPeriod);
    const swayZ =
      swayAngle *
      0.6 *
      gust *
      Math.sin((t * Math.PI * 2) / (swayPeriod * 1.37) + 1.1);
    scratch.tilt
      .setFromAxisAngle(new Vector3(0, 0, 1), swayX)
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), swayZ));
    sway.quaternion.copy(scratch.tilt);
    sway.position.copy(base).sub(base.clone().applyQuaternion(scratch.tilt));
    plant.head.quaternion.setFromAxisAngle(
      new Vector3(1, 0, 0.4).normalize(),
      swayX * 1.6
    );
    sway.updateMatrixWorld(true);
    camera.updateMatrixWorld();

    const head = plant.head.matrixWorld;
    scratch.inverse.copy(head).invert();
    plant.head.getWorldQuaternion(scratch.rotation);
    scratch.breathDirection
      .subVectors(scratch.target, camera.position)
      .normalize();
    const windSpeed = 6 + 4 * gust;
    scratch.wind.set(
      Math.cos(t * 0.21) * windSpeed,
      1.2,
      Math.sin(t * 0.17) * windSpeed * 0.5
    );

    const air: Air = {
      now: t,
      head,
      headInverse: scratch.inverse,
      headRotation: scratch.rotation,
      breathDirection: scratch.breathDirection,
      breath: clock.breath,
      wind: scratch.wind,
      instant: still
    };
    system.step(dt, air);
    store.setAttached(system.attachedCount());

    // Uniforms the fibre shader works in, all in head space.
    uniforms.time.value = t;
    uniforms.cameraLocal.value
      .copy(camera.position)
      .applyMatrix4(scratch.inverse);
    seeds.write(system.poses, uniforms.cameraLocal.value);
    uniforms.sunLocal.value
      .copy(sunDirection)
      .transformDirection(scratch.inverse);
    uniforms.sunView.value
      .copy(sunDirection)
      .transformDirection(camera.matrixWorldInverse);
    const breathFlutter = scratch.local
      .copy(scratch.breathDirection)
      .multiplyScalar(clock.breath * config.breath.maxSpeed * 0.6)
      .add(scratch.wind);
    uniforms.windLocal.value
      .copy(breathFlutter)
      .transformDirection(scratch.inverse)
      .multiplyScalar(breathFlutter.length());
    uniforms.breath.value = clock.breath;
    const bufferHeight = renderer.domElement.height;
    uniforms.pixelAngle.value =
      (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, bufferHeight);
    const headCenter = scratch.local.setFromMatrixPosition(head);
    uniforms.focus.value =
      camera.position.distanceTo(headCenter) - config.lens.focusBias;
    meadowUniforms.aspect.value = camera.aspect;

    // The clock's place on screen, for the caption that sits beside it; its
    // reach shrinks toward the bare head as the seeds leave.
    const fullness = system.attachedCount() / anatomy.seeds.length;
    const reach =
      config.caption.bareReach +
      (anatomy.outerRadius * config.caption.headReach -
        config.caption.bareReach) *
        Math.sqrt(fullness);
    clock.visibleRadius = damp(clock.visibleRadius, reach, 2.5, dt);
    const { clientWidth, clientHeight } = stage.canvas;
    const center = scratch.screen.copy(headCenter).project(camera);
    const rim = scratch.rim
      .setFromMatrixColumn(camera.matrixWorld, 0)
      .multiplyScalar(clock.visibleRadius)
      .add(headCenter)
      .project(camera);
    input.onHead({
      x: ((center.x + 1) / 2) * clientWidth,
      y: ((1 - center.y) / 2) * clientHeight,
      radius: (Math.abs(rim.x - center.x) / 2) * clientWidth
    });
    meadowUniforms.orbit.value.set(
      rig.yaw() - config.camera.yaw,
      rig.pitch() - config.camera.pitch
    );
  };

  return { update };
};
