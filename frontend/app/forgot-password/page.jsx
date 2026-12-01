"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, ArrowRight, ArrowLeft, Loader2, Check, KeyRound, MailCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import AuthShell, { AuthError } from "@/components/AuthShell";
import PasswordField, { StrengthMeter } from "@/components/PasswordField";

const RESEND_SECONDS = 60;

function ForgotPassword() {
  const { resetPassword } = useAuth();
  const router = useRouter();
  const params = useSearchParams();

  const [step, setStep] = useState("email"); // "email" | "reset" | "done"
  const [email, setEmail] = useState(() => params.get("email") || "");
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const boxes = useRef([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const sendCode = async (e) => {
    e?.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { message } = await api.forgotPassword(email.trim());
      setInfo(message);
      setStep("reset");
      setCooldown(RESEND_SECONDS);
      setDigits(["", "", "", "", "", ""]);
      setTimeout(() => boxes.current[0]?.focus(), 50);
    } catch (err) {
      setError(err.message || "Could not send the code");
    } finally {
      setBusy(false);
    }
  };

  // One box per digit; typing moves forward, backspace moves back, paste fills all.
  const setDigit = (i, v) => {
    const clean = v.replace(/\D/g, "");
    if (clean.length > 1) {
      const next = clean.slice(0, 6).split("");
      setDigits([...next, ...Array(6 - next.length).fill("")]);
      boxes.current[Math.min(next.length, 5)]?.focus();
      return;
    }
    setDigits((d) => d.map((x, j) => (j === i ? clean : x)));
    if (clean && i < 5) boxes.current[i + 1]?.focus();
  };

  const onKeyDown = (i, e) => {
    if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
    if (e.key === "ArrowLeft" && i > 0) boxes.current[i - 1]?.focus();
    if (e.key === "ArrowRight" && i < 5) boxes.current[i + 1]?.focus();
  };

  const code = digits.join("");

  const submitReset = async (e) => {
    e.preventDefault();
    setError("");
    if (code.length !== 6) return setError("Enter the 6-digit code from the email");
    if (password.length < 8) return setError("Password must be at least 8 characters");
    if (password !== confirm) return setError("Passwords don't match");
    setBusy(true);
    try {
      await resetPassword(email.trim(), code, password);
      setStep("done");
      setTimeout(() => router.push("/"), 1400);
    } catch (err) {
      setError(err.message || "Could not reset your password");
    } finally {
      setBusy(false);
    }
  };

  if (step === "done") {
    return (
      <AuthShell title="Password updated" subtitle="You're signed in. Taking you to your dashboard…">
        <div className="flex justify-center py-6">
          <div className="w-16 h-16 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center animate-pop-in">
            <Check size={30} />
          </div>
        </div>
      </AuthShell>
    );
  }

  if (step === "email") {
    return (
      <AuthShell title="Forgot your password?" subtitle="Enter your account email and we'll send you a 6-digit code to reset it.">
        <form onSubmit={sendCode}>
          {error && <AuthError>{error}</AuthError>}
          <label htmlFor="email" className="block text-xs font-medium text-muted mb-1.5">Email</label>
          <div className="relative mb-6">
            <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
            <input id="email" type="email" required autoFocus autoComplete="email" placeholder="you@example.com" value={email}
              onChange={(e) => setEmail(e.target.value)} className="field pl-9" />
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full py-3 group">
            {busy ? <><Loader2 size={16} className="animate-spin" /> Sending…</> : (
              <>Send code <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></>
            )}
          </button>
          <p className="text-center text-sm text-muted mt-6">
            <Link href="/login" className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
              <ArrowLeft size={14} /> Back to log in
            </Link>
          </p>
        </form>
      </AuthShell>
    );
  }

  const matches = confirm && password === confirm;

  return (
    <AuthShell title="Check your email" subtitle={`Enter the code we sent to ${email.trim()} and choose a new password.`}>
      <form onSubmit={submitReset}>
        {error ? <AuthError>{error}</AuthError> : info && (
          <div className="mb-4 flex gap-2 text-sm text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2 animate-pop-in">
            <MailCheck size={16} className="flex-shrink-0 mt-0.5" /> <span>{info} Check your spam folder too.</span>
          </div>
        )}

        <label className="block text-xs font-medium text-muted mb-1.5">
          <span className="inline-flex items-center gap-1.5"><KeyRound size={13} /> 6-digit code</span>
        </label>
        <div className="grid grid-cols-6 gap-2 mb-2">
          {digits.map((d, i) => (
            <input key={i} ref={(el) => (boxes.current[i] = el)} value={d} inputMode="numeric" autoComplete={i === 0 ? "one-time-code" : "off"}
              maxLength={i === 0 ? 6 : 1} aria-label={`Digit ${i + 1}`}
              onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => onKeyDown(i, e)}
              onFocus={(e) => e.target.select()}
              className="field num !px-0 h-12 text-center text-xl font-bold" />
          ))}
        </div>
        <div className="flex justify-between items-center mb-5 text-xs">
          <button type="button" onClick={() => { setStep("email"); setError(""); }} className="text-muted hover:text-ink">
            Wrong email?
          </button>
          <button type="button" onClick={sendCode} disabled={cooldown > 0 || busy}
            className="font-medium text-brand hover:underline disabled:text-faint disabled:no-underline disabled:cursor-not-allowed">
            {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
          </button>
        </div>

        <div className="mb-4">
          <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} autoComplete="new-password" />
          <StrengthMeter password={password} />
        </div>
        <div className="mb-6">
          <PasswordField id="confirm-password" label="Confirm new password" value={confirm} onChange={setConfirm} autoComplete="new-password" />
          {matches && <p className="text-[11px] text-emerald-500 mt-1 flex items-center gap-1 animate-fade-in"><Check size={12} /> Passwords match</p>}
        </div>

        <button type="submit" disabled={busy} className="btn-primary w-full py-3">
          {busy ? <><Loader2 size={16} className="animate-spin" /> Saving…</> : "Reset password and log in"}
        </button>
      </form>
    </AuthShell>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPassword />
    </Suspense>
  );
}
