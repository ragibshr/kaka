"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Pencil,
  Wallet,
  Send,
  TrendingUp,
  FolderKanban,
  FileSpreadsheet,
  Loader2,
  Check,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { bn, money } from "@/lib/data";
import { budgetStatus, monthOf, monthSpend, shiftMonth, type BudgetStatus } from "@/lib/budget";
import { SPEND_CATEGORIES, SPEND_BN, CURRENCIES } from "@/lib/forms";
import { EntryForm, inputCls } from "@/components/entries/entry-form";
import { exportXlsx } from "@/lib/export-xlsx";
import { dayBounds } from "@/lib/time";

const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dubai";
  } catch {
    return "Asia/Dubai";
  }
};

type Totals = Record<string, number>;
type FinRow = {
  type: string;
  amount: number;
  currency: string;
  category: string | null;
  amount_bdt: number | null;
  rate: number | null;
  project_id: string | null;
  occurred_at: string;
  note: string | null;
  counterparty: string | null;
};
interface Project {
  id: string;
  name: string;
  description: string | null;
  budget: number | null;
  currency: string;
  status: "active" | "closed";
}

const add = (t: Totals, cur: string, v: number) => {
  if (Number.isFinite(v)) t[cur] = Math.round(((t[cur] ?? 0) + v) * 100) / 100;
};
const totalsText = (t: Totals) => {
  const p = Object.entries(t).filter(([, v]) => v).map(([c, v]) => money(v, c));
  return p.length ? p.join(" + ") : "০";
};
const monthLabel = (ym: string) =>
  new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("bn-BD", { month: "long", year: "numeric" });

