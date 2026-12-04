/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */
// Intended use: turns pointer, wheel and key input on the canvas into camera moves: drag orbits, pinch or wheel zooms, arrow keys turn, plus and minus zoom.
import { config } from "./config.js";
export const attachGestures = (canvas, rig) => {
    const { camera } = config;
    const pointers = new Map();
    const keys = new Set();
    let pinchSpan = 0;
    const span = () => {
        const [a, b] = [...pointers.values()];
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const settle = () => {
        const gesture = pointers.size === 0 ? "idle" : pointers.size === 1 ? "orbit" : "pinch";
        canvas.dataset.gesture = gesture;
        rig.hold(gesture !== "idle" || keys.size > 0);
    };
    // -------------------------------------------------------------------------
    // Pointer
    // -------------------------------------------------------------------------
    canvas.addEventListener("pointerdown", (event) => {
        try {
            canvas.setPointerCapture(event.pointerId);
        }
        catch {
            // A pointer that is already gone cannot be captured; the gesture still works without it.
        }
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        pinchSpan = span();
        settle();
    });
    canvas.addEventListener("pointermove", (event) => {
        const point = pointers.get(event.pointerId);
        if (!point)
            return;
        const dx = event.clientX - point.x;
        const dy = event.clientY - point.y;
        point.x = event.clientX;
        point.y = event.clientY;
        if (pointers.size >= 2) {
            const next = span();
            if (pinchSpan > 0 && next > 0)
                rig.zoomBy(pinchSpan / next);
            pinchSpan = next;
        }
        else {
            rig.orbitBy(-dx * camera.dragSpeed, dy * camera.dragSpeed);
        }
    });
    const release = (event) => {
        if (!pointers.delete(event.pointerId))
            return;
        pinchSpan = span();
        settle();
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    canvas.addEventListener("wheel", (event) => {
        event.preventDefault();
        rig.zoomBy(Math.exp(event.deltaY * 0.0012));
    }, { passive: false });
    // -------------------------------------------------------------------------
    // Keyboard
    // -------------------------------------------------------------------------
    const turns = {
        ArrowLeft: [camera.keyStep, 0],
        ArrowRight: [-camera.keyStep, 0],
        ArrowUp: [0, camera.keyStep],
        ArrowDown: [0, -camera.keyStep]
    };
    const zooms = {
        "+": 0.9,
        "=": 0.9,
        "-": 1.11,
        _: 1.11
    };
    canvas.addEventListener("keydown", (event) => {
        const turn = turns[event.key];
        if (turn) {
            event.preventDefault();
            keys.add(event.key);
            rig.orbitBy(turn[0], turn[1]);
        }
        else if (zooms[event.key]) {
            event.preventDefault();
            rig.zoomBy(zooms[event.key]);
        }
        settle();
    });
    canvas.addEventListener("keyup", (event) => {
        keys.delete(event.key);
        settle();
    });
    canvas.addEventListener("blur", () => {
        keys.clear();
        settle();
    });
};
