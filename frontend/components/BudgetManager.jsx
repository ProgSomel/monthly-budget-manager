"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Plus, Trash2, ChevronLeft, ChevronRight, Wallet, LogOut, X, Pencil, Check,
  ArrowUpRight, ArrowDownRight, PiggyBank, TrendingUp, TrendingDown, Calendar, HandCoins, Banknote,
  Layers,
} from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";

const CATEGORIES = {
  expense: ["Food", "Rent", "Transport", "Utilities", "Shopping", "Health", "Entertainment", "Other"],
  income: ["Salary", "Freelance", "Gift", "Other"],
  savings: ["Emergency Fund", "General", "Goal Fund", "Other"],
  investment: ["Stocks", "Mutual Funds", "Crypto", "Retirement", "Real Estate", "Other"],
  loss: ["Investment Loss", "Theft/Fraud", "Bad Debt", "Depreciation", "Other"],
};

const CURRENCIES = { BDT: "৳", USD: "$", EUR: "€", GBP: "£", INR: "₹" };

const TYPE_META = {
  income:     { color: "emerald", label: "Income",     hex: "#059669" },
  expense:    { color: "rose",    label: "Expenses",   hex: "#e11d48" },
  savings:    { color: "sky",     label: "Savings",    hex: "#0284c7" },
  investment: { color: "violet",  label: "Investments",hex: "#7c3aed" },
  loss:       { color: "orange",  label: "Losses",     hex: "#ea580c" },
};

// Only Income/Expense are logged from the main Add form. Savings,
// Investment, Loss, Lent, and Borrowed are all "banner tile" types instead —
// each gets its own modal (opened from the top banners) with its own
// add/edit/delete flow, so they stay out of MAIN_ADD_TYPES.
const MAIN_ADD_TYPES = ["income", "expense"];

// Savings/Investment/Loss are the bucket types with a running all-time total
// that's tracked outside the current month (via otherAside) and can be
// manually corrected (the "edit total" shortcut). Their top banner tile
// always opens the all-time view; their Stat tile opens the same modal
// scoped to the current month instead (see openBucket's scope argument and
// isAllTimeBucket). Income/Expense reuse the same BucketModal for their
// category sublist, but are always scoped to the current month.
// Lent/Borrowed follow the all-time-only pattern, via their own LedgerModal.
const ASIDE_TYPES = new Set(["savings", "investment", "loss"]);

// Lent/Borrowed live outside TYPE_META on purpose — their fields are
// amount/person/date, not amount/category — but still need label/color
// metadata for the main transactions list and their own modal.
const LEDGER_META = {
  lent:     { label: "Lent",     hex: "#b45309" },
  borrowed: { label: "Borrowed", hex: "#0e7490" },
};

const metaFor = (type) => TYPE_META[type] || LEDGER_META[type];

const catColor = (c) => ({
  Food: "#0f766e", Rent: "#b45309", Transport: "#4338ca", Utilities: "#0891b2",
  Shopping: "#be185d", Health: "#15803d", Entertainment: "#7c3aed",
  Salary: "#059669", Freelance: "#0d9488", Gift: "#d97706",
  "Emergency Fund": "#0284c7", General: "#0891b2", "Goal Fund": "#2563eb",
  Stocks: "#7c3aed", "Mutual Funds": "#6366f1", Crypto: "#c026d3",
  Retirement: "#9333ea", "Real Estate": "#d97706",
  "Investment Loss": "#ea580c", "Theft/Fraud": "#dc2626", "Bad Debt": "#b91c1c", Depreciation: "#c2410c",
  Other: "#64748b",
}[c] || "#64748b");

