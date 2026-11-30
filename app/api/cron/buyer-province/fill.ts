// ตัวเติม "จังหวัดผู้ซื้อ" (platform_orders.buyer_province) — ใช้โดย ./route.ts (Vercel Cron ทุก 30 นาที)
// เจ้าของเลือก 2026-11-30 (รายงานลูกค้า แบบ A + ข้อ 1): เก็บชื่อจังหวัดอย่างเดียว ไม่เก็บชื่อ/เบอร์/ที่อยู่เต็ม · ย้อนหลังถึง FILL_FROM
//
// ทำอะไร: ออเดอร์ที่ buyer_province ยังว่าง (null) ของร้านที่เชื่อม API อยู่ → ถามร้าน (อ่านอย่างเดียว) → อ่านจังหวัด → เขียนชื่อจังหวัด
//   · Shopee = get_order_detail ขอเฉพาะ recipient_address (ทีละ 50 · ใบใหม่ทุกใบมาทางนี้ เพราะตัวดึงหลักของ Shopee ไม่ขอที่อยู่)
//   · TikTok = GET /order/202309/orders?ids= (ทีละ 50 · ใบใหม่ได้จังหวัดจากตัวดึงหลักอยู่แล้ว ตัวนี้เก็บตก)
//   · Lazada = /orders/get ไล่หน้าตั้งแต่ใบเก่าสุดที่ค้าง (ที่อยู่มากับรายการ)
//   อ่านชื่อจังหวัดไม่ออก (ร้านปิดบัง) → ลองรหัสไปรษณีย์ (lib/thai-address-search) → ยังไม่ได้ = '' (ไม่ถามซ้ำ)
//   ร้านตอบผิดพลาด = หยุดร้านนั้นรอบนี้ (ไม่เขียน '' ทิ้ง) · จดสถานะ + "รูปข้อมูลที่ร้านส่งมา" (ชื่อช่องเท่านั้น) ใน ui_config buyer_province_fill
// ⚠️ อ่านจากร้านอย่างเดียว · เขียนเฉพาะ buyer_province ที่ยังว่าง (ไม่ทับค่าที่ตัวดึงออเดอร์เพิ่งเขียน)
import type { SupabaseClient } from "@supabase/supabase-js";
import { addressShape, lazadaProvinceOf, shopeeProvinceOf, tiktokProvinceOf, type ProvinceGuess } from "@/lib/buyer-province";
import { provinceByPostal } from "@/lib/thai-address-search";
import { shopeeConfigured, shopeeErrorText, shopeeGetOrderRecipients } from "@/lib/shopee";
import { ttsErrorText, ttsGetOrderRecipients } from "@/lib/tiktok-shop";
import { lazErrorText, lazGetOrders } from "@/lib/lazada";
import { getPlatformId, shopeeTokenOrReason } from "../../shopee/shared";
import { shopeeConnectedBrandIds } from "../../shopee/orders-sync";
import { ttsConnectedBrandIds, ttsTokenOrReason } from "../../tiktok-shop/shared";
import { lazTokenOrReason } from "../../lazada/shared";
import { lazadaConnectedBrandIds } from "../../lazada/orders-sync";

/** ย้อนหลังถึงวันนี้ (วันแรกที่ออเดอร์ Shopee มาทาง API) */
export const FILL_FROM = "2026-10-15T00:00:00+07:00";
export const FILL_STATUS_KEY = "buyer_province_fill";
const BATCH = { shopee: 400, tiktok: 150, lazada: 400 } as const;

type Admin = SupabaseClient;
type Cand = { id: string; brand_id: string; external_order_id: string; order_no: string | null; ordered_at: string | null };
type PlatformCode = "shopee" | "tiktok" | "lazada";
export type FillPlatformStat = { asked: number; found: number; by_postal: number; empty: number; error: string | null; shape: string[] };
export type FillStatus = { at: string; ms: number; platforms: Partial<Record<PlatformCode, FillPlatformStat>>; pending: Partial<Record<PlatformCode, number>> };

