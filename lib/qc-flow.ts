/**
 * ผังของเข้า–ออก QC (pure · เทสต์ได้) — เจ้าของเลือก 2026-12-19 แบบ A + ข้อเสนอ 1-6
 *
 * 12 ทาง = ทุกปุ่ม/ระบบที่ทำให้ของ "เข้า" หรือ "ออก" จากโกดัง QC (สำรวจจากโค้ดจริง)
 * ตัวเลขนับจาก "ประวัติจริง":
 *   ช่างส่งงาน   = ตาราง wo_submissions (ยอดส่งงานเข้าคิวรอ QC)
 *   ทางอื่น ๆ    = audit_logs (qc.* · online_receive.qc) ที่ปุ่มในหน้า QC / หน้ารับสินค้าออนไลน์จดไว้
 * ⚠️ รับเข้าออนไลน์เรียกตัวรับเข้า QC ตัวเดียวกัน → ถูกนับใน "QC กดรับเข้าชั้น" ด้วย (ทางออนไลน์ = ส่วนหนึ่งของทางรับเข้า)
 * เพิ่มปุ่มเข้า/ออก QC ใหม่ → เพิ่มทางที่นี่ + เส้นในทะเบียนแผนผังกลาง lib/flow-map.ts
 * ใช้ที่: app/api/qc-warehouse/flow/route.ts · app/master/qc-warehouse/flow-card.tsx
 */

export type QcFlowDir = "in" | "out";
export type QcFlowKey =
  | "submit" | "receive" | "online" | "manual" | "repair_back" | "unship"
  | "ship" | "repair" | "return_worker" | "return_queue" | "delete" | "move";

export type QcFlowPath = {
  key: QcFlowKey; dir: QcFlowDir;
  th: string; en: string;
  /** บรรทัดเล็ก: ทำที่ไหน / มีผลอะไร */
  subTh: string; subEn: string;
  /** ปุ่มลัด (ข้อเสนอ 6) */
  go: { th: string; en: string; to: "queue" | "shop" | "repairing" | "defect" | "add" | "online" | "board" | "history" };
};

export const QC_FLOW_PATHS: QcFlowPath[] = [
  { key: "submit", dir: "in", th: "ช่างส่งงาน → คิวรอ QC", en: "Craftsman submits → QC queue", subTh: "บอร์ดจ่ายงาน · ระบบทำเอง", subEn: "Work board · automatic", go: { th: "ดูคิวรอ QC", en: "Open queue", to: "queue" } },
  { key: "receive", dir: "in", th: "QC กดรับเข้าชั้น (ดี/เสีย)", en: "QC receives onto shelf", subTh: "หน้า QC · ของดีเข้าคลังสำเร็จเอง", subEn: "QC page · good goes to FG stock", go: { th: "รับเข้า", en: "Receive", to: "queue" } },
  { key: "online", dir: "in", th: "รับเข้าออนไลน์ผ่าน QC", en: "Online receive via QC", subTh: "หน้ารับสินค้าออนไลน์ · LINE", subEn: "Online receive page · LINE", go: { th: "เปิดหน้ารับออนไลน์", en: "Open online receive", to: "online" } },
  { key: "manual", dir: "in", th: "ใส่ของเข้าชั้นเอง / ยอดยกมา", en: "Add to shelf manually", subTh: "หน้า QC · นำเข้าหลายรายการ", subEn: "QC page · bulk import", go: { th: "ใส่ของเข้าชั้น", en: "Add to shelf", to: "add" } },
  { key: "repair_back", dir: "in", th: "ซ่อมเสร็จกลับมา", en: "Back from repair", subTh: "ของเสีย → ของดี", subEn: "Defect → good", go: { th: "ดูที่กำลังซ่อม", en: "View in repair", to: "repairing" } },
  { key: "unship", dir: "in", th: "ย้อนการส่งออก", en: "Undo shipping", subTh: "กลับขึ้นชั้น", subEn: "Back on the shelf", go: { th: "ดูประวัติ", en: "History", to: "history" } },
  { key: "ship", dir: "out", th: "ส่งออก (คลังขาย / ขายเลย)", en: "Ship out (sales stock / sold)", subTh: "สต็อกตัดตอนใบขายกดจัดส่งแล้ว", subEn: "Stock cut when invoice is shipped", go: { th: "ไปหน้าช้อป", en: "Open shop view", to: "shop" } },
  { key: "repair", dir: "out", th: "ส่งซ่อม", en: "Send to repair", subTh: "ยังอยู่ในระบบ สถานะกำลังซ่อม", subEn: "Still listed as in repair", go: { th: "ดูที่กำลังซ่อม", en: "View in repair", to: "repairing" } },
  { key: "return_worker", dir: "out", th: "คืนงานให้ช่าง", en: "Return to craftsman", subTh: "ลดยอดรับคืน + ดึงค่าแรงกลับ", subEn: "Lowers received qty + takes labour back", go: { th: "ดูคิวรอ QC", en: "Open queue", to: "queue" } },
  { key: "return_queue", dir: "out", th: "ย้ายกลับไปคิวรอ QC", en: "Back to QC queue", subTh: "ถอยการรับเข้า", subEn: "Undo a receive", go: { th: "ดูคิวรอ QC", en: "Open queue", to: "queue" } },
  { key: "delete", dir: "out", th: "แอดมินลบรายการ", en: "Deleted by admin", subTh: "มีประวัติ", subEn: "Kept in history", go: { th: "ดูประวัติ", en: "History", to: "history" } },
  { key: "move", dir: "out", th: "ย้ายชั้น / เปลี่ยนเป็นของเสีย", en: "Move shelf / mark defect", subTh: "อยู่ใน QC แต่เปลี่ยนที่/สถานะ", subEn: "Stays in QC, new shelf/status", go: { th: "ดูของเสีย", en: "View defects", to: "defect" } },
];

