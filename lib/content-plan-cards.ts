/**
 * 🧭 การ์ดแผนในปฏิทินคอนเทนต์ — กติกาบริสุทธิ์ (ไม่แตะฐานข้อมูล · ใช้ได้ทั้งหน้าเว็บ/เซิร์ฟเวอร์/เทสต์)
 * --------------------------------------------------------------------------
 * แผน = แถวเดิมใน erp_creative_content (ตารางเดียวกับโพสต์จริง) ที่ plan_state = 'plan'
 *   ข้อเสนอ AI = plan_state = 'proposal' (การ์ดชมพู รอ รับ/ไม่รับ — ที่อื่นในระบบไม่เห็น เพราะ API กรองออกเป็นค่าเริ่มต้น)
 *   โพสต์จริง = plan_state ว่าง
 * "เปลี่ยนเป็นของจริง" = ล้าง plan_state อย่างเดียว → ชื่อ/แบรนด์/วัน/ช่องทาง/สินค้า/บรีฟ ติดไปครบ · ย้อนกลับ = ใส่ 'plan' คืน
 * รอบเทมเพลตประจำ (การ์ดส้ม) ไม่ใช่แถวในตารางนี้ — มาจาก lib/content-plan-recurring-rules
 * เจ้าของเลือก widget 2026-12-14 (ข้อ 1-9 + A, B, C) · หน้าจอ: app/tasks/content-calendar/plan-cards/*
 */

export type PlanState = "plan" | "proposal";
/** หน้าตาการ์ดบนปฏิทิน */
export type PlanCardKind = "real" | "plan" | "overdue" | "proposal" | "recurring";

type PlanLike = { plan_state?: string | null; scheduled_at?: string | null; status?: string | null };

/**
 * ตัวกรอง PostgREST "ซ่อนข้อเสนอ AI" (เหลือโพสต์จริง + แผน) — ใช้ `.or(NOT_PROPOSAL_OR)` ทุกที่ที่อ่าน erp_creative_content เป็นรายการ/รายงาน
 * ห้ามใช้ `.neq("plan_state","proposal")` — ตัดแถว plan_state ว่าง (= โพสต์จริงทั้งหมด) ทิ้ง · นับเฉพาะโพสต์จริง (สถิติการโพสต์) ใช้ `.is("plan_state", null)`
 * อ่านทีละ id / ลบ / ย้าย / เลขรัน / กันสร้างซ้ำ → ไม่ต้องกรอง (ต้องเห็นทุกแถว)
 */
export const NOT_PROPOSAL_OR = "plan_state.is.null,plan_state.eq.plan";

export const isPlanRow = (c: PlanLike) => c.plan_state === "plan";
export const isProposalRow = (c: PlanLike) => c.plan_state === "proposal";

/** แผนเลยวันแล้วยังไม่เปลี่ยนเป็นของจริง (วันก่อนวันนี้ตามเวลาไทย · ยกเลิกแล้วไม่นับ) */
export function isPlanOverdue(c: PlanLike, todayKey: string): boolean {
  if (!isPlanRow(c) || c.status === "cancelled" || !c.scheduled_at) return false;
  return c.scheduled_at.slice(0, 10) < todayKey;
}

export function planCardKind(c: PlanLike, todayKey: string): PlanCardKind {
  if (isProposalRow(c)) return "proposal";
  if (isPlanRow(c)) return isPlanOverdue(c, todayKey) ? "overdue" : "plan";
  return "real";
}

/** สีการ์ด (Tailwind) — ม่วงเส้นประ = แผน · เขียวทึบ = ของจริง · แดง = แผนเลยกำหนด · ชมพูเส้นประ = AI เสนอ · ส้มเส้นประ = รอบเทมเพลตประจำ */
export const PLAN_CARD_CLS: Record<PlanCardKind, string> = {
  real: "bg-emerald-50 border-emerald-300 text-emerald-900",
  plan: "bg-violet-50 border-violet-400 border-dashed text-violet-800",
  overdue: "bg-rose-50 border-rose-400 border-[1.5px] text-rose-800",
  proposal: "bg-pink-50 border-pink-400 border-dashed text-pink-800",
  recurring: "bg-amber-50 border-amber-400 border-dashed text-amber-800",
};

export const PLAN_CARD_LABEL: Record<PlanCardKind, { th: string; en: string }> = {
  real: { th: "ของจริง", en: "Real post" },
  plan: { th: "แผน", en: "Plan" },
  overdue: { th: "แผนเลยกำหนด", en: "Overdue plan" },
  proposal: { th: "AI เสนอ", en: "AI idea" },
  recurring: { th: "จากเทมเพลตประจำ", en: "From a recurring template" },
};

/** ชุดแก้ไขตอน "เปลี่ยนเป็นของจริง" + ชุดย้อนกลับ */
export const makeRealPatch = () => ({ plan_state: null as PlanState | null });
export const undoMakeRealPatch = () => ({ plan_state: "plan" as PlanState });
/** รับข้อเสนอ AI → เป็นแผน (หรือเป็นของจริงเลย) */
export const acceptProposalPatch = (asReal: boolean) => ({ plan_state: asReal ? null : ("plan" as PlanState) });

/** ประเภทโพสต์ที่เลือกไว้ (เก็บเป็นข้อความคั่นจุลภาค) */
export const postTypesOf = (v: string | null | undefined) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
