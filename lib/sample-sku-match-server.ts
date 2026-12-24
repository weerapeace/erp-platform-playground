/**
 * จับคู่รูปตัวอย่างกับ SKU (หลังบ้าน) — กติกา lib/sample-sku-match.ts · API /api/sample-gallery/matches
 *   อ่านรูปด้วยตัวกลาง lib/image-embed-server (~0.005 บาท/รูป) · รูปปก SKU ใช้คลังเดียวกับ "ค้นด้วยรูป" (sku_image_embeddings)
 *   เทียบเฉพาะ SKU ของแบรนด์เดียวกัน (คำนวณตรง ๆ ไม่ผ่านดัชนีรวมที่มีทุกแบรนด์)
 */
import { auditDiff, writeAudit } from "@/lib/audit";
import { PortalUserError } from "@/lib/customer-portal";
import { fetchAllPages } from "@/lib/fetch-all";
import { IMAGE_EMBED_MODEL, embedR2Image, imageSearchReady } from "@/lib/image-embed-server";
import { embKey, embedCovers, hasCover, type IndexSku } from "@/lib/image-index-server";
import type { UseCtx } from "@/lib/paid-services-server";
import { albumPhotos, albumRows, check, tableMissing } from "@/lib/sample-gallery-db";
import { customerPhotos, expandAlbums, isUuid } from "@/lib/sample-gallery";
import { parseSampleMark } from "@/lib/sample-images";
import {
  cleanChanges, customerSkuName, rankSkus, suggest,
  type MatchBoard, type MatchCandidate, type MatchPhoto, type MatchSku, type MatchStatus, type MatchStrength, type ScanResult,
} from "@/lib/sample-sku-match";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
type Row = { asset_id: string; status: MatchStatus; sku_id: string | null; strength: MatchStrength | null; candidates: MatchCandidate[]; scanned_at: string | null; decided_by_name: string | null };
type BrandSku = IndexSku & { name_en: string | null };

const TABLE = "sample_photo_sku_matches";
const COLS = "asset_id, status, sku_id, strength, candidates, scanned_at, decided_by_name";
const COVERS_PER_CALL = 12, PHOTOS_PER_CALL = 12;
const undecided = (r: Row | undefined) => !r || r.status === "none" || r.status === "suggested";

async function inChunks<T>(ids: readonly string[], size: number, read: (part: string[]) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>): Promise<T[]> {
  const parts = await Promise.all(Array.from({ length: Math.ceil(ids.length / size) }, (_, i) => read(ids.slice(i * size, i * size + size))));
  return parts.flatMap((p) => { check(p.error); return (p.data ?? []) as T[]; });
}

/** รูปที่ยืนยันแล้ว → ชื่อที่ลูกค้าเห็น · ตารางยังไม่มี = ไม่มีคู่ (หน้าลูกค้ายังเปิดได้ เป็นรูปเดี่ยวทั้งหมด) */
export async function confirmedNames(admin: Admin, assetIds: string[]): Promise<Map<string, { sku_id: string; name: string | null; name_en: string | null }>> {
  const rows: { asset_id: string; sku_id: string }[] = [];
  const parts = await Promise.all(Array.from({ length: Math.ceil(assetIds.length / 200) }, (_, i) => admin.from(TABLE).select("asset_id, sku_id").eq("status", "confirmed").not("sku_id", "is", null).in("asset_id", assetIds.slice(i * 200, i * 200 + 200))));
  for (const { data, error } of parts) {
    if (tableMissing(error)) return new Map();
    check(error);
    rows.push(...((data ?? []) as typeof rows));
  }
  type S = { id: string; code: string; name_th: string | null; name_en: string | null; color_th: string | null; parent_sku_id: string | null };
  const skus = await inChunks<S>([...new Set(rows.map((r) => r.sku_id))], 200, (ids) => admin.from("skus_v2").select("id, code, name_th, name_en, color_th, parent_sku_id").in("id", ids));
  const parents = new Map((await inChunks<{ id: string; code: string; name_th: string | null }>([...new Set(skus.flatMap((s) => s.parent_sku_id ?? []))], 200, (ids) => admin.from("parent_skus_v2").select("id, code, name_th").in("id", ids))).map((p) => [p.id, p]));
  const names = new Map(skus.map((s) => {
    const p = s.parent_sku_id ? parents.get(s.parent_sku_id) : undefined, base = { code: s.code, parent_code: p?.code };
    return [s.id, { sku_id: s.id, name: customerSkuName({ ...base, name: s.name_th, parent_name: p?.name_th, color: s.color_th }), name_en: customerSkuName({ ...base, name: s.name_en }) }];
  }));
  return new Map(rows.flatMap((r) => { const n = names.get(r.sku_id); return n ? [[r.asset_id, n] as const] : []; }));
}

