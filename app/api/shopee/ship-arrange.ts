// ตัวนัดส่ง (พร้อมส่ง) ของ Shopee — 2026-11-30 · เรียกจาก app/api/platform-orders/arrange (ทะเบียน adapters.ts)
// options = ถามตัวเลือก (อ่านอย่างเดียว · ตัวอย่าง ≤4 ใบต่อร้าน) · ship = ⚠️ นัดส่งจริงบนร้าน ทีละใบ (ย้อนจากระบบไม่ได้ — API ยืนยันก่อนเรียก)
// ทุกใบถามวิธีส่งใหม่ก่อนนัด (ขนส่งแต่ละเจ้ามีรอบ/ที่อยู่ต่างกัน) แล้วเลือกรอบตามวันที่ผู้ใช้เลือก (lib/ship-arrange pickSlot)
import type { SupabaseClient } from "@supabase/supabase-js";
import { shopeeErrorText, shopeeGetShippingParameter, shopeeGetTrackingNumber, shopeeShipOrder, type ShopeeShipBody, type ShopeeShipParams } from "@/lib/shopee";
import {
  arrangeFailureText, defaultAddressId, mergeDates, pickSlot,
  type ArrangeChoice, type ArrangeGroup, type ArrangeResult,
} from "@/lib/ship-arrange";
import { shopeeTokenOrReason } from "./shared";

export type ArrangeOrderRow = {
  id: string; order_no: string | null; external_order_id: string | null; package_no: string | null; tracking_no: string | null;
  brand_id: string | null; platform_id: string | null; status: string | null; platform_status: string | null; source: string | null;
};
type Options = Pick<ArrangeGroup, "methods" | "error" | "shop">;

/** ทำทีละ n งานพร้อมกัน (ไม่ยิง Shopee ถี่เกิน) */
async function pool<T, R>(list: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(list.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) { const k = i++; out[k] = await fn(list[k]); }
  }));
  return out;
}
const codeOf = (e: unknown) => String((e as { code?: string })?.code ?? "");
const failText = (e: unknown) => arrangeFailureText(codeOf(e), shopeeErrorText(e));
/** ช่องที่ต้องกรอกเอง (ระบบกรอกแทนไม่ได้) */
const MANUAL_FIELDS = ["tracking_number", "tracking_no", "sender_real_name"];

export async function shopeeArrangeOptions(admin: SupabaseClient, rows: ArrangeOrderRow[], userId: string | null): Promise<Options> {
  const none: Options["methods"] = { pickup: null, dropoff: null };
  const first = rows[0];
  if (!first?.brand_id || !first.platform_id) return { methods: none, error: "ออเดอร์นี้ไม่ได้ผูกร้าน Shopee", shop: null };
  const tok = await shopeeTokenOrReason(admin, first.brand_id, first.platform_id, userId);
  if (!tok.ok) return { methods: none, error: tok.reason, shop: null };
  const sample = rows.slice(0, 4);
  const got = await pool(sample, 4, (r) => shopeeGetShippingParameter(tok.accessToken, tok.shopId, String(r.external_order_id ?? ""), r.package_no).catch((e: unknown) => e));
  const ok = got.filter((p): p is ShopeeShipParams => !!p && typeof p === "object" && "needs" in p);
  if (!ok.length) return { methods: none, error: failText(got[0]), shop: tok.meta.shop_name ?? null };

  const addrs = new Map<string, { id: string; text: string; flags: string[] }>();
  for (const p of ok) if (p.needs.pickup !== null) for (const a of p.pickup) if (!addrs.has(a.id)) addrs.set(a.id, { id: a.id, text: a.text, flags: a.flags });
  const branches = new Map<string, { id: string; text: string }>();
  for (const p of ok) if (p.needs.dropoff !== null) for (const b of p.dropoff) if (!branches.has(b.id)) branches.set(b.id, b);
  const pickupOk = ok.some((p) => p.needs.pickup !== null && p.pickup.length > 0 && !p.needs.pickup.some((f) => MANUAL_FIELDS.includes(f)));
  const dropoffOk = ok.some((p) => p.needs.dropoff !== null && !p.needs.dropoff.some((f) => MANUAL_FIELDS.includes(f)) && (!p.needs.dropoff.includes("branch_id") || p.dropoff.length > 0));
  return {
    shop: tok.meta.shop_name ?? null,
    error: pickupOk || dropoffOk ? null : arrangeFailureText("needs_input"),
    methods: {
      pickup: pickupOk ? { addresses: [...addrs.values()], dates: mergeDates(ok.map((p) => p.pickup.flatMap((a) => a.slots))) } : null,
      dropoff: dropoffOk ? { branches: [...branches.values()] } : null,
    },
  };
}

