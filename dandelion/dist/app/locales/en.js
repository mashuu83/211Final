/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */
export const en = {
    title: "Dandelion",
    description: (attached, total) => attached === total
        ? `A dandelion seed clock in low evening sun, all ${total} seeds in place, each a different color.`
        : attached === 0
            ? "A bare dandelion clock: every seed has been blown away, leaving the pitted head on its stem."
            : `A dandelion seed clock, ${attached} of ${total} seeds still in place.`,
    breath: {
        press: "Press and hold",
        remember: "Make a wish, and don't forget to blow!",
        reading: (puffs) => {
            const words = [
                "one",
                "two",
                "three",
                "four",
                "five",
                "six",
                "seven",
                "eight",
                "nine",
                "ten",
                "eleven",
                "twelve"
            ];
            const hour = words[puffs - 1];
            if (!hour)
                return `${puffs} puffs. It's past twelve, and your wish is on its way.`;
            const capital = hour.charAt(0).toUpperCase() + hour.slice(1);
            return `${capital} ${puffs === 1 ? "puff" : "puffs"}. It's ${hour} o'clock.`;
        },
        asking: "Allow the microphone, then press and hold again",
        denied: "Blowing needs the microphone. Allow it for this page in your browser's site settings.",
        unavailable: "Blowing needs a microphone, and none was found."
    },
    regrow: "Grow another",
    status: {
        loading: "Opening the clock",
        failed: (detail) => `The dandelion could not be drawn: ${detail}`,
        interrupted: (detail) => `The dandelion stopped responding: ${detail}`
    }
};
