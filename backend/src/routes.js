import { Router } from "express";
import mongoose from "mongoose";
import {
  getCurrency,
  setCurrency,
  listTransactions,
  listTransactionsByType,
  createTransaction,
  deleteTransaction,
  getAsideTotals,
  getBucketTotal,
  adjustBucketTotal,
} from "./store.js";
import { requireAuth } from "./middleware/auth.js";

const MONTH_RE = /^\d{4}-\d{2}$/;
const isValidMonth = (m) => typeof m === "string" && MONTH_RE.test(m);

const TYPES = new Set(["income", "expense", "savings", "investment"]);
// Only these support the "see everything, ever" all-time view (the banner
// tiles that trigger it only exist for savings/investment).
const BUCKET_TYPES = new Set(["savings", "investment"]);

function isValidNewTxn(t) {
  return (
    t &&
    isValidMonth(t.month) &&
    TYPES.has(t.type) &&
    typeof t.amount === "number" &&
    t.amount > 0 &&
    typeof t.category === "string" &&
    t.category.trim().length > 0 &&
    typeof t.date === "string"
  );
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
    if (!BUCKET_TYPES.has(type)) return res.status(400).json({ error: "type must be savings or investment" });
    res.json(await listTransactionsByType(req.userId, type));
  } catch (e) {
    next(e);
  }
});

router.post("/transactions/:type/adjust", async (req, res, next) => {
  try {
    const { type } = req.params;
    if (!BUCKET_TYPES.has(type)) return res.status(400).json({ error: "type must be savings or investment" });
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
    const txn = { ...body, note: (body.note || "").trim() };
    if (!isValidNewTxn(txn)) {
      return res.status(400).json({ error: "invalid transaction payload" });
    }
    const saved = await createTransaction(req.userId, txn);
    res.status(201).json(saved);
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
