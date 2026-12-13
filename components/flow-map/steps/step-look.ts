/**
 * หน้าตาการ์ดขั้นงานในป๊อปเส้นทางงาน — ไอคอนขยับ (ระบบกลาง <Icon value="a:..."> · lib/icon-anim / lib/icon-scenes) + สีกล่องอ่อนประจำขั้น
 * ขั้นที่ไม่มีในรายการ = ไอคอนวงกลม สีอำพัน
 */
export const STEP_LOOK: Record<string, { icon: string; bg: string; fg: string }> = {
  ds:   { icon: "a:sc-palette",     bg: "#fdf2f8", fg: "#be185d" },
  qt:   { icon: "a:file-text",      bg: "#eff6ff", fg: "#1d4ed8" },
  so:   { icon: "a:clipboard-list", bg: "#eef2ff", fg: "#4338ca" },
  mo:   { icon: "a:sc-factory",     bg: "#fff7ed", fg: "#c2410c" },
  pr:   { icon: "a:shopping-cart",  bg: "#f0fdfa", fg: "#0f766e" },
  gr:   { icon: "a:sc-box",         bg: "#ecfdf5", fg: "#047857" },
  prep: { icon: "a:sc-scissors",    bg: "#fefce8", fg: "#a16207" },
  wo:   { icon: "a:send",           bg: "#fff7ed", fg: "#b45309" },
  sub:  { icon: "a:sc-needle",      bg: "#faf5ff", fg: "#7e22ce" },
  qc:   { icon: "a:shield-check",   bg: "#f0fdf4", fg: "#15803d" },
  bill: { icon: "a:receipt",        bg: "#f0f9ff", fg: "#0369a1" },
  dn:   { icon: "a:truck-delivery", bg: "#fff1f2", fg: "#be123c" },
  bn:   { icon: "a:cash",           bg: "#fefce8", fg: "#854d0e" },
};
export const stepLook = (id: string) => STEP_LOOK[id] ?? { icon: "a:circle", bg: "#fffbeb", fg: "#b45309" };

/** ความเร็วเส้นไหล (วินาทีต่อรอบ) — งานมาก = เร็ว · 0 = ไม่ไหล */
export function flowSpeed(n: number | null | undefined, max: number): number | null {
  if (!n || n <= 0 || max <= 0) return null;
  const r = Math.log10(1 + n) / Math.log10(1 + max);
  return Math.round((3.2 - 2.2 * r) * 10) / 10;
}
