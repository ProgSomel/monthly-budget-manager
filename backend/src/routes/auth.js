import { Router } from "express";
import { User } from "../models/User.js";
import { Transaction } from "../models/Transaction.js";
import { Setting } from "../models/Setting.js";
import { Goal } from "../models/Goal.js";
import { Recurring } from "../models/Recurring.js";
import { signToken, requireAuth } from "../middleware/auth.js";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { sendMail, mailEnabled } from "../mailer.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const authRouter = Router();

authRouter.post("/register", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== "string" || !EMAIL_RE.test(email)) {
      return res.status(400).json({ error: "A valid email is required" });
    }
    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }

    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ error: "An account with that email already exists" });
    }

    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ email, passwordHash });

    const token = signToken(user);
    res.status(201).json({ token, user: user.toJSON() });
  } catch (e) {
    next(e);
  }
});

authRouter.post("/login", async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    const valid = user ? await user.comparePassword(password) : false;
    if (!valid) {
      // Same message whether the email is unknown or the password is wrong,
      // so we don't leak which emails have accounts.
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = signToken(user);
    res.json({ token, user: user.toJSON() });
  } catch (e) {
    next(e);
  }
});

/* ---------------- Forgot / reset password ---------------- */

const CODE_TTL_MS = 15 * 60 * 1000; // a code is valid for 15 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // at most one email per minute per account
const MAX_ATTEMPTS = 5; // wrong guesses before the code is burned

// Per-IP limit on reset requests and attempts, on top of the per-account limits.
const ipHits = new Map();
function ipLimited(ip, max = 20, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const hits = (ipHits.get(ip) || []).filter((t) => now - t < windowMs);
  hits.push(now);
  ipHits.set(ip, hits);
  return hits.length > max;
}

const GENERIC_SENT = "If an account exists for that email, we've sent a 6-digit code to it. It expires in 15 minutes.";

// Emails a one-time code. Always answers the same way whether or not the
// email has an account, so this can't be used to find out who's signed up.
authRouter.post("/forgot-password", async (req, res, next) => {
  try {
    if (ipLimited(req.ip)) return res.status(429).json({ error: "Too many requests. Try again later." });
    const { email } = req.body || {};
    if (typeof email !== "string" || !EMAIL_RE.test(email.trim())) {
      return res.status(400).json({ error: "A valid email is required" });
    }
    if (!mailEnabled) {
      return res.status(503).json({ error: "Password reset by email isn't available right now. Please contact support." });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    const now = Date.now();
    if (user && !(user.resetRequestedAt && now - user.resetRequestedAt.getTime() < RESEND_COOLDOWN_MS)) {
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
      user.resetCodeHash = await bcrypt.hash(code, 10);
      user.resetExpires = new Date(now + CODE_TTL_MS);
      user.resetAttempts = 0;
      user.resetRequestedAt = new Date(now);
      await user.save();
      try {
        await sendMail({
          to: user.email,
          subject: `${code} is your Budget Manager reset code`,
          text: `Your Budget Manager password reset code is ${code}.\n\nIt expires in 15 minutes. If you didn't ask to reset your password, you can ignore this email; your password won't change.`,
          html: `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px">
  <h2 style="margin:0 0 8px">Reset your password</h2>
  <p style="color:#475569">Enter this code in Budget Manager to choose a new password:</p>
  <div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:16px;text-align:center;background:#f1f5f9;border-radius:12px">${code}</div>
  <p style="color:#64748b;font-size:13px">It expires in 15 minutes. If you didn't ask for this, ignore this email; your password won't change.</p>
</div>`,
        });
      } catch (err) {
        console.error("Could not send reset email:", err.message);
        user.resetCodeHash = null;
        user.resetExpires = null;
        user.resetRequestedAt = null;
        await user.save();
        return res.status(502).json({ error: "We couldn't send the email. Please try again in a moment." });
      }
    }
    res.json({ ok: true, message: GENERIC_SENT });
  } catch (e) {
    next(e);
  }
});

// Checks the code, sets the new password and logs the user in.
authRouter.post("/reset-password", async (req, res, next) => {
  try {
    if (ipLimited(req.ip, 40)) return res.status(429).json({ error: "Too many attempts. Try again later." });
    const { email, code, password } = req.body || {};
    if (typeof email !== "string" || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) {
      return res.status(400).json({ error: "Enter the 6-digit code from the email" });
    }
    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters" });
    }

    const invalid = () => res.status(400).json({ error: "That code is wrong or has expired. Request a new one." });
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user || !user.resetCodeHash || !user.resetExpires || user.resetExpires.getTime() < Date.now()) return invalid();
    if (user.resetAttempts >= MAX_ATTEMPTS) return invalid();

    // Count the attempt before checking, atomically, so parallel guesses can't exceed the limit.
    const counted = await User.findOneAndUpdate(
      { _id: user._id, resetAttempts: { $lt: MAX_ATTEMPTS } },
      { $inc: { resetAttempts: 1 } },
      { returnDocument: "after" }
    );
    if (!counted) return invalid();

    if (!(await bcrypt.compare(code.trim(), user.resetCodeHash))) {
      const left = MAX_ATTEMPTS - counted.resetAttempts;
      return res.status(400).json({
        error: left > 0 ? `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong tries. Request a new code.",
      });
    }

    user.passwordHash = await User.hashPassword(password);
    user.resetCodeHash = null;
    user.resetExpires = null;
    user.resetAttempts = 0;
    // Sign out every other device; the token below carries the new version.
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    const token = signToken(user);
    res.json({ token, user: user.toJSON() });
  } catch (e) {
    next(e);
  }
});

// Permanently deletes the caller's account and all their data. Requires the
// password again so a stolen/left-open session can't wipe an account.
authRouter.delete("/me", requireAuth, async (req, res, next) => {
  try {
    const { password } = req.body || {};
    if (typeof password !== "string") {
      return res.status(400).json({ error: "Password is required" });
    }
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ error: "User no longer exists" });
    if (!(await user.comparePassword(password))) {
      return res.status(403).json({ error: "Incorrect password" });
    }
    await Promise.all([
      Transaction.deleteMany({ userId: user._id }),
      Setting.deleteMany({ userId: user._id }),
      Goal.deleteMany({ userId: user._id }),
      Recurring.deleteMany({ userId: user._id }),
    ]);
    await User.deleteOne({ _id: user._id });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) return res.status(401).json({ error: "User no longer exists" });
    res.json({ user: user.toJSON() });
  } catch (e) {
    next(e);
  }
});
