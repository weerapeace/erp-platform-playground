// ============================================================
// ย้ายข้อมูลจากแอปเก่า "Order Instruction Manager" (Google Sheet + Worker) → คำสั่งพิเศษ / รอสินค้า (สเปกข้อ 7.1)
//   ไฟล์นี้ = กติกาแปลงข้อมูลล้วน (ไม่แตะฐานข้อมูล · เทสต์ได้) — ตัวดึง/บันทึกอยู่ lib/order-ops-legacy-server.ts
//   - กันซ้ำ: legacy_ref = รหัสคงที่จาก เวลา+เลขออเดอร์+คำสั่ง+ข้อความ+โน้ต (ไม่ใช้เลขแถวชีต เพราะแถวขยับได้)
//     แถวที่เหมือนกันทุกช่อง → ต่อท้าย #2 #3 (ไม่หายไปเป็นแถวเดียว)
//   - เวลาในแอปเก่าเป็นเวลาสากล (UTC) รูปแบบ dd/mm/yyyy hh:mm (เช็กแล้ว: ส่วนใหญ่ 00-07 น. = 07-14 น. ไทย)
//   - ข้อความ (message): ติ๊กสลัก = ชื่อสลัก · มีคำสั่งการ์ด = ข้อความการ์ด · คำสั่งอื่น = รายละเอียดคำสั่ง · ไม่มีคำสั่ง = ลงหมายเหตุ
// ============================================================

import { cleanOrderNo, mapLegacyRepairStatus, mapLegacyReturnStatus, splitLegacyCommand, type CommandDetail, type RepairStatus, type ReturnStatus } from "./order-ops";

export const LEGACY_APP_URL = "https://order-instruction-manager.weerapeace.workers.dev";
/** ชื่อผู้สร้างของแถวที่ย้ายมา — ใช้แยก "แถวจากแอปเก่า" ตอนย้อนการย้าย */
export const LEGACY_IMPORT_BY = "ย้ายจากแอปเก่า";
export const LEGACY_INS_PREFIX = "oim:";
export const LEGACY_WAIT_PREFIX = "oimw:";

export type LegacyInstruction = {
  rowNumber?: number; timestamp?: string; orderNo?: string; command?: string; message?: string; note?: string;
  status?: string; engraveType?: string; engravePosition?: string; engraveCheck?: boolean | string;
};
export type LegacyWait = { rowNumber?: number; timestamp?: string; platform?: string; customerName?: string; sku?: string; informStatus?: boolean | string; note?: string };

export type MappedInstruction = {
  legacy_ref: string; order_no: string; order_ok: boolean; commands: string[]; command_details: Record<string, CommandDetail>;
  engrave: boolean; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null;
  note: string | null; status: "done" | "todo"; done_at: string | null; print_count: number; created_at: string | null;
};
export type MappedWait = { legacy_ref: string; platform: string | null; customer_name: string | null; sku: string | null; note: string | null; informed: boolean; informed_at: string | null; created_at: string | null };

const s = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const yes = (v: unknown) => v === true || s(v).toLowerCase() === "true";

/** dd/mm/yyyy hh:mm (UTC) → ISO · อ่านไม่ออก = null */
export function parseLegacyTime(raw: string | null | undefined): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s(raw));
  if (!m) return null;
  const [d, mo, y, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)];
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return new Date(Date.UTC(y, mo - 1, d, h, mi)).toISOString();
}

/** แฮชสั้นคงที่ (FNV-1a 32 บิต · base36) — ใช้ทำ legacy_ref */
export function stableHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** เลขออเดอร์จากช่องแอปเก่า: คำแรก (บางแถวพิมพ์โน้ตต่อท้าย) · คำแรกไม่มีตัวเลขเลย = ไม่ใช่เลขออเดอร์ (เก็บข้อความทั้งช่องไว้) */
export function legacyOrderNo(raw: string | null | undefined): { order_no: string; ok: boolean; rest: string | null } {
  const full = s(raw);
  const first = cleanOrderNo(full);
  if (!/\d{4,}/.test(first)) return { order_no: full.slice(0, 80) || "-", ok: false, rest: null };
  const rest = full.slice(first.length).trim();
  return { order_no: first, ok: true, rest: rest || null };
}

