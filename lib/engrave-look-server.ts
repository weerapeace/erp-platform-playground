/**
 * 👁 "ดูของจริง" งานสลักชื่อ — ฝั่งเซิร์ฟเวอร์ (อ่านฐานข้อมูล) · กติกา/ชนิดข้อมูล = lib/engrave-look
 *
 *   loadEngraveLooks(admin, refs)  SKU ในคำสั่ง (TTM131-01D/1) หรือรหัสรุ่น (TTM131) → รุ่น · สี · รูปของสี · ค่าปั๊มชื่อของรุ่น
 *   listEngraveModels(admin)       รุ่นที่เคยสั่งสลัก/ตั้งเป็นสินค้าสลัก + ตั้งตำแหน่งแล้วหรือยัง (หน้าตั้งค่า › สลักชื่อรายรุ่น)
 *
 * รูปของสี = ลำดับเดียวกับแผงตั้งค่าปั๊มชื่อ (components/parent-web-listings): รูปเว็บรายสีของร้าน → ปก SKU + รูปเพิ่มเติม
 * ร้านที่เก็บค่า = ร้านที่ตั้งปั๊มชื่อไว้แล้วก่อน → ร้านที่เปิดขาย → ร้านหลัก (ค่าชุดเดียวกับเว็บร้าน)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { normalizePersonalize } from "@/lib/website-personalize";
import { baseColor, variantOf } from "@/lib/website-size-options";
import { engraveBaseCode, engraveLookReady, type EngraveLook, type EngraveLookColor, type EngraveModelRow } from "@/lib/engrave-look";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;

const KEY_RE = /^[\w\-./%()]+$/;
const s = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const keysOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((k): k is string => typeof k === "string" && KEY_RE.test(k)) : []);

/** แบ่ง .in() เป็นก้อน (รายการยาวทำ URL เกิน) */
async function inChunks<T>(ids: string[], run: (part: string[]) => PromiseLike<{ data: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await run(ids.slice(i, i + 150));
    out.push(...((data ?? []) as T[]));
  }
  return out;
}

/** รหัสในคำสั่ง → id รุ่น + id SKU ลูก (หาไม่เจอ = ไม่มีในผลลัพธ์) */
async function resolveRefs(admin: Admin, refs: string[]): Promise<Map<string, { parentId: string; childId: string | null }>> {
  const out = new Map<string, { parentId: string; childId: string | null }>();
  const base = new Map(refs.map((r) => [r, engraveBaseCode(r)]));
  // รหัสในฐานข้อมูลมีทั้งตัวใหญ่/ตัวเล็ก (2026-12-12: skus_v2 106 ตัว) → ค้นทั้งแบบตัวใหญ่และแบบที่พิมพ์มา แล้วจับคู่ด้วยตัวใหญ่
  const asTyped = (r: string) => { const v = r.trim(); const m = /[A-Za-z]\/\d+\s*$/.exec(v); return (m ? v.slice(0, m.index) : v).replace(/[-_\s]+$/, ""); };
  const codes = [...new Set([...base.values(), ...refs.map(asTyped), ...[...base.values()].map((c) => c.toLowerCase())].filter(Boolean))];
  if (!codes.length) return out;
  const kids = await inChunks<Row>(codes, (part) => admin.from("skus_v2").select("id, code, parent_sku_id").in("code", part));
  const kidByCode = new Map(kids.map((k) => [String(k.code).toUpperCase(), k]));
  // ไม่ใช่รหัส SKU → อาจเป็นรหัสรุ่น หรือ SKU ที่ไม่มีในระบบ (ใช้ส่วนหน้าขีดแรกเป็นรหัสรุ่น)
  const parentCodes = new Set<string>();
  for (const c of base.values()) if (c && !kidByCode.has(c)) for (const x of [c, c.split("-")[0]]) { parentCodes.add(x); parentCodes.add(x.toLowerCase()); }
  const parents = parentCodes.size ? await inChunks<Row>([...parentCodes], (part) => admin.from("parent_skus_v2").select("id, code").in("code", part)) : [];
  const parentByCode = new Map(parents.map((p) => [String(p.code).toUpperCase(), String(p.id)]));
  for (const [ref, c] of base) {
    const k = kidByCode.get(c);
    if (k?.parent_sku_id) { out.set(ref, { parentId: String(k.parent_sku_id), childId: String(k.id) }); continue; }
    const pid = parentByCode.get(c) ?? parentByCode.get(c.split("-")[0]);
    if (pid) out.set(ref, { parentId: pid, childId: null });
  }
  return out;
}