const resolve = (g: ProvinceGuess): { value: string; via: "text" | "postal" | "none" } => {
  if (g.province) return { value: g.province, via: "text" };
  const p = provinceByPostal(g.postal);
  return p ? { value: p, via: "postal" } : { value: "", via: "none" };
};

async function candidates(admin: Admin, platformId: string, brandIds: string[], limit: number): Promise<Cand[]> {
  if (!brandIds.length) return [];
  const { data, error } = await admin.from("platform_orders").select("id, brand_id, external_order_id, order_no, ordered_at")
    .eq("platform_id", platformId).in("brand_id", brandIds).is("buyer_province", null).not("external_order_id", "is", null)
    .gte("ordered_at", FILL_FROM).order("ordered_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as Cand[];
}

export async function pendingCount(admin: Admin, platformId: string, brandIds: string[]): Promise<number> {
  if (!brandIds.length) return 0;
  const { count } = await admin.from("platform_orders").select("id", { count: "exact", head: true })
    .eq("platform_id", platformId).in("brand_id", brandIds).is("buyer_province", null).not("external_order_id", "is", null).gte("ordered_at", FILL_FROM);
  return count ?? 0;
}

/** เขียนจังหวัด (รวมเป็นกลุ่มตามค่า · เฉพาะแถวที่ยังว่าง) */
async function save(admin: Admin, values: Map<string, string>) {
  const byVal = new Map<string, string[]>();
  for (const [id, v] of values) { const a = byVal.get(v) ?? []; a.push(id); byVal.set(v, a); }
  for (const [v, ids] of byVal) {
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await admin.from("platform_orders").update({ buyer_province: v }).in("id", ids.slice(i, i + 200)).is("buyer_province", null);
      if (error) throw new Error(`บันทึกจังหวัดไม่สำเร็จ: ${error.message}`);
    }
  }
}

const newStat = (): FillPlatformStat => ({ asked: 0, found: 0, by_postal: 0, empty: 0, error: null, shape: [] });
function tally(stat: FillPlatformStat, values: Map<string, string>, id: string, addr: unknown, guess: ProvinceGuess) {
  const r = resolve(guess);
  values.set(id, r.value);
  if (r.via === "text") stat.found++; else if (r.via === "postal") stat.by_postal++; else stat.empty++;
  if (!stat.shape.length && addr) stat.shape = addressShape(addr);
}
const byBrand = (cs: Cand[]) => { const m = new Map<string, Cand[]>(); for (const c of cs) { const a = m.get(c.brand_id) ?? []; a.push(c); m.set(c.brand_id, a); } return m; };