/** ใส่ #2 #3 ให้แถวที่ได้รหัสซ้ำกัน (แถวที่เหมือนกันทุกช่อง) */
function refMaker(prefix: string) {
  const seen = new Map<string, number>();
  return (key: string) => {
    const base = prefix + stableHash(key);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  };
}

export function mapLegacyInstructions(rows: LegacyInstruction[]): MappedInstruction[] {
  // เรียงตามเลขแถวเก่า → ลำดับ #2 #3 คงที่ทุกรอบ
  const sorted = [...rows].sort((a, b) => (Number(a.rowNumber) || 0) - (Number(b.rowNumber) || 0));
  const ref = refMaker(LEGACY_INS_PREFIX);
  return sorted.map((r) => {
    const created = parseLegacyTime(r.timestamp);
    const on = legacyOrderNo(r.orderNo);
    const msg = s(r.message);
    const all = splitLegacyCommand(r.command);
    const engrave = yes(r.engraveCheck) || all.includes("สลักชื่อ");
    const commands = all.filter((c) => c !== "สลักชื่อ");
    const details: Record<string, CommandDetail> = {};
    const notes: string[] = [];
    if (msg && !yes(r.engraveCheck)) {
      const card = commands.find((c) => c.includes("การ์ด"));
      if (card) details[card] = { message: msg };
      else if (commands[0]) details[commands[0]] = { text: msg };
      else notes.push(`ข้อความ: ${msg}`);
    }
    if (s(r.note)) notes.push(s(r.note));
    if (on.rest) notes.push(`ช่องออเดอร์เดิม: ${on.rest}`);
    const status = s(r.status);
    const done = status === "เสร็จ" || status === "พิมพ์แล้ว";
    return {
      legacy_ref: ref([s(r.timestamp), s(r.orderNo), s(r.command), msg, s(r.note)].join("|")),
      order_no: on.order_no, order_ok: on.ok,
      commands, command_details: details,
      engrave, engrave_text: engrave ? msg || null : null,
      engrave_type: engrave ? s(r.engraveType) || null : null, engrave_position: engrave ? s(r.engravePosition) || null : null,
      note: notes.join("\n").slice(0, 2000) || null,
      status: done ? "done" : "todo", done_at: done ? created : null,
      print_count: status === "พิมพ์แล้ว" ? 1 : 0,
      created_at: created,
    };
  });
}

export function mapLegacyWaitlist(rows: LegacyWait[]): MappedWait[] {
  const sorted = [...rows].sort((a, b) => (Number(a.rowNumber) || 0) - (Number(b.rowNumber) || 0));
  const ref = refMaker(LEGACY_WAIT_PREFIX);
  return sorted.map((r) => {
    const created = parseLegacyTime(r.timestamp);
    const informed = yes(r.informStatus);
    return {
      legacy_ref: ref([s(r.timestamp), s(r.platform), s(r.customerName), s(r.sku), s(r.note)].join("|")),
      platform: s(r.platform) || null, customer_name: s(r.customerName) || null, sku: s(r.sku) || null, note: s(r.note) || null,
      informed, informed_at: informed ? created : null, created_at: created,
    };
  });
}

/* ───────────── แอปเก่า "Repair & Return Manager" → งานซ่อม / ของคืน (สเปก 6 ธ.ค. 2.1) ─────────────
 * รหัสกันซ้ำ = ID ของแอปเก่า (UUID คงที่) · ของคืนออเดอร์เดียวกันหลายแถว = รวมเป็น 1 ใบ (หน้ารับคืนจำกัด 1 ใบ/ออเดอร์)
 * เวลา 2 แบบ: "yyyy-mm-dd hh:mm" และ "m/d/yyyy h:mm:ss" (เดือนขึ้นก่อน) — ถือเป็นเวลาสากล (UTC) เหมือนแอปคำสั่งพิเศษ
 * สลิป (รูป base64 ในชีต) ไม่ได้ย้าย — จดในหมายเหตุว่า "มีรูปสลิปในแอปเก่า" */
