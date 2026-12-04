"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  Plus, Trash2, ChevronLeft, ChevronRight, LogOut, X, Pencil, Check,
  ArrowUpRight, ArrowDownRight, PiggyBank, TrendingUp, TrendingDown, Calendar, HandCoins, Banknote,
  Layers, Sparkles, Search, Download, Target, Utensils, Home, Car, Zap, ShoppingBag, HeartPulse,
  Clapperboard, Briefcase, Laptop, Gift, Tag, Wand2, AlertTriangle, ThumbsUp, Lightbulb, Flame,
  CalendarDays, Keyboard, ShieldCheck, Inbox, Bitcoin, Building2, Landmark, Bot,
  Calculator as CalculatorIcon,
} from "lucide-react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { computeInsights, suggestCategory } from "@/lib/insights";
import { Aurora, Logo, AnimatedNumber, ThemeToggle, Modal, CloseButton, ProgressRing, ToastProvider, useToast } from "./ui";
import { DonutChart, TrendChart } from "./charts";
import { AiQuickAdd, CopilotDrawer, useAiStatus } from "./ai";
import { GoalsCard, RecurringCard } from "./planning";
import Calculator from "./Calculator";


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

function Dashboard() {
  const { user, logout } = useAuth();
  const toast = useToast();
  // Latest viewed month, for callbacks that outlive a render (e.g. toast "Undo").
  const currentRef = useRef(null);
  const [current, setCurrent] = useState(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });
  currentRef.current = current;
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
      toast(`${TYPE_META[type].label.replace(/s$/, "")} of ${fmt(value)} added`);
    } catch (e) {
      console.error("Could not add transaction:", e);
      toast({ tone: "error", message: e.message || "Could not add transaction" });
    }
  };

  const removeTxn = async (id) => {
    const prev = txns;
    const prevLent = lentTxns;
    const prevBorrowed = borrowedTxns;
    const victim = prev.find((t) => t.id === id);
    setTxns(prev.filter((t) => t.id !== id)); // optimistic
    // Keep the all-time lent/borrowed wallets in sync with the main list.
    if (victim?.type === "lent") setLentTxns((l) => l.filter((t) => t.id !== id));
    if (victim?.type === "borrowed") setBorrowedTxns((l) => l.filter((t) => t.id !== id));
    try {
      await api.deleteTransaction(id);
      const undoable = victim && (victim.type === "income" || victim.type === "expense");
      toast({
        tone: "info",
        message: "Transaction deleted",
        action: undoable ? { label: "Undo", onClick: () => restoreTxn(victim) } : undefined,
      });
    } catch (e) {
      console.error("Could not delete transaction:", e);
      setTxns(prev); // roll back on failure
      setLentTxns(prevLent);
      setBorrowedTxns(prevBorrowed);
      toast({ tone: "error", message: "Could not delete transaction" });
    }
  };

  // "Undo" for a deleted income/expense: re-creates it (it gets a new id).
  const restoreTxn = async (t) => {
    try {
      const saved = await api.createTransaction({
        month: t.month, type: t.type, amount: t.amount, category: t.category, note: t.note || "", date: t.date,
      });
      if (saved.month === monthParam(currentRef.current)) {
        setTxns((list) => [saved, ...list].sort((a, b) => b.date.localeCompare(a.date)));
      }
      toast("Transaction restored");
    } catch (e) {
      toast({ tone: "error", message: e.message || "Could not restore transaction" });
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
      toast("Changes saved");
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

  // Entries created outside the forms above (AI quick add, goals, recurring
  // bills): put each one wherever it belongs so every total stays in sync.
  const ingestCreated = (list) => {
    const viewed = monthParam(currentRef.current);
    const byDate = (a, b) => b.date.localeCompare(a.date);
    const here = list.filter((t) => t.month === viewed);
    if (here.length) setTxns((l) => [...here, ...l].sort(byDate));
    for (const t of list) {
      if (t.type === "lent") setLentTxns((l) => [t, ...l].sort(byDate));
      if (t.type === "borrowed") setBorrowedTxns((l) => [t, ...l].sort(byDate));
      if (t.month !== viewed && ASIDE_TYPES.has(t.type)) {
        const signed = t.direction === "out" ? -t.amount : t.amount;
        setOtherAside((prev) => ({ ...prev, [t.type]: prev[t.type] + signed }));
      }
    }
    const elsewhere = list.length - here.length;
    if (elsewhere > 0) toast({ tone: "info", message: `${elsewhere} entr${elsewhere === 1 ? "y was" : "ies were"} saved to another month` });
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

  // ---------- Budget, history, search, shortcuts ----------

  const [budget, setBudget] = useState(0);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { budget: b } = await api.getBudget();
        setBudget(Number(b) || 0);
      } catch { /* older backend without the budget route: no budget */ }
    })();
  }, []);

  const startEditBudget = () => {
    setBudgetInput(budget ? String(budget) : "");
    setEditingBudget(true);
  };

  const saveBudget = async () => {
    const v = budgetInput.trim() === "" ? 0 : parseFloat(budgetInput);
    if (!Number.isFinite(v) || v < 0) return;
    const prev = budget;
    setBudget(v);
    setEditingBudget(false);
    try {
      await api.setBudget(v);
      toast(v > 0 ? `Monthly budget set to ${fmt(v)}` : "Budget removed");
    } catch (e) {
      setBudget(prev);
      toast({ tone: "error", message: e.message || "Could not save budget" });
    }
  };

  // The 5 months before the viewed one: feeds the trend chart, the
  // month-over-month insights, and learned category suggestions.
  const [history, setHistory] = useState([]); // [{ key, txns }], oldest first
  const [historyLoading, setHistoryLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setHistoryLoading(true);
    const keys = [5, 4, 3, 2, 1].map((n) => monthParam(new Date(current.getFullYear(), current.getMonth() - n, 1)));
    Promise.all(keys.map((k) => api.getTransactions(k).catch(() => [])))
      .then((lists) => { if (active) setHistory(keys.map((key, i) => ({ key, txns: lists[i] }))); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [current]);

  const trendMonths = useMemo(() => {
    const label = (key, opts) => {
      const [y, m] = key.split("-").map(Number);
      return new Date(y, m - 1, 1).toLocaleString("default", opts);
    };
    const rows = history.map((h) => ({ key: h.key, ...sumMonth(h.txns) }));
    rows.push({ key: monthParam(current), income, expense, current: true });
    return rows.map((r) => ({ ...r, label: label(r.key, { month: "long", year: "numeric" }), short: label(r.key, { month: "short" }) }));
  }, [history, current, income, expense]);

  const prevMonth = useMemo(() => {
    const last = history[history.length - 1];
    const expected = monthParam(new Date(current.getFullYear(), current.getMonth() - 1, 1));
    return last && last.key === expected ? { ...sumMonth(last.txns), txns: last.txns } : null;
  }, [history, current]);

  const lentPeople = useMemo(() => new Set(lentTxns.map((t) => t.person)).size, [lentTxns]);

  const insights = useMemo(
    () => computeInsights({ current, totals, prev: prevMonth, budget, lentTotal, lentPeople, txns, fmt }),
    // fmt only changes with currency
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, totals, prevMonth, budget, lentTotal, lentPeople, txns, currency]
  );

  // Learned + keyword category suggestion for the note being typed.
  const learnFrom = useMemo(() => [...txns, ...history.flatMap((h) => h.txns)], [txns, history]);
  const suggestion = useMemo(() => {
    const s = suggestCategory(note, type, learnFrom);
    return s && s !== category ? s : null;
  }, [note, type, learnFrom, category]);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const filteredTxns = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = FILTERS.find(([k]) => k === filter)?.[2];
    return txns.filter((t) => {
      if (match && !match.includes(t.type)) return false;
      if (!q) return true;
      return [t.category, t.person, t.note, String(t.amount), metaFor(t.type)?.label]
        .some((v) => v && String(v).toLowerCase().includes(q));
    });
  }, [txns, query, filter]);

  const groupedTxns = useMemo(() => {
    const groups = [];
    for (const t of filteredTxns) {
      const key = (t.date || "").slice(0, 10);
      const last = groups[groups.length - 1];
      if (last && last.date === key) last.items.push(t);
      else groups.push({ date: key, items: [t] });
    }
    return groups;
  }, [filteredTxns]);

  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Date", "Type", "Category / person", "Note", "Amount", "Direction"],
      ...txns.map((t) => [t.date, t.type, t.category || t.person || "", t.note || "", t.amount, t.direction || ""]),
    ];
    const csv = rows.map((r) => r.map(esc).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `budget-${monthParam(current)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${txns.length} transaction${txns.length === 1 ? "" : "s"}`);
  };

  const now = new Date();
  const isCurrentMonth = now.getFullYear() === current.getFullYear() && now.getMonth() === current.getMonth();
  const goToday = () => {
    const d = new Date();
    setCurrent(new Date(d.getFullYear(), d.getMonth(), 1));
  };

  const amountRef = useRef(null);
  const searchRef = useRef(null);

  const [calcOpen, setCalcOpen] = useState(false);
  const applyCalcAmount = (n) => {
    setAmount(String(n));
    setCalcOpen(false);
    setTimeout(() => amountRef.current?.focus(), 0);
  };

  const aiEnabled = useAiStatus();
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotPrompt, setCopilotPrompt] = useState("");
  const askCopilot = (prompt = "") => { setCopilotPrompt(prompt); setCopilotOpen(true); };

  // Keyboard shortcuts (ignored while typing or when a modal is open).
  useEffect(() => {
    const onKey = (e) => {
      if (bucket || ledger || copilotOpen || calcOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") shiftMonth(-1);
      else if (e.key === "ArrowRight") shiftMonth(1);
      else if (e.key === "n" || e.key === "N") { e.preventDefault(); amountRef.current?.focus(); }
      else if (e.key === "/") { e.preventDefault(); searchRef.current?.focus(); }
      else if (e.key === "t" || e.key === "T") goToday();
      else if (e.key === "c" || e.key === "C") { e.preventDefault(); setCalcOpen(true); }
      else if ((e.key === "a" || e.key === "A") && aiEnabled) { e.preventDefault(); setCopilotOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bucket, ledger, copilotOpen, calcOpen, aiEnabled]);

  const hour = now.getHours();
  const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const handle = user?.email ? user.email.split("@")[0].split(/[._\-+\d]/)[0] : "";
  const firstName = handle ? handle.charAt(0).toUpperCase() + handle.slice(1) : "";

  const daysInMonth = new Date(current.getFullYear(), current.getMonth() + 1, 0).getDate();
  const daysLeft = isCurrentMonth ? daysInMonth - now.getDate() + 1 : 0;
  const budgetPct = budget > 0 ? (expense / budget) * 100 : 0;
  const budgetColor = budgetPct >= 100 ? "#f43f5e" : budgetPct >= 80 ? "#f59e0b" : "rgb(var(--brand))";
  const perDayLeft = budget > expense && daysLeft > 0 ? (budget - expense) / daysLeft : 0;

  const fmtA = (n) => fmt(Math.round(n * 100) / 100);
  const lent = totals.lent;

  return (
    <div className="relative min-h-screen font-sans">
      <Aurora />
      {/* Top bar */}
      <header className="sticky top-0 z-30 py-3 bg-canvas/60 backdrop-blur-xl border-b border-line/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <Logo />
            <div className="flex items-center gap-2 flex-shrink-0">
              <select value={currency} onChange={(e) => changeCurrency(e.target.value)} aria-label="Currency"
                className="h-9 text-sm font-medium text-ink bg-surface/70 border border-line rounded-xl px-2 focus:outline-none focus:ring-2 focus:ring-brand/60">
                {Object.keys(CURRENCIES).map((c) => (
                  <option key={c} value={c}>{CURRENCIES[c]} {c}</option>
                ))}
              </select>
              {aiEnabled && (
                <button onClick={() => askCopilot()} title="Ask Budget Copilot (A)"
                  className="ai-pill hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-white">
                  <Sparkles size={15} /> Copilot
                </button>
              )}
              <button onClick={() => setCalcOpen(true)} aria-label="Open calculator" title="Calculator (C)"
                className="btn-ghost hidden sm:inline-flex w-9 h-9">
                <CalculatorIcon size={16} />
              </button>
              <ThemeToggle />
              {user?.email && (
                <div className="hidden md:flex items-center gap-2 pl-3 ml-1 border-l border-line">
                  <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white" style={GRADIENT}>
                    {user.email.charAt(0).toUpperCase()}
                  </div>
                  <span className="text-sm text-muted truncate max-w-[160px]">{user.email}</span>
                </div>
              )}
              <button onClick={logout} aria-label="Log out" title="Log out" className="btn-ghost w-9 h-9 hover:!text-rose-500">
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-10">

        {/* Greeting + month navigation */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 animate-fade-up">
          <div>
            <p className="text-sm text-muted">{greeting}{firstName && `, ${firstName}`}</p>
            <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight text-ink mt-1">
              Your money in{" "}
              <span key={monthParam(current)} className="gradient-text inline-block animate-fade-in">
                {current.toLocaleString("default", { month: "long" })}
              </span>
            </h1>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 rounded-2xl border border-line bg-surface/70 backdrop-blur p-1 shadow-soft">
              <button onClick={() => shiftMonth(-1)} aria-label="Previous month" className="icon-btn w-8 h-8">
                <ChevronLeft size={18} />
              </button>
              <div key={monthParam(current)} className="num text-sm font-semibold text-ink min-w-[132px] text-center animate-fade-in">
                {monthLabel(current)}
              </div>
              <button onClick={() => shiftMonth(1)} aria-label="Next month" className="icon-btn w-8 h-8">
                <ChevronRight size={18} />
              </button>
            </div>
            {!isCurrentMonth && (
              <button onClick={goToday} className="btn-ghost h-10 px-3 text-sm font-medium gap-1.5 animate-pop-in">
                <CalendarDays size={15} /> Today
              </button>
            )}
            <button onClick={exportCsv} disabled={txns.length === 0} title="Download this month as CSV"
              className="btn-ghost h-10 px-3 text-sm font-medium gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed">
              <Download size={15} /> <span className="hidden sm:inline">Export</span>
            </button>
          </div>
        </section>

        {/* Balance hero + budget */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
          <div className="card hero-ring p-6 sm:p-7 lg:col-span-2 animate-fade-up" style={{ "--d": "60ms" }}>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="label mb-2">{overspent ? "Over-allocated by" : "Unallocated balance"}</div>
                <AnimatedNumber value={Math.abs(balance)} format={(n) => (overspent ? "−" : "") + fmtA(n)}
                  className={`num block text-4xl sm:text-6xl font-bold tracking-tight truncate ${overspent ? "text-rose-500" : "text-ink"}`} />
                <div className="text-sm text-muted mt-2">
                  {income > 0 ? (
                    <>of <span className="num text-ink font-medium">{fmt(income)}</span> income · {Math.round(Math.min(100, (allocated / income) * 100))}% allocated</>
                  ) : "Log your income to see where it goes"}
                </div>
              </div>
              <div className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold flex-shrink-0 ${
                overspent ? "bg-rose-500/15 text-rose-600 dark:text-rose-400" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
              }`}>
                {overspent ? <AlertTriangle size={13} /> : <ShieldCheck size={13} />}
                {overspent ? "Overspent" : "Healthy"}
              </div>
            </div>

            <div className="mt-6 h-3 rounded-full bg-raised overflow-hidden flex">
              {[[expense, "#f43f5e"], [savings, "#0ea5e9"], [investment, "#8b5cf6"], [loss, "#f97316"], [lent, "#d97706"]].map(([v, c], i) => (
                <div key={i} className="h-full bar-fill" style={{ width: `${pct(Math.max(0, v))}%`, background: c }} />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3 text-xs text-muted">
              <Legend color="#f43f5e" label="Spent" v={fmt(expense)} />
              <Legend color="#0ea5e9" label="Saved" v={fmt(savings)} />
              <Legend color="#8b5cf6" label="Invested" v={fmt(investment)} />
              <Legend color="#f97316" label="Lost" v={fmt(loss)} />
              {lent > 0 && <Legend color="#d97706" label="Lent" v={fmt(lent)} />}
              {!overspent && income > 0 && <Legend color="rgb(var(--line))" label="Unallocated" v={fmt(remaining)} />}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-6">
              <Stat icon={<ArrowUpRight size={16} />} label="Income" value={income} tone="emerald" fmtA={fmtA} onClick={() => openBucket("income")} />
              <Stat icon={<ArrowDownRight size={16} />} label="Spent" value={expense} tone="rose" fmtA={fmtA} onClick={() => openBucket("expense")} />
              <Stat icon={<TrendingDown size={16} />} label="Lost" value={loss} tone="orange" fmtA={fmtA} onClick={() => openBucket("loss", "month")} />
              <Stat icon={<PiggyBank size={16} />} label="Saved" value={savings} tone="sky" fmtA={fmtA} onClick={() => openBucket("savings", "month")} />
              <Stat icon={<TrendingUp size={16} />} label="Invested" value={investment} tone="violet" fmtA={fmtA} onClick={() => openBucket("investment", "month")} />
              <Stat icon={<Layers size={16} />} label="Saved + invested" value={setAside} tone="teal" fmtA={fmtA} />
            </div>
          </div>

          {/* Monthly budget */}
          <div className="card p-6 flex flex-col animate-fade-up" style={{ "--d": "120ms" }}>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-brand/15 text-brand flex items-center justify-center"><Target size={16} /></div>
                <h2 className="font-display font-semibold text-ink">Monthly budget</h2>
              </div>
              {!editingBudget && budget > 0 && (
                <button onClick={startEditBudget} className="icon-btn w-8 h-8" aria-label="Edit budget"><Pencil size={14} /></button>
              )}
            </div>

            {editingBudget ? (
              <div className="flex-1 flex flex-col justify-center gap-3 animate-fade-in">
                <label htmlFor="budget-input" className="text-sm text-muted">How much do you want to spend each month?</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-faint num">{sym}</span>
                  <input id="budget-input" autoFocus type="number" inputMode="decimal" min="0" placeholder="0" value={budgetInput}
                    onChange={(e) => setBudgetInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") saveBudget(); if (e.key === "Escape") setEditingBudget(false); }}
                    className="field num pl-8 text-lg" />
                </div>
                <div className="flex gap-2">
                  <button onClick={saveBudget} className="btn-primary flex-1">Save</button>
                  <button onClick={() => setEditingBudget(false)} className="btn-ghost px-4 text-sm">Cancel</button>
                </div>
                <p className="text-xs text-faint">Leave empty or 0 to remove it. Applies to every month.</p>
              </div>
            ) : budget > 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-5">
                <ProgressRing pct={budgetPct} size={150} stroke={12} color={budgetColor}>
                  <AnimatedNumber value={Math.round(budgetPct)} format={(n) => `${Math.round(n)}%`} className="num text-3xl font-bold text-ink" />
                  <span className="text-xs text-muted">of {fmt(budget)}</span>
                </ProgressRing>
                <div className="w-full grid grid-cols-2 gap-2 text-center">
                  <div className="rounded-2xl bg-raised/70 py-2.5">
                    <div className="text-[11px] text-muted">{expense > budget ? "Over by" : "Left to spend"}</div>
                    <div className={`num font-semibold ${expense > budget ? "text-rose-500" : "text-ink"}`}>{fmt(Math.abs(budget - expense))}</div>
                  </div>
                  <div className="rounded-2xl bg-raised/70 py-2.5">
                    <div className="text-[11px] text-muted">{isCurrentMonth ? "Per day left" : "Spent"}</div>
                    <div className="num font-semibold text-ink">{isCurrentMonth ? fmt(Math.round(perDayLeft)) : fmt(expense)}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-4">
                <div className="w-14 h-14 rounded-2xl bg-brand/10 text-brand flex items-center justify-center animate-float"><Target size={26} /></div>
                <p className="text-sm text-muted max-w-[230px]">Set a monthly spending limit to track your pace and get early warnings.</p>
                <button onClick={startEditBudget} className="btn-primary"><Plus size={15} /> Set a budget</button>
              </div>
            )}
          </div>
        </section>

        {/* All-time wallets */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="relative overflow-hidden rounded-3xl p-6 text-white shadow-glow md:col-span-2 animate-fade-up"
            style={{ "--d": "180ms", backgroundImage: "linear-gradient(135deg, #0f766e, #3730a3 70%, #6d28d9)" }}>
            <div className="absolute -right-12 -top-12 w-52 h-52 rounded-full bg-white/10 blur-2xl" />
            <Layers size={110} className="absolute right-4 bottom-2 opacity-[0.07]" />
            <div className="relative">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70 mb-1">Total set aside · all time</div>
              <AnimatedNumber value={portfolio} format={fmtA} className="num block text-3xl sm:text-4xl font-bold truncate" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-5">
                <WalletButton onClick={() => openBucket("savings")} icon={<PiggyBank size={16} />} label="Savings"
                  value={<AnimatedNumber value={totalSavings} format={fmtA} />} />
                <WalletButton onClick={() => openBucket("investment")} icon={<TrendingUp size={16} />} label="Investments"
                  value={<AnimatedNumber value={totalInvestment} format={fmtA} />} />
              </div>
            </div>
          </div>

          <button onClick={() => openBucket("loss")}
            className="group relative overflow-hidden rounded-3xl p-6 text-left text-white shadow-lg card-hover animate-fade-up focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            style={{ "--d": "240ms", backgroundImage: "linear-gradient(135deg, #7c2d12, #c2410c 55%, #f97316)" }}>
            <div className="absolute -right-10 -bottom-10 w-40 h-40 rounded-full bg-white/10 blur-2xl" />
            <div className="relative flex flex-col h-full">
              <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center mb-4"><TrendingDown size={18} /></div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70 mb-1">Financial losses · all time</div>
              <AnimatedNumber value={totalLoss} format={fmtA} className="num block text-2xl sm:text-3xl font-bold truncate" />
              <div className="mt-auto pt-4 text-xs text-white/70 flex items-center gap-1">
                View history <ChevronRight size={14} className="transition-transform group-hover:translate-x-1" />
              </div>
            </div>
          </button>

          <div className="relative overflow-hidden rounded-3xl p-6 text-white shadow-lg animate-fade-up"
            style={{ "--d": "300ms", backgroundImage: "linear-gradient(135deg, #0f172a, #334155)" }}>
            <div className="absolute -left-10 -top-10 w-40 h-40 rounded-full bg-amber-400/10 blur-2xl" />
            <div className="relative">
              <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70 mb-3">Lent &amp; borrowed · all time</div>
              <div className="space-y-2.5">
                <WalletButton onClick={() => openLedger("lent")} icon={<HandCoins size={16} className="text-amber-300" />} label="Lent out"
                  value={<AnimatedNumber value={lentTotal} format={fmtA} />} />
                <WalletButton onClick={() => openLedger("borrowed")} icon={<Banknote size={16} className="text-cyan-300" />} label="Borrowed"
                  value={<AnimatedNumber value={borrowedTotal} format={fmtA} />} />
              </div>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Left: add + list */}
          <div className="lg:col-span-3 space-y-4">
            {aiEnabled && <AiQuickAdd fmt={fmt} onCreated={ingestCreated} toast={toast} />}

            <div className="card p-5 sm:p-6 animate-fade-up" style={{ "--d": "200ms" }}>
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-display font-semibold text-ink text-lg">Quick add</h2>
                <span className="hidden sm:flex items-center gap-1.5 text-[11px] text-faint">Press <kbd className="kbd">N</kbd></span>
              </div>

              {/* Segmented income/expense switch with sliding indicator */}
              <div className="relative grid grid-cols-2 p-1 rounded-2xl bg-raised mb-4">
                <div className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl shadow-md transition-all duration-300 ease-out"
                  style={{
                    transform: type === "expense" ? "translateX(100%)" : "translateX(0)",
                    backgroundImage: type === "income" ? "linear-gradient(135deg,#059669,#10b981)" : "linear-gradient(135deg,#e11d48,#fb7185)",
                  }} />
                {MAIN_ADD_TYPES.map((t) => (
                  <button key={t} onClick={() => switchType(t)}
                    className={`relative z-10 py-2 text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 ${
                      type === t ? "text-white" : "text-muted hover:text-ink"
                    }`}>
                    {t === "income" ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />} {TYPE_META[t].label}
                  </button>
                ))}
              </div>

              <datalist id={categoryListId("income")}>
                {mainKnownCategories.income.map((c) => <option key={c} value={c} />)}
              </datalist>
              <datalist id={categoryListId("expense")}>
                {mainKnownCategories.expense.map((c) => <option key={c} value={c} />)}
              </datalist>

              <div className="relative mb-3">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl text-faint num">{sym}</span>
                <input ref={amountRef} type="number" inputMode="decimal" placeholder="0.00" value={amount} aria-label="Amount"
                  onChange={(e) => setAmount(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addTxn()}
                  className="field num pl-11 pr-14 py-3.5 text-2xl font-semibold" />
                <button type="button" onClick={() => setCalcOpen(true)} aria-label="Work out the amount" title="Calculator (C)"
                  className="icon-btn absolute right-2.5 top-1/2 -translate-y-1/2 w-10 h-10">
                  <CalculatorIcon size={18} />
                </button>
              </div>

              {/* One-tap category chips */}
              <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-2 mb-1">
                {CATEGORIES[type].map((c) => {
                  const active = category === c;
                  return (
                    <button key={c} onClick={() => setCategory(c)}
                      className={`chip whitespace-nowrap ${active ? "border-transparent text-white shadow-sm" : "bg-surface/60"}`}
                      style={active ? { background: catColor(c) } : undefined}>
                      <CategoryIcon category={c} type={type} size={13} /> {c}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                <input type="text" placeholder="Note, e.g. Uber to office" value={note} aria-label="Note"
                  onChange={(e) => setNote(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addTxn()}
                  className="field" />
                <input type="text" placeholder="Category" value={category} list={categoryListId(type)} aria-label="Category"
                  onChange={(e) => setCategory(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addTxn()}
                  className="field" />
              </div>

              {suggestion && (
                <button onClick={() => setCategory(suggestion)}
                  className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-brand/10 text-brand px-3 py-1.5 text-xs font-medium hover:bg-brand/20 transition-colors animate-pop-in">
                  <Wand2 size={13} /> Looks like <span className="font-semibold">{suggestion}</span>. Tap to use it
                </button>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="relative">
                  <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" className="field pl-9" />
                </div>
                <button onClick={addTxn} disabled={!amount || parseFloat(amount) <= 0 || !category.trim()} className="btn-primary">
                  <Plus size={16} /> Add {TYPE_META[type].label.replace(/s$/, "").toLowerCase()}
                </button>
              </div>
            </div>

            {/* Transactions */}
            <div className="card overflow-hidden animate-fade-up" style={{ "--d": "260ms" }}>
              <div className="p-5 sm:p-6 pb-3 space-y-3 border-b border-line/70">
                <h2 className="font-display font-semibold text-ink text-lg">
                  Transactions{" "}
                  {txns.length > 0 && (
                    <span className="text-faint font-normal text-sm">
                      · {filteredTxns.length !== txns.length ? `${filteredTxns.length} of ${txns.length}` : txns.length}
                    </span>
                  )}
                </h2>
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint pointer-events-none" />
                  <input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && (setQuery(""), e.currentTarget.blur())}
                    placeholder="Search notes, categories, people…" aria-label="Search transactions"
                    className="field pl-9 pr-10 py-2" />
                  {!query && <kbd className="kbd absolute right-3 top-1/2 -translate-y-1/2 hidden sm:block">/</kbd>}
                </div>
                <div className="flex gap-2 overflow-x-auto -mx-1 px-1 pb-1">
                  {FILTERS.map(([k, l]) => (
                    <button key={k} onClick={() => setFilter(k)} className={`chip whitespace-nowrap ${filter === k ? "chip-active" : ""}`}>{l}</button>
                  ))}
                </div>
              </div>

              {loading ? (
                <div className="p-5 sm:p-6 space-y-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="skeleton w-10 h-10" />
                      <div className="flex-1 space-y-2"><div className="skeleton h-3 w-1/2" /><div className="skeleton h-2.5 w-1/4" /></div>
                      <div className="skeleton h-4 w-16" />
                    </div>
                  ))}
                </div>
              ) : txns.length === 0 ? (
                <div className="p-12 text-center">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-raised text-faint flex items-center justify-center mb-3 animate-float"><Inbox size={24} /></div>
                  <div className="text-sm text-ink font-medium">Nothing logged for {monthLabel(current)}</div>
                  <div className="text-xs text-muted mt-1">Add your first entry above to start tracking.</div>
                </div>
              ) : filteredTxns.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted">
                  No transactions match.{" "}
                  <button onClick={() => { setQuery(""); setFilter("all"); }} className="text-brand font-medium hover:underline">Clear filters</button>
                </div>
              ) : (
                <div className="max-h-[680px] overflow-y-auto">
                  {groupedTxns.map((g) => (
                    <div key={g.date}>
                      <div className="sticky top-0 z-10 px-5 sm:px-6 py-2 text-[11px] font-semibold uppercase tracking-wider text-faint bg-surface/90 backdrop-blur">
                        {dayLabel(g.date)}
                      </div>
                      <ul>
                        {g.items.map((t, i) => {
                          const meta = metaFor(t.type);
                          const isLedger = t.type === "lent" || t.type === "borrowed";
                          // Savings/Investment/Lent/Borrowed are edited through their own
                          // modals (opened from the wallet cards) instead.
                          const isInlineEditable = t.type === "income" || t.type === "expense";

                          if (isInlineEditable && editingTxnId === t.id) {
                            return (
                              <li key={t.id} className="px-5 sm:px-6 py-3 bg-raised/50">
                                <EditEntryForm
                                  amount={editTxnAmount} onAmount={setEditTxnAmount}
                                  second={editTxnCategory} onSecond={setEditTxnCategory} secondPlaceholder="Category" listId={categoryListId(t.type)}
                                  note={editTxnNote} onNote={setEditTxnNote}
                                  date={editTxnDate} onDate={setEditTxnDate}
                                  onSave={() => saveEditTxn(t.id)} onCancel={cancelEditTxn}
                                  saving={savingTxnEdit} error={txnEditError} />
                              </li>
                            );
                          }

                          const positive = t.type === "income" || t.type === "borrowed" || t.direction === "out";
                          return (
                            <li key={t.id} className="group flex items-center gap-3 px-5 sm:px-6 py-3 hover:bg-raised/60 transition-colors animate-fade-up"
                              style={{ "--d": `${Math.min(i, 8) * 30}ms` }}>
                              <CategoryAvatar type={t.type} category={isLedger ? null : t.category} color={isLedger ? meta.hex : catColor(t.category)} />
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-medium text-ink truncate">
                                  {isLedger ? t.person : t.category}
                                  {t.note && <span className="text-muted font-normal"> · {t.note}</span>}
                                </div>
                                <div className="text-xs text-faint">{meta.label.replace(/s$/, "")}</div>
                              </div>
                              <div className="num text-sm font-semibold whitespace-nowrap" style={{ color: meta.hex }}>
                                {positive ? "+" : "−"}{fmt(t.amount)}
                              </div>
                              <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                                {isInlineEditable && (
                                  <button onClick={() => startEditTxn(t)} aria-label="Edit transaction" className="icon-btn w-8 h-8 hover:!text-brand">
                                    <Pencil size={14} />
                                  </button>
                                )}
                                <button onClick={() => removeTxn(t.id)} aria-label="Delete transaction" className="icon-btn w-8 h-8 hover:!text-rose-500">
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: insights + charts */}
          <div className="lg:col-span-2 space-y-4">
            <div className="card p-5 sm:p-6 relative overflow-hidden animate-fade-up" style={{ "--d": "220ms" }}>
              <div className="absolute -top-20 -right-20 w-48 h-48 rounded-full blur-3xl opacity-25" style={GRADIENT} />
              <div className="relative flex items-center gap-2.5 mb-4">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white shadow-glow" style={GRADIENT}><Sparkles size={16} /></div>
                <div className="flex-1 min-w-0">
                  <h2 className="font-display font-semibold text-ink text-lg leading-tight">Smart insights</h2>
                  <p className="text-[11px] text-faint">Worked out from your entries, on this device</p>
                </div>
              </div>
              {loading ? (
                <div className="space-y-2.5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16" />)}</div>
              ) : (
                <ul className="relative space-y-2.5">
                  {insights.map((ins, i) => <InsightRow key={`${monthParam(current)}-${ins.title}`} {...ins} delay={`${i * 70}ms`} />)}
                </ul>
              )}
              {aiEnabled && !loading && (
                <button onClick={() => askCopilot(`Give me a full review of ${monthLabel(current)}: what went well, what to watch, and 3 concrete actions for the rest of the month.`)}
                  className="ai-pill relative mt-4 w-full inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-white">
                  <Bot size={16} /> Get an AI review of {current.toLocaleString("default", { month: "long" })}
                </button>
              )}
            </div>

            <RecurringCard fmt={fmt} sym={sym} month={monthParam(current)} monthName={current.toLocaleString("default", { month: "long" })}
              onTxnCreated={ingestCreated} toast={toast} delay="250ms" />

            <GoalsCard fmt={fmt} sym={sym} month={monthParam(current)} onTxnCreated={ingestCreated} toast={toast} delay="270ms" />

            <div className="card p-5 sm:p-6 animate-fade-up" style={{ "--d": "280ms" }}>
              <h2 className="font-display font-semibold text-ink text-lg mb-4">Spending by category</h2>
              {byCategory.length === 0 ? (
                <div className="text-sm text-muted py-8 text-center">No expenses yet this month.</div>
              ) : (
                <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5">
                  <DonutChart key={monthParam(current)}
                    segments={byCategory.map(({ name, total }) => ({ name, value: total, color: catColor(name) }))}
                    center={(h) => h ? (
                      <>
                        <div className="text-xs text-muted truncate max-w-full">{h.name}</div>
                        <div className="num text-lg font-bold text-ink">{fmt(h.value)}</div>
                        <div className="text-[11px] text-faint">{Math.round((h.value / expense) * 100)}%</div>
                      </>
                    ) : (
                      <>
                        <div className="text-xs text-muted">Spent</div>
                        <AnimatedNumber value={expense} format={fmtA} className="num text-lg font-bold text-ink" />
                        <div className="text-[11px] text-faint">{byCategory.length} categories</div>
                      </>
                    )} />
                  <ul className="flex-1 w-full space-y-3">
                    {byCategory.slice(0, 6).map(({ name, total }) => (
                      <li key={name}>
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                          <span className="flex items-center gap-2 font-medium text-ink min-w-0">
                            <CategoryAvatar type="expense" category={name} color={catColor(name)} size="xs" />
                            <span className="truncate">{name}</span>
                          </span>
                          <span className="num text-muted whitespace-nowrap">{fmt(total)} · {Math.round((total / expense) * 100)}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-raised overflow-hidden">
                          <div className="h-full rounded-full bar-fill" style={{ width: `${(total / expense) * 100}%`, background: catColor(name) }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="card p-5 sm:p-6 animate-fade-up" style={{ "--d": "340ms" }}>
              <h2 className="font-display font-semibold text-ink text-lg mb-3">6-month trend</h2>
              {historyLoading && history.length === 0 ? <div className="skeleton h-[190px]" /> : <TrendChart months={trendMonths} fmt={fmt} />}
            </div>

            <div className="card p-5 sm:p-6 animate-fade-up" style={{ "--d": "400ms" }}>
              <h2 className="font-display font-semibold text-ink text-lg mb-4">Set aside this month</h2>
              <AsideRow label="Savings" value={fmt(savings)} pct={income > 0 ? (savings / income) * 100 : 0} color="#0ea5e9" />
              <AsideRow label="Investments" value={fmt(investment)} pct={income > 0 ? (investment / income) * 100 : 0} color="#8b5cf6" />
              {income > 0 && (
                <div className="text-xs text-muted mt-3">
                  You put aside <span className="font-semibold text-ink">{Math.round(((savings + investment) / income) * 100)}%</span> of this month&apos;s income.
                </div>
              )}
            </div>
          </div>
        </section>

        <footer className="mt-12 text-center space-y-2">
          <p className="text-xs text-faint flex items-center justify-center gap-1.5">
            <ShieldCheck size={13} /> Your data is saved automatically and stays private to you.
          </p>
          <p className="text-xs text-faint">
            <Link href="/privacy" className="hover:text-brand hover:underline">Privacy policy</Link>
            {" · "}
            <Link href="/account/delete" className="hover:text-rose-500 hover:underline">Delete account</Link>
          </p>
          <p className="hidden sm:flex text-[11px] text-faint items-center justify-center gap-1.5">
            <Keyboard size={12} /> <kbd className="kbd">←</kbd><kbd className="kbd">→</kbd> months · <kbd className="kbd">N</kbd> new entry · <kbd className="kbd">/</kbd> search · <kbd className="kbd">T</kbd> this month · <kbd className="kbd">C</kbd> calculator{aiEnabled && <> · <kbd className="kbd">A</kbd> Copilot</>}
          </p>
        </footer>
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
        />
      )}

      {calcOpen && (
        <Calculator initial={parseFloat(amount) > 0 ? amount : ""} fmt={fmt} onUse={applyCalcAmount} onClose={() => setCalcOpen(false)} />
      )}

      {aiEnabled && (
        <>
          <button onClick={() => askCopilot()} aria-label="Open Budget Copilot"
            className={`ai-fab fixed z-30 bottom-5 right-5 w-14 h-14 rounded-2xl flex items-center justify-center text-white transition-all duration-300 ${copilotOpen ? "scale-0 opacity-0" : "scale-100 opacity-100"}`}>
            <Sparkles size={22} />
          </button>
          <CopilotDrawer open={copilotOpen} onClose={() => setCopilotOpen(false)}
            month={monthParam(current)} monthName={monthLabel(current)}
            pendingPrompt={copilotPrompt} onPromptUsed={() => setCopilotPrompt("")} />
        </>
      )}
    </div>
  );
}

export default function BudgetManager() {
  return (
    <ToastProvider>
      <Dashboard />
    </ToastProvider>
  );
}


const GRADIENT = { backgroundImage: "linear-gradient(135deg, rgb(var(--brand)), rgb(var(--brand2)))" };

// [key, label, types matched] for the transaction filter chips.
const FILTERS = [
  ["all", "All", null],
  ["income", "Income", ["income"]],
  ["expense", "Expenses", ["expense"]],
  ["aside", "Saved & invested", ["savings", "investment"]],
  ["other", "Lent · borrowed · lost", ["lent", "borrowed", "loss"]],
];

const CATEGORY_ICONS = {
  Food: Utensils, Rent: Home, Transport: Car, Utilities: Zap, Shopping: ShoppingBag, Health: HeartPulse,
  Entertainment: Clapperboard, Salary: Briefcase, Freelance: Laptop, Gift: Gift,
  "Emergency Fund": ShieldCheck, General: PiggyBank, "Goal Fund": Target,
  Stocks: TrendingUp, "Mutual Funds": Layers, Crypto: Bitcoin, Retirement: Landmark, "Real Estate": Building2,
  "Investment Loss": TrendingDown, "Theft/Fraud": AlertTriangle, "Bad Debt": HandCoins, Depreciation: ArrowDownRight,
};
const TYPE_ICONS = {
  income: ArrowUpRight, expense: Tag, savings: PiggyBank, investment: TrendingUp, loss: TrendingDown, lent: HandCoins, borrowed: Banknote,
};

// Totals for one month's list, used for the trend chart and month-over-month insights.
function sumMonth(list) {
  let income = 0, expense = 0;
  const byCategory = {};
  for (const t of list) {
    if (t.type === "income") income += t.amount;
    if (t.type === "expense") {
      expense += t.amount;
      byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
    }
  }
  return { income, expense, byCategory };
}

// "YYYY-MM-DD" parsed as a local date (new Date("YYYY-MM-DD") is UTC, which
// can show the previous day in western time zones).
const parseDay = (s) => {
  const [y, m, d] = (s || "").slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

const fullDate = (s) => parseDay(s).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

function dayLabel(s) {
  const d = parseDay(s);
  const n = new Date();
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate());
  const diff = Math.round((today - d) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function CategoryIcon({ category, type, size = 16, className }) {
  const Icon = (category && CATEGORY_ICONS[category]) || TYPE_ICONS[type] || Tag;
  return <Icon size={size} className={className} />;
}

function CategoryAvatar({ type, category, color, size = "md" }) {
  const box = { xs: "w-5 h-5 rounded-md", sm: "w-7 h-7 rounded-lg", md: "w-10 h-10 rounded-xl" }[size];
  const icon = { xs: 11, sm: 14, md: 18 }[size];
  return (
    <div className={`${box} flex items-center justify-center flex-shrink-0`} style={{ background: `${color}22`, color }}>
      <CategoryIcon category={category} type={type} size={icon} />
    </div>
  );
}

function Legend({ color, label, v }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2 h-2 rounded-full" style={{ background: color }} />
      {label} <span className="num text-faint">{v}</span>
    </span>
  );
}

function Stat({ icon, label, value, tone, onClick, fmtA }) {
  const tones = {
    emerald: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
    rose: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
    sky: "bg-sky-500/15 text-sky-600 dark:text-sky-400",
    violet: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
    orange: "bg-orange-500/15 text-orange-600 dark:text-orange-400",
    teal: "bg-teal-500/15 text-teal-600 dark:text-teal-400",
  };
  const El = onClick ? "button" : "div";
  return (
    <El onClick={onClick}
      className={`group flex items-center gap-3 p-3 rounded-2xl bg-raised/60 border border-transparent text-left w-full min-w-0 ${
        onClick ? "hover:border-line hover:bg-surface hover:shadow-soft hover:-translate-y-0.5 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/60" : ""
      }`}>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-transform duration-200 group-hover:scale-110 ${tones[tone]}`}>{icon}</div>
      <div className="min-w-0">
        <div className="text-xs text-muted">{label}</div>
        <AnimatedNumber value={value} format={fmtA} className="num block text-base font-bold text-ink truncate" />
      </div>
    </El>
  );
}

function WalletButton({ onClick, icon, label, value }) {
  return (
    <button onClick={onClick}
      className="group w-full flex items-center gap-3 rounded-2xl bg-white/10 hover:bg-white/20 px-3 py-2.5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 min-w-0">
      <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-white/15">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-xs text-white/70">{label}</div>
        <div className="num font-bold truncate">{value}</div>
      </div>
      <ChevronRight size={16} className="text-white/50 transition-transform group-hover:translate-x-0.5 flex-shrink-0" />
    </button>
  );
}

function AsideRow({ label, value, pct, color }) {
  return (
    <div className="mb-3 last:mb-0">
      <div className="flex justify-between text-xs mb-1.5">
        <span className="font-medium text-ink">{label}</span>
        <span className="num text-muted">{value} · {Math.round(pct)}%</span>
      </div>
      <div className="h-2 rounded-full bg-raised overflow-hidden">
        <div className="h-full rounded-full bar-fill" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} />
      </div>
    </div>
  );
}

const INSIGHT_STYLE = {
  bad:  { Icon: Flame,         cls: "bg-rose-500/10 text-rose-600 dark:text-rose-400",          border: "border-rose-500/20" },
  warn: { Icon: AlertTriangle, cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400",       border: "border-amber-500/20" },
  good: { Icon: ThumbsUp,      cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400", border: "border-emerald-500/20" },
  info: { Icon: Lightbulb,     cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400",             border: "border-sky-500/20" },
};

function InsightRow({ tone, title, text, delay }) {
  const { Icon, cls, border } = INSIGHT_STYLE[tone];
  return (
    <li className={`flex gap-3 rounded-2xl border ${border} bg-surface/60 p-3 animate-fade-up`} style={{ "--d": delay }}>
      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${cls}`}><Icon size={15} /></div>
      <div className="min-w-0">
        <div className="text-sm font-semibold text-ink">{title}</div>
        <div className="text-xs text-muted leading-relaxed mt-0.5">{text}</div>
      </div>
    </li>
  );
}

function ErrorNote({ children }) {
  return (
    <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">{children}</div>
  );
}

// Compact inline edit form shared by the main list and both modals.
// `second` is the category (income/expense/buckets) or person (lent/borrowed).
function EditEntryForm({ amount, onAmount, second, onSecond, secondPlaceholder, listId, note, onNote, date, onDate, onSave, onCancel, saving, error }) {
  const onKey = (e) => {
    if (e.key === "Enter") onSave();
    if (e.key === "Escape") onCancel();
  };
  return (
    <div className="space-y-2 animate-fade-in">
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="grid grid-cols-2 gap-2">
        <input type="number" inputMode="decimal" value={amount} autoFocus aria-label="Amount"
          onChange={(e) => onAmount(e.target.value)} onKeyDown={onKey} className="field-sm num" />
        <input type="text" placeholder={secondPlaceholder} value={second} list={listId} aria-label={secondPlaceholder}
          onChange={(e) => onSecond(e.target.value)} onKeyDown={onKey} className="field-sm" />
      </div>
      <input type="text" placeholder="Note (optional)" value={note} aria-label="Note"
        onChange={(e) => onNote(e.target.value)} onKeyDown={onKey} className="field-sm" />
      <div className="flex gap-2 items-center">
        <input type="date" value={date} aria-label="Date" onChange={(e) => onDate(e.target.value)} className="field-sm flex-1" />
        <button onClick={onSave} disabled={saving} aria-label="Save"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-white shadow-glow hover:brightness-110 disabled:opacity-40" style={GRADIENT}>
          <Check size={15} />
        </button>
        <button onClick={onCancel} disabled={saving} aria-label="Cancel" className="icon-btn w-8 h-8">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}

// Add form at the top of the bucket/ledger modals.
function AddEntryForm({ prefix, amount, onAmount, second, onSecond, secondPlaceholder, listId, note, onNote, date, onDate, onSubmit, disabled, color, error }) {
  const onKey = (e) => e.key === "Enter" && onSubmit();
  return (
    <div className="space-y-2">
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="grid grid-cols-2 gap-2">
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-faint num text-sm">{prefix}</span>
          <input type="number" inputMode="decimal" placeholder="Amount" value={amount} aria-label="Amount"
            onChange={(e) => onAmount(e.target.value)} onKeyDown={onKey} className="field num pl-7 py-2" />
        </div>
        <input type="text" placeholder={secondPlaceholder} value={second} list={listId} aria-label={secondPlaceholder}
          onChange={(e) => onSecond(e.target.value)} onKeyDown={onKey} className="field py-2" />
      </div>
      <input type="text" placeholder="Note (optional)" value={note} aria-label="Note"
        onChange={(e) => onNote(e.target.value)} onKeyDown={onKey} className="field py-2" />
      <div className="flex gap-2">
        <input type="date" value={date} aria-label="Date" onChange={(e) => onDate(e.target.value)} className="field py-2 flex-1" />
        <button onClick={onSubmit} disabled={disabled}
          className="inline-flex items-center gap-1.5 px-4 rounded-xl text-white text-sm font-semibold shadow-md hover:brightness-110 active:scale-[0.98] transition disabled:opacity-40 disabled:cursor-not-allowed"
          style={{ background: color }}>
          <Plus size={15} /> Add
        </button>
      </div>
    </div>
  );
}

// One row in a bucket/ledger modal list.
function EntryRow({ color, note, date, amount, onEdit, onDelete }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-ink truncate">{note || <span className="text-faint italic font-normal">No note</span>}</div>
        <div className="text-xs text-faint">{fullDate(date)}</div>
      </div>
      <div className="num text-sm font-semibold whitespace-nowrap" style={{ color }}>{amount}</div>
      <div className="flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <button onClick={onEdit} aria-label="Edit transaction" className="icon-btn w-8 h-8 hover:!text-brand"><Pencil size={14} /></button>
        <button onClick={onDelete} aria-label="Delete transaction" className="icon-btn w-8 h-8 hover:!text-rose-500"><Trash2 size={15} /></button>
      </div>
    </div>
  );
}

// Tinted modal header with an animated total.
function ModalHeader({ color, title, children, onClose }) {
  return (
    <div className="relative px-5 sm:px-6 pt-5 pb-4 flex-shrink-0 overflow-hidden">
      <div className="absolute inset-0 opacity-[0.14]" style={{ background: `linear-gradient(135deg, ${color}, transparent 75%)` }} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="label">{title}</div>
          {children}
        </div>
        <CloseButton onClick={onClose} />
      </div>
    </div>
  );
}

function ModalLoading() {
  return (
    <div className="p-5 space-y-3">
      {[0, 1, 2].map((i) => <div key={i} className="skeleton h-12" />)}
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
function BucketModal({ type, total, txns, loading, monthLabel, onClose, onAdd, onEdit, onDelete, onEditTotal, fmt }) {
  const meta = TYPE_META[type];
  const toast = useToast();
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
      toast("Entry added");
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
    <Modal label={`${meta.label} history`} onClose={onClose}>
      <ModalHeader color={meta.hex} title={`${meta.label} · ${monthLabel}`} onClose={onClose}>
        {editingTotal ? (
          <div className="flex items-center gap-2 mt-2">
            <span className="text-faint num">{currencyPrefix}</span>
            <input type="number" inputMode="decimal" autoFocus min="0" value={editValue} aria-label="New total"
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveEditTotal();
                if (e.key === "Escape") cancelEditTotal();
              }}
              className="field-sm num w-32 text-lg font-bold" />
            <button onClick={saveEditTotal} disabled={saving} aria-label="Save"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-white shadow-glow disabled:opacity-40" style={GRADIENT}>
              <Check size={15} />
            </button>
            <button onClick={cancelEditTotal} disabled={saving} aria-label="Cancel" className="icon-btn w-8 h-8">
              <X size={15} />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 mt-1">
            <AnimatedNumber value={displayTotal} format={(n) => fmtSigned(Math.round(n * 100) / 100)}
              className="num text-3xl font-bold truncate" style={{ color: meta.hex }} />
            {onEditTotal && (
              <button onClick={startEditTotal} aria-label="Edit total" title="Correct the total" className="icon-btn w-7 h-7">
                <Pencil size={13} />
              </button>
            )}
          </div>
        )}
        <div className="text-xs text-muted mt-1">
          {txns.length} {txns.length === 1 ? "entry" : "entries"} · {groups.length} {groups.length === 1 ? "category" : "categories"}
        </div>
      </ModalHeader>

      {/* Feeds both the add and edit category inputs via list={categoryListId} —
          lets them suggest the preset list (plus any custom ones already
          used) while staying free-text. */}
      <datalist id={categoryListId}>
        {knownCategories.map((c) => <option key={c} value={c} />)}
      </datalist>

      <div className="px-5 sm:px-6 py-4 border-y border-line flex-shrink-0 bg-raised/40">
        <AddEntryForm prefix={currencyPrefix}
          amount={amount} onAmount={setAmount}
          second={category} onSecond={setCategory} secondPlaceholder="Category" listId={categoryListId}
          note={note} onNote={setNote} date={date} onDate={setDate}
          onSubmit={submitAdd} disabled={adding || !canAdd} color={meta.hex} error={addError} />
      </div>

      <div className="overflow-y-auto flex-1">
        {loading ? (
          <ModalLoading />
        ) : groups.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">No {meta.label.toLowerCase()} logged yet.</div>
        ) : (
          groups.map(({ category: categoryName, entries, total: categoryTotal }) => (
            <div key={categoryName}>
              <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-6 py-2.5 bg-surface/95 backdrop-blur border-b border-line/60">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CategoryAvatar type={type} category={categoryName} color={catColor(categoryName)} size="sm" />
                  <span className="font-semibold text-ink truncate">{categoryName}</span>
                  <span className="text-xs text-faint">{entries.length}</span>
                </div>
                <span className="num font-bold flex-shrink-0" style={{ color: catColor(categoryName) }}>{fmtSigned(categoryTotal)}</span>
              </div>
              <ul className="divide-y divide-line/60">
                {entries.map((t) => (
                  <li key={t.id} className="px-5 sm:px-6 py-3 group hover:bg-raised/50 transition-colors">
                    {editingId === t.id ? (
                      <EditEntryForm
                        amount={editAmount} onAmount={setEditAmount}
                        second={editCategory} onSecond={setEditCategory} secondPlaceholder="Category" listId={categoryListId}
                        note={editNote} onNote={setEditNote} date={editDate} onDate={setEditDate}
                        onSave={() => saveEdit(t.id)} onCancel={cancelEdit} saving={savingEdit} error={editError} />
                    ) : (
                      <EntryRow color={catColor(t.category)} note={t.note} date={t.date}
                        amount={`${t.direction === "out" ? "+" : "−"}${fmt(t.amount)}`}
                        onEdit={() => startEdit(t)} onDelete={() => onDelete(t)} />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}


// All-time list for Lent or Borrowed, opened by clicking its tile in the
// lent/borrowed banner. Same add/edit/delete-in-place flow as BucketModal,
// just amount/person instead of amount/category.
function LedgerModal({ type, txns, loading, monthLabel, onClose, onAdd, onEdit, onDelete, fmt }) {
  const meta = LEDGER_META[type];
  const toast = useToast();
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
      toast("Entry added");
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
    <Modal label={`${meta.label} history`} onClose={onClose}>
      <ModalHeader color={meta.hex} title={`${meta.label} · ${monthLabel}`} onClose={onClose}>
        <AnimatedNumber value={total} format={(n) => fmt(Math.round(n * 100) / 100)}
          className="num block text-3xl font-bold mt-1 truncate" style={{ color: meta.hex }} />
        <div className="text-xs text-muted mt-1">
          {txns.length} {txns.length === 1 ? "entry" : "entries"} · {groups.length} {groups.length === 1 ? "person" : "people"}
        </div>
      </ModalHeader>

      {/* Feeds both the add and edit person inputs via list={personListId} —
          lets them suggest names you've already used while staying free-text. */}
      <datalist id={personListId}>
        {knownPersons.map((p) => <option key={p} value={p} />)}
      </datalist>

      <div className="px-5 sm:px-6 py-4 border-y border-line flex-shrink-0 bg-raised/40">
        <AddEntryForm prefix={currencyPrefix}
          amount={amount} onAmount={setAmount}
          second={person} onSecond={setPerson} secondPlaceholder="Person's name" listId={personListId}
          note={note} onNote={setNote} date={date} onDate={setDate}
          onSubmit={submitAdd} disabled={adding || !canAdd} color={meta.hex} error={addError} />
      </div>

      <div className="overflow-y-auto flex-1">
        {loading ? (
          <ModalLoading />
        ) : groups.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted">No {meta.label.toLowerCase()} logged yet.</div>
        ) : (
          groups.map(({ person: personName, entries, total: personTotal }) => (
            <div key={personName}>
              <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 sm:px-6 py-2.5 bg-surface/95 backdrop-blur border-b border-line/60">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white flex-shrink-0" style={{ background: meta.hex }}>
                    {personName.charAt(0).toUpperCase()}
                  </div>
                  <span className="font-semibold text-ink truncate">{personName}</span>
                  <span className="text-xs text-faint">{entries.length}</span>
                </div>
                <span className="num font-bold flex-shrink-0" style={{ color: meta.hex }}>{fmt(personTotal)}</span>
              </div>
              <ul className="divide-y divide-line/60">
                {entries.map((t) => (
                  <li key={t.id} className="px-5 sm:px-6 py-3 group hover:bg-raised/50 transition-colors">
                    {editingId === t.id ? (
                      <EditEntryForm
                        amount={editAmount} onAmount={setEditAmount}
                        second={editPerson} onSecond={setEditPerson} secondPlaceholder="Person's name" listId={personListId}
                        note={editNote} onNote={setEditNote} date={editDate} onDate={setEditDate}
                        onSave={() => saveEdit(t.id)} onCancel={cancelEdit} saving={savingEdit} error={editError} />
                    ) : (
                      <EntryRow color={meta.hex} note={t.note} date={t.date} amount={fmt(t.amount)}
                        onEdit={() => startEdit(t)} onDelete={() => onDelete(type, t.id)} />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
