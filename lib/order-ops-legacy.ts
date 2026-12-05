// ============================================================
// ย้ายข้อมูลจากแอปเก่า "Order Instruction Manager" (Google Sheet + Worker) → คำสั่งพิเศษ / รอสินค้า (สเปกข้อ 7.1)
//   ไฟล์นี้ = กติกาแปลงข้อมูลล้วน (ไม่แตะฐานข้อมูล · เทสต์ได้) — ตัวดึง/บันทึกอยู่ lib/order-ops-legacy-server.ts
//   - กันซ้ำ: legacy_ref = รหัสคงที่จาก เวลา+เลขออเดอร์+คำสั่ง+ข้อความ+โน้ต (ไม่ใช้เลขแถวชีต เพราะแถวขยับได้)
//     แถวที่เหมือนกันทุกช่อง → ต่อท้าย #2 #3 (ไม่หายไปเป็นแถวเดียว)
//   - เวลาในแอปเก่าเป็นเวลาสากล (UTC) รูปแบบ dd/mm/yyyy hh:mm (เช็กแล้ว: ส่วนใหญ่ 00-07 น. = 07-14 น. ไทย)
//   - ข้อความ (message): ติ๊กสลัก = ชื่อสลัก · มีคำสั่งการ์ด = ข้อความการ์ด · คำสั่งอื่น = รายละเอียดคำสั่ง · ไม่มีคำสั่ง = ลงหมายเหตุ
// ============================================================

import { cleanOrderNo, splitLegacyCommand, type CommandDetail } from "./order-ops";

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

/** เดือน (เวลาไทย) ของแถว — ใช้สรุปรายเดือนในหน้าทดลองย้าย */
export function thMonth(iso: string | null): string {
  if (!iso) return "ไม่ทราบ";
  return new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 7);
}
