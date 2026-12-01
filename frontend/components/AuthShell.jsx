"use client";

// Shared layout for login/register: animated background, a feature showcase
// on wide screens, and a glass form card.
import { Sparkles, Target, LineChart, ShieldCheck } from "lucide-react";
import { Aurora, Logo, ThemeToggle } from "./ui";

const FEATURES = [
  { icon: Sparkles, title: "Smart insights", text: "Forecasts, spending spikes and savings tips worked out from your own entries." },
  { icon: Target, title: "Budgets that warn you early", text: "A live progress ring shows your pace before the month gets away from you." },
  { icon: LineChart, title: "See the trend", text: "Six-month charts and a category breakdown, updated as you log." },
  { icon: ShieldCheck, title: "Private by design", text: "No ads, no trackers. Your data is only ever shown back to you." },
];

export default function AuthShell({ title, subtitle, children }) {
  return (
    <div className="relative min-h-screen font-sans">
      <Aurora />
      <div className="absolute top-4 right-4 z-20"><ThemeToggle /></div>

      <div className="relative z-10 min-h-screen max-w-6xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-10 items-center py-10">
        {/* Showcase (desktop) */}
        <div className="hidden lg:block animate-fade-up">
          <Logo size="lg" />
          <h1 className="font-display text-5xl font-bold tracking-tight text-ink mt-8 leading-[1.05]">
            Know where every<br /><span className="gradient-text">taka, dollar &amp; euro</span><br />goes.
          </h1>
          <p className="text-muted mt-4 max-w-md">
            Income, spending, savings, investments, losses, and money you&apos;ve lent or borrowed, all in one calm dashboard.
          </p>

          <ul className="mt-8 grid grid-cols-2 gap-3 max-w-lg">
            {FEATURES.map(({ icon: Icon, title: t, text }, i) => (
              <li key={t} className="card p-4 animate-fade-up" style={{ "--d": `${150 + i * 80}ms` }}>
                <div className="w-8 h-8 rounded-lg bg-brand/15 text-brand flex items-center justify-center mb-2"><Icon size={16} /></div>
                <div className="text-sm font-semibold text-ink">{t}</div>
                <div className="text-xs text-muted mt-1 leading-relaxed">{text}</div>
              </li>
            ))}
          </ul>
        </div>

        {/* Form */}
        <div className="w-full max-w-md mx-auto">
          <div className="lg:hidden flex justify-center mb-8 animate-fade-up"><Logo size="lg" /></div>
          <div className="card p-6 sm:p-8 animate-pop-in">
            <h2 className="font-display text-2xl font-bold text-ink">{title}</h2>
            {subtitle && <p className="text-sm text-muted mt-1 mb-6">{subtitle}</p>}
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AuthError({ children }) {
  return (
    <div className="mb-4 text-sm text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2 animate-pop-in">
      {children}
    </div>
  );
}
