/**
 * ของกลาง (ฝั่งเบราว์เซอร์): กด "เชื่อม Gmail" → เปิดหน้ายินยอมของ Google ใน "แท็บใหม่"
 * - หน้าที่เปิดค้างอยู่ (เช่น ฟอร์มที่ยังไม่บันทึก) ไม่หาย
 * - Google ส่งกลับมาที่ /subscriptions?gmail=connected&tab=1 → หน้านั้นประกาศ "เชื่อมแล้ว" ให้แท็บเดิมรู้ แล้วปิดตัวเอง
 * - แท็บเดิมฟังผ่าน onGmailConnected() → โหลดสถานะใหม่เอง ปุ่ม "ดึงจากเมล" ใช้ได้ทันที
 * ถ้าเบราว์เซอร์บล็อกหน้าต่างใหม่ → พาทั้งหน้าไปแบบเดิม (กลับมาหน้าโปรไฟล์ Chrome)
 * ใช้กับ: app/subscriptions (แจ้งเตือนยังไม่เชื่อม Gmail · ป๊อปโปรไฟล์ Chrome)
 */
import { apiFetch } from "@/lib/api";
import { navigateTop, returnPathForTop } from "@/lib/top-window";

const CHANNEL = "erp-gmail-connect";

const withParam = (path: string, key: string, value: string) =>
  `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;

/**
 * เริ่มเชื่อม Gmail ของอีเมลนี้ · ต้องเรียกตรงจากการกดปุ่ม (ก่อน await ใด ๆ) ไม่งั้นเบราว์เซอร์บล็อกแท็บใหม่
 * คืน null = เปิดหน้า Google แล้ว · คืนข้อความ = เริ่มไม่สำเร็จ (แสดงให้ผู้ใช้)
 * `newTab` = true ถ้าไปในแท็บใหม่ (false = พาทั้งหน้าไป)
 */
export async function startGmailConnect(email: string, returnPath = "/subscriptions"): Promise<{ error: string | null; newTab: boolean }> {
  let tab: Window | null = null;
  try { tab = window.open("", "_blank"); } catch { tab = null; }
  if (tab) {
    try {
      tab.opener = null; // แท็บใหม่ไม่ต้องย้อนมาแตะหน้านี้
      tab.document.title = "กำลังไปหน้า Google…";
      tab.document.body.innerHTML = '<p style="font-family:system-ui,sans-serif;padding:32px;color:#475569">กำลังไปหน้า Google เพื่อเชื่อม Gmail…</p>';
    } catch { /* เขียนหน้าเปล่าไม่ได้ก็ไม่เป็นไร */ }
  }
  const ret = tab ? withParam(returnPath, "tab", "1") : returnPathForTop(withParam(returnPath, "profiles", "1"));
  try {
    const res = await apiFetch("/api/gmail/connect", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, return_to: ret }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.url) { tab?.close(); return { error: j.error ?? "เริ่มเชื่อม Gmail ไม่สำเร็จ", newTab: !!tab }; }
    if (tab) tab.location.href = j.url; else navigateTop(j.url);
    return { error: null, newTab: !!tab };
  } catch {
    tab?.close();
    return { error: "เริ่มเชื่อม Gmail ไม่สำเร็จ", newTab: !!tab };
  }
}

/** หน้าที่ Google ส่งกลับ (แท็บใหม่) เรียก — บอกทุกแท็บของเว็บนี้ว่าเชื่อม Gmail ของอีเมลนี้แล้ว */
export function announceGmailConnected(email: string): void {
  try {
    const bc = new BroadcastChannel(CHANNEL);
    bc.postMessage({ type: "connected", email });
    bc.close();
  } catch { /* เบราว์เซอร์เก่าไม่มี BroadcastChannel — แท็บเดิมยังโหลดใหม่ตอนกลับมาโฟกัส */ }
}

/** ฟังว่ามีแท็บไหนเชื่อม Gmail สำเร็จ · คืนฟังก์ชันเลิกฟัง */
export function onGmailConnected(cb: (email: string) => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const bc = new BroadcastChannel(CHANNEL);
  bc.onmessage = (e: MessageEvent) => {
    const d = e.data as { type?: string; email?: string } | null;
    if (d?.type === "connected") cb(String(d.email ?? ""));
  };
  return () => bc.close();
}
