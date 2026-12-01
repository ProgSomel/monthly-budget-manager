import nodemailer from "nodemailer";

// Outgoing email over SMTP (e.g. Gmail with an app password, Brevo, Resend,
// Mailgun). Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and
// MAIL_FROM. Without SMTP_HOST, emails are printed to the server console in
// development and refused in production.
const host = process.env.SMTP_HOST;
const port = Number(process.env.SMTP_PORT || 587);
const isProd = process.env.NODE_ENV === "production";

const transport = host
  ? nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : null;

/** True when emails can actually be delivered (or logged, in development). */
export const mailEnabled = Boolean(transport) || !isProd;

export async function sendMail({ to, subject, text, html }) {
  if (!transport) {
    if (isProd) throw new Error("Email is not configured (set SMTP_HOST)");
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
