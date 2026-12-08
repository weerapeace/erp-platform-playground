/**
 * Assets Library API — ตัวช่วยฝั่ง server ที่แตะ DB/R2 (ของกลางของ /api/assets/*)
 *
 * แยกมาไว้ที่นี่ (ไม่ใช่ใน route.ts) เพราะ route.ts ของ Next export ได้แค่ handler/config
 * หน้า client import "type" จากไฟล์นี้ได้ (type ถูกลบตอน build → ไม่ลากโค้ด server เข้า bundle)
 */
import type { NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import type { AssetType } from "@/lib/assets";

export type Db = ReturnType<typeof supabaseAdmin>;

/** 🏷 แท็กในคลังกลางตาม "ที่มา" (folder ของไฟล์ที่อัป) — ไม่อยู่ในรายการ = ใช้ชื่อ folder ตรง ๆ · ใช้ร่วม /api/admin/upload + /api/assets/register */
export const LIBRARY_FOLDER_LABEL: Record<string, string> = {
  "parent-skus": "สินค้า (Parent)", "skus": "สินค้า (SKU)",
  "app-icons": "ไอคอนแอป", "erp-icons": "ไอคอนระบบ", "section-icons": "ไอคอนหมวด", "overview-theme": "ธีมภาพรวม",
  "design-sheets": "งานออกแบบ", "uploads": "อัปทั่วไป", "tv-urgent": "ประกาศด่วนทีวี",
  "storefront-hero": "รูปเปิดหน้าสินค้า (เว็บ)", "storefront-products": "รูปสินค้า (เว็บ)",
  "storefront-videos": "วิดีโอเว็บ", "storefront-images": "รูปเว็บ", "storefront-drops": "ปกชุดมาใหม่ (เว็บ)",
  "color-swatches": "จุดสี (ทะเบียนสี)",
  "belt-parts": "ชิ้นส่วนเข็มขัด (Belt Builder)",
  "pattern-icons": "ไอคอนตั๋วงาน Pattern",
  "configurator-parts": "ชิ้นส่วนตัวประกอบสินค้า",
  "product-originals": "รูปสินค้าตัวเต็ม (ไม่ลดขนาด)",
  "app-logos": "โลโก้แอป/บริการ",
};

// ไซส์ artwork: กว้าง×ยาว + ชื่อกำกับ + หน่วย (เลือกได้ต่อไซส์)
export type AssetSizeUnit = "cm" | "mm" | "in" | "px";
export type AssetSize = { label: string; w: number | null; h: number | null; unit: AssetSizeUnit };

/** normalize sizes jsonb → AssetSize[] (กัน data เพี้ยน) */
export function normalizeSizes(v: unknown): AssetSize[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const unit = ["cm", "mm", "in", "px"].includes(String(o.unit)) ? (o.unit as AssetSizeUnit) : "cm";
    const num = (n: unknown) => (n == null || n === "" ? null : Number(n));
    return { label: String(o.label ?? ""), w: num(o.w), h: num(o.h), unit };
  }).filter((s) => s.label || s.w != null || s.h != null);
}
/** รายการ Artwork ในแผ่นงานพิมพ์ + ไซส์ที่ใช้ + จำนวน (source='print')
 *  ไซส์ = "SKU" ของ artwork (artwork 1 ลายมีหลายไซส์) → ลายเดียวกันคนละไซส์ = คนละแถวได้ */
export type PrintItem = { asset_id: string; title: string; url: string | null; size: AssetSize | null; qty: number };
export function normalizePrintItems(v: unknown): PrintItem[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const qty = Math.max(1, Math.round(Number(o.qty) || 1));
    const size = normalizeSizes(o.size ? [o.size] : [])[0] ?? null;
    return { asset_id: String(o.asset_id ?? "").trim(), title: String(o.title ?? ""), url: o.url ? String(o.url) : null, size, qty };
  }).filter((i) => i.asset_id);
}
/** normalize parent_sku_codes jsonb → string[] */
export function normalizeCodes(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((x) => String(x ?? "").trim()).filter(Boolean))];
}

