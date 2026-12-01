import { Router } from "express";
import mongoose from "mongoose";
import Anthropic from "@anthropic-ai/sdk";
import { Transaction } from "../models/Transaction.js";
import { Goal } from "../models/Goal.js";
import { Recurring } from "../models/Recurring.js";
import { getCurrency, getBudget } from "../store.js";
import { requireAuth } from "../middleware/auth.js";

// AI features (Claude). Enabled when the server has Anthropic credentials
// (ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN). Without them every route
// answers 503 and the website hides its AI controls.
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const enabled = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
const client = enabled ? new Anthropic() : null;

// Re-runs a request on a fallback model if the main one declines it.
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };

const MONTH_RE = /^\d{4}-\d{2}$/;
const pad = (n) => String(n).padStart(2, "0");
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const round2 = (n) => Math.round(n * 100) / 100;

/* ---------- Simple per-user rate limit (keeps API spend in check) ---------- */
const WINDOW_MS = 10 * 60 * 1000;
const MAX_CALLS = Number(process.env.AI_RATE_LIMIT || 40);
const calls = new Map(); // userId -> timestamps
function rateLimited(userId) {
  const now = Date.now();
  const list = (calls.get(userId) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_CALLS) {
    calls.set(userId, list);
    return true;
  }
  list.push(now);
  calls.set(userId, list);
  return false;
}

export const aiRouter = Router();

aiRouter.get("/status", (req, res) => res.json({ enabled, model: enabled ? MODEL : null }));

aiRouter.use(requireAuth);
aiRouter.use((req, res, next) => {
  if (!enabled) return res.status(503).json({ error: "AI features are not configured on this server" });
  if (rateLimited(req.userId)) return res.status(429).json({ error: "Too many AI requests. Try again in a few minutes." });
  next();
});

/* ---------------- Natural language / receipt -> transactions ---------------- */

const ENTRY_TYPES = ["income", "expense", "savings", "investment", "lent", "borrowed"];

const PARSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["transactions"],
  properties: {
    transactions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["type", "amount", "category", "person", "note", "date"],
        properties: {
          type: { type: "string", enum: ENTRY_TYPES },
          amount: { type: "number" },
          category: { type: "string" },
          person: { type: "string" },
          note: { type: "string" },
          date: { type: "string" },
        },
      },
    },
  },
};

const PARSE_SYSTEM = `You turn a user's description of money movements (typed text or a photo of a receipt/bill) into ledger entries for a personal budget app.

Entry types:
- income: money received (salary, freelance, gifts).
- expense: money spent.
- savings / investment: money moved into savings or investments.
- lent: the user gave money to a person who should pay it back. borrowed: the user received money they must pay back.

Rules:
- One entry per distinct money movement. A receipt is normally ONE expense for its grand total (not per line item), with a short note naming the merchant and main items.
- amount is a positive number in the user's currency, without symbols. If the text gives no amount for something, leave that thing out.
- category: for income/expense/savings/investment, prefer one of the user's known categories when it fits; otherwise a short Title Case category. For lent/borrowed use "".
- person: the other person's name for lent/borrowed, otherwise "".
- note: a short human note (max ~6 words), "" if nothing useful.
- date: YYYY-MM-DD. Resolve relative dates ("yesterday", "last Friday") against today's date. Default to today; for a receipt use the printed date when readable.
- If nothing describes a transaction, return an empty list.`;

const MEDIA_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

aiRouter.post("/parse", async (req, res, next) => {
  try {
    const { text, image, today: clientToday } = req.body || {};
    const prompt = typeof text === "string" ? text.trim().slice(0, 2000) : "";
    const hasImage = image && MEDIA_TYPES.has(image.mediaType) && typeof image.data === "string" && image.data.length > 0;
    if (!prompt && !hasImage) return res.status(400).json({ error: "text or image is required" });
    if (hasImage && image.data.length > 7_000_000) return res.status(413).json({ error: "Image is too large (max ~5 MB)" });

    const today = typeof clientToday === "string" && /^\d{4}-\d{2}-\d{2}$/.test(clientToday) ? clientToday : isoDate(new Date());
    const [currency, known] = await Promise.all([getCurrency(req.userId), knownCategories(req.userId)]);

    const context = `Today is ${today}. Currency: ${currency}.
Known expense categories: ${known.expense.join(", ")}.
Known income categories: ${known.income.join(", ")}.
Known savings categories: ${known.savings.join(", ")}.
Known investment categories: ${known.investment.join(", ")}.`;

    const content = [];
    if (hasImage) content.push({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } });
    content.push({
      type: "text",
      text: `${context}\n\n${prompt ? `User input:\n${prompt}` : "Read this receipt or bill and extract the transaction."}`,
    });

    const response = await client.beta.messages.create({
      ...FALLBACK,
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: "low", format: { type: "json_schema", schema: PARSE_SCHEMA } },
      system: PARSE_SYSTEM,
      messages: [{ role: "user", content }],
    });

    if (response.stop_reason === "refusal") return res.status(422).json({ error: "The AI couldn't process that request." });
    const textBlock = response.content.find((b) => b.type === "text");
    let parsed;
    try {
      parsed = JSON.parse(textBlock?.text || "");
    } catch {
      return res.status(502).json({ error: "The AI returned an unreadable answer. Try rephrasing." });
    }

    const transactions = (parsed.transactions || [])
      .filter((t) => ENTRY_TYPES.includes(t.type) && Number.isFinite(t.amount) && t.amount > 0)
      .map((t) => {
        const isPerson = t.type === "lent" || t.type === "borrowed";
        const date = /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : today;
        return {
          type: t.type,
          amount: round2(t.amount),
          category: isPerson ? "" : (t.category || "Other").trim().slice(0, 40),
          person: isPerson ? (t.person || "Someone").trim().slice(0, 40) : "",
          note: (t.note || "").trim().slice(0, 120),
          date,
          month: date.slice(0, 7),
        };
      })
      .slice(0, 20);

    res.json({ transactions });
  } catch (e) {
    aiError(e, res, next);
  }
});

