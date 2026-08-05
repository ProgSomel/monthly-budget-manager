import { Router } from "express";
import mongoose from "mongoose";
import {
  getCurrency,
  setCurrency,
  listTransactions,
  createTransaction,
  deleteTransaction,
  getAsideTotals,
} from "./store.js";

const MONTH_RE = /^\d{4}-\d{2}$/;
const isValidMonth = (m) => typeof m === "string" && MONTH_RE.test(m);

const TYPES = new Set(["income", "expense", "savings", "investment"]);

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

router.get("/settings/currency", async (req, res, next) => {
  try {
    res.json({ currency: await getCurrency() });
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
    res.json({ currency: await setCurrency(currency) });
  } catch (e) {
    next(e);
  }
});

router.get("/transactions", async (req, res, next) => {
  try {
    const { month } = req.query;
    if (!isValidMonth(month)) return res.status(400).json({ error: "?month=YYYY-MM is required" });
    res.json(await listTransactions(month));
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
    const saved = await createTransaction(txn);
    res.status(201).json(saved);
  } catch (e) {
    next(e);
  }
});

router.delete("/transactions/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ error: "invalid id" });
    const deleted = await deleteTransaction(id);
    if (!deleted) return res.status(404).json({ error: "transaction not found" });
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

router.get("/aside-totals", async (req, res, next) => {
  try {
    const exclude = typeof req.query.exclude === "string" ? req.query.exclude : undefined;
    res.json(await getAsideTotals(exclude));
  } catch (e) {
    next(e);
  }
});