type ParentLook = Omit<EngraveLook, "ref" | "childId"> & { colorOf: Map<string, string> };

/** ข้อมูลรุ่น (สี/รูป/ร้าน/ค่าปั๊มชื่อ) ทีละหลายรุ่น */
async function loadParentLooks(admin: Admin, parentIds: string[]): Promise<Map<string, ParentLook>> {
  const out = new Map<string, ParentLook>();
  if (!parentIds.length) return out;
  const [parents, kidsAll, listings, { data: shops }] = await Promise.all([
    inChunks<Row>(parentIds, (part) => admin.from("parent_skus_v2").select("id, code, name_th, cover_image_r2_key, brand_id").in("id", part)),
    inChunks<Row>(parentIds, (part) => admin.from("skus_v2").select("id, code, color, color_th, cover_image_r2_key, attribute_values, parent_sku_id").in("parent_sku_id", part).eq("is_active", true).order("code")),
    inChunks<Row>(parentIds, (part) => admin.from("store_listings").select("shop_id, parent_sku_id, is_published, web_personalize, web_images, web_sku_images").in("parent_sku_id", part)),
    admin.from("shops").select("id, name, is_default"),
  ]);
  const shopById = new Map(((shops ?? []) as Row[]).map((x) => [String(x.id), x]));
  const kidIds = kidsAll.map((k) => String(k.id));
  const atts = kidIds.length
    ? await inChunks<Row>(kidIds, (part) => admin.from("erp_playground_attachments").select("entity_id, file_path, content_type").eq("entity_type", "skus_v2").in("entity_id", part).order("is_primary", { ascending: false }).order("sort_order", { ascending: true }))
    : [];
  const gallery = new Map<string, string[]>();
  for (const a of atts) {
    const fp = s(a.file_path);
    if (!fp || !KEY_RE.test(fp) || (a.content_type && !String(a.content_type).startsWith("image/"))) continue;
    const arr = gallery.get(String(a.entity_id)) ?? [];
    if (!arr.includes(fp)) arr.push(fp);
    gallery.set(String(a.entity_id), arr);
  }

  for (const p of parents) {
    const pid = String(p.id);
    // ร้านที่เก็บค่า: ตั้งปั๊มชื่อแล้ว → เปิดขาย → ร้านหลัก
    const ls = listings.filter((l) => String(l.parent_sku_id) === pid).sort((a, b) => {
      const score = (l: Row) => (l.web_personalize ? 4 : 0) + (l.is_published ? 2 : 0) + (shopById.get(String(l.shop_id))?.is_default ? 1 : 0);
      return score(b) - score(a);
    });
    const l = ls[0] ?? null;
    const skuImgs = (l?.web_sku_images && typeof l.web_sku_images === "object" && !Array.isArray(l.web_sku_images) ? l.web_sku_images : {}) as Record<string, unknown>;
    // สีของรุ่น (SKU ไซส์ของสีเดียวกันไม่แยกแถว — เหมือนแผงตั้งค่าบนเว็บ)
    type Kid = Row & { id: string; code: string | null; color: string | null; color_th: string | null };
    const allKids = kidsAll.filter((k) => String(k.parent_sku_id) === pid) as Kid[];
    const baseColors = new Set(allKids.filter((k) => !variantOf(k)).map((k) => baseColor(k)));
    const kids = allKids.filter((k) => !variantOf(k) || !baseColors.has(baseColor(k)));
    const colorOf = new Map<string, string>();
    const colors: EngraveLookColor[] = kids.map((k, i) => {
      const cover = s(k.cover_image_r2_key);
      const web = keysOf(skuImgs[k.id]);
      return { id: k.id, code: k.code ?? "", label: baseColor(k) || k.code || `แบบ ${i + 1}`, images: web.length ? web : [...new Set([...(cover ? [cover] : []), ...(gallery.get(k.id) ?? [])])] };
    });
    // SKU ไซส์ → สีหลักที่ชื่อสีเดียวกัน
    for (const k of allKids) {
      const c = colors.find((x) => x.id === k.id) ?? colors.find((x) => x.label === baseColor(k));
      if (c) colorOf.set(k.id, c.id);
    }
    const webImages = keysOf(l?.web_images);
    const cover = s(p.cover_image_r2_key);
    const imageOptions = [
      ...webImages.map((k, i) => ({ key: k, label: `รูปเว็บ ${i + 1}` })),
      ...colors.flatMap((c) => c.images.map((k, i) => ({ key: k, label: `${c.label} · รูป ${i + 1}` }))),
      ...(cover ? [{ key: cover, label: "ปกรุ่น" }] : []),
    ].filter((o, i, arr) => arr.findIndex((x) => x.key === o.key) === i);
    const shop = l ? shopById.get(String(l.shop_id)) : null;
    out.set(pid, {
      parent: { id: pid, code: String(p.code ?? ""), name: s(p.name_th), brandId: s(p.brand_id) || null },
      colors,
      colorOf,
      shop: l ? { id: String(l.shop_id), name: s(shop?.name) ?? "" } : null,
      config: l?.web_personalize ? normalizePersonalize(l.web_personalize) : null,
      fallbackImageKey: webImages[0] ?? cover ?? colors[0]?.images[0] ?? null,
      imageOptions,
    });
  }
  return out;
}

