/**
 * พอร์ทัลลูกค้า — ส่วน "รูปสินค้า" (หลังบ้าน) · หน้า app/a/portal/images.tsx · กติกาตัวจัดการ: lib/customer-portal/types.ts
 * คู่มือ: docs/customer-portal-images.md
 *
 * รูปที่ลูกค้าเห็น = รูปสินค้าที่ใช้ขึ้นเว็บร้านอยู่แล้ว เท่านั้น:
 *   ปก + แกลเลอรี "รูปภาพเพิ่มเติม" ของ Parent/SKU (erp_playground_attachments) + รูปเดิมจาก Odoo (asset_usages parent_sku) + รูป Description
 *   ไม่เอา: รูปใน Design Sheet / งานออกแบบ (entity_type design_sheet) · ไฟล์ร้านจีน · ไฟล์ที่ไม่ใช่รูป · SKU ที่ปิดขาย · ไฟล์ในคลังที่ถูกเก็บ/ลบ
 * ความปลอดภัย: ทุก query กรองด้วย ctx.brandIds · "get" เช็กว่ารุ่นนั้นเป็นของแบรนด์ร้านก่อนเสมอ
 *   ลิงก์รูป (/api/r2-image?key=) เปิดได้ถ้ารู้ชื่อไฟล์ → ส่งเฉพาะชื่อไฟล์ของแบรนด์ร้านนี้ (ชื่อไฟล์มีรหัสสุ่ม เดาไม่ได้)
 * รูปของรุ่น = ของกลาง lib/product-image-keys loadParentImages (ตัวเดียวกับที่ AI/ประตู Claude ใช้) — ห้ามเขียนตัวดึงรูปซ้ำ
 */
import { PortalUserError } from "@/lib/customer-portal";
import { loadParentImages } from "@/lib/product-image-keys";
import { r2ImageUrl } from "@/lib/r2-image";
import type { PortalAdmin, PortalHandler } from "./types";
import {
  PORTAL_IMAGES_MAX_PRODUCTS, PORTAL_THUMB_W, groupPortalImages, isCustomerImageKey, isNewImageDate, sortPortalProducts, type PortalImageProduct,
} from "./images-rules";

const CHUNK = 100;   // ≤ 9 รูป/ตัว → ≤ 900 แถวต่อรอบ (ต่ำกว่าเพดาน 1,000 แถวของ PostgREST)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ParentRow = { id: string; code: string | null; name_th: string | null; name_en: string | null; brand_id: string | null; cover_image_r2_key: string | null };
type SkuRow = { id: string; parent_sku_id: string; code: string | null; color: string | null; color_th: string | null; cover_image_r2_key: string | null; is_active: boolean | null };
type AttRow = { entity_id: string; file_path: string | null; content_type: string | null; created_at: string | null };

const chunks = <T,>(xs: T[], n = CHUNK): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const url = (key: string, w: number) => r2ImageUrl(key, w) ?? "";

