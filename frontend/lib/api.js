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
};
