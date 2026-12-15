/**
 * กลุ่มสถานะของปฏิทินคอนเทนต์ (ของกลาง · pure ไม่มี "use client" → ใช้ได้ทั้งหน้าจอและ test)
 *
 * เจ้าของเลือก 2026-12-15: ตัวกรองสถานะเหลือ 2 ปุ่มหลัก
 *   - ทั้งหมด  = ทุกใบ (ยกเลิกซ่อนไว้ ติ๊ก "รวมยกเลิก" ถึงเห็น)
 *   - กำลังทำ = ยังไม่ตั้งเวลา หรือยังลงไม่ครบทุกแพลตฟอร์ม
 *     (ตั้งเวลาแล้ว / ลงครบแล้ว / ยกเลิก ไม่อยู่ใน "กำลังทำ")
 * แต่ละปุ่มกด ▾ เลือกสถานะย่อยได้
 *
 * "ลงแล้ว" ดูจากติ๊กโพสต์แล้วรายแพลตฟอร์ม (post_status) ไม่ใช่ช่อง status
 * เพราะทีมติ๊กรายแพลตฟอร์มแต่สถานะยังค้าง "ร่าง" (เช็กข้อมูลจริง 2026-12-15)
 *
 * ใช้ที่: app/tasks/content-calendar/content-calendar.tsx
 */

export type SubStatus =
  | "plan" | "overdue" | "proposal" | "recurring"   // การ์ดแผน (lib/content-plan-cards)
  | "draft" | "ready" | "failed" | "partial"          // โพสต์จริงที่ยังไม่จบ
  | "scheduled" | "posted" | "cancelled";             // จบแล้ว / ยกเลิก

export type StatusGroup = "all" | "active";

export type SubStatusInput = {
  planKind?: "real" | "plan" | "overdue" | "proposal" | "recurring" | null;
  status: string;                       // draft / ready / scheduled / published / cancelled
  platforms: string[];                  // แพลตฟอร์มที่จะลง
  postStatus: Record<string, string>;   // posted / scheduled / skip / failed … ต่อแพลตฟอร์ม
  failed?: boolean;                     // คิวโพสต์อัตโนมัติล้มอย่างน้อย 1 แพลตฟอร์ม
};

/** สถานะย่อยของการ์ด 1 ใบ */
export function subStatusOf(e: SubStatusInput): SubStatus {
  const k = e.planKind;
  if (k === "plan" || k === "overdue" || k === "proposal" || k === "recurring") return k;
  if (e.status === "cancelled") return "cancelled";
  const ps = e.postStatus ?? {};
  const plats = e.platforms ?? [];
  const done = plats.filter((p) => ps[p] === "posted" || ps[p] === "skip").length;
  if (e.status === "published" || (plats.length > 0 && done === plats.length)) return "posted";
  if (done > 0) return "partial";
  if (e.failed) return "failed";
  if (e.status === "scheduled" || (plats.length > 0 && plats.every((p) => ps[p] === "scheduled" || ps[p] === "posted" || ps[p] === "skip"))) return "scheduled";
  if (e.status === "ready") return "ready";
  return "draft";
}

/** สถานะย่อยที่นับเป็น "กำลังทำ" */
export const ACTIVE_SUBS: ReadonlySet<SubStatus> = new Set<SubStatus>(["plan", "overdue", "proposal", "recurring", "draft", "ready", "failed", "partial"]);

/** ลำดับ + ป้าย + สี ของสถานะย่อย (ป้ายไทย/อังกฤษ) */
export const SUB_STATUS_META: { key: SubStatus; th: string; en: string; color: string }[] = [
  { key: "plan", th: "แผน", en: "Plan", color: "#8b5cf6" },
  { key: "overdue", th: "แผนเลยกำหนด", en: "Overdue plan", color: "#f43f5e" },
  { key: "proposal", th: "AI เสนอ", en: "AI idea", color: "#ec4899" },
  { key: "recurring", th: "เทมเพลตประจำ", en: "Recurring", color: "#f59e0b" },
  { key: "draft", th: "ร่าง", en: "Draft", color: "#94a3b8" },
  { key: "ready", th: "พร้อมโพสต์ (ยังไม่ตั้งเวลา)", en: "Ready (not scheduled)", color: "#0ea5e9" },
  { key: "failed", th: "โพสต์อัตโนมัติไม่สำเร็จ", en: "Auto-post failed", color: "#e11d48" },
  { key: "partial", th: "ลงแล้วบางแพลตฟอร์ม", en: "Posted on some", color: "#14b8a6" },
  { key: "scheduled", th: "ตั้งเวลาแล้ว", en: "Scheduled", color: "#3b82f6" },
  { key: "posted", th: "โพสต์แล้ว (ครบ)", en: "Posted (all)", color: "#10b981" },
  { key: "cancelled", th: "ยกเลิก", en: "Cancelled", color: "#64748b" },
];

/** สถานะย่อยที่โชว์ใต้ปุ่มแต่ละกลุ่ม */
export function subsOfGroup(g: StatusGroup): SubStatus[] {
  return g === "active"
    ? SUB_STATUS_META.map((m) => m.key).filter((k) => ACTIVE_SUBS.has(k))
    : SUB_STATUS_META.map((m) => m.key);
}

/**
 * ผ่านตัวกรองไหม
 * @param picked สถานะย่อยที่ติ๊ก (ว่าง = ทุกตัวในกลุ่ม)
 * @param withCancelled กลุ่ม "ทั้งหมด": รวมยกเลิกด้วยไหม (ติ๊กสถานะย่อย "ยกเลิก" เอง = เห็นเสมอ)
 */
export function passStatusGroup(sub: SubStatus, group: StatusGroup, picked: readonly SubStatus[], withCancelled: boolean): boolean {
  if (picked.length) return picked.includes(sub);
  if (group === "active") return ACTIVE_SUBS.has(sub);
  return sub !== "cancelled" || withCancelled;
}