export type AssetRow = {
  id: string;
  title: string;
  file_name: string;
  r2_key: string;
  url: string;                 // /api/r2-image?key=... (แสดงรูป / ดาวน์โหลด)
  asset_type: AssetType;
  content_type: string | null;
  ext: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  description: string | null;
  collection_id: string | null;
  status: string;              // active | trashed
  trashed_at: string | null;
  uploaded_by: string | null;
  created_at: string;
  master_path: string | null;   // path ไฟล์ต้นฉบับบน NAS (\\nas\... หรือ Z:\...)
  master_url: string | null;    // ลิงก์เว็บ NAS (Synology) เปิดจากนอกออฟฟิศ
  source: string;               // upload | odoo_product | artwork | print
  print_type: string | null;    // ประเภทงานพิมพ์ (DTF/UV/…) — เฉพาะ source='print' · ตั้งค่าที่ erp_print_types
  print_items: PrintItem[];     // Artwork ที่อยู่ในแผ่น + จำนวนต่อชิ้น (เฉพาะ source='print')
  artwork_type: string | null;  // ชนิดหลัก (ตัวแรก) — คงไว้เพื่อ backward-compat + ที่อื่นที่อ่าน field เดิม
  artwork_types: string[];      // ชนิดทั้งหมด (m2m) — โลโก้/ลายพิมพ์/แพทเทิร์น/ม็อกอัป/... (เฉพาะ artwork)
  keywords: string | null;      // คำค้นเพิ่มเติม (คำพ้อง/ชื่ออื่น) — รวมเข้า search
  sizes: AssetSize[];           // หลายไซส์ (กว้าง×ยาว+ชื่อ+หน่วย) — artwork
  parent_sku_codes: string[];   // Parent SKU ที่ใช้ artwork นี้
  vector_key?: string | null;      // SVG เวกเตอร์คู่กับ PNG (เปลี่ยนสีได้ · lib/svg-recolor vectorUrl)
  source_asset_id?: string | null; // ไฟล์ต้นฉบับ (.ai/.pdf/.svg) ที่ PNG นี้ถูกแยกออกมา (ตัวแยกชิ้น components/vector-splitter)
  piece_drive?: { status: "ok" | "pending" | "failed"; url?: string | null; name?: string | null; folder_url?: string | null; error?: string | null; kind?: "piece" | "original" } | null; // PNG ชิ้น / ไฟล์ต้นฉบับ (kind original) บน Google Drive (lib/split-pieces-server)
  split_at?: string | null;        // ไฟล์ต้นทางนี้แยกชิ้นล่าสุดเมื่อไร (ป้าย "แยกชิ้นแล้ว")
  tags: string[];
  usage_count: number;
};

export type AssetUsage = {
  module: string;
  record_id: string;
  record_label: string | null;
  field: string | null;
  created_at: string;
};

export type AssetDetail = AssetRow & { usages: AssetUsage[]; collection_ids: string[]; brand_id: string | null };

/** dict columns ที่ดึงจากตาราง assets */
export type AssetDbRow = {
  id: string; title: string; file_name: string; r2_key: string; asset_type: AssetType;
  content_type: string | null; ext: string | null; size_bytes: number | null;
  width: number | null; height: number | null; description: string | null;
  collection_id: string | null; status: string; trashed_at: string | null;
  uploaded_by: string | null; created_at: string;
  master_path: string | null; master_url: string | null;
  source: string; artwork_type: string | null; keywords: string | null;
  print_type?: string | null; print_items?: unknown;
  sizes?: unknown; parent_sku_codes?: unknown; artwork_types?: unknown;
  source_asset_id?: string | null;
  vector_r2_key?: string | null;
  piece_drive?: unknown; split_at?: string | null;
};

// drive:<fileId> = ไฟล์อยู่ Google Drive ไม่มีสำเนาใน R2 (เช่นวิดีโอในอัลบั้ม Contents ที่ทำภาพปกไม่ได้) → ย่อผ่าน /api/drive/thumb
export const urlFor = (key: string) => key.startsWith("drive:")
  ? `/api/drive/thumb?id=${encodeURIComponent(key.slice(6))}&w=1200`
  : `/api/r2-image?key=${encodeURIComponent(key)}`;

/** ตัด char พิเศษที่ทำ .or() ของ PostgREST พัง */
export const sanitizeToken = (t: string) => t.replace(/[,()%*]/g, " ").trim();

/** ประกอบ AssetRow จากแถว DB + tags + usage_count */
export function buildRow(r: AssetDbRow, tags: string[], usageCount: number): AssetRow {
  return {
    id: r.id,
    title: r.title || r.file_name,
    file_name: r.file_name,
    r2_key: r.r2_key,
    url: urlFor(r.r2_key),
    asset_type: r.asset_type,
    content_type: r.content_type,
    ext: r.ext,
    size_bytes: r.size_bytes,
    width: r.width,
    height: r.height,
    description: r.description,
    collection_id: r.collection_id,
    status: r.status,
    trashed_at: r.trashed_at,
    uploaded_by: r.uploaded_by,
    created_at: r.created_at,
    master_path: r.master_path,
    master_url: r.master_url,
    source: r.source,
    print_type: r.print_type ?? null,
    print_items: normalizePrintItems(r.print_items),
    artwork_type: r.artwork_type,
    artwork_types: normalizeCodes(r.artwork_types),
    keywords: r.keywords,
    sizes: normalizeSizes(r.sizes),
    parent_sku_codes: normalizeCodes(r.parent_sku_codes),
    source_asset_id: r.source_asset_id ?? null,
    vector_key: r.vector_r2_key ?? null,
    piece_drive: (r.piece_drive as AssetRow["piece_drive"]) ?? null,
    split_at: r.split_at ?? null,
    tags,
    usage_count: usageCount,
  };
}

