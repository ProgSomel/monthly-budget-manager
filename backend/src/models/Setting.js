import mongoose from "mongoose";

// Flat key/value store for small app-wide settings (currently just the
// selected currency). Kept generic so new settings don't need a migration.
const settingSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  value: { type: mongoose.Schema.Types.Mixed, required: true },
});

export const Setting = mongoose.models.Setting || mongoose.model("Setting", settingSchema);
