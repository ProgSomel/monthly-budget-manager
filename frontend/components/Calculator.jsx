"use client";

import { useEffect, useRef, useState } from "react";
import { Calculator as CalculatorIcon, Delete, ArrowRight } from "lucide-react";
import { evaluate, pressKey } from "@/lib/calculator";
import { Modal, CloseButton } from "./ui";

const KEYS = ["C", "back", "%", "/", "7", "8", "9", "*", "4", "5", "6", "-", "1", "2", "3", "+", "0", ".", "="];
const SYMBOL = { "/": "÷", "*": "×", "-": "−", "+": "+" };
const NAMES = { C: "Clear", back: "Backspace", "%": "Percent", "/": "Divide", "*": "Multiply", "-": "Subtract", "+": "Add", "=": "Equals", ".": "Decimal point" };

const pretty = (expr) => expr.replace(/[-+*/]/g, (op) => ` ${SYMBOL[op]} `).trim();

// `initial` pre-fills the display; `onUse(amount)` receives the result.
export default function Calculator({ initial = "", fmt, onUse, onClose }) {
  const [expr, setExpr] = useState(initial);
  const [done, setDone] = useState(Boolean(initial)); // the next digit starts over
  const panelRef = useRef(null);

  const result = evaluate(expr);
  const amount = result === null ? 0 : Math.round(result * 100) / 100;

  const press = (key) => {
    if (key === "C") { setExpr(""); setDone(false); return; }
    if (key === "back") { setExpr(expr.slice(0, -1)); setDone(false); return; }
    if (key === "=") {
      if (result !== null) { setExpr(String(result)); setDone(true); }
      return;
    }
    setExpr(pressKey(done && /[\d.(]/.test(key) ? "" : expr, key));
    setDone(false);
  };

  // Take focus off the button that opened us, so Enter means "=".
  useEffect(() => { panelRef.current?.focus(); }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Enter" && e.target.tagName === "BUTTON") return; // activates that button
      const key = { Enter: "=", Backspace: "back", Delete: "C", c: "C", ",": ".", x: "*" }[e.key] || e.key;
      if (key.length === 1 ? !"0123456789.+-*/%()=C".includes(key) : key !== "back") return;
      e.preventDefault();
      press(key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <Modal label="Calculator" onClose={onClose} maxWidth="max-w-sm">
      <div ref={panelRef} tabIndex={-1} className="p-5 overflow-y-auto focus:outline-none">
        <div className="flex items-center justify-between mb-4">
          <h2 className="flex items-center gap-2 font-display font-semibold text-ink text-lg">
            <CalculatorIcon size={18} className="text-brand" /> Calculator
          </h2>
          <CloseButton onClick={onClose} />
        </div>

        <div className="rounded-2xl bg-raised px-4 py-3 mb-4 text-right">
          <div className="num text-sm text-muted min-h-5 break-all">{pretty(expr)}</div>
          <div className="num text-3xl font-bold text-ink break-all" aria-live="polite" data-testid="calc-result">
            {result === null ? (expr ? "—" : "0") : result.toLocaleString(undefined, { maximumFractionDigits: 8 })}
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {KEYS.map((k) => {
            const tone = k === "=" ? "col-span-2 bg-brand text-white dark:text-slate-950 hover:brightness-110"
              : SYMBOL[k] ? "bg-brand/15 text-brand hover:bg-brand/25"
              : /[\d.]/.test(k) ? "bg-raised text-ink hover:bg-line"
              : "bg-raised/50 text-muted hover:bg-raised";
            return (
              <button key={k} type="button" aria-label={NAMES[k]} onClick={() => press(k)}
                onMouseDown={(e) => e.preventDefault()} // keep focus on the panel for typing
                className={`num h-12 rounded-xl text-lg font-semibold flex items-center justify-center transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${tone}`}>
                {k === "back" ? <Delete size={18} /> : SYMBOL[k] || k}
              </button>
            );
          })}
        </div>

        <button type="button" onClick={() => onUse(amount)} disabled={!(amount > 0)} className="btn-primary w-full mt-4 py-3">
          {amount > 0 ? <>Use {fmt(amount)} as amount <ArrowRight size={15} /></> : "Use as amount"}
        </button>
      </div>
    </Modal>
  );
}
