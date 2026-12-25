/**
 * 🎁 ชุดสินค้า ฝั่ง server — โหลดสูตรชุดจาก DB แล้วใช้กติกากลาง lib/sku-set (ห้ามเขียนสูตรเอง)
 * --------------------------------------------------------------------------
 *   loadSetRecipes(admin, skuIds?)   สูตรของ SKU ที่เป็นชุด (ไม่ส่ง = ทุกชุดที่ใช้งานอยู่) → Map<set_sku_id, SetRecipe>
 *   explodeSetLines(admin, lines)    แตกบรรทัดที่เป็นชุดเป็นชิ้น (ตัวตัด/คืนคลังออนไลน์ · หน้าแพ็ก · รายงานขาย)
 *   setStockFrom(recipes, stock)     ยอดชุดจาก Map ยอดชิ้น (เช่น ยอดคลัง WH-ONLINE ของหน้าสต็อกออนไลน์)
 *   (รหัสร้านที่ผูกกับชุด: ถอดตอนลบ / ผูกกลับตอนกู้คืน = lib/sku-set-codes-server)
 * ต้องเรียกด้วย supabaseAdmin หลังตรวจสิทธิ์แล้ว (sku_bundles เปิด RLS ไม่มี policy)
 * ⚠️ ไม่เขียนสต๊อกเอง — ตัวตัด/คืนจริงอยู่ lib/online-stock-ledger-server (เรียก explodeSetLines ก่อนตัด)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { explodeLines, setAvailable, type SetRecipe } from "@/lib/sku-set";
import { writeAudit, auditDiff } from "@/lib/audit";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };

type BundleRow = { id: string; name: string | null; set_sku_id: string | null };
type ItemRow = { bundle_id: string; sku_id: string; qty: number | string | null; sort_order: number | null };

/** สูตรชุด (เฉพาะชุดที่ใช้งาน ไม่อยู่ในถังขยะ) · skuIds = กรองเฉพาะ SKU ที่อาจเป็นชุด (ไม่ส่ง = ทั้งหมด) */
export async function loadSetRecipes(admin: Admin, skuIds?: readonly (string | null | undefined)[]): Promise<Map<string, SetRecipe>> {
  const out = new Map<string, SetRecipe>();
  const ids = skuIds ? [...new Set(skuIds.filter((x): x is string => !!x))] : null;
  if (ids && !ids.length) return out;
  const bundles: BundleRow[] = [];
  const base = () => admin.from("sku_bundles").select("id, name, set_sku_id").eq("kind", "set").not("is_active", "is", false).not("set_sku_id", "is", null);
  if (ids) for (const part of chunks(ids, 300)) { const { data, error } = await base().in("set_sku_id", part); if (error) throw new Error(error.message); bundles.push(...((data ?? []) as BundleRow[])); }
  else { const { data, error } = await base().limit(5000); if (error) throw new Error(error.message); bundles.push(...((data ?? []) as BundleRow[])); }
  if (!bundles.length) return out;
  const items: ItemRow[] = [];
  for (const part of chunks(bundles.map((b) => b.id), 300)) {
    const { data, error } = await admin.from("sku_bundle_items").select("bundle_id, sku_id, qty, sort_order").in("bundle_id", part);
    if (error) throw new Error(error.message);
    items.push(...((data ?? []) as ItemRow[]));
  }
  const skuIdsAll = [...new Set([...items.map((i) => i.sku_id), ...bundles.map((b) => b.set_sku_id!)])];
  const code = new Map<string, string>();
  for (const part of chunks(skuIdsAll, 300)) {
    const { data } = await admin.from("skus_v2").select("id, code").in("id", part);
    for (const s of (data ?? []) as { id: string; code: string }[]) code.set(s.id, s.code);
  }
  for (const b of bundles) {
    const its = items.filter((i) => i.bundle_id === b.id && i.sku_id !== b.set_sku_id).sort((x, y) => (x.sort_order ?? 0) - (y.sort_order ?? 0));
    out.set(b.set_sku_id!, {
      bundle_id: b.id, set_sku_id: b.set_sku_id!, set_code: code.get(b.set_sku_id!) ?? "", name: b.name,
      items: its.map((i) => ({ sku_id: i.sku_id, code: code.get(i.sku_id) ?? "", qty: Math.max(1, Math.floor(Number(i.qty) || 1)) })),
    });
  }
  return out;
}

