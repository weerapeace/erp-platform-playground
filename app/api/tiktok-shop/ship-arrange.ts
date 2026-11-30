// ตัวนัดส่ง (พร้อมส่ง) ของ TikTok Shop — 2026-11-30 · เรียกจาก app/api/platform-orders/arrange (ทะเบียน adapters.ts)
// options = ถามรอบรับ (อ่านอย่างเดียว · ต้องมีสิทธิ์ seller.fulfillment.package.write — ร้านยังไม่เปิด = ใช้ได้ทั้ง 2 วิธี TikTok เลือกรอบให้เอง)
// ship = ⚠️ นัดส่งจริงทีละกล่อง (Ship Package 202309 · ย้อนจากระบบไม่ได้ — API ยืนยันก่อนเรียก)
// 1 ออเดอร์ = 1 กล่อง (ข้อมูลจริง 2026-11-30: 167/167 ใบ) · หลายกล่อง = ให้กดที่ Seller Center
import type { SupabaseClient } from "@supabase/supabase-js";
import { ttsErrorText, ttsGetHandoverSlots, ttsShipPackage, type TtsHandover, type TtsShipBody } from "@/lib/tiktok-shop";
import { arrangeFailureText, mergeDates, pickSlot, type ArrangeChoice, type ArrangeGroup, type ArrangeResult } from "@/lib/ship-arrange";
import type { ArrangeOrderRow } from "../shopee/ship-arrange";
import { ttsTokenOrReason } from "./shared";

type Options = Pick<ArrangeGroup, "methods" | "error" | "shop" | "note">;
const codeOf = (e: unknown) => String((e as { code?: string })?.code ?? "");
const failText = (e: unknown) => arrangeFailureText(codeOf(e), ttsErrorText(e));
const isScopeError = (e: unknown) => codeOf(e) === "105005" || /access scope/i.test(String((e as Error)?.message ?? ""));
export const TTS_AUTO_SLOT_NOTE = "TikTok เลือกรอบรับให้เอง (ระบบยังดูรอบรับไม่ได้ — เปิดสิทธิ์ Package Split And Combine ใน Partner Center ถ้าอยากเลือกวันเอง)";

async function pool<T, R>(list: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } }));
  return out;
}
const slotsOf = (h: TtsHandover) => h.slots.filter((s) => s.available).map((s) => ({ id: `${s.start}-${s.end}`, date: s.start, recommended: false, start: s.start, end: s.end }));
const slotText = (s: { start: number; end: number }) => {
  const f = (t: number) => new Date(t * 1000).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  return `${f(s.start)}–${new Date(s.end * 1000).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false })}`;
};

async function shopOf(admin: SupabaseClient, r: ArrangeOrderRow | undefined, userId: string | null): Promise<{ ok: true; token: string; cipher: string; shop: string | null } | { ok: false; reason: string }> {
  if (!r?.brand_id || !r.platform_id) return { ok: false, reason: "ออเดอร์นี้ไม่ได้ผูกร้าน TikTok" };
  const tok = await ttsTokenOrReason(admin, r.brand_id, r.platform_id, userId);
  if (!tok.ok) return { ok: false, reason: tok.reason };
  const s = tok.meta.shops?.[0];
  if (!s?.cipher) return { ok: false, reason: "ยังไม่รู้รหัสร้าน TikTok — กด ตรวจการเชื่อมต่อ ที่บัญชีแพลตฟอร์มก่อน" };
  return { ok: true, token: tok.accessToken, cipher: s.cipher, shop: s.name ?? tok.meta.seller_name ?? null };
}

/** เลขกล่องของแต่ละออเดอร์ (raw.tiktok.packages · สำรอง package_no) */
async function packagesOf(admin: SupabaseClient, rows: ArrangeOrderRow[]): Promise<Map<string, string[]>> {
  const { data } = await admin.from("platform_orders").select("id, pkgs:raw->tiktok->packages").in("id", rows.map((r) => r.id));
  const m = new Map<string, string[]>();
  for (const d of (data ?? []) as { id: string; pkgs: unknown }[]) m.set(d.id, Array.isArray(d.pkgs) ? d.pkgs.map(String).filter(Boolean) : []);
  for (const r of rows) if (!m.get(r.id)?.length && r.package_no) m.set(r.id, [r.package_no]);
  return m;
}

