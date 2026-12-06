/**
 * ใบงานออกแบบ (Design Dashboard) ↔ อัลบั้มรูป (SAMPLE Images + Contents) — ฝั่ง server
 * สเปก 3-content-captions §11 · เจ้าของเลือกแบบ A (2026-12-06): "ผูกผ่านสินค้า" ไม่มีตารางเชื่อมใหม่
 *   - อัลบั้มกับใบงานที่มี Parent SKU เดียวกัน = เชื่อมกันเอง (คำนวณตอนอ่าน)
 *   - "เชื่อมอัลบั้ม" จากใบงาน = เติมสินค้าของใบงานให้อัลบั้ม · "เลิกเชื่อม" = เอาสินค้าของใบงานออกจากอัลบั้ม
 *   - ระดับสี: อัลบั้ม SAMPLE เก็บ sku_codes (SKU ลูก) ได้ · ใบงานเก็บแค่ Parent → จับคู่ด้วย Parent แล้วโชว์สีจากอัลบั้ม
 * ที่เก็บ: design_sheets.parent_sku_code + parent_sku_codes · asset_collections.parent_sku_codes/sku_codes (SAMPLE) · content_albums.parent_sku_codes (Contents)
 * ใช้โดย: /api/design-sheet-links · การ์ด SAMPLE (/api/sample-images) · เครื่องมือ Claude get_design_sheet / link_design_sheet_album
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { SAMPLE_ALBUM_MARK, parseSampleMark } from "@/lib/sample-images";
import { codeList } from "@/lib/sample-product-links";

type Admin = ReturnType<typeof supabaseAdmin>;
export type AlbumKind = "sample" | "content";
export type LinkedSheet = { id: string; code: string; name: string; status: string | null; parent_codes: string[] };
export type LinkedAlbum = {
  id: string; name: string; kind: AlbumKind; cover_keys: string[]; photos: number;
  parent_codes: string[]; sku_codes: string[];
  /** Parent ที่ตรงกับใบงาน */
  match_codes: string[];
};
export type AlbumProducts = { parent_sku_codes: string[]; sku_codes: string[] };

const up = (s: string) => s.trim().toUpperCase();
const uniqUp = (xs: (string | null | undefined)[]) => [...new Set(xs.map((x) => up(String(x ?? ""))).filter(Boolean))];

/** รหัส Parent ของใบงาน (ช่องเก่าตัวเดียว + ช่องหลายตัว) */
export const sheetParentCodes = (r: { parent_sku_code?: string | null; parent_sku_codes?: unknown }) => uniqUp([r.parent_sku_code, ...codeList(r.parent_sku_codes)]);

/** อัลบั้มที่ตรงกับรหัสชุดนี้ (ตัด/เทียบแบบไม่สนตัวพิมพ์) */
export function matchCodes(albumParents: string[], wanted: string[]): string[] {
  const w = new Set(wanted.map(up));
  return uniqUp(albumParents).filter((c) => w.has(c));
}

/** เพิ่ม/เอาออกรหัส Parent ของใบงานจากอัลบั้ม (ล้วน · เทสต์ได้) — เอา Parent ออก = เอา SKU ลูกของ Parent นั้นออกด้วย */
export function nextAlbumProducts(cur: AlbumProducts, sheetCodes: string[], op: "link" | "unlink", skuParent: (sku: string) => string | null, maxParents = 5): AlbumProducts {
  const sheet = new Set(sheetCodes.map(up));
  if (op === "link") {
    const have = new Set(cur.parent_sku_codes.map(up));
    const add = sheetCodes.filter((c) => !have.has(up(c)));
    return { parent_sku_codes: [...cur.parent_sku_codes, ...add].slice(0, maxParents), sku_codes: cur.sku_codes };
  }
  const parents = cur.parent_sku_codes.filter((c) => !sheet.has(up(c)));
  const skus = parents.length ? cur.sku_codes.filter((s) => { const p = skuParent(s); return !p || !sheet.has(up(p)); }) : [];
  return { parent_sku_codes: parents, sku_codes: skus };
}

