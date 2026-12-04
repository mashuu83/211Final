/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: entry point: reads the URL, starts the stage, the world, the input and the interface, and routes every error to the status line.

import { config, type Tier } from "./config.js";
import { createMicrophone } from "./audio.js";
import { attachGestures } from "./gestures.js";
import { en } from "./locales/en.js";
import { createCameraRig } from "./scene/camera.js";
import { createStage } from "./scene/stage.js";
import { createWorld } from "./scene/world.js";
import {
  parseViewParams,
  writeViewParams,
  type ViewParams
} from "./schemas.js";
import { createStore } from "./state.js";
import { mountViews } from "./views.js";

const strings = en;
const status = document.getElementById("startup-status");
let started = false;

export const reportError = (error: unknown): void => {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(error);
  if (status) {
    status.textContent = started
      ? strings.status.interrupted(detail)
      : strings.status.failed(detail);
    status.dataset.state = "error";
  }
};

window.addEventListener("error", (event) =>
  reportError(event.error ?? event.message)
);
window.addEventListener("unhandledrejection", (event) =>
  reportError(event.reason)
);

const find = <T extends HTMLElement>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`The page is missing ${selector}`);
  return element;
};

const deviceTier = (): Tier =>
  window.matchMedia("(pointer: coarse)").matches &&
  Math.max(screen.width, screen.height) < 1100
    ? "medium"
    : "high";

const boot = async (): Promise<void> => {
  document.title = strings.title;
  if (status) status.textContent = strings.status.loading;

  const defaults: ViewParams = {
    variant: config.plant.defaultVariant,
    tier: null,
    still: false
  };
  const { params, problems } = parseViewParams(location.search, defaults);
  problems.forEach((problem) => console.warn(problem));
  const query = writeViewParams(params, defaults);
  if (query !== location.search)
    history.replaceState(
      null,
      "",
      `${location.pathname}${query}${location.hash}`
    );
  const still =
    params.still ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tier = params.tier ?? deviceTier();

  const total = config.plant.seedCount;
  const store = createStore({
    view: { ...params, still },
    total,
    attached: total,
    hasBlown: false,
    ready: false,
    mic: "off",
    pressing: false,
    puffs: 0
  });
  const microphone = createMicrophone(store.setMic);

  const canvas = find<HTMLCanvasElement>(".stage-canvas");
  const views = mountViews(
    {
      canvas,
      breath: find(".breath"),
      breathNote: find(".breath-note"),
      breathNoteText: find(".breath-note-text"),
      breathPress: find<HTMLButtonElement>(".breath-press"),
      regrowText: find(".regrow-text"),
      regrow: find<HTMLButtonElement>(".regrow"),
      live: find(".live-description")
    },
    store,
    strings,
    {
      begin: () => {
        if (!["asking", "calibrating", "on"].includes(store.get().mic))
          void microphone.start();
      }
    }
  );
  // Close the microphone while the page is out of sight; the next press reopens it.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) microphone.stop();
  });

  const stage = await createStage(canvas);
  const rig = createCameraRig(stage.camera);
  attachGestures(canvas, rig);
  const world = createWorld(
    stage,
    rig,
    store,
    {
      onHead: (head) => views.placeCaption(head),
      breath: (dt) => {
        const level = microphone.sample(dt);
        return store.get().pressing ? level : 0;
      }
    },
    config.tiers[tier].bristlesPerSeed
  );
  world.update(0, 0);
  await stage.renderer.compileAsync(stage.scene, stage.camera);

  if (status) status.textContent = "";
  store.setReady();
  started = true;
  stage.start(world.update);
};

boot().catch(reportError);