function Card({ title, icon: Icon, children, right }: { title: string; icon: React.ElementType; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <section className="bg-white border border-border rounded-xl p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
          <Icon className="w-5 h-5 text-accent" /> {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export default function MoneyPage() {
  const [ym, setYm] = useState(() => monthOf(tz()));
  const [budgets, setBudgets] = useState<BudgetStatus[] | null>(null);
  const [byCat, setByCat] = useState<Record<string, Totals>>({});
  const [fin, setFin] = useState<FinRow[]>([]);
  const [yearSent, setYearSent] = useState<{ aed: Totals; bdt: number }>({ aed: {}, bdt: 0 });
  const [projects, setProjects] = useState<Project[]>([]);
  const [projSpend, setProjSpend] = useState<Record<string, { month: number; total: number; rows: FinRow[] }>>({});
  const [openProject, setOpenProject] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [exporting, setExporting] = useState(false);

  // budget form
  const [bForm, setBForm] = useState<{ id?: string; category: string; limit: string; currency: string } | null>(null);
  // project form
  const [pForm, setPForm] = useState<{ id?: string; name: string; budget: string; currency: string; description: string } | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const zone = tz();
    const year = ym.slice(0, 4);
    const yStart = dayBounds(zone, new Date(`${year}-01-01T12:00:00Z`)).start;
    const yEnd = dayBounds(zone, new Date(`${Number(year) + 1}-01-01T12:00:00Z`)).start;
    const [b, spend, sentYear, proj, projRows] = await Promise.all([
      budgetStatus(supabase, ym, zone),
      monthSpend(supabase, ym, zone),
      supabase.from("finance_logs").select("amount, currency, amount_bdt").is("deleted_at", null).eq("type", "remittance").gte("occurred_at", yStart).lt("occurred_at", yEnd),
      supabase.from("projects").select("id, name, description, budget, currency, status").is("deleted_at", null).order("created_at"),
      supabase
        .from("finance_logs")
        .select("type, amount, currency, category, amount_bdt, rate, project_id, occurred_at, note, counterparty")
        .is("deleted_at", null)
        .not("project_id", "is", null)
        .order("occurred_at", { ascending: false }),
    ]);
    setBudgets(b);
    setByCat(spend.byCat);
    setFin(spend.finance as FinRow[]);
    const aed: Totals = {};
    let bdt = 0;
    for (const r of sentYear.data ?? []) {
      add(aed, r.currency, Number(r.amount));
      bdt += Number(r.amount_bdt ?? 0);
    }
    setYearSent({ aed, bdt });
    setProjects((proj.data ?? []) as Project[]);
    const { from, to } = { from: dayBounds(zone, new Date(`${ym}-01T12:00:00Z`)).start, to: dayBounds(zone, new Date(`${shiftMonth(ym, 1)}-01T12:00:00Z`)).start };
    const ps: Record<string, { month: number; total: number; rows: FinRow[] }> = {};
    for (const r of (projRows.data ?? []) as FinRow[]) {
      const p = (ps[r.project_id!] ??= { month: 0, total: 0, rows: [] });
      p.total += Number(r.amount);
      if (r.occurred_at >= from && r.occurred_at < to) p.month += Number(r.amount);
      p.rows.push(r);
    }
    setProjSpend(ps);
  }, [ym]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = useMemo(() => {
    const spent: Totals = {}, income: Totals = {}, sentAed: Totals = {};
    let sentBdt = 0;
    for (const m of Object.values(byCat)) for (const [c, v] of Object.entries(m)) add(spent, c, v);
    for (const r of fin) {
      if (r.type === "income") add(income, r.currency, Number(r.amount));
      if (r.type === "remittance") {
        add(sentAed, r.currency, Number(r.amount));
        sentBdt += Number(r.amount_bdt ?? 0);
      }
    }
    return { spent, income, sentAed, sentBdt: Math.round(sentBdt) };
  }, [byCat, fin]);

  const remittances = fin.filter((r) => r.type === "remittance");
  const budgetCats = new Set((budgets ?? []).map((b) => b.category));
  const unbudgeted = Object.entries(byCat).filter(([c]) => !budgetCats.has(c));

  const saveBudget = async () => {
    if (!bForm) return;
    const limit = Number(bForm.limit);
    if (!(limit > 0)) return alert("সঠিক সীমা লেখো");
    const supabase = createClient();
    const row = { category: bForm.category, monthly_limit: limit, currency: bForm.currency, deleted_at: null };
    const { error } = bForm.id
      ? await supabase.from("budgets").update(row).eq("id", bForm.id)
      : await supabase.from("budgets").upsert(row, { onConflict: "user_id,category" });
    if (error) return alert("সেভ হয়নি: " + error.message);
    setBForm(null);
    void load();
  };

  const deleteBudget = async (b: BudgetStatus) => {
    if (!confirm(`${b.label} বাজেট মুছে ফেলবে?`)) return;
    await createClient().from("budgets").delete().eq("id", b.id);
    void load();
  };

  const saveProject = async () => {
    if (!pForm?.name.trim()) return;
    const supabase = createClient();
    const row = {
      name: pForm.name.trim(),
      budget: pForm.budget ? Number(pForm.budget) : null,
      currency: pForm.currency,
      description: pForm.description.trim() || null,
    };
    const { error } = pForm.id ? await supabase.from("projects").update(row).eq("id", pForm.id) : await supabase.from("projects").insert(row);
    if (error) return alert("সেভ হয়নি: " + error.message);
    setPForm(null);
    void load();
  };

  const toggleProjectStatus = async (p: Project) => {
    await createClient()
      .from("projects")
      .update({ status: p.status === "active" ? "closed" : "active" })
      .eq("id", p.id);
    void load();
  };

  const doExport = async () => {
    setExporting(true);
    try {
      await exportXlsx(createClient());
    } catch {
      alert("Excel বানানো গেল না, আবার চেষ্টা করো।");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-background pb-24 md:pb-8">
      <header className="px-4 md:px-8 py-4 border-b border-border bg-white/95 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-foreground">টাকা-পয়সা</h1>
            <p className="text-xs md:text-sm text-muted">বাজেট, দেশে পাঠানো আর প্রজেক্টের হিসাব</p>
          </div>
          <button
            onClick={() => setAdding(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-accent text-white text-xs md:text-sm font-medium rounded-xl !min-h-0"
          >
            <Plus className="w-4 h-4" /> নতুন
          </button>
        </div>
        <div className="max-w-3xl mx-auto flex items-center justify-center gap-3 pt-3">
          <button onClick={() => setYm(shiftMonth(ym, -1))} className="p-1.5 rounded-lg border border-border !min-h-0 !min-w-0" aria-label="আগের মাস">
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold w-36 text-center">{monthLabel(ym)}</span>
          <button
            onClick={() => setYm(shiftMonth(ym, 1))}
            disabled={ym >= monthOf(tz())}
            className="p-1.5 rounded-lg border border-border disabled:opacity-40 !min-h-0 !min-w-0"
            aria-label="পরের মাস"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-4">
        {/* Summary */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: "খরচ", value: totalsText(summary.spent), tone: "text-danger" },
            { label: "আয়", value: totalsText(summary.income), tone: "text-success" },
            {
              label: "দেশে পাঠানো",
              value: `${totalsText(summary.sentAed)}${summary.sentBdt ? ` (${money(summary.sentBdt, "BDT")})` : ""}`,
              tone: "text-accent",
            },
          ].map((c) => (
            <div key={c.label} className="bg-white border border-border rounded-xl p-3 shadow-sm">
              <p className="text-[11px] text-muted">{c.label}</p>
              <p className={cn("text-sm font-bold leading-snug", c.tone)}>{c.value}</p>
            </div>
          ))}
        </div>

        {/* Budgets */}
        <Card
          title="মাসিক বাজেট"
          icon={Wallet}
          right={
            !bForm && (
              <button
                onClick={() => setBForm({ category: "food", limit: "", currency: "AED" })}
                className="text-xs text-accent font-medium inline-flex items-center gap-1 !min-h-0"
              >
                <Plus className="w-3.5 h-3.5" /> বাজেট যোগ
              </button>
            )
          }
        >
          {bForm && (
            <div className="bg-surface rounded-lg p-3 space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={bForm.category}
                  disabled={!!bForm.id}
                  onChange={(e) => setBForm({ ...bForm, category: e.target.value })}
                  className={cn(inputCls, "col-span-3 sm:col-span-1")}
                >
                  {SPEND_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  inputMode="decimal"
                  placeholder="মাসিক সীমা"
                  value={bForm.limit}
                  onChange={(e) => setBForm({ ...bForm, limit: e.target.value })}
                  className={cn(inputCls, "col-span-2 sm:col-span-1")}
                />
                <select value={bForm.currency} onChange={(e) => setBForm({ ...bForm, currency: e.target.value })} className={inputCls}>
                  {CURRENCIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.value}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <button onClick={saveBudget} className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium !min-h-0">
                  সেভ
                </button>
                <button onClick={() => setBForm(null)} className="px-3 py-1.5 rounded-lg border border-border text-xs !min-h-0">
                  বাতিল
                </button>
              </div>
            </div>
          )}
          {budgets === null ? (
            <p className="text-sm text-muted">লোড হচ্ছে...</p>
          ) : budgets.length === 0 ? (
            <p className="text-sm text-muted">কোনো বাজেট নেই। খাত অনুযায়ী মাসিক সীমা দাও — ৮০% আর ১০০% হলে Adriana জানাবে।</p>
          ) : (
            <ul className="space-y-3">
              {budgets.map((b) => (
                <li key={b.id} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{b.label}</span>
                    <span className="flex items-center gap-1">
                      <span className={cn("text-xs", b.pct >= 100 ? "text-danger font-semibold" : b.pct >= 80 ? "text-amber-700 font-semibold" : "text-muted")}>
                        {money(b.spent, b.currency)} / {money(b.monthly_limit, b.currency)}
                      </span>
                      <button
                        onClick={() => setBForm({ id: b.id, category: b.category, limit: String(b.monthly_limit), currency: b.currency })}
                        className="p-1 text-muted !min-h-0 !min-w-0"
                        aria-label="এডিট"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => deleteBudget(b)} className="p-1 text-muted hover:text-danger !min-h-0 !min-w-0" aria-label="মুছো">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-surface-2 overflow-hidden">
                    <div
                      className={cn("h-full rounded-full", b.pct >= 100 ? "bg-red-600" : b.pct >= 80 ? "bg-amber-500" : "bg-emerald-500")}
                      style={{ width: `${Math.min(100, b.pct)}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-muted">
                    {bn(b.pct)}% খরচ হয়েছে
                    {b.pct < 100 ? ` · বাকি ${money(Math.round((b.monthly_limit - b.spent) * 100) / 100, b.currency)}` : " · সীমা পেরিয়েছে"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {unbudgeted.length > 0 && (
            <div className="pt-2 border-t border-border">
              <p className="text-xs text-muted mb-1">বাজেট ছাড়া খাতে খরচ:</p>
              <p className="text-xs text-foreground">
                {unbudgeted.map(([c, t]) => `${SPEND_BN[c] ?? c}: ${totalsText(t)}`).join(" · ")}
              </p>
            </div>
          )}
        </Card>

        {/* Remittance */}
        <Card title="দেশে পাঠানো" icon={Send}>
          {remittances.length === 0 ? (
            <p className="text-sm text-muted">এই মাসে কিছু পাঠানো হয়নি। চ্যাটে বলো: &quot;আজ দেশে ১০০০ দিরহাম পাঠালাম, রেট ৩৩.২&quot;</p>
          ) : (
            <ul className="divide-y divide-border">
              {remittances.map((r, i) => (
                <li key={i} className="py-2 flex items-center justify-between text-sm">
                  <span>
                    {new Date(r.occurred_at).toLocaleDateString("bn-BD", { day: "numeric", month: "short" })}
                    {r.counterparty ? ` · ${r.counterparty}` : ""}
                  </span>
                  <span className="text-right">
                    <strong>{money(r.amount, r.currency)}</strong>
                    {r.amount_bdt ? <span className="block text-xs text-muted">{money(r.amount_bdt, "BDT")}{r.rate ? ` · রেট ${bn(r.rate)}` : ""}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted border-t border-border pt-2">
            {bn(ym.slice(0, 4))} সালে মোট: <strong className="text-foreground">{totalsText(yearSent.aed)}</strong>
            {yearSent.bdt ? ` (${money(Math.round(yearSent.bdt), "BDT")})` : ""}
          </p>
        </Card>

        {/* Projects */}
        <Card
          title="প্রজেক্ট"
          icon={FolderKanban}
          right={
            !pForm && (
              <button
                onClick={() => setPForm({ name: "", budget: "", currency: "AED", description: "" })}
                className="text-xs text-accent font-medium inline-flex items-center gap-1 !min-h-0"
              >
                <Plus className="w-3.5 h-3.5" /> প্রজেক্ট যোগ
              </button>
            )
          }
        >
          {pForm && (
            <div className="bg-surface rounded-lg p-3 space-y-2">
              <input placeholder="নাম (যেমন: বাড়ির কাজ)" value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} className={inputCls} />
              <div className="grid grid-cols-3 gap-2">
                <input
                  inputMode="decimal"
                  placeholder="মোট বাজেট (ঐচ্ছিক)"
                  value={pForm.budget}
                  onChange={(e) => setPForm({ ...pForm, budget: e.target.value })}
                  className={cn(inputCls, "col-span-2")}
                />
                <select value={pForm.currency} onChange={(e) => setPForm({ ...pForm, currency: e.target.value })} className={inputCls}>
                  {CURRENCIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.value}
                    </option>
                  ))}
                </select>
              </div>
              <input placeholder="বিবরণ (ঐচ্ছিক)" value={pForm.description} onChange={(e) => setPForm({ ...pForm, description: e.target.value })} className={inputCls} />
              <div className="flex gap-2">
                <button onClick={saveProject} className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-medium !min-h-0">
                  সেভ
                </button>
                <button onClick={() => setPForm(null)} className="px-3 py-1.5 rounded-lg border border-border text-xs !min-h-0">
                  বাতিল
                </button>
              </div>
            </div>
          )}
          {projects.length === 0 ? (
            <p className="text-sm text-muted">কোনো প্রজেক্ট নেই। যেমন &quot;বাড়ির কাজ&quot; বানাও — তারপর খরচ লেখার সময় প্রজেক্ট বেছে নিলে বা চ্যাটে বললে এখানে জমা হবে।</p>
          ) : (
            <ul className="space-y-2">
              {projects.map((p) => {
                const s = projSpend[p.id] ?? { month: 0, total: 0, rows: [] };
                const pct = p.budget ? Math.round((s.total / Number(p.budget)) * 100) : null;
                return (
                  <li key={p.id} className={cn("border border-border rounded-lg p-3", p.status === "closed" && "opacity-60")}>
                    <div className="flex items-start justify-between gap-2">
                      <button onClick={() => setOpenProject(openProject === p.id ? null : p.id)} className="text-left flex-1 !min-h-0">
                        <p className="text-sm font-semibold">
                          {p.name} {p.status === "closed" && <span className="text-xs text-muted">(বন্ধ)</span>}
                        </p>
                        <p className="text-xs text-muted">
                          এই মাসে {money(Math.round(s.month * 100) / 100, p.currency)} · মোট {money(Math.round(s.total * 100) / 100, p.currency)}
                          {p.budget ? ` / ${money(p.budget, p.currency)} (${bn(pct!)}%)` : ""}
                        </p>
                      </button>
                      <div className="flex">
                        <button
                          onClick={() =>
                            setPForm({ id: p.id, name: p.name, budget: p.budget ? String(p.budget) : "", currency: p.currency, description: p.description ?? "" })
                          }
                          className="p-1 text-muted !min-h-0 !min-w-0"
                          aria-label="এডিট"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => toggleProjectStatus(p)} className="p-1 text-muted !min-h-0 !min-w-0" title={p.status === "active" ? "বন্ধ করো" : "আবার চালু"}>
                          {p.status === "active" ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                    {pct != null && (
                      <div className="h-2 mt-2 rounded-full bg-surface-2 overflow-hidden">
                        <div className={cn("h-full", pct >= 100 ? "bg-red-600" : "bg-accent")} style={{ width: `${Math.min(100, pct)}%` }} />
                      </div>
                    )}
                    {openProject === p.id && (
                      <ul className="mt-2 divide-y divide-border text-xs">
                        {s.rows.length === 0 && <li className="py-1.5 text-muted">এখনো কোনো খরচ যোগ হয়নি</li>}
                        {s.rows.slice(0, 50).map((r, i) => (
                          <li key={i} className="py-1.5 flex justify-between gap-2">
                            <span className="truncate">
                              {new Date(r.occurred_at).toLocaleDateString("bn-BD", { day: "numeric", month: "short" })} · {r.note || r.counterparty || "খরচ"}
                            </span>
                            <strong>{money(r.amount, r.currency)}</strong>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Excel এক্সপোর্ট" icon={FileSpreadsheet}>
          <p className="text-xs text-muted">সব হিসাব (টাকা, খাবার, অফিস, ধার, স্বাস্থ্য, টাস্ক, বাজেট) আলাদা শিটে একটা .xlsx ফাইলে।</p>
          <button
            onClick={doExport}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border text-sm font-medium disabled:opacity-60"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4" />}
            {exporting ? "তৈরি হচ্ছে..." : "Excel ডাউনলোড"}
          </button>
        </Card>
      </div>

      {adding && (
        <EntryForm
          initialCategory="finance"
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false);
            void load();
          }}
        />
      )}
    </div>
  );
}