/** รูปที่ระบบเสนอ SKU ไว้แต่ยังไม่มีคนยืนยัน → ชื่อ SKU (ใช้เดาหมวดเท่านั้น ห้ามโชว์ลูกค้า) */
export async function guessedNames(admin: Admin, assetIds: string[]): Promise<Map<string, string>> {
  const parts = await Promise.all(Array.from({ length: Math.ceil(assetIds.length / 200) }, (_, i) => admin.from(TABLE).select("asset_id, sku_id").eq("status", "suggested").not("sku_id", "is", null).in("asset_id", assetIds.slice(i * 200, i * 200 + 200))));
  const rows: { asset_id: string; sku_id: string }[] = [];
  for (const { data, error } of parts) { if (tableMissing(error)) return new Map(); check(error); rows.push(...((data ?? []) as typeof rows)); }
  const names = new Map((await inChunks<{ id: string; name_th: string | null; name_en: string | null }>([...new Set(rows.map((r) => r.sku_id))], 200, (ids) => admin.from("skus_v2").select("id, name_th, name_en").in("id", ids))).map((s) => [s.id, [s.name_th, s.name_en].filter(Boolean).join(" ")]));
  return new Map(rows.flatMap((r) => { const n = names.get(r.sku_id); return n ? [[r.asset_id, n] as const] : []; }));
}

/** รูปของแบรนด์ (หรือเฉพาะอัลบั้มที่เลือก + อัลบั้มย่อย) ไม่ซ้ำ */
async function brandPhotos(admin: Admin, brandId: string, albumIds: string[]) {
  const rows = (await albumRows(admin)).filter((r) => parseSampleMark(r.description)?.brandId === brandId);
  const albums = expandAlbums(rows, albumIds.length ? albumIds : rows.map((r) => r.id));
  const photos = await albumPhotos(admin, albums.map((a) => a.id));
  const seen = new Set<string>();
  return albums.flatMap((a) => customerPhotos(photos.get(a.id) ?? []).filter((p) => !seen.has(p.id) && seen.add(p.id)).map((p) => ({ id: p.id, key: p.key, album: a.name })));
}

async function brandSkus(admin: Admin, brandId: string): Promise<BrandSku[]> {
  const parents = await fetchAllPages<{ id: string }>((from, to) => admin.from("parent_skus_v2").select("id").eq("brand_id", brandId).order("id").range(from, to), { strict: true });
  return (await inChunks<BrandSku>(parents.map((p) => p.id), 100, (ids) => admin.from("skus_v2")
    .select("id, code, name_th, name_en, material_group_id, cover_image_r2_key, parent_sku_id").in("parent_sku_id", ids).not("is_active", "is", false).order("code").limit(1000)));
}

const matchRows = (admin: Admin, ids: string[]) => inChunks<Row>(ids, 200, (part) => admin.from(TABLE).select(COLS).in("asset_id", part));

/** SKU ที่รูปปกยังไม่ถูกอ่าน */
async function coversTodo(admin: Admin, skus: BrandSku[]) {
  const withCover = skus.filter(hasCover);
  const done = new Set((await inChunks<{ sku_id: string; image_key: string }>(withCover.map((s) => s.id), 200, (ids) => admin.from("sku_image_embeddings").select("sku_id, image_key").eq("model", IMAGE_EMBED_MODEL).is("deleted_at", null).in("sku_id", ids))).map((e) => embKey(e.sku_id, e.image_key)));
  return withCover.filter((s) => !done.has(embKey(s.id, s.cover_image_r2_key)));
}

function scope(raw: Record<string, unknown>) {
  if (!isUuid(raw.brand_id)) throw new PortalUserError("เลือกแบรนด์ก่อน แล้วค่อยจับคู่ SKU");
  return { brandId: raw.brand_id, albumIds: [...new Set((Array.isArray(raw.album_ids) ? raw.album_ids : []).filter(isUuid))] };
}

