import { Router } from "express";
import mongoose from "mongoose";
import { Goal } from "../models/Goal.js";
import { Recurring, RECURRING_TYPES } from "../models/Recurring.js";
import { createTransaction } from "../store.js";
import { requireAuth } from "../middleware/auth.js";

const MONTH_RE = /^\d{4}-\d{2}$/;
const isMonth = (m) => typeof m === "string" && MONTH_RE.test(m);
const isPosNum = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
const str = (s) => (typeof s === "string" ? s.trim() : "");
const pad = (n) => String(n).padStart(2, "0");

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// "2026-02" + day 31 -> "2026-02-28"
function dueDate(month, day) {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${month}-${pad(Math.min(day, last))}`;
}

export const planningRouter = Router();
// Scoped to this router's paths: it's mounted at /api ahead of the main
// router, so a bare use(requireAuth) would also block the public /api/health.
planningRouter.use(["/goals", "/recurring"], requireAuth);

/* ---------------- Goals ---------------- */

planningRouter.get("/goals", async (req, res, next) => {
  try {
    const goals = await Goal.find({ userId: req.userId }).sort({ createdAt: 1 });
    res.json(goals.map((g) => g.toJSON()));
  } catch (e) {
    next(e);
  }
});

function readGoal(body, partial) {
  const out = {};
  if (body.name !== undefined || !partial) {
    if (!str(body.name)) return { error: "name is required" };
    out.name = str(body.name).slice(0, 60);
  }
  if (body.target !== undefined || !partial) {
    if (!isPosNum(body.target)) return { error: "target must be a positive number" };
    out.target = body.target;
  }
  if (body.deadline !== undefined) {
    if (body.deadline !== "" && !isMonth(body.deadline)) return { error: "deadline must be YYYY-MM or empty" };
    out.deadline = body.deadline;
  }
  return { value: out };
}

planningRouter.post("/goals", async (req, res, next) => {
  try {
    const { value, error } = readGoal(req.body || {}, false);
    if (error) return res.status(400).json({ error });
    const goal = await Goal.create({ userId: req.userId, ...value });
    res.status(201).json(goal.toJSON());
  } catch (e) {
    next(e);
  }
});

planningRouter.put("/goals/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "invalid id" });
    const { value, error } = readGoal(req.body || {}, true);
    if (error) return res.status(400).json({ error });
    const goal = await Goal.findOneAndUpdate({ _id: req.params.id, userId: req.userId }, value, { returnDocument: "after" });
    if (!goal) return res.status(404).json({ error: "goal not found" });
    res.json(goal.toJSON());
  } catch (e) {
    next(e);
  }
});

planningRouter.delete("/goals/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "invalid id" });
    const goal = await Goal.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!goal) return res.status(404).json({ error: "goal not found" });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

// Adds (or with a negative amount, withdraws) money from a goal. With
// `log: true` and a positive amount it also records a savings transaction in
// `month`, so the contribution shows up in the monthly numbers.
planningRouter.post("/goals/:id/contribute", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "invalid id" });
    const { amount, log, month } = req.body || {};
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount === 0) {
      return res.status(400).json({ error: "amount must be a non-zero number" });
    }
    if (log && (amount < 0 || !isMonth(month))) {
      return res.status(400).json({ error: "logging needs a positive amount and month=YYYY-MM" });
    }
    const goal = await Goal.findOne({ _id: req.params.id, userId: req.userId });
    if (!goal) return res.status(404).json({ error: "goal not found" });

    goal.saved = Math.max(0, Math.round((goal.saved + amount) * 100) / 100);
    await goal.save();

    let transaction = null;
    if (log) {
      const today = todayIso();
      transaction = await createTransaction(req.userId, {
        month,
        type: "savings",
        amount,
        category: "Goal Fund",
        note: `Goal: ${goal.name}`,
        date: today.startsWith(month) ? today : `${month}-01`,
      });
    }
    res.json({ goal: goal.toJSON(), transaction });
  } catch (e) {
    next(e);
  }
});

/* ---------------- Recurring ---------------- */

function readRule(body, partial) {
  const out = {};
  if (body.type !== undefined || !partial) {
    if (!RECURRING_TYPES.includes(body.type)) return { error: `type must be one of ${RECURRING_TYPES.join(", ")}` };
    out.type = body.type;
  }
  if (body.amount !== undefined || !partial) {
    if (!isPosNum(body.amount)) return { error: "amount must be a positive number" };
    out.amount = body.amount;
  }
  if (body.category !== undefined || !partial) {
    if (!str(body.category)) return { error: "category is required" };
    out.category = str(body.category).slice(0, 40);
  }
  if (body.note !== undefined) out.note = str(body.note).slice(0, 120);
  if (body.dayOfMonth !== undefined || !partial) {
    if (!Number.isInteger(body.dayOfMonth) || body.dayOfMonth < 1 || body.dayOfMonth > 31) {
      return { error: "dayOfMonth must be 1-31" };
    }
    out.dayOfMonth = body.dayOfMonth;
  }
  if (body.startMonth !== undefined || !partial) {
    if (!isMonth(body.startMonth)) return { error: "startMonth must be YYYY-MM" };
    out.startMonth = body.startMonth;
  }
  if (body.remind !== undefined) out.remind = Boolean(body.remind);
  if (body.active !== undefined) out.active = Boolean(body.active);
  return { value: out };
}

// With ?month=YYYY-MM each rule also carries `due` (still to handle that
// month), `handled` and `dueDate` for that month.
planningRouter.get("/recurring", async (req, res, next) => {
  try {
    const { month } = req.query;
    const rules = await Recurring.find({ userId: req.userId }).sort({ dayOfMonth: 1, createdAt: 1 });
    res.json(
      rules.map((r) => {
        const json = r.toJSON();
        if (isMonth(month)) {
          const applies = r.active && r.startMonth <= month;
          json.handled = r.handledMonths.includes(month);
          json.due = applies && !json.handled;
          json.dueDate = dueDate(month, r.dayOfMonth);
        }
        delete json.handledMonths;
        return json;
      })
    );
  } catch (e) {
    next(e);
  }
});

planningRouter.post("/recurring", async (req, res, next) => {
  try {
    const { value, error } = readRule(req.body || {}, false);
    if (error) return res.status(400).json({ error });
    const rule = await Recurring.create({ userId: req.userId, ...value });
    const json = rule.toJSON();
    delete json.handledMonths;
    res.status(201).json(json);
  } catch (e) {
    next(e);
  }
});

planningRouter.put("/recurring/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "invalid id" });
    const { value, error } = readRule(req.body || {}, true);
    if (error) return res.status(400).json({ error });
    const rule = await Recurring.findOneAndUpdate({ _id: req.params.id, userId: req.userId }, value, { returnDocument: "after" });
    if (!rule) return res.status(404).json({ error: "rule not found" });
    const json = rule.toJSON();
    delete json.handledMonths;
    res.json(json);
  } catch (e) {
    next(e);
  }
});

planningRouter.delete("/recurring/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "invalid id" });
    const rule = await Recurring.findOneAndDelete({ _id: req.params.id, userId: req.userId });
    if (!rule) return res.status(404).json({ error: "rule not found" });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

// Marks a rule handled for `month`. action "post" also creates the real
// transaction (optionally with an overridden amount); "skip" just hides it.
planningRouter.post("/recurring/:id/:action(post|skip)", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: "invalid id" });
    const { month, amount } = req.body || {};
    if (!isMonth(month)) return res.status(400).json({ error: "month=YYYY-MM is required" });
    if (amount !== undefined && !isPosNum(amount)) return res.status(400).json({ error: "amount must be a positive number" });

    // Claim the month atomically so a double click can't post twice.
    const rule = await Recurring.findOneAndUpdate(
      { _id: req.params.id, userId: req.userId, handledMonths: { $ne: month } },
      { $addToSet: { handledMonths: month } },
      { returnDocument: "after" }
    );
    if (!rule) return res.status(409).json({ error: "already handled for this month (or not found)" });

    let transaction = null;
    if (req.params.action === "post") {
      try {
        transaction = await createTransaction(req.userId, {
          month,
          type: rule.type,
          amount: amount ?? rule.amount,
          category: rule.category,
          note: rule.note || "Recurring",
          date: dueDate(month, rule.dayOfMonth),
        });
      } catch (e) {
        await Recurring.updateOne({ _id: rule._id }, { $pull: { handledMonths: month } });
        throw e;
      }
    }
    res.json({ transaction });
  } catch (e) {
    next(e);
  }
});
