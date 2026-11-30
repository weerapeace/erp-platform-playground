/**
 * 🧩 งานที่ Claude ทำได้ — แกนกลาง (pure · เทสต์ได้ · ใช้ทั้งหน้าตั้งค่าและประตู Claude)
 *   เจ้าของเลือก 2026-11-30: แบบ A (แท็บในหน้า /account/ai-connect) + ข้อเสนอ 1 2 3 4 6
 *
 *   1 งาน = ชื่อ + คำสั่งลัด + ทุกช่องตั้ง 3 แบบ (write = เขียนให้ · ask = ถามก่อน · skip = ไม่แตะ)
 *           + ช่องที่มีค่าอยู่แล้ว (empty = เติมเฉพาะช่องว่าง · ask = ถามก่อนทับ · all = เขียนทับได้)
 *           + ชุดแม่แบบ (Theme · ui_config ai_desc_templates — ตัวเดียวกับปุ่ม AI ในหน้า ERP · ว่าง = ตามแบรนด์)
 *           + ตั้งต่างตามแบรนด์ / กฎประเภทสินค้า (overrides · กฎประเภทสินค้าชนะแบรนด์)
 *   ช่องทั้งหมด = AI_TEXT_FIELDS + AI_PARENT_EXTRA_FIELDS + สี SKU ลูก (ช่องที่ประตู Claude เขียนได้จริง)
 * ตาราง erp_ai_connect_jobs · เซิร์ฟเวอร์ lib/ai-connect-jobs-server · เครื่องมือ start_job (lib/mcp/erp-job-tools-server)
 */
import { AI_PARENT_EXTRA_FIELDS, AI_TEXT_FIELDS } from "@/lib/ai-connect";

export type JobFieldState = "write" | "ask" | "skip";
export type JobOverwrite = "empty" | "ask" | "all";
export type JobGroupKey = "text" | "spec" | "option" | "sku";

export const JOB_STATES: { key: JobFieldState; th: string; en: string; hint: string }[] = [
  { key: "write", th: "เขียนให้", en: "Write", hint: "Claude ร่างให้ในพรีวิว" },
  { key: "ask", th: "ถามก่อน", en: "Ask first", hint: "Claude ถามคุณก่อนกรอก" },
  { key: "skip", th: "ไม่แตะ", en: "Don't touch", hint: "Claude ไม่ยุ่งกับช่องนี้" },
];
export const NEXT_STATE: Record<JobFieldState, JobFieldState> = { write: "ask", ask: "skip", skip: "write" };
export const JOB_OVERWRITES: { key: JobOverwrite; th: string; hint: string }[] = [
  { key: "empty", th: "เติมเฉพาะช่องว่าง", hint: "ช่องที่มีค่าอยู่แล้ว Claude ไม่แตะ" },
  { key: "ask", th: "ถามก่อนทับ", hint: "ช่องที่มีค่าอยู่แล้ว Claude ถามก่อนเขียนทับ" },
  { key: "all", th: "เขียนทับได้", hint: "ช่องที่มีค่าอยู่แล้วเขียนใหม่ได้ (ค่าเดิมยังย้อนกลับได้ในประวัติเวอร์ชัน)" },
];

export type JobField = { key: string; th: string; en: string; group: JobGroupKey };
export const JOB_GROUPS: { key: JobGroupKey; th: string; en: string; note?: string }[] = [
  { key: "text", th: "ข้อความ", en: "Text" },
  { key: "spec", th: "ขนาด / สเปก", en: "Size / specs", note: "Claude อ่านตัวเลขจากรูปสเปกเท่านั้น ไม่เดา" },
  { key: "option", th: "ตัวเลือก", en: "Pick lists", note: "เลือกจากรายการจริงในระบบ" },
  { key: "sku", th: "SKU ลูก", en: "Child SKUs" },
];
/** คีย์สี SKU ลูกในงาน (sku_ นำหน้า กันชนชื่อช่อง Parent) */
export const SKU_JOB_FIELDS = [
  { key: "sku_color_th", col: "color_th", th: "สี (ไทย)", en: "Color (TH)" },
  { key: "sku_color", col: "color", th: "สี (อังกฤษ)", en: "Color (EN)" },
] as const;

