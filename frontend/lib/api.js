// Thin client for the Node/Express + MongoDB backend.
import { getToken, clearToken } from "./auth-storage";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000";

async function request(path, options) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...options,
  });
  if (!res.ok) {
    if (res.status === 401) clearToken(); // token missing/expired/invalid — force a re-login
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status} ${path}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  register: (email, password) =>
    request("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password }) }),
  login: (email, password) =>
    request("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }),
  me: () => request("/api/auth/me"),
  forgotPassword: (email) =>
    request("/api/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) }),
  resetPassword: (email, code, password) =>
    request("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ email, code, password }) }),
  deleteAccount: (password) =>
    request("/api/auth/me", { method: "DELETE", body: JSON.stringify({ password }) }),

  getCurrency: () => request("/api/settings/currency"),
  setCurrency: (currency) =>
    request("/api/settings/currency", { method: "PUT", body: JSON.stringify({ currency }) }),

  getBudget: () => request("/api/settings/budget"),
  setBudget: (budget) =>
    request("/api/settings/budget", { method: "PUT", body: JSON.stringify({ budget }) }),

  getTransactions: (month) => request(`/api/transactions?month=${encodeURIComponent(month)}`),
  getTransactionsByType: (type) => request(`/api/transactions/by-type/${type}`),
  createTransaction: (txn) =>
    request("/api/transactions", { method: "POST", body: JSON.stringify(txn) }),
  updateTransaction: (id, fields) =>
    request(`/api/transactions/${id}`, { method: "PUT", body: JSON.stringify(fields) }),
  deleteTransaction: (id) => request(`/api/transactions/${id}`, { method: "DELETE" }),
  adjustBucketTotal: (type, target) =>
    request(`/api/transactions/${type}/adjust`, { method: "POST", body: JSON.stringify({ target }) }),

  getAsideTotals: (excludeMonth) =>
    request(`/api/aside-totals?exclude=${encodeURIComponent(excludeMonth)}`),

  // Savings goals
  getGoals: () => request("/api/goals"),
  createGoal: (goal) => request("/api/goals", { method: "POST", body: JSON.stringify(goal) }),
  updateGoal: (id, fields) => request(`/api/goals/${id}`, { method: "PUT", body: JSON.stringify(fields) }),
  deleteGoal: (id) => request(`/api/goals/${id}`, { method: "DELETE" }),
  contributeGoal: (id, body) =>
    request(`/api/goals/${id}/contribute`, { method: "POST", body: JSON.stringify(body) }),

  // Recurring bills / income
  getRecurring: (month) => request(`/api/recurring?month=${encodeURIComponent(month)}`),
  createRecurring: (rule) => request("/api/recurring", { method: "POST", body: JSON.stringify(rule) }),
  deleteRecurring: (id) => request(`/api/recurring/${id}`, { method: "DELETE" }),
  postRecurring: (id, month, amount) =>
    request(`/api/recurring/${id}/post`, { method: "POST", body: JSON.stringify({ month, amount }) }),
  skipRecurring: (id, month) =>
    request(`/api/recurring/${id}/skip`, { method: "POST", body: JSON.stringify({ month }) }),

  // AI (Claude, server-side)
  aiStatus: () => request("/api/ai/status"),
  aiParse: (body) => request("/api/ai/parse", { method: "POST", body: JSON.stringify(body) }),
};

/**
 * Streams a Budget Copilot reply (server-sent events).
 * Calls onDelta(text) for each chunk; resolves when the reply is complete.
 */
export async function streamChat({ messages, month, onDelta, signal }) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/api/ai/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ messages, month }),
    signal,
  });
  if (!res.ok) {
    if (res.status === 401) clearToken();
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) !== -1) {
      const raw = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      const event = /^event: (.*)$/m.exec(raw)?.[1];
      const data = /^data: (.*)$/m.exec(raw)?.[1];
      if (!event || data === undefined) continue;
      const payload = JSON.parse(data);
      if (event === "delta") onDelta(payload.text);
      else if (event === "error") throw new Error(payload.error);
      else if (event === "done") return;
    }
  }
}
