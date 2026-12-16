/**
 * การจัดหน้าสตูดิโอวิดีโอโปรโมท (pure) — เจ้าของเลือก 2026-12-16 (เรื่อง ก + ข)
 *   locked = ล็อกจอ: แถบบน + แถบของในงาน + จอวิดีโอ อยู่กับที่ แผงซ้าย/ขวาเลื่อนในตัวเอง (ค่าเริ่ม = ล็อก)
 *   view   = มุมมอง: มาตรฐาน · โฟกัสจอ (ซ่อนแผงข้าง) · เน้นแถบเวลา · แผงเดียว (รวมซ้าย+ขวาเป็นแท็บ)
 *   จำรายคน: useUserPref("promo_video_layout", DEFAULT_PV_LAYOUT, parsePvLayout)
 */
export type PvView = "std" | "focus" | "timeline" | "one";
export type PvLayoutPref = { locked: boolean; view: PvView };

export const PV_VIEWS: readonly PvView[] = ["std", "focus", "timeline", "one"];
export const DEFAULT_PV_LAYOUT: PvLayoutPref = { locked: true, view: "std" };

/** ป้ายมุมมอง [ไทย, อังกฤษ, ไอคอน] */
export const PV_VIEW_LABEL: Record<PvView, readonly [string, string, string]> = {
  std: ["มาตรฐาน", "Standard", "columns"],
  focus: ["โฟกัสจอ", "Focus", "maximize"],
  timeline: ["เน้นแถบเวลา", "Timeline", "timeline"],
  one: ["แผงเดียว", "One panel", "layout-sidebar-right"],
};

export function parsePvLayout(raw: unknown): PvLayoutPref | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { locked?: unknown; view?: unknown };
  return {
    locked: typeof r.locked === "boolean" ? r.locked : DEFAULT_PV_LAYOUT.locked,
    view: typeof r.view === "string" && (PV_VIEWS as readonly string[]).includes(r.view) ? (r.view as PvView) : DEFAULT_PV_LAYOUT.view,
  };
}

/** แผงไหนโชว์ในมุมมองนั้น (PC) */
export function pvPanels(view: PvView): { left: boolean; right: boolean; merged: boolean } {
  if (view === "focus") return { left: false, right: false, merged: false };
  if (view === "one") return { left: false, right: false, merged: true };
  return { left: true, right: true, merged: false };
}

/** สัดส่วนความสูงแถบเวลาในโหมดล็อก (ส่วนที่เหลือ = จอวิดีโอ) */
export function pvTimelineShare(view: PvView): number {
  return view === "timeline" ? 0.5 : 0.34;
}
