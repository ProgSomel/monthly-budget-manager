"use client";

// AI features powered by Claude through the backend:
//  - AiQuickAdd: type / speak / snap a receipt -> reviewed entries -> saved
//  - CopilotDrawer: a streaming chat assistant that sees your numbers
import { useEffect, useRef, useState } from "react";
import {
  Sparkles, Camera, Mic, Send, Loader2, X, Check, Bot, Square, RotateCcw, ArrowUpRight, ArrowDownRight,
  PiggyBank, TrendingUp, HandCoins, Banknote,
} from "lucide-react";
import { api, streamChat } from "@/lib/api";

const GRADIENT = { backgroundImage: "linear-gradient(135deg, rgb(var(--brand)), rgb(var(--brand2)))" };

export const ENTRY_STYLE = {
  income:     { label: "Income",     hex: "#059669", icon: ArrowUpRight },
  expense:    { label: "Expense",    hex: "#e11d48", icon: ArrowDownRight },
  savings:    { label: "Savings",    hex: "#0284c7", icon: PiggyBank },
  investment: { label: "Investment", hex: "#7c3aed", icon: TrendingUp },
  lent:       { label: "Lent",       hex: "#b45309", icon: HandCoins },
  borrowed:   { label: "Borrowed",   hex: "#0e7490", icon: Banknote },
};

/** Whether the server has AI configured. null while checking. */
export function useAiStatus() {
  const [enabled, setEnabled] = useState(null);
  useEffect(() => {
    api.aiStatus().then((s) => setEnabled(Boolean(s?.enabled))).catch(() => setEnabled(false));
  }, []);
  return enabled;
}

