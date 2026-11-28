"use client";
/* Excel (.xlsx) export of all personal data — built in the browser. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { SPEND_BN } from "./forms";

type Col = { header: string; key: string; width?: number };

const SHEETS: { name: string; table: string; order: string; cols: Col[]; map?: (r: Record<string, unknown>) => Record<string, unknown> }[] = [
  {
    name: "টাকা",
    table: "finance_logs",
    order: "occurred_at",
    cols: [
      { header: "তারিখ", key: "occurred_at", width: 18 },
      { header: "ধরন", key: "type", width: 12 },
      { header: "খাত", key: "category", width: 14 },
      { header: "পরিমাণ", key: "amount", width: 10 },
      { header: "মুদ্রা", key: "currency", width: 8 },
      { header: "টাকায় পৌঁছেছে", key: "amount_bdt", width: 14 },
      { header: "রেট", key: "rate", width: 8 },
      { header: "কার কাছে", key: "counterparty", width: 16 },
      { header: "বিবরণ", key: "note", width: 30 },
    ],
    map: (r) => ({
      ...r,
      type: ({ expense: "খরচ", income: "আয়", remittance: "দেশে পাঠানো", transfer: "ট্রান্সফার" } as Record<string, string>)[String(r.type)] ?? r.type,
      category: r.category ? SPEND_BN[String(r.category)] ?? r.category : "",
    }),
  },
  {
    name: "খাবার",
    table: "food_logs",
    order: "occurred_at",
    cols: [
      { header: "তারিখ", key: "occurred_at", width: 18 },
      { header: "বেলা", key: "meal_type", width: 12 },
      { header: "খাবার", key: "description", width: 30 },
      { header: "দাম", key: "cost", width: 10 },
      { header: "মুদ্রা", key: "currency", width: 8 },
    ],
  },
  {
    name: "অফিস",
    table: "work_logs",
    order: "work_date",
    cols: [
      { header: "তারিখ", key: "work_date", width: 12 },
      { header: "ঢুকলাম", key: "punch_in", width: 10 },
      { header: "বের হলাম", key: "punch_out", width: 10 },
      { header: "ঘণ্টা", key: "hours", width: 8 },
      { header: "নোট", key: "notes", width: 30 },
    ],
  },
  {
    name: "ধার",
    table: "debts",
    order: "occurred_at",
    cols: [
      { header: "তারিখ", key: "occurred_at", width: 18 },
      { header: "কার সাথে", key: "counterparty", width: 16 },
      { header: "ধরন", key: "direction", width: 12 },
      { header: "পরিমাণ", key: "amount", width: 10 },
      { header: "মুদ্রা", key: "currency", width: 8 },
      { header: "ফেরতের তারিখ", key: "due_date", width: 12 },
      { header: "অবস্থা", key: "status", width: 10 },
      { header: "নোট", key: "note", width: 24 },
    ],
    map: (r) => ({ ...r, direction: r.direction === "lent" ? "দিয়েছি" : "নিয়েছি", status: r.status === "settled" ? "শোধ" : "বাকি" }),
  },
  {
    name: "স্বাস্থ্য",
    table: "health_logs",
    order: "occurred_at",
    cols: [
      { header: "তারিখ", key: "occurred_at", width: 18 },
      { header: "ধরন", key: "kind", width: 12 },
      { header: "কী", key: "value", width: 24 },
      { header: "সংখ্যা", key: "numeric_value", width: 8 },
      { header: "নোট", key: "notes", width: 24 },
    ],
  },
  {
    name: "যোগাযোগ",
    table: "social_logs",
    order: "occurred_at",
    cols: [
      { header: "তারিখ", key: "occurred_at", width: 18 },
      { header: "কার সাথে", key: "person", width: 16 },
      { header: "কীভাবে", key: "channel", width: 10 },
      { header: "মিনিট", key: "duration_min", width: 8 },
      { header: "নোট", key: "notes", width: 24 },
    ],
  },
  {
    name: "টাস্ক",
    table: "tasks",
    order: "created_at",
    cols: [
      { header: "কাজ", key: "title", width: 30 },
      { header: "তারিখ", key: "due_date", width: 12 },
      { header: "সময়", key: "due_time", width: 8 },
      { header: "গুরুত্ব", key: "priority", width: 10 },
      { header: "অবস্থা", key: "status", width: 10 },
      { header: "শেষ", key: "done_at", width: 18 },
    ],
  },
  {
    name: "বাজেট",
    table: "budgets",
    order: "category",
    cols: [
      { header: "খাত", key: "category", width: 16 },
      { header: "মাসিক সীমা", key: "monthly_limit", width: 12 },
      { header: "মুদ্রা", key: "currency", width: 8 },
    ],
    map: (r) => ({ ...r, category: SPEND_BN[String(r.category)] ?? r.category }),
  },
];

function fmtDate(v: unknown): unknown {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const d = new Date(v);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  return v ?? "";
}

export async function exportXlsx(supabase: SupabaseClient, opts: { from?: string; to?: string } = {}) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Kaka — Adriana";
  for (const sh of SHEETS) {
    let q = supabase.from(sh.table).select("*").is("deleted_at", null).order(sh.order, { ascending: true }).limit(20000);
    if (opts.from && sh.order === "occurred_at") q = q.gte("occurred_at", opts.from);
    if (opts.to && sh.order === "occurred_at") q = q.lt("occurred_at", opts.to);
    const { data } = await q;
    const ws = wb.addWorksheet(sh.name);
    ws.columns = sh.cols;
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1 }];
    for (const raw of data ?? []) {
      const r = sh.map ? sh.map(raw) : raw;
      const row: Record<string, unknown> = {};
      for (const c of sh.cols) {
        const v = r[c.key];
        row[c.key] = typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && c.key !== "due_date" ? Number(v) : fmtDate(v);
      }
      ws.addRow(row);
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kaka-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