/** ใบงานที่มีสินค้าตรงกับรหัสชุดนี้ (ใบที่ปิดใช้แล้วไม่นับ) */
export async function sheetsForCodes(admin: Admin, codes: string[]): Promise<LinkedSheet[]> {
  const want = uniqUp(codes);
  if (!want.length) return [];
  const rows = new Map<string, { id: string; code: string; name: string; status: string | null; is_active: boolean | null; parent_sku_code: string | null; parent_sku_codes: unknown }>();
  const sel = "id, code, name, status, is_active, parent_sku_code, parent_sku_codes";
  const { data: a, error: e1 } = await admin.from("design_sheets").select(sel).in("parent_sku_code", want).limit(200);
  if (e1) throw new Error(e1.message);
  for (const r of (a ?? []) as Parameters<typeof rows.set>[1][]) rows.set(r.id, r);
  // jsonb ไม่มีตัวกรอง "ตัวใดตัวหนึ่ง" ใน PostgREST → ยิงทีละรหัสพร้อมกัน (หน้า SAMPLE ส่งรหัสทุกอัลบั้มมาทีเดียว)
  const res = await Promise.all(want.slice(0, 60).map((c) => admin.from("design_sheets").select(sel).filter("parent_sku_codes", "cs", JSON.stringify([c])).limit(200)));
  for (const { data, error } of res) {
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as Parameters<typeof rows.set>[1][]) rows.set(r.id, r);
  }
  return [...rows.values()].filter((r) => r.is_active !== false)
    .map((r) => ({ id: r.id, code: r.code, name: r.name, status: r.status, parent_codes: sheetParentCodes(r) }))
    .sort((x, y) => y.code.localeCompare(x.code));
}

/** อัลบั้ม SAMPLE + Contents ที่มีสินค้าตรงกับรหัสชุดนี้ พร้อมรูปปก 4 รูป */
export async function albumsForCodes(admin: Admin, codes: string[], coverCount = 4): Promise<LinkedAlbum[]> {
  const want = uniqUp(codes);
  if (!want.length) return [];
  type ColRow = { id: string; name: string; display_name: string | null; description: string | null; parent_sku_codes: unknown; sku_codes: unknown; deleted_at: string | null };
  const samples = new Map<string, ColRow>();
  const contents = new Map<string, { id: string; parent_sku_codes: unknown; trashed_at: string | null }>();
  for (const c of want.slice(0, 20)) {
    const cs = JSON.stringify([c]);
    const [s, k] = await Promise.all([
      admin.from("asset_collections").select("id, name, display_name, description, parent_sku_codes, sku_codes, deleted_at").like("description", `${SAMPLE_ALBUM_MARK}%`).filter("parent_sku_codes", "cs", cs).limit(100),
      admin.from("content_albums").select("id, parent_sku_codes, trashed_at").filter("parent_sku_codes", "cs", cs).limit(100),
    ]);
    if (s.error) throw new Error(s.error.message);
    if (k.error) throw new Error(k.error.message);
    for (const r of (s.data ?? []) as ColRow[]) if (!r.deleted_at && parseSampleMark(r.description)) samples.set(r.id, r);
    for (const r of (k.data ?? []) as { id: string; parent_sku_codes: unknown; trashed_at: string | null }[]) if (!r.trashed_at) contents.set(r.id, r);
  }
  const contentNames = new Map<string, string>();
  if (contents.size) {
    const { data } = await admin.from("asset_collections").select("id, name").in("id", [...contents.keys()]);
    for (const r of (data ?? []) as { id: string; name: string }[]) contentNames.set(r.id, r.name);
  }
  const ids = [...samples.keys(), ...contents.keys()];
  const covers = await coverKeys(admin, ids, coverCount);
  const out: LinkedAlbum[] = [
    ...[...samples.values()].map((r) => {
      const parents = codeList(r.parent_sku_codes);
      return { id: r.id, name: r.display_name?.trim() || r.name, kind: "sample" as const, cover_keys: covers.get(r.id)?.keys ?? [], photos: covers.get(r.id)?.total ?? 0, parent_codes: parents, sku_codes: codeList(r.sku_codes), match_codes: matchCodes(parents, want) };
    }),
    ...[...contents.values()].map((r) => {
      const parents = codeList(r.parent_sku_codes);
      return { id: r.id, name: contentNames.get(r.id) ?? "", kind: "content" as const, cover_keys: covers.get(r.id)?.keys ?? [], photos: covers.get(r.id)?.total ?? 0, parent_codes: parents, sku_codes: [], match_codes: matchCodes(parents, want) };
    }),
  ];
  return out.filter((a) => a.match_codes.length);
}

