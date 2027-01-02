/**
 * แจ้งเตือน "สิทธิ์เชื่อมร้านใกล้หมด" + "ต่ออายุกุญแจรายวันไม่สำเร็จ" (pure · เทสต์ lib/__tests__/platform-connection-alerts.test.ts)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-03 (widget): ข้อ 1 เตือนก่อนหมด 7 · 3 · 1 วัน + วันที่หมด · 2 กระดิ่งในแอปด้วย · 3 เตือนเมื่อต่ออายุไม่สำเร็จ · 4 รวม Shopee
 * ที่มา: Lazada ต่ออายุกุญแจใช้งาน (7 วัน) ได้เองทุกวัน แต่ "สิทธิ์เชื่อมร้าน" หมดตายตัว 30 วันนับจากวันกดเชื่อม (ต่อแล้วไม่ยืด — เช็กข้อมูลจริง 2026-12-03)
 *   → ต้องให้คนล็อกอินร้านใหม่ · Shopee: สิทธิ์ที่ร้านให้ ≤ 365 วัน (refresh_expires_at = ตัวที่หมดก่อน — shopeeReconnectBy)
 * ตัวส่ง = app/api/cron/lazada-token (วันละครั้ง 07:30) → กระดิ่ง (กฎ platform.connection_expiring) + LINE กลุ่มหลัก (สวิตช์ platform_connection_expiring)
 * วันละครั้ง → แต่ละเกณฑ์วันเด้งครั้งเดียว (ไม่ต้องจำว่าส่งแล้ว) · ต่ออายุไม่สำเร็จ = เตือนทุกวันจนกว่าจะหาย
 */

/** เหลือกี่วันถึงเตือน (0 = หมดวันนี้) */
export const CONNECTION_ALERT_DAYS = [7, 3, 1, 0] as const;
export const CONNECTION_ALERT_EVENT = "platform.connection_expiring";
export const CONNECTION_ALERT_LINE_EVENT = "platform_connection_expiring";
/** กลุ่มปลายทางที่ตั้งในศูนย์ LINE — ไม่ตั้ง = "" = ไม่ส่ง (ห้ามถอยไป group_id เพราะนั่นคือกลุ่มล่าสุดที่บอทเห็น เปลี่ยนไปเรื่อย ๆ) */
export const CONNECTION_ALERT_LINE_SLOT = "shop_connection";
export const connectionAlertLineTarget = (groups: Record<string, string> | null | undefined): string => groups?.[CONNECTION_ALERT_LINE_SLOT]?.trim() || "";
export const CONNECTION_ALERT_LINK = "/admin/platform-accounts";

export type ConnAlertInput = {
  platformName: string; brandName: string;
  /** วันที่ต้องกดเชื่อมใหม่ (ms) — meta.refresh_expires_at · ไม่รู้ = null */
  reconnectBy: number | null;
  /** ต่ออายุรอบนี้ไม่สำเร็จ = ข้อความเหตุผล */
  failedError?: string | null;
};
export type ConnAlert = ConnAlertInput & { kind: "expiring" | "failed"; daysLeft: number | null };

/** เหลือกี่วัน (ปัดลง — กติกาเดียวกับ lazConnHealth) */
export const daysLeftOf = (reconnectBy: number | null, now: number): number | null =>
  reconnectBy && reconnectBy > 0 ? Math.floor((reconnectBy - now) / 86_400_000) : null;

/** ร้านไหนต้องเตือนวันนี้ — ต่ออายุไม่สำเร็จมาก่อน · ไม่งั้นเฉพาะวันที่ตรงเกณฑ์ (ยังไม่หมด) */
export function connectionAlerts(inputs: ConnAlertInput[], now = Date.now()): ConnAlert[] {
  const out: ConnAlert[] = [];
  for (const x of inputs) {
    const daysLeft = daysLeftOf(x.reconnectBy, now);
    if (x.failedError) { out.push({ ...x, kind: "failed", daysLeft }); continue; }
    if (daysLeft == null || !x.reconnectBy || x.reconnectBy <= now) continue;
    if ((CONNECTION_ALERT_DAYS as readonly number[]).includes(daysLeft)) out.push({ ...x, kind: "expiring", daysLeft });
  }
  return out.sort((a, b) => (a.kind === b.kind ? (a.daysLeft ?? 99) - (b.daysLeft ?? 99) : a.kind === "failed" ? -1 : 1));
}

/** "10 ธ.ค. 13:23" (เวลาไทย) */
export function fmtThaiDateTime(ms: number): string {
  const d = new Date(ms);
  const date = d.toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
  const time = d.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });
  return `${date} ${time}`;
}
const whenText = (days: number | null) => (days == null ? "" : days <= 0 ? "วันนี้" : days === 1 ? "พรุ่งนี้" : `อีก ${days} วัน`);
const reconnectHint = (platformName: string) => `ต้องล็อกอินร้านใหม่ (ระบบต่อให้เองไม่ได้ — กฎของ ${platformName}) · ข้อมูลสินค้าไม่หาย`;

/** ข้อความ LINE รวมทุกร้านในข้อความเดียว (ประหยัดโควตา) */
export function connectionAlertLineText(alerts: ConnAlert[], url: string): string {
  const failed = alerts.filter((a) => a.kind === "failed");
  const soon = alerts.filter((a) => a.kind === "expiring");
  const parts: string[] = [];
  if (failed.length) {
    parts.push(`⚠️ ต่ออายุกุญแจร้านไม่สำเร็จ ${failed.length} ร้าน`);
    for (const a of failed) parts.push(`• ${a.platformName} · ${a.brandName}${a.failedError ? ` — ${a.failedError.slice(0, 120)}` : ""}${a.reconnectBy ? ` (สิทธิ์หมด ${fmtThaiDateTime(a.reconnectBy)})` : ""}`);
    parts.push("ร้านอาจหลุด — ลองกดเชื่อมต่อร้านใหม่");
  }
  if (soon.length) {
    if (parts.length) parts.push("");
    parts.push("🔑 สิทธิ์เชื่อมร้านใกล้หมดอายุ");
    for (const a of soon) parts.push(`• ${a.platformName} · ${a.brandName} — หมด ${fmtThaiDateTime(a.reconnectBy!)} (${whenText(a.daysLeft)})`);
    parts.push(reconnectHint([...new Set(soon.map((a) => a.platformName))].join(" / ")));
  }
  parts.push("", `กด "เชื่อมต่อใหม่" ที่ ${url}`);
  return parts.join("\n");
}

/** การ์ดกระดิ่ง 1 ใบต่อร้าน */
export function connectionAlertBell(a: ConnAlert): { title: string; body: string; priority: "high" | "normal" } {
  if (a.kind === "failed") {
    return { title: `⚠️ ต่ออายุ ${a.platformName} ไม่สำเร็จ · ${a.brandName}`, body: `${a.failedError ? `${a.failedError.slice(0, 160)} — ` : ""}กดเชื่อมต่อร้านใหม่ก่อนร้านหลุด`, priority: "high" };
  }
  return {
    title: `🔑 ${a.platformName} · ${a.brandName} ใกล้หมดสิทธิ์ (${whenText(a.daysLeft)})`,
    body: `หมด ${fmtThaiDateTime(a.reconnectBy!)} — กด "เชื่อมต่อ ${a.platformName} ใหม่" (ต้องล็อกอินร้าน)`,
    priority: (a.daysLeft ?? 9) <= 1 ? "high" : "normal",
  };
}
