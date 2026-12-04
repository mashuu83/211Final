/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: the camera rig: orbit and zoom around the clock, framed to fit any screen, easing back to the composed view when let go.

import { Vector3, type PerspectiveCamera } from "three/webgpu";
import { config } from "../config.js";
import { clamp, damp } from "../lib/utils.js";

export type CameraRig = {
  orbitBy: (dYaw: number, dPitch: number) => void;
  zoomBy: (factor: number) => void;
  hold: (held: boolean) => void;
  update: (dt: number) => void;
  yaw: () => number;
  pitch: () => number;
};

export const createCameraRig = (camera: PerspectiveCamera): CameraRig => {
  const c = config.camera;
  const target = new Vector3(...c.target);
  const goal: { yaw: number; pitch: number; zoom: number } = {
    yaw: c.yaw,
    pitch: c.pitch,
    zoom: 1
  };
  const now = { ...goal };
  let held = false;

  const frameDistance = (): number => {
    const halfV = (camera.fov * Math.PI) / 360;
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
    return c.frameRadius / Math.sin(Math.min(halfV, halfH));
  };

  return {
    orbitBy: (dYaw, dPitch) => {
      goal.yaw = clamp(goal.yaw + dYaw, c.yaw - c.yawLimit, c.yaw + c.yawLimit);
      goal.pitch = clamp(goal.pitch + dPitch, c.pitchLimit[0], c.pitchLimit[1]);
    },
    zoomBy: (factor) => {
      goal.zoom = clamp(goal.zoom * factor, c.zoomLimit[0], c.zoomLimit[1]);
    },
    hold: (value) => {
      held = value;
    },
    update: (dt) => {
      if (!held) {
        goal.yaw = damp(goal.yaw, c.yaw, c.returnRate, dt);
        goal.pitch = damp(goal.pitch, c.pitch, c.returnRate, dt);
      }
      now.yaw = damp(now.yaw, goal.yaw, c.followRate, dt);
      now.pitch = damp(now.pitch, goal.pitch, c.followRate, dt);
      now.zoom = damp(now.zoom, goal.zoom, c.followRate, dt);
      const distance = frameDistance() * now.zoom;
      camera.position.set(
        target.x + distance * Math.cos(now.pitch) * Math.sin(now.yaw),
        target.y + distance * Math.sin(now.pitch),
        target.z + distance * Math.cos(now.pitch) * Math.cos(now.yaw)
      );
      camera.lookAt(target);
    },
    yaw: () => now.yaw,
    pitch: () => now.pitch
  };
};
