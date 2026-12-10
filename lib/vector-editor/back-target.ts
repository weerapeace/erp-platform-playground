/**
 * ปุ่มย้อนกลับ (←) ในหน้าตัวแก้ไข Vector — กลับไปหน้าที่ผู้ใช้มา ไม่ใช่คลังเสมอ (2026-12-10)
 *   ลำดับ: ?from= (ปุ่ม "เปิดใน Vector Editor" ส่งหน้าที่กดมาด้วย) → ประวัติเบราว์เซอร์ถ้าหน้าก่อนหน้าเป็นเว็บเรา
 *          → หน้าต้นทางที่จำไว้ตอนเปิดครั้งแรก (source_href) → คลังไฟล์ (ของใบสั่งขายถ้าผูก)
 *   ใช้: <a href={vectorBackHref(...)} onClick={(e) => goVectorBack(e, ...)}> — คลิกกลาง/เปิดแท็บใหม่ยังได้ลิงก์จริง
 */
import { cleanOriginHref } from "@/lib/open-with";

export type VectorBackInput = { from?: string | null; sourceHref?: string | null; soOrderId?: string | null; inFrame?: boolean };

/** ลบ embed=1 เมื่อไม่ได้อยู่ในกรอบฝัง (หน้าที่เปิดมาจาก iframe จะได้ไม่ค้างแบบไม่มีเมนู) */
function unembed(h: string, inFrame: boolean): string {
  if (inFrame) return h;
  const [path, q = ""] = h.split("?");
  const sp = new URLSearchParams(q);
  sp.delete("embed");
  const qs = sp.toString();
  return qs ? `${path}?${qs}` : path;
}

/** ลิงก์ปลายทาง (ไม่รวมประวัติเบราว์เซอร์ — อันนั้นตัดสินตอนคลิก) */
export function vectorBackHref(o: VectorBackInput): string {
  const inFrame = !!o.inFrame;
  const from = cleanOriginHref(o.from);
  if (from && !from.startsWith("/design/vector/")) return unembed(from, inFrame);
  const src = cleanOriginHref(o.sourceHref);
  if (src && !src.startsWith("/design/vector/")) return unembed(src, inFrame);
  return o.soOrderId ? `/design/vector?so=${o.soOrderId}` : "/design/vector";
}

/** หน้าก่อนหน้าในแท็บนี้เป็นเว็บเราไหม (เปลี่ยนหน้าในแอป = ใช่ · โหลดเต็มหน้า = ดู referrer) */
export function prevEntryIsSameSite(): boolean {
  if (typeof window === "undefined" || window.history.length < 2) return false;
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.name && nav.name !== window.location.href) return true;   // มาถึงหน้านี้แบบเปลี่ยนหน้าในแอป
    if (!document.referrer) return false;
    const r = new URL(document.referrer);
    return r.origin === window.location.origin && r.pathname !== window.location.pathname;
  } catch { return false; }
}

/** คลิกปุ่มย้อนกลับ: มี ?from= → ไปตรงนั้น · ไม่มีแต่หน้าก่อนเป็นเว็บเรา → history.back() · นอกนั้นตามลิงก์ */
export function goVectorBack(e: { preventDefault: () => void; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; button?: number }, o: VectorBackInput): void {
  if (e.metaKey || e.ctrlKey || e.shiftKey || (e.button ?? 0) !== 0) return;   // เปิดแท็บใหม่ = ตามลิงก์
  if (cleanOriginHref(o.from)) return;
  if (prevEntryIsSameSite()) { e.preventDefault(); window.history.back(); }
}

/** ต่อ ?from=<หน้านี้> ให้ลิงก์ไปตัวแก้ไข */
export function withVectorFrom(href: string, from?: string | null): string {
  const f = cleanOriginHref(from ?? (typeof window !== "undefined" ? window.location.pathname + window.location.search : null));
  return f ? `${href}${href.includes("?") ? "&" : "?"}from=${encodeURIComponent(f)}` : href;
}
