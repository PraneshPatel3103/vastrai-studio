import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#09090B",
        card: "#18181B",
        line: "#27272A",
        gold: { DEFAULT: "#D4AF37", soft: "#E9CF6B", deep: "#A8871F" },
        emerald: { DEFAULT: "#10B981" },
      },
      fontFamily: {
        sans: [
          "var(--font-noto)",
          "Noto Sans",
          "var(--font-noto-gu)",
          "Noto Sans Gujarati",
          "system-ui",
          "sans-serif",
        ],
      },
      minHeight: { tap: "44px" },
      minWidth: { tap: "44px" },
    },
  },
  plugins: [],
};
export default config;
