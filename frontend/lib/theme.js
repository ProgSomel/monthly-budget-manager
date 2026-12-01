"use client";

import { useEffect, useState, useCallback } from "react";

const KEY = "budget:theme";

// Light/dark toggle. The initial class is set by the inline script in
// app/layout.jsx; this hook just reads it back and persists changes.
export function useTheme() {
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  const toggle = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      try { localStorage.setItem(KEY, next); } catch { /* storage blocked */ }
      return next;
    });
  }, []);

  return { theme, toggle };
}
