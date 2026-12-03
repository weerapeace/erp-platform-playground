/**
 * คลังรูปสำหรับ "สแกนหาอะไหล่ด้วยรูป" — หน้า /master/parts-images
 *
 * GET  /api/admin/image-embeddings                       → { ready, groups: [{ id, code, name, total, with_image, indexed, used_in_bom, used_with_image }] }
 * GET  /api/admin/image-embeddings?view=missing&group=<id>&page=0
 *        → { rows: [{ id, code, name, group, bom_uses }], total } วัตถุดิบที่ยังไม่มีรูป เรียงตามใช้ในสูตร BOM บ่อยสุด (ให้ทีมไล่ถ่าย)
 * POST /api/admin/image-embeddings { groups?: string[] (id), limit?: number }
 *        → ทำลายนิ้วมือรูปปกที่ยังไม่ได้ทำ ทีละชุด (≤40) · { done, failed, remaining } — หน้าจอกดวนจน remaining = 0
 *
 * สิทธิ์: ดู = products.view · ทำลายนิ้วมือ (เสียเงิน ~0.005 บาท/รูป) = admin.paid_services
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { writeAuditFor } from "@/lib/audit";
import { embedR2Image, imageSearchReady, ImageSearchNotReady, IMAGE_EMBED_MODEL, toPgVector } from "@/lib/image-embed-server";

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

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view");
  if (denied) return denied;
  const sp = new URL(request.url).searchParams;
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
  const body = (await request.json().catch(() => ({}))) as { groups?: string[]; limit?: number; skip?: string[] };
  const groups = new Set((body.groups ?? []).filter((x) => typeof x === "string"));
  // รหัสที่รูปเสีย (อ่านไม่ได้จริง) รอบก่อน ๆ — ข้ามไป ไม่งั้นค้างหัวคิวทุกชุด
  const skip = new Set((body.skip ?? []).filter((x) => typeof x === "string").slice(0, 2000));
  const limit = Math.min(40, Math.max(1, Number(body.limit) || 20));
  if (!(await imageSearchReady({ request }))) return NextResponse.json({ error: new ImageSearchNotReady().message }, { status: 503 });

  const [skus, emb] = await Promise.all([loadSkus(), loadEmb()]);
  const done = new Set(emb.map((e) => `${e.sku_id}|${e.image_key}`));
  const todo = skus.filter((s) => hasImg(s) && !skip.has(s.code) && (!groups.size || groups.has(s.material_group_id ?? "")) && !done.has(`${s.id}|${s.cover_image_r2_key}`));
  const batch = todo.slice(0, limit);

  let ok = 0;
  let rateLimited = 0;   // โดน Google จำกัดต่อนาที (429) — ยังอยู่ในคิว รอแล้วทำต่อ ไม่นับเป็นรูปเสีย
  const failed: { code: string; error: string }[] = [];
  const CONC = 4;
  for (let i = 0; i < batch.length; i += CONC) {
    await Promise.all(batch.slice(i, i + CONC).map(async (s) => {
      try {
        const v = await embedR2Image(s.cover_image_r2_key!, { request });
        const { error } = await admin().from("sku_image_embeddings").upsert({
          sku_id: s.id, image_key: s.cover_image_r2_key, source: "cover", model: IMAGE_EMBED_MODEL, embedding: toPgVector(v), deleted_at: null,
        }, { onConflict: "sku_id,image_key,model" });
        if (error) throw new Error(error.message);
        ok++;
      } catch (e) {
        if ((e as { status?: number })?.status === 429) { rateLimited++; return; }
        failed.push({ code: s.code, error: String((e as Error)?.message ?? e).slice(0, 160) });
      }
    }));
  }
  if (ok) await writeAuditFor(request, admin(), { action: "image_index_batch", entityType: "sku_image_embeddings", metadata: { done: ok, failed: failed.length, rate_limited: rateLimited, groups: [...groups] } });
  return NextResponse.json({ done: ok, failed, rateLimited, remaining: Math.max(0, todo.length - ok - failed.length) });
}
