/**
 * จับคู่รหัสบนร้าน ↔ SKU (หน้าสต็อกขายออนไลน์ › แท็บจับคู่รหัสร้าน)
 *   GET ?shop=<ร้าน> → { items: คิวที่ยังไม่จับคู่ของร้านนั้น + ตัวเดา (ชื่อรายการแยกใน titles), stats ทุกร้าน, matched: คู่ที่บันทึกไว้ }
 *        ส่งทีละร้าน (ทุกร้านพร้อมกัน ~7MB) · สิทธิ์ products.platforms.view · เก็บผล 60 วิ (?fresh=1)
 *   POST { items: [{ shop, code, brand_id, sku_id | null, ignore? }] } → บันทึก (สูงสุด 2,000/ครั้ง)
 *        sku_id = จับคู่ · sku_id null = ยกเลิกคู่ (กลับไปใช้รหัสตรงตัว) · ignore = "ไม่ต้องจับคู่" (สินค้าที่ไม่มีในระบบ)
 *        ← { saved, skipped, previous } (previous ส่งกลับมาด้วย POST เดิม = ย้อนกลับ)
 *   POST { items, batch_label } → บันทึกเป็น "ชุด" (ยืนยันทั้งชุดมั่นใจสูง · สเปก 6 ธ.ค. ข้อ 4.2) เก็บประวัติ ui_config online_stock_match_batches · ← { …, batch_id }
 *   POST { undo_batch: <id> } → ย้อนทั้งชุด (คืนค่าก่อนแก้ทุกรหัสในชุด) · GET ?batches=1 → ประวัติชุดล่าสุด 50 ชุด
 *   สิทธิ์ products.platforms.edit · audit online_stock.match (changes)
 * ⚠️ ไม่แตะร้าน · ร้าน×แบรนด์ที่ยังไม่มีใน stock_sync_channels จะถูกสร้างเป็นโหมด "ปิด"
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor } from "@/lib/audit";
import { loadMatchQueue, saveMatches, type MatchQueue, type MatchSave, type MatchPrev } from "@/lib/online-stock-match-server";
import { isStockShop, type StockShop } from "@/lib/online-stock";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const TTL_MS = 60_000;
let cache: { at: number; data: MatchQueue } | null = null;
const UUID_RE = /^[0-9a-f-]{36}$/i;
const BATCHES_KEY = "online_stock_match_batches";
const batchKey = (id: string) => `online_stock_match_batch:${id}`;
type BatchMeta = { id: string; at: string; by: string | null; label: string; count: number; undone_at: string | null };
type Admin = ReturnType<typeof supabaseAdmin>;
async function readKey<T>(admin: Admin, key: string): Promise<T | null> {
  const { data } = await admin.from("ui_config").select("value").eq("key", key).maybeSingle();
  return ((data as { value?: T } | null)?.value ?? null) as T | null;
}
async function writeKey(admin: Admin, key: string, value: unknown) {
  const { error } = await admin.from("ui_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}
async function actorName(request: NextRequest): Promise<string | null> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.email ?? null; } catch { return null; }
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  try {
    const sp = request.nextUrl.searchParams;
    if (sp.get("batches") === "1") return NextResponse.json({ batches: (await readKey<BatchMeta[]>(supabaseAdmin(), BATCHES_KEY)) ?? [] });
    const shopParam = sp.get("shop") ?? "shopee";
    const shop: StockShop = isStockShop(shopParam) ? shopParam : "shopee";
    if (sp.get("fresh") === "1" || !cache || Date.now() - cache.at >= TTL_MS) cache = { at: Date.now(), data: await loadMatchQueue(supabaseAdmin()) };
    const { items, stats, matched, engrave } = cache.data;
    const titles: Record<string, string | null> = {};
    const slim = items.filter((x) => x.shop === shop).map((x) => { titles[x.listing_id] = x.title; return { ...x, title: null }; });
    return NextResponse.json({ shop, items: slim, titles, stats, matched, engrave });
  } catch (e) {
    console.error("[online-stock/match]", e);
    return NextResponse.json({ error: "โหลดรายการจับคู่ไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { items?: unknown; batch_label?: unknown; undo_batch?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  // ย้อนทั้งชุด
  if (typeof body.undo_batch === "string") {
    const admin = supabaseAdmin();
    const id = body.undo_batch;
    const metas = (await readKey<BatchMeta[]>(admin, BATCHES_KEY)) ?? [];
    const meta = metas.find((m) => m.id === id);
    if (!meta) return NextResponse.json({ error: "ไม่พบชุดนี้" }, { status: 404 });
    if (meta.undone_at) return NextResponse.json({ error: "ชุดนี้ย้อนไปแล้ว" }, { status: 400 });
    const prev = (await readKey<MatchPrev[]>(admin, batchKey(id))) ?? [];
    try {
      let saved = 0;
      for (let i = 0; i < prev.length; i += 2000) saved += (await saveMatches(admin, prev.slice(i, i + 2000).map((p) => ({ shop: p.shop, code: p.code, brand_id: p.brand_id, sku_id: p.sku_id, ignore: p.ignore })))).saved;
      meta.undone_at = new Date().toISOString();
      await writeKey(admin, BATCHES_KEY, metas);
      cache = null;
      await writeAuditFor(request, admin, { action: "update", entityType: "marketplace_sku_mappings", entityId: null, metadata: { what: "online_stock.match.undo_batch", batch: id, label: meta.label, count: saved, changes: [{ field: "batch", old: meta.label, new: "ย้อนแล้ว" }] } });
      return NextResponse.json({ undone: saved });
    } catch (e) {
      console.error("[online-stock/match undo]", e);
      return NextResponse.json({ error: "ย้อนทั้งชุดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
    }
  }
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
    let batch_id: string | null = null;
    if (r.saved && typeof body.batch_label === "string" && body.batch_label.trim()) {
      batch_id = crypto.randomUUID();
      await writeKey(admin, batchKey(batch_id), r.previous);
      const metas = (await readKey<BatchMeta[]>(admin, BATCHES_KEY)) ?? [];
      metas.unshift({ id: batch_id, at: new Date().toISOString(), by: await actorName(request), label: body.batch_label.trim().slice(0, 120), count: r.saved, undone_at: null });
      await writeKey(admin, BATCHES_KEY, metas.slice(0, 50));
    }
    if (r.saved) await writeAuditFor(request, admin, {
      action: "update", entityType: "marketplace_sku_mappings", entityId: null,
      metadata: { what: "online_stock.match", count: r.saved, batch: batch_id, changes: r.changes.slice(0, 200) },
    });
    return NextResponse.json({ ...r, batch_id });
  } catch (e) {
    console.error("[online-stock/match POST]", e);
    return NextResponse.json({ error: "บันทึกการจับคู่ไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