/** SKU ในคำสั่ง / รหัสรุ่น → ข้อมูลวาดรูปจริง (หาไม่เจอ = null) */
export async function loadEngraveLooks(admin: Admin, refs: string[]): Promise<Record<string, EngraveLook | null>> {
  const clean = [...new Set(refs.map((r) => r.trim()).filter(Boolean))].slice(0, 200);
  const resolved = await resolveRefs(admin, clean);
  const looks = await loadParentLooks(admin, [...new Set([...resolved.values()].map((x) => x.parentId))]);
  const out: Record<string, EngraveLook | null> = {};
  for (const ref of clean) {
    const r = resolved.get(ref);
    const pl = r ? looks.get(r.parentId) : null;
    if (!r || !pl) { out[ref] = null; continue; }
    const { colorOf, ...look } = pl;
    out[ref] = { ...look, ref, childId: r.childId ? colorOf.get(r.childId) ?? r.childId : null };
  }
  return out;
}

/** รุ่นที่ต้องตั้งตำแหน่งสลัก: เคยมีคำสั่งสลัก (ตาม SKU) + รุ่นที่ตั้ง "สินค้าสลักชื่อ" · เรียงตามจำนวนงาน */
export async function listEngraveModels(admin: Admin): Promise<EngraveModelRow[]> {
  const [jobs, { data: modeRows }] = await Promise.all([
    fetchAllPages<Row>((from, to) => admin.from("order_instructions").select("sku, created_at").eq("engrave", true).is("deleted_at", null).not("sku", "is", null).order("created_at", { ascending: false }).range(from, to), { maxRows: 50_000 }),
    admin.from("parent_skus_v2").select("id").in("engrave_mode", ["optional", "required"]),
  ]);
  const refs = [...new Set(jobs.map((j) => String(j.sku ?? "").trim()).filter(Boolean))];
  const resolved = await resolveRefs(admin, refs);
  const stat = new Map<string, { jobs: number; last: string | null }>();
  for (const j of jobs) {
    const r = resolved.get(String(j.sku ?? "").trim());
    if (!r) continue;
    const cur = stat.get(r.parentId) ?? { jobs: 0, last: null };
    cur.jobs++;
    if (!cur.last || String(j.created_at) > cur.last) cur.last = s(j.created_at);
    stat.set(r.parentId, cur);
  }
  for (const m of (modeRows ?? []) as Row[]) if (!stat.has(String(m.id))) stat.set(String(m.id), { jobs: 0, last: null });
  const ids = [...stat.keys()];
  if (!ids.length) return [];
  const [looks, extra] = await Promise.all([
    loadParentLooks(admin, ids),
    inChunks<Row>(ids, (part) => admin.from("parent_skus_v2").select("id, cover_image_r2_key, engrave_mode").in("id", part)),
  ]);
  const extraById = new Map(extra.map((e) => [String(e.id), e]));
  const rows: EngraveModelRow[] = [];
  for (const id of ids) {
    const l = looks.get(id);
    if (!l) continue;
    const e = extraById.get(id);
    const st = stat.get(id)!;
    rows.push({
      parent_id: id, code: l.parent.code, name: l.parent.name, image_key: s(e?.cover_image_r2_key) ?? l.colors[0]?.images[0] ?? null,
      jobs: st.jobs, last_at: st.last, mode: s(e?.engrave_mode),
      shop_id: l.shop?.id ?? null, shop_name: l.shop?.name ?? null,
      ready: engraveLookReady({ ...l, ref: l.parent.code, childId: null }), web_on: !!l.config?.enabled,
      own_photos: l.colors.filter((c) => !!l.config?.colorImages[c.id]).length, colors: l.colors.length,
    });
  }
  return rows.sort((a, b) => b.jobs - a.jobs || a.code.localeCompare(b.code));
}