// Downscale a photo to <= 1600px JPEG so uploads stay small and fast.
async function imageToBase64(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Couldn't read that image"));
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { mediaType: "image/jpeg", data: dataUrl.split(",")[1], preview: dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const EXAMPLES = [
  "Lunch 350 and uber 220 yesterday",
  "Got my salary 55000 today",
  "Lent Rafi 2000 for his trip",
  "Put 5000 into savings",
];

export function AiQuickAdd({ fmt, onCreated, toast }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState(null); // parsed entries awaiting confirmation
  const [preview, setPreview] = useState(null); // receipt thumbnail
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const fileRef = useRef(null);
  const recRef = useRef(null);
  const [speechOk, setSpeechOk] = useState(false);
  const [exampleIdx, setExampleIdx] = useState(0);

  useEffect(() => {
    setSpeechOk(typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition));
    const id = setInterval(() => setExampleIdx((i) => (i + 1) % EXAMPLES.length), 3500);
    return () => { clearInterval(id); recRef.current?.abort?.(); };
  }, []);

  const parse = async (body) => {
    setBusy(true);
    setError("");
    try {
      const { transactions } = await api.aiParse({ ...body, today: todayIso() });
      if (!transactions.length) {
        setError("I couldn't find an amount in that. Try something like “coffee 180”.");
        setDrafts(null);
      } else {
        setDrafts(transactions.map((t, i) => ({ ...t, key: `${Date.now()}-${i}` })));
      }
    } catch (e) {
      setError(e.message || "AI request failed");
    } finally {
      setBusy(false);
    }
  };

  const submitText = () => {
    if (!text.trim() || busy) return;
    setPreview(null);
    parse({ text });
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const img = await imageToBase64(file);
      setPreview(img.preview);
      parse({ image: { mediaType: img.mediaType, data: img.data }, text });
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleMic = () => {
    if (listening) { recRef.current?.stop(); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = navigator.language || "en-US";
    rec.interimResults = true;
    rec.onresult = (ev) => setText(Array.from(ev.results).map((r) => r[0].transcript).join(" "));
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const update = (key, fields) => setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...fields } : d)));
  const remove = (key) => setDrafts((list) => { const next = list.filter((d) => d.key !== key); return next.length ? next : null; });

  const saveAll = async () => {
    setSaving(true);
    const created = [];
    const failedKeys = new Set();
    for (const d of drafts) {
      const amount = Number(d.amount);
      if (!(amount > 0)) { failedKeys.add(d.key); continue; }
      const isPerson = d.type === "lent" || d.type === "borrowed";
      try {
        const saved = await api.createTransaction({
          month: d.date.slice(0, 7), type: d.type, amount, date: d.date, note: d.note || "",
          ...(isPerson ? { person: d.person?.trim() || "Someone" } : { category: d.category?.trim() || "Other" }),
        });
        created.push(saved);
      } catch {
        failedKeys.add(d.key);
      }
    }
    setSaving(false);
    if (created.length) onCreated(created);
    const failed = failedKeys.size;
    if (failed) {
      toast({ tone: "error", message: `${failed} entr${failed === 1 ? "y" : "ies"} couldn't be saved. Check the amount and try again.` });
      setDrafts((list) => list.filter((d) => failedKeys.has(d.key)));
    } else {
      toast(`Added ${created.length} entr${created.length === 1 ? "y" : "ies"} with AI`);
      setDrafts(null);
      setText("");
      setPreview(null);
    }
  };

  const total = drafts?.reduce((s, d) => s + (Number(d.amount) || 0), 0) || 0;

  return (
    <div className="card relative overflow-hidden p-5 sm:p-6 animate-fade-up" style={{ "--d": "160ms" }}>
      <div className="absolute -top-24 -left-16 w-56 h-56 rounded-full blur-3xl opacity-20 pointer-events-none" style={GRADIENT} />
      <div className="relative flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white shadow-glow" style={GRADIENT}><Sparkles size={16} /></div>
          <div>
            <h2 className="font-display font-semibold text-ink text-lg leading-tight">Add with AI</h2>
            <p className="text-[11px] text-faint">Type it, say it, or snap a receipt</p>
          </div>
        </div>
        <span className="ai-badge">Claude</span>
      </div>

      <div className={`relative ai-input rounded-2xl ${busy ? "ai-input-busy" : ""}`}>
        <div className="flex items-center gap-1 rounded-2xl bg-surface pl-3 pr-1.5 py-1.5">
          <input value={text} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submitText()}
            placeholder={`e.g. ${EXAMPLES[exampleIdx]}`} aria-label="Describe transactions in plain words"
            className="flex-1 min-w-0 bg-transparent py-2 text-sm text-ink placeholder:text-faint focus:outline-none" />
          {speechOk && (
            <button onClick={toggleMic} aria-label={listening ? "Stop listening" : "Speak"} title="Speak"
              className={`icon-btn w-9 h-9 ${listening ? "!text-rose-500 bg-rose-500/10 animate-pulse" : ""}`}>
              <Mic size={17} />
            </button>
          )}
          <button onClick={() => fileRef.current?.click()} disabled={busy} aria-label="Scan a receipt" title="Scan a receipt"
            className="icon-btn w-9 h-9 disabled:opacity-40">
            <Camera size={17} />
          </button>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFile} className="hidden" />
          <button onClick={submitText} disabled={busy || !text.trim()} aria-label="Parse with AI"
            className="btn-primary h-9 w-9 !p-0 !rounded-xl">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
          </button>
        </div>
      </div>

      {busy && (
        <div className="mt-3 flex items-center gap-2 text-xs text-muted animate-fade-in">
          <span className="ai-dots"><i /><i /><i /></span> {preview ? "Reading your receipt…" : "Understanding…"}
        </div>
      )}
      {error && !busy && <p className="mt-3 text-xs text-rose-500 animate-fade-in">{error}</p>}

      {drafts && !busy && (
        <div className="mt-4 space-y-2 animate-fade-up">
          <div className="flex items-center gap-3">
            {preview && <img src={preview} alt="Receipt" className="w-12 h-12 rounded-xl object-cover border border-line" />}
            <p className="text-xs text-muted flex-1">Check these, edit anything, then save.</p>
          </div>
          {drafts.map((d, i) => {
            const st = ENTRY_STYLE[d.type];
            const Icon = st.icon;
            const isPerson = d.type === "lent" || d.type === "borrowed";
            return (
              <div key={d.key} className="rounded-2xl border border-line bg-surface/70 p-3 animate-pop-in" style={{ animationDelay: `${i * 60}ms` }}>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white flex-shrink-0" style={{ background: st.hex }}><Icon size={16} /></div>
                  <select value={d.type} onChange={(e) => update(d.key, { type: e.target.value })} aria-label="Type"
                    className="field-sm !w-auto text-xs font-semibold" style={{ color: st.hex }}>
                    {Object.entries(ENTRY_STYLE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                  <input type="number" inputMode="decimal" value={d.amount} aria-label="Amount"
                    onChange={(e) => update(d.key, { amount: e.target.value })}
                    className="field-sm num font-semibold flex-1 min-w-0" />
                  <button onClick={() => remove(d.key)} aria-label="Discard entry" className="icon-btn w-8 h-8 hover:!text-rose-500"><X size={15} /></button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2">
                  <input value={isPerson ? d.person : d.category} aria-label={isPerson ? "Person" : "Category"}
                    placeholder={isPerson ? "Person" : "Category"}
                    onChange={(e) => update(d.key, isPerson ? { person: e.target.value } : { category: e.target.value })}
                    className="field-sm" />
                  <input value={d.note} placeholder="Note" aria-label="Note" onChange={(e) => update(d.key, { note: e.target.value })} className="field-sm" />
                  <input type="date" value={d.date} aria-label="Date"
                    onChange={(e) => e.target.value && update(d.key, { date: e.target.value })} className="field-sm" />
                </div>
              </div>
            );
          })}
          <div className="flex items-center gap-2 pt-1">
            <button onClick={saveAll} disabled={saving} className="btn-primary flex-1">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              Save {drafts.length} entr{drafts.length === 1 ? "y" : "ies"}{drafts.length > 1 ? ` · ${fmt(total)}` : ""}
            </button>
            <button onClick={() => { setDrafts(null); setPreview(null); }} className="btn-ghost px-4 h-10 text-sm">Discard</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Copilot chat ---------------- */

const SUGGESTIONS = [
  "Give me a quick review of this month",
  "Where can I cut back?",
  "Am I on track with my budget?",
  "How are my savings goals going?",
  "Compare this month with last month",
  "Who still owes me money?",
];

// Tiny, safe markdown: paragraphs, bullet/numbered lists, **bold**, `code`.
function inline(text, keyBase) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={`${keyBase}-${i}`} className="font-semibold text-ink">{p.slice(2, -2)}</strong>;
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) return <code key={`${keyBase}-${i}`} className="rounded bg-raised px-1 text-[0.9em]">{p.slice(1, -1)}</code>;
    return p;
  });
}

