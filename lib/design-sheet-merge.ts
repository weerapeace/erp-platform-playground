/**
 * 🔀 รวมใบงานออกแบบซ้ำ — ส่วนที่ไม่แตะฐานข้อมูล (ใช้ทั้งป๊อปและเซิร์ฟเวอร์ · เทสต์ได้)
 * เจ้าของสั่ง 2026-12-11: เปิดใบซ้อนแล้วมีข้อมูลทั้งสองฝั่ง → รวมเป็นใบเดียว เลือกทีละช่องว่าเอาฝั่งไหน รายการ "ใช้ทั้งหมด" ได้
 * ตัวจริงที่ย้ายข้อมูล: lib/design-sheet-merge-server.ts · API: /api/design-sheets/merge · คู่มือ docs/design-sheet-merge.md
 */
import { tr } from "@/lib/lang";

/** เลือกค่าช่องจาก: ใบหลัก · ใบรอง · ทั้งคู่ (ต่อข้อความ — เฉพาะช่องข้อความยาว) */
export type FieldPick = "winner" | "loser" | "both";
/** รายการ: ย้ายมารวมทั้งหมด · ใช้แค่ของใบหลัก (ของใบรองค้างอยู่กับใบรองในถังขยะ) */
export type ListPick = "all" | "main";

export type MergeFieldDef = {
  key: string;
  /** คอลัมน์จริงใน design_sheets ที่ช่องนี้คุม (ช่องต้นทุน = หลายคอลัมน์) */
  cols: string[];
  label: () => string;
  /** ข้อความยาว → เลือก "ทั้งคู่" (ต่อกัน) ได้ */
  long?: boolean;
  /** ต้องมีสิทธิ์ดูต้นทุน */
  cost?: boolean;
};

export const MERGE_FIELDS: MergeFieldDef[] = [
  { key: "name", cols: ["name"], label: () => tr("ชื่องาน", "Job name") },
  { key: "brand_id", cols: ["brand_id"], label: () => tr("แบรนด์/ลูกค้า", "Brand / customer") },
  { key: "status", cols: ["status"], label: () => tr("สถานะ", "Status") },
  { key: "detail", cols: ["detail"], label: () => tr("รายละเอียด", "Details"), long: true },
  { key: "note", cols: ["note"], label: () => tr("โน้ต", "Note"), long: true },
  { key: "waiting_for", cols: ["waiting_for"], label: () => tr("รออะไรอยู่ (ข้อความ)", "Waiting for (text)"), long: true },
  { key: "order_date", cols: ["order_date"], label: () => tr("วันที่สั่ง", "Order date") },
  { key: "deadline", cols: ["deadline"], label: () => tr("กำหนดส่ง", "Deadline") },
  { key: "appointment_date", cols: ["appointment_date"], label: () => tr("วันนัด", "Appointment") },
  { key: "drive_link", cols: ["drive_link"], label: () => tr("ลิงก์ Drive", "Drive link") },
  { key: "cost", cols: ["cost_extra", "profit_splits", "cost_general_label", "order_qty", "nest_usage"], label: () => tr("ต้นทุน/ตีราคา (รวมรายการต้นทุน)", "Costing (incl. cost lines)"), cost: true },
  { key: "presentation", cols: ["presentation"], label: () => tr("หน้าพรีเซนต์", "Presentation") },
];

export type MergeListDef = { key: string; label: () => string; hint: () => string };

export const MERGE_LISTS: MergeListDef[] = [
  { key: "images", label: () => tr("รูปภาพ", "Images"), hint: () => tr("รูปในแกลเลอรี + รูปในรายละเอียด", "Gallery and detail images") },
  { key: "comments", label: () => tr("คอมเมนต์ลูกค้า", "Customer comments"), hint: () => tr("รวมรูปในคอมเมนต์", "Incl. comment images") },
  { key: "files", label: () => tr("ไฟล์ (AI/PDF/PSD จาก LINE)", "Files (AI/PDF/PSD from LINE)"), hint: () => tr("ไฟล์ที่ส่งเข้าใบงาน", "Files sent to the sheet") },
  { key: "checklist", label: () => tr("เช็กลิสต์ \"รออะไรอยู่\"", "\"Waiting for\" checklist"), hint: () => tr("รายการติ๊ก", "Checklist items") },
  { key: "quotes", label: () => tr("ใบตีราคา/ใบเสนอราคา/ใบแจ้ง/สเปก", "Quotes, quotations, notices, spec"), hint: () => tr("เอกสารที่ผูกกับใบงาน", "Documents linked to the sheet") },
  { key: "parent_skus", label: () => tr("Parent SKU + SKU", "Parent SKU + SKUs"), hint: () => tr("รหัสรุ่นและ SKU ที่สร้างจากใบ (อัลบั้มตามรหัสมาเอง)", "Codes and SKUs (albums follow the codes)") },
];