/** ชื่อแท็กต่อ asset id */
export async function loadTags(admin: Db, ids: string[]): Promise<Map<string, string[]>> {
  const m = new Map<string, string[]>();
  if (ids.length === 0) return m;
  const { data } = await admin.from("asset_tag_map").select("asset_id, asset_tags(name)").in("asset_id", ids);
  type TagJoin = { asset_id: string; asset_tags: { name: string } | { name: string }[] | null };
  for (const row of (data ?? []) as unknown as TagJoin[]) {
    const at = row.asset_tags;
    const name = Array.isArray(at) ? at[0]?.name : at?.name;
    if (!name) continue;
    const arr = m.get(row.asset_id) ?? [];
    arr.push(name);
    m.set(row.asset_id, arr);
  }
  return m;
}

/** จำนวน "ถูกใช้" ต่อ asset id */
export async function loadUsageCounts(admin: Db, ids: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (ids.length === 0) return m;
  const { data } = await admin.from("asset_usages").select("asset_id").in("asset_id", ids);
  for (const row of (data ?? []) as { asset_id: string }[]) m.set(row.asset_id, (m.get(row.asset_id) ?? 0) + 1);
  return m;
}

/**
 * จำนวนไฟล์ที่ยังใช้งาน (status=active) ต่อกลุ่ม — อัลบั้ม / แท็ก
 * นับที่ฐานข้อมูลคำถามเดียว (RPC erp_asset_group_counts · migration 202611250100) ไม่ดึงแถวมานับเอง → ไม่โดนเพดาน 1,000 แถวของ PostgREST
 * (เดิมดึงไฟล์ active ทั้งคลัง ~9.7k มาเทียบ → ได้แค่ 1,000 → อัลบั้มขึ้น (0) / แท็กนับขาด)
 * (เดิมอีกรอบ: นับทีละกลุ่ม = แท็ก 35 + อัลบั้ม 11 = 46 คำขอพร้อมกันต่อการเปิดหน้า → ช่วงฐานข้อมูลหนักหน้าค้าง "กำลังโหลด..." หลายวินาที)
 */
export async function countActiveByGroup(admin: Db, mapTable: "asset_collection_map" | "asset_tag_map", groupCol: "collection_id" | "tag_id", groupIds: string[]): Promise<Map<string, number>> {
  if (groupIds.length === 0) return new Map();
  const { data, error } = await admin.rpc("erp_asset_group_counts", { p_kind: mapTable === "asset_tag_map" ? "tag" : "collection" });
  if (!error && Array.isArray(data)) {
    const all = new Map((data as { group_id: string; n: number | string }[]).map((r) => [r.group_id, Number(r.n) || 0]));
    return new Map(groupIds.map((id) => [id, all.get(id) ?? 0]));
  }
  // สำรอง (ฟังก์ชันในฐานข้อมูลยังไม่พร้อม/ล้ม): นับทีละกลุ่มแบบเดิม
  const entries = await Promise.all(groupIds.map(async (id) => {
    const { count } = await admin.from(mapTable).select("asset_id, assets!inner(status)", { count: "exact", head: true })
      .eq(groupCol, id).eq("assets.status", "active");
    return [id, count ?? 0] as const;
  }));
  return new Map(entries);
}

/** ดึง 1 แถวพร้อม tags + usage_count */
export async function rowOf(admin: Db, r: AssetDbRow): Promise<AssetRow> {
  const tags  = (await loadTags(admin, [r.id])).get(r.id) ?? [];
  const usage = (await loadUsageCounts(admin, [r.id])).get(r.id) ?? 0;
  return buildRow(r, tags, usage);
}

/**
 * ชื่อแท็ก → id (ของกลางของคลัง · ทุกที่ที่ติดแท็กด้วย "ชื่อ" ต้องผ่านตัวนี้)
 * - เจอชื่อตรง หรือเป็น "ชื่อเก่า" (aliases) ของแท็กที่ถูกรวมไปแล้ว → ใช้แท็กหลัก (รวมแท็กแล้วแท็กเก่าไม่งอกกลับ)
 * - ไม่เจอ + create → สร้างใหม่ · system = แท็กที่ระบบตั้งจากที่มาของไฟล์ → ใส่กลุ่ม "ที่มา (ระบบตั้งให้)"
 */
