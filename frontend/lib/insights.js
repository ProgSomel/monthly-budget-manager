// "Smart" layer: rule-based insights and category suggestions computed
// entirely in the browser from the user's own data. Nothing is sent anywhere.

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

/**
 * @param {object} p
 * @param {Date}   p.current     first day of the viewed month
 * @param {object} p.totals      this month's totals (income, expense, savings, investment, loss, balance, byCategory)
 * @param {object|null} p.prev   last month's { income, expense, byCategory: {name: total}, txns } or null when unknown
 * @param {number} p.budget      monthly spending budget, 0 = none
 * @param {number} p.lentTotal   all-time amount lent out
 * @param {number} p.lentPeople  how many distinct people owe money
 * @param {Array}  p.txns        this month's transactions
 * @param {(n:number)=>string} p.fmt
 * @returns {{tone:"good"|"warn"|"bad"|"info", title:string, text:string}[]}
 */
export function computeInsights({ current, totals, prev, budget, lentTotal, lentPeople, txns, fmt }) {
  const out = [];
  const { income, expense, savings, investment, balance, byCategory } = totals;

  if (txns.length === 0) {
    return [{ tone: "info", title: "Fresh month", text: "Log your income first, then expenses as they happen. Insights will show up here as you go." }];
  }

  // Overspending beats everything else.
  if (balance < 0) {
    out.push({ tone: "bad", title: "Over-allocated", text: `You've assigned ${fmt(-balance)} more than you earned this month. Trim a category or log missing income.` });
  }

  if (income === 0 && expense > 0) {
    out.push({ tone: "warn", title: "No income logged", text: "You have spending but no income for this month, so the balance and savings rate can't be worked out yet." });
  }

  // Pace projection: only meaningful for the month we're currently living in.
  const now = new Date();
  const isThisMonth = now.getFullYear() === current.getFullYear() && now.getMonth() === current.getMonth();
  if (isThisMonth && expense > 0) {
    const day = now.getDate();
    const daysInMonth = new Date(current.getFullYear(), current.getMonth() + 1, 0).getDate();
    const projected = (expense / day) * daysInMonth;
    const enoughData = day >= 7;
    if (budget > 0) {
      if (expense >= budget) {
        out.push({ tone: "bad", title: "Budget used up", text: `You've spent ${fmt(expense)}, which is ${pct(expense, budget)}% of your ${fmt(budget)} budget, with ${daysInMonth - day} days to go.` });
      } else if (!enoughData) {
        if (expense / budget >= 0.5) {
          out.push({ tone: "warn", title: `${pct(expense, budget)}% of budget used`, text: `You've already spent ${fmt(expense)} of your ${fmt(budget)} budget on day ${day}. ${fmt(budget - expense)} is left for the rest of the month.` });
        }
      } else if (projected > budget * 1.02) {
        const perDay = (budget - expense) / Math.max(1, daysInMonth - day + 1);
        out.push({ tone: "warn", title: "On pace to overspend", text: `At this rate you'll spend about ${fmt(Math.round(projected))}, which is ${fmt(Math.round(projected - budget))} over budget. Keep to roughly ${fmt(Math.round(perDay))} a day to stay on track.` });
      } else {
        out.push({ tone: "good", title: "On track", text: `Projected month-end spending is ${fmt(Math.round(projected))} of your ${fmt(budget)} budget. Nice pacing.` });
      }
    } else if (enoughData) {
      out.push({ tone: "info", title: "Month-end forecast", text: `You're averaging ${fmt(Math.round(expense / day))} a day, so you're on course for about ${fmt(Math.round(projected))} this month. Set a budget to track it.` });
    }
  }

  // Savings rate.
  if (income > 0) {
    const rate = pct(savings + investment, income);
    if (rate >= 20) {
      out.push({ tone: "good", title: `${rate}% saved`, text: `You're setting aside ${rate}% of income, above the common 20% benchmark. Keep it up.` });
    } else if (balance > 0) {
      const target = Math.round(income * 0.2) - (savings + investment);
      if (target > 0) {
        out.push({ tone: "info", title: `Savings rate ${rate}%`, text: `Moving ${fmt(Math.min(target, balance))} of your unallocated balance into savings would get you to the 20% benchmark.` });
      }
    }
  }

  // Month-over-month change.
  if (prev && prev.expense > 0 && expense > 0) {
    // For the month in progress, compare like with like: last month up to the same day.
    const cutoff = isThisMonth ? now.getDate() : 31;
    const prevSoFar = isThisMonth
      ? (prev.txns || []).filter((t) => t.type === "expense" && Number((t.date || "").slice(8, 10)) <= cutoff).reduce((s, t) => s + t.amount, 0)
      : prev.expense;
    const period = isThisMonth ? `by day ${cutoff} last month` : "last month";
    if (prevSoFar > 0) {
      const change = Math.round(((expense - prevSoFar) / prevSoFar) * 100);
      if (change >= 15) {
        out.push({ tone: "warn", title: `Spending up ${change}%`, text: `You've spent ${fmt(expense)} vs ${fmt(prevSoFar)} ${period}.` });
      } else if (change <= -10) {
        out.push({ tone: "good", title: `Spending down ${-change}%`, text: `You've spent ${fmt(prevSoFar - expense)} less than ${period}.` });
      }
    }

    // Biggest category spike vs last month.
    let spike = null;
    for (const { name, total } of byCategory) {
      const before = prev.byCategory[name] || 0;
      const diff = total - before;
      if (before > 0 && diff / before >= 0.5 && (!spike || diff > spike.diff)) spike = { name, diff, before, total };
    }
    if (spike && spike.diff > expense * 0.05) {
      out.push({ tone: "warn", title: `${spike.name} jumped`, text: `${fmt(spike.total)} this month vs ${fmt(spike.before)} last month (+${pct(spike.diff, spike.before)}%).` });
    }
  }

  // Concentration in one category.
  if (byCategory.length > 1 && expense > 0) {
    const top = byCategory[0];
    const share = pct(top.total, expense);
    if (share >= 40) {
      out.push({ tone: "info", title: `${top.name} leads`, text: `${top.name} makes up ${share}% of this month's spending (${fmt(top.total)}).` });
    }
  }

  if (lentTotal > 0) {
    out.push({ tone: "info", title: "Money owed to you", text: `${fmt(lentTotal)} is lent out across ${lentPeople} ${lentPeople === 1 ? "person" : "people"}. Consider a friendly reminder.` });
  }

  const order = { bad: 0, warn: 1, good: 2, info: 3 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]).slice(0, 5);
}