export const JOB_FIELDS: JobField[] = [
  ...AI_TEXT_FIELDS.map((f) => ({ key: f.key as string, th: f.th, en: f.en, group: "text" as const })),
  ...AI_PARENT_EXTRA_FIELDS.map((f) => ({ key: f.key as string, th: f.th, en: f.en, group: (f.kind === "option" ? "option" : "spec") as JobGroupKey })),
  ...SKU_JOB_FIELDS.map((f) => ({ key: f.key as string, th: f.th, en: f.en, group: "sku" as const })),
];
const FIELD_BY_KEY = new Map(JOB_FIELDS.map((f) => [f.key, f]));
export const isJobField = (k: string) => FIELD_BY_KEY.has(k);
export const jobFieldLabel = (k: string, lang: "th" | "en" = "th") => { const f = FIELD_BY_KEY.get(k); return f ? (lang === "en" ? f.en : f.th) : k; };

export type JobOverride = { id: string; kind: "brand" | "rule"; target_id: string; target_name: string; fields: Record<string, JobFieldState> };
export type AiJob = {
  id: string; name: string; description: string; shortcuts: string[];
  fields: Record<string, JobFieldState>; overwrite: JobOverwrite; theme_id: string | null;
  overrides: JobOverride[]; sort_order: number;
  archived_at: string | null; updated_at: string | null; updated_by_name: string | null;
};
/** ค่าที่แก้ได้ (ใช้ตอนบันทึก + เก็บในประวัติ) */
export type JobInput = Pick<AiJob, "name" | "description" | "shortcuts" | "fields" | "overwrite" | "theme_id" | "overrides">;
export const JOB_INPUT_KEYS = ["name", "description", "shortcuts", "fields", "overwrite", "theme_id", "overrides"] as const;
export const MAX_JOBS = 30;
export const MAX_HISTORY = 20;

const isState = (v: unknown): v is JobFieldState => v === "write" || v === "ask" || v === "skip";
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** ช่องทุกช่องครบ (ช่องที่ไม่ได้ตั้ง = ไม่แตะ) */
export function cleanFieldStates(raw: unknown, fill: boolean): Record<string, JobFieldState> {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: Record<string, JobFieldState> = {};
  for (const f of JOB_FIELDS) {
    if (isState(src[f.key])) out[f.key] = src[f.key] as JobFieldState;
    else if (fill) out[f.key] = "skip";
  }
  return out;
}

/** ทำความสะอาดค่าที่ส่งมาบันทึก — คืน error เป็นภาษาคนถ้าใช้ไม่ได้ */
export function normalizeJobInput(raw: unknown): { ok: true; job: JobInput } | { ok: false; error: string } {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const name = str(b.name, 60);
  if (!name) return { ok: false, error: "ตั้งชื่องานก่อน" };
  const shortcuts = [...new Set((Array.isArray(b.shortcuts) ? b.shortcuts : []).map((s) => str(s, 40)).filter(Boolean))].slice(0, 5);
  const overwrite: JobOverwrite = b.overwrite === "ask" || b.overwrite === "all" ? b.overwrite : "empty";
  const theme_id = str(b.theme_id, 80) || null;
  const overrides: JobOverride[] = [];
  const seen = new Set<string>();
  for (const o of Array.isArray(b.overrides) ? b.overrides : []) {
    const r = o && typeof o === "object" ? (o as Record<string, unknown>) : {};
    const kind = r.kind === "rule" ? "rule" : r.kind === "brand" ? "brand" : null;
    const target_id = str(r.target_id, 80);
    if (!kind || !target_id || seen.has(`${kind}:${target_id}`)) continue;
    seen.add(`${kind}:${target_id}`);
    const fields = cleanFieldStates(r.fields, false);
    overrides.push({ id: str(r.id, 40) || `${kind}-${target_id.slice(0, 8)}`, kind, target_id, target_name: str(r.target_name, 80), fields });
    if (overrides.length >= 20) break;
  }
  return { ok: true, job: { name, description: str(b.description, 300), shortcuts, fields: cleanFieldStates(b.fields, true), overwrite, theme_id, overrides } };
}

/** ค่าช่องที่ใช้จริงกับสินค้าชิ้นนี้ — ตั้งของงาน → ทับด้วยแบรนด์ → ทับด้วยกฎประเภทสินค้า */
export function resolveJobFields(job: Pick<AiJob, "fields" | "overrides">, ctx: { brandId: string | null; ruleIds: string[] }): { fields: Record<string, JobFieldState>; applied: string[] } {
  const fields = cleanFieldStates(job.fields, true);
  const applied: string[] = [];
  const hit = (o: JobOverride) => (o.kind === "brand" ? !!ctx.brandId && o.target_id === ctx.brandId : ctx.ruleIds.includes(o.target_id));
  for (const kind of ["brand", "rule"] as const) {
    for (const o of job.overrides.filter((x) => x.kind === kind && hit(x))) {
      Object.assign(fields, cleanFieldStates(o.fields, false));
      applied.push(`${kind === "brand" ? "แบรนด์" : "ประเภทสินค้า"} ${o.target_name || o.target_id}`);
    }
  }
  return { fields, applied };
}

