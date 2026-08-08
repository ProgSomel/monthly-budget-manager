import mongoose from "mongoose";

const TYPES = ["income", "expense", "savings", "investment", "loss", "lent", "borrowed"];

const transactionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "User", index: true },
    // Which budget month this entry belongs to, e.g. "2026-08" — the month
    // the user had selected when adding it, not necessarily parsed from `date`.
    month: { type: String, required: true, match: /^\d{4}-\d{2}$/, index: true },
    type: { type: String, required: true, enum: TYPES },
    amount: { type: Number, required: true, min: 0.01 },
    // Only meaningful for "savings"/"investment"/"loss": "in" is the normal
    // case (and the only option for every other type). "out" subtracts from
    // that bucket's total instead of adding — used for manual total
    // corrections (see routes: POST /transactions/:type/adjust).
    direction: { type: String, enum: ["in", "out"], default: "in" },
    // Required for expense/income/savings/investment/loss; unused for lent/borrowed.
    category: { type: String, trim: true },
    // Required for lent/borrowed (who the money is with); unused otherwise.
    person: { type: String, trim: true },
    note: { type: String, default: "", trim: true },
    date: { type: String, required: true }, // ISO date string, e.g. "2026-08-05"
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.userId;
      },
    },
  }
);

// Fast lookups/sorting for a user's month transaction list (newest date first).
transactionSchema.index({ userId: 1, month: 1, date: -1 });

export const Transaction = mongoose.models.Transaction || mongoose.model("Transaction", transactionSchema);
