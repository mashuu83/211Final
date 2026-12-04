/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */
export const config = {
    locale: "en",
    plant: {
        seedCount: 180,
        defaultVariant: 1
    },
    anatomy: {
        receptacleRadius: 0.3,
        acheneLength: 0.4,
        acheneRadius: 0.048,
        beakLength: 0.92,
        beakRadius: 0.005,
        bristleLength: 0.56,
        bristleRadius: 0.0013,
        bristleSegments: 6,
        bristleOpenAngle: 1.28,
        seedPolarLimit: 2.62,
        stemRadius: 0.12,
        /** Where the scape runs below the head, ending at its base out of frame: a gentle lean to the lower left. */
        stemCurve: [
            [-0.22, -2, 0.06],
            [-1.35, -5, 0.32],
            [-3.5, -10, 0.9],
            [-7.8, -24, 2.1]
        ],
        bractCount: 15,
        bractLength: 1.35
    },
    tiers: {
        high: { bristlesPerSeed: 96 },
        medium: { bristlesPerSeed: 64 }
    },
    camera: {
        fov: 22,
        near: 0.5,
        far: 200,
        target: [0, -0.55, 0],
        frameRadius: 3.5,
        yaw: 0.32,
        pitch: 0.06,
        yawLimit: 1.1,
        pitchLimit: [-0.35, 0.7],
        zoomLimit: [0.55, 1.35],
        returnRate: 0.6,
        followRate: 9,
        dragSpeed: 0.0055,
        keyStep: 0.12
    },
    lens: {
        aperture: 0.42,
        focusBias: 0.45,
        maxBlur: 0.09
    },
    wind: {
        swayAngle: 0.012,
        swayPeriod: 5.3,
        gustPeriod: 13,
        flutter: 0.018
    },
    breath: {
        maxSpeed: 55
    },
    microphone: {
        fftSize: 2048,
        calibrationSeconds: 0.8,
        marginDb: 6,
        /** The breath loudness (dB above the room, past the margin) that reads as hard is learned from the person: */
        startPeakDb: 12,
        /** a breath at this share of their hardest reads as full strength, */
        peakShare: 0.7,
        /** within these bounds, */
        rangeDb: [7, 24],
        /** learned at this rate while they blow harder than ever. */
        peakRise: 4,
        band: [150, 4000],
        flatnessWindow: 12,
        noiseGate: [0.42, 0.55],
        sustainSeconds: 0.12,
        floorRise: 0.08,
        attack: 6,
        release: 5
    },
    puff: {
        start: 0.12,
        end: 0.04
    },
    release: {
        gripRange: [0.12, 0.8],
        gripSkew: 1.3,
        leeExposure: 0.8,
        fatigueStart: 0.65,
        fatigueRate: 1.4,
        /** How fast a loosened seed firms up again between puffs. */
        recovery: 0.06,
        /** Share of every surviving seed's grip a full-strength puff takes away. */
        loosenPerPuff: 0.35
    },
    flight: {
        timeScale: 0.3,
        responseTime: 0.035,
        terminalFall: 30,
        tumbleRate: 5,
        exitRadius: 40
    },
    regrow: {
        duration: 2.6,
        stagger: 1.4
    },
    opening: {
        duration: 3.2,
        stagger: 1.6
    },
    caption: {
        /** How far the hair tips reach, as a share of the clock's nominal radius, so captions clear them. */
        headReach: 1.18,
        /** Reach of a bare head with its bracts, in cm. */
        bareReach: 0.66,
        /** Room the caption needs beside the clock, in CSS pixels, before it moves above or below. */
        besideRoom: 300,
        /** Narrowest room beside the clock still preferred over a caption below it. */
        besideMin: 170,
        /** Closest a caption may come to the top of the screen, in CSS pixels. */
        topMargin: 12,
        /** The caption's usual distance from the head, in CSS pixels, for the fit check (CSS sets the exact gap). */
        gap: 24
    },
    renderer: {
        maxPixelRatio: 2
    }
};
