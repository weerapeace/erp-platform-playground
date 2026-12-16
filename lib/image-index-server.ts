/**
 * เก็บรูปปก SKU เข้าระบบค้นด้วยรูป (ลายนิ้วมือรูป) — ตัวกลางของหน้า /master/parts-images + งานกลางคืน
 *   kind "material" = วัตถุดิบ (มีกลุ่มวัตถุดิบ) · kind "fg" = สินค้าสำเร็จรูป (ไม่มีกลุ่มวัตถุดิบ · แยกตามแบรนด์ของ Parent)
 *   เก็บแล้วข้าม (sku + รูปเดียวกัน) · รูปปกเปลี่ยน = เก็บรูปใหม่ แล้วปิดรูปปกเก่าของ SKU นั้น (ค้นแล้วไม่โผล่รูปเก่า)
 *   ค่าใช้จ่าย ~0.005 บาท/รูป ผ่านศูนย์ AI key ai.image_search (ปิดได้)
 *   ใช้ที่: /api/admin/image-embeddings (กดเอง · admin.paid_services) · /api/cron/asset-look-hash (เก็บรูปใหม่ทุกคืน)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { embedR2Image, IMAGE_EMBED_MODEL, toPgVector } from "@/lib/image-embed-server";
import type { UseCtx } from "@/lib/paid-services-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export type IndexKind = "material" | "fg";
export type IndexSku = { id: string; code: string; name_th: string | null; material_group_id: string | null; cover_image_r2_key: string | null; parent_sku_id: string | null; updated_at?: string | null };
export type IndexEmb = { sku_id: string; image_key: string };

export const hasCover = (s: IndexSku) => !!(s.cover_image_r2_key && s.cover_image_r2_key.trim());
export const embKey = (skuId: string, key: string | null) => `${skuId}|${key ?? ""}`;
/** แบรนด์ที่ไม่มี (Parent ไม่มีแบรนด์ / SKU ไม่มี Parent) */
export const NO_BRAND = "none";

export async function loadIndexSkus(admin: Admin, kind: IndexKind): Promise<IndexSku[]> {
  return fetchAllPages<IndexSku>((from, to) => {
    let q = admin.from("skus_v2").select("id, code, name_th, material_group_id, cover_image_r2_key, parent_sku_id, updated_at").not("is_active", "is", false);
    q = kind === "material" ? q.not("material_group_id", "is", null) : q.is("material_group_id", null);
    return q.order("id").range(from, to);
  });
}

export async function loadEmb(admin: Admin): Promise<IndexEmb[]> {
  return fetchAllPages<IndexEmb>((from, to) => admin.from("sku_image_embeddings")
    .select("sku_id, image_key").eq("model", IMAGE_EMBED_MODEL).is("deleted_at", null).order("id").range(from, to));
}

/** Parent → แบรนด์ (ทีละก้อน กัน URL ยาวเกิน) */
export async function parentBrands(admin: Admin, parentIds: string[]): Promise<Map<string, string | null>> {
  const ids = [...new Set(parentIds.filter(Boolean))];
  const out = new Map<string, string | null>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await admin.from("parent_skus_v2").select("id, brand_id").in("id", ids.slice(i, i + 300));
    for (const r of (data ?? []) as { id: string; brand_id: string | null }[]) out.set(r.id, r.brand_id);
  }
  return out;
}
export const brandOf = (s: IndexSku, pb: Map<string, string | null>) => (s.parent_sku_id ? pb.get(s.parent_sku_id) ?? null : null) ?? NO_BRAND;

/** ทำลายนิ้วมือรูปปกทีละชุด (พร้อมกัน 4) · 429 = โควตา Google เต็ม ยังอยู่ในคิว */
export async function embedCovers(admin: Admin, batch: IndexSku[], ctx: UseCtx, by: string | null = null) {
  let ok = 0, rateLimited = 0;
  const failed: { code: string; error: string }[] = [];
  for (let i = 0; i < batch.length; i += 4) {
    await Promise.all(batch.slice(i, i + 4).map(async (s) => {
      try {
        const key = s.cover_image_r2_key!;
        const v = await embedR2Image(key, ctx);
        const { error } = await admin.from("sku_image_embeddings").upsert({
          sku_id: s.id, image_key: key, source: "cover", model: IMAGE_EMBED_MODEL, embedding: toPgVector(v), deleted_at: null, ...(by ? { created_by: by } : {}),
        }, { onConflict: "sku_id,image_key,model" });
        if (error) throw new Error(error.message);
        // รูปปกเปลี่ยน → ปิดรูปปกเก่าของ SKU นี้ (รูปจากการสแกนไม่แตะ)
        await admin.from("sku_image_embeddings").update({ deleted_at: new Date().toISOString() })
          .eq("sku_id", s.id).eq("source", "cover").eq("model", IMAGE_EMBED_MODEL).neq("image_key", key).is("deleted_at", null);
        ok++;
      } catch (e) {
        if ((e as { status?: number })?.status === 429) { rateLimited++; return; }
        failed.push({ code: s.code, error: String((e as Error)?.message ?? e).slice(0, 160) });
      }
    }));
  }
  return { ok, failed, rateLimited };
}

/** งานกลางคืน: เก็บรูปปกของ SKU ที่เพิ่ง สร้าง/แก้ ใน N วันล่าสุด (ทั้งวัตถุดิบและสินค้าสำเร็จรูป) — ไม่ไล่ของค้างทั้งคลัง (อันนั้นแอดมินกดเองที่หน้า) */
export async function indexRecentCovers(admin: Admin, opts: { days?: number; limit?: number; ctx?: UseCtx } = {}) {
  const since = new Date(Date.now() - (opts.days ?? 3) * 86400_000).toISOString();
  const recent = await fetchAllPages<IndexSku>((from, to) => admin.from("skus_v2")
    .select("id, code, name_th, material_group_id, cover_image_r2_key, parent_sku_id, updated_at")
    .not("is_active", "is", false).gte("updated_at", since).not("cover_image_r2_key", "is", null).order("id").range(from, to));
  const cand = recent.filter(hasCover);
  if (!cand.length) return { checked: 0, ok: 0, failed: 0, rateLimited: 0, remaining: 0 };
  const done = new Set<string>();
  for (let i = 0; i < cand.length; i += 300) {
    const { data } = await admin.from("sku_image_embeddings").select("sku_id, image_key").eq("model", IMAGE_EMBED_MODEL).is("deleted_at", null).in("sku_id", cand.slice(i, i + 300).map((s) => s.id));
    for (const e of (data ?? []) as IndexEmb[]) done.add(embKey(e.sku_id, e.image_key));
  }
  const todo = cand.filter((s) => !done.has(embKey(s.id, s.cover_image_r2_key)));
  const r = await embedCovers(admin, todo.slice(0, opts.limit ?? 120), opts.ctx ?? { place: "cron" });
  return { checked: cand.length, ok: r.ok, failed: r.failed.length, rateLimited: r.rateLimited, remaining: Math.max(0, todo.length - r.ok - r.failed.length) };
}
