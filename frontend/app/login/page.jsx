"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, ArrowRight, Loader2 } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import AuthShell, { AuthError } from "@/components/AuthShell";
import PasswordField from "@/components/PasswordField";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password);
      router.push("/");
    } catch (err) {
      setError(err.message || "Could not log in");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Log in to pick up where you left off.">
      <form onSubmit={onSubmit}>
        {error && <AuthError>{error}</AuthError>}

        <label htmlFor="email" className="block text-xs font-medium text-muted mb-1.5">Email</label>
        <div className="relative mb-4">
          <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
          <input id="email" type="email" required autoComplete="email" placeholder="you@example.com" value={email}
            onChange={(e) => setEmail(e.target.value)} className="field pl-9" />
        </div>

        <PasswordField id="password" label="Password" value={password} onChange={setPassword}
          autoComplete="current-password" className="mb-2" />
        <div className="flex justify-end mb-5">
          <Link href={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ""}`}
            className="text-xs font-medium text-brand hover:underline">
            Forgot password?
          </Link>
        </div>

        <button type="submit" disabled={submitting} className="btn-primary w-full py-3 group">
          {submitting ? <><Loader2 size={16} className="animate-spin" /> Logging in…</> : (
            <>Log in <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" /></>
          )}
        </button>

        <p className="text-center text-sm text-muted mt-6">
          New here?{" "}
          <Link href="/register" className="font-semibold text-brand hover:underline">Create an account</Link>
        </p>
      </form>
    </AuthShell>
  );
}
