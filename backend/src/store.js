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

export async function listTransactions(userId, month) {
  const docs = await Transaction.find({ userId, month }).sort({ date: -1, createdAt: -1 });
  return docs.map((d) => d.toJSON());
}

// All transactions of one type (savings/investment) across every month —
// backs the "click Savings/Investments to see everything, ever" view.
export async function listTransactionsByType(userId, type) {
  const docs = await Transaction.find({ userId, type }).sort({ date: -1, createdAt: -1 });
  return docs.map((d) => d.toJSON());
}

export async function createTransaction(userId, { month, type, amount, category, note, date }) {
  const doc = await Transaction.create({ userId, month, type, amount, category, note, date });
  return doc.toJSON();
}

export async function deleteTransaction(userId, id) {
  const doc = await Transaction.findOneAndDelete({ _id: id, userId });
  return Boolean(doc);
}

// Sums savings + investment across every month EXCEPT `excludeMonth`, for one user.
export async function getAsideTotals(userId, excludeMonth) {
  const rows = await Transaction.aggregate([
    // aggregate() bypasses Mongoose's query casting, so userId must be
    // converted to ObjectId by hand or this $match silently matches nothing.
    { $match: { userId: new mongoose.Types.ObjectId(userId), month: { $ne: excludeMonth }, type: { $in: ["savings", "investment"] } } },
    { $group: { _id: "$type", total: { $sum: "$amount" } } },
  ]);
  const totals = { savings: 0, investment: 0 };
  for (const row of rows) totals[row._id] = row.total;
  return totals;
}
