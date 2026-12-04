/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: the renderer, camera, resize handling and frame loop that every part of the scene draws through.

import { PerspectiveCamera, Scene, WebGPURenderer } from "three/webgpu";
import { config } from "../config.js";
import { tokens } from "../tokens.js";
import { createEffects } from "./effects.js";

export type Stage = {
  renderer: WebGPURenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  canvas: HTMLCanvasElement;
  start: (onFrame: (seconds: number, dt: number) => void) => void;
};

export const createStage = async (
  canvas: HTMLCanvasElement
): Promise<Stage> => {
  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    powerPreference: "high-performance"
  });
  if (!context) throw new Error("WebGL 2 is unavailable");

  const renderer = new WebGPURenderer({ canvas, context, forceWebGL: true });
  const pixelated = document.body.classList.contains("pixelated");
  renderer.setPixelRatio(
    pixelated
      ? 0.25
      : Math.min(window.devicePixelRatio, config.renderer.maxPixelRatio)
  );
  renderer.toneMapping = tokens.toneMapping;
  renderer.toneMappingExposure = tokens.exposure;
  await renderer.init();

  const scene = new Scene();
  const { fov, near, far } = config.camera;
  const camera = new PerspectiveCamera(fov, 1, near, far);

  const effects = createEffects(renderer, scene, camera);

  const resize = (): void => {
    const { clientWidth, clientHeight } = canvas;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / Math.max(clientHeight, 1);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);
  resize();

  const start = (onFrame: (seconds: number, dt: number) => void): void => {
    let last = performance.now();
    renderer.setAnimationLoop((time) => {
      const dt = Math.min(0.1, Math.max(0, (time - last) / 1000));
      last = time;
      onFrame(time / 1000, dt);
      effects.render();
    });
  };

  return { renderer, scene, camera, canvas, start };
};
