/**
 * 🏪 แต่งหน้าร้าน — รายการเวอร์ชัน (docs/storefront-designer.md)
 *
 * GET  /api/storefront-designs            รายการเวอร์ชัน (ใหม่สุดบน) · ?trash=1 = ถังขยะ · ?brand_id= กรองแบรนด์
 * POST /api/storefront-designs            สร้างเวอร์ชันใหม่ body = { copy_from?, blank?, blocks?, name?, name_en?, brand_id?, campaign_id? }
 *      ไม่ส่ง copy_from และไม่ blank = ก๊อปบล็อกจากเวอร์ชันล่าสุดของแบรนด์เดียวกัน (ไม่มี = เริ่มว่าง)
 *
 * ของกลาง: guardApi (tasks.view / tasks.create) · writeAudit · requestActor · ตาราง erp_storefront_designs (API เท่านั้น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "../master-v2/[entity]/route";
import { sanitizeBlocks } from "@/lib/storefront-blocks";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const LIST_COLS = "id, name, name_en, design_date, status, brand_id, campaign_id, blocks, platforms_done, cover_r2_key, created_by, created_by_name, created_at, updated_at, deleted_at, brand:brands!brand_id(name, color), campaign:erp_creative_campaigns!campaign_id(name, start_date, end_date)";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v : null);
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);

/** แถวจากฐานข้อมูล → รูปแบบที่หน้าจอใช้ (บล็อกส่งแค่ชนิด + รูปแรก ไว้ทำรูปย่อ/นับ) */
function listItem(r: Record<string, unknown>) {
  const brand = one(r.brand as { name?: string; color?: string | null } | null);
  const camp = one(r.campaign as { name?: string; start_date?: string | null; end_date?: string | null } | null);
  const blocks = sanitizeBlocks(r.blocks);
  return {
    id: String(r.id), name: String(r.name ?? ""), name_en: (r.name_en as string) ?? null,
    design_date: String(r.design_date ?? ""), status: String(r.status ?? "draft"),
    brand_id: (r.brand_id as string) ?? null, brand_label: brand?.name ?? null, brand_color: brand?.color ?? null,
    campaign_id: (r.campaign_id as string) ?? null, campaign_label: camp?.name ?? null,
    campaign_start: camp?.start_date ?? null, campaign_end: camp?.end_date ?? null,
    platforms_done: (r.platforms_done && typeof r.platforms_done === "object" ? r.platforms_done : {}) as Record<string, boolean>,
    cover_r2_key: (r.cover_r2_key as string) ?? null,
    block_count: blocks.length,
    block_kinds: blocks.map((b) => b.kind),
    /** รูปแรก ๆ ของหน้าร้าน (ไว้ทำรูปย่อในรายการ) */
    preview_keys: blocks.flatMap((b) => b.images?.all?.slice(0, 1) ?? []).slice(0, 4),
    created_by_name: (r.created_by_name as string) ?? null,
    created_at: String(r.created_at ?? ""), updated_at: String(r.updated_at ?? ""),
    deleted_at: (r.deleted_at as string) ?? null,
  };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const trash = sp.get("trash") === "1";
  const brandId = uuidOrNull(sp.get("brand_id"));
  let q = supabaseAdmin().from("erp_storefront_designs").select(LIST_COLS)
    .order("design_date", { ascending: false }).order("created_at", { ascending: false }).limit(200);
  q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  if (brandId) q = q.eq("brand_id", brandId);
  const { data, error } = await q;
  if (error) return NextResponse.json({ data: [], error: friendlyDbError(error.message) }, { status: 500 });
  return NextResponse.json({ data: ((data ?? []) as Record<string, unknown>[]).map(listItem) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));

  let brandId = uuidOrNull(body.brand_id);
  let campaignId = uuidOrNull(body.campaign_id);
  let blocks: unknown = [];
  let copiedFrom: string | null = null;
  let srcName = "";
  let srcNameEn: string | null = null;

  const copyFrom = uuidOrNull(body.copy_from);
  if (Array.isArray(body.blocks)) blocks = body.blocks;   // ส่งบล็อกมาเอง (เช่น สินค้าที่หยิบจากแท็บสินค้าน่าโปรโมท) = ไม่ก๊อปจากเวอร์ชันล่าสุด
  else if (copyFrom || body.blank !== true) {
    let sq = admin.from("erp_storefront_designs").select("id, name, name_en, blocks, brand_id, campaign_id").is("deleted_at", null);
    if (copyFrom) sq = sq.eq("id", copyFrom);
    else {
      sq = brandId ? sq.eq("brand_id", brandId) : sq;
      sq = sq.order("design_date", { ascending: false }).order("created_at", { ascending: false });
    }
    const { data: src } = await sq.limit(1).maybeSingle();
    const s = src as { id: string; name: string; name_en: string | null; blocks: unknown; brand_id: string | null; campaign_id: string | null } | null;
    if (copyFrom && !s) return NextResponse.json({ error: "ไม่พบเวอร์ชันต้นทาง" }, { status: 404 });
    if (s) {
      blocks = s.blocks; copiedFrom = s.id; srcName = s.name; srcNameEn = s.name_en;
      if (copyFrom) { brandId = brandId ?? s.brand_id; campaignId = campaignId ?? s.campaign_id; }
    }
  }

  const name = (typeof body.name === "string" && body.name.trim()) ? body.name.trim().slice(0, 200) : (srcName ? `${srcName} (สำเนา)` : "หน้าร้านใหม่");
  const nameEn = (typeof body.name_en === "string" && body.name_en.trim()) ? body.name_en.trim().slice(0, 200) : (srcNameEn ? `${srcNameEn} (copy)` : null);
  const row = {
    name, name_en: nameEn, brand_id: brandId, campaign_id: campaignId,
    blocks: sanitizeBlocks(blocks), status: "draft", copied_from: copiedFrom,
    created_by: actor.id, created_by_name: actor.name, updated_by: actor.id,
  };
  const { data, error } = await admin.from("erp_storefront_designs").insert(row).select("id").single();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 500 });
  const id = String((data as { id: string }).id);
  await writeAudit(admin, {
    action: "create", entityType: "erp_storefront_designs", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { label: name, copied_from: copiedFrom, block_count: row.blocks.length },
  });
  return NextResponse.json({ id });
}
