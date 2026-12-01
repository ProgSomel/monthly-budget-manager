"use client";

import { useEffect, useState } from "react";

// Animated donut: segments draw in on mount and re-animate when data changes.
// segments: [{ name, value, color }]
export function DonutChart({ segments, size = 168, stroke = 22, center, onHover }) {
  const [mounted, setMounted] = useState(false);
  const [hover, setHover] = useState(null);
  useEffect(() => { const id = requestAnimationFrame(() => setMounted(true)); return () => cancelAnimationFrame(id); }, []);

  const total = segments.reduce((s, x) => s + x.value, 0);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = segments.length > 1 ? 3 : 0; // px gap between segments

  let offset = 0;
  const arcs = segments.map((s) => {
    const len = total > 0 ? (s.value / total) * c : 0;
    const arc = { ...s, len: Math.max(0, len - gap), offset };
    offset += len;
    return arc;
  });

  const setH = (v) => { setHover(v); onHover?.(v); };

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--raised))" strokeWidth={stroke} />
        {arcs.map((a) => (
          <circle key={a.name} cx={size / 2} cy={size / 2} r={r} fill="none"
            stroke={a.color} strokeLinecap="butt"
            strokeWidth={hover === a.name ? stroke + 6 : stroke}
            strokeDasharray={`${mounted ? a.len : 0} ${c}`}
            strokeDashoffset={-a.offset}
            opacity={hover && hover !== a.name ? 0.35 : 1}
            onMouseEnter={() => setH(a.name)} onMouseLeave={() => setH(null)}
            style={{ transition: "stroke-dasharray 1s cubic-bezier(0.22,1,0.36,1), stroke-width .2s, opacity .2s", cursor: "pointer" }} />
        ))}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-6">
        {center(hover && segments.find((s) => s.name === hover))}
      </div>
    </div>
  );
}

// Grouped bars: income vs. spending for the last N months, with a hover readout.
// months: [{ key, label, income, expense, current }]
export function TrendChart({ months, fmt, height = 150 }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...months.flatMap((m) => [m.income, m.expense]));
  const active = hover != null ? months[hover] : months[months.length - 1];

  return (
    <div>
      <div className="flex items-baseline justify-between mb-3 min-h-[40px]">
        <div>
          <div className="text-xs text-muted">{active?.label}</div>
          <div className="flex gap-3 text-sm num">
            <span className="text-emerald-600 dark:text-emerald-400">+{fmt(active?.income || 0)}</span>
            <span className="text-rose-600 dark:text-rose-400">−{fmt(active?.expense || 0)}</span>
          </div>
        </div>
        <div className="flex gap-3 text-[11px] text-muted">
          <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-emerald-500" />Income</span>
          <span className="flex items-center gap-1"><i className="w-2 h-2 rounded-full bg-rose-500" />Spent</span>
        </div>
      </div>
      <div className="flex items-end gap-2 sm:gap-3" style={{ height }} onMouseLeave={() => setHover(null)}>
        {months.map((m, i) => (
          <div key={m.key} className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 cursor-default"
            onMouseEnter={() => setHover(i)}>
            <div className={`w-full flex-1 flex items-end justify-center gap-[3px] rounded-lg transition-colors ${hover === i ? "bg-raised" : ""}`}>
              <div className="w-1/3 max-w-[14px] rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400 animate-fade-up"
                style={{ height: `${(m.income / max) * 100}%`, transition: "height .8s cubic-bezier(0.22,1,0.36,1)", "--d": `${i * 60}ms` }} />
              <div className="w-1/3 max-w-[14px] rounded-t-md bg-gradient-to-t from-rose-600 to-rose-400 animate-fade-up"
                style={{ height: `${(m.expense / max) * 100}%`, transition: "height .8s cubic-bezier(0.22,1,0.36,1)", "--d": `${i * 60 + 30}ms` }} />
            </div>
            <div className={`text-[11px] ${m.current ? "font-semibold text-ink" : "text-faint"}`}>{m.short}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
