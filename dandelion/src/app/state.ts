/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: the store: how many seeds remain, whether the viewer has blown yet, the URL-backed view settings, and the actions that change them.

import type { MicStatus } from "./audio.js";
import type { ViewParams } from "./schemas.js";

export type PenState = {
  view: ViewParams;
  total: number;
  attached: number;
  hasBlown: boolean;
  ready: boolean;
  mic: MicStatus;
  pressing: boolean;
  /** Breaths since the clock last grew that blew at least one seed away. */
  puffs: number;
};

type Listener = (state: PenState) => void;

export type Store = {
  get: () => PenState;
  subscribe: (listener: Listener) => () => void;
  setReady: () => void;
  setMic: (mic: MicStatus) => void;
  setPressing: (pressing: boolean) => void;
  addPuff: () => void;
  setAttached: (attached: number) => void;
  markBlown: () => void;
  regrow: () => void;
  onRegrow: (handler: () => void) => void;
};

export const createStore = (initial: PenState): Store => {
  let state = initial;
  const listeners = new Set<Listener>();
  const regrowHandlers = new Set<() => void>();

  const set = (patch: Partial<PenState>): void => {
    const changed = (Object.keys(patch) as (keyof PenState)[]).some(
      (key) => patch[key] !== state[key]
    );
    if (!changed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener(state));
  };

  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    setReady: () => set({ ready: true }),
    setMic: (mic) => set({ mic }),
    setPressing: (pressing) => set({ pressing }),
    addPuff: () => set({ puffs: state.puffs + 1 }),
    setAttached: (attached) => set({ attached }),
    markBlown: () => set({ hasBlown: true }),
    regrow: () => {
      regrowHandlers.forEach((handler) => handler());
      set({ attached: state.total, puffs: 0 });
    },
    onRegrow: (handler) => {
      regrowHandlers.add(handler);
    }
  };
};
