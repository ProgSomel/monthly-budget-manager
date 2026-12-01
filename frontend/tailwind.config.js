/** @type {import('tailwindcss').Config} */

// Theme colors come from CSS variables in globals.css (light values on :root,
// dark values under .dark), so one class like `bg-surface` works in both themes.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

module.exports = {
  content: ["./app/**/*.{js,jsx}", "./components/**/*.{js,jsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        canvas: token("canvas"),
        surface: token("surface"),
        raised: token("raised"),
        ink: token("ink"),
        muted: token("muted"),
        faint: token("faint"),
        line: token("line"),
        brand: token("brand"),
        brand2: token("brand2"),
      },
      fontFamily: {
        sans: ["var(--font-inter)", "system-ui", "sans-serif"],
        display: ["var(--font-space-grotesk)", "system-ui", "sans-serif"],
      },
      boxShadow: {
        soft: "0 1px 2px rgb(0 0 0 / 0.04), 0 8px 24px -8px rgb(15 23 42 / 0.12)",
        glow: "0 10px 40px -10px rgb(var(--brand) / 0.55)",
      },
    },
  },
  plugins: [],
};
