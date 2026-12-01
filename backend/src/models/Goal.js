import mongoose from "mongoose";

// A savings goal, e.g. "Laptop: 80,000 by 2027-06". `saved` is the running
// amount put towards it; contributions can optionally also be logged as a
// savings transaction (see routes/planning.js).
const goalSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: "User", index: true },
    name: { type: String, required: true, trim: true },
    target: { type: Number, required: true, min: 0.01 },
    saved: { type: Number, default: 0, min: 0 },
    // Optional "YYYY-MM" the user wants to reach the target by; "" = no deadline.
    deadline: { type: String, default: "" },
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

export const Goal = mongoose.models.Goal || mongoose.model("Goal", goalSchema);
