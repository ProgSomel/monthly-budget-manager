"use client";

// Savings goals and recurring bills/income cards for the dashboard.
import { useEffect, useState } from "react";
import { Flag, Plus, Trash2, Trophy, Repeat, Check, SkipForward, Loader2, X, CircleCheck, CalendarClock } from "lucide-react";
import { api } from "@/lib/api";
import { ENTRY_STYLE } from "./ai";

const GOAL_COLORS = ["#0d9488", "#6366f1", "#db2777", "#d97706", "#0284c7", "#7c3aed"];

function monthsUntil(deadline) {
  if (!deadline) return null;
  const [y, m] = deadline.split("-").map(Number);
  const now = new Date();
  return (y - now.getFullYear()) * 12 + (m - 1 - now.getMonth()) + 1; // incl. this month
}

const deadlineLabel = (d) => {
  const [y, m] = d.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("default", { month: "short", year: "numeric" });
};

function CardHeader({ icon, title, subtitle, action }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-brand/15 text-brand flex items-center justify-center flex-shrink-0">{icon}</div>
        <div className="min-w-0">
          <h2 className="font-display font-semibold text-ink text-lg leading-tight">{title}</h2>
          {subtitle && <p className="text-[11px] text-faint truncate">{subtitle}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/* ---------------- Goals ---------------- */

export function GoalsCard({ fmt, sym, month, onTxnCreated, toast, delay = "0ms" }) {
  const [goals, setGoals] = useState(null);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [amount, setAmount] = useState("");
  const [logIt, setLogIt] = useState(true);

  useEffect(() => {
    api.getGoals().then(setGoals).catch(() => setGoals([]));
  }, []);

  const create = async () => {
    const t = parseFloat(target);
    if (!name.trim() || !(t > 0)) return;
    setBusy(true);
    try {
      const g = await api.createGoal({ name: name.trim(), target: t, deadline });
      setGoals((list) => [...(list || []), g]);
      setAdding(false); setName(""); setTarget(""); setDeadline("");
      toast(`Goal “${g.name}” created`);
    } catch (e) {
      toast({ tone: "error", message: e.message });
    } finally {
      setBusy(false);
    }
  };

  const contribute = async (g, sign) => {
    const a = parseFloat(amount);
    if (!(a > 0)) return;
    setBusy(true);
    try {
      const shouldLog = sign > 0 && logIt;
      const { goal, transaction } = await api.contributeGoal(g.id, { amount: sign * a, log: shouldLog, month });
      setGoals((list) => list.map((x) => (x.id === goal.id ? goal : x)));
      if (transaction) onTxnCreated([transaction]);
      setAmount(""); setOpenId(null);
      if (goal.saved >= goal.target && g.saved < g.target) toast(`🎉 You reached your “${goal.name}” goal!`);
      else toast(sign > 0 ? `Added ${fmt(a)} to ${goal.name}` : `Took ${fmt(a)} out of ${goal.name}`);
    } catch (e) {
      toast({ tone: "error", message: e.message });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (g) => {
    if (!window.confirm(`Delete the goal “${g.name}”? Logged savings transactions stay.`)) return;
    const prev = goals;
    setGoals((list) => list.filter((x) => x.id !== g.id));
    try { await api.deleteGoal(g.id); }
    catch (e) { setGoals(prev); toast({ tone: "error", message: e.message }); }
  };

  return (
    <div className="card p-5 sm:p-6 animate-fade-up" style={{ "--d": delay }}>
      <CardHeader icon={<Flag size={16} />} title="Savings goals" subtitle="Save towards things that matter"
        action={!adding && (
          <button onClick={() => setAdding(true)} className="btn-ghost h-8 px-2.5 text-xs font-semibold gap-1"><Plus size={14} /> New</button>
        )} />

      {adding && (
        <div className="rounded-2xl border border-line bg-raised/40 p-3 mb-4 space-y-2 animate-pop-in">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Goal name, e.g. New laptop" className="field" aria-label="Goal name" />
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-faint num text-sm">{sym}</span>
              <input type="number" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && create()}
                placeholder="Target" className="field num pl-7" aria-label="Target amount" />
            </div>
            <input type="month" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="field" aria-label="Deadline (optional)" title="Deadline (optional)" />
          </div>
          <div className="flex gap-2">
            <button onClick={create} disabled={busy || !name.trim() || !(parseFloat(target) > 0)} className="btn-primary flex-1">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Create goal
            </button>
            <button onClick={() => setAdding(false)} className="btn-ghost px-3 text-sm">Cancel</button>
          </div>
        </div>
      )}

      {goals === null ? (
        <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="skeleton h-16" />)}</div>
      ) : goals.length === 0 && !adding ? (
        <div className="text-center py-6">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-brand/10 text-brand flex items-center justify-center mb-2 animate-float"><Trophy size={22} /></div>
          <p className="text-sm text-muted">Pick something to save for. We&apos;ll show how much to put aside each month.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {goals.map((g, i) => {
            const color = GOAL_COLORS[i % GOAL_COLORS.length];
            const pct = Math.min(100, (g.saved / g.target) * 100);
            const done = g.saved >= g.target;
            const left = Math.max(0, g.target - g.saved);
            const months = monthsUntil(g.deadline);
            const perMonth = months && months > 0 && !done ? left / months : null;
            const isOpen = openId === g.id;
            return (
              <li key={g.id} className="group rounded-2xl border border-line/70 bg-surface/50 p-3.5 animate-fade-up" style={{ "--d": `${i * 60}ms` }}>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white flex-shrink-0" style={{ background: color }}>
                    {done ? <Trophy size={16} /> : <Flag size={15} />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink truncate">{g.name}</span>
                      <span className="num text-xs font-semibold" style={{ color }}>{Math.floor(pct)}%</span>
                    </div>
                    <div className="text-[11px] text-muted num">{fmt(g.saved)} of {fmt(g.target)}</div>
                  </div>
                </div>
                <div className="mt-2.5 h-2 rounded-full bg-raised overflow-hidden">
                  <div className="h-full rounded-full bar-fill" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${color}, ${color}cc)` }} />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-faint">
                  <span className="truncate">
                    {done ? "Goal reached. Nice work!"
                      : perMonth ? <>Save <span className="num font-semibold text-ink">{fmt(Math.ceil(perMonth))}</span>/mo to hit it by {deadlineLabel(g.deadline)}</>
                      : g.deadline && months <= 0 ? `Deadline passed · ${fmt(left)} to go`
                      : `${fmt(left)} to go`}
                  </span>
                  <span className="flex items-center gap-0.5 flex-shrink-0">
                    <button onClick={() => { setOpenId(isOpen ? null : g.id); setAmount(""); }}
                      className="rounded-lg px-2 py-1 font-semibold text-brand hover:bg-brand/10">{isOpen ? "Close" : "Add money"}</button>
                    <button onClick={() => remove(g)} aria-label={`Delete ${g.name}`} className="icon-btn w-7 h-7 sm:opacity-0 sm:group-hover:opacity-100 hover:!text-rose-500"><Trash2 size={13} /></button>
                  </span>
                </div>
                {isOpen && (
                  <div className="mt-3 pt-3 border-t border-line/70 space-y-2 animate-fade-in">
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-faint num text-sm">{sym}</span>
                        <input autoFocus type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && contribute(g, 1)}
                          placeholder={perMonth ? String(Math.ceil(perMonth)) : "Amount"} className="field num pl-7 py-2" aria-label="Amount" />
                      </div>
                      <button onClick={() => contribute(g, 1)} disabled={busy || !(parseFloat(amount) > 0)} className="btn-primary px-3" aria-label="Add to goal"><Plus size={15} /></button>
                      <button onClick={() => contribute(g, -1)} disabled={busy || !(parseFloat(amount) > 0)} className="btn-ghost px-3 text-xs" title="Withdraw from goal">Withdraw</button>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] text-muted cursor-pointer select-none">
                      <input type="checkbox" checked={logIt} onChange={(e) => setLogIt(e.target.checked)} className="accent-teal-600" />
                      Also log it as savings this month
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Recurring ---------------- */

const RULE_TYPES = ["expense", "income", "savings", "investment"];

export function RecurringCard({ fmt, sym, month, monthName, onTxnCreated, toast, delay = "0ms" }) {
  const [rules, setRules] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ type: "expense", amount: "", category: "", note: "", dayOfMonth: "1" });
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let active = true;
    setRules(null);
    api.getRecurring(month).then((r) => active && setRules(r)).catch(() => active && setRules([]));
    return () => { active = false; };
  }, [month]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const create = async () => {
    const amount = parseFloat(form.amount);
    const day = parseInt(form.dayOfMonth, 10);
    if (!(amount > 0) || !form.category.trim() || !(day >= 1 && day <= 31)) return;
    setBusyId("new");
    try {
      await api.createRecurring({
        type: form.type, amount, category: form.category.trim(), note: form.note.trim(), dayOfMonth: day, startMonth: month,
      });
      setRules(await api.getRecurring(month));
      setAdding(false);
      setForm({ type: "expense", amount: "", category: "", note: "", dayOfMonth: "1" });
      toast("Recurring item added");
    } catch (e) {
      toast({ tone: "error", message: e.message });
    } finally {
      setBusyId(null);
    }
  };

  const act = async (r, action) => {
    setBusyId(r.id);
    try {
      if (action === "post") {
        const { transaction } = await api.postRecurring(r.id, month);
        if (transaction) onTxnCreated([transaction]);
        toast(`${r.category} ${fmt(r.amount)} added`);
      } else {
        await api.skipRecurring(r.id, month);
      }
      setRules((list) => list.map((x) => (x.id === r.id ? { ...x, due: false, handled: true } : x)));
    } catch (e) {
      toast({ tone: "error", message: e.message });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (r) => {
    if (!window.confirm(`Stop the recurring “${r.category}”? Past entries stay.`)) return;
    const prev = rules;
    setRules((list) => list.filter((x) => x.id !== r.id));
    try { await api.deleteRecurring(r.id); }
    catch (e) { setRules(prev); toast({ tone: "error", message: e.message }); }
  };

  const visible = (rules || []).filter((r) => r.active && r.startMonth <= month);
  const due = visible.filter((r) => r.due);
  const dueOut = due.filter((r) => r.type !== "income").reduce((s, r) => s + r.amount, 0);

  return (
    <div className="card p-5 sm:p-6 animate-fade-up" style={{ "--d": delay }}>
      <CardHeader icon={<Repeat size={16} />} title="Bills & recurring"
        subtitle={due.length ? `${due.length} due in ${monthName}${dueOut ? ` · ${fmt(dueOut)} going out` : ""}` : `Rent, salary, subscriptions…`}
        action={!adding && (
          <button onClick={() => setAdding(true)} className="btn-ghost h-8 px-2.5 text-xs font-semibold gap-1"><Plus size={14} /> New</button>
        )} />

      {adding && (
        <div className="rounded-2xl border border-line bg-raised/40 p-3 mb-4 space-y-2 animate-pop-in">
          <div className="flex gap-1.5 overflow-x-auto">
            {RULE_TYPES.map((t) => (
              <button key={t} onClick={() => setForm((f) => ({ ...f, type: t }))}
                className={`chip whitespace-nowrap ${form.type === t ? "border-transparent text-white" : ""}`}
                style={form.type === t ? { background: ENTRY_STYLE[t].hex } : undefined}>{ENTRY_STYLE[t].label}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input autoFocus value={form.category} onChange={set("category")} placeholder="Name, e.g. Rent" className="field" aria-label="Category" />
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-faint num text-sm">{sym}</span>
              <input type="number" inputMode="decimal" value={form.amount} onChange={set("amount")} placeholder="Amount" className="field num pl-7" aria-label="Amount" />
            </div>
            <input value={form.note} onChange={set("note")} placeholder="Note (optional)" className="field" aria-label="Note" />
            <label className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-faint text-xs pointer-events-none">Day</span>
              <input type="number" min="1" max="31" value={form.dayOfMonth} onChange={set("dayOfMonth")}
                onKeyDown={(e) => e.key === "Enter" && create()} className="field num pl-11" aria-label="Day of month" />
            </label>
          </div>
          <div className="flex gap-2">
            <button onClick={create} disabled={busyId === "new" || !(parseFloat(form.amount) > 0) || !form.category.trim()} className="btn-primary flex-1">
              {busyId === "new" ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Add recurring
            </button>
            <button onClick={() => setAdding(false)} className="btn-ghost px-3 text-sm">Cancel</button>
          </div>
        </div>
      )}

      {rules === null ? (
        <div className="space-y-2.5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-12" />)}</div>
      ) : visible.length === 0 && !adding ? (
        <div className="text-center py-6">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-brand/10 text-brand flex items-center justify-center mb-2 animate-float"><CalendarClock size={22} /></div>
          <p className="text-sm text-muted">Add things that repeat every month and log them with one tap.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {visible.map((r, i) => {
            const st = ENTRY_STYLE[r.type];
            const Icon = st.icon;
            const day = Number(r.dueDate?.slice(8, 10));
            const busy = busyId === r.id;
            return (
              <li key={r.id} className={`group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors animate-fade-up ${r.due ? "bg-raised/50" : "opacity-60"}`}
                style={{ "--d": `${i * 40}ms` }}>
                <div className="w-9 h-9 rounded-xl flex flex-col items-center justify-center flex-shrink-0 border border-line bg-surface">
                  <span className="text-[8px] uppercase font-bold leading-none" style={{ color: st.hex }}>Day</span>
                  <span className="num text-sm font-bold text-ink leading-none mt-0.5">{day || r.dayOfMonth}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-ink truncate flex items-center gap-1.5">
                    <Icon size={13} style={{ color: st.hex }} className="flex-shrink-0" /> {r.category}
                    {r.note && <span className="text-muted font-normal truncate">· {r.note}</span>}
                  </div>
                  <div className="num text-xs font-semibold" style={{ color: st.hex }}>{r.type === "income" ? "+" : "−"}{fmt(r.amount)}</div>
                </div>
                {r.due ? (
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button onClick={() => act(r, "skip")} disabled={busy} title="Skip this month" aria-label={`Skip ${r.category} this month`}
                      className="icon-btn w-8 h-8"><SkipForward size={14} /></button>
                    <button onClick={() => act(r, "post")} disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 h-8 text-xs font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-50"
                      style={{ background: st.hex }}>
                      {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Log
                    </button>
                  </div>
                ) : (
                  <span className="flex items-center gap-1 text-[11px] text-faint flex-shrink-0">
                    <CircleCheck size={14} className="text-emerald-500" /> Done
                  </span>
                )}
                <button onClick={() => remove(r)} aria-label={`Delete recurring ${r.category}`}
                  className="icon-btn w-7 h-7 flex-shrink-0 sm:opacity-0 sm:group-hover:opacity-100 hover:!text-rose-500"><X size={13} /></button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