/** สร้างคำขอนัดส่ง 1 ใบ จากตัวเลือกของร้าน (ไม่แตะเครือข่าย) — ไม่ได้ = { fail: code } */
export function shopeeShipBodyFor(r: { sn: string; package_no: string | null }, p: ShopeeShipParams, choice: ArrangeChoice): { body: ShopeeShipBody; slotText: string | null } | { fail: string } {
  if (choice.method === "pickup") {
    if (p.needs.pickup === null) return { fail: "no_method" };
    if (p.needs.pickup.some((f) => MANUAL_FIELDS.includes(f))) return { fail: "needs_input" };
    const addrId = defaultAddressId(p.pickup.map((a) => ({ id: a.id, text: a.text, flags: a.flags })), choice.address_id);
    const addr = p.pickup.find((a) => a.id === addrId);
    if (!addr) return { fail: "no_address" };
    const slot = pickSlot(addr.slots, choice.date);
    return {
      body: { order_sn: r.sn, package_number: r.package_no, pickup: { address_id: Number(addr.id), ...(slot ? { pickup_time_id: slot.id } : {}) } },
      slotText: slot?.text ?? null,
    };
  }
  if (p.needs.dropoff === null) return { fail: "no_method" };
  if (p.needs.dropoff.some((f) => MANUAL_FIELDS.includes(f))) return { fail: "needs_input" };
  const branch = p.dropoff.find((b) => b.id === choice.branch_id) ?? p.dropoff[0];
  if (p.needs.dropoff.includes("branch_id") && !branch) return { fail: "no_branch" };
  return { body: { order_sn: r.sn, package_number: r.package_no, dropoff: branch ? { branch_id: Number(branch.id) } : {} }, slotText: null };
}

/** ⚠️ นัดส่งจริง (ร้านเดียวกัน ≤ ARRANGE_BATCH ใบ) → ผลต่อใบ · เลขพัสดุอาจยังไม่ออกทันที (ระบบเติมเองทีหลัง) */
export async function shopeeArrangeShip(admin: SupabaseClient, rows: ArrangeOrderRow[], choice: ArrangeChoice, userId: string | null): Promise<ArrangeResult[]> {
  const first = rows[0];
  const fail = (r: ArrangeOrderRow, code: string, reason: string): ArrangeResult => ({ id: r.id, order_no: r.order_no, ok: false, code, reason });
  if (!first?.brand_id || !first.platform_id) return rows.map((r) => fail(r, "no_shop", "ออเดอร์นี้ไม่ได้ผูกร้าน Shopee"));
  const tok = await shopeeTokenOrReason(admin, first.brand_id, first.platform_id, userId);
  if (!tok.ok) return rows.map((r) => fail(r, "token", tok.reason));
  return pool(rows, 3, async (r): Promise<ArrangeResult> => {
    const sn = String(r.external_order_id ?? "").trim();
    if (!sn) return fail(r, "no_order_sn", "ไม่มีเลขออเดอร์ Shopee");
    try {
      const p = await shopeeGetShippingParameter(tok.accessToken, tok.shopId, sn, r.package_no);
      const plan = shopeeShipBodyFor({ sn, package_no: r.package_no }, p, choice);
      if ("fail" in plan) return fail(r, plan.fail, arrangeFailureText(plan.fail));
      await shopeeShipOrder(tok.accessToken, tok.shopId, plan.body);
      const tn = await shopeeGetTrackingNumber(tok.accessToken, tok.shopId, sn, r.package_no).catch(() => null);
      return { id: r.id, order_no: r.order_no, ok: true, tracking_no: tn, method: choice.method, slot: plan.slotText };
    } catch (e) {
      return fail(r, codeOf(e) || "error", failText(e));
    }
  });
}
