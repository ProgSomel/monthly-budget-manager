import mongoose from "mongoose";

export const RECURRING_TYPES = ["income", "expense", "savings", "investment"];

// A monthly repeating entry (rent, salary, a subscription). Nothing is
// posted automatically: each month the rule shows up as "due" until the user
// adds it (which creates a real transaction) or skips it. Both record the
// month in handledMonths so it isn't offered again.
const recurringSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "User", index: true },
    type: { type: String, required: true, enum: RECURRING_TYPES },
    amount: { type: Number, required: true, min: 0.01 },
    category: { type: String, required: true, trim: true },
    note: { type: String, default: "", trim: true },
    // Day of the month it's due (1-31; clamped to the month's length).
    dayOfMonth: { type: Number, required: true, min: 1, max: 31 },
    // First month it applies to, "YYYY-MM".
    startMonth: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    handledMonths: { type: [String], default: [] },
    // Phone reminder before it's due (Android app only).
    remind: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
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

export const Recurring = mongoose.models.Recurring || mongoose.model("Recurring", recurringSchema);
