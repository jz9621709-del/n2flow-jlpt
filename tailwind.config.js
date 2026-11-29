/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '"Inter"',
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
          bg: "#EFEFEF",
          ink: "#0B0C0E",
          ink2: "#3F4652",
          ink3: "#757D8C",
          red: "#E10600",
          redSoft: "#FDECEC",
          cobalt: "#1D4ED8",
          cobaltSoft: "#EAF1FE",
          emerald: "#047857",
          emeraldSoft: "#E6F6F0",
          amber: "#B45309",
          amberSoft: "#FDF3E3",
          line: "rgba(11, 12, 14, 0.09)",
        },
      },
      boxShadow: {
        glass:
          "0 12px 36px -16px rgba(11, 12, 14, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.85)",
        "glass-lg":
          "0 24px 60px -22px rgba(11, 12, 14, 0.20), inset 0 1px 0 rgba(255, 255, 255, 0.90)",
        "glass-dark":
          "0 20px 44px -16px rgba(11, 12, 14, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.14)",
      },
    },
  },
  plugins: [],
};
