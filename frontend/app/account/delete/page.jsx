"use client";

// Account deletion page. Works both inside the app (already logged in) and as
// the public web link Google Play requires (logs in with email + password
// first, then deletes).
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Aurora, Logo, ThemeToggle } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { clearToken } from "@/lib/auth-storage";

export default function DeleteAccountPage() {
  const { user, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const input = "field mb-3 focus:!ring-rose-500/60";

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (!user) {
        const { token } = await api.login(email, password);
        window.localStorage.setItem("budget:token", token); // no auth event: don't redirect mid-flow
      }
      await api.deleteAccount(password);
      clearToken();
      setDone(true);
    } catch (err) {
      setError(err.message || "Could not delete the account");
      if (!user) window.localStorage.removeItem("budget:token");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center px-4 py-10 font-sans">
      <Aurora />
      <div className="absolute top-4 right-4 z-20"><ThemeToggle /></div>
      <div className="relative z-10 w-full max-w-md">
        <div className="flex justify-center mb-8 animate-fade-up"><Logo size="lg" /></div>

        <div className="card p-6 sm:p-8 animate-pop-in">
          <div className="w-11 h-11 rounded-3xl bg-rose-500/15 text-rose-500 flex items-center justify-center mb-4"><AlertTriangle size={20} /></div>
          <h2 className="font-display text-2xl font-bold text-ink mb-2">Delete account</h2>

          {done ? (
            <>
              <p className="text-sm text-muted mb-5">
                Your account and all of its data have been permanently deleted.
              </p>
              <Link href="/register" className="btn-primary w-full">
                Done
              </Link>
            </>
          ) : loading ? (
            <div className="text-sm text-faint">Loading…</div>
          ) : (
            <form onSubmit={onSubmit}>
              <p className="text-sm text-muted mb-4">
                This permanently deletes your account and every entry you've recorded (income,
                expenses, savings, investments, losses, lent/borrowed, settings). It can't be undone.
              </p>

              {error && (
                <div className="mb-4 text-sm text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2 animate-pop-in">{error}</div>
              )}

              {user ? (
                <p className="text-xs text-muted mb-3">
                  Signed in as <span className="font-medium text-ink">{user.email}</span>
                </p>
              ) : (
                <>
                  <label className="block text-xs font-medium text-muted mb-1.5">Email</label>
                  <input type="email" required autoComplete="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} className={input} />
                </>
              )}

              <label className="block text-xs font-medium text-muted mb-1.5">Password</label>
              <input type="password" required autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} className={input} />

              <label className="flex items-start gap-2 text-sm text-muted mb-5 mt-1">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-rose-600" />
                I understand this is permanent.
              </label>

              <button type="submit" disabled={submitting || !confirmed}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-white font-semibold text-sm shadow-lg shadow-rose-500/25 bg-gradient-to-r from-rose-600 to-rose-500 hover:brightness-110 active:scale-[0.98] transition disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas">
                {submitting ? <><Loader2 size={16} className="animate-spin" /> Deleting…</> : "Permanently delete my account"}
              </button>

              <p className="text-center text-xs text-faint mt-4">
                <Link href={user ? "/" : "/login"} className="text-brand font-medium hover:underline">Cancel</Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