export type MergePlan = {
  winnerId: string;
  loserId: string;
  fields: Record<string, FieldPick>;
  lists: Record<string, ListPick>;
};

/** ย้อนการรวมได้ภายในกี่วัน */
export const MERGE_UNDO_DAYS = 30;

type Row = Record<string, unknown>;

export function isEmptyValue(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return Object.keys(v as object).length === 0;
  return false;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function fieldEmpty(def: MergeFieldDef, row: Row): boolean {
  return def.cols.every((c) => isEmptyValue(row[c]));
}

/** ค่าเริ่มต้นต่อช่อง: ใบหลักว่าง → ใบรอง · ข้อความยาวที่มีทั้งคู่และไม่เหมือนกัน → ทั้งคู่ · นอกนั้น ใบหลัก */
export function defaultFieldPicks(winner: Row, loser: Row): Record<string, FieldPick> {
  const out: Record<string, FieldPick> = {};
  for (const f of MERGE_FIELDS) {
    const wEmpty = fieldEmpty(f, winner), lEmpty = fieldEmpty(f, loser);
    if (wEmpty && !lEmpty) out[f.key] = "loser";
    else if (f.long && !wEmpty && !lEmpty && !f.cols.every((c) => same(winner[c], loser[c]))) out[f.key] = "both";
    else out[f.key] = "winner";
  }
  return out;
}

export function defaultListPicks(): Record<string, ListPick> {
  return Object.fromEntries(MERGE_LISTS.map((l) => [l.key, "all" as ListPick]));
}

/** ต่อข้อความ 2 ใบ (เลือก "ทั้งคู่") — เหมือนกันหรือว่างฝั่งหนึ่ง = ไม่ซ้ำ */
export function joinText(a: unknown, b: unknown, loserCode: string): string | null {
  const x = typeof a === "string" ? a.trim() : "", y = typeof b === "string" ? b.trim() : "";
  if (!y || x === y) return x || null;
  if (!x) return y;
  return `${x}\n\n— ${tr("จาก", "from")} ${loserCode} —\n${y}`;
}

function uniqStrings(...lists: unknown[]): string[] {
  const out: string[] = [];
  for (const l of lists) {
    const arr = Array.isArray(l) ? l : typeof l === "string" && l.trim() ? [l] : [];
    for (const v of arr) { const s = String(v ?? "").trim(); if (s && !out.includes(s)) out.push(s); }
  }
  return out;
}

/**
 * ค่าใหม่ของใบหลักหลังรวม (เฉพาะคอลัมน์ที่เปลี่ยน) · canCost=false → ช่องต้นทุนใช้ของใบหลักเสมอ
 * Parent SKU: "all" = รวมรหัสทั้งสองใบ (รหัสหลักใช้ของใบหลัก ถ้าว่างใช้ของใบรอง)
 */
export function resolveWinnerPatch(winner: Row, loser: Row, plan: Pick<MergePlan, "fields" | "lists">, loserCode: string, canCost: boolean): Row {
  const patch: Row = {};
  for (const f of MERGE_FIELDS) {
    let pick = plan.fields[f.key] ?? "winner";
    if (f.cost && !canCost) pick = "winner";
    if (pick === "both" && !f.long) pick = "winner";
    if (pick === "winner") continue;
    for (const c of f.cols) {
      const v = pick === "both" ? joinText(winner[c], loser[c], loserCode) : (loser[c] ?? null);
      if (!same(v, winner[c])) patch[c] = v;
    }
  }
  if ((plan.lists.parent_skus ?? "all") === "all") {
    const codes = uniqStrings(winner.parent_sku_codes, winner.parent_sku_code, loser.parent_sku_codes, loser.parent_sku_code);
    if (!same(codes, winner.parent_sku_codes ?? [])) patch.parent_sku_codes = codes;
    if (isEmptyValue(winner.parent_sku_code) && !isEmptyValue(loser.parent_sku_code)) patch.parent_sku_code = loser.parent_sku_code;
    const drafts = uniqStrings(winner.parent_sku_drafts, loser.parent_sku_drafts);
    if (!same(drafts, winner.parent_sku_drafts ?? [])) patch.parent_sku_drafts = drafts;
  }
  return patch;
}

/** ใบที่ถูกรวมแล้ว (ป้าย "รวมเข้า …" + ปุ่มไปใบหลัก) */
export function isMergedSheet(row: { merged_into_id?: string | null } | null | undefined): boolean {
  return !!row?.merged_into_id;
}

export function canUndoMerge(mergedAt: string | null | undefined, undoneAt: string | null | undefined, now = Date.now()): boolean {
  if (!mergedAt || undoneAt) return false;
  const t = Date.parse(mergedAt);
  return Number.isFinite(t) && now - t <= MERGE_UNDO_DAYS * 86400000;
}

// ── เตือนใบซ้ำตอนสร้างใบใหม่ ─────────────────────────────────────────────

/** ตัดช่องว่าง/เครื่องหมาย/ตัวพิมพ์ — ใช้เทียบชื่อ */
export function normalizeSheetName(s: string): string {
  return s.toLowerCase().normalize("NFC").replace(/[\s\-_/.,()[\]{}"'“”‘’!?:;|+*&#@~`]+/g, "");
}

/** แตกคำ (ไทยไม่มีช่องว่าง → ใช้ชิ้นละ 3 ตัวอักษรด้วย) */
function grams(s: string): Set<string> {
  const n = normalizeSheetName(s);
  const out = new Set<string>();
  if (n.length <= 3) { if (n) out.add(n); return out; }
  for (let i = 0; i + 3 <= n.length; i++) out.add(n.slice(i, i + 3));
  return out;
}

/** ความเหมือนของชื่อ 0..1 (Dice บนชิ้น 3 ตัวอักษร) */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeSheetName(a), nb = normalizeSheetName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return 0.9;
  const ga = grams(a), gb = grams(b);
  let hit = 0;
  for (const g of ga) if (gb.has(g)) hit++;
  return (2 * hit) / (ga.size + gb.size || 1);
}

export type DupCandidate = { id: string; code: string; name: string; brand_id: string | null; parent_sku_codes?: unknown; parent_sku_code?: unknown; status?: string | null; created_at?: string | null };
export type DupHit = DupCandidate & { score: number; reasons: ("same_code" | "same_name" | "similar_name")[] };

/**
 * หาใบที่น่าจะซ้ำกับใบที่กำลังสร้าง: รหัส Parent SKU ซ้ำ (แรงสุด) · ชื่อเหมือน/คล้ายในแบรนด์เดียวกัน
 * ต่างแบรนด์ = เตือนเฉพาะชื่อเหมือนกันเป๊ะ หรือรหัสซ้ำ
 */
export function findDuplicateSheets(input: { name: string; brand_id?: string | null; parent_sku_codes?: string[]; excludeId?: string | null }, rows: DupCandidate[], limit = 5): DupHit[] {
  const codes = new Set((input.parent_sku_codes ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean));
  const hits: DupHit[] = [];
  for (const r of rows) {
    if (r.id === input.excludeId) continue;
    const reasons: DupHit["reasons"] = [];
    let score = 0;
    const rCodes = uniqStrings(r.parent_sku_codes, r.parent_sku_code).map((c) => c.toUpperCase());
    if (codes.size && rCodes.some((c) => codes.has(c))) { reasons.push("same_code"); score = 1; }
    const sim = input.name.trim() ? nameSimilarity(input.name, r.name || "") : 0;
    const sameBrand = !!input.brand_id && input.brand_id === r.brand_id;
    if (sim >= 0.999) { reasons.push("same_name"); score = Math.max(score, sameBrand ? 0.95 : 0.8); }
    else if (sameBrand && sim >= 0.6) { reasons.push("similar_name"); score = Math.max(score, sim * 0.9); }
    if (reasons.length) hits.push({ ...r, score, reasons });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