async function knownCategories(userId) {
  const rows = await Transaction.aggregate([
    { $match: { userId: new mongoose.Types.ObjectId(userId), type: { $in: ["income", "expense", "savings", "investment"] }, category: { $nin: [null, "", "Adjustment"] } } },
    { $group: { _id: { type: "$type", category: "$category" }, n: { $sum: 1 } } },
    { $sort: { n: -1 } },
  ]);
  const out = {
    expense: ["Food", "Rent", "Transport", "Utilities", "Shopping", "Health", "Entertainment", "Other"],
    income: ["Salary", "Freelance", "Gift", "Other"],
    savings: ["Emergency Fund", "General", "Goal Fund", "Other"],
    investment: ["Stocks", "Mutual Funds", "Crypto", "Retirement", "Real Estate", "Other"],
  };
  for (const r of rows) {
    const list = out[r._id.type];
    if (list && !list.includes(r._id.category) && list.length < 30) list.push(r._id.category);
  }
  return out;
}

/* ---------------- Assistant chat (streamed) ---------------- */

const CHAT_SYSTEM = `You are "Budget Copilot", a friendly, sharp personal-finance assistant inside the user's budgeting app. You can see a snapshot of their real data (below, in the financial snapshot), and you answer questions about it, spot patterns, and give practical, specific advice.

Guidelines:
- Ground every number in the snapshot. Do the arithmetic carefully. Never invent transactions or figures; if the data doesn't answer the question, say what's missing.
- Use the user's currency symbol for amounts.
- Be concise: short paragraphs and bullet lists. Use **bold** for key numbers. No tables, no headings above level 3.
- Be encouraging, not preachy. Prefer concrete actions ("cut Food by about 2,000 to hit your budget") over generic tips.
- You give general budgeting guidance, not regulated financial, tax or legal advice; for big decisions suggest a qualified professional.
- You cannot change the user's data yourself. If they want something recorded, tell them to use the AI quick-add box or the forms.`;

aiRouter.post("/chat", async (req, res, next) => {
  try {
    const { messages, month } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) return res.status(400).json({ error: "messages are required" });

    // Keep the last 20 well-formed turns; must start with a user message.
    let history = messages
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
    while (history.length && history[0].role !== "user") history.shift();
    if (!history.length || history[history.length - 1].role !== "user") {
      return res.status(400).json({ error: "the last message must be from the user" });
    }

    const viewMonth = MONTH_RE.test(month || "") ? month : monthOf(new Date());
    const snapshot = await buildSnapshot(req.userId, viewMonth);

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    const stream = client.beta.messages.stream({
      ...FALLBACK,
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: "low" },
      system: [
        { type: "text", text: CHAT_SYSTEM, cache_control: { type: "ephemeral" } },
        { type: "text", text: `Financial snapshot (generated ${new Date().toISOString()}):\n${snapshot}` },
      ],
      messages: history,
    });

    let aborted = false;
    res.on("close", () => {
      if (!res.writableFinished) {
        aborted = true;
        stream.abort();
      }
    });

    stream.on("text", (delta) => send("delta", { text: delta }));

    try {
      const final = await stream.finalMessage();
      if (final.stop_reason === "refusal") send("delta", { text: "\n\nSorry, I can't help with that one." });
      send("done", {});
    } catch (e) {
      if (!aborted) {
        console.error("AI chat stream failed:", e);
        send("error", { error: friendlyError(e) });
      }
    }
    res.end();
  } catch (e) {
    if (res.headersSent) {
      res.end();
      return;
    }
    aiError(e, res, next);
  }
});

