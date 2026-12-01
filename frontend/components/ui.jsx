"use client";

// Small shared UI pieces: animated background, count-up numbers, modal shell,
// toasts, theme toggle, logo, and a progress ring.
import { useEffect, useRef, useState, useCallback, createContext, useContext } from "react";
import { Wallet, X, Sun, Moon, CheckCircle2, AlertCircle, Info } from "lucide-react";
import { useTheme } from "@/lib/theme";

export function Aurora() {
  return (
    <div className="aurora" aria-hidden="true">
      <span /><span /><span />
    </div>
  );
}

export function Logo({ size = "md" }) {
  const box = size === "lg" ? "w-11 h-11 rounded-2xl" : "w-9 h-9 rounded-xl";
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className={`${box} flex items-center justify-center flex-shrink-0 shadow-glow`}
        style={{ backgroundImage: "linear-gradient(135deg, rgb(var(--brand)), rgb(var(--brand2)))" }}>
        <Wallet size={size === "lg" ? 20 : 17} className="text-white" />
      </div>
      <span className={`font-display font-bold tracking-tight text-ink truncate ${size === "lg" ? "text-2xl" : "text-lg sm:text-xl"}`}>
        Budget<span className="gradient-text">Manager</span>
      </span>
    </div>
  );
}

// Tweens from the previous value to the new one whenever `value` changes.
export function AnimatedNumber({ value, format, duration = 900, className, style }) {
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);
  const rafRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    const to = value;
    if (from === to) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { fromRef.current = to; setShown(to); return; }
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      const v = from + (to - from) * eased;
      fromRef.current = v;
      setShown(v);
      if (p < 1) rafRef.current = requestAnimationFrame(tick);
      else fromRef.current = to;
    };
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, duration]);

  return <span className={className} style={style}>{format ? format(shown) : Math.round(shown)}</span>;
}

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <button onClick={toggle} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className="btn-ghost w-9 h-9 relative overflow-hidden">
      <Sun size={16} className={`absolute transition-all duration-500 ${dark ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0"}`} />
      <Moon size={16} className={`absolute transition-all duration-500 ${dark ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100"}`} />
    </button>
  );
}

// Modal shell: backdrop blur, pop-in panel, Escape to close, body scroll lock.
export function Modal({ label, onClose, children, maxWidth = "max-w-lg" }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/50 backdrop-blur-sm animate-fade-in"
      onClick={onClose} role="dialog" aria-modal="true" aria-label={label}>
      <div className={`w-full ${maxWidth} max-h-[90vh] sm:max-h-[85vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-line bg-surface shadow-2xl animate-pop-in`}
        onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

export function CloseButton({ onClick }) {
  return (
    <button onClick={onClick} aria-label="Close" className="icon-btn w-9 h-9 flex-shrink-0">
      <X size={18} />
    </button>
  );
}

// Circular progress used for the monthly budget.
export function ProgressRing({ pct, size = 112, stroke = 10, color, children }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--raised))" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - clamped / 100)}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(0.22,1,0.36,1), stroke 0.4s" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

/* ---------------- Toasts ---------------- */

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  // toast({ message, tone: "success" | "error" | "info", action: { label, onClick } })
  const toast = useCallback((opts) => {
    const id = ++idRef.current;
    const t = typeof opts === "string" ? { message: opts } : opts;
    setToasts((list) => [...list.slice(-3), { id, tone: "success", ...t }]);
    setTimeout(() => dismiss(id), t.action ? 6000 : 3200);
  }, [dismiss]);

  const icons = {
    success: <CheckCircle2 size={16} className="text-emerald-500" />,
    error: <AlertCircle size={16} className="text-rose-500" />,
    info: <Info size={16} className="text-sky-500" />,
  };

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed z-[60] bottom-4 right-4 left-4 sm:left-auto flex flex-col gap-2 items-end pointer-events-none" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id}
            className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-line bg-surface/95 backdrop-blur-xl px-4 py-3 shadow-xl animate-slide-in max-w-sm w-full sm:w-auto">
            {icons[t.tone]}
            <span className="text-sm text-ink flex-1">{t.message}</span>
            {t.action && (
              <button onClick={() => { t.action.onClick(); dismiss(t.id); }}
                className="text-sm font-semibold text-brand hover:underline">
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
