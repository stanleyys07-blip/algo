import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#0B0D10",
        slate: { card: "#12161C", raised: "#171C23", hover: "#1A2029" },
        hairline: "#1F2630",
        "hairline-strong": "#2A3340",
        gold: { DEFAULT: "#C9A96E", soft: "#C9A96E1A", dim: "#A68B57", bright: "#E2C78F" },
        alabaster: "#F3F4F6",
        mist: "#9AA3AF",
        fog: "#6B7480",
        emerald: { DEFAULT: "#3FB68B", soft: "#3FB68B1A" },
        crimson: { DEFAULT: "#C8545C", soft: "#C8545C1A" },
        amber: { DEFAULT: "#D9A443", soft: "#D9A4431A" },
        sky: { DEFAULT: "#6F9FD8", soft: "#6F9FD81A" },
      },
      fontFamily: {
        sans: ['"Inter Variable"', "Inter", "system-ui", "sans-serif"],
        serif: ['"Instrument Serif"', "Georgia", "serif"],
        mono: ['"JetBrains Mono Variable"', "ui-monospace", "monospace"],
      },
      fontSize: { "2xs": ["0.6875rem", { lineHeight: "1rem" }] },
      boxShadow: {
        card: "0 1px 0 0 rgba(255,255,255,0.03) inset, 0 8px 24px -12px rgba(0,0,0,0.6)",
        glow: "0 0 0 1px rgba(201,169,110,0.35), 0 8px 30px -10px rgba(201,169,110,0.25)",
      },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        "scale-in": { from: { opacity: "0", transform: "scale(0.98)" }, to: { opacity: "1", transform: "none" } },
        shimmer: { "0%": { backgroundPosition: "-400px 0" }, "100%": { backgroundPosition: "400px 0" } },
      },
      animation: {
        "fade-up": "fade-up 420ms cubic-bezier(0.2, 0.7, 0.2, 1) both",
        "scale-in": "scale-in 180ms cubic-bezier(0.2, 0.7, 0.2, 1) both",
        shimmer: "shimmer 1.6s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
