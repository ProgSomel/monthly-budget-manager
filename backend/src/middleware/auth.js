import jwt from "jsonwebtoken";
import { User } from "../models/User.js";

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = "30d";

// `v` is the user's tokenVersion when the token was issued. Bumping
// tokenVersion (e.g. on password reset) invalidates every older token, which
// signs the account out on all other devices.
export function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), v: user.tokenVersion || 0 }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

// Reads "Authorization: Bearer <token>", verifies it, checks it hasn't been
// revoked, and attaches req.userId. Rejects with 401 if the header is missing,
// the token is invalid/expired/revoked, or the account no longer exists.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Missing or malformed Authorization header" });
  }
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
  try {
    const user = await User.findById(payload.sub).select("tokenVersion").lean();
    // Tokens issued before tokenVersion existed carry no `v`: treat as 0.
    if (!user || (payload.v || 0) !== (user.tokenVersion || 0)) {
      return res.status(401).json({ error: "Your session has ended. Please log in again." });
    }
  } catch (e) {
    return next(e);
  }
  req.userId = payload.sub;
  next();
}
