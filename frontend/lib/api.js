// Thin client for the Node/Express + MongoDB backend.

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000";

async function request(path, options) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status} ${path}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  getCurrency: () => request("/api/settings/currency"),
  setCurrency: (currency) =>
    request("/api/settings/currency", { method: "PUT", body: JSON.stringify({ currency }) }),

  getTransactions: (month) => request(`/api/transactions?month=${encodeURIComponent(month)}`),
  createTransaction: (txn) =>
    request("/api/transactions", { method: "POST", body: JSON.stringify(txn) }),
  deleteTransaction: (id) => request(`/api/transactions/${id}`, { method: "DELETE" }),

  getAsideTotals: (excludeMonth) =>
    request(`/api/aside-totals?exclude=${encodeURIComponent(excludeMonth)}`),
};
