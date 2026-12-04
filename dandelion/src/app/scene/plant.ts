/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: builds the plant under the seeds: the pitted receptacle, the hollow scape curving out of frame, and the reflexed involucre bracts.

import {
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  SphereGeometry,
  Vector3,
  BufferGeometry,
  type Material
} from "three/webgpu";
import { config } from "../config.js";
import { createRandom, range, smoothstep } from "../lib/utils.js";
import type { Anatomy } from "./anatomy.js";
import type { Palette } from "./materials.js";

type PlantMaterials = {
  receptacle: Material;
  stem: Material;
  bract: Material;
};

const mixColor = (a: Color, b: Color, t: number): Color => a.clone().lerp(b, t);

// ---------------------------------------------------------------------------
// Receptacle: a domed knob with a pit under every achene
// ---------------------------------------------------------------------------
const buildReceptacle = (
  anatomy: Anatomy,
  palette: Palette
): BufferGeometry => {
  const { receptacleRadius, seedPolarLimit } = config.anatomy;
  const geometry = new SphereGeometry(receptacleRadius, 120, 80);
  const position = geometry.getAttribute("position");
  const pitRadius = 0.095;
  const directions = anatomy.seeds.map((seed) =>
    seed.anchor.clone().normalize()
  );
  const point = new Vector3();

  const colors = range(position.count).flatMap((index) => {
    point.fromBufferAttribute(position, index);
    const direction = point.clone().normalize();
    const polar = Math.acos(direction.y);
    const nearest = directions.reduce(
      (best, d) => Math.max(best, d.dot(direction)),
      -1
    );
    const gap = Math.acos(Math.min(1, nearest));
    const pit =
      polar < seedPolarLimit ? Math.max(0, 1 - (gap / pitRadius) ** 2) : 0;
    const rim =
      polar < seedPolarLimit
        ? Math.exp(-(((gap - pitRadius * 1.15) / 0.03) ** 2))
        : 0;
    const stemward = smoothstep(
      seedPolarLimit - 0.15,
      seedPolarLimit + 0.2,
      polar
    );
    const radius =
      receptacleRadius * (1 - pit * 0.06 + rim * 0.02) * (1 - stemward * 0.18);
    position.setXYZ(
      index,
      direction.x * radius,
      direction.y * radius * 0.86,
      direction.z * radius
    );
    const tissue = mixColor(
      palette.receptacle,
      palette.receptaclePit,
      pit * 0.9
    );
    return mixColor(tissue, palette.stem, stemward).toArray();
  });
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
};

// ---------------------------------------------------------------------------
// Scape: hollow stem, slightly thickened under the head
// ---------------------------------------------------------------------------
const stemTop = new Vector3(0, -0.2, 0);

