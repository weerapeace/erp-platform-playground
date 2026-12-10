/**
 * 🏷️ แบรนด์ของสินค้า (Parent SKU) ฝั่งเซิร์ฟเวอร์ — ของกลาง
 *   ใช้ที่: ประตู Claude/ChatGPT (save_product_fields · get_field_options field=brand) · รายงาน "สินค้าไม่มีแบรนด์" (/api/mo/missing-brand)
 *
 * แบรนด์กำหนดว่าสินค้าลงร้านด้วยบัญชีร้านของแบรนด์ไหน (คีย์ Shopee/Lazada/TikTok/LINE ผูกกับแบรนด์)
 *   → ตั้ง/เปลี่ยนได้เฉพาะแอดมิน (lib/ai-connect ADMIN_ONLY_FIELDS + erp_module_fields.edit_roles)
 *   → บันทึกผ่าน saveProductFields เท่านั้น (ประวัติเวอร์ชัน · ย้อนกลับได้ · audit)
 *   → เปลี่ยนแล้ว DB trigger (parent_brand_changed) ติดป้าย brand_changed ที่ร่างลงร้าน — ไม่ส่งอะไรขึ้นร้านเอง
 */
import { randomUUID } from "node:crypto";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { captureFieldVersions } from "@/lib/record-versions";
import { writeAuditMany } from "@/lib/audit";
import { syncComputedAfterSave } from "@/lib/parent-computed-sync-server";

type Admin = ReturnType<typeof supabaseAdmin>;
export type BrandOption = { id: string; name: string; products: number };

const clean = (s: string) => s.trim().replace(/[%_,()]/g, "");

/** แบรนด์ที่ใช้งานอยู่ (+ จำนวนสินค้าที่ใช้) — query = กรองชื่อ */
export async function listBrandOptions(admin: Admin, query = ""): Promise<BrandOption[]> {
  let q = admin.from("brands").select("id, name").not("is_active", "is", false).order("name").limit(200);
  const qs = clean(query);
  if (qs) q = q.ilike("name", `%${qs}%`);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const brands = (data ?? []) as { id: string; name: string }[];
  const counts = await Promise.all(brands.map(async (b) => {
    const { count } = await admin.from("parent_skus_v2").select("id", { count: "exact", head: true }).eq("brand_id", b.id).not("is_active", "is", false);
    return count ?? 0;
  }));
  return brands.map((b, i) => ({ id: b.id, name: b.name, products: counts[i] }));
}

/**
 * หาแบรนด์จากรหัสหรือชื่อ — ไม่ให้ใส่รหัสมั่ว
 *   ชื่อ: ตรงทั้งคำ (ไม่สนตัวพิมพ์) → ขึ้นต้นด้วยคำนี้ตัวเดียว → มีคำนี้ตัวเดียว · ไม่เจอ/เจอหลายตัว = คืนตัวเลือกให้ผู้ใช้เลือก
 */
export async function resolveBrand(admin: Admin, input: { id?: unknown; name?: unknown }):
  Promise<{ ok: true; brand: { id: string; name: string } } | { ok: false; error: string; options: string[] }> {
  const id = typeof input.id === "string" ? input.id.trim() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (id) {
    const { data } = /^[0-9a-f-]{36}$/i.test(id) ? await admin.from("brands").select("id, name, is_active").eq("id", id).maybeSingle() : { data: null };
    const b = data as { id: string; name: string; is_active: boolean | null } | null;
    if (b && b.is_active !== false) return { ok: true, brand: { id: b.id, name: b.name } };
  }
  const all = await listBrandOptions(admin);
  if (!name) return { ok: false, error: id ? "ไม่พบแบรนด์รหัสนี้ (หรือปิดใช้งานแล้ว)" : "ต้องระบุชื่อแบรนด์", options: all.map((b) => b.name) };
  const q = name.toLowerCase();
  const exact = all.find((b) => b.name.toLowerCase() === q);
  if (exact) return { ok: true, brand: { id: exact.id, name: exact.name } };
  const starts = all.filter((b) => b.name.toLowerCase().startsWith(q));
  if (starts.length === 1) return { ok: true, brand: { id: starts[0].id, name: starts[0].name } };
  const has = all.filter((b) => b.name.toLowerCase().includes(q));
  if (has.length === 1) return { ok: true, brand: { id: has[0].id, name: has[0].name } };
  const pool = has.length ? has : starts.length ? starts : all;
  return { ok: false, error: has.length > 1 ? `ชื่อ "${name}" ตรงกับหลายแบรนด์ — เลือกให้ชัด` : `ไม่พบแบรนด์ "${name}"`, options: pool.map((b) => b.name) };
}

/** ร่างลงร้านของสินค้านี้ที่จะโดนผลกระทบเมื่อเปลี่ยนแบรนด์ (ไว้โชว์ในตัวอย่างก่อนยืนยัน) */
export async function brandChangeImpact(admin: Admin, parentId: string): Promise<{ shop: string; on_shop: boolean }[]> {
  const { data } = await admin.from("platform_listing_drafts").select("platform_product_id, erp_platforms!inner(code, name_th)").eq("parent_sku_id", parentId);
  return ((data ?? []) as unknown as { platform_product_id: string | null; erp_platforms: { code: string; name_th: string | null } }[])
    .map((d) => ({ shop: d.erp_platforms.name_th || d.erp_platforms.code, on_shop: !!d.platform_product_id }));
}

