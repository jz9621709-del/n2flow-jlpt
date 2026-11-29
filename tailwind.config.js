/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Inter"',
          '"SF Pro Display"',
          '"Helvetica Neue"',
          '"PingFang SC"',
          '"Noto Sans SC"',
          '"Hiragino Sans"',
          "sans-serif",
        ],
        mono: ['"JetBrains Mono"', '"SF Mono"', "ui-monospace", "monospace"],
        jp: ['"Noto Sans JP"', '"Hiragino Kaku Gothic ProN"', "sans-serif"],
      },
      colors: {
        swiss: {
          bg: "#F2F4F8",
          paper: "#FFFFFF",
          subtle: "#E9EDF5",
          ink: "#111318",
          ink2: "#4B5262",
          ink3: "#828A9B",
          red: "#E11D48",
          redSoft: "#FDECEF",
          cobalt: "#2563EB",
          cobaltSoft: "#EBF2FF",
          emerald: "#059669",
          emeraldSoft: "#E6F7F1",
          amber: "#D97706",
          amberSoft: "#FEF4E6",
          line: "rgba(17, 19, 24, 0.08)",
          lineStrong: "rgba(17, 19, 24, 0.16)",
        },
      },
      boxShadow: {
        glass:
          "0 14px 38px -18px rgba(15, 23, 42, 0.16), 0 2px 6px rgba(15, 23, 42, 0.04), inset 0 1.5px 0 rgba(255, 255, 255, 0.96)",
        "glass-float":
          "0 20px 48px -16px rgba(15, 23, 42, 0.22), 0 3px 10px rgba(15, 23, 42, 0.06), inset 0 1.5px 0 rgba(255, 255, 255, 0.98)",
        "glass-ink":
          "0 14px 32px -12px rgba(17, 19, 24, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.16)",
        "glass-red":
          "0 14px 32px -10px rgba(225, 29, 72, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.34)",
      },
    },
  },
  plugins: [],
};
