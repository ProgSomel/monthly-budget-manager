/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx}", "./components/**/*.{js,jsx}"],
  // BudgetManager builds a few class names at runtime from TYPE_META
  // (bg-emerald-600, bg-rose-600, ...); Tailwind's scanner can't see those,
  // so they're safelisted explicitly instead of purged.
  safelist: [
    "bg-emerald-600",
    "bg-rose-600",
    "bg-sky-600",
    "bg-violet-600",
    "focus:ring-emerald-600",
    "focus:ring-rose-600",
    "focus:ring-sky-600",
    "focus:ring-violet-600",
  ],
  theme: { extend: {} },
  plugins: [],
};
