/**
 * ของกลาง — แยกบาร์โค้ดที่สแกนในงานจ่ายงานเหมา (จุดสแกน /station + ช่องสแกนหน้าแอดมิน)
 * สแกนลำดับไหนก็ได้ ระบบดูรูปแบบเองว่าเป็นอะไร:
 *   PJ-001   = งานเหมา 1 งาน (piecework_jobs.code)       — พิมพ์แปะผนัง/โต๊ะกลาง
 *   PJS-001  = ชุดงาน หลายขั้น (piecework_job_sets.code) — สแกนครั้งเดียวได้หลายงาน
 *   PWB-0001 = ชุดงานพร้อมเบิก (piecework_bundles.code · ใบสั่งผลิต+งาน+จำนวน) — สแกนแล้วแตะบัตร = เบิกเลย (lib/piecework-bundle)
 *   เลขบัตร RFID (ตัวเลข/hex ล้วน) = ไม่รู้จักที่นี่ → จุดสแกนถามเซิร์ฟเวอร์ (ไม่ส่งเลขบัตรไปเก็บในเครื่อง)
 *   ISG-019 / ISG-CM-1 / LOUIS-2 = บัตรพนักงาน (employees.employee_code เดิม — จับตรงตัวกับรายชื่อ)
 *   MO-2026-00012 / ลิงก์ QR ใบสั่งงานเดิม = ใบสั่งผลิต (ใช้ตัวอ่านกลาง lib/scan-code)
 * ตรวจ DB 2026-12-11: ไม่มี SKU/Parent/MO ขึ้นต้น PJ- · รหัสพนักงานไม่ชน SKU เลย
 * ⚠️ prefix PJ-/PJS- จองไว้ให้งานเหมา — ห้ามใช้ตั้งรหัสสินค้า/เอกสารอื่น (จดไว้ใน lib/scan-code ด้วย)
 */
import { parseScanned } from "@/lib/scan-code";
import { PW_BUNDLE_CODE_RE } from "@/lib/piecework-bundle";

export const PW_JOB_CODE_RE = /^PJ-\d+$/i;
export const PW_SET_CODE_RE = /^PJS-\d+$/i;

export type PwScanCtx = {
  jobs: { id: string; code?: string | null }[];
  sets: { id: string; code: string }[];
  people: { id: string; code?: string | null }[];
};
export type PwScanHit =
  | { kind: "job"; id: string; code: string }
  | { kind: "set"; id: string; code: string }
  | { kind: "person"; id: string; code: string }
  | { kind: "bundle"; code: string }
  | { kind: "mo"; code: string }
  | { kind: "unknown"; code: string };

const norm = (s: string) => s.trim().toUpperCase();

/** แยกข้อความที่สแกนได้ → งาน / ชุดงาน / พนักงาน / ใบสั่งผลิต · ไม่รู้จัก = ให้ผู้เรียกลองค้นเป็นใบสั่งผลิต */
export function pwClassifyScan(raw: string, ctx: PwScanCtx): PwScanHit {
  const s = norm(String(raw ?? ""));
  if (!s) return { kind: "unknown", code: "" };
  if (PW_BUNDLE_CODE_RE.test(s)) return { kind: "bundle", code: s };
  if (PW_SET_CODE_RE.test(s)) { const x = ctx.sets.find((v) => norm(v.code) === s); return x ? { kind: "set", id: x.id, code: s } : { kind: "unknown", code: s }; }
  if (PW_JOB_CODE_RE.test(s)) { const x = ctx.jobs.find((v) => v.code && norm(v.code) === s); return x ? { kind: "job", id: x.id, code: s } : { kind: "unknown", code: s }; }
  const p = ctx.people.find((v) => v.code && norm(v.code) === s);
  if (p) return { kind: "person", id: p.id, code: s };
  const parsed = parseScanned(String(raw));
  if (parsed.kind === "mo") return { kind: "mo", code: parsed.code };
  return { kind: "unknown", code: parsed.code || s };
}

/** รหัสถัดไป เช่น ["PJ-001","PJ-006"] → "PJ-007" (ใช้ตอนสร้างงาน/ชุดงานใหม่) */
export function pwNextCode(existing: (string | null | undefined)[], prefix: "PJ" | "PJS"): string {
  const re = prefix === "PJ" ? PW_JOB_CODE_RE : PW_SET_CODE_RE;
  const max = existing.reduce<number>((m, c) => (c && re.test(c.trim()) ? Math.max(m, Number(c.trim().split("-")[1]) || 0) : m), 0);
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}