/** แตกบรรทัดที่ sku_id เป็นชุด → ชิ้นในชุด (โหลดสูตรเฉพาะ SKU ในบรรทัด) */
export async function explodeSetLines<T extends { sku_id: string | null; qty: number; code?: string | null }>(admin: Admin, lines: readonly T[]) {
  const recipes = await loadSetRecipes(admin, lines.map((l) => l.sku_id));
  return { lines: explodeLines(lines, recipes), recipes };
}

/** ยอดชุดจาก Map ยอดชิ้น (ชิ้นไม่อยู่ใน Map = ยังไม่มีข้อมูล) */
export function setStockFrom(recipes: ReadonlyMap<string, SetRecipe>, stock: ReadonlyMap<string, number>): Map<string, ReturnType<typeof setAvailable>> {
  const out = new Map<string, ReturnType<typeof setAvailable>>();
  for (const [id, r] of recipes) out.set(id, setAvailable(r.items, (sku) => (stock.has(sku) ? stock.get(sku)! : null)));
  return out;
}

// ── สร้างชุด (ใช้ทั้ง POST /api/sku-sets และสร้างจากร่างรหัสร้าน) ──────────────
export const cleanSetItems = (raw: unknown, setSkuId?: string | null): { sku_id: string; qty: number }[] => {
  const m = new Map<string, number>();
  for (const x of Array.isArray(raw) ? raw : []) {
    const id = typeof (x as { sku_id?: unknown })?.sku_id === "string" ? (x as { sku_id: string }).sku_id : "";
    if (!id || id === setSkuId) continue;
    const q = Math.floor(Number((x as { qty?: unknown }).qty) || 1);
    m.set(id, Math.max(1, Math.min(999, q)));
  }
  return [...m].map(([sku_id, qty]) => ({ sku_id, qty }));
};


/** SKU ในรายการที่ติดแท็ก Packaging (กล่อง/ถุง — ข้อเสนอ 6) */
export async function packagingSkuIds(admin: Admin, skuIds: readonly string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const { data: fam } = await admin.from("product_families").select("id").ilike("name", "packaging").limit(1).maybeSingle();
  const famId = (fam as { id?: string } | null)?.id; if (!famId || !skuIds.length) return out;
  for (const part of chunks([...skuIds], 300)) {
    const { data } = await admin.from("skus_v2_product_family_m2m").select("src_id").eq("tgt_id", famId).in("src_id", part);
    for (const r of (data ?? []) as { src_id: string }[]) out.add(r.src_id);
  }
  return out;
}

type Tr = (th: string, en: string) => string;

/** หา/สร้าง SKU ของชุด · รหัสซ้ำกับ SKU ที่มีอยู่ = ใช้ตัวเดิม */
async function ensureSetSku(admin: Admin, code: string, name: string, actor: { id: string | null; name: string | null }, t: Tr): Promise<{ id: string | null; created: boolean; error: string | null }> {
  const c = code.trim();
  if (!c) return { id: null, created: false, error: t("ต้องใส่รหัสชุด", "Enter a set code") };
  const { data: ex } = await admin.from("skus_v2").select("id").eq("code", c).maybeSingle();
  if (ex) return { id: (ex as { id: string }).id, created: false, error: null };
  const { data, error } = await admin.from("skus_v2").insert({ code: c, barcode: c, name_th: name || c, is_active: true, sale_ok: true, purchase_ok: false }).select("id").single();
  if (error || !data) return { id: null, created: false, error: error?.message ?? t("สร้าง SKU ของชุดไม่สำเร็จ", "Couldn't create the set SKU") };
  await writeAudit(admin, { action: "create", entityType: "skus_v2", entityId: (data as { id: string }).id, actorId: actor.id, actorName: actor.name, metadata: { via: "sku_sets", code: c, name } });
  return { id: (data as { id: string }).id, created: true, error: null };
}

