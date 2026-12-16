/**
 * คลังรูปสำหรับ "สแกนหาอะไหล่ด้วยรูป" — หน้า /master/parts-images
 *
 * GET  /api/admin/image-embeddings                       → { ready, groups: [{ id, code, name, total, with_image, indexed, used_in_bom, used_with_image }] }
 * GET  /api/admin/image-embeddings?view=missing&group=<id>&page=0
 *        → { rows: [{ id, code, name, group, bom_uses }], total } วัตถุดิบที่ยังไม่มีรูป เรียงตามใช้ในสูตร BOM บ่อยสุด (ให้ทีมไล่ถ่าย)
 * POST /api/admin/image-embeddings { groups?: string[] (id), limit?: number }
 *        → ทำลายนิ้วมือรูปปกที่ยังไม่ได้ทำ ทีละชุด (≤40) · { done, failed, remaining } — หน้าจอกดวนจน remaining = 0
 *
 * GET  ?kind=fg  → { ready, brands: [{ id ("none" = ไม่มีแบรนด์), name, total, indexed, to_index }] } สินค้าสำเร็จรูป (ไม่มีกลุ่มวัตถุดิบ) แยกตามแบรนด์ของ Parent
 * POST { kind: "fg", brands?: string[] } → เก็บรูปปกสินค้าสำเร็จรูป (ไม่ส่งแบรนด์ = ทุกแบรนด์) · ตัวทำจริง lib/image-index-server
 *
 * สิทธิ์: ดู = products.view · ทำลายนิ้วมือ (เสียเงิน ~0.005 บาท/รูป) = admin.paid_services
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { writeAuditFor } from "@/lib/audit";
import { imageSearchReady, ImageSearchNotReady, IMAGE_EMBED_MODEL } from "@/lib/image-embed-server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { NO_BRAND, brandOf, embKey, embedCovers, hasCover, loadEmb as loadEmbAll, loadIndexSkus, parentBrands } from "@/lib/image-index-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Sku = { id: string; code: string; name_th: string | null; material_group_id: string | null; cover_image_r2_key: string | null };
type Emb = { sku_id: string; image_key: string };

const admin = () => supabaseAdmin();
const hasImg = (s: Sku) => !!(s.cover_image_r2_key && s.cover_image_r2_key.trim());

async function loadSkus(): Promise<Sku[]> {
  return fetchAllPages<Sku>((from, to) => admin().from("skus_v2")
    .select("id, code, name_th, material_group_id, cover_image_r2_key")
    .not("material_group_id", "is", null).not("is_active", "is", false).order("id").range(from, to));
}
async function loadEmb(): Promise<Emb[]> {
  return fetchAllPages<Emb>((from, to) => admin().from("sku_image_embeddings")
    .select("sku_id, image_key").eq("model", IMAGE_EMBED_MODEL).is("deleted_at", null).order("id").range(from, to));
}
/** รหัสวัตถุดิบ → ใช้ในสูตร BOM กี่บรรทัด */
async function loadBomUses(): Promise<Map<string, number>> {
  const rows = await fetchAllPages<{ component_sku: string | null }>((from, to) => admin().from("bom_lines")
    .select("component_sku").not("is_active", "is", false).order("id").range(from, to));
  const m = new Map<string, number>();
  for (const r of rows) if (r.component_sku) m.set(r.component_sku, (m.get(r.component_sku) ?? 0) + 1);
  return m;
}

