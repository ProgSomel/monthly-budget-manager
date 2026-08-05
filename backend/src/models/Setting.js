import mongoose from "mongoose";

// Flat key/value store for small per-user settings (currently just the
// selected currency). Kept generic so new settings don't need a migration.
const settingSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "User", index: true },
  key: { type: String, required: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
});

settingSchema.index({ userId: 1, key: 1 }, { unique: true });

export const Setting = mongoose.models.Setting || mongoose.model("Setting", settingSchema);