function Markdown({ text }) {
  const blocks = [];
  let list = null;
  text.split("\n").forEach((line, i) => {
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (bullet) {
      if (!list) { list = { ordered: /^\s*\d/.test(line), items: [] }; blocks.push(list); }
      list.items.push(bullet[1]);
      return;
    }
    list = null;
    if (!line.trim()) return;
    blocks.push(heading ? { heading: heading[1] } : { p: line });
    void i;
  });
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => {
        if (b.items) {
          const Tag = b.ordered ? "ol" : "ul";
          return (
            <Tag key={i} className={`${b.ordered ? "list-decimal" : "list-disc"} pl-5 space-y-1 marker:text-faint`}>
              {b.items.map((it, j) => <li key={j}>{inline(it, `${i}-${j}`)}</li>)}
            </Tag>
          );
        }
        if (b.heading) return <p key={i} className="font-semibold text-ink">{inline(b.heading, i)}</p>;
        return <p key={i}>{inline(b.p, i)}</p>;
      })}
    </div>
  );
}

export function CopilotDrawer({ open, onClose, month, monthName, pendingPrompt, onPromptUsed }) {
  const [messages, setMessages] = useState([]); // {role, content}
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    setTimeout(() => inputRef.current?.focus(), 250);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = async (content) => {
    const q = (content ?? input).trim();
    if (!q || streaming) return;
    setInput("");
    setError("");
    const history = [...messages, { role: "user", content: q }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setStreaming(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await streamChat({
        messages: history,
        month,
        signal: ctrl.signal,
        onDelta: (t) => setMessages((list) => {
          const next = list.slice();
          next[next.length - 1] = { role: "assistant", content: next[next.length - 1].content + t };
          return next;
        }),
      });
    } catch (e) {
      if (e.name !== "AbortError") {
        setError(e.message || "Something went wrong");
        // Drop an empty assistant bubble so the user can retry cleanly.
        setMessages((list) => (list[list.length - 1]?.content ? list : list.slice(0, -1)));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  // A prompt sent from elsewhere on the page (e.g. "AI review" button).
  useEffect(() => {
    if (open && pendingPrompt) {
      onPromptUsed();
      send(pendingPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingPrompt]);

  const stop = () => abortRef.current?.abort();
  const reset = () => { stop(); setMessages([]); setError(""); };

  return (
    <>
      <div className={`fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-sm transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0 pointer-events-none"}`}
        onClick={onClose} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-label="Budget Copilot" aria-hidden={!open}
        className={`fixed z-50 top-0 right-0 h-full w-full sm:w-[440px] flex flex-col border-l border-line bg-surface shadow-2xl transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${open ? "translate-x-0" : "translate-x-full"}`}>
        <header className="flex items-center gap-3 px-5 py-4 border-b border-line">
          <div className="relative w-10 h-10 rounded-2xl flex items-center justify-center text-white shadow-glow" style={GRADIENT}>
            <Bot size={19} />
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-surface" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display font-semibold text-ink leading-tight">Budget Copilot</h2>
            <p className="text-[11px] text-faint truncate">Knows your numbers · viewing {monthName}</p>
          </div>
          {messages.length > 0 && (
            <button onClick={reset} className="icon-btn w-9 h-9" aria-label="New chat" title="New chat"><RotateCcw size={16} /></button>
          )}
          <button onClick={onClose} className="icon-btn w-9 h-9" aria-label="Close"><X size={18} /></button>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col justify-center animate-fade-up">
              <div className="w-16 h-16 mx-auto rounded-3xl flex items-center justify-center text-white shadow-glow animate-float mb-4" style={GRADIENT}>
                <Sparkles size={28} />
              </div>
              <h3 className="font-display text-xl font-bold text-ink text-center">Ask me about your money</h3>
              <p className="text-sm text-muted text-center mt-1 mb-6">I read your last 6 months, budget, goals and bills to answer.</p>
              <div className="grid gap-2">
                {SUGGESTIONS.map((s, i) => (
                  <button key={s} onClick={() => send(s)}
                    className="text-left rounded-2xl border border-line bg-raised/40 px-4 py-3 text-sm text-ink hover:border-brand/50 hover:bg-brand/5 transition-colors animate-fade-up"
                    style={{ "--d": `${i * 50}ms` }}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, i) => (
              m.role === "user" ? (
                <div key={i} className="flex justify-end animate-fade-up">
                  <div className="max-w-[85%] rounded-2xl rounded-br-md px-4 py-2.5 text-sm text-white shadow-sm" style={GRADIENT}>{m.content}</div>
                </div>
              ) : (
                <div key={i} className="flex gap-2.5 animate-fade-up">
                  <div className="w-7 h-7 rounded-xl flex-shrink-0 flex items-center justify-center text-white mt-0.5" style={GRADIENT}><Bot size={14} /></div>
                  <div className="min-w-0 max-w-[88%] rounded-2xl rounded-tl-md bg-raised/70 px-4 py-3 text-sm leading-relaxed text-muted">
                    {m.content ? <Markdown text={m.content} /> : <span className="ai-dots"><i /><i /><i /></span>}
                    {streaming && i === messages.length - 1 && m.content && <span className="ai-caret" />}
                  </div>
                </div>
              )
            ))
          )}
          {error && <p className="text-xs text-rose-500 text-center animate-fade-in">{error}</p>}
        </div>

        <div className="p-4 border-t border-line">
          <div className="ai-input rounded-2xl">
            <div className="flex items-end gap-2 rounded-2xl bg-surface p-2">
              <textarea ref={inputRef} value={input} rows={1} onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder="Ask anything about your spending…" aria-label="Message"
                className="flex-1 resize-none max-h-32 bg-transparent px-2 py-2 text-sm text-ink placeholder:text-faint focus:outline-none" />
              {streaming ? (
                <button onClick={stop} className="btn-ghost w-10 h-10 flex-shrink-0" aria-label="Stop"><Square size={14} className="fill-current" /></button>
              ) : (
                <button onClick={() => send()} disabled={!input.trim()} className="btn-primary w-10 h-10 !p-0 flex-shrink-0" aria-label="Send"><Send size={16} /></button>
              )}
            </div>
          </div>
          <p className="text-[10px] text-faint text-center mt-2">AI can make mistakes. It gives general guidance, not financial advice.</p>
        </div>
      </aside>
    </>
  );
}
