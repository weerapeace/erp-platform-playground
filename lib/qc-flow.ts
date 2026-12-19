/**
 * ผังของเข้า–ออก QC (pure · เทสต์ได้) — เจ้าของเลือก 2026-12-19 แบบ A + ข้อเสนอ 1-6
 *
 * 12 ทาง = ทุกปุ่ม/ระบบที่ทำให้ของ "เข้า" หรือ "ออก" จากโกดัง QC (สำรวจจากโค้ดจริง)
 * ตัวเลขนับจาก "ประวัติจริง":
 *   ช่างส่งงาน   = ตาราง wo_submissions (ยอดส่งงานเข้าคิวรอ QC)
 *   ทางอื่น ๆ    = audit_logs (qc.* · online_receive.qc) ที่ปุ่มในหน้า QC / หน้ารับสินค้าออนไลน์จดไว้
 * ⚠️ รับเข้าออนไลน์เรียกตัวรับเข้า QC ตัวเดียวกัน → ถูกนับใน "QC กดรับเข้าชั้น" ด้วย (ทางออนไลน์ = ส่วนหนึ่งของทางรับเข้า)
 * ชื่อ/คำอธิบายทาง = label ของเส้นในทะเบียนแผนผังกลาง lib/flow-map.ts (แก้ที่นั่นที่เดียว การ์ด QC + หน้าแผนผังเปลี่ยนตาม)
 * เพิ่มปุ่มเข้า/ออก QC ใหม่ → เพิ่มเส้นในผังกลาง (ใส่ label) แล้วเพิ่มทางที่นี่ชี้ไปที่เส้นนั้น
 * ใช้ที่: app/api/qc-warehouse/flow/route.ts · app/master/qc-warehouse/flow-card.tsx
 */
import { FLOW_EDGES } from "@/lib/flow-map";

export type QcFlowDir = "in" | "out";
export type QcFlowKey =
  | "submit" | "receive" | "online" | "manual" | "repair_back" | "unship"
  | "ship" | "repair" | "return_worker" | "return_queue" | "delete" | "move";

export type QcFlowPath = {
  key: QcFlowKey; dir: QcFlowDir;
  /** เส้นในทะเบียนแผนผังกลาง (lib/flow-map.ts FLOW_EDGES) — ชื่อ/คำอธิบาย 2 ภาษาอ่านจาก label ของเส้นนั้น */
  edge: string;
  /** ปุ่มลัด (ข้อเสนอ 6) */
  go: { th: string; en: string; to: "queue" | "shop" | "repairing" | "defect" | "add" | "online" | "board" | "history" };
};

/** ทาง 12 ทาง (ลำดับในการ์ด) → เส้นในผังกลาง + ปุ่มลัด · ชื่อทางแก้ที่ lib/flow-map.ts ที่เดียว */
export const QC_FLOW_PATHS: QcFlowPath[] = [
  { key: "submit", dir: "in", edge: "X7", go: { th: "ดูคิวรอ QC", en: "Open queue", to: "queue" } },
  { key: "receive", dir: "in", edge: "X8", go: { th: "รับเข้า", en: "Receive", to: "queue" } },
  { key: "online", dir: "in", edge: "XQ1", go: { th: "เปิดหน้ารับออนไลน์", en: "Open online receive", to: "online" } },
  { key: "manual", dir: "in", edge: "XQ2", go: { th: "ใส่ของเข้าชั้น", en: "Add to shelf", to: "add" } },
  { key: "repair_back", dir: "in", edge: "XQ7", go: { th: "ดูที่กำลังซ่อม", en: "View in repair", to: "repairing" } },
  { key: "unship", dir: "in", edge: "XQ3", go: { th: "ดูประวัติ", en: "History", to: "history" } },
  { key: "ship", dir: "out", edge: "X9", go: { th: "ไปหน้าช้อป", en: "Open shop view", to: "shop" } },
  { key: "repair", dir: "out", edge: "XQ4", go: { th: "ดูที่กำลังซ่อม", en: "View in repair", to: "repairing" } },
  { key: "return_worker", dir: "out", edge: "X14", go: { th: "ดูคิวรอ QC", en: "Open queue", to: "queue" } },
  { key: "return_queue", dir: "out", edge: "XQ5", go: { th: "ดูคิวรอ QC", en: "Open queue", to: "queue" } },
  { key: "delete", dir: "out", edge: "XQ6", go: { th: "ดูประวัติ", en: "History", to: "history" } },
  { key: "move", dir: "out", edge: "XQ8", go: { th: "ดูของเสีย", en: "View defects", to: "defect" } },
];

/** ชื่อ/คำอธิบายของทาง จากผังกลาง (ไม่มี label = ใช้ชื่อเส้น) */
export function qcPathLabel(p: QcFlowPath): { th: string; en: string; sub: string; sub_en: string } {
  const e = FLOW_EDGES[p.edge];
  if (!e) return { th: p.key, en: p.key, sub: "", sub_en: "" };
  return e.label ?? { th: e.title, en: e.title, sub: "", sub_en: "" };
}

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
