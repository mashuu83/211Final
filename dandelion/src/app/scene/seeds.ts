/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: builds the seeds: one instanced batch of fibre ribbons (beak and pappus) and one of ribbed achenes, and writes each seed's pose and state to the GPU.

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  Sphere,
  Vector2,
  Vector3,
  type Material
} from "three/webgpu";
import { config } from "../config.js";
import { range } from "../lib/utils.js";
import type { Anatomy } from "./anatomy.js";

export type SeedPose = {
  position: Vector3;
  rotation: Quaternion;
  open: number;
  presence: number;
};

export type SeedMeshes = {
  fibres: Mesh;
  achenes: InstancedMesh;
  write: (poses: readonly SeedPose[], viewer: Vector3) => void;
};

// ---------------------------------------------------------------------------
// Fibre template: the beak, then every pappus bristle, as ribbons
// ---------------------------------------------------------------------------
const beakSegments = 4;

const buildFibreTemplate = (anatomy: Anatomy): InstancedBufferGeometry => {
  const segments = config.anatomy.bristleSegments;
  const strands = [
    { kind: 1, strand: [0, 0, 0, 0], segments: beakSegments },
    ...anatomy.bristles.map((b) => ({
      kind: 0,
      strand: [b.azimuth, b.elevation, b.length, b.curl],
      segments
    }))
  ];

  const vertices = strands.flatMap((s) =>
    range(s.segments + 1).flatMap((step) =>
      [-1, 1].map((sideSign) => ({ ...s, along: step / s.segments, sideSign }))
    )
  );
  const starts = strands.reduce<number[]>(
    (list, s, index) => [
      ...list,
      index === 0 ? 0 : list[index - 1] + (strands[index - 1].segments + 1) * 2
    ],
    []
  );
  const indices = strands.flatMap((s, index) =>
    range(s.segments).flatMap((step) => {
      const a = starts[index] + step * 2;
      return [a, a + 1, a + 2, a + 1, a + 3, a + 2];
    })
  );

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(new Float32Array(vertices.length * 3), 3)
  );
  geometry.setAttribute(
    "aT",
    new Float32BufferAttribute(
      vertices.map((v) => v.along),
      1
    )
  );
  geometry.setAttribute(
    "aSide",
    new Float32BufferAttribute(
      vertices.map((v) => v.sideSign),
      1
    )
  );
  geometry.setAttribute(
    "aKind",
    new Float32BufferAttribute(
      vertices.map((v) => v.kind),
      1
    )
  );
  geometry.setAttribute(
    "aStrand",
    new Float32BufferAttribute(
      vertices.flatMap((v) => v.strand),
      4
    )
  );
  geometry.setIndex(indices);
  return geometry;
};

// ---------------------------------------------------------------------------
// Achene: a spindle with ten ribs, spiny toward the beak
// ---------------------------------------------------------------------------
const buildAcheneGeometry = (): BufferGeometry => {
  const { acheneLength, acheneRadius } = config.anatomy;
  const rows = 28;
  const profile = range(rows + 1).map((row) => {
    const t = row / rows;
    const body = Math.sin(Math.PI * Math.min(1, t * 1.08)) ** 0.75;
    const neck = t > 0.86 ? 0.26 + (1 - t) * 1.4 : 1;
    return new Vector2(
      Math.max(0.004, acheneRadius * body * Math.min(1, neck)),
      t * acheneLength
    );
  });
  const lathe = new LatheGeometry(profile, 40);
  const position = lathe.getAttribute("position");
  const shade = range(position.count).map((index) => {
    const x = position.getX(index);
    const y = position.getY(index);
    const z = position.getZ(index);
    const angle = Math.atan2(z, x);
    const t = y / acheneLength;
    const rib = Math.abs(Math.cos(angle * 5));
    const spines =
      t > 0.55 && t < 0.88 ? Math.max(0, Math.sin(t * 90)) ** 6 * rib ** 8 : 0;
    const swell = 1 + 0.16 * rib ** 3 + 0.5 * spines;
    position.setXYZ(index, x * swell, y, z * swell);
    return Math.min(1, rib ** 4 * 0.6 + spines + (1 - t) * 0.15);
  });
  lathe.setAttribute(
    "color",
    new Float32BufferAttribute(
      shade.flatMap((s) => [s, s, s]),
      3
    )
  );
  lathe.computeVertexNormals();
  return lathe;
};

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------
export const createSeedMeshes = (
  anatomy: Anatomy,
  fibreMaterial: Material,
  acheneMaterial: Material
): SeedMeshes => {
  const count = anatomy.seeds.length;
  const geometry = buildFibreTemplate(anatomy);
  const origin = new InstancedBufferAttribute(
    new Float32Array(count * 3),
    3
  ).setUsage(DynamicDrawUsage);
  const turn = new InstancedBufferAttribute(
    new Float32Array(count * 4),
    4
  ).setUsage(DynamicDrawUsage);
  const state = new InstancedBufferAttribute(
    new Float32Array(count * 4),
    4
  ).setUsage(DynamicDrawUsage);
  const tint = new InstancedBufferAttribute(
    new Float32Array(count * 3),
    3
  ).setUsage(DynamicDrawUsage);
  geometry.setAttribute("iOrigin", origin);
  geometry.setAttribute("iQuat", turn);
  geometry.setAttribute("iState", state);
  geometry.setAttribute("iTint", tint);
  geometry.instanceCount = count;
  geometry.boundingSphere = new Sphere(new Vector3(), 1000);

  const fibres = new Mesh(geometry, fibreMaterial);
  fibres.frustumCulled = false;
  fibres.renderOrder = 2;

  const achenes = new InstancedMesh(
    buildAcheneGeometry(),
    acheneMaterial,
    count
  );
  achenes.instanceMatrix.setUsage(DynamicDrawUsage);
  achenes.frustumCulled = false;
  anatomy.seeds.forEach((seed) =>
    achenes.setColorAt(seed.index, new Color(...seed.husk))
  );

  const matrix = new Matrix4();
  const scale = new Vector3();

  const apex = new Vector3();
  const reach = config.anatomy.acheneLength + config.anatomy.beakLength;
  const depthOf = (pose: SeedPose, viewer: Vector3): number =>
    apex
      .set(0, reach, 0)
      .applyQuaternion(pose.rotation)
      .add(pose.position)
      .distanceToSquared(viewer);

  /** Writes every pose; fibres are drawn farthest first so each pappus keeps its own color over those behind it. */
  const write = (poses: readonly SeedPose[], viewer: Vector3): void => {
    const order = poses
      .map((pose, index) => ({ index, depth: depthOf(pose, viewer) }))
      .sort((a, b) => b.depth - a.depth);
    order.forEach(({ index }, slot) => {
      const pose = poses[index];
      const seed = anatomy.seeds[index];
      origin.setXYZ(slot, pose.position.x, pose.position.y, pose.position.z);
      turn.setXYZW(
        slot,
        pose.rotation.x,
        pose.rotation.y,
        pose.rotation.z,
        pose.rotation.w
      );
      state.setXYZW(slot, seed.rand, seed.beakScale, pose.open, pose.presence);
      tint.setXYZ(slot, ...seed.tint);
    });
    poses.forEach((pose, index) => {
      const size = pose.presence > 0.002 ? 1 : 0;
      matrix.compose(pose.position, pose.rotation, scale.setScalar(size));
      achenes.setMatrixAt(index, matrix);
    });
    [origin, turn, state, tint].forEach((attribute: BufferAttribute) => {
      attribute.needsUpdate = true;
    });
    achenes.instanceMatrix.needsUpdate = true;
  };

  return { fibres, achenes, write };
};
