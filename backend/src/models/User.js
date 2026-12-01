import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    // Forgot-password flow: a bcrypt hash of the emailed 6-digit code, when
    // it expires, wrong guesses so far, and when it was last sent (cooldown).
    resetCodeHash: { type: String, default: null },
    resetExpires: { type: Date, default: null },
    resetAttempts: { type: Number, default: 0 },
    resetRequestedAt: { type: Date, default: null },
    // Embedded in every login token; incrementing it logs out all devices.
    tokenVersion: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.resetCodeHash;
        delete ret.resetExpires;
        delete ret.resetAttempts;
        delete ret.resetRequestedAt;
        delete ret.tokenVersion;
      },
    },
  }
);

userSchema.statics.hashPassword = (password) => bcrypt.hash(password, 10);

userSchema.methods.comparePassword = function (password) {
  return bcrypt.compare(password, this.passwordHash);
};

export const User = mongoose.models.User || mongoose.model("User", userSchema);