// A compact text summary of the user's finances for the model.
async function buildSnapshot(userId, viewMonth) {
  const uid = new mongoose.Types.ObjectId(userId);
  const [y, m] = viewMonth.split("-").map(Number);
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(monthOf(new Date(y, m - 1 - i, 1)));

  const [currency, budget, monthly, viewTxns, buckets, people, goals, rules] = await Promise.all([
    getCurrency(userId),
    getBudget(userId),
    Transaction.aggregate([
      { $match: { userId: uid, month: { $in: months } } },
      {
        $group: {
          _id: { month: "$month", type: "$type", category: { $ifNull: ["$category", ""] } },
          total: { $sum: { $cond: [{ $eq: ["$direction", "out"] }, { $multiply: ["$amount", -1] }, "$amount"] } },
          n: { $sum: 1 },
        },
      },
    ]),
    Transaction.find({ userId: uid, month: viewMonth }).sort({ date: -1, createdAt: -1 }).limit(80).lean(),
    Transaction.aggregate([
      { $match: { userId: uid, type: { $in: ["savings", "investment", "loss"] } } },
      { $group: { _id: "$type", total: { $sum: { $cond: [{ $eq: ["$direction", "out"] }, { $multiply: ["$amount", -1] }, "$amount"] } } } },
    ]),
    Transaction.aggregate([
      { $match: { userId: uid, type: { $in: ["lent", "borrowed"] } } },
      { $group: { _id: { type: "$type", person: "$person" }, total: { $sum: "$amount" } } },
      { $sort: { total: -1 } },
      { $limit: 20 },
    ]),
    Goal.find({ userId: uid }).lean(),
    Recurring.find({ userId: uid, active: true }).lean(),
  ]);

  const lines = [];
  lines.push(`Currency: ${currency}. Today: ${isoDate(new Date())}. Month the user is viewing: ${viewMonth}.`);
  lines.push(`Monthly spending budget: ${budget > 0 ? budget : "not set"}.`);

  lines.push("\nMonthly totals (last 6 months, oldest first):");
  for (const mo of months) {
    const rows = monthly.filter((r) => r._id.month === mo);
    const sum = (t) => round2(rows.filter((r) => r._id.type === t).reduce((s, r) => s + r.total, 0));
    const cats = rows
      .filter((r) => r._id.type === "expense")
      .sort((a, b) => b.total - a.total)
      .map((r) => `${r._id.category} ${round2(r.total)}`)
      .join(", ");
    lines.push(
      `- ${mo}: income ${sum("income")}, expenses ${sum("expense")}, savings ${sum("savings")}, investment ${sum("investment")}, losses ${sum("loss")}, lent ${sum("lent")}, borrowed ${sum("borrowed")}` +
        (cats ? `. Expenses by category: ${cats}` : "")
    );
  }

  const bucket = (t) => round2(buckets.find((b) => b._id === t)?.total || 0);
  lines.push(`\nAll-time balances: savings ${bucket("savings")}, investments ${bucket("investment")}, losses ${bucket("loss")}.`);

  if (people.length) {
    lines.push("Lent / borrowed (all time, by person):");
    for (const p of people) lines.push(`- ${p._id.type === "lent" ? "Lent to" : "Borrowed from"} ${p._id.person}: ${round2(p.total)}`);
  }

  if (goals.length) {
    lines.push("\nSavings goals:");
    for (const g of goals) lines.push(`- ${g.name}: ${round2(g.saved)} saved of ${g.target}${g.deadline ? `, deadline ${g.deadline}` : ""}`);
  }

  if (rules.length) {
    lines.push("\nRecurring monthly items:");
    for (const r of rules) lines.push(`- ${r.type} ${r.amount} (${r.category}${r.note ? `, ${r.note}` : ""}) on day ${r.dayOfMonth}`);
  }

  lines.push(`\nTransactions in ${viewMonth} (newest first, up to 80):`);
  if (!viewTxns.length) lines.push("- none");
  for (const t of viewTxns) {
    const who = t.person || t.category || "";
    lines.push(`- ${t.date} ${t.type}${t.direction === "out" ? " (withdrawal)" : ""} ${t.amount} ${who}${t.note ? ` — ${t.note}` : ""}`);
  }
  return lines.join("\n");
}

/* ---------------- Errors ---------------- */

function friendlyError(e) {
  const apiMessage = e?.error?.error?.message || "";
  if (/credit balance/i.test(apiMessage)) {
    console.error("AI unavailable: the Anthropic account is out of credits (Plans & Billing at platform.claude.com).");
    return "AI is unavailable right now: the AI account has run out of credits.";
  }
  if (e instanceof Anthropic.RateLimitError) return "The AI is busy right now. Please try again in a moment.";
  if (e instanceof Anthropic.AuthenticationError) return "The server's AI key is invalid.";
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach the AI service.";
  if (e instanceof Anthropic.APIError) return "The AI service had a problem. Please try again.";
  return "Something went wrong with the AI request.";
}

function aiError(e, res, next) {
  if (e instanceof Anthropic.APIError || e instanceof Anthropic.APIConnectionError) {
    console.error("AI request failed:", e.message);
    const status = e instanceof Anthropic.RateLimitError ? 429 : 502;
    return res.status(status).json({ error: friendlyError(e) });
  }
  next(e);
}
