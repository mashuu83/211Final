/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: the seeds' lives: opening, straining under breath, breaking free, flying as parachutes on the moving air until out of sight, and regrowing.

import { Matrix4, Quaternion, Vector3 } from "three/webgpu";
import { config } from "../config.js";
import { clamp, easeOutCubic } from "../lib/utils.js";
import type { Anatomy } from "./anatomy.js";
import type { SeedPose } from "./seeds.js";

type Mode = "attached" | "flying" | "gone";

type SeedBody = {
  mode: Mode;
  strain: number;
  grownAt: number;
  fadeIn: boolean;
  position: Vector3;
  velocity: Vector3;
  rotation: Quaternion;
  spin: number;
};

export type Air = {
  now: number;
  head: Matrix4;
  headInverse: Matrix4;
  headRotation: Quaternion;
  breathDirection: Vector3;
  breath: number;
  wind: Vector3;
  /** Reduced motion: changes happen at once instead of over time. */
  instant: boolean;
};

export type SeedSystem = {
  poses: SeedPose[];
  step: (dt: number, air: Air) => void;
  regrow: (now: number) => void;
  /** After a puff: the seeds that held on are left looser, more so after a harder puff. */
  loosen: (strength: number) => void;
  attachedCount: () => number;
};

// ---------------------------------------------------------------------------
// Scratch
// ---------------------------------------------------------------------------
const up = new Vector3(0, 1, 0);
const scratch = {
  axis: new Vector3(),
  hinge: new Vector3(),
  air: new Vector3(),
  goal: new Vector3(),
  relative: new Vector3(),
  turn: new Quaternion(),
  inverse: new Quaternion(),
  center: new Vector3()
};

export const createSeedSystem = (anatomy: Anatomy): SeedSystem => {
  const bodies: SeedBody[] = anatomy.seeds.map((seed) => ({
    mode: "attached",
    strain: 0,
    grownAt: 0,
    fadeIn: false,
    position: seed.anchor.clone(),
    velocity: new Vector3(),
    rotation: seed.rest.clone(),
    spin: (seed.rand - 0.5) * 3
  }));
  const poses: SeedPose[] = anatomy.seeds.map((seed) => ({
    position: seed.anchor.clone(),
    rotation: seed.rest.clone(),
    open: 0,
    presence: 1
  }));
  const { flight, breath, opening, regrow, release } = config;
  const looseness = { grip: 1 };

  // -------------------------------------------------------------------------
  // Attached seeds lean away from the breath and give way one by one
  // -------------------------------------------------------------------------
  const holdOn = (index: number, dt: number, air: Air): void => {
    const seed = anatomy.seeds[index];
    const body = bodies[index];
    const pose = poses[index];
    const timing = body.fadeIn ? regrow : opening;
    const age =
      (air.now - body.grownAt - seed.openDelay * timing.stagger) /
      timing.duration;
    pose.open = air.instant ? 1 : easeOutCubic(age);
    pose.presence = body.fadeIn && !air.instant ? clamp(age * 2.5, 0, 1) : 1;

    const axis = scratch.axis.copy(seed.axis).applyQuaternion(air.headRotation);
    const facing = clamp(-axis.dot(air.breathDirection), 0, 1);
    // Seeds facing the breath feel all of it; those in its lee, part.
    const exposure = release.leeExposure + (1 - release.leeExposure) * facing;
    const push = air.breath * exposure * pose.open;
    // Breath near a seed's grip wears it loose over time; breath well below it never does.
    const grip = seed.grip * looseness.grip;
    const wear = Math.max(0, push - release.fatigueStart * grip) / grip;
    body.strain = Math.max(
      0,
      body.strain +
        dt * (wear * release.fatigueRate - (wear > 0 ? 0 : release.recovery))
    );

    // Bend away from the stream, in head space.
    const hinge = scratch.hinge
      .copy(air.breathDirection)
      .transformDirection(air.headInverse)
      .cross(seed.axis);
    const lean = hinge.lengthSq() > 1e-6 ? push * 0.22 : 0;
    scratch.turn.setFromAxisAngle(hinge.normalize(), lean);
    pose.rotation.copy(seed.rest).premultiply(scratch.turn);
    pose.position.copy(seed.anchor);

    if ((push > grip || body.strain > 1) && pose.open > 0.9) {
      body.mode = "flying";
      body.position.copy(seed.anchor).applyMatrix4(air.head);
      body.rotation.copy(pose.rotation).premultiply(air.headRotation);
      body.velocity
        .copy(axis)
        .multiplyScalar(8 + seed.rand * 6)
        .addScaledVector(
          air.breathDirection,
          air.breath * breath.maxSpeed * 0.35
        );
    }
  };

  // -------------------------------------------------------------------------
  // Free seeds ride the air as parachutes, pappus into the relative wind
  // -------------------------------------------------------------------------
  const fly = (index: number, dt: number, air: Air): void => {
    const body = bodies[index];
    const pose = poses[index];
    const center = scratch.center.setFromMatrixPosition(air.head);
    const reach = body.position.distanceTo(center);
    const stream = air.breath * breath.maxSpeed * Math.exp(-reach / 9);
    const moving = scratch.air
      .copy(air.wind)
      .addScaledVector(air.breathDirection, stream);
    const goal = scratch.goal
      .copy(moving)
      .add(new Vector3(0, -flight.terminalFall, 0));
    body.velocity.lerp(goal, 1 - Math.exp(-dt / flight.responseTime));
    body.position.addScaledVector(body.velocity, dt);

    const relative = scratch.relative.copy(moving).sub(body.velocity);
    if (relative.lengthSq() > 1e-4) {
      const axis = scratch.axis.copy(up).applyQuaternion(body.rotation);
      scratch.turn.setFromUnitVectors(axis, relative.normalize());
      const settle = 1 - Math.exp(-flight.tumbleRate * dt);
      body.rotation.premultiply(new Quaternion().slerp(scratch.turn, settle));
    }
    body.rotation
      .multiply(scratch.turn.setFromAxisAngle(up, body.spin * dt))
      .normalize();

    pose.position.copy(body.position).applyMatrix4(air.headInverse);
    pose.rotation
      .copy(body.rotation)
      .premultiply(scratch.inverse.copy(air.headRotation).invert());
    pose.open = 1;

    if (reach > flight.exitRadius) {
      body.mode = "gone";
      pose.presence = 0;
    }
  };

  return {
    poses,
    step: (dt, air) => {
      const flightDt = Math.min(dt, 1 / 20) * flight.timeScale;
      bodies.forEach((body, index) => {
        if (body.mode === "attached") holdOn(index, dt, air);
        else if (body.mode === "flying" && air.instant) {
          body.mode = "gone";
          poses[index].presence = 0;
        } else if (body.mode === "flying") fly(index, flightDt, air);
      });
    },
    loosen: (strength) => {
      looseness.grip *= 1 - release.loosenPerPuff * clamp(strength, 0, 1);
    },
    regrow: (now) => {
      looseness.grip = 1;
      bodies.forEach((body, index) => {
        if (body.mode === "attached") return;
        const seed = anatomy.seeds[index];
        Object.assign(body, {
          mode: "attached",
          strain: 0,
          grownAt: now,
          fadeIn: true
        });
        body.position.copy(seed.anchor);
        poses[index].presence = 0;
        poses[index].open = 0;
      });
    },
    attachedCount: () =>
      bodies.filter((body) => body.mode === "attached").length
  };
};
