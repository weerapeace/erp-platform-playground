/**
 * จับคู่รหัสบนร้าน ↔ SKU (หน้าสต็อกขายออนไลน์ › แท็บจับคู่รหัสร้าน)
 *   GET ?shop=<ร้าน> → { items: คิวที่ยังไม่จับคู่ของร้านนั้น + ตัวเดา (ชื่อรายการแยกใน titles), stats ทุกร้าน, matched: คู่ที่บันทึกไว้ }
 *        ส่งทีละร้าน (ทุกร้านพร้อมกัน ~7MB) · สิทธิ์ products.platforms.view · เก็บผล 60 วิ (?fresh=1)
 *   POST { items: [{ shop, code, brand_id, sku_id | null, ignore? }] } → บันทึก (สูงสุด 2,000/ครั้ง)
 *        sku_id = จับคู่ · sku_id null = ยกเลิกคู่ (กลับไปใช้รหัสตรงตัว) · ignore = "ไม่ต้องจับคู่" (สินค้าที่ไม่มีในระบบ)
 *        ← { saved, skipped, previous } (previous ส่งกลับมาด้วย POST เดิม = ย้อนกลับ)
 *   สิทธิ์ products.platforms.edit · audit online_stock.match (changes)
 * ⚠️ ไม่แตะร้าน · ร้าน×แบรนด์ที่ยังไม่มีใน stock_sync_channels จะถูกสร้างเป็นโหมด "ปิด"
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor } from "@/lib/audit";
import { loadMatchQueue, saveMatches, type MatchQueue, type MatchSave } from "@/lib/online-stock-match-server";
import { isStockShop, type StockShop } from "@/lib/online-stock";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const TTL_MS = 60_000;
let cache: { at: number; data: MatchQueue } | null = null;
const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  try {
    const sp = request.nextUrl.searchParams;
    const shopParam = sp.get("shop") ?? "shopee";
    const shop: StockShop = isStockShop(shopParam) ? shopParam : "shopee";
    if (sp.get("fresh") === "1" || !cache || Date.now() - cache.at >= TTL_MS) cache = { at: Date.now(), data: await loadMatchQueue(supabaseAdmin()) };
    const { items, stats, matched } = cache.data;
    const titles: Record<string, string | null> = {};
    const slim = items.filter((x) => x.shop === shop).map((x) => { titles[x.listing_id] = x.title; return { ...x, title: null }; });
    return NextResponse.json({ shop, items: slim, titles, stats, matched });
  } catch (e) {
    console.error("[online-stock/match]", e);
    return NextResponse.json({ error: "โหลดรายการจับคู่ไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { items?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const raw = Array.isArray(body.items) ? body.items : [];
  if (!raw.length) return NextResponse.json({ error: "ไม่ได้เลือกรายการ" }, { status: 400 });
  if (raw.length > 2000) return NextResponse.json({ error: "ครั้งละไม่เกิน 2,000 รายการ" }, { status: 400 });
  const list: MatchSave[] = [];
  for (const x of raw as Record<string, unknown>[]) {
    const shop = String(x.shop ?? ""); const code = String(x.code ?? "").trim();
    const sku = x.sku_id == null || x.sku_id === "" ? null : String(x.sku_id);
    const brand = x.brand_id == null ? null : String(x.brand_id);
    if (!isStockShop(shop) || !code || (sku && !UUID_RE.test(sku)) || (brand && !UUID_RE.test(brand))) return NextResponse.json({ error: `รายการไม่ถูกต้อง: ${shop} ${code}` }, { status: 400 });
    list.push({ shop, code, brand_id: brand, sku_id: sku, ignore: x.ignore === true });
  }
  const admin = supabaseAdmin();
  try {
    const r = await saveMatches(admin, list);
    cache = null;
    if (r.saved) await writeAuditFor(request, admin, {
      action: "update", entityType: "marketplace_sku_mappings", entityId: null,
      metadata: { what: "online_stock.match", count: r.saved, changes: r.changes.slice(0, 200) },
    });
    return NextResponse.json(r);
  } catch (e) {
    console.error("[online-stock/match POST]", e);
    return NextResponse.json({ error: "บันทึกการจับคู่ไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
