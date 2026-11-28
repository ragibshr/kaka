/* Field definitions for the manual add / edit forms, plus the save logic.
   Runs in the browser — row-level security keeps every write to the user's own rows. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { localIso, tzOffsetMinutes } from "./time";

export type FieldType = "text" | "textarea" | "number" | "date" | "time" | "select";

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
  /** only show when another field has one of these values */
  showIf?: { key: string; in: string[] };
}

export type FormCategory = "finance" | "food" | "debt" | "work" | "health" | "social" | "note";

export const CURRENCIES = [
  { value: "AED", label: "দিরহাম (AED)" },
  { value: "BDT", label: "টাকা (BDT)" },
  { value: "USD", label: "ডলার (USD)" },
];

/** Spending categories — used for budgets and the money breakdown. */
export const SPEND_CATEGORIES = [
  { value: "food", label: "খাবার" },
  { value: "groceries", label: "বাজার" },
  { value: "transport", label: "যাতায়াত" },
  { value: "rent", label: "বাসা ভাড়া" },
  { value: "bills", label: "বিল (মোবাইল/নেট/বিদ্যুৎ)" },
  { value: "shopping", label: "কেনাকাটা" },
  { value: "health", label: "চিকিৎসা" },
  { value: "family", label: "পরিবার" },
  { value: "home", label: "বাড়ির কাজ" },
  { value: "fun", label: "বিনোদন" },
  { value: "other", label: "অন্যান্য" },
];
export const SPEND_BN: Record<string, string> = Object.fromEntries(SPEND_CATEGORIES.map((c) => [c.value, c.label]));

export const FORM_LABEL: Record<FormCategory, string> = {
  finance: "টাকা (খরচ/আয়/দেশে পাঠানো)",
  food: "খাবার",
  debt: "ধার",
  work: "অফিসের সময়",
  health: "স্বাস্থ্য",
  social: "যোগাযোগ",
  note: "নোট",
};

const DETAIL_TABLE: Record<FormCategory, string | null> = {
  finance: "finance_logs",
  food: "food_logs",
  debt: "debts",
  work: "work_logs",
  health: "health_logs",
  social: "social_logs",
  note: null,
};

export function fieldsFor(category: FormCategory, projects: { id: string; name: string }[] = []): Field[] {
  switch (category) {
    case "finance":
      return [
        {
          key: "type",
          label: "ধরন",
          type: "select",
          required: true,
          options: [
            { value: "expense", label: "খরচ" },
            { value: "income", label: "আয়" },
            { value: "remittance", label: "দেশে পাঠানো" },
            { value: "transfer", label: "ট্রান্সফার" },
          ],
        },
        { key: "amount", label: "পরিমাণ", type: "number", required: true },
        { key: "currency", label: "মুদ্রা", type: "select", options: CURRENCIES },
        { key: "amount_bdt", label: "দেশে পৌঁছেছে (টাকা)", type: "number", showIf: { key: "type", in: ["remittance"] } },
        { key: "rate", label: "রেট (১ দিরহাম = ? টাকা)", type: "number", showIf: { key: "type", in: ["remittance"] } },
        { key: "category", label: "খাত", type: "select", options: SPEND_CATEGORIES, showIf: { key: "type", in: ["expense"] } },
        ...(projects.length
          ? [
              {
                key: "project_id",
                label: "প্রজেক্ট",
                type: "select" as const,
                options: [{ value: "", label: "— কোনোটা না —" }, ...projects.map((p) => ({ value: p.id, label: p.name }))],
                showIf: { key: "type", in: ["expense"] },
              },
            ]
          : []),
        { key: "counterparty", label: "কার কাছে / কোথায়", type: "text" },
        { key: "note", label: "বিবরণ", type: "text" },
      ];
    case "food":
      return [
        {
          key: "meal_type",
          label: "বেলা",
          type: "select",
          options: [
            { value: "breakfast", label: "সকালের নাস্তা" },
            { value: "lunch", label: "দুপুরের খাবার" },
            { value: "dinner", label: "রাতের খাবার" },
            { value: "snack", label: "নাস্তা" },
            { value: "other", label: "অন্য" },
          ],
        },
        { key: "description", label: "কী খেলে", type: "text", required: true },
        { key: "cost", label: "দাম", type: "number" },
        { key: "currency", label: "মুদ্রা", type: "select", options: CURRENCIES },
      ];
    case "debt":
      return [
        { key: "counterparty", label: "কার সাথে", type: "text", required: true },
        {
          key: "direction",
          label: "ধরন",
          type: "select",
          required: true,
          options: [
            { value: "lent", label: "আমি ধার দিলাম" },
            { value: "borrowed", label: "আমি ধার নিলাম" },
          ],
        },
        { key: "amount", label: "পরিমাণ", type: "number", required: true },
        { key: "currency", label: "মুদ্রা", type: "select", options: CURRENCIES },
        { key: "due_date", label: "ফেরতের তারিখ", type: "date" },
        {
          key: "status",
          label: "অবস্থা",
          type: "select",
          options: [
            { value: "open", label: "বাকি" },
            { value: "settled", label: "শোধ হয়েছে" },
          ],
        },
        { key: "note", label: "নোট", type: "text" },
      ];
    case "work":
      return [
        { key: "work_date", label: "তারিখ", type: "date", required: true },
        { key: "punch_in", label: "অফিসে ঢুকলাম", type: "time" },
        { key: "punch_out", label: "বের হলাম", type: "time" },
        { key: "hours", label: "মোট ঘণ্টা (খালি রাখলে হিসাব হবে)", type: "number" },
        { key: "notes", label: "নোট (যেমন: ওভারটাইম, ক্লান্ত)", type: "text" },
      ];
    case "health":
      return [
        {
          key: "kind",
          label: "ধরন",
          type: "select",
          required: true,
          options: [
            { value: "sleep", label: "ঘুম" },
            { value: "exercise", label: "ব্যায়াম" },
            { value: "drink", label: "পানীয়" },
            { value: "mood", label: "মেজাজ" },
            { value: "symptom", label: "উপসর্গ" },
            { value: "other", label: "অন্য" },
          ],
        },
        { key: "value", label: "কী হলো", type: "text", required: true, placeholder: "যেমন: ৭ ঘণ্টা ঘুম, ৩০ মিনিট হাঁটা" },
        { key: "numeric_value", label: "সংখ্যা (ঘণ্টা/মিনিট/গ্লাস)", type: "number" },
        { key: "notes", label: "নোট", type: "text" },
      ];
    case "social":
      return [
        { key: "person", label: "কার সাথে", type: "text", required: true },
        {
          key: "channel",
          label: "কীভাবে",
          type: "select",
          options: [
            { value: "call", label: "কল" },
            { value: "visit", label: "দেখা" },
            { value: "message", label: "মেসেজ" },
            { value: "other", label: "অন্য" },
          ],
        },
        { key: "duration_min", label: "কত মিনিট", type: "number" },
        { key: "notes", label: "নোট", type: "text" },
      ];
    case "note":
      return [{ key: "text", label: "নোট", type: "textarea", required: true }];
  }
}

