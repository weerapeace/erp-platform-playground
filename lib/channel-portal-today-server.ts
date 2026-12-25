/**
 * ศูนย์ร้านออนไลน์ — ตัวนับ "งานวันนี้" ที่มาจากหน้าอื่น (ฝั่ง server · อ่านอย่างเดียว ไม่แตะร้าน)
 * ใช้: GET /api/channel-portal/today (หน้าแรกโหลดทีหลัง ไม่ให้การ์ดร้านช้า) · ชนิดข้อมูล/การ์ด = lib/channel-portal (PortalToday · buildPortalTodos)
 * เจ้าของเลือก 2026-12-03 (ปรับ UX แอปช่องทางขาย ข้อ 1 หน้าแรกงานวันนี้)
 *
 * ใช้ตัวนับ/กติกาของหน้านั้น ๆ ตัวเดิมทั้งหมด (ไม่เขียนกฎใหม่ — แก้กฎที่หน้าไหน การ์ดนี้ตามเอง):
 *   ของใกล้หมด = loadOnlineStock + countViews (มุมมอง "low" / "sold_out" ตัวเดียวกับหน้า /master/online-stock)
 *   รีวิวรอตอบ = ยังไม่ตอบ + ไม่ซ่อน + มีข้อความ (isOpenReview ของ lib/review-center) · ดาว 1-3
 *   คืนของ = listReturns (lib/order-returns-server) ที่ยังไม่ปิด (waiting/received/checked) + เกินวันเตือน (overdue)
 *   ซ่อม/ส่งของเพิ่ม = งานค้างในแท็บซ่อม (lib/after-sales-tab — เลขเดียวกับบนแท็บ)
 * แต่ละตัวพังได้โดยไม่ลากตัวอื่น (ได้ null = การ์ดนั้นไม่โชว์) · แคชในโปรเซส 60 วิ ต่อชุดสิทธิ์ (หน้าแรกเปิดบ่อย)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { countViews } from "@/lib/online-stock";
import { listReturns } from "@/lib/order-returns-server";
import { REPAIR_TAB_ACTIVE, repairTabKinds } from "@/lib/after-sales-tab";
import { isOpenReview } from "@/lib/review-center";
import { EMPTY_PORTAL_TODAY, type PortalToday } from "@/lib/channel-portal";
import { fetchAllPages } from "@/lib/fetch-all";
import { REPORT_ONLY_SOURCES, needsAction } from "@/lib/platform-order-status";

export type TodayCan = { stock: boolean; reviews: boolean; orderOps: boolean };

const CACHE_MS = 60_000;
const cache = new Map<string, { at: number; data: PortalToday }>();

async function safe<T>(label: string, f: () => Promise<T>): Promise<T | null> {
  try { return await f(); } catch (e) { console.error(`[channel-portal/today] ${label}`, e instanceof Error ? e.message : e); return null; }
}

export async function loadPortalToday(admin: SupabaseClient, can: TodayCan, now = Date.now()): Promise<PortalToday> {
  const key = `${+can.stock}${+can.reviews}${+can.orderOps}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < CACHE_MS) return hit.data;

  const [stock, reviews, returns, repairs] = await Promise.all([
    can.stock ? safe("stock", async () => countViews((await loadOnlineStock(admin)).rows)) : Promise.resolve(null),
    can.reviews ? safe("reviews", async () => {
      // ค้างตอบ = ยังไม่ตอบ · ไม่ซ่อน · มีข้อความ (isOpenReview — ให้แค่ดาวไม่นับ · เจ้าของเลือก 2026-12-06)
      const { data, error } = await admin.from("marketing_reviews").select("rating, comment, reply, hidden").is("reply", null).eq("hidden", false).limit(5000);
      if (error) throw error;
      const open = ((data ?? []) as { rating: number | null; comment: string | null; reply: string | null; hidden: boolean }[]).filter(isOpenReview);
      return { open: open.length, low: open.filter((r) => Number(r.rating) >= 1 && Number(r.rating) <= 3).length };
    }) : Promise.resolve(null),
    can.orderOps ? safe("returns", async () => {
      const { rows } = await listReturns(admin);
      const open = rows.filter((r) => r.bucket === "waiting" || r.bucket === "received" || r.bucket === "checked");
      return { open: open.length, overdue: open.filter((r) => r.overdue).length };
    }) : Promise.resolve(null),
    can.orderOps ? safe("repairs", async () => {
      const { count, error } = await admin.from("after_sales_cases").select("id", { count: "exact", head: true }).in("kind", repairTabKinds("all")).in("status", REPAIR_TAB_ACTIVE).is("deleted_at", null);
      if (error) throw error;
      return count ?? 0;
    }) : Promise.resolve(null),
  ]);

  const data: PortalToday = {
    ...EMPTY_PORTAL_TODAY,
    low_stock: stock ? stock.low : null,
    sold_out: stock ? stock.sold_out : null,
    reviews_open: reviews ? reviews.open : null,
    reviews_low: reviews ? reviews.low : null,
    returns_open: returns ? returns.open : null,
    returns_overdue: returns ? returns.overdue : null,
    cases_open: repairs,
  };
  cache.set(key, { at: now, data });
  return data;
}

/**
 * ออเดอร์รอจัดส่ง (ทุกร้าน) — กติกาเดียวกับศูนย์ร้านออนไลน์ (lib/channel-portal-server: กรองหยาบที่ DB แล้วตัดสินด้วย needsAction)
 * ใช้: เลขบนเมนู "ศูนย์ออเดอร์" (lib/flow-map ch_to_ship) · แคช 60 วิ
 */
let shipCache: { at: number; n: number } | null = null;
export async function countChannelToShip(admin: SupabaseClient, now = Date.now()): Promise<number> {
  if (shipCache && now - shipCache.at < CACHE_MS) return shipCache.n;
  type R = { id: string; status: string; source: string | null; platform_status: string | null };
  const rows = await fetchAllPages<R>((from, to) => admin.from("platform_orders").select("id, status, source, platform_status")
    .in("status", ["new", "confirmed", "packed"]).or(`source.is.null,${REPORT_ONLY_SOURCES.map((s) => `source.neq.${s}`).join(",")}`)
    .order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: R[] | null; error: unknown }>, { strict: true });
  const n = rows.filter((o) => needsAction(o)).length;
  shipCache = { at: now, n };
  return n;
}
