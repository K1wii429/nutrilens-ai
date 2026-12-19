export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Space Grotesk"', '"ChironHeiHK"', '"PingFang SC"', '"Microsoft YaHei"', "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "Consolas", "monospace"],
      },
      colors: {
        chassis: "#f4f8f3",
        deck: "#ffffff",
        well: "#e7f1ea",
        carbon: "#15231b",
        slateink: "#4a5f53",
        hairline: "#d4e2d9",
        signal: {
          DEFAULT: "#e85c24",
          hover: "#cf4c18",
          soft: "#fff0e8",
        },
        botanical: {
          DEFAULT: "#158059",
          hover: "#0f6848",
          soft: "#e5f6ee",
        },
        dew: "#22b3a2",
        lamp: {
          safe: "#118257",
          "safe-bg": "#e7f8ef",
          warn: "#be6f0c",
          "warn-bg": "#fff4e0",
          danger: "#d13228",
          "danger-bg": "#ffefee",
        },
      },
    },
  },
  plugins: [],
};