/** หางานจากข้อความผู้ใช้ (ชื่องาน / คำสั่งลัด · ไม่สนตัวพิมพ์) — คำที่ยาวกว่าชนะ */
export function matchJob<T extends Pick<AiJob, "name" | "shortcuts">>(jobs: T[], text: string): T | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  let best: { job: T; len: number } | null = null;
  for (const j of jobs) {
    for (const w of [j.name, ...j.shortcuts]) {
      const k = w.trim().toLowerCase();
      if (k && (t === k || t.includes(k) || k.includes(t)) && (!best || k.length > best.len)) best = { job: j, len: k.length };
    }
  }
  return best?.job ?? null;
}

export type PlanAction = "do" | "ask" | "skip";
export type PlanItem = { key: string; label: string; group: JobGroupKey; state: JobFieldState; has_value: boolean; action: PlanAction; checked: boolean; note: string };

/** แผนช่องของงานนี้กับสินค้าชิ้นนี้ (ช่องไหนทำ/ถาม/ข้าม + เหตุผล) — กล่องติ๊กในแชตใช้ค่า checked เป็นค่าเริ่ม */
export function buildJobPlan(fields: Record<string, JobFieldState>, overwrite: JobOverwrite, hasValue: Record<string, boolean>, lang: "th" | "en" = "th"): PlanItem[] {
  const T = lang === "en"
    ? { off: "not in this job", keep: "already filled — this job fills empty fields only", askOver: "already filled — ask before overwriting", fill: "empty", over: "has a value — will rewrite", ask: "ask the user first" }
    : { off: "ไม่อยู่ในงานนี้", keep: "มีค่าแล้ว — งานนี้เติมเฉพาะช่องว่าง", askOver: "มีค่าแล้ว — ถามก่อนเขียนทับ", fill: "ว่าง", over: "มีค่าแล้ว — เขียนใหม่", ask: "ถามก่อนกรอก" };
  return JOB_FIELDS.map((f) => {
    const state = fields[f.key] ?? "skip";
    const has = !!hasValue[f.key];
    let action: PlanAction; let checked: boolean; let note: string;
    if (state === "skip") { action = "skip"; checked = false; note = T.off; }
    else if (has && overwrite === "empty") { action = "skip"; checked = false; note = T.keep; }
    else if (has && overwrite === "ask") { action = "ask"; checked = false; note = T.askOver; }
    else if (state === "ask") { action = "ask"; checked = true; note = has ? `${T.over} · ${T.ask}` : `${T.fill} · ${T.ask}`; }
    else { action = "do"; checked = true; note = has ? T.over : T.fill; }
    return { key: f.key, label: lang === "en" ? f.en : f.th, group: f.group, state, has_value: has, action, checked, note };
  });
}

/** นับจำนวนตามสถานะ (โชว์หัวกลุ่ม/สรุปงาน) */
export function countStates(fields: Record<string, JobFieldState>, keys: string[] = JOB_FIELDS.map((f) => f.key)): Record<JobFieldState, number> {
  const c = { write: 0, ask: 0, skip: 0 };
  for (const k of keys) c[fields[k] ?? "skip"]++;
  return c;
}

/** ภาพรวมงานสั้น ๆ ให้ AI (whoami) */
export function jobBrief(j: Pick<AiJob, "name" | "shortcuts" | "description" | "fields">): { name: string; shortcuts: string[]; description: string; writes: number; asks: number } {
  const c = countStates(j.fields);
  return { name: j.name, shortcuts: j.shortcuts, description: j.description, writes: c.write, asks: c.ask };
}

/** ค่าที่เก็บในประวัติ (ก่อนแก้) */
export function jobSnapshot(j: JobInput): JobInput {
  return { name: j.name, description: j.description, shortcuts: [...j.shortcuts], fields: { ...j.fields }, overwrite: j.overwrite, theme_id: j.theme_id, overrides: j.overrides.map((o) => ({ ...o, fields: { ...o.fields } })) };
}