/** รูปปก (เรียงตามลำดับในอัลบั้ม · ไม่นับรูปในถังขยะ) + จำนวนรูป */
async function coverKeys(admin: Admin, collectionIds: string[], n: number): Promise<Map<string, { keys: string[]; total: number }>> {
  const out = new Map<string, { keys: string[]; total: number }>();
  if (!collectionIds.length) return out;
  const { data: map } = await admin.from("asset_collection_map").select("asset_id, collection_id, sort_order").in("collection_id", collectionIds).limit(5000);
  const links = (map ?? []) as { asset_id: string; collection_id: string; sort_order: number | null }[];
  const assets = new Map<string, { r2_key: string; created_at: string; mime: string | null }>();
  const aids = [...new Set(links.map((l) => l.asset_id))];
  for (let i = 0; i < aids.length; i += 200) {
    const { data } = await admin.from("assets").select("id, r2_key, status, created_at, content_type").in("id", aids.slice(i, i + 200));
    for (const a of (data ?? []) as { id: string; r2_key: string | null; status: string | null; created_at: string; content_type: string | null }[])
      if (a.status !== "trashed" && a.r2_key) assets.set(a.id, { r2_key: a.r2_key, created_at: a.created_at, mime: a.content_type });
  }
  for (const id of collectionIds) {
    const ls = links.filter((l) => l.collection_id === id && assets.has(l.asset_id))
      .sort((x, y) => (x.sort_order ?? 1e9) - (y.sort_order ?? 1e9) || assets.get(x.asset_id)!.created_at.localeCompare(assets.get(y.asset_id)!.created_at));
    const imgs = ls.filter((l) => (assets.get(l.asset_id)!.mime ?? "image/").startsWith("image/"));
    out.set(id, { keys: imgs.slice(0, n).map((l) => assets.get(l.asset_id)!.r2_key), total: ls.length });
  }
  return out;
}

/** อัลบั้มนี้เป็นของ SAMPLE หรือ Contents + สินค้าที่ติดอยู่ตอนนี้ */
export async function loadAlbumProducts(admin: Admin, albumId: string): Promise<{ kind: AlbumKind; name: string; products: AlbumProducts } | null> {
  const [{ data: ca }, { data: col }] = await Promise.all([
    admin.from("content_albums").select("id, parent_sku_codes, trashed_at").eq("id", albumId).maybeSingle(),
    admin.from("asset_collections").select("id, name, display_name, description, parent_sku_codes, sku_codes, deleted_at").eq("id", albumId).maybeSingle(),
  ]);
  const c = col as { name: string; display_name: string | null; description: string | null; parent_sku_codes: unknown; sku_codes: unknown; deleted_at: string | null } | null;
  if (ca) return { kind: "content", name: c?.name ?? "", products: { parent_sku_codes: codeList((ca as { parent_sku_codes: unknown }).parent_sku_codes), sku_codes: [] } };
  if (c && !c.deleted_at && parseSampleMark(c.description)) return { kind: "sample", name: c.display_name?.trim() || c.name, products: { parent_sku_codes: codeList(c.parent_sku_codes), sku_codes: codeList(c.sku_codes) } };
  return null;
}

