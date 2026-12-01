import nodemailer from "nodemailer";

// Outgoing email. Checked in this order:
//  1. BREVO_API_KEY: Brevo's HTTPS API. Use this on hosts that block SMTP
//     ports, e.g. Render's free plan. MAIL_FROM must be a sender verified
//     in Brevo.
//  2. SMTP_HOST (+ SMTP_PORT, SMTP_USER, SMTP_PASS): any SMTP server.
//  3. Neither: emails are printed to the server console in development and
//     refused in production.
const brevoKey = process.env.BREVO_API_KEY;
const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT || 587);
const isProd = process.env.NODE_ENV === "production";

const transport =
  !brevoKey && host
    ? nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
    : null;

/** True when emails can actually be delivered (or logged, in development). */
export const mailEnabled = Boolean(brevoKey) || Boolean(transport) || !isProd;

// "Budget Manager <me@example.com>" -> { name, email }
function parseAddress(value) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value || "");
  if (m) return { name: m[1].trim() || undefined, email: m[2].trim() };
  return { email: (value || "").trim() };
}

async function sendWithBrevo({ to, subject, text, html }) {
  const sender = parseAddress(process.env.MAIL_FROM);
  if (!sender.email) throw new Error("MAIL_FROM must be set to a Brevo-verified sender");
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": brevoKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      textContent: text,
      ...(html ? { htmlContent: html } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`Brevo ${res.status}: ${body.message || body.code || "request failed"}`);
  }
}

export async function sendMail({ to, subject, text, html }) {
  if (brevoKey) return sendWithBrevo({ to, subject, text, html });
  if (!transport) {
    if (isProd) throw new Error("Email is not configured (set BREVO_API_KEY or SMTP_HOST)");
    console.log(`\n[mail:dev] To: ${to}\n[mail:dev] Subject: ${subject}\n${text}\n`);
    return;
  }
  await transport.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
    html,
  });
}