/** สร้างชุด 1 ชุด (ใช้ทั้ง POST และสร้างจากร่าง) */
export async function createSet(admin: Admin, input: { name: string; name_en?: string | null; note?: string | null; set_sku_id?: string | null; new_code?: string | null; items: { sku_id: string; qty: number }[] }, actor: { id: string | null; name: string | null }, t: Tr = (th) => th): Promise<{ id: string | null; set_sku_id: string | null; error: string | null }> {
  const name = input.name.trim();
  let setSkuId = input.set_sku_id ?? null;
  if (!setSkuId) {
    const r = await ensureSetSku(admin, input.new_code ?? "", name, actor, t);
    if (r.error) return { id: null, set_sku_id: null, error: r.error };
    setSkuId = r.id;
  }
  const items = cleanSetItems(input.items, setSkuId);
  if (!items.length) return { id: null, set_sku_id: setSkuId, error: t("ชุดต้องมีชิ้นอย่างน้อย 1 ชิ้น", "A set needs at least 1 piece") };
  const { data: dup } = await admin.from("sku_bundles").select("id").eq("kind", "set").eq("set_sku_id", setSkuId!).not("is_active", "is", false).maybeSingle();
  if (dup) return { id: null, set_sku_id: setSkuId, error: t("SKU นี้เป็นชุดอยู่แล้ว — เปิดชุดเดิมแก้แทน", "This SKU is already a set — edit that set instead") };
  const { data: b, error } = await admin.from("sku_bundles").insert({ kind: "set", set_sku_id: setSkuId, name: name || null, name_en: (input.name_en ?? "").trim() || null, note: (input.note ?? "").trim() || null, created_by: actor.id }).select("id").single();
  if (error || !b) return { id: null, set_sku_id: setSkuId, error: error?.message ?? t("สร้างชุดไม่สำเร็จ", "Couldn't create the set") };
  const { error: iErr } = await admin.from("sku_bundle_items").insert(items.map((it, i) => ({ bundle_id: (b as { id: string }).id, sku_id: it.sku_id, qty: it.qty, sort_order: i })));
  if (iErr) { await admin.from("sku_bundles").delete().eq("id", (b as { id: string }).id); return { id: null, set_sku_id: setSkuId, error: iErr.message }; }
  // ชื่อ SKU ของชุดยังเป็นรหัสล้วน (ของเก่าจาก Odoo) → ใส่ชื่อชุดให้
  if (name) {
    const { data: s } = await admin.from("skus_v2").select("code, name_th").eq("id", setSkuId!).maybeSingle();
    const sr = s as { code: string; name_th: string | null } | null;
    if (sr && (!sr.name_th || sr.name_th === sr.code)) {
      await admin.from("skus_v2").update({ name_th: name }).eq("id", setSkuId!);
      await writeAudit(admin, { action: "update", entityType: "skus_v2", entityId: setSkuId!, actorId: actor.id, actorName: actor.name, metadata: { via: "sku_sets", changes: auditDiff({ name_th: sr.name_th }, { name_th: name }) } });
    }
  }
  await writeAudit(admin, { action: "create", entityType: "sku_bundles", entityId: (b as { id: string }).id, actorId: actor.id, actorName: actor.name, metadata: { kind: "set", name, set_sku_id: setSkuId, items } });
  return { id: (b as { id: string }).id, set_sku_id: setSkuId, error: null };
}


/**
 * ใบหยิบ/ใบแพ็ก (หน้าพิมพ์ศูนย์ออเดอร์) — บรรทัดที่เป็นชุด → ชิ้นในชุด (รหัส/ชื่อ/รูปของชิ้น · ชื่อต่อท้าย "จากชุด …")
 * บรรทัดอื่นคงเดิม · ข้อเสนอ 3 (เจ้าของเลือก 2026-12-03)
 */
export async function explodeOrderItemsForPrint<T extends { sku_code: string | null; name: string | null; qty: number; matched_sku_id: string | null; image_key?: string | null; color?: string | null }>(admin: Admin, items: readonly T[]): Promise<T[]> {
  const recipes = await loadSetRecipes(admin, items.map((i) => i.matched_sku_id)).catch(() => new Map<string, SetRecipe>());
  if (!recipes.size) return [...items];
  const pieceIds = [...new Set([...recipes.values()].flatMap((r) => r.items.map((i) => i.sku_id)))];
  const info = new Map<string, { name: string | null; image: string | null; color: string | null }>();
  for (const part of chunks(pieceIds, 300)) {
    const { data } = await admin.from("skus_v2").select("id, name_th, cover_image_r2_key, color_th").in("id", part);
    for (const s of (data ?? []) as { id: string; name_th: string | null; cover_image_r2_key: string | null; color_th: string | null }[]) info.set(s.id, { name: s.name_th, image: s.cover_image_r2_key, color: s.color_th });
  }
  return items.flatMap((it) => {
    const r = it.matched_sku_id ? recipes.get(it.matched_sku_id) : undefined;
    if (!r || !r.items.length) return [it];
    return r.items.map((p) => {
      const s = info.get(p.sku_id);
      return { ...it, sku_code: p.code, name: `${s?.name ?? p.code} (จากชุด ${r.set_code})`, qty: (Number(it.qty) || 1) * p.qty, matched_sku_id: p.sku_id, image_key: s?.image ?? null, color: s?.color ?? null };
    });
  });
}