/** สินค้าสำเร็จรูป แยกตามแบรนด์ */
async function fgSummary(request: NextRequest): Promise<NextResponse> {
  const db = admin();
  const [skus, emb] = await Promise.all([loadIndexSkus(db, "fg"), loadEmbAll(db)]);
  const pb = await parentBrands(db, skus.map((s) => s.parent_sku_id ?? ""));
  const done = new Set(emb.map((e) => embKey(e.sku_id, e.image_key)));
  const embSku = new Set(emb.map((e) => e.sku_id));
  const agg = new Map<string, { total: number; indexed: number; to_index: number }>();
  for (const s of skus) {
    if (!hasCover(s)) continue;
    const b = brandOf(s, pb);
    const a = agg.get(b) ?? { total: 0, indexed: 0, to_index: 0 };
    a.total++;
    if (embSku.has(s.id)) a.indexed++;
    if (!done.has(embKey(s.id, s.cover_image_r2_key))) a.to_index++;
    agg.set(b, a);
  }
  const ids = [...agg.keys()].filter((x) => x !== NO_BRAND);
  const { data: bs } = ids.length ? await db.from("brands").select("id, name").in("id", ids) : { data: [] };
  const name = new Map(((bs ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const brands = [...agg].map(([id, a]) => ({ id, name: id === NO_BRAND ? null : name.get(id) ?? null, ...a })).sort((x, y) => y.total - x.total);
  return NextResponse.json({ ready: await imageSearchReady({ request }), brands });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view");
  if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  if (sp.get("kind") === "fg") return fgSummary(request);
  const [skus, emb, uses, { data: groups }] = await Promise.all([
    loadSkus(), loadEmb(), loadBomUses(),
    admin().from("material_groups").select("id, code, name").order("name"),
  ]);
  const embSku = new Set(emb.map((e) => e.sku_id));
  const findable = (s: Sku) => hasImg(s) || embSku.has(s.id);

  if (sp.get("view") === "missing") {
    const g = sp.get("group") ?? "";
    const page = Math.max(0, parseInt(sp.get("page") ?? "0", 10) || 0);
    const gName = new Map(((groups ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
    const list = skus.filter((s) => !findable(s) && (!g || s.material_group_id === g))
      .map((s) => ({ id: s.id, code: s.code, name: s.name_th ?? "", group: gName.get(s.material_group_id ?? "") ?? "", bom_uses: uses.get(s.code) ?? 0 }))
      .sort((a, b) => b.bom_uses - a.bom_uses || a.code.localeCompare(b.code));
    return NextResponse.json({ rows: list.slice(page * 50, page * 50 + 50), total: list.length });
  }

  const embCover = new Set(emb.map((e) => `${e.sku_id}|${e.image_key}`));
  const out = ((groups ?? []) as { id: string; code: string; name: string }[]).map((g) => {
    const mine = skus.filter((s) => s.material_group_id === g.id);
    const used = mine.filter((s) => uses.has(s.code));
    return {
      ...g,
      total: mine.length,
      with_image: mine.filter(findable).length,
      indexed: mine.filter((s) => embSku.has(s.id)).length,
      to_index: mine.filter((s) => hasImg(s) && !embCover.has(`${s.id}|${s.cover_image_r2_key}`)).length,
      used_in_bom: used.length,
      used_with_image: used.filter(findable).length,
    };
  }).filter((g) => g.total > 0).sort((a, b) => b.total - a.total);
  return NextResponse.json({ ready: await imageSearchReady({ request }), groups: out });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "admin.paid_services");
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { groups?: string[]; limit?: number; skip?: string[]; kind?: string; brands?: string[] };
  const groups = new Set((body.groups ?? []).filter((x) => typeof x === "string"));
  // รหัสที่รูปเสีย (อ่านไม่ได้จริง) รอบก่อน ๆ — ข้ามไป ไม่งั้นค้างหัวคิวทุกชุด
  const skip = new Set((body.skip ?? []).filter((x) => typeof x === "string").slice(0, 2000));
  const limit = Math.min(40, Math.max(1, Number(body.limit) || 20));
  if (!(await imageSearchReady({ request }))) return NextResponse.json({ error: new ImageSearchNotReady().message }, { status: 503 });

  // สินค้าสำเร็จรูป (แยกตามแบรนด์ของ Parent)
  if (body.kind === "fg") {
    const db = admin();
    const brands = new Set((body.brands ?? []).filter((x) => typeof x === "string"));
    const [fg, embAll] = await Promise.all([loadIndexSkus(db, "fg"), loadEmbAll(db)]);
    const pb = brands.size ? await parentBrands(db, fg.map((s) => s.parent_sku_id ?? "")) : new Map<string, string | null>();
    const doneFg = new Set(embAll.map((e) => embKey(e.sku_id, e.image_key)));
    const todoFg = fg.filter((s) => hasCover(s) && !skip.has(s.code) && (!brands.size || brands.has(brandOf(s, pb))) && !doneFg.has(embKey(s.id, s.cover_image_r2_key)));
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const r = await embedCovers(db, todoFg.slice(0, limit), { request }, user?.id ?? null);
    if (r.ok) await writeAuditFor(request, db, { action: "image_index_batch", entityType: "sku_image_embeddings", metadata: { kind: "fg", done: r.ok, failed: r.failed.length, rate_limited: r.rateLimited, brands: [...brands] } });
    return NextResponse.json({ done: r.ok, failed: r.failed, rateLimited: r.rateLimited, remaining: Math.max(0, todoFg.length - r.ok - r.failed.length) });
  }

  const [skus, emb] = await Promise.all([loadSkus(), loadEmb()]);
  const done = new Set(emb.map((e) => `${e.sku_id}|${e.image_key}`));
  const todo = skus.filter((s) => hasImg(s) && !skip.has(s.code) && (!groups.size || groups.has(s.material_group_id ?? "")) && !done.has(`${s.id}|${s.cover_image_r2_key}`));
  const batch = todo.slice(0, limit);

  // โดน Google จำกัดต่อนาที (429) — ยังอยู่ในคิว รอแล้วทำต่อ ไม่นับเป็นรูปเสีย · ตัวทำจริงใช้ร่วมกับสินค้าสำเร็จรูป/งานกลางคืน
  const { ok, failed, rateLimited } = await embedCovers(admin(), batch.map((s) => ({ ...s, parent_sku_id: null })), { request });
  if (ok) await writeAuditFor(request, admin(), { action: "image_index_batch", entityType: "sku_image_embeddings", metadata: { done: ok, failed: failed.length, rate_limited: rateLimited, groups: [...groups] } });
  return NextResponse.json({ done: ok, failed, rateLimited, remaining: Math.max(0, todo.length - ok - failed.length) });
}
