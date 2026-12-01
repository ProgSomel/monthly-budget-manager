import Link from "next/link";

export const metadata = { title: "Privacy Policy — Ledger" };

const UPDATED = "December 1, 2026";

export default function PrivacyPage() {
  const h2 = "text-base font-semibold text-slate-800 mt-6 mb-2";
  return (
    <div className="min-h-screen bg-stone-100 px-4 py-10" style={{ fontFamily: "var(--font-inter), system-ui, sans-serif" }}>
      <article className="max-w-2xl mx-auto bg-white rounded-2xl border border-stone-200 p-6 sm:p-8 shadow-sm text-sm text-slate-600 leading-relaxed">
        <h1 className="text-xl font-bold text-slate-800 mb-1" style={{ fontFamily: "var(--font-space-grotesk), system-ui, sans-serif" }}>
          Privacy Policy
        </h1>
        <p className="text-xs text-slate-400 mb-4">Last updated {UPDATED}</p>

        <p>
          This policy covers Ledger (Monthly Budget Manager), available on the web and as the
          Android app &ldquo;Budget Manager&rdquo;. It explains what data the service stores and why.
        </p>

        <h2 className={h2}>What we collect</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong>Account details:</strong> your email address and a hashed (bcrypt) version of your password. Your plain password is never stored.</li>
          <li><strong>Budget entries you add:</strong> amounts, categories, people you list under lent/borrowed, notes, dates, and your currency setting.</li>
        </ul>
        <p className="mt-2">
          We don&apos;t collect location, contacts, device identifiers or advertising IDs. There are no ads, analytics or tracking SDKs.
        </p>

        <h2 className={h2}>How it&apos;s used</h2>
        <p>
          Your data is used only to provide the service: to sign you in and to show your budget back to you.
          It is never sold, shared with advertisers, or used for any other purpose.
        </p>

        <h2 className={h2}>Storage and security</h2>
        <p>
          Data is sent over encrypted HTTPS connections and stored in a MongoDB database run by our
          hosting providers (MongoDB Atlas, Render, Vercel), who process it only on our behalf. Each
          account can only access its own data.
        </p>

        <h2 className={h2}>Retention and deletion</h2>
        <p>
          Your data is kept until you delete your account. You can permanently delete your account and
          all associated data at any time, in the app or on the web at{" "}
          <Link href="/account/delete" className="text-teal-700 font-medium hover:underline">the account deletion page</Link>.
          Deletion takes effect immediately and can&apos;t be undone.
        </p>

        <h2 className={h2}>Children</h2>
        <p>The service is not directed at children under 13 and does not knowingly collect their data.</p>

        <h2 className={h2}>Changes and contact</h2>
        <p>
          If this policy changes, the date above will be updated. For questions, contact the developer
          at the email address listed on the app&apos;s Google Play page.
        </p>

        <p className="mt-8">
          <Link href="/" className="text-teal-700 font-medium hover:underline">← Back to Ledger</Link>
        </p>
      </article>
    </div>
  );
}