/** 1 รอบ: Shopee → TikTok → Lazada ภายในงบเวลา · คืนสถานะ (route จดลง ui_config) */
export async function fillBuyerProvinces(admin: Admin, budgetMs: number): Promise<FillStatus> {
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);
  const status: FillStatus = { at: new Date().toISOString(), ms: 0, platforms: {}, pending: {} };

  // ── Shopee ──
  const spId = shopeeConfigured() ? await getPlatformId(admin, "shopee") : null;
  if (spId) {
    const stat = newStat(); status.platforms.shopee = stat;
    const brands = await shopeeConnectedBrandIds(admin, spId);
    const values = new Map<string, string>();
    for (const [brandId, cs] of byBrand(await candidates(admin, spId, brands, BATCH.shopee))) {
      const tok = await shopeeTokenOrReason(admin, brandId, spId, null);
      if (!tok.ok) { stat.error = tok.reason; continue; }
      for (let i = 0; i < cs.length && left() > 8_000; i += 50) {
        const part = cs.slice(i, i + 50);
        let got: Map<string, unknown>;
        try { got = await shopeeGetOrderRecipients(tok.accessToken, tok.shopId, part.map((c) => c.external_order_id)); }
        catch (e) { stat.error = shopeeErrorText(e); break; }
        stat.asked += part.length;
        for (const c of part) { const addr = got.get(c.external_order_id); tally(stat, values, c.id, addr, shopeeProvinceOf(addr)); }
      }
    }
    await save(admin, values);
    status.pending.shopee = await pendingCount(admin, spId, brands);
  }

  // ── TikTok ──
  const ttId = await getPlatformId(admin, "tiktok");
  if (ttId && left() > 10_000) {
    const stat = newStat(); status.platforms.tiktok = stat;
    const brands = await ttsConnectedBrandIds(admin, ttId);
    const values = new Map<string, string>();
    for (const [brandId, cs] of byBrand(await candidates(admin, ttId, brands, BATCH.tiktok))) {
      const tok = await ttsTokenOrReason(admin, brandId, ttId, null);
      const cipher = tok.ok ? tok.meta.shops?.[0]?.cipher : null;
      if (!tok.ok || !cipher) { stat.error = tok.ok ? "ยังไม่รู้รหัสร้าน TikTok" : tok.reason; continue; }
      for (let i = 0; i < cs.length && left() > 8_000; i += 50) {
        const part = cs.slice(i, i + 50);
        let got: Map<string, unknown>;
        try { got = await ttsGetOrderRecipients(tok.accessToken, cipher, part.map((c) => c.external_order_id)); }
        catch (e) { stat.error = ttsErrorText(e); break; }
        stat.asked += part.length;
        for (const c of part) { const addr = got.get(c.external_order_id); tally(stat, values, c.id, addr, tiktokProvinceOf(addr)); }
      }
    }
    await save(admin, values);
    status.pending.tiktok = await pendingCount(admin, ttId, brands);
  }

  // ── Lazada: ไล่ /orders/get ตั้งแต่ใบเก่าสุดที่ค้าง (ที่อยู่มากับรายการ) ──
  const lzId = await getPlatformId(admin, "lazada");
  if (lzId && left() > 10_000) {
    const stat = newStat(); status.platforms.lazada = stat;
    const brands = await lazadaConnectedBrandIds(admin, lzId).catch(() => [] as string[]);
    const values = new Map<string, string>();
    for (const [brandId, cs] of byBrand(await candidates(admin, lzId, brands, BATCH.lazada))) {
      const tok = await lazTokenOrReason(admin, brandId, lzId, null);
      if (!tok.ok) { stat.error = tok.reason; continue; }
      const oldest = cs.reduce((m, c) => (c.ordered_at && c.ordered_at < m ? c.ordered_at : m), cs[0].ordered_at ?? FILL_FROM);
      const createdAfter = new Date(Date.parse(oldest) - 86_400_000).toISOString();
      const addrBy = new Map<string, unknown>();
      let complete = false;
      for (let offset = 0; offset < 5_000 && left() > 6_000; offset += 100) {
        let page;
        try { page = await lazGetOrders(tok.gateway, tok.accessToken, { createdAfter, limit: 100, offset }); }
        catch (e) { stat.error = lazErrorText(e); break; }
        for (const o of page.orders) {
          for (const k of [o.order_id, o.order_number]) if (k != null) addrBy.set(String(k), o.address_shipping ?? null);
        }
        if (page.orders.length < 100) { complete = true; break; }
      }
      for (const c of cs) {
        const addr = addrBy.get(c.external_order_id) ?? (c.order_no ? addrBy.get(c.order_no) : undefined);
        if (addr === undefined && !complete) continue;   // ยังไล่หน้าไม่ถึง — รอบหน้าทำต่อ
        stat.asked++;
        tally(stat, values, c.id, addr ?? null, lazadaProvinceOf(addr));
      }
    }
    await save(admin, values);
    status.pending.lazada = await pendingCount(admin, lzId, brands);
  }

  status.ms = Date.now() - started;
  return status;
}
