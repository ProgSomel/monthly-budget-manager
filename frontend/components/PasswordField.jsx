"use client";

import { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";

export default function PasswordField({ id, label, value, onChange, autoComplete, className = "" }) {
  const [show, setShow] = useState(false);
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs font-medium text-muted mb-1.5">{label}</label>
      <div className="relative">
        <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
        <input id={id} type={show ? "text" : "password"} required autoComplete={autoComplete} value={value}
          onChange={(e) => onChange(e.target.value)} className="field pl-9 pr-10" />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}
          className="icon-btn absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8">
          {show ? <EyeOff size={15} /> : <Eye size={15} />}
        </button>
      </div>
    </div>
  );
}

// 0–4 score with a label, for the register form.
export function passwordStrength(pw) {
  if (!pw) return { score: 0, label: "" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  if (pw.length < 8) score = Math.min(score, 1);
  return { score, label: ["Too short", "Weak", "Fair", "Good", "Strong"][score] };
}

export function StrengthMeter({ password }) {
  const { score, label } = passwordStrength(password);
  if (!password) return null;
  const colors = ["#f43f5e", "#f43f5e", "#f59e0b", "#10b981", "#10b981"];
  return (
    <div className="mt-2 animate-fade-in">
      <div className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-1 rounded-full transition-colors duration-300"
            style={{ background: i <= Math.max(score, 1) ? colors[score] : "rgb(var(--raised))" }} />
        ))}
      </div>
      <div className="text-[11px] mt-1" style={{ color: colors[score] }}>{label}</div>
    </div>
  );
}
