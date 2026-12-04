/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: the interface over the scene: the press-and-hold button and the note it reveals, the regrow control, and the spoken description of the clock, all driven by the store.

import type { MicStatus } from "./audio.js";
import { config } from "./config.js";
import type { Strings } from "./locales/types.js";
import type { HeadOnScreen } from "./scene/world.js";
import type { PenState, Store } from "./state.js";

type ViewElements = {
  canvas: HTMLCanvasElement;
  breath: HTMLElement;
  breathNote: HTMLElement;
  breathNoteText: HTMLElement;
  breathPress: HTMLButtonElement;
  regrow: HTMLButtonElement;
  regrowText: HTMLElement;
  live: HTMLElement;
};

type Listening = {
  /** Called on every press; opens the microphone the first time. */
  begin: () => void;
};

export type Views = {
  /** Keeps the caption beside the clock as it sways and turns. */
  placeCaption: (head: HeadOnScreen) => void;
};

type Note = { text: string; icon: boolean; linger: boolean };

const settleDelay = 1200;
const lingerDelay = 4000;
const readingDelay = 1400;
const holdKeys = new Set([" ", "Enter"]);

const noteFor = (mic: MicStatus, strings: Strings): Note => {
  const b = strings.breath;
  const notes: Record<MicStatus, Note> = {
    off: { text: b.remember, icon: true, linger: false },
    asking: { text: b.asking, icon: false, linger: true },
    calibrating: { text: b.remember, icon: true, linger: false },
    on: { text: b.remember, icon: true, linger: false },
    denied: { text: b.denied, icon: false, linger: true },
    unavailable: { text: b.unavailable, icon: false, linger: true }
  };
  return notes[mic];
};

export const mountViews = (
  elements: ViewElements,
  store: Store,
  strings: Strings,
  listening: Listening
): Views => {
  const {
    canvas,
    breath,
    breathNote,
    breathNoteText,
    breathPress,
    regrow,
    regrowText,
    live
  } = elements;
  regrowText.textContent = strings.regrow;
  breathPress.setAttribute("aria-label", strings.breath.press);
  regrow.addEventListener("click", () => {
    store.regrow();
    canvas.focus({ preventScroll: true });
  });

  // -------------------------------------------------------------------------
  // Press and hold, by pointer or by Space and Enter
  // -------------------------------------------------------------------------
  const press = (): void => {
    if (store.get().pressing) return;
    store.setPressing(true);
    listening.begin();
  };
  const lift = (): void => store.setPressing(false);

  breathPress.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    try {
      breathPress.setPointerCapture(event.pointerId);
    } catch {
      // A pointer that is already gone cannot be captured; the press still counts.
    }
    press();
  });
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((type) =>
    breathPress.addEventListener(type, lift)
  );
  breathPress.addEventListener("contextmenu", (event) =>
    event.preventDefault()
  );
  breathPress.addEventListener("keydown", (event) => {
    if (!holdKeys.has(event.key)) return;
    event.preventDefault();
    if (!event.repeat) press();
  });
  breathPress.addEventListener("keyup", (event) => {
    if (holdKeys.has(event.key)) lift();
  });
  breathPress.addEventListener("blur", lift);
  // A click from assistive technology arrives without a press; treat it as a short one.
  breathPress.addEventListener("click", (event) => {
    if (event.detail === 0 && !store.get().pressing) listening.begin();
  });

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------
  let lingerUntil = 0;
  let readingAt = 0;
  let lingerTimer = 0;
  let announceTimer = 0;
  let announced = -1;

  const render = (state: PenState): void => {
    const now = performance.now();
    const note = noteFor(state.mic, strings);
    if (state.pressing && note.linger) lingerUntil = now + lingerDelay;
    const lingering = !state.pressing && note.linger && now < lingerUntil;

    // The bare clock tells the hour a beat after the last seeds leave.
    const bare = state.attached === 0 && state.puffs > 0 && !state.pressing;
    if (bare && readingAt === 0) readingAt = now + readingDelay;
    if (!bare) readingAt = 0;
    const reading = bare && now >= readingAt;

    const shown = state.pressing || lingering || reading;
    breath.hidden = !state.ready;
    breathPress.dataset.pressed = String(state.pressing);
    // A bare clock has nothing left to blow: growing another takes the button's place.
    const cleared = state.attached === 0 && !state.pressing;
    breathPress.hidden = cleared;
    regrow.dataset.place = cleared ? "center" : "corner";
    breathNote.dataset.state = shown ? "shown" : "hidden";
    breathNote.dataset.icon = reading
      ? "clock"
      : note.icon && state.pressing
        ? "wind"
        : "none";
    if (state.pressing || lingering) breathNoteText.textContent = note.text;
    else if (reading)
      breathNoteText.textContent = strings.breath.reading(state.puffs);

    // Lingering notes clear themselves; a pending reading shows itself.
    window.clearTimeout(lingerTimer);
    const wake = lingering ? lingerUntil : bare && !reading ? readingAt : 0;
    if (wake > 0)
      lingerTimer = window.setTimeout(
        () => render(store.get()),
        wake - now + 20
      );
  };

  store.subscribe((state) => {
    render(state);
    regrow.hidden = state.attached === state.total;
    const description = strings.description(state.attached, state.total);
    canvas.setAttribute("aria-label", description);

    // Speak the count once the seeds stop leaving, not on every seed.
    window.clearTimeout(announceTimer);
    announceTimer = window.setTimeout(() => {
      if (state.ready && state.attached !== announced && announced !== -1)
        live.textContent = description;
      announced = state.attached;
    }, settleDelay);
  });

  let placed = "";
  let stacked: "above" | "below" | "right" = "above";
  let lastStackedHeight = 0;

  /**
   * Beside the clock when there is room; otherwise above it, or below it when
   * the caption would run off the top. It never covers the head.
   */
  const placeCaption = ({ x, y, radius }: HeadOnScreen): void => {
    const { besideRoom, besideMin, topMargin, gap } = config.caption;
    const room = window.innerWidth - (x + radius);
    if (breathNote.dataset.state === "shown" && room < besideRoom) {
      const box = breathNote.getBoundingClientRect();
      const height =
        breathNote.dataset.side === "right" ? lastStackedHeight : box.height;
      if (breathNote.dataset.side !== "right") lastStackedHeight = box.height;
      const fitsAbove = y - radius - gap - height >= topMargin;
      stacked = fitsAbove ? "above" : room >= besideMin ? "right" : "below";
    }
    const side = room >= besideRoom ? "right" : stacked;
    const key = `${Math.round(x)} ${Math.round(y)} ${Math.round(radius)} ${side}`;
    if (key === placed) return;
    placed = key;
    breathNote.style.setProperty("--head-x", `${x.toFixed(1)}px`);
    breathNote.style.setProperty("--head-y", `${y.toFixed(1)}px`);
    breathNote.style.setProperty("--head-r", `${radius.toFixed(1)}px`);
    breathNote.dataset.side = side;
  };

  return { placeCaption };
};
