"use client";

// Account deletion page. Works both inside the app (already logged in) and as
// the public web link Google Play requires (logs in with email + password
// first, then deletes).
import { useState } from "react";
import Link from "next/link";
import { Wallet } from "lucide-react";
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

  const display = { fontFamily: "var(--font-space-grotesk), system-ui, sans-serif" };
  const input =
    "w-full mb-3 px-3 py-2.5 rounded-lg border border-stone-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-600";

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
    <div className="min-h-screen bg-stone-100 flex items-center justify-center px-4 py-10" style={{ fontFamily: "var(--font-inter), system-ui, sans-serif" }}>
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-lg bg-teal-800 flex items-center justify-center">
            <Wallet size={18} className="text-teal-50" />
          </div>
          <h1 className="text-xl font-bold text-slate-800 tracking-tight" style={display}>Budget Manager</h1>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-800 mb-2" style={display}>Delete account</h2>

          {done ? (
            <>
              <p className="text-sm text-slate-600 mb-5">
                Your account and all of its data have been permanently deleted.
              </p>
              <Link href="/register" className="block text-center w-full py-2.5 rounded-lg bg-teal-800 text-white font-semibold text-sm hover:bg-teal-900">
                Done
              </Link>
            </>
          ) : loading ? (
            <div className="text-sm text-slate-400">Loading…</div>
          ) : (
            <form onSubmit={onSubmit}>
              <p className="text-sm text-slate-600 mb-4">
                This permanently deletes your account and every entry you've recorded (income,
                expenses, savings, investments, losses, lent/borrowed, settings). It can't be undone.
              </p>

              {error && (
                <div className="mb-4 text-sm text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">{error}</div>
              )}

              {user ? (
                <p className="text-xs text-slate-500 mb-3">
                  Signed in as <span className="font-medium text-slate-700">{user.email}</span>
                </p>
              ) : (
                <>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Email</label>
                  <input type="email" required autoComplete="email" value={email}
                    onChange={(e) => setEmail(e.target.value)} className={input} />
                </>
              )}

              <label className="block text-xs font-medium text-slate-500 mb-1">Password</label>
              <input type="password" required autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} className={input} />

              <label className="flex items-start gap-2 text-sm text-slate-600 mb-5 mt-1">
                <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5" />
                I understand this is permanent.
              </label>

              <button type="submit" disabled={submitting || !confirmed}
                className="w-full py-2.5 rounded-lg bg-rose-600 text-white font-semibold text-sm hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-rose-600 focus:ring-offset-1">
                {submitting ? "Deleting…" : "Permanently delete my account"}
              </button>

              <p className="text-center text-xs text-slate-400 mt-4">
                <Link href={user ? "/" : "/login"} className="text-teal-700 font-medium hover:underline">Cancel</Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