// Keyword hints for common merchants and words. Lower-case, matched by token prefix.
const KEYWORDS = {
  expense: {
    Food: ["food", "lunch", "dinner", "breakfast", "pizza", "burger", "cafe", "coffee", "restaurant", "grocer", "grocery", "snack", "tea", "kfc", "mcdonald", "foodpanda", "biryani", "meal", "bakery", "fruit", "rice", "meat", "fish", "milk"],
    Rent: ["rent", "landlord", "house", "flat", "apartment", "lease"],
    Transport: ["uber", "pathao", "bus", "taxi", "cab", "fuel", "petrol", "gas", "train", "metro", "rickshaw", "cng", "parking", "toll", "flight", "ticket", "lyft", "diesel"],
    Utilities: ["electric", "electricity", "water", "internet", "wifi", "phone", "mobile", "recharge", "bill", "gas bill", "broadband"],
    Shopping: ["amazon", "daraz", "clothes", "shirt", "shoes", "mall", "shop", "shopping", "dress", "gadget", "laptop", "watch"],
    Health: ["doctor", "medicine", "pharmacy", "hospital", "clinic", "gym", "dental", "health", "test", "medical"],
    Entertainment: ["movie", "cinema", "netflix", "spotify", "game", "concert", "youtube", "subscription", "party", "trip", "travel", "steam"],
  },
  income: {
    Salary: ["salary", "pay", "payroll", "wage", "paycheck", "office"],
    Freelance: ["freelance", "client", "upwork", "fiverr", "project", "contract", "gig", "invoice"],
    Gift: ["gift", "eid", "salami", "birthday", "bonus", "present"],
  },
};

const tokenize = (s) => s.toLowerCase().split(/[^a-z0-9ঀ-৿]+/).filter((w) => w.length >= 3);

/**
 * Suggests a category for a note. Learns first from the user's own history
 * (notes they've categorised before), then falls back to keyword hints.
 * @returns {string|null}
 */
export function suggestCategory(note, type, history) {
  const words = tokenize(note || "");
  if (words.length === 0) return null;

  // 1) Learned: count which category each word has been filed under before.
  const score = {};
  for (const t of history) {
    if (t.type !== type || !t.note || !t.category) continue;
    const seen = new Set(tokenize(t.note));
    for (const w of words) if (seen.has(w)) score[t.category] = (score[t.category] || 0) + 2;
  }

  // 2) Keyword hints.
  const hints = KEYWORDS[type] || {};
  for (const [cat, keys] of Object.entries(hints)) {
    for (const w of words) if (keys.some((k) => w.startsWith(k) || k.startsWith(w) && w.length >= 4)) score[cat] = (score[cat] || 0) + 1;
  }

  const best = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : null;
}