export const DEFAULTS: Record<FormCategory, Record<string, string>> = {
  finance: { type: "expense", currency: "AED", category: "other" },
  food: { meal_type: "other", currency: "AED" },
  debt: { direction: "lent", currency: "AED", status: "open" },
  work: {},
  health: { kind: "sleep" },
  social: { channel: "call" },
  note: {},
};

// ── datetime helpers (input type="datetime-local" works in local wall time) ──
export function toLocalInput(iso: string, timeZone: string): string {
  return localIso(timeZone, new Date(iso)).slice(0, 16);
}
export function fromLocalInput(value: string, timeZone: string): string {
  const guess = Date.parse(`${value}:00Z`);
  const off = tzOffsetMinutes(timeZone, new Date(guess));
  return new Date(guess - off * 60000).toISOString();
}

function hoursBetween(a: string, b: string): number | null {
  const m1 = a.match(/^(\d{2}):(\d{2})/);
  const m2 = b.match(/^(\d{2}):(\d{2})/);
  if (!m1 || !m2) return null;
  let mins = Number(m2[1]) * 60 + Number(m2[2]) - (Number(m1[1]) * 60 + Number(m1[2]));
  if (mins < 0) mins += 24 * 60; // night shift past midnight
  return Math.round((mins / 60) * 100) / 100;
}

const NUMERIC = new Set(["amount", "cost", "amount_bdt", "rate", "hours", "numeric_value", "duration_min"]);

/** Turn form strings into the detail-table row (validated). Throws a Bengali message on bad input. */
export function buildRow(category: FormCategory, values: Record<string, string>, occurredAt: string, fields: Field[]) {
  const row: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.showIf && !f.showIf.in.includes(values[f.showIf.key] ?? "")) {
      if (category === "finance") row[f.key] = null;
      continue;
    }
    const raw = (values[f.key] ?? "").trim();
    if (f.required && !raw) throw new Error(`"${f.label}" দিতে হবে`);
    if (NUMERIC.has(f.key)) {
      if (!raw) row[f.key] = null;
      else {
        const n = Number(raw.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))));
        if (!Number.isFinite(n) || n < 0) throw new Error(`"${f.label}" সঠিক সংখ্যা নয়`);
        row[f.key] = n;
      }
    } else row[f.key] = raw || null;
  }
  if (category === "note") return row;
  if (category === "work") {
    if (row.hours == null && row.punch_in && row.punch_out) row.hours = hoursBetween(String(row.punch_in), String(row.punch_out));
    return row;
  }
  if (category === "finance" && row.type === "remittance" && row.amount_bdt == null && row.rate != null) {
    row.amount_bdt = Math.round(Number(row.amount) * Number(row.rate));
  }
  if (category === "finance" && row.type === "remittance" && row.rate == null && row.amount_bdt != null && Number(row.amount) > 0) {
    row.rate = Math.round((Number(row.amount_bdt) / Number(row.amount)) * 100) / 100;
  }
  if (category === "debt" && !row.status) row.status = "open";
  if (category === "finance" && row.project_id === "") row.project_id = null;
  row.occurred_at = occurredAt;
  return row;
}

