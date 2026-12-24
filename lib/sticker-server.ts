// คลังสติกเกอร์กลาง ฝั่งเซิร์ฟเวอร์ — อ่าน/ลงทะเบียน (ของกลางของ /api/stickers + Creative Studio)
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { attachTags, buildRow, type AssetDbRow } from "@/app/api/assets/shared";
import { guessCategory } from "@/lib/creative-studio-elements";
import { STICKER_TABLE, STICKER_TAG, cleanPalettes, cleanStickerCategory, cleanStickerName, cleanStickerOrigin, type StickerOrigin, type StickerRow } from "@/lib/stickers";

type Admin = SupabaseClient;
const ASSET_COLS = "id, title, file_name, r2_key, asset_type, content_type, ext, size_bytes, width, height, description, collection_id, status, trashed_at, uploaded_by, created_at, master_path, master_url, source, artwork_type, keywords, source_asset_id, vector_r2_key, full_file, brand_id";
const COLS = `asset_id, category, name_en, lottie_r2_key, has_svg, origin, origin_page, palettes, created_at, assets!inner(${ASSET_COLS})`;

type Raw = {
  asset_id: string; category: string; name_en: string | null; lottie_r2_key: string | null; has_svg: boolean;
  origin: string; origin_page: string | null; palettes: unknown; created_at: string;
  assets: (AssetDbRow & { brand_id: string | null }) | (AssetDbRow & { brand_id: string | null })[];
};
function toRow(r: Raw): StickerRow {
  const a = Array.isArray(r.assets) ? r.assets[0] : r.assets;
  return {
    id: r.asset_id, asset: buildRow(a, [], 0), name_en: r.name_en, category: cleanStickerCategory(r.category), lottie_key: r.lottie_r2_key,
    has_svg: r.has_svg && !!a.vector_r2_key, origin: cleanStickerOrigin(r.origin), origin_page: r.origin_page, brand_id: a.brand_id ?? null,
    palettes: cleanPalettes(r.palettes), created_at: r.created_at,
  };
}

/** ตารางยังไม่ถูกสร้าง (ก่อนเจ้าของอนุญาตลงฐานข้อมูล) */
export const isMissingTable = (e: unknown): boolean => {
  const x = (e && typeof e === "object" && "cause" in e && (e as { cause: unknown }).cause ? (e as { cause: unknown }).cause : e) as { code?: string } | null;
  return x?.code === "42P01" || x?.code === "PGRST205" || x?.code === "PGRST200";
};

export async function loadStickers(admin: Admin, opts: { trash?: boolean; ids?: string[] } = {}): Promise<StickerRow[]> {
  const rows = await fetchAllPages<Raw>((from, to) => {
    let q = admin.from(STICKER_TABLE).select(COLS);
    if (opts.ids) q = q.in("asset_id", opts.ids);
    else q = q.eq("assets.status", opts.trash ? "trashed" : "active");
    return q.order("created_at", { ascending: false }).order("asset_id").range(from, to) as unknown as PromiseLike<{ data: Raw[] | null; error: unknown }>;
  }, { strict: true, retries: 1 });
  return rows.map(toRow);
}

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export type StudioSticker = { item_id: string; r2_key: string; words: string; category: string | null; source: "ai" | "freepik" | "manual"; content_type: string; width: number | null; height: number | null; bytes: Uint8Array };
/**
 * ของที่ทำใน Creative Studio → เข้าคลังกลางเอง (ข้อเสนอ 8) แล้วผูก studio_type_items.asset_id
 * ไฟล์ซ้ำกับที่มีในคลัง = ผูกตัวเดิม ไม่เพิ่มซ้ำ · ล้มเหลว = ของใน Studio ยังใช้ได้ปกติ (ไม่ throw)
 */
export async function registerStudioStickers(admin: Admin, items: StudioSticker[], o: { brandId: string | null; userId: string | null }): Promise<number> {
  let n = 0;
  try {
    const { error: missing } = await admin.from(STICKER_TABLE).select("asset_id").limit(1);
    if (missing) { if (!isMissingTable(missing)) console.error("[stickers] studio", missing); return 0; }
    for (const it of items) {
      const checksum = await sha256Hex(it.bytes);
      const { data: dup } = await admin.from("assets").select("id").eq("checksum", checksum).eq("status", "active").limit(1).maybeSingle();
      let assetId = (dup as { id: string } | null)?.id ?? null;
      const isNew = !assetId;
      if (!assetId) {
        const ext = it.r2_key.split(".").pop() ?? "png";
        const title = cleanStickerName(it.words) || "สติกเกอร์จาก Studio";
        const { data, error } = await admin.from("assets").insert({
          title, file_name: `${title.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80)}.${ext}`, r2_key: it.r2_key, asset_type: "image", content_type: it.content_type, ext,
          size_bytes: it.bytes.byteLength, width: it.width, height: it.height, checksum, status: "active", source: "upload", full_file: true,
          brand_id: o.brandId, uploaded_by: o.userId, keywords: it.words || null,
        }).select("id").single();
        if (error || !data) { console.error("[stickers] studio asset", error); continue; }
        assetId = (data as { id: string }).id;
      }
      const origin: StickerOrigin = it.source === "manual" ? "upload" : it.source;
      const { error: e2 } = await admin.from(STICKER_TABLE).upsert({
        asset_id: assetId, category: cleanStickerCategory(it.category ?? guessCategory(it.words)), origin, origin_page: "studio", source_checksum: checksum, created_by: o.userId,
      }, { onConflict: "asset_id", ignoreDuplicates: true });
      if (e2) {
        console.error("[stickers] studio row", e2);
        if (isNew) await admin.from("assets").delete().eq("id", assetId);   // แถวที่เพิ่งสร้างเอง — ไม่ทิ้งไฟล์กำพร้า
        continue;
      }
      if (isNew) await attachTags(admin, assetId, [STICKER_TAG]);
      await admin.from("studio_type_items").update({ asset_id: assetId }).eq("id", it.item_id);
      n++;
    }
  } catch (e) { console.error("[stickers] studio", e); }
  return n;
}
