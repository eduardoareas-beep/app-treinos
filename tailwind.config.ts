import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#c3f53c",
          50: "#f7fee7",
          100: "#ecfccb",
          200: "#d9f99d",
          300: "#c3f53c",
          400: "#a3e635",
          500: "#84cc16",
          600: "#65a30d",
          700: "#4d7c0f",
        },
        ink: {
          950: "#0a0b0d",
          900: "#101215",
          850: "#15181c",
          800: "#1c2027",
          700: "#262b33",
          600: "#3a414c",
        },
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
