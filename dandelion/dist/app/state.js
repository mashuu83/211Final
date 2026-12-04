/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */
export const createStore = (initial) => {
    let state = initial;
    const listeners = new Set();
    const regrowHandlers = new Set();
    const set = (patch) => {
        const changed = Object.keys(patch).some((key) => patch[key] !== state[key]);
        if (!changed)
            return;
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