async function inChunks<R>(ids: string[], run: (part: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<R[]> {
  const res = await Promise.all(chunks(ids).map((p) => run(p)));
  const out: R[] = [];
  for (const r of res) { if (r.error) throw new Error(r.error.message); out.push(...((r.data ?? []) as R[])); }
  return out;
}

/** รายการรุ่นของแบรนด์ร้าน + รูปย่อ + จำนวนรูป + ป้ายใหม่ */
async function listProducts(admin: PortalAdmin, brandIds: string[], brandName: Map<string, string>): Promise<PortalImageProduct[]> {
  const { data: pData, error: pErr } = await admin.from("parent_skus_v2")
    .select("id, code, name_th, name_en, brand_id, cover_image_r2_key")
    .in("brand_id", brandIds).not("is_active", "is", false).order("code").limit(PORTAL_IMAGES_MAX_PRODUCTS);
  if (pErr) throw new Error(pErr.message);
  const parents = (pData ?? []) as ParentRow[];
  if (!parents.length) return [];
  const pIds = parents.map((p) => p.id);

  const skus = await inChunks<SkuRow>(pIds, (part) => admin.from("skus_v2")
    .select("id, parent_sku_id, code, color, color_th, cover_image_r2_key, is_active").in("parent_sku_id", part).not("is_active", "is", false));
  const skuParent = new Map(skus.map((s) => [s.id, s.parent_sku_id]));
  const [pAtt, sAtt, usages] = await Promise.all([
    inChunks<AttRow>(pIds, (part) => admin.from("erp_playground_attachments")
      .select("entity_id, file_path, content_type, created_at").eq("entity_type", "parent_skus_v2").in("entity_id", part)),
    inChunks<AttRow>(skus.map((s) => s.id), (part) => admin.from("erp_playground_attachments")
      .select("entity_id, file_path, content_type, created_at").eq("entity_type", "skus_v2").in("entity_id", part)),
    inChunks<{ record_id: string; asset_id: string | null; created_at: string | null }>(pIds, (part) => admin.from("asset_usages")
      .select("record_id, asset_id, created_at").in("module", ["parent_sku", "parent_sku_description"]).in("record_id", part)),
  ]);
  const assetIds = [...new Set(usages.map((u) => u.asset_id).filter((x): x is string => !!x))];
  const assets = assetIds.length ? await inChunks<{ id: string; r2_key: string | null; content_type: string | null }>(assetIds, (part) => admin.from("assets")
    .select("id, r2_key, content_type").in("id", part).eq("status", "active")) : [];
  const assetKey = new Map(assets.filter((a) => isCustomerImageKey(a.r2_key, a.content_type)).map((a) => [a.id, a.r2_key as string]));

  type Acc = { keys: Set<string>; latest: string | null; thumb: string | null };
  const acc = new Map<string, Acc>(parents.map((p) => [p.id, { keys: new Set<string>(), latest: null, thumb: null }]));
  const add = (pid: string | undefined, key: string | null | undefined, at?: string | null, thumb = false) => {
    const a = pid ? acc.get(pid) : undefined;
    const k = (key ?? "").trim();
    if (!a || !k || !isCustomerImageKey(k)) return;
    a.keys.add(k);
    if (thumb && !a.thumb) a.thumb = k;
    if (at && (!a.latest || at > a.latest)) a.latest = at;
  };
  for (const p of parents) add(p.id, p.cover_image_r2_key, null, true);
  for (const r of pAtt) if (isCustomerImageKey(r.file_path, r.content_type)) add(r.entity_id, r.file_path, r.created_at);
  for (const u of usages) add(u.record_id, u.asset_id ? assetKey.get(u.asset_id) : null, u.created_at);
  for (const s of [...skus].sort((a, b) => (a.code ?? "").localeCompare(b.code ?? ""))) add(s.parent_sku_id, s.cover_image_r2_key, null, true);
  for (const r of sAtt) if (isCustomerImageKey(r.file_path, r.content_type)) add(skuParent.get(r.entity_id), r.file_path, r.created_at);

  const now = Date.now();
  const out: PortalImageProduct[] = [];
  for (const p of parents) {
    const a = acc.get(p.id)!;
    if (!a.keys.size) continue;   // ยังไม่มีรูป = ไม่โชว์ (ลูกค้าเข้ามาเพื่อหารูป)
    const thumbKey = a.thumb ?? [...a.keys][0];
    out.push({
      id: p.id, code: p.code ?? "", name: (p.name_th || p.name_en || "").trim(), brand: p.brand_id ? brandName.get(p.brand_id) ?? "" : "",
      thumb_url: r2ImageUrl(thumbKey, PORTAL_THUMB_W), image_count: a.keys.size, latest_at: a.latest, is_new: isNewImageDate(a.latest, now),
    });
  }
  return sortPortalProducts(out);
}

/** รูปทั้งหมดของรุ่นเดียว (เช็กว่าเป็นของแบรนด์ร้านก่อน) */
async function getProduct(admin: PortalAdmin, brandIds: string[], brandName: Map<string, string>, parentId: string) {
  const { data: p, error } = await admin.from("parent_skus_v2")
    .select("id, code, name_th, name_en, brand_id, cover_image_r2_key").eq("id", parentId).in("brand_id", brandIds).not("is_active", "is", false).maybeSingle();
  if (error) throw new Error(error.message);
  if (!p) throw new PortalUserError("ไม่พบสินค้านี้ หรือสินค้านี้ไม่ได้อยู่ในแบรนด์ของร้าน");
  const parent = p as ParentRow;

  const [raw, skuRes] = await Promise.all([
    loadParentImages(admin, parent.id, parent.cover_image_r2_key),
    admin.from("skus_v2").select("code, color, color_th, is_active").eq("parent_sku_id", parent.id),
  ]);
  if (skuRes.error) throw new Error(skuRes.error.message);
  const skuRows = (skuRes.data ?? []) as Pick<SkuRow, "code" | "color" | "color_th" | "is_active">[];
  const inactive = new Set(skuRows.filter((s) => s.is_active === false).map((s) => s.code ?? ""));
  const color = new Map(skuRows.map((s) => [s.code ?? "", (s.color_th || s.color || "").trim()]));

  // ไฟล์ในคลังที่ถูกเก็บ/ลบ (assets.status ≠ active) — ตัวดึงรูปกลางไม่ได้กรอง → ตัดที่นี่
  const keys = [...new Set(raw.map((r) => r.key))];
  const hidden = new Set<string>();
  for (const part of chunks(keys)) {
    const { data } = await admin.from("assets").select("r2_key").in("r2_key", part).neq("status", "active");
    for (const a of (data ?? []) as { r2_key: string | null }[]) if (a.r2_key) hidden.add(a.r2_key);
  }

  const code = parent.code ?? "";
  const { images, groups } = groupPortalImages(raw, {
    code,
    colorOf: (sku) => color.get(sku) ?? "",
    keep: (r) => isCustomerImageKey(r.key) && !hidden.has(r.key) && !(r.group === "sku" && inactive.has(r.sku ?? "")),
    url,
  });
  return {
    id: parent.id, code, name: (parent.name_th || parent.name_en || "").trim(),
    brand: parent.brand_id ? brandName.get(parent.brand_id) ?? "" : "", groups, images,
  };
}

export const imagesHandler: PortalHandler = async (admin, ctx, op, body) => {
  const brandIds = ctx.brandIds.filter((b) => UUID.test(b));
  const brandName = new Map(ctx.brands.map((b) => [b.id, b.name]));
  if (op === "list") {
    if (!brandIds.length) return { ready: true, no_brand: true, products: [] };
    return { ready: true, no_brand: false, products: await listProducts(admin, brandIds, brandName) };
  }
  if (op === "get") {
    const id = String(body.parent_id ?? "");
    if (!UUID.test(id) || !brandIds.length) throw new PortalUserError("ไม่พบสินค้านี้");
    return { ready: true, product: await getProduct(admin, brandIds, brandName, id) };
  }
  throw new PortalUserError("คำสั่งไม่ถูกต้อง");
};