/** Create an entry + its detail row from the manual form. */
export async function createManualEntry(
  supabase: SupabaseClient,
  category: FormCategory,
  values: Record<string, string>,
  occurredAt: string,
  projects: { id: string; name: string }[] = []
): Promise<string> {
  const fields = fieldsFor(category, projects);
  const row = buildRow(category, values, occurredAt, fields);
  const table = DETAIL_TABLE[category];
  const rawText = category === "note" ? String(row.text) : "হাতে লেখা এন্ট্রি";
  const occurred = category === "work" && row.work_date ? new Date(`${row.work_date}T12:00:00Z`).toISOString() : occurredAt;

  const { data: entry, error } = await supabase
    .from("entries")
    .insert({ category, raw_text: rawText, occurred_at: occurred, data: { ...row, manual: true } })
    .select("id")
    .single();
  if (error || !entry) throw new Error("সেভ করতে পারলাম না");
  if (table) {
    const { data: d, error: dErr } = await supabase
      .from(table)
      .insert({ ...row, entry_id: entry.id })
      .select("id")
      .single();
    if (dErr || !d) {
      await supabase.from("entries").delete().eq("id", entry.id);
      throw new Error("সেভ করতে পারলাম না");
    }
    await supabase.from("entries").update({ detail_table: table, detail_id: d.id }).eq("id", entry.id);
  }
  return entry.id;
}

/** Initial form values from an existing entry's detail row. */
export function valuesFromEntry(category: FormCategory, detail: Record<string, unknown> | null, data: Record<string, unknown>) {
  const src = category === "note" ? { text: data.text ?? "" } : detail ?? {};
  const out: Record<string, string> = { ...DEFAULTS[category] };
  for (const f of fieldsFor(category, [{ id: "x", name: "x" }])) {
    const v = (src as Record<string, unknown>)[f.key];
    if (v === null || v === undefined) continue;
    out[f.key] = f.type === "time" ? String(v).slice(0, 5) : String(v);
  }
  return out;
}

/** Edit an entry: update its detail row (and entries), keeping the old values in entry_history. */
export async function updateEntry(
  supabase: SupabaseClient,
  entry: { id: string; category: string; occurred_at: string; detail_table: string | null; detail_id: string | null; data: Record<string, unknown>; raw_text: string },
  values: Record<string, string>,
  occurredAt: string,
  projects: { id: string; name: string }[] = []
) {
  const category = (entry.category === "career" ? "note" : entry.category) as FormCategory;
  const fields = fieldsFor(category, projects);
  const row = buildRow(category, values, occurredAt, fields);

  if (category === "note") {
    const newData = { ...entry.data, text: row.text };
    await supabase.from("entry_history").insert({
      entry_id: entry.id,
      table_name: "entries",
      row_id: entry.id,
      old_value: { data: entry.data, occurred_at: entry.occurred_at },
      new_value: { data: newData, occurred_at: occurredAt },
      action: "edit",
    });
    const { error } = await supabase.from("entries").update({ data: newData, occurred_at: occurredAt }).eq("id", entry.id);
    if (error) throw new Error("আপডেট হয়নি");
    return;
  }
  if (!entry.detail_table || !entry.detail_id) throw new Error("এই এন্ট্রি এডিট করা যায় না");

  const { data: old } = await supabase.from(entry.detail_table).select("*").eq("id", entry.detail_id).single();
  const occurred = category === "work" && row.work_date ? new Date(`${row.work_date}T12:00:00Z`).toISOString() : occurredAt;
  await supabase.from("entry_history").insert({
    entry_id: entry.id,
    table_name: entry.detail_table,
    row_id: entry.detail_id,
    old_value: old,
    new_value: row,
    action: "edit",
  });
  const { error } = await supabase.from(entry.detail_table).update(row).eq("id", entry.detail_id);
  if (error) throw new Error("আপডেট হয়নি");
  await supabase
    .from("entries")
    .update({ occurred_at: occurred, data: { ...entry.data, ...row, edited: true } })
    .eq("id", entry.id);
}