export async function matchBoard(admin: Admin, raw: Record<string, unknown>, ctx: UseCtx): Promise<MatchBoard> {
  const { brandId, albumIds } = scope(raw);
  const [photos, skus, ready] = await Promise.all([brandPhotos(admin, brandId, albumIds), brandSkus(admin, brandId), imageSearchReady(ctx)]);
  const [rows, covers] = await Promise.all([matchRows(admin, photos.map((p) => p.id)), coversTodo(admin, skus)]);
  const byId = new Map(rows.map((r) => [r.asset_id, r]));
  const lite = (s: { id: string; code: string; name_th: string | null; cover_image_r2_key: string | null }): MatchSku => ({ id: s.id, code: s.code, name: s.name_th ?? s.code, image_key: s.cover_image_r2_key });
  const known = new Map(skus.map((s) => [s.id, lite(s)]));
  // SKU ที่จับคู่ไว้แต่ไม่อยู่ในรายการแบรนด์ (ปิดใช้ / ยังไม่ผูกรุ่น)
  const extra = [...new Set(rows.flatMap((r) => (r.sku_id && !known.has(r.sku_id) ? [r.sku_id] : [])))];
  for (const s of await inChunks<BrandSku>(extra, 200, (ids) => admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key").in("id", ids))) known.set(s.id, lite(s));
  const list = photos.map((p): MatchPhoto => {
    const r = byId.get(p.id), lost = !!r && r.status !== "none" && r.status !== "rejected" && !r.sku_id;   // SKU ถูกลบถาวร = กลับไปรอจับคู่
    return { ...p, status: !r || lost ? "none" : r.status, strength: r?.strength ?? null, sku_id: r?.sku_id ?? null, candidates: (r?.candidates ?? []).filter((c) => known.has(c.sku_id)), scanned: !!r?.scanned_at, decided_by_name: r?.decided_by_name ?? null };
  });
  const used = new Set(list.flatMap((p) => [p.sku_id ?? "", ...p.candidates.map((c) => c.sku_id)]));
  return {
    photos: list, skus: Object.fromEntries([...known].filter(([id]) => used.has(id))), ready,
    todo: { photos: photos.filter((p) => { const r = byId.get(p.id); return undecided(r) && !r?.scanned_at; }).length, covers: covers.length },
    no_cover: skus.filter((s) => !hasCover(s)).length,
  };
}

const asNumbers = (v: unknown): number[] => (Array.isArray(v) ? v : typeof v === "string" ? (JSON.parse(v) as number[]) : []).map(Number);

/** ลายนิ้วมือรูปปกของ SKU ในแบรนด์ (เฉพาะรูปปกปัจจุบัน + รูปที่ทีมเคยสแกนเพิ่ม) */
async function skuVectors(admin: Admin, skus: BrandSku[]) {
  const rows = await inChunks<{ sku_id: string; embedding: unknown }>(skus.map((s) => s.id), 50, (ids) => admin.from("sku_image_embeddings").select("sku_id, embedding").eq("model", IMAGE_EMBED_MODEL).is("deleted_at", null).in("sku_id", ids));
  return rows.map((r) => ({ sku_id: r.sku_id, embedding: asNumbers(r.embedding) }));
}

/** บันทึกผลที่ระบบเสนอ — ไม่ทับแถวที่พนักงานตัดสินแล้ว */
async function saveSuggestion(admin: Admin, brandId: string, assetId: string, embedding: number[], candidates: MatchCandidate[], fresh: boolean) {
  const row = { ...suggest(candidates), candidates, updated_at: new Date().toISOString(), ...(fresh ? { embedding, scanned_at: new Date().toISOString() } : {}) };
  if (fresh) check((await admin.from(TABLE).upsert({ asset_id: assetId, brand_id: brandId }, { onConflict: "asset_id", ignoreDuplicates: true })).error);
  check((await admin.from(TABLE).update(row).eq("asset_id", assetId).in("status", ["none", "suggested"])).error);
}

/** อ่านรูปทีละชุดเล็ก (หน้าจอเรียกซ้ำจนหมด): รูปปก SKU ที่ยังไม่เคยอ่านก่อน แล้วค่อยรูปตัวอย่าง */
export async function scanMatches(admin: Admin, raw: Record<string, unknown>, ctx: UseCtx, actor: Actor): Promise<ScanResult> {
  const { brandId, albumIds } = scope(raw);
  if (!(await imageSearchReady(ctx))) throw new PortalUserError("ระบบอ่านรูปยังไม่พร้อม ผู้ดูแลต้องเปิด \"ค้นด้วยรูป\" ในศูนย์ AI ก่อน ระหว่างนี้เลือก SKU เองได้");
  // รูปที่อ่านไม่ได้ (ไฟล์เสีย/ไม่พบ) หน้าจอส่งกลับมาให้ข้าม ไม่งั้นจะวนอยู่ที่เดิม
  const skip = new Set((Array.isArray(raw.skip) ? raw.skip : []).filter((x): x is string => typeof x === "string"));
  const [photos, skus] = await Promise.all([brandPhotos(admin, brandId, albumIds), brandSkus(admin, brandId)]);
  const [rows, allCovers] = await Promise.all([matchRows(admin, photos.map((p) => p.id)), coversTodo(admin, skus)]);
  const byId = new Map(rows.map((r) => [r.asset_id, r]));
  const covers = allCovers.filter((s) => !skip.has(s.code));
  const todo = photos.filter((p) => { const r = byId.get(p.id); return undecided(r) && !r?.scanned_at && !skip.has(p.id); });
  if (covers.length) {
    const r = await embedCovers(admin, covers.slice(0, COVERS_PER_CALL), ctx, actor.id);
    return { photos: 0, covers: r.ok, failed: r.failed.length, failed_ids: r.failed.map((x) => x.code), rate_limited: r.rateLimited > 0, todo: { photos: todo.length, covers: covers.length - r.ok - r.failed.length } };
  }
  const vectors = await skuVectors(admin, skus);
  if (!vectors.length) throw new PortalUserError("SKU ของแบรนด์นี้ยังไม่มีรูปปกให้เทียบ เลือก SKU เองได้เลย");
  let ok = 0, limited = 0;
  const failed: string[] = [], batch = todo.slice(0, PHOTOS_PER_CALL);
  for (let i = 0; i < batch.length; i += 4) await Promise.all(batch.slice(i, i + 4).map(async (p) => {
    let v: number[];
    try { v = await embedR2Image(p.key, ctx); }
    catch (e) { if ((e as { status?: number }).status === 429) limited++; else { failed.push(p.id); console.error("[sample-sku-match] embed", p.id, e); } return; }
    await saveSuggestion(admin, brandId, p.id, v, rankSkus(v, vectors), true);
    ok++;
  }));
  return { photos: ok, covers: 0, failed: failed.length, failed_ids: failed, rate_limited: limited > 0, todo: { photos: todo.length - ok - failed.length, covers: 0 } };
}

/** เทียบใหม่จากลายนิ้วมือที่เก็บไว้ (หลังมี SKU ใหม่) — ไม่อ่านรูปซ้ำ ไม่เสียเงิน */
export async function rematch(admin: Admin, raw: Record<string, unknown>): Promise<{ checked: number }> {
  const { brandId, albumIds } = scope(raw);
  const [photos, skus] = await Promise.all([brandPhotos(admin, brandId, albumIds), brandSkus(admin, brandId)]);
  const vectors = await skuVectors(admin, skus);
  const rows = await inChunks<{ asset_id: string; embedding: unknown }>(photos.map((p) => p.id), 50, (ids) => admin.from(TABLE).select("asset_id, embedding").in("asset_id", ids).in("status", ["none", "suggested"]).not("embedding", "is", null));
  if (!vectors.length) return { checked: 0 };
  for (let i = 0; i < rows.length; i += 20) await Promise.all(rows.slice(i, i + 20).map((r) => saveSuggestion(admin, brandId, r.asset_id, [], rankSkus(asNumbers(r.embedding), vectors), false)));
  return { checked: rows.length };
}

/** ยืนยัน / เปลี่ยน / ไม่ใช่ / ย้อนกลับ (หลายรูปได้) · คืนค่าก่อนแก้ ให้หน้าจอย้อนกลับได้ */
export async function setMatches(admin: Admin, raw: Record<string, unknown>, actor: Actor): Promise<{ before: { asset_id: string; status: MatchStatus; sku_id: string | null }[] }> {
  const { brandId } = scope(raw);
  const changes = cleanChanges(raw.items, isUuid);
  if ("error" in changes) throw new PortalUserError(changes.error);
  const ids = changes.map((c) => c.asset_id), skuIds = [...new Set(changes.flatMap((c) => c.sku_id ?? []))];

  // รูปต้องเป็นรูป SAMPLE ของแบรนด์นี้ · SKU ต้องไม่ใช่ของแบรนด์อื่น (กันชื่อสินค้าลูกค้าอื่นหลุดไปในลิงก์)
  const map = await inChunks<{ asset_id: string; collection_id: string }>(ids, 100, (part) => admin.from("asset_collection_map").select("asset_id, collection_id").in("asset_id", part).limit(1000));
  const cols = await inChunks<{ id: string; description: string | null }>([...new Set(map.map((m) => m.collection_id))], 200, (part) => admin.from("asset_collections").select("id, description").in("id", part).is("deleted_at", null));
  const mine = new Set(cols.filter((c) => parseSampleMark(c.description)?.brandId === brandId).map((c) => c.id));
  const okAssets = new Set(map.filter((m) => mine.has(m.collection_id)).map((m) => m.asset_id));
  if (ids.some((id) => !okAssets.has(id))) throw new PortalUserError("มีรูปที่ถูกย้ายหรือลบไปแล้ว ลองโหลดใหม่");
  const skus = await inChunks<{ id: string; code: string; parent_sku_id: string | null }>(skuIds, 200, (part) => admin.from("skus_v2").select("id, code, parent_sku_id").in("id", part));
  const parents = new Map((await inChunks<{ id: string; brand_id: string | null }>([...new Set(skus.flatMap((s) => s.parent_sku_id ?? []))], 200, (part) => admin.from("parent_skus_v2").select("id, brand_id").in("id", part))).map((p) => [p.id, p.brand_id]));
  const codeOf = new Map(skus.map((s) => [s.id, s.code]));
  if (skus.length !== skuIds.length) throw new PortalUserError("ไม่พบ SKU นี้แล้ว ลองเลือกใหม่");
  const foreign = skus.find((s) => { const b = s.parent_sku_id ? parents.get(s.parent_sku_id) : null; return b && b !== brandId; });
  if (foreign) throw new PortalUserError(`${foreign.code} เป็นสินค้าของแบรนด์อื่น เลือก SKU ของแบรนด์นี้`);

  const old = new Map((await matchRows(admin, ids)).map((r) => [r.asset_id, r]));
  const now = new Date().toISOString();
  const { error } = await admin.from(TABLE).upsert(changes.map((c) => {
    const decided = c.status === "confirmed" || c.status === "rejected";
    return { asset_id: c.asset_id, brand_id: brandId, status: c.status, sku_id: c.sku_id, updated_at: now, decided_by: decided ? actor.id : null, decided_by_name: decided ? actor.name : null, decided_at: decided ? now : null };
  }), { onConflict: "asset_id" });
  check(error);
  const before = changes.map((c) => { const o = old.get(c.asset_id); return { asset_id: c.asset_id, status: o?.sku_id || o?.status === "rejected" ? o.status : ("none" as const), sku_id: o?.sku_id ?? null }; });
  // 1 รูป = 1 บรรทัดประวัติบนรูปนั้น · ยืนยันทีละหลายรูป = บรรทัดเดียวบนแบรนด์
  await writeAudit(admin, changes.length === 1
    ? { action: "sample_sku_match", entityType: "assets", entityId: ids[0], actorId: actor.id, actorName: actor.name, metadata: { sku_code: codeOf.get(changes[0].sku_id ?? "") ?? null, changes: auditDiff({ ...before[0] }, { ...changes[0] }) } }
    : { action: "sample_sku_match_many", entityType: "brands", entityId: brandId, actorId: actor.id, actorName: actor.name, metadata: { count: changes.length, before, after: changes } });
  return { before };
}

/** รูปตัวอย่างที่ยืนยันแล้วของสินค้า (ส่วน "รูป SAMPLE" หน้า Parent / SKU) · ตารางยังไม่มี = ว่าง */
export async function confirmedPhotosOf(admin: Admin, kind: "parent" | "sku", id: string): Promise<{ id: string; key: string; sku_code: string }[]> {
  const { data: skus, error: e1 } = await admin.from("skus_v2").select("id, code").eq(kind === "sku" ? "id" : "parent_sku_id", id).limit(300);
  check(e1);
  const codes = new Map(((skus ?? []) as { id: string; code: string }[]).map((s) => [s.id, s.code]));
  if (!codes.size) return [];
  const { data, error } = await admin.from(TABLE).select("asset_id, sku_id").eq("status", "confirmed").in("sku_id", [...codes.keys()]).order("decided_at", { ascending: false }).limit(200);
  if (tableMissing(error)) return [];
  check(error);
  const rows = (data ?? []) as { asset_id: string; sku_id: string }[];
  const assets = new Map((await inChunks<{ id: string; r2_key: string | null; status: string | null }>(rows.map((r) => r.asset_id), 200, (ids) => admin.from("assets").select("id, r2_key, status").in("id", ids))).map((a) => [a.id, a]));
  return rows.flatMap((r) => { const a = assets.get(r.asset_id); return a?.r2_key && a.status !== "trashed" ? [{ id: a.id, key: a.r2_key, sku_code: codes.get(r.sku_id) ?? "" }] : []; });
}
