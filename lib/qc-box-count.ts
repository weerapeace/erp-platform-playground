/**
 * โหมด "จัดการสถานะปัจจุบัน" โกดัง QC — ส่วน pure (ไม่มี React/ฐานข้อมูล · ใช้ได้ทั้งหน้า/API/เทสต์)
 *   เจ้าของเลือก 2026-12-20: แบบที่อนุมัติ + ข้อเสนอ 1 (นับไปเคลียร์ไปทีละกล่อง) · 2 (QR กล่อง) · 3 (ย้าย/รวม/ลบ) · 4 (ร่างก่อน) · เฟส 1
 *   กล่อง = กล่องของคลัง 3D (erp_wh_boxes) ในกองกล่องในโซน QC · ร่าง/สถานะ = qc_box_counts (1 กล่อง = 1 แถว)
 *   เฟส 1: ยืนยันกล่อง = ของในกล่อง (ไม่รวม "ขายก่อน QC") เขียนลงกล่องจริง + จดสถานะ — ยังไม่แตะชั้น QC เดิม/สต็อก
 * ใช้ที่: app/master/qc-warehouse/box-count/* · app/api/qc-warehouse/boxes/route.ts
 */
import { tr } from "@/lib/lang";

export const QC_BOX_STATUSES = ["passed", "waiting", "defect", "repair", "sold"] as const;
export type QcBoxStatus = (typeof QC_BOX_STATUSES)[number];
export const isQcBoxStatus = (v: unknown): v is QcBoxStatus => QC_BOX_STATUSES.includes(v as QcBoxStatus);

/** ป้ายสถานะ (เรียกตอน render เพื่อให้สลับภาษาได้) · tone = สีชิปของธีมกลาง */
export function qcBoxStatusMeta(s: QcBoxStatus): { label: string; short: string; tone: "green" | "amber" | "red" | "purple" | "blue"; hint: string } {
  switch (s) {
    case "passed": return { label: tr("ผ่าน·แพ็คแล้ว", "Passed · packed"), short: tr("ผ่าน", "Pass"), tone: "green", hint: tr("ตรวจแล้ว พร้อมขาย", "Checked, ready to sell") };
    case "waiting": return { label: tr("รอตรวจ", "Waiting QC"), short: tr("รอ", "Wait"), tone: "amber", hint: tr("ยังไม่ได้ตรวจ", "Not checked yet") };
    case "defect": return { label: tr("ของเสีย", "Defect"), short: tr("เสีย", "Defect"), tone: "red", hint: tr("ตรวจแล้วเสีย", "Checked, defective") };
    case "repair": return { label: tr("ส่งซ่อม", "Send to repair"), short: tr("ซ่อม", "Repair"), tone: "purple", hint: tr("ต้องส่งกลับไปซ่อม", "Must go back for repair") };
    case "sold": return { label: tr("ขายก่อน QC", "Sold before QC"), short: tr("ขาย", "Sold"), tone: "blue", hint: tr("ไม่ได้หาย — ขายออกไปก่อนตรวจ · รวมไว้เช็กทีหลัง", "Not missing — sold before QC · listed for a later check") };
  }
}

/** สถานะเหล่านี้ = ของยังอยู่ในกล่อง (ยืนยันแล้วเขียนลงกล่องจริง) · "ขายก่อน QC" = ไม่อยู่แล้ว */
export const inBoxStatus = (s: QcBoxStatus) => s !== "sold";

export type QcBoxLine = {
  sku_id: string | null; code: string; name: string;
  parent_code?: string | null; image_url?: string | null; unit?: string | null;
  qty: number; status: QcBoxStatus;
};
export type QcBoxCount = {
  id: string; box_id: string; label: string; label_en: string | null;
  lines: QcBoxLine[]; state: "draft" | "confirmed";
  confirmed_at: string | null; confirmed_by_name: string | null;
  updated_at: string; updated_by_name: string | null;
};

