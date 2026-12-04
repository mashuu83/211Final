/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: hears breath through the microphone: asks permission, learns the room's noise floor, and turns the rush of air on the mic into a breath strength from 0 to 1.

import { config } from "./config.js";
import { clamp, damp, smoothstep } from "./lib/utils.js";

export type MicStatus =
  "off" | "asking" | "calibrating" | "on" | "denied" | "unavailable";

export type Microphone = {
  start: () => Promise<void>;
  stop: () => void;
  /** Breath strength this frame, 0 (none) to 1 (hard). */
  sample: (dt: number) => number;
};

type Listening = {
  context: AudioContext;
  stream: MediaStream;
  analyser: AnalyserNode;
  spectrum: Float32Array<ArrayBuffer>;
  wave: Float32Array<ArrayBuffer>;
  floorDb: number;
  calibration: number[];
  calibratedAt: number;
  recent: { at: number; value: number }[];
};

// ---------------------------------------------------------------------------
// Features of one analysis frame
// ---------------------------------------------------------------------------
const decibels = (wave: Float32Array): number => {
  const power =
    wave.reduce((sum, value) => sum + value * value, 0) / wave.length;
  return 10 * Math.log10(Math.max(power, 1e-12));
};

/** Power in a band, from an analyser spectrum in dB. */
const bandPowers = (
  spectrum: Float32Array,
  binHz: number,
  low: number,
  high: number
): number[] =>
  Array.from(
    spectrum.subarray(
      Math.max(1, Math.round(low / binHz)),
      Math.round(high / binHz)
    )
  ).map((db) => 10 ** (db / 10));

/** Spectral flatness of one window: geometric over arithmetic mean of power. */
const flatness = (powers: number[]): number => {
  const mean = powers.reduce((sum, p) => sum + p, 0) / powers.length;
  const logMean =
    powers.reduce((sum, p) => sum + Math.log(Math.max(p, 1e-20)), 0) /
    powers.length;
  return mean > 0 ? Math.exp(logMean) / mean : 0;
};

/**
 * Flatness measured in narrow windows and averaged. Noise scores about 0.5 in
 * every window whatever its overall slope, so the steep rumble of breath on a
 * mic counts; the harmonics of a voice, a whistle or music score near 0.
 */
const localFlatness = (powers: number[], window: number): number => {
  const windows = Array.from(
    { length: Math.floor(powers.length / window) },
    (_, index) => flatness(powers.slice(index * window, (index + 1) * window))
  );
  return windows.length
    ? windows.reduce((sum, f) => sum + f, 0) / windows.length
    : 0;
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? -90;
};

// ---------------------------------------------------------------------------
// Microphone
// ---------------------------------------------------------------------------
export const createMicrophone = (
  onStatus: (status: MicStatus) => void
): Microphone => {
  const m = config.microphone;
  let listening: Listening | null = null;
  let level = 0;
  let peakAbove: number = config.microphone.startPeakDb;
  let clock = 0;

  const stop = (): void => {
    if (listening) {
      listening.stream.getTracks().forEach((track) => track.stop());
      void listening.context.close();
    }
    listening = null;
    level = 0;
    onStatus("off");
  };

  const start = async (): Promise<void> => {
    if (listening) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      onStatus("unavailable");
      return;
    }
    onStatus("asking");
    try {
      // Voice processing would scrub out exactly the noise breath makes.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        }
      });
      const context = new AudioContext();
      await context.resume();
      const analyser = context.createAnalyser();
      analyser.fftSize = m.fftSize;
      analyser.smoothingTimeConstant = 0;
      context.createMediaStreamSource(stream).connect(analyser);
      stream
        .getAudioTracks()
        .forEach((track) => track.addEventListener("ended", stop));
      listening = {
        context,
        stream,
        analyser,
        spectrum: new Float32Array(analyser.frequencyBinCount),
        wave: new Float32Array(analyser.fftSize),
        floorDb: -90,
        calibration: [],
        calibratedAt: clock + m.calibrationSeconds,
        recent: []
      };
      onStatus("calibrating");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      onStatus(
        name === "NotAllowedError" || name === "SecurityError"
          ? "denied"
          : "unavailable"
      );
    }
  };

  const sample = (dt: number): number => {
    clock += dt;
    if (!listening) return 0;
    const l = listening;
    l.analyser.getFloatTimeDomainData(l.wave);
    l.analyser.getFloatFrequencyData(l.spectrum);
    const loudness = decibels(l.wave);

    // Learn the room before listening for breath.
    if (l.calibratedAt > 0) {
      l.calibration.push(loudness);
      if (clock < l.calibratedAt) return 0;
      l.floorDb = median(l.calibration);
      l.calibratedAt = 0;
      onStatus("on");
    }

    const binHz = l.context.sampleRate / l.analyser.fftSize;
    const band = bandPowers(l.spectrum, binHz, m.band[0], m.band[1]);

    const above = loudness - l.floorDb - m.marginDb;
    // Strength is measured against the hardest breath heard so far, so anyone's
    // hardest effort reads as hard on any microphone.
    const range = clamp(peakAbove * m.peakShare, m.rangeDb[0], m.rangeDb[1]);
    const strength = clamp(above / range, 0, 1);
    const breathy = smoothstep(
      m.noiseGate[0],
      m.noiseGate[1],
      localFlatness(band, m.flatnessWindow)
    );
    if (breathy > 0.5 && above > peakAbove)
      peakAbove = damp(peakAbove, above, m.peakRise, dt);
    const heard = strength * breathy;

    // Breath is sustained; a tap, plosive or the edge of a loud sound lasts a frame or two.
    l.recent = [
      ...l.recent.filter((entry) => clock - entry.at < m.sustainSeconds),
      { at: clock, value: heard }
    ];
    const target = Math.min(...l.recent.map((entry) => entry.value));

    // The room's floor drifts slowly; never learn from breath itself.
    if (target < 0.02)
      l.floorDb = damp(
        l.floorDb,
        loudness,
        loudness < l.floorDb ? 2 : m.floorRise,
        dt
      );

    level = damp(level, target, target > level ? m.attack : m.release, dt);
    return level;
  };

  return { start, stop, sample };
};