/** action ใน audit_logs ที่ต้องดึงมาคิด (wo_submissions แยกต่างหาก) */
export const QC_FLOW_ACTIONS = ["qc.receive", "online_receive.qc", "qc.add_manual", "qc.add_bulk", "qc.repair", "qc.unship", "qc.ship", "qc.return_worker", "qc.move", "qc.delete", "qc.defect"] as const;

export type QcAuditLite = { action: string; metadata: Record<string, unknown> | null };
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/** ประวัติ 1 แถว → ทางไหน + กี่ชิ้น · ไม่ใช่ทางเข้า/ออก = null (เช่น ยกเลิกส่งซ่อม) */
export function classifyQcAudit(a: QcAuditLite): { key: QcFlowKey; qty: number } | null {
  const m = a.metadata ?? {};
  switch (a.action) {
    case "qc.receive": return { key: "receive", qty: n(m.good) + n(m.bad) };
    case "online_receive.qc": {
      const bad = Array.isArray(m.bad) ? (m.bad as { qty?: unknown }[]).reduce((s, b) => s + n(b?.qty), 0) : n(m.bad);
      return { key: "online", qty: n(m.good) + bad };
    }
    case "qc.add_manual": return { key: "manual", qty: n(m.qty) };
    case "qc.add_bulk": return { key: "manual", qty: n(m.qty) || n(m.count) };
    case "qc.repair":
      if (m.sub === "send") return { key: "repair", qty: n(m.qty) };
      if (m.sub === "receive") return { key: "repair_back", qty: n(m.good) };
      return null;
    case "qc.unship": return { key: "unship", qty: n(m.qty) };
    case "qc.ship": return { key: "ship", qty: n(m.qty) };
    case "qc.return_worker": return { key: "return_worker", qty: n(m.qty) };
    case "qc.move": return m.sub === "return_queue" ? { key: "return_queue", qty: n(m.qty) } : { key: "move", qty: n(m.qty) };
    case "qc.defect": return { key: "move", qty: n(m.qty) };
    case "qc.delete": return { key: "delete", qty: n(m.qty) };
    default: return null;
  }
}

export type QcFlowStat = { key: QcFlowKey; events: number; qty: number; last: string | null; stale: number };
export const emptyStats = (): Record<QcFlowKey, QcFlowStat> =>
  Object.fromEntries(QC_FLOW_PATHS.map((p) => [p.key, { key: p.key, events: 0, qty: 0, last: null, stale: 0 }])) as Record<QcFlowKey, QcFlowStat>;

/** บวกเหตุการณ์ 1 ครั้งเข้าทางนั้น */
export function addEvent(stats: Record<QcFlowKey, QcFlowStat>, key: QcFlowKey, qty: number, at: string | null) {
  const s = stats[key]; s.events += 1; s.qty += Math.max(0, qty);
  if (at && (!s.last || at > s.last)) s.last = at;
}

/** ช่วงเวลา (ข้อเสนอ 5) → วันเริ่ม (ISO, เวลาไทย) · month = ตั้งแต่วันที่ 1 ของเดือนนี้ */
export type QcFlowRange = "today" | "7d" | "30d" | "month";
export const QC_FLOW_RANGES: QcFlowRange[] = ["today", "7d", "30d", "month"];
export function rangeStart(r: QcFlowRange, now = new Date()): string {
  // เวลาไทย UTC+7 — คิดวันที่ไทยก่อน แล้วถอยกลับเป็นเวลาสากล
  const th = new Date(now.getTime() + 7 * 3600_000);
  const y = th.getUTCFullYear(), mo = th.getUTCMonth(), d = th.getUTCDate();
  const startTh = r === "today" ? Date.UTC(y, mo, d) : r === "month" ? Date.UTC(y, mo, 1) : Date.UTC(y, mo, d - (r === "7d" ? 6 : 29));
  return new Date(startTh - 7 * 3600_000).toISOString();
}

/** ค้างเกินกี่วันถึงเตือนแดง (ข้อเสนอ 3) */
export const QC_STALE_DAYS = 7;