/** ชื่อแบรนด์ปัจจุบันของสินค้า */
export async function currentBrandOf(admin: Admin, parentId: string): Promise<{ id: string | null; name: string | null; code: string | null } | null> {
  const { data } = await admin.from("parent_skus_v2").select("code, brand_id, brand:brands!brand_id ( name )").eq("id", parentId).maybeSingle();
  const r = data as { code: string | null; brand_id: string | null; brand: { name?: string } | { name?: string }[] | null } | null;
  if (!r) return null;
  const b = Array.isArray(r.brand) ? r.brand[0] : r.brand;
  return { id: r.brand_id, name: b?.name ?? null, code: r.code };
}

export type NoBrandRow = { id: string; code: string; name: string | null; image_url: string | null; skus: number; listed_shops: number };

/** รายงาน "สินค้าไม่มีแบรนด์" — Parent ที่ใช้งานอยู่และยังไม่มีแบรนด์ (ลงร้านไม่ได้จนกว่าจะใส่) · ทุกสินค้า ไม่ใช่แค่ในใบสั่งผลิต */
export async function listNoBrandParents(admin: Admin, limit = 2000): Promise<NoBrandRow[]> {
  const { data, error } = await admin.from("parent_skus_v2").select("id, code, name_th, cover_image_r2_key")
    .is("brand_id", null).not("is_active", "is", false).order("code").limit(limit);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { id: string; code: string; name_th: string | null; cover_image_r2_key: string | null }[];
  const ids = rows.map((r) => r.id);
  const skuCount = new Map<string, number>(); const draftCount = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 300) {
    const chunk = ids.slice(i, i + 300);
    const [{ data: s }, { data: d }] = await Promise.all([
      admin.from("skus_v2").select("parent_sku_id").in("parent_sku_id", chunk).not("is_active", "is", false),
      admin.from("platform_listing_drafts").select("parent_sku_id").in("parent_sku_id", chunk),
    ]);
    for (const r of (s ?? []) as { parent_sku_id: string }[]) skuCount.set(r.parent_sku_id, (skuCount.get(r.parent_sku_id) ?? 0) + 1);
    for (const r of (d ?? []) as { parent_sku_id: string }[]) draftCount.set(r.parent_sku_id, (draftCount.get(r.parent_sku_id) ?? 0) + 1);
  }
  return rows.map((r) => ({
    id: r.id, code: r.code, name: r.name_th && r.name_th !== r.code ? r.name_th : null,
    image_url: r.cover_image_r2_key ? `/api/r2-image?key=${encodeURIComponent(r.cover_image_r2_key)}` : null,
    skus: skuCount.get(r.id) ?? 0, listed_shops: draftCount.get(r.id) ?? 0,
  }));
}

/**
 * ตั้งแบรนด์ให้หลายสินค้าในครั้งเดียว (รายงานสินค้าไม่มีแบรนด์) — แอดมินเท่านั้น (ผู้เรียกต้องเช็กก่อน)
 *   onlyIfBrand: แตะเฉพาะแถวที่แบรนด์ตอนนี้ = ค่านี้ (null = ยังว่าง) → กันทับของคนอื่นที่เพิ่งตั้ง · ย้อนกลับใช้ค่าเดิมเป็นตัวกัน
 *   จดประวัติเวอร์ชัน (ย้อนรายตัวได้) + audit ทีละสินค้า (changes) + ช่องคำนวณตามหลัง · DB trigger ติดป้ายร่างลงร้านเอง
 */
export async function setBrandMany(admin: Admin, args: {
  ids: string[]; brandId: string | null; onlyIfBrand: string | null;
  actor: { id: string | null; name: string | null }; source: string;
}): Promise<{ changed: { id: string; code: string }[]; skipped: number; round: string }> {
  const round = randomUUID();
  const ids = [...new Set(args.ids)].slice(0, 500);
  let q = admin.from("parent_skus_v2").update({ brand_id: args.brandId, updated_at: new Date().toISOString() }).in("id", ids);
  q = args.onlyIfBrand ? q.eq("brand_id", args.onlyIfBrand) : q.is("brand_id", null);
  const { data, error } = await q.select("id, code");
  if (error) throw new Error(error.message);
  const changed = (data ?? []) as { id: string; code: string }[];
  const names = await (async () => {
    const want = [args.brandId, args.onlyIfBrand].filter((x): x is string => !!x);
    if (!want.length) return {} as Record<string, string>;
    const { data: b } = await admin.from("brands").select("id, name").in("id", want);
    return Object.fromEntries(((b ?? []) as { id: string; name: string }[]).map((x) => [x.id, x.name]));
  })();
  const oldLabel = args.onlyIfBrand ? names[args.onlyIfBrand] ?? null : null;
  const newLabel = args.brandId ? names[args.brandId] ?? null : null;
  for (const r of changed) {
    await captureFieldVersions(admin, {
      table: "parent_skus_v2", id: r.id, source: "master_edit", actorId: args.actor.id, actorName: args.actor.name,
      meta: { round, via: args.source },
      changes: [{ kind: "field", field_key: "brand_id", old_value: args.onlyIfBrand, new_value: args.brandId, old_label: oldLabel, new_label: newLabel }],
    });
  }
  if (changed.length) {
    await writeAuditMany(admin, changed.map((r) => ({
      action: "update", entityType: "parent_skus_v2", entityId: r.id, actorId: args.actor.id, actorName: args.actor.name,
      metadata: { code: r.code, source: args.source, round, changes: { brand_id: { old: oldLabel, new: newLabel } } },
    })));
    syncComputedAfterSave("parent_skus_v2", changed.map((r) => r.id), { actorId: args.actor.id, actorName: args.actor.name });
  }
  return { changed, skipped: ids.length - changed.length, round };
}
