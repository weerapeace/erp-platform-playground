/**
 * ชื่อรุ่นที่ลูกค้าเห็นของอัลบั้มตัวอย่าง (หลังบ้าน) — API /api/sample-gallery/names · กติกา cleanAlbumNames ใน lib/sample-gallery.ts
 *   ลำดับชื่อ: ทีมพิมพ์เอง → รุ่นที่เชื่อมกับอัลบั้ม (รุ่นเดียว · ตัดรหัสออก) → ไม่มี (หน้าลูกค้าขึ้น "ชุดที่ N")
 */
import { auditDiff, writeAudit } from "@/lib/audit";
import { PortalUserError } from "@/lib/customer-portal";
import { albumPhotos, albumRows, check, tableMissing } from "@/lib/sample-gallery-db";
import { cleanAlbumNames, customerPhotos, expandAlbums, isUuid, type AlbumName, type AlbumNameRow } from "@/lib/sample-gallery";
import { parseSampleMark } from "@/lib/sample-images";
import { codeList } from "@/lib/sample-product-links";
import { customerSkuName } from "@/lib/sample-sku-match";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
type Names = { name: string | null; name_en: string | null };
const TABLE = "sample_album_customer_names", CHUNK = 150;
const chunks = (ids: readonly string[]) => Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) => ids.slice(i * CHUNK, i * CHUNK + CHUNK));

/** ชื่อที่ทีมพิมพ์ · ready = มีที่เก็บแล้ว */
async function typedNames(admin: Admin, ids: readonly string[]): Promise<{ ready: boolean; names: Map<string, Names> }> {
  const parts = await Promise.all((ids.length ? chunks(ids) : [[]]).map((c) => admin.from(TABLE).select("album_id, name, name_en").in("album_id", c)));
  if (parts.some((p) => tableMissing(p.error))) return { ready: false, names: new Map() };
  const names = new Map<string, Names>();
  for (const p of parts) { check(p.error); for (const r of (p.data ?? []) as AlbumName[]) names.set(r.album_id, { name: r.name, name_en: r.name_en }); }
  return { ready: true, names };
}

/** ชื่อจากรุ่นที่เชื่อมไว้ (อัลบั้มที่เชื่อมหลายรุ่น = ไม่เดา) */
async function linkedNames(admin: Admin, albums: readonly { id: string; parent_sku_codes?: unknown }[]): Promise<Map<string, Names>> {
  const codeOf = new Map(albums.flatMap((a) => { const c = codeList(a.parent_sku_codes); return c.length === 1 ? [[a.id, c[0]] as const] : []; }));
  const parts = await Promise.all(chunks([...new Set(codeOf.values())]).map((c) => admin.from("parent_skus_v2").select("code, name_th, name_en").in("code", c)));
  const byCode = new Map<string, Names>();
  for (const p of parts) { check(p.error); for (const s of (p.data ?? []) as { code: string; name_th: string | null; name_en: string | null }[]) byCode.set(s.code, { name: customerSkuName({ code: s.code, name: s.name_th }), name_en: customerSkuName({ code: s.code, name: s.name_en }) }); }
  return new Map([...codeOf].flatMap(([id, code]) => { const n = byCode.get(code); return n?.name ? [[id, n] as const] : []; }));
}

/** ชื่อที่ลูกค้าเห็นของแต่ละอัลบั้ม (ไม่มีในผล = ยังไม่มีชื่อ) */
export async function customerAlbumNames(admin: Admin, albums: readonly { id: string; parent_sku_codes?: unknown }[]): Promise<Map<string, Names>> {
  const [typed, linked] = await Promise.all([typedNames(admin, albums.map((a) => a.id)), linkedNames(admin, albums)]);
  return new Map([...linked, ...[...typed.names].filter(([, n]) => n.name)]);
}

async function brandAlbums(admin: Admin, raw: Record<string, unknown>) {
  if (!isUuid(raw.brand_id)) throw new PortalUserError("เลือกแบรนด์ก่อน");
  const rows = (await albumRows(admin)).filter((r) => parseSampleMark(r.description)?.brandId === raw.brand_id);
  const picked = (Array.isArray(raw.album_ids) ? raw.album_ids : []).filter(isUuid);
  return expandAlbums(rows, picked.length ? picked : rows.map((r) => r.id));
}

export async function albumNameBoard(admin: Admin, raw: Record<string, unknown>): Promise<{ ready: boolean; rows: AlbumNameRow[] }> {
  const albums = await brandAlbums(admin, raw), ids = albums.map((a) => a.id);
  const [photos, typed, linked] = await Promise.all([albumPhotos(admin, ids), typedNames(admin, ids), linkedNames(admin, albums)]);
  return {
    ready: typed.ready,
    rows: albums.flatMap((a) => {
      const live = customerPhotos(photos.get(a.id) ?? []), n = typed.names.get(a.id), l = linked.get(a.id);
      return live.length ? [{ album_id: a.id, label: a.name, keys: live.slice(0, 4).map((p) => p.key), total: live.length, name: n?.name ?? null, name_en: n?.name_en ?? null, linked: l?.name ?? null, linked_en: l?.name_en ?? null }] : [];
    }),
  };
}

export async function setAlbumNames(admin: Admin, raw: Record<string, unknown>, actor: Actor): Promise<{ before: AlbumName[] }> {
  const items = cleanAlbumNames(raw.items);
  if ("error" in items) throw new PortalUserError(items.error);
  const albums = new Map((await brandAlbums(admin, { brand_id: raw.brand_id })).map((a) => [a.id, a.name]));
  if (items.some((i) => !albums.has(i.album_id))) throw new PortalUserError("มีอัลบั้มที่ถูกย้ายหรือลบไปแล้ว ลองโหลดใหม่");
  const old = await typedNames(admin, items.map((i) => i.album_id));
  if (!old.ready) throw new PortalUserError("ระบบชื่อรุ่นยังไม่เปิดใช้ (ยังไม่ได้เพิ่มที่เก็บข้อมูล)");
  const before = items.map((i) => ({ album_id: i.album_id, ...(old.names.get(i.album_id) ?? { name: null, name_en: null }) }));
  const now = new Date().toISOString();
  const { error } = await admin.from(TABLE).upsert(items.map((i) => ({ ...i, updated_by: actor.id, updated_by_name: actor.name, updated_at: now })), { onConflict: "album_id" });
  check(error);
  const flat = (list: AlbumName[]) => Object.fromEntries(list.map((x) => [`${albums.get(x.album_id)} (${x.album_id.slice(0, 8)})`, [x.name, x.name_en].filter(Boolean).join(" / ") || null]));
  await writeAudit(admin, { action: "sample_album_names", entityType: "brands", entityId: String(raw.brand_id), actorId: actor.id, actorName: actor.name, metadata: { count: items.length, changes: auditDiff(flat(before), flat(items)) } });
  return { before };
}