export async function tiktokArrangeOptions(admin: SupabaseClient, rows: ArrangeOrderRow[], userId: string | null): Promise<Options> {
  const none: Options["methods"] = { pickup: null, dropoff: null };
  const s = await shopOf(admin, rows[0], userId);
  if (!s.ok) return { methods: none, error: s.reason, shop: null };
  const pk = await packagesOf(admin, rows);
  const sample = rows.slice(0, 4).map((r) => pk.get(r.id)?.[0]).filter((x): x is string => !!x);
  if (!sample.length) return { methods: none, error: arrangeFailureText("no_package"), shop: s.shop };
  const got = await pool(sample, 4, (p) => ttsGetHandoverSlots(s.token, s.cipher, p).catch((e: unknown) => e));
  const ok = got.filter((h): h is TtsHandover => !!h && typeof h === "object" && "canPickup" in h);
  if (!ok.length) {
    // ยังไม่มีสิทธิ์ดูรอบรับ → นัดได้ทั้ง 2 วิธี TikTok เลือกรอบให้เอง
    if (got.every(isScopeError)) return { shop: s.shop, error: null, note: TTS_AUTO_SLOT_NOTE, methods: { pickup: { addresses: [], dates: [] }, dropoff: { branches: [] } } };
    return { methods: none, error: failText(got.find((e) => !isScopeError(e)) ?? got[0]), shop: s.shop };
  }
  const canPickup = ok.some((h) => h.canPickup), canDrop = ok.some((h) => h.canDropOff);
  const url = ok.find((h) => h.dropOffUrl)?.dropOffUrl ?? null;
  return {
    shop: s.shop, error: canPickup || canDrop ? null : "TikTok ไม่เปิดให้นัดรับหรือไปส่งเองสำหรับออเดอร์นี้ — จัดการที่ Seller Center",
    note: url ? `ดูจุดส่งพัสดุ: ${url}` : null,
    methods: { pickup: canPickup ? { addresses: [], dates: mergeDates(ok.map(slotsOf)) } : null, dropoff: canDrop ? { branches: [] } : null },
  };
}

/** คำขอนัดส่ง 1 กล่อง (ไม่แตะเครือข่าย) — วิธีที่เลือก + รอบในวันที่เลือก (ถ้ารู้รอบ) */
export function tiktokShipBodyFor(choice: ArrangeChoice, h: TtsHandover | null): { body: TtsShipBody; slot: string | null } {
  if (choice.method === "dropoff") return { body: { handover_method: "DROP_OFF" }, slot: null };
  const s = h ? pickSlot(slotsOf(h), choice.date) : null;
  return { body: { handover_method: "PICKUP", ...(s ? { pickup_slot: { start_time: s.start, end_time: s.end } } : {}) }, slot: s ? slotText(s) : null };
}

/** ⚠️ นัดส่งจริง (ร้านเดียวกัน ≤ ARRANGE_BATCH ใบ) → ผลต่อใบ · เลขพัสดุมาตอนดึงใบปะหน้า/ดึงออเดอร์รอบถัดไป */
export async function tiktokArrangeShip(admin: SupabaseClient, rows: ArrangeOrderRow[], choice: ArrangeChoice, userId: string | null): Promise<ArrangeResult[]> {
  const fail = (r: ArrangeOrderRow, code: string, reason: string): ArrangeResult => ({ id: r.id, order_no: r.order_no, ok: false, code, reason });
  const s = await shopOf(admin, rows[0], userId);
  if (!s.ok) return rows.map((r) => fail(r, "token", s.reason));
  const pk = await packagesOf(admin, rows);
  return pool(rows, 3, async (r): Promise<ArrangeResult> => {
    const pkgs = pk.get(r.id) ?? [];
    if (!pkgs.length) return fail(r, "no_package", arrangeFailureText("no_package"));
    if (pkgs.length > 1) return fail(r, "multi_package", arrangeFailureText("multi_package"));
    try {
      // รอบรับ: ถามเฉพาะตอนเลือกนัดรับ + ระบุวัน (ไม่มีสิทธิ์/ถามไม่ได้ = ให้ TikTok เลือกรอบเอง)
      const h = choice.method === "pickup" && choice.date ? await ttsGetHandoverSlots(s.token, s.cipher, pkgs[0]).catch(() => null) : null;
      const plan = tiktokShipBodyFor(choice, h);
      await ttsShipPackage(s.token, s.cipher, pkgs[0], plan.body);
      return { id: r.id, order_no: r.order_no, ok: true, tracking_no: null, method: choice.method, slot: plan.slot };
    } catch (e) {
      return fail(r, codeOf(e) || "error", failText(e));
    }
  });
}