/** บันทึกสินค้าของอัลบั้ม (ใช้ตอนเชื่อม/เลิกเชื่อม และตอนย้อนกลับ) — เช็กว่ารหัส Parent มีจริง */
export async function saveAlbumProducts(admin: Admin, albumId: string, kind: AlbumKind, p: AlbumProducts): Promise<void> {
  if (p.parent_sku_codes.length) {
    const { data } = await admin.from("parent_skus_v2").select("code").in("code", p.parent_sku_codes);
    const ok = new Set(((data ?? []) as { code: string }[]).map((r) => up(r.code)));
    const bad = p.parent_sku_codes.filter((c) => !ok.has(up(c)));
    if (bad.length) throw new Error(`ยังไม่มีสินค้ารหัส ${bad.join(", ")} ในระบบ — สร้างสินค้าก่อน`);
  }
  const { error } = kind === "content"
    ? await admin.from("content_albums").update({ parent_sku_codes: p.parent_sku_codes, updated_at: new Date().toISOString() }).eq("id", albumId)
    : await admin.from("asset_collections").update({ parent_sku_codes: p.parent_sku_codes, sku_codes: p.parent_sku_codes.length ? p.sku_codes : [] }).eq("id", albumId);
  if (error) throw new Error("บันทึกการเชื่อมไม่สำเร็จ");
}

export type SheetAlbumLinkResult = { kind: AlbumKind; album_name: string; sheet: { id: string; code: string; name: string }; before: AlbumProducts; after: AlbumProducts; changed: boolean };

/** เชื่อม/เลิกเชื่อม อัลบั้มกับใบงาน (ผ่านสินค้า) · dryRun = แค่คำนวณ (พรีวิวให้ Claude) */
export async function linkSheetAlbum(admin: Admin, sheetId: string, albumId: string, op: "link" | "unlink", dryRun = false): Promise<SheetAlbumLinkResult> {
  const { data: s } = await admin.from("design_sheets").select("id, code, name, parent_sku_code, parent_sku_codes").eq("id", sheetId).maybeSingle();
  if (!s) throw new Error("ไม่พบใบงาน");
  const sheet = s as { id: string; code: string; name: string; parent_sku_code: string | null; parent_sku_codes: unknown };
  let codes = sheetParentCodes(sheet);
  if (codes.length) {   // เอาเฉพาะรหัสที่สร้างเป็นสินค้าแล้ว (ใบงานจองรหัสใหม่ไว้ได้)
    const { data } = await admin.from("parent_skus_v2").select("code").in("code", codes);
    const real = new Set(((data ?? []) as { code: string }[]).map((r) => up(r.code)));
    codes = codes.filter((c) => real.has(c));
  }
  if (!codes.length) throw new Error("ใบงานนี้ยังไม่มีสินค้าที่สร้างแล้ว — ใส่ Parent SKU ในกล่อง \"สินค้าของงานนี้\" ก่อน");
  const album = await loadAlbumProducts(admin, albumId);
  if (!album) throw new Error("ไม่พบอัลบั้ม");
  let skuParent: (s: string) => string | null = () => null;
  if (op === "unlink" && album.products.sku_codes.length) {
    const { data } = await admin.from("skus_v2").select("code, parent:parent_skus_v2!skus_v2_parent_sku_id_fkey(code)").in("code", album.products.sku_codes);
    const m = new Map(((data ?? []) as unknown as { code: string; parent: { code: string } | { code: string }[] | null }[])
      .map((r) => [up(r.code), (Array.isArray(r.parent) ? r.parent[0]?.code : r.parent?.code) ?? null] as const));
    skuParent = (x) => m.get(up(x)) ?? null;
  }
  const after = nextAlbumProducts(album.products, codes, op, skuParent);
  const changed = JSON.stringify(after) !== JSON.stringify(album.products);
  if (changed && !dryRun) await saveAlbumProducts(admin, albumId, album.kind, after);
  return { kind: album.kind, album_name: album.name, sheet: { id: sheet.id, code: sheet.code, name: sheet.name }, before: album.products, after, changed };
}
