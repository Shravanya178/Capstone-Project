import type { Config } from "tailwindcss";

/**
 * Colour carries meaning, borrowed from stained slides:
 * haem = action and nuclei, dab = receptor positive, eosin = text the system read,
 * stop = a safety rule, hold = unresolved.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: "#F7F7FB",
        sheet: "#FFFFFF",
        ink: "#17112E",
        quiet: "#5E5976",
        line: "#E1DFEC",
        haem: { DEFAULT: "#43339B", deep: "#241A5C", soft: "#ECEAF8", mid: "#8C80CC" },
        dab: { DEFAULT: "#8A4F1D", soft: "#F6ECE2" },
        eosin: { DEFAULT: "#C2437A", soft: "#FBE3EC" },
        stop: { DEFAULT: "#B3261E", soft: "#FBEAE8" },
        hold: { DEFAULT: "#7A5200", soft: "#FBF1D9" },
      },
      fontFamily: {
        sans: ['"Mona Sans Variable"', "system-ui", "sans-serif"],
        mono: ['"Atkinson Hyperlegible Mono"', "ui-monospace", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
