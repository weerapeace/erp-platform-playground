/**
 * แม่แบบพิมพ์ฉลากบาร์โค้ด/QR ที่เก็บในระบบ (ใช้ร่วมทุกเครื่อง ทั้งทีม) — กติกาล้วน (pure) ไม่แตะฐานข้อมูล
 *   ที่เก็บ = china_app_settings skey "barcode_label_templates" (ที่เก็บค่าตั้งกลางเดิม · ไม่สร้างตารางใหม่)
 *   ⭐ ค่าเริ่มต้น = ต่อผู้ใช้ skey "barcode_tpl_default:<user id>" (คนละคนตั้งคนละแบบได้)
 *   ลบ = ลบแบบเก็บไว้ (deleted_at) → กู้คืนได้จากปุ่มย้อนกลับ · บันทึกชื่อซ้ำ = ทับของเดิม (ฟื้นตัวที่ลบไปด้วย)
 * API: /api/barcode-templates · ฝั่งหน้าจอ: components/barcode-print/use-templates.ts
 */
import type { PrintOpts } from "@/components/barcode-print/labels";

export const TEMPLATES_SKEY = "barcode_label_templates";
export const defaultSkey = (userId: string) => `barcode_tpl_default:${userId}`;
export const MAX_TEMPLATES = 200;
export const MAX_NAME = 60;

export type TplRow = { name: string; opts: PrintOpts; updated_at: string; updated_by: string | null; deleted_at?: string | null };
export type TplOp =
  | { op: "save"; name: string; opts: PrintOpts }
  | { op: "rename"; name: string; to: string }
  | { op: "delete"; name: string }
  | { op: "restore"; name: string }
  | { op: "import"; items: { name: string; opts: PrintOpts }[] };
export type TplResult = { list: TplRow[]; before: TplRow | null; after: TplRow | null; error?: string };

export const cleanName = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);

/** อ่านค่าจากฐานข้อมูล (อะไรก็ได้) → รายการที่ใช้ได้ */
export function parseTemplates(raw: unknown): TplRow[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: TplRow[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const name = cleanName(r?.name);
    if (!name || seen.has(name) || !r.opts || typeof r.opts !== "object") continue;
    seen.add(name);
    out.push({ name, opts: r.opts as PrintOpts, updated_at: String(r.updated_at ?? ""), updated_by: (r.updated_by as string | null) ?? null, deleted_at: (r.deleted_at as string | null) ?? null });
  }
  return out;
}

export const liveTemplates = (list: TplRow[]) => list.filter((t) => !t.deleted_at);

/** ทำ 1 คำสั่งกับรายการ — คืนรายการใหม่ + ก่อน/หลัง (ไว้ลงประวัติ) · error = ไม่เปลี่ยนอะไร */
export function applyTplOp(list: TplRow[], op: TplOp, who: string | null, now: string): TplResult {
  const find = (n: string) => list.find((t) => t.name === n) ?? null;
  const fail = (error: string): TplResult => ({ list, before: null, after: null, error });
  switch (op.op) {
    case "save": {
      const name = cleanName(op.name);
      if (!name) return fail("ตั้งชื่อแม่แบบก่อน");
      if (!op.opts || typeof op.opts !== "object") return fail("ข้อมูลแม่แบบไม่ถูกต้อง");
      const before = find(name);
      if (!before && liveTemplates(list).length >= MAX_TEMPLATES) return fail(`แม่แบบเต็มแล้ว (${MAX_TEMPLATES})`);
      const after: TplRow = { name, opts: op.opts, updated_at: now, updated_by: who, deleted_at: null };
      return { list: before ? list.map((t) => (t.name === name ? after : t)) : [...list, after], before, after };
    }
    case "rename": {
      const from = cleanName(op.name), to = cleanName(op.to);
      const before = find(from);
      if (!before || before.deleted_at) return fail("ไม่พบแม่แบบนี้");
      if (!to) return fail("ตั้งชื่อใหม่ก่อน");
      if (to === from) return { list, before, after: before };
      const clash = find(to);
      if (clash && !clash.deleted_at) return fail(`มีแม่แบบชื่อ "${to}" อยู่แล้ว`);
      const after: TplRow = { ...before, name: to, updated_at: now, updated_by: who };
      return { list: list.filter((t) => t.name !== to).map((t) => (t.name === from ? after : t)), before, after };
    }
    case "delete": case "restore": {
      const name = cleanName(op.name);
      const before = find(name);
      if (!before) return fail("ไม่พบแม่แบบนี้");
      const after: TplRow = { ...before, deleted_at: op.op === "delete" ? now : null, updated_at: now, updated_by: who };
      return { list: list.map((t) => (t.name === name ? after : t)), before, after };
    }
    case "import": {
      // ย้ายแม่แบบที่เคยจำไว้ในเครื่อง → ระบบ (เฉพาะชื่อที่ยังไม่มี · ไม่ทับของทีม)
      let next = list;
      for (const it of op.items ?? []) {
        const name = cleanName(it?.name);
        if (!name || !it.opts || next.some((t) => t.name === name) || liveTemplates(next).length >= MAX_TEMPLATES) continue;
        next = [...next, { name, opts: it.opts, updated_at: now, updated_by: who, deleted_at: null }];
      }
      return { list: next, before: null, after: null };
    }
  }
}
