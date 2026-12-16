/**
 * ค้นวัตถุดิบ/อะไหล่ด้วยรูป (ของกลาง ImageSearchModal ใช้)
 *
 * GET  /api/bom/components/image-search            → { ready, indexed }  (พร้อมใช้ไหม + มีรูปในคลังค้นได้กี่รูป)
 * POST /api/bom/components/image-search  (multipart)
 *   image   = ไฟล์รูป (ถ่าย/วาง/ลาก)
 *   groups  = รหัสกลุ่มวัตถุดิบคั่น , (ว่าง = ทุกหมวด)
 *   limit   = จำนวนผล (ค่าเริ่ม 20 · สูงสุด 40)
 *   detail  = "1" → แนบที่เก็บ (คลัง/ตำแหน่ง/จำนวน) ของแต่ละตัว (หน้าสแกนอะไหล่บนมือถือ)
 *   → { data: [BomComponent + similarity + stock_on_hand + locations?], ready }
 *
 * ผลเรียงตามความใกล้ — โชว์หลายตัวให้คนเลือกเอง (ห่วงต่างขนาด/สีใกล้กัน AI แยกไม่ค่อยได้)
 * สิทธิ์: products.view · เสียเงินต่อครั้ง ~0.005 บาท (ลงยอดศูนย์ AI ที่เสียเงิน key ai.image_search)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { BOM_COMPONENT_SELECT, mapBomComponentRow } from "@/lib/bom-component-row";
import { loadSkuStock } from "@/lib/sku-stock";
import { embedImage, imageSearchReady, ImageSearchNotReady, IMAGE_EMBED_MODEL, toPgVector } from "@/lib/image-embed-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

const MAX_BYTES = 12 * 1024 * 1024;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const { count } = await admin.from("sku_image_embeddings").select("id", { count: "exact", head: true }).eq("model", IMAGE_EMBED_MODEL).is("deleted_at", null);
  return NextResponse.json({ ready: await imageSearchReady({ request }), indexed: count ?? 0 });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view");
  if (denied) return denied;

  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "ส่งรูปไม่ถูกต้อง" }, { status: 400 }); }
  const file = form.get("image");
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "ยังไม่ได้แนบรูป" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "รูปใหญ่เกิน 12MB" }, { status: 400 });
  const groups = String(form.get("groups") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const limit = Math.min(40, Math.max(1, parseInt(String(form.get("limit") ?? "20"), 10) || 20));
  const detail = String(form.get("detail") ?? "") === "1";

  const admin = supabaseAdmin();
  // ไม่ระบุหมวด = ทุกหมวดวัตถุดิบ (ไม่รวมสินค้าสำเร็จรูป ที่เริ่มเก็บรูปเข้าระบบค้น 2026-12-16 สำหรับหน้านับสต๊อก)
  let gq = admin.from("material_groups").select("id");
  if (groups.length) gq = gq.in("code", groups);
  const { data: g } = await gq;
  const groupIds = ((g ?? []) as { id: string }[]).map((x) => x.id);
  if (!groupIds.length) return NextResponse.json({ data: [], ready: true });

  let vector: number[];
  try { vector = await embedImage(await file.arrayBuffer(), { request }); }
  catch (e) {
    if (e instanceof ImageSearchNotReady) return NextResponse.json({ error: e.message, ready: false }, { status: 503 });
    return NextResponse.json({ error: "อ่านรูปไม่สำเร็จ ลองถ่ายใหม่ให้เห็นชิ้นงานชัด ๆ" }, { status: 502 });
  }

  const { data: hits, error } = await admin.rpc("match_sku_images", {
    query: toPgVector(vector), p_model: IMAGE_EMBED_MODEL, group_ids: groupIds, match_count: limit,
  });
  if (error) return NextResponse.json({ error: "ค้นหาไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const rows = ((hits ?? []) as { sku_id: string; image_key: string; similarity: number }[])
    .sort((a, b) => b.similarity - a.similarity).slice(0, limit);
  const ids = rows.map((r) => r.sku_id);
  if (!ids.length) return NextResponse.json({ data: [], ready: true });

  const [{ data: skus }, stock] = await Promise.all([
    admin.from("skus_v2").select(BOM_COMPONENT_SELECT).in("id", ids),
    loadSkuStock(admin, ids),
  ]);
  const byId = new Map(((skus ?? []) as unknown as Record<string, unknown>[]).map((r) => [String(r.id), mapBomComponentRow(r)]));

  let locs = new Map<string, { warehouse: string; location: string | null; qty: number }[]>();
  if (detail) {
    const { data: bal } = await admin.from("erp_playground_stock_balances")
      .select("product_id, location_code, qty_on_hand, wh:erp_playground_warehouses!warehouse_id ( code, name )")
      .in("product_id", ids).gt("qty_on_hand", 0).limit(500);
    locs = new Map();
    for (const b of (bal ?? []) as Record<string, unknown>[]) {
      const wh = (Array.isArray(b.wh) ? b.wh[0] : b.wh) as { code?: string; name?: string } | null;
      const list = locs.get(String(b.product_id)) ?? [];
      list.push({ warehouse: wh?.name || wh?.code || "คลัง", location: (b.location_code as string) || null, qty: Number(b.qty_on_hand) || 0 });
      locs.set(String(b.product_id), list);
    }
  }

  const data = rows.flatMap((r) => {
    const c = byId.get(r.sku_id);
    if (!c) return [];
    const s = stock.get(r.sku_id);
    return [{
      ...c,
      image_key: c.image_key ?? r.image_key,   // ไม่มีปก แต่มีรูปที่ถ่ายไว้ → โชว์รูปนั้น
      similarity: Math.round(Math.max(0, Math.min(1, r.similarity)) * 100),
      stock_on_hand: s ? s.onHand : null,
      ...(detail ? { locations: locs.get(r.sku_id) ?? [] } : {}),
    }];
  });
  return NextResponse.json({ data, ready: true });
}
