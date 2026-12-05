import type { Config } from "tailwindcss";
import { THEME_DARK } from "./lib/themeShared";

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
          950: "rgb(var(--ink-950) / <alpha-value>)",
          900: "rgb(var(--ink-900) / <alpha-value>)",
          850: "rgb(var(--ink-850) / <alpha-value>)",
          800: "rgb(var(--ink-800) / <alpha-value>)",
          700: "rgb(var(--ink-700) / <alpha-value>)",
          600: "rgb(var(--ink-600) / <alpha-value>)",
        },
        // Texto sobre superfícies de cor viva (botão verde etc.): sempre escuro, nos dois temas.
        "on-brand": THEME_DARK,
        // A escala zinc troca com o tema (ver globals.css).
        zinc: Object.fromEntries(
          [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => [
            n,
            `rgb(var(--zinc-${n}) / <alpha-value>)`,
          ]),
        ),
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
      },
    },
  },
  future: {
    // Sem isso, o primeiro tap num elemento com hover: deixa o estado de hover
    // "travado" até o usuário tocar em outro lugar (touch não tem hover real).
    hoverOnlyWhenSupported: true,
  },
  plugins: [],
};
export default config;
