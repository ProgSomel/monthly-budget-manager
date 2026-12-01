import { Router } from "express";
import { User } from "../models/User.js";
import { Transaction } from "../models/Transaction.js";
import { Setting } from "../models/Setting.js";
import { signToken, requireAuth } from "../middleware/auth.js";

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

    const token = signToken(user.id ?? user._id.toString());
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

    const token = signToken(user._id.toString());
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