const buildStem = (palette: Palette): BufferGeometry => {
  const { stemRadius, stemCurve } = config.anatomy;
  const curve = new CatmullRomCurve3([
    stemTop,
    ...stemCurve.map((point) => new Vector3(...point))
  ]);
  const rows = 220;
  const around = 36;
  const frames = curve.computeFrenetFrames(rows, false);
  const grid = range(rows + 1).flatMap((row) =>
    range(around + 1).map((column) => ({ row, column }))
  );
  const positions = grid.flatMap(({ row, column }) => {
    const u = row / rows;
    const angle = (column / around) * Math.PI * 2;
    const flare = 1 + 0.35 * Math.exp(-u * curve.getLength() * 2.2);
    const radius = stemRadius * flare * (1 + u * 0.25);
    const center = curve.getPointAt(u);
    const offset = frames.normals[row]
      .clone()
      .multiplyScalar(Math.cos(angle) * radius)
      .add(
        frames.binormals[row].clone().multiplyScalar(Math.sin(angle) * radius)
      );
    return center.add(offset).toArray();
  });
  const colors = grid.flatMap(({ row }) => {
    const u = row / rows;
    const flush = smoothstep(0.08, 0.7, u);
    return mixColor(palette.stem, palette.stemBase, flush * 0.85).toArray();
  });
  const uvs = grid.flatMap(({ row, column }) => [column / around, row / rows]);
  const indices = range(rows).flatMap((row) =>
    range(around).flatMap((column) => {
      const a = row * (around + 1) + column;
      const b = a + around + 1;
      return [a, b, a + 1, b, b + 1, a + 1];
    })
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

// ---------------------------------------------------------------------------
// Involucre: narrow bracts bent sharply back down the stem
// ---------------------------------------------------------------------------
const buildBracts = (variant: number, palette: Palette): BufferGeometry => {
  const { bractCount, bractLength, stemRadius } = config.anatomy;
  const random = createRandom(variant * 2731 + 11);
  const rows = 22;
  const across = [-1, -0.5, 0, 0.5, 1];

  const bracts = range(bractCount).map((index) => {
    const outerRing = index % 3 === 2;
    return {
      azimuth: ((index + random() * 0.5) / bractCount) * Math.PI * 2,
      length: bractLength * (outerRing ? 0.62 : 0.85 + random() * 0.3),
      width: (outerRing ? 0.085 : 0.12) * (0.85 + random() * 0.3),
      tilt: 0.05 + random() * 0.12,
      curl: 0.25 + random() * 0.35,
      twist: (random() - 0.5) * 0.5,
      ripe: random()
    };
  });

  const sheets = bracts.map((bract) => {
    const outward = new Vector3(
      Math.cos(bract.azimuth),
      0,
      Math.sin(bract.azimuth)
    );
    const tangential = new Vector3(
      -Math.sin(bract.azimuth),
      0,
      Math.cos(bract.azimuth)
    );
    const base = stemTop
      .clone()
      .add(new Vector3(0, -0.05, 0))
      .addScaledVector(outward, stemRadius * 1.05);
    const step = bract.length / rows;

    // Walk the midrib: out and down, swinging back along the stem, the tip lifting away.
    const spine = range(rows + 1).reduce<{
      points: Vector3[];
      heading: number;
    }>(
      (walk, row) => {
        const s = row / rows;
        const heading =
          -0.95 -
          0.6 * smoothstep(0, 0.35, s) +
          bract.curl * smoothstep(0.55, 1, s) -
          bract.tilt;
        const last = walk.points[walk.points.length - 1] ?? base;
        const next =
          row === 0
            ? base.clone()
            : last
                .clone()
                .addScaledVector(outward, Math.cos(heading) * step)
                .add(new Vector3(0, Math.sin(heading) * step, 0));
        return { points: [...walk.points, next], heading };
      },
      { points: [], heading: 0 }
    ).points;

    return spine.flatMap((point, row) => {
      const s = row / rows;
      const halfWidth =
        (bract.width / 2) *
        Math.sin(Math.PI * Math.min(1, 0.18 + s * 0.95)) ** 0.7;
      return across.map((a) => {
        const keel = (1 - a * a) * 0.012;
        const twist = bract.twist * s;
        const lateral = tangential.clone().applyAxisAngle(outward, twist);
        const position = point
          .clone()
          .addScaledVector(lateral, a * halfWidth)
          .addScaledVector(outward, keel);
        const tipTone = smoothstep(0.45, 1, s) * (0.5 + bract.ripe * 0.5);
        const color = mixColor(palette.bract, palette.bractTip, tipTone);
        return { position, color, uv: [(a + 1) / 2, s] };
      });
    });
  });

  const columns = across.length;
  const perSheet = (rows + 1) * columns;
  const vertices = sheets.flat();
  const indices = sheets.flatMap((_, sheet) =>
    range(rows).flatMap((row) =>
      range(columns - 1).flatMap((column) => {
        const a = sheet * perSheet + row * columns + column;
        const b = a + columns;
        return [a, b, a + 1, b, b + 1, a + 1];
      })
    )
  );
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new Float32BufferAttribute(
      vertices.flatMap((v) => v.position.toArray()),
      3
    )
  );
  geometry.setAttribute(
    "color",
    new Float32BufferAttribute(
      vertices.flatMap((v) => v.color.toArray()),
      3
    )
  );
  geometry.setAttribute(
    "uv",
    new Float32BufferAttribute(
      vertices.flatMap((v) => v.uv),
      2
    )
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
};

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------
export type Plant = {
  stem: Mesh;
  head: Group;
};

export const createPlant = (
  anatomy: Anatomy,
  variant: number,
  palette: Palette,
  materials: PlantMaterials
): Plant => {
  const head = new Group();
  head.add(new Mesh(buildReceptacle(anatomy, palette), materials.receptacle));
  head.add(new Mesh(buildBracts(variant, palette), materials.bract));
  const stem = new Mesh(buildStem(palette), materials.stem);
  return { stem, head };
};
