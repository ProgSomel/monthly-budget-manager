import Link from "next/link";
import { Aurora, Logo } from "@/components/ui";

export const metadata = { title: "Privacy Policy — Budget Manager" };

const UPDATED = "December 1, 2026";

export default function PrivacyPage() {
  const h2 = "font-display text-lg font-semibold text-ink mt-8 mb-2";
  return (
    <div className="relative min-h-screen px-4 py-10 font-sans">
      <Aurora />
      <div className="relative z-10 max-w-2xl mx-auto mb-6 animate-fade-up"><Link href="/" aria-label="Budget Manager home" className="inline-block"><Logo /></Link></div>
      <article className="relative z-10 max-w-2xl mx-auto card p-6 sm:p-10 animate-fade-up text-sm text-muted leading-relaxed">
        <h1 className="font-display text-3xl font-bold text-ink mb-1">
          Privacy Policy
        </h1>
        <p className="text-xs text-faint mb-4">Last updated {UPDATED}</p>

        <p>
          This policy covers Budget Manager, available on the web and as an
          Android app. It explains what data the service stores and why.
        </p>

        <h2 className={h2}>What we collect</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong className="text-ink">Account details:</strong> your email address and a hashed (bcrypt) version of your password. Your plain password is never stored. If you reset your password, we email a one-time code to that address; only a hash of the code is kept, and only until it is used or expires.</li>
          <li><strong className="text-ink">Budget entries you add:</strong> amounts, categories, people you list under lent/borrowed, notes, dates, your currency setting, monthly budget, savings goals and recurring items.</li>
        </ul>
        <p className="mt-2">
          We don&apos;t collect location, contacts, device identifiers or advertising IDs. There are no ads, analytics or tracking SDKs.
        </p>

        <h2 className={h2}>How it&apos;s used</h2>
        <p>
          Your data is used only to provide the service: to sign you in and to show your budget back to you.
          It is never sold, shared with advertisers, or used for any other purpose.
        </p>

        <h2 className={h2}>AI features</h2>
        <p>
          The optional AI features (Add with AI, receipt scanning and Budget Copilot) are powered by Claude, a model
          made by Anthropic. They only run when you use them. When you do, what you typed or the receipt photo you
          chose is sent to Anthropic to be processed. For Budget Copilot, a summary of your recent entries, budget,
          goals and recurring items is sent too, so it can answer about your own numbers. Anthropic processes this
          data to return the answer and does not use it to train its models. If you don&apos;t use these features,
          nothing is sent.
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
          <Link href="/account/delete" className="text-brand font-medium hover:underline">the account deletion page</Link>.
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
          <Link href="/" className="text-brand font-medium hover:underline">← Back to Budget Manager</Link>
        </p>
      </article>
    </div>
  );
}
