/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

// Intended use: checks the URL query against the pen's settings shape and reports what was wrong, falling back to defaults.

import type { Tier } from "./config.js";

export type ViewParams = {
  variant: number;
  tier: Tier | null;
  still: boolean;
};

export type ParseResult = {
  params: ViewParams;
  problems: string[];
};

const tiers: readonly Tier[] = ["high", "medium"];

export const parseViewParams = (
  search: string,
  defaults: ViewParams
): ParseResult => {
  const query = new URLSearchParams(search);
  const problems: string[] = [];

  const rawVariant = query.get("plant");
  const variant = rawVariant === null ? defaults.variant : Number(rawVariant);
  const variantOk =
    Number.isInteger(variant) && variant >= 1 && variant <= 9999;
  if (rawVariant !== null && !variantOk) {
    problems.push(
      `URL plant: expected a whole number from 1 to 9999, got "${rawVariant}"`
    );
  }

  const rawTier = query.get("tier");
  const tierOk =
    rawTier === null || (tiers as readonly string[]).includes(rawTier);
  if (!tierOk)
    problems.push(
      `URL tier: expected one of ${tiers.join(", ")}, got "${rawTier}"`
    );

  const rawStill = query.get("still");
  const stillOk = rawStill === null || rawStill === "1" || rawStill === "0";
  if (!stillOk) problems.push(`URL still: expected 1 or 0, got "${rawStill}"`);

  return {
    params: {
      variant: variantOk ? variant : defaults.variant,
      tier: tierOk && rawTier !== null ? (rawTier as Tier) : defaults.tier,
      still: stillOk ? rawStill === "1" : defaults.still
    },
    problems
  };
};

export const writeViewParams = (
  params: ViewParams,
  defaults: ViewParams
): string => {
  const query = new URLSearchParams();
  if (params.variant !== defaults.variant)
    query.set("plant", String(params.variant));
  if (params.tier !== defaults.tier && params.tier !== null)
    query.set("tier", params.tier);
  if (params.still) query.set("still", "1");
  const text = query.toString();
  return text ? `?${text}` : "";
};
