import mongoose from "mongoose";
import { Transaction } from "./models/Transaction.js";
import { Setting } from "./models/Setting.js";

const DEFAULT_CURRENCY = "BDT";

export async function getCurrency(userId) {
  const doc = await Setting.findOne({ userId, key: "currency" }).lean();
  return doc?.value || DEFAULT_CURRENCY;
}

export async function setCurrency(userId, value) {
  await Setting.findOneAndUpdate(
    { userId, key: "currency" },
    { userId, key: "currency", value },
    { upsert: true, returnDocument: "after" }
  );
  return value;
}

// Monthly spending budget (a single number, 0 = no budget set).
export async function getBudget(userId) {
  const doc = await Setting.findOne({ userId, key: "budget" }).lean();
  return typeof doc?.value === "number" ? doc.value : 0;
}

export async function setBudget(userId, value) {
  await Setting.findOneAndUpdate(
    { userId, key: "budget" },
    { userId, key: "budget", value },
    { upsert: true, returnDocument: "after" }
  );
  return value;
}

export async function listTransactions(userId, month) {
  const docs = await Transaction.find({ userId, month }).sort({ date: -1, createdAt: -1 });
  return docs.map((d) => d.toJSON());
}

// All transactions of one type (savings/investment/loss/...) across every
// month — backs the "click a banner tile to see everything, ever" view.
export async function listTransactionsByType(userId, type) {
  const docs = await Transaction.find({ userId, type }).sort({ date: -1, createdAt: -1 });
  return docs.map((d) => d.toJSON());
}

export async function createTransaction(userId, { month, type, amount, category, person, note, date }) {
  const doc = await Transaction.create({ userId, month, type, amount, category, person, note, date });
  return doc.toJSON();
}

// Edits an existing transaction's editable fields in place (used by the
// Lent/Borrowed modal's inline edit — amount, person, and date can all change).
export async function updateTransaction(userId, id, { amount, category, person, note, date }) {
  const updates = {};
  if (amount !== undefined) updates.amount = amount;
  if (category !== undefined) updates.category = category;
  if (person !== undefined) updates.person = person;
  if (note !== undefined) updates.note = note;
  if (date !== undefined) {
    updates.date = date;
    updates.month = date.slice(0, 7);
  }
  const doc = await Transaction.findOneAndUpdate({ _id: id, userId }, updates, { returnDocument: "after" });
  return doc ? doc.toJSON() : null;
}

export async function deleteTransaction(userId, id) {
  const doc = await Transaction.findOneAndDelete({ _id: id, userId });
  return Boolean(doc);
}

// Sums savings + investment + loss across every month EXCEPT `excludeMonth`,
// for one user. A manual-adjustment entry with direction "out" subtracts
// instead of adding.
export async function getAsideTotals(userId, excludeMonth) {
  const rows = await Transaction.aggregate([
    // aggregate() bypasses Mongoose's query casting, so userId must be
    // converted to ObjectId by hand or this $match silently matches nothing.
    { $match: { userId: new mongoose.Types.ObjectId(userId), month: { $ne: excludeMonth }, type: { $in: ["savings", "investment", "loss"] } } },
    {
      $group: {
        _id: "$type",
        total: { $sum: { $cond: [{ $eq: ["$direction", "out"] }, { $multiply: ["$amount", -1] }, "$amount"] } },
      },
    },
  ]);
  const totals = { savings: 0, investment: 0, loss: 0 };
  for (const row of rows) totals[row._id] = row.total;
  return totals;
}

// All-time signed total for one bucket (savings/investment/loss), across every month.
export async function getBucketTotal(userId, type) {
  const rows = await Transaction.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId), type } },
    {
      $group: {
        _id: null,
        total: { $sum: { $cond: [{ $eq: ["$direction", "out"] }, { $multiply: ["$amount", -1] }, "$amount"] } },
      },
    },
  ]);
  return rows[0]?.total || 0;
}

// Records whatever transaction is needed to move a bucket's all-time total
// to `target` — a positive "Adjustment" deposit if target is higher than the
// current total, a direction:"out" one if lower. Returns null if target
// already matches (no-op), so callers can tell whether anything changed.
export async function adjustBucketTotal(userId, type, target) {
  const current = await getBucketTotal(userId, type);
  const delta = target - current;
  if (Math.abs(delta) < 0.005) return null;

  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const doc = await Transaction.create({
    userId,
    month,
    type,
    amount: Math.round(Math.abs(delta) * 100) / 100,
    direction: delta > 0 ? "in" : "out",
    category: "Adjustment",
    note: "Manual total adjustment",
    date,
  });
  return doc.toJSON();
}
