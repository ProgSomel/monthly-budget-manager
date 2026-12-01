import "dotenv/config";
import express from "express";
import cors from "cors";
import { connectDB } from "./src/db.js";
import { router } from "./src/routes.js";
import { authRouter } from "./src/routes/auth.js";

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is not set. Set it in backend/.env (see backend/.env.example).");
  process.exit(1);
}

const app = express();

// FRONTEND_ORIGIN is a comma-separated list (e.g. the Vercel site URL).
// The Capacitor Android app always serves its bundled UI from
// https://localhost, so that origin is allowed too.
const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
allowedOrigins.push("https://localhost", "capacitor://localhost");
app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

app.use("/api/auth", authRouter);
app.use("/api", router);

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

const PORT = process.env.PORT || 4000;

try {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`Budget backend listening on http://localhost:${PORT}`);
  });
} catch (err) {
  console.error("Failed to connect to MongoDB:", err.message);
  console.error("Set MONGODB_URI in backend/.env (see backend/.env.example) and make sure MongoDB is reachable.");
  process.exit(1);
}
