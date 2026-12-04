/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: post-processing: the soft halation a lens gives backlit fibres, added over the rendered scene before tone mapping.

import {
  RenderPipeline,
  type PerspectiveCamera,
  type Scene,
  type WebGPURenderer
} from "three/webgpu";
import { pass } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { tokens } from "../tokens.js";

export const createEffects = (
  renderer: WebGPURenderer,
  scene: Scene,
  camera: PerspectiveCamera
): RenderPipeline => {
  const pipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const color = scenePass.getTextureNode();
  const { strength, radius, threshold } = tokens.halation;
  pipeline.outputNode = color.add(bloom(color, strength, radius, threshold));
  return pipeline;
};
