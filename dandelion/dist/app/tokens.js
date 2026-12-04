/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */
// Intended use: design-system values CSS cannot express: tone mapping, light strengths, fibre optics, seed hue spread and material finishes.
import { NeutralToneMapping } from "three/webgpu";
export const tokens = {
    toneMapping: NeutralToneMapping,
    exposure: 1.05,
    sun: {
        direction: [-0.42, 0.36, -0.83],
        intensity: 2.4
    },
    sky: {
        intensity: 1.5
    },
    halation: {
        strength: 0.26,
        radius: 0.55,
        threshold: 0.55
    },
    fibre: {
        diffuse: 0.22,
        sheen: 0.32,
        sheenPower: 70,
        transmission: 1.8,
        transmissionPower: 5,
        ambient: 0.22,
        coverage: 1.5,
        coreShade: 0.42
    },
    seedHue: {
        lightness: 0.74,
        chroma: 0.22,
        tipWhiteness: 0.6,
        backlitChroma: 1
    },
    finish: {
        acheneRoughness: 0.62,
        stemRoughness: 0.42,
        bractRoughness: 0.55,
        receptacleRoughness: 0.8,
        stemTranslucency: 0.55,
        bractTranslucency: 1.2
    }
};
