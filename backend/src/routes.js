import { Router } from "express";
import mongoose from "mongoose";
import {
  getCurrency,
  setCurrency,
  getBudget,
  setBudget,
  listTransactions,
  listTransactionsByType,
  createTransaction,
  updateTransaction,
  deleteTransaction,
  getAsideTotals,
  getBucketTotal,
  adjustBucketTotal,
} from "./store.js";
import { requireAuth } from "./middleware/auth.js";

const MONTH_RE = /^\d{4}-\d{2}$/;
const isValidMonth = (m) => typeof m === "string" && MONTH_RE.test(m);

const TYPES = new Set(["income", "expense", "savings", "investment", "loss", "lent", "borrowed"]);
// Types identified by who the money is with (a free-text name) instead of a category.
const PERSON_TYPES = new Set(["lent", "borrowed"]);
// All of these support the "see everything, ever" all-time view (the banner
// tiles / stat tiles that trigger it).
const ALL_TIME_TYPES = new Set(["income", "expense", "savings", "investment", "loss", "lent", "borrowed"]);
// Only these support the "edit total" delta-adjustment flow.
const ADJUSTABLE_TYPES = new Set(["savings", "investment", "loss"]);

function isValidNewTxn(t) {
  if (
    !t ||
    !isValidMonth(t.month) ||
    !TYPES.has(t.type) ||
    typeof t.amount !== "number" ||
    t.amount <= 0 ||
    typeof t.date !== "string"
  ) {
    return false;
  }
  if (PERSON_TYPES.has(t.type)) {
    return typeof t.person === "string" && t.person.trim().length > 0;
  }
  return typeof t.category === "string" && t.category.trim().length > 0;
}

export const router = Router();

router.get("/health", (req, res) => res.json({ ok: true }));

// Everything below this line requires a valid "Authorization: Bearer <jwt>" header.
router.use(requireAuth);

router.get("/settings/currency", async (req, res, next) => {
  try {
    res.json({ currency: await getCurrency(req.userId) });
  } catch (e) {
    next(e);
  }
});

router.put("/settings/currency", async (req, res, next) => {
  try {
    const { currency } = req.body || {};
    if (typeof currency !== "string" || !currency.trim()) {
      return res.status(400).json({ error: "currency is required" });
    }
    res.json({ currency: await setCurrency(req.userId, currency) });
  } catch (e) {
    next(e);
  }
});

router.get("/settings/budget", async (req, res, next) => {
  try {
    res.json({ budget: await getBudget(req.userId) });
  } catch (e) {
    next(e);
  }
});

router.put("/settings/budget", async (req, res, next) => {
  try {
    const { budget } = req.body || {};
    if (typeof budget !== "number" || !Number.isFinite(budget) || budget < 0) {
      return res.status(400).json({ error: "budget must be a non-negative number" });
    }
    res.json({ budget: await setBudget(req.userId, budget) });
  } catch (e) {
    next(e);
  }
});

router.get("/transactions", async (req, res, next) => {
  try {
    const { month } = req.query;
    if (!isValidMonth(month)) return res.status(400).json({ error: "?month=YYYY-MM is required" });
    res.json(await listTransactions(req.userId, month));
  } catch (e) {
    next(e);
  }
});

router.get("/transactions/by-type/:type", async (req, res, next) => {
  try {
    const { type } = req.params;
    if (!ALL_TIME_TYPES.has(type)) {
      return res.status(400).json({ error: "type must be income, expense, savings, investment, loss, lent, or borrowed" });
    }
    res.json(await listTransactionsByType(req.userId, type));
  } catch (e) {
    next(e);
  }
});

router.post("/transactions/:type/adjust", async (req, res, next) => {
  try {
    const { type } = req.params;
    if (!ADJUSTABLE_TYPES.has(type)) return res.status(400).json({ error: "type must be savings, investment, or loss" });
    const { target } = req.body || {};
    if (typeof target !== "number" || !Number.isFinite(target) || target < 0) {
      return res.status(400).json({ error: "target must be a non-negative number" });
    }
    const adjustment = await adjustBucketTotal(req.userId, type, target);
    const total = await getBucketTotal(req.userId, type);
    res.json({ adjustment, total });
  } catch (e) {
    next(e);
  }
});

router.post("/transactions", async (req, res, next) => {
  try {
    const body = req.body || {};
    const txn = {
      ...body,
      note: (body.note || "").trim(),
      ...(body.person !== undefined ? { person: body.person.trim() } : {}),
    };
    if (!isValidNewTxn(txn)) {
      return res.status(400).json({ error: "invalid transaction payload" });
    }
    const saved = await createTransaction(req.userId, txn);
    res.status(201).json(saved);
  } catch (e) {
    next(e);
  }
});

// Edits a transaction's amount/category/person/date/note in place — used by
// the Income/Expense list, Savings/Investment modal, and Lent/Borrowed
// modal's inline edit, but not restricted to those types on the server.
router.put("/transactions/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ error: "invalid id" });

    const body = req.body || {};
    const updates = {};
    if (body.amount !== undefined) {
      if (typeof body.amount !== "number" || body.amount <= 0) {
        return res.status(400).json({ error: "amount must be a positive number" });
      }
      updates.amount = body.amount;
    }
    if (body.category !== undefined) {
      if (typeof body.category !== "string" || !body.category.trim()) {
        return res.status(400).json({ error: "category must be a non-empty string" });
      }
      updates.category = body.category.trim();
    }
    if (body.person !== undefined) {
      if (typeof body.person !== "string" || !body.person.trim()) {
        return res.status(400).json({ error: "person must be a non-empty string" });
      }
      updates.person = body.person.trim();
    }
    if (body.date !== undefined) {
      if (typeof body.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
        return res.status(400).json({ error: "date must be YYYY-MM-DD" });
      }
      updates.date = body.date;
    }
    if (body.note !== undefined) {
      if (typeof body.note !== "string") return res.status(400).json({ error: "note must be a string" });
      updates.note = body.note.trim();
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: "nothing to update" });
    }

    const updated = await updateTransaction(req.userId, id, updates);
    if (!updated) return res.status(404).json({ error: "transaction not found" });
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

router.delete("/transactions/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ error: "invalid id" });
    const deleted = await deleteTransaction(req.userId, id);
    if (!deleted) return res.status(404).json({ error: "transaction not found" });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

router.get("/aside-totals", async (req, res, next) => {
  try {
    const exclude = typeof req.query.exclude === "string" ? req.query.exclude : undefined;
    res.json(await getAsideTotals(req.userId, exclude));
  } catch (e) {
    next(e);
  }
});