export const LEGACY_RR_URL = "https://repair-return-manager.weerapeace.workers.dev";
export const LEGACY_REPAIR_PREFIX = "rrm:";
export const LEGACY_RETURN_PREFIX = "rrr:";

export type LegacyRepair = {
  ID?: string; CreatedAt?: string; OrderNo?: string; SKU?: string; Qty?: number | string; RepairTopic?: string; RepairDetail?: string; RepairStatus?: string;
  PackConfirmed?: boolean | string; PackConfirmedAt?: string; ReturnConfirmed?: boolean | string; ReturnConfirmedAt?: string; ReturnDate?: string;
  ReplacementSKU?: string; ShippingCharge?: string | number; ShippingRefund?: string | number; BankInfo?: string; ShippingAddress?: string; Note?: string; SlipUrl?: string;
};
export type LegacyReturn = {
  ID?: string; CreatedAt?: string; OrderNo?: string; SKU?: string; Qty?: number | string; CheckedPacking?: boolean | string; CheckedPackingAt?: string;
  CancelledZORT?: boolean | string; CancelledZORTAt?: string; Status?: string; Note?: string;
};
export type MappedCase = {
  legacy_ref: string; kind: "repair" | "return"; order_no: string; order_ok: boolean; sku: string | null; qty: number;
  topic: string | null; detail: string | null; resolution: string | null; status: RepairStatus | ReturnStatus; replacement_sku: string | null;
  shipping_charge: number | null; shipping_refund: number | null; bank_info: string | null; shipping_address: string | null; return_date: string | null;
  packed_at: string | null; shipped_back_at: string | null; checked_at: string | null; zort_cancelled_at: string | null; note: string | null; created_at: string | null;
};

/** เวลาแอปซ่อม/คืน: "2026-12-01 07:21" หรือ "4/28/2026 13:16:44" (เดือน/วัน) → ISO (UTC) · ปี พ.ศ. แปลงให้ · อ่านไม่ออก = null */
export function parseRrTime(raw: unknown): string | null {
  const t = s(raw);
  let y: number, mo: number, d: number, h: number, mi: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(t);
  if (iso) [y, mo, d, h, mi] = [Number(iso[1]), Number(iso[2]), Number(iso[3]), Number(iso[4] ?? 0), Number(iso[5] ?? 0)];
  else {
    const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(t);
    if (!us) return null;
    [mo, d, y, h, mi] = [Number(us[1]), Number(us[2]), Number(us[3]), Number(us[4] ?? 0), Number(us[5] ?? 0)];
  }
  if (y > 2400) y -= 543;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  return new Date(Date.UTC(y, mo - 1, d, h, mi)).toISOString();
}
const money = (v: unknown): number | null => { const t = s(v).replace(/[,฿\s]/g, ""); const n = Number(t); return t && Number.isFinite(n) ? n : null; };
const qtyOf = (v: unknown) => Math.max(1, Math.round(Number(v) || 1));
const dateOnly = (iso: string | null) => (iso ? new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10) : null);
const rrRef = (prefix: string, r: { ID?: string; CreatedAt?: string; OrderNo?: string; SKU?: string }) => prefix + (s(r.ID) || stableHash([s(r.CreatedAt), s(r.OrderNo), s(r.SKU)].join("|")));