export async function resolveTagIds(admin: Db, names: string[], opts: { create?: boolean; system?: boolean } = {}): Promise<Map<string, string>> {
  const want = [...new Set(names.map((n) => String(n ?? "").trim()).filter(Boolean))];
  const out = new Map<string, string>();
  if (!want.length) return out;
  const [{ data: byName }, { data: byAlias }] = await Promise.all([
    admin.from("asset_tags").select("id, name").in("name", want),
    admin.from("asset_tags").select("id, aliases").overlaps("aliases", want),
  ]);
  for (const r of (byAlias ?? []) as { id: string; aliases: string[] | null }[])
    for (const a of r.aliases ?? []) if (want.includes(a)) out.set(a, r.id);
  for (const r of (byName ?? []) as { id: string; name: string }[]) out.set(r.name, r.id);   // ชื่อตรงชนะชื่อเก่า
  if (opts.create) {
    let groupId: string | null = null;
    if (opts.system) {
      const { data: g } = await admin.from("asset_tag_groups").select("id").eq("is_system", true).order("sort_order").limit(1).maybeSingle();
      groupId = (g?.id as string) ?? null;
    }
    for (const name of want) {
      if (out.has(name)) continue;
      const { data: created } = await admin.from("asset_tags").insert({ name, ...(groupId ? { group_id: groupId } : {}) }).select("id").maybeSingle();
      if (created?.id) { out.set(name, created.id as string); continue; }
      // ชนกันพร้อมกัน (อีกคำขอสร้างไปก่อน) → อ่านซ้ำ
      const { data: ex } = await admin.from("asset_tags").select("id").eq("name", name).maybeSingle();
      if (ex?.id) out.set(name, ex.id as string);
    }
  }
  return out;
}

/** สร้างแท็กถ้ายังไม่มี แล้วผูกเข้ากับ asset (ชื่อแท็ก → id) · system = แท็กที่ระบบตั้งจาก "ที่มา" ของไฟล์ */
export async function attachTags(admin: Db, assetId: string, names: string[], opts: { system?: boolean } = {}): Promise<void> {
  const ids = [...new Set((await resolveTagIds(admin, names, { create: true, system: opts.system })).values())];
  if (ids.length)
    await admin.from("asset_tag_map").upsert(
      ids.map((tag_id) => ({ asset_id: assetId, tag_id })),
      { onConflict: "asset_id,tag_id", ignoreDuplicates: true },
    );
}

/** auth.uid ของผู้เรียก (สำหรับ audit) — null ถ้าไม่มี */
export async function actorId(request: NextRequest): Promise<string | null> {
  try {
    const { data } = await supabaseFromRequest(request).auth.getUser();
    return data.user?.id ?? null;
  } catch { return null; }
}

/** อัลบั้มทั้งหมดที่ asset อยู่ (asset อยู่ได้หลายอัลบั้ม ผ่าน asset_collection_map) */
export async function loadCollectionIds(admin: Db, assetId: string): Promise<string[]> {
  const { data } = await admin.from("asset_collection_map").select("collection_id").eq("asset_id", assetId);
  return (data ?? []).map((r) => (r as { collection_id: string }).collection_id);
}

/** ตั้งอัลบั้มของ asset (แทนที่ทั้งชุด) + sync assets.collection_id = อัลบั้มแรก (ให้ฟิลเตอร์ "ไม่อยู่อัลบั้ม" ทำงาน) */
export async function setCollections(admin: Db, assetId: string, ids: string[]): Promise<void> {
  const clean = [...new Set(ids.filter(Boolean))];
  // ลบเฉพาะอัลบั้มที่เอาออก (ไม่ล้างทั้งชุด) → แถวเดิมคงอยู่ ลำดับรูปที่จัดเองในอัลบั้ม (sort_order) ไม่หาย
  const { data: cur } = await admin.from("asset_collection_map").select("collection_id").eq("asset_id", assetId);
  const removed = ((cur ?? []) as { collection_id: string }[]).map((r) => r.collection_id).filter((c) => !clean.includes(c));
  if (removed.length) await admin.from("asset_collection_map").delete().eq("asset_id", assetId).in("collection_id", removed);
  if (clean.length)
    await admin.from("asset_collection_map").upsert(
      clean.map((collection_id) => ({ asset_id: assetId, collection_id })),
      { onConflict: "asset_id,collection_id", ignoreDuplicates: true });
  await admin.from("assets").update({ collection_id: clean[0] ?? null }).eq("id", assetId);
}