// Key used to talk to the backend, e.g. "2026-08" (no "budget:" prefix —
// that was an artifact of the old flat key/value storage).
const monthParam = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (d) => d.toLocaleString("default", { month: "long", year: "numeric" });
const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function BudgetManager() {
  const { user, logout } = useAuth();
  const [current, setCurrent] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  const [txns, setTxns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [currency, setCurrency] = useState("BDT");
  const [otherAside, setOtherAside] = useState({ savings: 0, investment: 0, loss: 0 });

  // Category-sublist view (Savings/Investment/Loss banner tiles, or
  // Income/Expense stat tiles) — BucketModal is shared across all five
  // types. Income/Expense read straight from the month-scoped txns below;
  // Savings/Investment/Loss can be opened either way — all-time from their
  // top banner tile, or scoped to the current month from their Stat tile —
  // tracked by bucketScope.
  const [bucket, setBucket] = useState(null); // "savings" | "investment" | "loss" | "income" | "expense" | null
  const [bucketScope, setBucketScope] = useState("all"); // "all" | "month" — only meaningful for Savings/Investment/Loss
  const [bucketTxns, setBucketTxns] = useState([]); // all-time list, Savings/Investment/Loss only
  const [bucketLoading, setBucketLoading] = useState(false);

  // All-time Lent/Borrowed ledgers — fetched once up front (not month-scoped),
  // so their banner tiles and modal have data ready with no per-open fetch.
  const [lentTxns, setLentTxns] = useState([]);
  const [borrowedTxns, setBorrowedTxns] = useState([]);
  const [ledgerLoading, setLedgerLoading] = useState(true);
  const [ledger, setLedger] = useState(null); // "lent" | "borrowed" | null

  const [type, setType] = useState("expense");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Food");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => isoDate(new Date()));

  // Inline edit state for an Income/Expense row in the Transactions list —
  // Savings/Investment/Lent/Borrowed are edited through their own modals instead.
  const [editingTxnId, setEditingTxnId] = useState(null);
  const [editTxnAmount, setEditTxnAmount] = useState("");
  const [editTxnCategory, setEditTxnCategory] = useState("");
  const [editTxnNote, setEditTxnNote] = useState("");
  const [editTxnDate, setEditTxnDate] = useState("");
  const [savingTxnEdit, setSavingTxnEdit] = useState(false);
  const [txnEditError, setTxnEditError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { currency: saved } = await api.getCurrency();
        if (saved) setCurrency(saved);
      } catch { /* no saved currency yet */ }
    })();
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const data = await api.getTransactions(monthParam(current));
        if (active) setTxns(data);
      } catch {
        if (active) setTxns([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [current]);

  useEffect(() => {
    (async () => {
      try {
        const [lent, borrowed] = await Promise.all([
          api.getTransactionsByType("lent"),
          api.getTransactionsByType("borrowed"),
        ]);
        setLentTxns(lent);
        setBorrowedTxns(borrowed);
      } catch (e) {
        console.error("Could not load lent/borrowed history:", e);
      } finally {
        setLedgerLoading(false);
      }
    })();
  }, []);

  // Sum savings + investment + loss across every stored month EXCEPT the
  // current one. The current month is added live from local state, so
  // totals stay accurate instantly.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const totals = await api.getAsideTotals(monthParam(current));
        if (active) setOtherAside(totals);
      } catch {
        if (active) setOtherAside({ savings: 0, investment: 0, loss: 0 });
      }
    })();
    return () => { active = false; };
  }, [current]);

  const changeCurrency = async (c) => {
    setCurrency(c);
    try { await api.setCurrency(c); }
    catch (e) { console.error(e); }
  };

  const shiftMonth = (n) =>
    setCurrent((d) => new Date(d.getFullYear(), d.getMonth() + n, 1));

  const switchType = (t) => {
    setType(t);
    setCategory(CATEGORIES[t][0]);
  };

  const addTxn = async () => {
    const value = parseFloat(amount);
    if (!value || value <= 0 || !category.trim()) return;
    const payload = { month: monthParam(current), type, amount: value, category: category.trim(), note: note.trim(), date };
    try {
      // Id is assigned by MongoDB, so wait for the saved doc before inserting it.
      const saved = await api.createTransaction(payload);
      setTxns((prev) => [saved, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
      setAmount("");
      setNote("");
    } catch (e) {
      console.error("Could not add transaction:", e);
    }
  };

  const removeTxn = async (id) => {
    const prev = txns;
    setTxns(prev.filter((t) => t.id !== id)); // optimistic
    try {
      await api.deleteTransaction(id);
    } catch (e) {
      console.error("Could not delete transaction:", e);
      setTxns(prev); // roll back on failure
    }
  };

  const startEditTxn = (t) => {
    setEditingTxnId(t.id);
    setEditTxnAmount(String(t.amount));
    setEditTxnCategory(t.category);
    setEditTxnNote(t.note || "");
    setEditTxnDate(t.date);
    setTxnEditError("");
  };

  const cancelEditTxn = () => setEditingTxnId(null);

  const saveEditTxn = async (id) => {
    if (!editTxnAmount || parseFloat(editTxnAmount) <= 0 || !editTxnCategory.trim() || !editTxnDate) return;
    setSavingTxnEdit(true);
    setTxnEditError("");
    try {
      const updated = await api.updateTransaction(id, {
        amount: parseFloat(editTxnAmount), category: editTxnCategory.trim(), note: editTxnNote.trim(), date: editTxnDate,
      });
      setTxns((list) => {
        // A date edit can push the entry into a different month than the one
        // currently being viewed — it then no longer belongs in this list.
        if (updated.month !== monthParam(current)) return list.filter((t) => t.id !== id);
        return list.map((t) => (t.id === id ? updated : t)).sort((a, b) => b.date.localeCompare(a.date));
      });
      setEditingTxnId(null);
    } catch (e) {
      console.error("Could not save changes:", e);
      setTxnEditError(e.message || "Could not save changes");
    } finally {
      setSavingTxnEdit(false);
    }
  };

  // Whether the currently open bucket modal is showing the all-time view.
  // Income/Expense are never all-time; Savings/Investment depend on which
  // tile opened them (see openBucket's scope argument).
  const isAllTimeBucket = (t) => ASIDE_TYPES.has(t) && bucketScope === "all";

  // Income/Expense (and Savings/Investment opened with scope "month") read
  // straight from the month-scoped txns already loaded — no fetch needed.
  // Savings/Investment opened with scope "all" (the default, from their top
  // banner tile) stay all-time and fetch on open.
  const openBucket = async (t, scope = "all") => {
    setBucket(t);
    setBucketScope(scope);
    if (!ASIDE_TYPES.has(t) || scope === "month") return;
    setBucketLoading(true);
    try {
      setBucketTxns(await api.getTransactionsByType(t));
    } catch (e) {
      console.error(`Could not load ${t} history:`, e);
      setBucketTxns([]);
    } finally {
      setBucketLoading(false);
    }
  };

  const closeBucket = () => setBucket(null);

  // Deleting from a bucket modal removes it from whichever list backs that
  // view: the local month-scoped txns for Income/Expense (and month-scoped
  // Savings/Investment), or the all-time list (plus otherAside, if the entry
  // lived outside the current month) for all-time Savings/Investment.
  const deleteBucketTxn = async (t) => {
    const prevTxns = txns;
    if (!isAllTimeBucket(t.type)) {
      setTxns((list) => list.filter((x) => x.id !== t.id));
      try {
        await api.deleteTransaction(t.id);
      } catch (e) {
        console.error("Could not delete transaction:", e);
        setTxns(prevTxns);
      }
      return;
    }
    const prevBucketTxns = bucketTxns;
    const prevOtherAside = otherAside;
    const signedAmount = t.direction === "out" ? -t.amount : t.amount;
    setBucketTxns((list) => list.filter((x) => x.id !== t.id));
    if (t.month === monthParam(current)) {
      setTxns((list) => list.filter((x) => x.id !== t.id));
    } else {
      setOtherAside((prev) => ({ ...prev, [t.type]: prev[t.type] - signedAmount }));
    }
    try {
      await api.deleteTransaction(t.id);
    } catch (e) {
      console.error("Could not delete transaction:", e);
      setBucketTxns(prevBucketTxns);
      setTxns(prevTxns);
      setOtherAside(prevOtherAside);
    }
  };

  // Manually correct a Savings/Investment bucket's all-time total. The
  // backend figures out the signed delta and records it as an "Adjustment"
  // transaction dated today — history stays intact rather than silently
  // overwriting a number.
  const editBucketTotal = async (type, target) => {
    const { adjustment } = await api.adjustBucketTotal(type, target);
    if (!adjustment) return; // target matched the current total; nothing to do
    setBucketTxns((list) => [adjustment, ...list]);
    if (adjustment.month === monthParam(current)) {
      setTxns((list) => [adjustment, ...list]);
    } else {
      const signedAmount = adjustment.direction === "out" ? -adjustment.amount : adjustment.amount;
      setOtherAside((prev) => ({ ...prev, [type]: prev[type] + signedAmount }));
    }
  };

  // Add a bucket entry straight from its modal — the same in-place add flow
  // Lent/Borrowed already has, just amount/category instead of amount/person.
  // Income/Expense (and month-scoped Savings/Investment) are always tagged
  // with the currently viewed month; all-time Savings/Investment keep
  // whichever month the chosen date falls in and reconcile against
  // otherAside if that's not the current one.
  const addBucketEntry = async (type, { amount, category, note, date }) => {
    if (!isAllTimeBucket(type)) {
      const saved = await api.createTransaction({ month: monthParam(current), type, amount, category, note: note || "", date });
      setTxns((list) => [saved, ...list].sort((a, b) => b.date.localeCompare(a.date)));
      return;
    }
    const month = date.slice(0, 7);
    const saved = await api.createTransaction({ month, type, amount, category, note: note || "", date });
    setBucketTxns((list) => [saved, ...list].sort((a, b) => b.date.localeCompare(a.date)));
    if (month === monthParam(current)) {
      setTxns((list) => [saved, ...list].sort((a, b) => b.date.localeCompare(a.date)));
    } else {
      const signedAmount = saved.direction === "out" ? -saved.amount : saved.amount;
      setOtherAside((prev) => ({ ...prev, [type]: prev[type] + signedAmount }));
    }
  };

  // Edit a bucket entry in place. Income/Expense (and month-scoped
  // Savings/Investment): same as the main Transactions list's saveEditTxn —
  // a date edit can push it into a different month, dropping it out of the
  // currently viewed list. All-time Savings/Investment: reconcile whichever
  // side (otherAside or local txns) owned the entry before and after the edit.
  const editBucketEntry = async (type, id, fields) => {
    if (!isAllTimeBucket(type)) {
      const updated = await api.updateTransaction(id, fields);
      setTxns((list) => {
        if (updated.month !== monthParam(current)) return list.filter((t) => t.id !== id);
        return list.map((t) => (t.id === id ? updated : t)).sort((a, b) => b.date.localeCompare(a.date));
      });
      return;
    }

    const prevEntry = bucketTxns.find((t) => t.id === id);
    const updated = await api.updateTransaction(id, fields);
    setBucketTxns((list) =>
      list.map((t) => (t.id === id ? updated : t)).sort((a, b) => b.date.localeCompare(a.date))
    );

    const curMonth = monthParam(current);
    const prevInCurrent = prevEntry?.month === curMonth;
    const nowInCurrent = updated.month === curMonth;
    const prevSigned = prevEntry ? (prevEntry.direction === "out" ? -prevEntry.amount : prevEntry.amount) : 0;
    const newSigned = updated.direction === "out" ? -updated.amount : updated.amount;

    if (prevInCurrent && nowInCurrent) {
      setTxns((list) => list.map((t) => (t.id === id ? updated : t)));
    } else if (prevInCurrent && !nowInCurrent) {
      setTxns((list) => list.filter((t) => t.id !== id));
      setOtherAside((prev) => ({ ...prev, [type]: prev[type] + newSigned }));
    } else if (!prevInCurrent && nowInCurrent) {
      setOtherAside((prev) => ({ ...prev, [type]: prev[type] - prevSigned }));
      setTxns((list) => [updated, ...list].sort((a, b) => b.date.localeCompare(a.date)));
    } else {
      setOtherAside((prev) => ({ ...prev, [type]: prev[type] - prevSigned + newSigned }));
    }
  };

  const openLedger = (type) => setLedger(type);
  const closeLedger = () => setLedger(null);
  const setLedgerList = (type) => (type === "lent" ? setLentTxns : setBorrowedTxns);

  // Add a Lent/Borrowed entry straight from the all-time ledger modal — same
  // in-place add flow as addBucketEntry's Savings/Investment branch.
  const addLedgerEntry = async (type, { amount, person, date, note }) => {
    const month = date.slice(0, 7);
    const saved = await api.createTransaction({ month, type, amount, person, note: note || "", date });
    setLedgerList(type)((list) => [saved, ...list].sort((a, b) => b.date.localeCompare(a.date)));
    if (month === monthParam(current)) {
      setTxns((list) => [saved, ...list].sort((a, b) => b.date.localeCompare(a.date)));
    }
  };

  const editLedgerEntry = async (type, id, fields) => {
    const updated = await api.updateTransaction(id, fields);
    setLedgerList(type)((list) =>
      list.map((t) => (t.id === id ? updated : t)).sort((a, b) => b.date.localeCompare(a.date))
    );
    // The edited entry may have moved into, out of, or within the currently
    // viewed month — reconcile the main list rather than assuming either way.
    setTxns((list) => {
      const wasShown = list.some((t) => t.id === id);
      const belongsHere = updated.month === monthParam(current);
      if (belongsHere) {
        return wasShown
          ? list.map((t) => (t.id === id ? updated : t))
          : [updated, ...list].sort((a, b) => b.date.localeCompare(a.date));
      }
      return wasShown ? list.filter((t) => t.id !== id) : list;
    });
  };

  const deleteLedgerEntry = async (type, id) => {
    const prevList = type === "lent" ? lentTxns : borrowedTxns;
    const prevTxns = txns;
    setLedgerList(type)((list) => list.filter((t) => t.id !== id));
    setTxns((list) => list.filter((t) => t.id !== id));
    try {
      await api.deleteTransaction(id);
    } catch (e) {
      console.error("Could not delete transaction:", e);
      setLedgerList(type)(prevList);
      setTxns(prevTxns);
    }
  };

  const totals = useMemo(() => {
    const t = { income: 0, expense: 0, savings: 0, investment: 0, loss: 0, lent: 0, borrowed: 0 };
    const expenseMap = {};
    for (const x of txns) {
      // A direction:"out" entry (e.g. a downward manual adjustment) subtracts
      // from its bucket instead of adding.
      t[x.type] += x.direction === "out" ? -x.amount : x.amount;
      if (x.type === "expense") expenseMap[x.category] = (expenseMap[x.category] || 0) + x.amount;
    }
    const byCategory = Object.entries(expenseMap)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);
    // Lent money and financial losses both leave your available balance just
    // like an expense would; borrowed money is tracked separately and
    // deliberately doesn't affect it.
    const allocated = t.expense + t.savings + t.investment + t.loss + t.lent;
    return { ...t, allocated, balance: t.income - allocated, byCategory };
  }, [txns]);

  const { income, expense, savings, investment, loss, allocated, balance, byCategory } = totals;

  // This month's savings and investment combined — the month-scoped twin of
  // the all-time `portfolio` figure in the banner.
  const setAside = savings + investment;

  const totalSavings = otherAside.savings + savings;
  const totalInvestment = otherAside.investment + investment;
  const totalLoss = otherAside.loss + loss;
  const portfolio = totalSavings + totalInvestment;

  const lentTotal = useMemo(() => lentTxns.reduce((s, t) => s + t.amount, 0), [lentTxns]);
  const borrowedTotal = useMemo(() => borrowedTxns.reduce((s, t) => s + t.amount, 0), [borrowedTxns]);

  // Income/Expense (and Savings/Investment opened from their Stat tile,
  // scope "month") stay scoped to whichever month is currently selected —
  // filtered straight from the same txns as the rest of the screen, so an
  // edit there shows up everywhere else immediately. All-time Savings/
  // Investment (opened from their top banner tile) use the
  // separately-fetched bucketTxns state instead.
  const monthBucketTxns = useMemo(
    () => (bucket && !isAllTimeBucket(bucket) ? txns.filter((t) => t.type === bucket) : []),
    [txns, bucket, bucketScope]
  );

  // Feeds the main Add form's category <datalist> (and the inline edit
  // field, which may be editing a row of either type) — preset list per
  // type plus anything already used this month, while staying free-text
  // like Savings/Investment's category field and Lent/Borrowed's person
  // field. Keyed by type since the Add form and an edited row can differ.
  const mainKnownCategories = useMemo(() => {
    const byType = { income: [...CATEGORIES.income], expense: [...CATEGORIES.expense] };
    for (const t of txns) {
      if (byType[t.type] && t.category && !byType[t.type].includes(t.category)) byType[t.type].push(t.category);
    }
    byType.income.sort((a, b) => a.localeCompare(b));
    byType.expense.sort((a, b) => a.localeCompare(b));
    return byType;
  }, [txns]);
  const categoryListId = (t) => `main-category-list-${t}`;

  const sym = CURRENCIES[currency];
  const fmt = (n) =>
    `${sym}${n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

  const base = Math.max(income, allocated, 1);
  const pct = (v) => (v / base) * 100;
  const remaining = Math.max(0, income - allocated);
  const overspent = balance < 0;

  const font = { fontFamily: "var(--font-inter), system-ui, sans-serif" };
  const display = { fontFamily: "var(--font-space-grotesk), system-ui, sans-serif", fontVariantNumeric: "tabular-nums" };

  return (
    <div className="min-h-screen bg-stone-100 py-6 px-4 sm:px-6" style={font}>
      <div className="max-w-5xl mx-auto">

        {/* All-time set-aside banner */}
        <div className="bg-teal-900 rounded-2xl p-5 sm:p-6 mb-5 shadow-sm">
          <div className="text-xs font-medium text-teal-300 uppercase tracking-wide mb-1">
            Total set aside · all time
          </div>
          <div className="text-3xl sm:text-4xl font-bold text-white mb-4" style={display}>{fmt(portfolio)}</div>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => openBucket("savings")}
              className="flex items-center gap-2.5 text-left rounded-lg -m-1 p-1 hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/40 transition-colors">
              <div className="w-8 h-8 rounded-lg bg-sky-500/20 flex items-center justify-center flex-shrink-0">
                <PiggyBank size={16} className="text-sky-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-teal-300">Savings</div>
                <div className="text-base font-bold text-white truncate" style={display}>{fmt(totalSavings)}</div>
              </div>
            </button>
            <button onClick={() => openBucket("investment")}
              className="flex items-center gap-2.5 text-left rounded-lg -m-1 p-1 hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/40 transition-colors">
              <div className="w-8 h-8 rounded-lg bg-violet-500/20 flex items-center justify-center flex-shrink-0">
                <TrendingUp size={16} className="text-violet-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-teal-300">Investments</div>
                <div className="text-base font-bold text-white truncate" style={display}>{fmt(totalInvestment)}</div>
              </div>
            </button>
          </div>
        </div>

        {/* All-time financial losses banner */}
        <button onClick={() => openBucket("loss")}
          className="w-full text-left bg-orange-950 rounded-2xl p-5 sm:p-6 mb-5 shadow-sm hover:bg-orange-900 focus:outline-none focus:ring-2 focus:ring-white/40 transition-colors">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-orange-500/20 flex items-center justify-center flex-shrink-0">
              <TrendingDown size={18} className="text-orange-300" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-orange-300 uppercase tracking-wide mb-1">
                Financial losses · all time
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-white truncate" style={display}>{fmt(totalLoss)}</div>
            </div>
          </div>
        </button>

        {/* All-time lent/borrowed banner */}
        <div className="bg-stone-800 rounded-2xl p-5 sm:p-6 mb-5 shadow-sm">
          <div className="text-xs font-medium text-stone-300 uppercase tracking-wide mb-4">
            Lent &amp; borrowed · all time
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button onClick={() => openLedger("lent")}
              className="flex items-center gap-2.5 text-left rounded-lg -m-1 p-1 hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/40 transition-colors">
              <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center flex-shrink-0">
                <HandCoins size={16} className="text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-stone-300">Lent out</div>
                <div className="text-base font-bold text-white truncate" style={display}>{fmt(lentTotal)}</div>
              </div>
            </button>
            <button onClick={() => openLedger("borrowed")}
              className="flex items-center gap-2.5 text-left rounded-lg -m-1 p-1 hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/40 transition-colors">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/20 flex items-center justify-center flex-shrink-0">
                <Banknote size={16} className="text-cyan-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs text-stone-300">Borrowed</div>
                <div className="text-base font-bold text-white truncate" style={display}>{fmt(borrowedTotal)}</div>
              </div>
            </button>
          </div>
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-teal-800 flex items-center justify-center flex-shrink-0">
              <Wallet size={18} className="text-teal-50" />
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-800 tracking-tight truncate" style={display}>Budget Manager</h1>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {user?.email && (
              <span className="hidden sm:inline text-sm text-slate-500 truncate max-w-[160px]">{user.email}</span>
            )}
            <select
              value={currency}
              onChange={(e) => changeCurrency(e.target.value)}
              className="text-sm font-medium text-slate-700 bg-white border border-stone-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-600"
              aria-label="Currency"
            >
              {Object.keys(CURRENCIES).map((c) => (
                <option key={c} value={c}>{CURRENCIES[c]} {c}</option>
              ))}
            </select>
            <button
              onClick={logout}
              aria-label="Log out"
              title="Log out"
              className="w-9 h-9 rounded-lg bg-white border border-stone-300 flex items-center justify-center text-slate-500 hover:bg-stone-50 hover:text-rose-600 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>

        {/* Month navigator */}
        <div className="flex items-center justify-center gap-4 mb-5">
          <button onClick={() => shiftMonth(-1)} aria-label="Previous month"
            className="w-9 h-9 rounded-full bg-white border border-stone-300 flex items-center justify-center text-slate-600 hover:bg-stone-50 focus:outline-none focus:ring-2 focus:ring-teal-600">
            <ChevronLeft size={18} />
          </button>
          <div className="text-lg font-semibold text-slate-800 min-w-[180px] text-center" style={display}>
            {monthLabel(current)}
          </div>
          <button onClick={() => shiftMonth(1)} aria-label="Next month"
            className="w-9 h-9 rounded-full bg-white border border-stone-300 flex items-center justify-center text-slate-600 hover:bg-stone-50 focus:outline-none focus:ring-2 focus:ring-teal-600">
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Balance hero with allocation bar */}
        <div className="bg-white rounded-2xl border border-stone-200 p-6 mb-4 shadow-sm">
          <div className="text-sm font-medium text-slate-500 mb-1">
            {overspent ? "Over budget by" : "Unallocated balance"}
          </div>
          <div className={`text-4xl sm:text-5xl font-bold mb-4 ${overspent ? "text-rose-600" : "text-slate-800"}`} style={display}>
            {overspent ? "−" : ""}{fmt(Math.abs(balance))}
          </div>

          {/* Stacked allocation of income */}
          <div className="h-2.5 rounded-full bg-stone-100 overflow-hidden flex mb-2">
            <div className="h-full bg-rose-500" style={{ width: `${pct(expense)}%` }} />
            <div className="h-full bg-sky-500" style={{ width: `${pct(savings)}%` }} />
            <div className="h-full bg-violet-500" style={{ width: `${pct(investment)}%` }} />
            <div className="h-full bg-orange-500" style={{ width: `${pct(loss)}%` }} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <Legend color="#f43f5e" label="Spent" v={fmt(expense)} />
            <Legend color="#0ea5e9" label="Saved" v={fmt(savings)} />
            <Legend color="#8b5cf6" label="Invested" v={fmt(investment)} />
            <Legend color="#f97316" label="Lost" v={fmt(loss)} />
            {!overspent && income > 0 && <Legend color="#e7e5e4" label="Unallocated" v={fmt(remaining)} />}
          </div>

          {/* Stat tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-5">
            <Stat icon={<ArrowUpRight size={16} />} label="Income" value={fmt(income)} tone="emerald" display={display} onClick={() => openBucket("income")} />
            <Stat icon={<ArrowDownRight size={16} />} label="Spent" value={fmt(expense)} tone="rose" display={display} onClick={() => openBucket("expense")} />
            <Stat icon={<TrendingDown size={16} />} label="Lost" value={fmt(loss)} tone="orange" display={display} onClick={() => openBucket("loss", "month")} />
            <Stat icon={<PiggyBank size={16} />} label="Saved" value={fmt(savings)} tone="sky" display={display} onClick={() => openBucket("savings", "month")} />
            <Stat icon={<TrendingUp size={16} />} label="Invested" value={fmt(investment)} tone="violet" display={display} onClick={() => openBucket("investment", "month")} />
            <Stat icon={<Layers size={16} />} label="Saved + invested" value={fmt(setAside)} tone="teal" display={display} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Left: add + list */}
          <div className="lg:col-span-3 space-y-4">
            {/* Add form */}
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
              <div className="grid grid-cols-2 gap-2 mb-4">
                {MAIN_ADD_TYPES.map((t) => {
                  const active = type === t;
                  const c = TYPE_META[t].color;
                  return (
                    <button key={t} onClick={() => switchType(t)}
                      className={`py-2 rounded-lg text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-1 ${
                        active
                          ? `text-white bg-${c}-600 focus:ring-${c}-600`
                          : "bg-stone-100 text-slate-500 hover:bg-stone-200 focus:ring-stone-400"
                      }`}>
                      {TYPE_META[t].label}
                    </button>
                  );
                })}
              </div>

              <datalist id={categoryListId("income")}>
                {mainKnownCategories.income.map((c) => <option key={c} value={c} />)}
              </datalist>
              <datalist id={categoryListId("expense")}>
                {mainKnownCategories.expense.map((c) => <option key={c} value={c} />)}
              </datalist>

              <div className="grid grid-cols-2 gap-3 mb-3">
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" style={display}>{sym}</span>
                  <input type="number" inputMode="decimal" placeholder="0" value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addTxn()}
                    className="w-full pl-7 pr-3 py-2.5 rounded-lg border border-stone-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600" style={display} />
                </div>
                <input type="text" placeholder="Category" value={category} list={categoryListId(type)}
                  onChange={(e) => setCategory(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addTxn()}
                  className="w-full px-3 py-2.5 rounded-lg border border-stone-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600" />
              </div>

              <div className="grid grid-cols-2 gap-3 mb-4">
                <input type="text" placeholder="Note (optional)" value={note}
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addTxn()}
                  className="w-full px-3 py-2.5 rounded-lg border border-stone-300 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600" />
                <div className="relative">
                  <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                    className="w-full pl-9 pr-2 py-2.5 rounded-lg border border-stone-300 text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600" />
                </div>
              </div>

              <button onClick={addTxn} disabled={!amount || parseFloat(amount) <= 0 || !category.trim()}
                className="w-full py-2.5 rounded-lg bg-teal-800 text-white font-semibold text-sm flex items-center justify-center gap-1.5 hover:bg-teal-900 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-1">
                <Plus size={16} /> Add {TYPE_META[type].label.replace(/s$/, "").toLowerCase()}
              </button>
            </div>

            {/* Transactions */}
            <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
              <div className="px-5 py-3 border-b border-stone-100 text-sm font-semibold text-slate-600">
                Transactions {txns.length > 0 && <span className="text-slate-400 font-normal">· {txns.length}</span>}
              </div>
              {loading ? (
                <div className="p-8 text-center text-sm text-slate-400">Loading…</div>
              ) : txns.length === 0 ? (
                <div className="p-10 text-center">
                  <div className="text-sm text-slate-500 font-medium">Nothing logged for {monthLabel(current)}.</div>
                  <div className="text-xs text-slate-400 mt-1">Add your first entry above to start tracking.</div>
                </div>
              ) : (
                <ul className="divide-y divide-stone-100">
                  {txns.map((t) => {
                    const meta = metaFor(t.type);
                    const isLedger = t.type === "lent" || t.type === "borrowed";
                    // Savings/Investment/Lent/Borrowed are edited through their own
                    // modals (opened from the banner tiles) instead.
                    const isInlineEditable = t.type === "income" || t.type === "expense";

                    if (isInlineEditable && editingTxnId === t.id) {
                      return (
                        <li key={t.id} className="px-5 py-3">
                          <div className="space-y-2">
                            {txnEditError && (
                              <div className="text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">{txnEditError}</div>
                            )}
                            <div className="grid grid-cols-2 gap-2">
                              <input type="number" inputMode="decimal" value={editTxnAmount}
                                onChange={(e) => setEditTxnAmount(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" style={display} />
                              <input type="text" placeholder="Category" value={editTxnCategory} list={categoryListId(t.type)}
                                onChange={(e) => setEditTxnCategory(e.target.value)}
                                className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                            </div>
                            <input type="text" placeholder="Note (optional)" value={editTxnNote}
                              onChange={(e) => setEditTxnNote(e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                            <div className="flex gap-2 items-center">
                              <input type="date" value={editTxnDate}
                                onChange={(e) => setEditTxnDate(e.target.value)}
                                className="flex-1 px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                              <button onClick={() => saveEditTxn(t.id)} disabled={savingTxnEdit} aria-label="Save"
                                className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-600">
                                <Check size={14} />
                              </button>
                              <button onClick={cancelEditTxn} disabled={savingTxnEdit} aria-label="Cancel"
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-stone-100 hover:text-slate-600 focus:outline-none">
                                <X size={14} />
                              </button>
                            </div>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li key={t.id} className="flex items-center gap-3 px-5 py-3 group">
                        <span className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ background: isLedger ? meta.hex : catColor(t.category) }} />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-slate-800 truncate">
                            {isLedger ? t.person : t.category}
                            {t.note && <span className="text-slate-400 font-normal"> · {t.note}</span>}
                          </div>
                          <div className="text-xs text-slate-400">
                            {meta.label.replace(/s$/, "")} · {new Date(t.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                          </div>
                        </div>
                        <div className="text-sm font-semibold" style={{ ...display, color: meta.hex }}>
                          {t.type === "income" || t.type === "borrowed" || t.direction === "out" ? "+" : "−"}{fmt(t.amount)}
                        </div>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                          {isInlineEditable && (
                            <button onClick={() => startEditTxn(t)} aria-label="Edit transaction"
                              className="text-slate-300 hover:text-teal-600 focus:outline-none">
                              <Pencil size={15} />
                            </button>
                          )}
                          <button onClick={() => removeTxn(t.id)} aria-label="Delete transaction"
                            className="text-slate-300 hover:text-rose-500 focus:outline-none">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Right: breakdowns */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
              <div className="text-sm font-semibold text-slate-600 mb-4">Spending by category</div>
              {byCategory.length === 0 ? (
                <div className="text-xs text-slate-400 py-6 text-center">No expenses yet this month.</div>
              ) : (
                <div className="space-y-3">
                  {byCategory.map(({ name, total }) => (
                    <div key={name}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="font-medium text-slate-600">{name}</span>
                        <span className="text-slate-500" style={display}>{fmt(total)}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
                        <div className="h-full rounded-full"
                          style={{ width: `${expense > 0 ? (total / expense) * 100 : 0}%`, background: catColor(name) }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 p-5 shadow-sm">
              <div className="text-sm font-semibold text-slate-600 mb-4">Set aside</div>
              <AsideRow label="Savings" value={fmt(savings)} pct={income > 0 ? (savings / income) * 100 : 0} color="#0ea5e9" display={display} />
              <AsideRow label="Investments" value={fmt(investment)} pct={income > 0 ? (investment / income) * 100 : 0} color="#8b5cf6" display={display} />
              {income > 0 && (
                <div className="text-xs text-slate-400 mt-3">
                  You put aside {Math.round(((savings + investment) / income) * 100)}% of this month's income.
                </div>
              )}
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-slate-400 mt-6">
          Your data is saved automatically and stays private to you.
        </p>
        <p className="text-center text-xs text-slate-400 mt-2">
          <Link href="/privacy" className="hover:text-teal-700 hover:underline">Privacy policy</Link>
          {" · "}
          <Link href="/account/delete" className="hover:text-rose-600 hover:underline">Delete account</Link>
        </p>
      </div>

      {bucket && (
        <BucketModal
          type={bucket}
          total={isAllTimeBucket(bucket) ? { savings: totalSavings, investment: totalInvestment, loss: totalLoss }[bucket] : undefined}
          txns={isAllTimeBucket(bucket) ? bucketTxns : monthBucketTxns}
          loading={isAllTimeBucket(bucket) ? bucketLoading : loading}
          monthLabel={isAllTimeBucket(bucket) ? "all time" : monthLabel(current)}
          onClose={closeBucket}
          onAdd={addBucketEntry}
          onEdit={editBucketEntry}
          onDelete={deleteBucketTxn}
          onEditTotal={isAllTimeBucket(bucket) ? editBucketTotal : undefined}
          fmt={fmt}
          display={display}
        />
      )}

      {ledger && (
        <LedgerModal
          type={ledger}
          txns={ledger === "lent" ? lentTxns : borrowedTxns}
          loading={ledgerLoading}
          monthLabel="all time"
          onClose={closeLedger}
          onAdd={addLedgerEntry}
          onEdit={editLedgerEntry}
          onDelete={deleteLedgerEntry}
          fmt={fmt}
          display={display}
        />
      )}
    </div>
  );
}

function Legend({ color, label, v }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2 h-2 rounded-full" style={{ background: color }} />
      {label} <span className="text-slate-400">{v}</span>
    </span>
  );
}

function Stat({ icon, label, value, tone, display, onClick }) {
  const tones = {
    emerald: "bg-emerald-50 text-emerald-700",
    rose: "bg-rose-50 text-rose-700",
    sky: "bg-sky-50 text-sky-700",
    violet: "bg-violet-50 text-violet-700",
    orange: "bg-orange-50 text-orange-700",
    teal: "bg-teal-50 text-teal-700",
  };
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick}
      className={`flex items-center gap-3 p-3 rounded-xl bg-stone-50 text-left w-full ${
        onClick ? "hover:bg-stone-100 focus:outline-none focus:ring-2 focus:ring-teal-600 transition-colors" : ""
      }`}>
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${tones[tone]}`}>{icon}</div>
      <div className="min-w-0">
        <div className="text-xs text-slate-500">{label}</div>
        <div className="text-base font-bold text-slate-800 truncate" style={display}>{value}</div>
      </div>
    </Tag>
  );
}

