"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, ArrowRight, Loader2, Check } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import AuthShell, { AuthError } from "@/components/AuthShell";
import PasswordField, { StrengthMeter } from "@/components/PasswordField";

export default function RegisterPage() {
  const { user, loading, register } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords don't match");
      return;
    }
    setSubmitting(true);
    try {
      await register(email, password);
      router.push("/");
    } catch (err) {
      setError(err.message || "Could not register");
    } finally {
      setSubmitting(false);
    }
  };

  const matches = confirmPassword && password === confirmPassword;

  return (
    <AuthShell title="Create your account" subtitle="Free, private, and ready in seconds.">
      <form onSubmit={onSubmit}>
        {error && <AuthError>{error}</AuthError>}

        <label htmlFor="email" className="block text-xs font-medium text-muted mb-1.5">Email</label>
        <div className="relative mb-4">
          <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
          <input id="email" type="email" required autoComplete="email" placeholder="you@example.com" value={email}
            onChange={(e) => setEmail(e.target.value)} className="field pl-9" />
        </div>

        <div className="mb-4">
          <PasswordField id="password" label="Password" value={password} onChange={setPassword} autoComplete="new-password" />
          <StrengthMeter password={password} />
        </div>

        <div className="mb-6">
          <PasswordField id="confirm" label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" />
          {matches && (
            <div className="flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400 mt-1.5 animate-fade-in">
              <Check size={12} /> Passwords match
            </div>
          )}
        </div>

        <button type="submit" disabled={submitting} className="btn-primary w-full py-3 group">
          {submitting ? <><Loader2 size={16} className="animate-spin" /> Creating account…</> : (
            <>Create account <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></>
          )}
        </button>

        <p className="text-center text-xs text-faint mt-4">
          By signing up you agree to our <Link href="/privacy" className="hover:text-brand underline">privacy policy</Link>.
        </p>
        <p className="text-center text-sm text-muted mt-4">
          Already have an account?{" "}
          <Link href="/login" className="font-semibold text-brand hover:underline">Log in</Link>
        </p>
      </form>
    </AuthShell>
  );
}
