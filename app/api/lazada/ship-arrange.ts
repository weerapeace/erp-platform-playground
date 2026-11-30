// ตัวนัดส่ง (พร้อมส่ง) ของ Lazada — 2026-11-30 · เรียกจาก app/api/platform-orders/arrange (ทะเบียน adapters.ts)
// Lazada ไม่ให้เลือกวิธีส่ง/รอบรับผ่าน API (ใช้ตามที่ตั้งใน Seller Center) → ป๊อปขึ้นวิธีเดียว + หมายเหตุ
// ship = ⚠️ 2 ขั้นบนร้านจริง (ย้อนจากระบบไม่ได้): แพ็ก (/order/fulfill/pack · Lazada เลือกขนส่งให้) → พร้อมส่ง (/order/package/rts)
//   ถามรายการสด (order_item_id + สถานะ + กล่อง) ทุกครั้งก่อนทำ · แพ็กแล้วแต่พร้อมส่งพลาด = กดใหม่ได้ (ไม่แพ็กซ้ำ ใช้กล่องเดิม)
import type { SupabaseClient } from "@supabase/supabase-js";
import { lazErrorText, lazGetOrderItems, lazPackOrder, lazReadyToShip } from "@/lib/lazada";
import { arrangeFailureText, type ArrangeChoice, type ArrangeGroup, type ArrangeResult } from "@/lib/ship-arrange";
import type { ArrangeOrderRow } from "../shopee/ship-arrange";
import { lazTokenOrReason } from "./shared";

type Options = Pick<ArrangeGroup, "methods" | "error" | "shop" | "note">;
export const LAZ_METHOD_NOTE = "Lazada ส่งตามวิธีที่ตั้งไว้ใน Seller Center (นัดรับ/ไปส่งเอง) และเลือกขนส่งให้เอง — ระบบกด แพ็ก → พร้อมส่ง ให้";
const codeOf = (e: unknown) => String((e as { code?: string })?.code ?? "");
const TO_PACK = ["pending", "topack", "repacked"];
const PACKED = ["packed"];

/** ขั้นที่ต้องทำกับออเดอร์นี้ จากรายการสด (ไม่แตะเครือข่าย · มีเทสต์) */
export function lazadaArrangePlan(items: Record<string, unknown>[]): { step: "pack"; itemIds: string[] } | { step: "rts"; packageIds: string[] } | { step: "none"; reason: string } {
  const live = items.filter((i) => !/^cancel/i.test(String(i.status ?? "")));
  if (!live.length) return { step: "none", reason: "ออเดอร์ถูกยกเลิกแล้ว" };
  const toPack = live.filter((i) => TO_PACK.includes(String(i.status ?? "").toLowerCase()));
  if (toPack.length) return { step: "pack", itemIds: toPack.map((i) => String(i.order_item_id ?? "")).filter(Boolean) };
  const packed = live.filter((i) => PACKED.includes(String(i.status ?? "").toLowerCase()));
  const pk = [...new Set(packed.map((i) => String(i.package_id ?? "").trim()).filter(Boolean))];
  if (pk.length) return { step: "rts", packageIds: pk };
  return { step: "none", reason: "สถานะออเดอร์บน Lazada นัดส่งไม่ได้แล้ว (อาจกดไปแล้วใน Seller Center) — กดดึงออเดอร์ใหม่" };
}

export async function lazadaArrangeOptions(admin: SupabaseClient, rows: ArrangeOrderRow[], userId: string | null): Promise<Options> {
  const none: Options["methods"] = { pickup: null, dropoff: null };
  const r = rows[0];
  if (!r?.brand_id || !r.platform_id) return { methods: none, error: "ออเดอร์นี้ไม่ได้ผูกร้าน Lazada", shop: null };
  const tok = await lazTokenOrReason(admin, r.brand_id, r.platform_id, userId);
  if (!tok.ok) return { methods: none, error: tok.reason, shop: null };
  return { shop: null, error: null, note: LAZ_METHOD_NOTE, methods: { pickup: { addresses: [], dates: [] }, dropoff: null } };
}

/** ⚠️ นัดส่งจริง (ร้านเดียวกัน ≤ ARRANGE_BATCH ใบ · ทีละ 2 ใบ) → ผลต่อใบ พร้อมเลขกล่อง/เลขพัสดุ/ขนส่ง */
export async function lazadaArrangeShip(admin: SupabaseClient, rows: ArrangeOrderRow[], _choice: ArrangeChoice, userId: string | null): Promise<ArrangeResult[]> {
  const fail = (r: ArrangeOrderRow, code: string, reason: string): ArrangeResult => ({ id: r.id, order_no: r.order_no, ok: false, code, reason });
  const first = rows[0];
  if (!first?.brand_id || !first.platform_id) return rows.map((r) => fail(r, "no_shop", "ออเดอร์นี้ไม่ได้ผูกร้าน Lazada"));
  const tok = await lazTokenOrReason(admin, first.brand_id, first.platform_id, userId);
  if (!tok.ok) return rows.map((r) => fail(r, "token", tok.reason));
  const out: ArrangeResult[] = [];
  for (let i = 0; i < rows.length; i += 2) {
    out.push(...await Promise.all(rows.slice(i, i + 2).map(async (r): Promise<ArrangeResult> => {
      const oid = String(r.external_order_id ?? "").trim();
      if (!oid) return fail(r, "no_order_sn", "ไม่มีเลขออเดอร์ Lazada");
      try {
        const items = (await lazGetOrderItems(tok.gateway, tok.accessToken, [oid]))[oid] ?? [];
        const plan = lazadaArrangePlan(items);
        if (plan.step === "none") return fail(r, "blocked", plan.reason);
        let pkgs: string[], tracking: string | null = null, carrier: string | null = null;
        if (plan.step === "pack") {
          const p = await lazPackOrder(tok.gateway, tok.accessToken, oid, plan.itemIds);
          if (!p.ok) { const bad = p.items.find((x) => !x.ok); return fail(r, bad?.code ?? "pack", arrangeFailureText(bad?.code ?? "pack", p.error)); }
          pkgs = [...new Set(p.items.map((x) => x.package_id).filter((x): x is string => !!x))];
          tracking = p.items.find((x) => x.tracking)?.tracking ?? null;
          carrier = p.items.find((x) => x.provider)?.provider ?? null;
        } else {
          pkgs = plan.packageIds;
          tracking = items.map((x) => String(x.tracking_code ?? "").trim()).find(Boolean) ?? null;
        }
        const rts = await lazReadyToShip(tok.gateway, tok.accessToken, pkgs);
        if (!rts.ok) return fail(r, "rts_after_pack", `แพ็กแล้ว (กล่อง ${pkgs.join(", ")}) แต่กดพร้อมส่งไม่สำเร็จ: ${arrangeFailureText(null, rts.error)} — กดพร้อมส่งอีกครั้ง (ระบบไม่แพ็กซ้ำ)`);
        return { id: r.id, order_no: r.order_no, ok: true, tracking_no: tracking, package_no: pkgs[0] ?? null, carrier, method: "pickup" };
      } catch (e) {
        return fail(r, codeOf(e) || "error", arrangeFailureText(codeOf(e), lazErrorText(e)));
      }
    })));
  }
  return out;
}