function AsideRow({ label, value, pct, color, display }) {
  return (
    <div className="mb-3 last:mb-0">
      <div className="flex justify-between text-xs mb-1">
        <span className="font-medium text-slate-600">{label}</span>
        <span className="text-slate-500" style={display}>{value}</span>
      </div>
      <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: color }} />
      </div>
    </div>
  );
}

// Category sublist for one type (savings, investment, income, or expense),
// opened by clicking its tile. Entries are added, edited, and deleted here —
// the same in-place flow Lent/Borrowed uses. Income/Expense (and Savings/
// Investment opened from their Stat tile) are scoped to whichever month is
// currently selected (monthLabel names it). Savings/Investment opened from
// their top banner tile stay all-time instead, and additionally get an
// "edit total" shortcut for quickly correcting the running total via an
// Adjustment entry — total/onEditTotal are simply omitted otherwise.
function BucketModal({ type, total, txns, loading, monthLabel, onClose, onAdd, onEdit, onDelete, onEditTotal, fmt, display }) {
  const meta = TYPE_META[type];
  const currencyPrefix = fmt(0).replace(/[\d.,]/g, "");
  const categories = CATEGORIES[type];

  const [editingTotal, setEditingTotal] = useState(false);
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);

  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(categories[0]);
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => isoDate(new Date()));
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");

  const [editingId, setEditingId] = useState(null);
  const [editAmount, setEditAmount] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editDate, setEditDate] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  // Feeds the <datalist> so the category field suggests the preset list plus
  // any custom names already used (e.g. "Adjustment"), while staying a
  // free-text input — same idea as Lent/Borrowed's person field.
  const knownCategories = useMemo(
    () => [...new Set([...categories, ...txns.map((t) => t.category).filter(Boolean)])].sort((a, b) => a.localeCompare(b)),
    [txns, categories]
  );
  const categoryListId = `${type}-category-list`;

  // Grouped "category wise" sublist, same idea as Lent/Borrowed's person
  // grouping: each category gets its own section with a running subtotal,
  // entries listed underneath. Subtotals account for direction:"out" entries
  // (downward manual adjustments) so a category's total nets out correctly.
  const groups = useMemo(() => {
    const map = new Map();
    for (const t of txns) {
      const key = t.category || "Other";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(t);
    }
    return Array.from(map.entries())
      .map(([categoryName, entries]) => ({
        category: categoryName,
        entries,
        total: entries.reduce((s, e) => s + (e.direction === "out" ? -e.amount : e.amount), 0),
      }))
      .sort((a, b) => b.total - a.total);
  }, [txns]);

  const fmtSigned = (v) => (v < 0 ? "−" : "") + fmt(Math.abs(v));

  // Income/Expense (opened without a precomputed total) derive their header
  // total straight from the loaded txns — there's no otherAside equivalent
  // tracking them outside the current month.
  const displayTotal = total !== undefined
    ? total
    : txns.reduce((s, t) => s + (t.direction === "out" ? -t.amount : t.amount), 0);

  const startEditTotal = () => {
    setEditValue(String(Math.round(total * 100) / 100));
    setEditingTotal(true);
  };

  const cancelEditTotal = () => setEditingTotal(false);

  const saveEditTotal = async () => {
    const target = parseFloat(editValue);
    if (!Number.isFinite(target) || target < 0) return;
    setSaving(true);
    try {
      await onEditTotal(type, target);
      setEditingTotal(false);
    } catch (e) {
      console.error("Could not adjust total:", e);
    } finally {
      setSaving(false);
    }
  };

  const canAdd = amount && parseFloat(amount) > 0 && category.trim() && date;

  const submitAdd = async () => {
    if (!canAdd) return;
    setAdding(true);
    setAddError("");
    try {
      await onAdd(type, { amount: parseFloat(amount), category: category.trim(), note: note.trim(), date });
      setAmount("");
      setCategory(categories[0]);
      setNote("");
      setDate(isoDate(new Date()));
    } catch (e) {
      setAddError(e.message || "Could not add entry");
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (t) => {
    setEditingId(t.id);
    setEditAmount(String(t.amount));
    setEditCategory(t.category || categories[0]);
    setEditNote(t.note || "");
    setEditDate(t.date);
    setEditError("");
  };

  const cancelEdit = () => setEditingId(null);

  const saveEdit = async (id) => {
    if (!editAmount || parseFloat(editAmount) <= 0 || !editCategory.trim() || !editDate) return;
    setSavingEdit(true);
    setEditError("");
    try {
      await onEdit(type, id, {
        amount: parseFloat(editAmount), category: editCategory.trim(), note: editNote.trim(), date: editDate,
      });
      setEditingId(null);
    } catch (e) {
      setEditError(e.message || "Could not save changes");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${meta.label} history`}
    >
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100 flex-shrink-0 gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-800">{meta.label} · {monthLabel}</div>
            {editingTotal ? (
              <div className="flex items-center gap-2 mt-1">
                <span className="text-slate-400" style={display}>{currencyPrefix}</span>
                <input
                  type="number" inputMode="decimal" autoFocus min="0"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveEditTotal();
                    if (e.key === "Escape") cancelEditTotal();
                  }}
                  className="w-28 px-2 py-1 rounded-lg border border-stone-300 text-slate-800 text-lg font-bold focus:outline-none focus:ring-2 focus:ring-teal-600"
                  style={display}
                />
                <button onClick={saveEditTotal} disabled={saving} aria-label="Save"
                  className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-600">
                  <Check size={14} />
                </button>
                <button onClick={cancelEditTotal} disabled={saving} aria-label="Cancel"
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-stone-100 hover:text-slate-600 focus:outline-none">
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="text-lg font-bold" style={{ ...display, color: meta.hex }}>{fmt(displayTotal)}</div>
                {onEditTotal && (
                  <button onClick={startEditTotal} aria-label="Edit total" title="Edit total"
                    className="w-6 h-6 rounded-md flex items-center justify-center text-slate-300 hover:bg-stone-100 hover:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600">
                    <Pencil size={12} />
                  </button>
                )}
              </div>
            )}
          </div>
          <button onClick={onClose} aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-stone-100 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-teal-600 flex-shrink-0">
            <X size={18} />
          </button>
        </div>

        {/* Feeds both the add and edit category inputs via list={categoryListId} —
            lets them suggest the preset list (plus any custom ones already
            used) while staying free-text. */}
        <datalist id={categoryListId}>
          {knownCategories.map((c) => <option key={c} value={c} />)}
        </datalist>

        {/* Add form */}
        <div className="px-5 py-4 border-b border-stone-100 flex-shrink-0">
          {addError && (
            <div className="mb-2 text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">{addError}</div>
          )}
          <div className="grid grid-cols-2 gap-2 mb-2">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" style={display}>{currencyPrefix}</span>
              <input type="number" inputMode="decimal" placeholder="Amount" value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitAdd()}
                className="w-full pl-7 pr-3 py-2 rounded-lg border border-stone-300 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" style={display} />
            </div>
            <input type="text" placeholder="Category" value={category} list={categoryListId}
              onChange={(e) => setCategory(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitAdd()}
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
          </div>
          <input type="text" placeholder="Note (optional)" value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitAdd()}
            className="w-full mb-2 px-3 py-2 rounded-lg border border-stone-300 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
          <div className="flex gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
            <button onClick={submitAdd} disabled={adding || !canAdd}
              className="px-4 py-2 rounded-lg text-white font-semibold text-sm flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-1"
              style={{ background: meta.hex }}>
              <Plus size={15} /> Add
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading…</div>
          ) : groups.length === 0 ? (
            <div className="p-10 text-center">
              <div className="text-sm text-slate-500 font-medium">No {meta.label.toLowerCase()} logged yet.</div>
            </div>
          ) : (
            groups.map(({ category: categoryName, entries, total: categoryTotal }) => (
              <div key={categoryName}>
                <div className="flex items-center justify-between px-5 py-3 sticky top-0"
                  style={{ background: catColor(categoryName) }}>
                  <span className="text-lg font-bold text-white truncate">{categoryName}</span>
                  <span className="text-lg font-bold text-white flex-shrink-0" style={display}>{fmtSigned(categoryTotal)}</span>
                </div>
                <ul className="divide-y divide-stone-100">
                  {entries.map((t) => (
                    <li key={t.id} className="px-5 py-3 group">
                      {editingId === t.id ? (
                        <div className="space-y-2">
                          {editError && (
                            <div className="text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">{editError}</div>
                          )}
                          <div className="grid grid-cols-2 gap-2">
                            <input type="number" inputMode="decimal" value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" style={display} />
                            <input type="text" placeholder="Category" value={editCategory} list={categoryListId}
                              onChange={(e) => setEditCategory(e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                          </div>
                          <input type="text" placeholder="Note (optional)" value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                          <div className="flex gap-2 items-center">
                            <input type="date" value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="flex-1 px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                            <button onClick={() => saveEdit(t.id)} disabled={savingEdit} aria-label="Save"
                              className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-600">
                              <Check size={14} />
                            </button>
                            <button onClick={cancelEdit} disabled={savingEdit} aria-label="Cancel"
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-stone-100 hover:text-slate-600 focus:outline-none">
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: catColor(t.category) }} />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-slate-800 truncate">
                              {t.note || <span className="text-slate-400 italic">No note</span>}
                            </div>
                            <div className="text-xs text-slate-400">
                              {new Date(t.date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
                            </div>
                          </div>
                          <div className="text-sm font-semibold" style={{ ...display, color: meta.hex }}>
                            {t.direction === "out" ? "+" : "−"}{fmt(t.amount)}
                          </div>
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <button onClick={() => startEdit(t)} aria-label="Edit transaction"
                              className="text-slate-300 hover:text-teal-600 focus:outline-none">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => onDelete(t)} aria-label="Delete transaction"
                              className="text-slate-300 hover:text-rose-500 focus:outline-none">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// All-time list for Lent or Borrowed, opened by clicking its tile in the
// lent/borrowed banner. Same add/edit/delete-in-place flow as BucketModal,
// just amount/person instead of amount/category.
function LedgerModal({ type, txns, loading, monthLabel, onClose, onAdd, onEdit, onDelete, fmt, display }) {
  const meta = LEDGER_META[type];
  const total = txns.reduce((s, t) => s + t.amount, 0);
  const currencyPrefix = fmt(0).replace(/[\d.,]/g, "");

  const [amount, setAmount] = useState("");
  const [person, setPerson] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => isoDate(new Date()));
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState("");

  const [editingId, setEditingId] = useState(null);
  const [editAmount, setEditAmount] = useState("");
  const [editPerson, setEditPerson] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editDate, setEditDate] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");

  // Grouped "person's name wise" list: each unique person gets their own
  // section with a running subtotal, entries listed underneath.
  const groups = useMemo(() => {
    const map = new Map();
    for (const t of txns) {
      const key = t.person || "Unknown";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(t);
    }
    return Array.from(map.entries())
      .map(([personName, entries]) => ({
        person: personName,
        entries,
        total: entries.reduce((s, e) => s + e.amount, 0),
      }))
      .sort((a, b) => b.total - a.total);
  }, [txns]);

  // Feeds the <datalist> so the person field suggests names already used for
  // this bucket, while staying a free-text input for new names.
  const knownPersons = useMemo(
    () => [...new Set(txns.map((t) => t.person).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [txns]
  );
  const personListId = `${type}-person-list`;

  const canAdd = amount && parseFloat(amount) > 0 && person.trim() && date;

  const submitAdd = async () => {
    if (!canAdd) return;
    setAdding(true);
    setAddError("");
    try {
      await onAdd(type, { amount: parseFloat(amount), person: person.trim(), note: note.trim(), date });
      setAmount("");
      setPerson("");
      setNote("");
      setDate(isoDate(new Date()));
    } catch (e) {
      setAddError(e.message || "Could not add entry");
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (t) => {
    setEditingId(t.id);
    setEditAmount(String(t.amount));
    setEditPerson(t.person || "");
    setEditNote(t.note || "");
    setEditDate(t.date);
    setEditError("");
  };

  const cancelEdit = () => setEditingId(null);

  const saveEdit = async (id) => {
    if (!editAmount || parseFloat(editAmount) <= 0 || !editPerson.trim() || !editDate) return;
    setSavingEdit(true);
    setEditError("");
    try {
      await onEdit(type, id, {
        amount: parseFloat(editAmount), person: editPerson.trim(), note: editNote.trim(), date: editDate,
      });
      setEditingId(null);
    } catch (e) {
      setEditError(e.message || "Could not save changes");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${meta.label} history`}
    >
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-100 flex-shrink-0">
          <div>
            <div className="text-sm font-semibold text-slate-800">{meta.label} · {monthLabel}</div>
            <div className="text-lg font-bold" style={{ ...display, color: meta.hex }}>{fmt(total)}</div>
          </div>
          <button onClick={onClose} aria-label="Close"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-stone-100 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-teal-600">
            <X size={18} />
          </button>
        </div>

        {/* Feeds both the add and edit person inputs via list={personListId} —
            lets them suggest names you've already used while staying free-text. */}
        <datalist id={personListId}>
          {knownPersons.map((p) => <option key={p} value={p} />)}
        </datalist>

        {/* Add form */}
        <div className="px-5 py-4 border-b border-stone-100 flex-shrink-0">
          {addError && (
            <div className="mb-2 text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">{addError}</div>
          )}
          <div className="grid grid-cols-2 gap-2 mb-2">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" style={display}>{currencyPrefix}</span>
              <input type="number" inputMode="decimal" placeholder="Amount" value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && submitAdd()}
                className="w-full pl-7 pr-3 py-2 rounded-lg border border-stone-300 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" style={display} />
            </div>
            <input type="text" placeholder="Person's name" value={person} list={personListId}
              onChange={(e) => setPerson(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitAdd()}
              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
          </div>
          <input type="text" placeholder="Note (optional)" value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitAdd()}
            className="w-full mb-2 px-3 py-2 rounded-lg border border-stone-300 text-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
          <div className="flex gap-2">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-stone-300 text-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
            <button onClick={submitAdd} disabled={adding || !canAdd}
              className="px-4 py-2 rounded-lg text-white font-semibold text-sm flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-1"
              style={{ background: meta.hex }}>
              <Plus size={15} /> Add
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading…</div>
          ) : groups.length === 0 ? (
            <div className="p-10 text-center">
              <div className="text-sm text-slate-500 font-medium">No {meta.label.toLowerCase()} logged yet.</div>
            </div>
          ) : (
            groups.map(({ person: personName, entries, total: personTotal }) => (
              <div key={personName}>
                <div className={`flex items-center justify-between px-5 py-3 sticky top-0 ${type === "lent" ? "bg-amber-900" : "bg-cyan-900"}`}>
                  <span className="text-lg font-bold text-white truncate">{personName}</span>
                  <span className="text-lg font-bold text-white flex-shrink-0" style={display}>{fmt(personTotal)}</span>
                </div>
                <ul className="divide-y divide-stone-100">
                  {entries.map((t) => (
                    <li key={t.id} className="px-5 py-3 group">
                      {editingId === t.id ? (
                        <div className="space-y-2">
                          {editError && (
                            <div className="text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">{editError}</div>
                          )}
                          <div className="grid grid-cols-2 gap-2">
                            <input type="number" inputMode="decimal" value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" style={display} />
                            <input type="text" placeholder="Person's name" value={editPerson} list={personListId}
                              onChange={(e) => setEditPerson(e.target.value)}
                              className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                          </div>
                          <input type="text" placeholder="Note (optional)" value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            className="w-full px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                          <div className="flex gap-2 items-center">
                            <input type="date" value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="flex-1 px-2 py-1.5 rounded-lg border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600" />
                            <button onClick={() => saveEdit(t.id)} disabled={savingEdit} aria-label="Save"
                              className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-800 text-white hover:bg-teal-900 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-teal-600">
                              <Check size={14} />
                            </button>
                            <button onClick={cancelEdit} disabled={savingEdit} aria-label="Cancel"
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:bg-stone-100 hover:text-slate-600 focus:outline-none">
                              <X size={14} />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-3">
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: meta.hex }} />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-slate-800 truncate">
                              {t.note || <span className="text-slate-400 italic">No note</span>}
                            </div>
                            <div className="text-xs text-slate-400">
                              {new Date(t.date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}
                            </div>
                          </div>
                          <div className="text-sm font-semibold" style={{ ...display, color: meta.hex }}>{fmt(t.amount)}</div>
                          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                            <button onClick={() => startEdit(t)} aria-label="Edit transaction"
                              className="text-slate-300 hover:text-teal-600 focus:outline-none">
                              <Pencil size={15} />
                            </button>
                            <button onClick={() => onDelete(type, t.id)} aria-label="Delete transaction"
                              className="text-slate-300 hover:text-rose-500 focus:outline-none">
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