const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ทำความสะอาดรายการที่หน้าเว็บส่งมา · ไม่มีรหัส/ชื่อ หรือจำนวน ≤ 0 = ตัดทิ้ง · สูงสุด 50 แถว (เท่ากล่องจริง) */
export function cleanQcLines(v: unknown): QcBoxLine[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, 50).map((x: Partial<QcBoxLine>) => ({
    sku_id: typeof x?.sku_id === "string" && UUID.test(x.sku_id) ? x.sku_id : null,
    code: String(x?.code ?? "").trim().slice(0, 60),
    name: String(x?.name ?? "").trim().slice(0, 200),
    parent_code: x?.parent_code ? String(x.parent_code).slice(0, 60) : null,
    image_url: typeof x?.image_url === "string" && x.image_url.length < 1000 ? x.image_url : null,
    unit: x?.unit ? String(x.unit).slice(0, 20) : null,
    qty: Math.round(Math.min(1e7, Math.max(0, num(x?.qty, 0))) * 1000) / 1000,
    status: isQcBoxStatus(x?.status) ? x!.status! : "waiting",
  })).filter((x) => (x.code || x.name) && x.qty > 0);
}

/** รายการในร่าง → ของในกล่องจริง (รูปแบบ WhBoxLine) · ตัด "ขายก่อน QC" · สินค้าเดียวกันหลายสถานะ = รวมจำนวน */
export function linesToBoxContents(lines: QcBoxLine[]): { sku_id: string | null; code: string; name: string; parent_code: string | null; qty: number; unit: string | null; image_url: string | null }[] {
  const out = new Map<string, { sku_id: string | null; code: string; name: string; parent_code: string | null; qty: number; unit: string | null; image_url: string | null }>();
  for (const l of lines) {
    if (!inBoxStatus(l.status)) continue;
    const k = l.sku_id ?? `${l.code}|${l.name}`;
    const cur = out.get(k);
    if (cur) cur.qty = Math.round((cur.qty + l.qty) * 1000) / 1000;
    else out.set(k, { sku_id: l.sku_id, code: l.code, name: l.name, parent_code: l.parent_code ?? null, qty: l.qty, unit: l.unit ?? null, image_url: l.image_url ?? null });
  }
  return [...out.values()];
}

/** ของในกล่องจริง → รายการตั้งต้นของร่าง (กล่องที่ยังไม่เคยนับ) · ทุกชิ้น = รอตรวจ */
export function boxContentsToLines(contents: { sku_id?: string | null; code?: string; name?: string; parent_code?: string | null; qty?: number; unit?: string | null; image_url?: string | null }[] | null | undefined): QcBoxLine[] {
  return cleanQcLines((contents ?? []).map((c) => ({ ...c, status: "waiting" as QcBoxStatus })));
}

/** จุดสีของกล่อง: เทา = ยังไม่นับ · ส้ม = นับแล้วแต่ยังมีของรอตรวจ (หรือยังเป็นร่าง) · เขียว = ยืนยันแล้ว เคลียร์หมด */
export type QcBoxDot = "none" | "pending" | "clear";
export function qcBoxDot(c: Pick<QcBoxCount, "state" | "lines"> | null | undefined): QcBoxDot {
  if (!c) return "none";
  if (c.state !== "confirmed") return "pending";
  return c.lines.some((l) => l.status === "waiting") ? "pending" : "clear";
}
export const QC_DOT_COLOR: Record<QcBoxDot, string> = { none: "#94A3B8", pending: "#EF9F27", clear: "#1D9E75" };

/** ความคืบหน้าหัวจอ: เคลียร์แล้ว X/Y กล่อง */
export function qcBoxProgress(boxIds: string[], counts: Map<string, Pick<QcBoxCount, "state" | "lines">>): { clear: number; pending: number; none: number; total: number } {
  let clear = 0, pending = 0, none = 0;
  for (const id of boxIds) { const d = qcBoxDot(counts.get(id)); if (d === "clear") clear++; else if (d === "pending") pending++; else none++; }
  return { clear, pending, none, total: boxIds.length };
}

/** รวมจำนวนตามสถานะ (แผงกล่อง + สรุปรวม) */
export function qtyByStatus(lines: QcBoxLine[]): Record<QcBoxStatus, number> {
  const out = { passed: 0, waiting: 0, defect: 0, repair: 0, sold: 0 } as Record<QcBoxStatus, number>;
  for (const l of lines) out[l.status] = Math.round((out[l.status] + l.qty) * 1000) / 1000;
  return out;
}

/** ชื่อกล่องที่โชว์: ชื่อที่ตั้ง (ตามภาษา) หรือรหัสกล่อง */
export const qcBoxName = (code: string, c: Pick<QcBoxCount, "label" | "label_en"> | null | undefined, en = false) =>
  (en ? c?.label_en || c?.label : c?.label) || code;