export function mapLegacyRepairs(rows: LegacyRepair[]): MappedCase[] {
  return rows.filter((r) => s(r.ID) || s(r.OrderNo)).map((r) => {
    const created = parseRrTime(r.CreatedAt);
    const packed = yes(r.PackConfirmed);
    const back = yes(r.ReturnConfirmed);
    const st = mapLegacyRepairStatus(r.RepairStatus, packed);
    const o = legacyOrderNo(r.OrderNo);
    const notes = [s(r.Note), o.rest ?? "", s(r.SlipUrl) ? "มีรูปสลิปในแอปเก่า" : ""].filter(Boolean);
    return {
      legacy_ref: rrRef(LEGACY_REPAIR_PREFIX, r),
      kind: "repair", order_no: o.order_no, order_ok: o.ok, sku: s(r.SKU) || null, qty: qtyOf(r.Qty),
      topic: s(r.RepairTopic) || null, detail: s(r.RepairDetail) || null, resolution: st.resolution, status: st.status,
      replacement_sku: s(r.ReplacementSKU) || null, shipping_charge: money(r.ShippingCharge), shipping_refund: money(r.ShippingRefund),
      bank_info: s(r.BankInfo) || null, shipping_address: s(r.ShippingAddress) || null, return_date: dateOnly(parseRrTime(r.ReturnDate)),
      packed_at: packed ? parseRrTime(r.PackConfirmedAt) ?? created : null,
      shipped_back_at: back ? parseRrTime(r.ReturnConfirmedAt) ?? parseRrTime(r.ReturnDate) ?? created : null,
      checked_at: null, zort_cancelled_at: null, note: notes.join(" · ") || null, created_at: created,
    };
  });
}

/** ของคืน — แถวเลขออเดอร์เดียวกันรวมเป็น 1 ใบ (SKU แรก = ตัวหลัก · ที่เหลือจดในหมายเหตุ · จำนวนรวมกัน) */
export function mapLegacyReturns(rows: LegacyReturn[]): MappedCase[] {
  const groups = new Map<string, LegacyReturn[]>();
  const sorted = rows.filter((r) => s(r.ID) || s(r.OrderNo))
    .sort((a, b) => (parseRrTime(a.CreatedAt) ?? "").localeCompare(parseRrTime(b.CreatedAt) ?? "") || s(a.ID).localeCompare(s(b.ID)));
  for (const r of sorted) {
    const o = legacyOrderNo(r.OrderNo);
    const key = o.ok ? o.order_no : "id:" + s(r.ID);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()].map((g): MappedCase => {
    const r = g[0];
    const o = legacyOrderNo(r.OrderNo);
    const checked = g.every((x) => yes(x.CheckedPacking));
    const zort = g.every((x) => yes(x.CancelledZORT));
    const closed = g.every((x) => mapLegacyReturnStatus(x.Status, yes(x.CheckedPacking)) === "closed");
    const created = parseRrTime(r.CreatedAt);
    const extra = g.slice(1).map((x) => "+ " + (s(x.SKU) || "-") + " ×" + qtyOf(x.Qty));
    const notes = [...new Set(g.map((x) => s(x.Note)).filter(Boolean))];
    return {
      legacy_ref: rrRef(LEGACY_RETURN_PREFIX, r),
      kind: "return", order_no: o.order_no, order_ok: o.ok, sku: s(r.SKU) || null, qty: g.reduce((a, x) => a + qtyOf(x.Qty), 0),
      topic: null, detail: null, resolution: null, status: closed ? "closed" : checked ? "checked" : "received", replacement_sku: null,
      shipping_charge: null, shipping_refund: null, bank_info: null, shipping_address: null, return_date: null, packed_at: null, shipped_back_at: null,
      checked_at: checked ? parseRrTime(r.CheckedPackingAt) ?? created : null,
      zort_cancelled_at: zort ? parseRrTime(r.CancelledZORTAt) ?? created : null,
      note: [...notes, o.rest ?? "", extra.length ? "สินค้าอื่นในออเดอร์เดียวกัน: " + extra.join(" ") : ""].filter(Boolean).join(" · ") || null,
      created_at: created,
    };
  });
}

/** เดือน (เวลาไทย) ของแถว — ใช้สรุปรายเดือนในหน้าทดลองย้าย */
export function thMonth(iso: string | null): string {
  if (!iso) return "ไม่ทราบ";
  return new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 7);
}
