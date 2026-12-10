/**
 * ใบงาน ↔ อัลบั้ม SAMPLE Images แบบผูกตรง — ฝั่ง server (ตรรกะล้วน + เหตุผลการออกแบบ: lib/design-sheet-sample-sync.ts)
 *   loadSampleLink / saveSampleLink — แถว china_app_settings `ds_sample:<sheetId>`
 *   syncSheetSamples — รูปใหม่ในอัลบั้มที่ผูก → ไฟล์แนบใบงาน (rpc erp_playground_attachments_add ด้วยสิทธิ์ผู้ใช้ · ชี้ไฟล์เดิม ไม่ก๊อป)
 *                      + ครั้งแรกที่มีรูปเข้า: ย้ายสถานะ "ออกแบบ/กำลังทำตัวอย่าง" → "รอส่งลูกค้า" ผ่านตัวแก้ใบงานกลาง (runDesignSheetPatch · ตรวจ workflow + audit)
 * ใช้โดย: /api/design-sheets/sample-links (ป๊อปใบงาน + บอร์ด)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { parseSampleMark } from "@/lib/sample-images";
import { isOwnBrandJob } from "@/lib/design-sheets-meta";
import { runDesignSheetPatch } from "@/app/api/design-sheets/[id]/run-patch";
import {
  AUTO_MOVE_TO, AUTO_MOVE_TO_LABEL, SAMPLE_AUTO_OFF_KEY, SAMPLE_LINK_PREFIX,
  alreadyAttached, assetsToSync, cleanAutoOff, cleanSampleLink, shouldAutoMove,
  type AlbumAsset, type SampleLink,
} from "@/lib/design-sheet-sample-sync";

type Admin = ReturnType<typeof supabaseAdmin>;
export type SampleAlbumPhoto = AlbumAsset & { file_name: string; content_type: string | null; size_bytes: number | null; created_at: string; album_id: string };
export type SampleAlbumInfo = { id: string; name: string; brand_id: string | null; photos: SampleAlbumPhoto[] };

const keyOf = (sheetId: string) => `${SAMPLE_LINK_PREFIX}${sheetId}`;

export async function loadSampleLink(admin: Admin, sheetId: string): Promise<SampleLink> {
  const { data, error } = await admin.from("china_app_settings").select("sval").eq("skey", keyOf(sheetId)).maybeSingle();
  if (error) throw new Error(error.message);
  return cleanSampleLink((data as { sval?: unknown } | null)?.sval);
}

export async function saveSampleLink(admin: Admin, sheetId: string, link: SampleLink): Promise<void> {
  const { error } = await admin.from("china_app_settings").upsert({ skey: keyOf(sheetId), sval: link, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) throw new Error("บันทึกการเชื่อม SAMPLE ไม่สำเร็จ");
}

/** ทุกใบงานที่ผูก SAMPLE อยู่ (บอร์ดใช้ทำป้าย + ซิงค์ตามรอบ) */
export async function loadAllSampleLinks(admin: Admin): Promise<Map<string, SampleLink>> {
  const { data, error } = await admin.from("china_app_settings").select("skey, sval").like("skey", `${SAMPLE_LINK_PREFIX}%`).limit(2000);
  if (error) throw new Error(error.message);
  const out = new Map<string, SampleLink>();
  for (const r of (data ?? []) as { skey: string; sval: unknown }[]) {
    const link = cleanSampleLink(r.sval);
    if (link.album_ids.length) out.set(r.skey.slice(SAMPLE_LINK_PREFIX.length), link);
  }
  return out;
}

/** แบรนด์ที่ปิด "ขยับสถานะอัตโนมัติ" */
export async function loadAutoOffBrands(admin: Admin): Promise<Set<string>> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", SAMPLE_AUTO_OFF_KEY).maybeSingle();
  return cleanAutoOff((data as { sval?: unknown } | null)?.sval);
}

export async function setBrandAutoMove(admin: Admin, brandId: string, on: boolean): Promise<boolean> {
  const off = await loadAutoOffBrands(admin);
  const before = !off.has(brandId);
  if (on) off.delete(brandId); else off.add(brandId);
  const sval = Object.fromEntries([...off].map((k) => [k, true]));
  const { error } = await admin.from("china_app_settings").upsert({ skey: SAMPLE_AUTO_OFF_KEY, sval, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) throw new Error("บันทึกสวิตช์ไม่สำเร็จ");
  return before;
}

/** อัลบั้ม SAMPLE (ไม่อยู่ถังขยะ) + รูปในอัลบั้ม (เฉพาะรูปภาพที่ใช้งานอยู่ · เรียงตามลำดับในอัลบั้ม แล้วเวลาลง) */
export async function loadSampleAlbums(admin: Admin, albumIds: string[]): Promise<SampleAlbumInfo[]> {
  const ids = [...new Set(albumIds)].slice(0, 30);
  if (!ids.length) return [];
  const { data: cols, error } = await admin.from("asset_collections").select("id, name, display_name, description, deleted_at").in("id", ids);
  if (error) throw new Error(error.message);
  const albums = new Map<string, SampleAlbumInfo>();
  for (const c of (cols ?? []) as { id: string; name: string; display_name: string | null; description: string | null; deleted_at: string | null }[]) {
    const mark = parseSampleMark(c.description);
    if (!mark || c.deleted_at) continue;
    albums.set(c.id, { id: c.id, name: c.display_name?.trim() || c.name, brand_id: mark.brandId, photos: [] });
  }
  if (!albums.size) return [];
  const { data: map } = await admin.from("asset_collection_map").select("asset_id, collection_id, sort_order").in("collection_id", [...albums.keys()]).limit(5000);
  const links = (map ?? []) as { asset_id: string; collection_id: string; sort_order: number | null }[];
  const aids = [...new Set(links.map((l) => l.asset_id))];
  const assets = new Map<string, { r2_key: string; file_name: string | null; content_type: string | null; size_bytes: number | null; created_at: string }>();
  for (let i = 0; i < aids.length; i += 200) {
    const { data } = await admin.from("assets").select("id, r2_key, file_name, content_type, size_bytes, status, created_at").in("id", aids.slice(i, i + 200));
    for (const a of (data ?? []) as { id: string; r2_key: string | null; file_name: string | null; content_type: string | null; size_bytes: number | null; status: string | null; created_at: string }[])
      if (a.status === "active" && a.r2_key && (a.content_type ?? "image/").startsWith("image/")) assets.set(a.id, { r2_key: a.r2_key, file_name: a.file_name, content_type: a.content_type, size_bytes: a.size_bytes, created_at: a.created_at });
  }
  for (const al of albums.values()) {
    al.photos = links.filter((l) => l.collection_id === al.id && assets.has(l.asset_id))
      .sort((x, y) => (x.sort_order ?? 1e9) - (y.sort_order ?? 1e9) || assets.get(x.asset_id)!.created_at.localeCompare(assets.get(y.asset_id)!.created_at))
      .map((l) => { const a = assets.get(l.asset_id)!; return { id: l.asset_id, r2_key: a.r2_key, file_name: a.file_name ?? "", content_type: a.content_type, size_bytes: a.size_bytes, created_at: a.created_at, album_id: al.id }; });
  }
  return ids.map((id) => albums.get(id)).filter((a): a is SampleAlbumInfo => !!a);
}

/** ไฟล์จริง (r2_key) ที่อยู่ในไฟล์แนบของใบงาน */
export async function sheetAttachedKeys(admin: Admin, sheetId: string): Promise<{ id: string; file_path: string }[]> {
  const { data, error } = await admin.from("erp_playground_attachments").select("id, file_path").eq("entity_type", "design_sheet").eq("entity_id", sheetId).limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; file_path: string }[];
}

export type SyncMove = { from: string; to: string; to_label: string };
export type SyncResult = { added: number; moved: SyncMove | null };

/**
 * ซิงค์รูปเข้าใบงาน 1 ใบ · db = client ของผู้ใช้ (rpc เช็กสิทธิ์ attachments.upload เอง) ·
 * canMove = ผู้ใช้มีสิทธิ์แก้ใบงาน (ไม่มี = ซิงค์รูปได้แต่ไม่ขยับสถานะ)
 */
export async function syncSheetSamples(admin: Admin, db: SupabaseClient, sheetId: string, opts: {
  actor: string | null; user: { id: string; email?: string | null } | null; canMove: boolean;
  can: (perm: string) => boolean | Promise<boolean>; link?: SampleLink; autoOff?: Set<string>;
}): Promise<SyncResult> {
  const link = opts.link ?? await loadSampleLink(admin, sheetId);
  if (!link.album_ids.length) return { added: 0, moved: null };
  const albums = await loadSampleAlbums(admin, link.album_ids);
  const photos = albums.flatMap((a) => a.photos);
  const attached = (await sheetAttachedKeys(admin, sheetId)).map((r) => r.file_path);
  const now = new Date().toISOString();
  const known = alreadyAttached(photos, link, attached);
  const todo = assetsToSync(photos, link, attached) as SampleAlbumPhoto[];
  let added = 0;
  const addedIds: string[] = [];
  for (const a of todo) {
    const { error } = await db.rpc("erp_playground_attachments_add", {
      p_entity_type: "design_sheet", p_entity_id: sheetId, p_file_name: a.file_name || a.r2_key.split("/").pop(),
      p_file_path: a.r2_key, p_public_url: `/api/r2-image?key=${encodeURIComponent(a.r2_key)}`,
      p_content_type: a.content_type, p_size_bytes: a.size_bytes, p_uploaded_by: opts.actor,
    });
    if (error) break;   // ไม่มีสิทธิ์อัปโหลด/ผิดพลาด → หยุด รอบหน้าค่อยซิงค์ต่อ (ที่สำเร็จแล้วจดไว้)
    added++; addedIds.push(a.id);
  }
  if (addedIds.length) {
    await admin.from("asset_usages").upsert(addedIds.map((id) => ({ asset_id: id, module: "design_sheet", record_id: sheetId, record_label: null, field: "attachment" })),
      { onConflict: "asset_id,module,record_id,field", ignoreDuplicates: true });
  }
  if (!added && !known.length) return { added: 0, moved: null };

  let moved: SyncMove | null = null;
  if (added && opts.canMove && !link.first_synced_at) {
    const { data: s } = await admin.from("design_sheets").select("status, brand_id").eq("id", sheetId).maybeSingle();
    const sheet = s as { status: string | null; brand_id: string | null } | null;
    let own = false;
    if (sheet?.brand_id) {
      const { data: b } = await admin.from("brands").select("is_customer_job").eq("id", sheet.brand_id).maybeSingle();
      own = isOwnBrandJob(b as { is_customer_job?: boolean | null } | null);
    }
    const autoOff = opts.autoOff ?? await loadAutoOffBrands(admin);
    if (sheet && shouldAutoMove({ added, firstSyncedAt: link.first_synced_at, status: sheet.status, ownBrand: own, brandAutoOff: !!sheet.brand_id && autoOff.has(sheet.brand_id) })) {
      const r = await runDesignSheetPatch(sheetId, { status: AUTO_MOVE_TO, auto_reason: `ระบบย้ายให้: รูปจาก SAMPLE Images เข้าใบงานครั้งแรก (${added} รูป)` }, opts.user, opts.can);
      if (r.status === 200) moved = { from: sheet.status!, to: AUTO_MOVE_TO, to_label: AUTO_MOVE_TO_LABEL };
    }
  }
  const next: SampleLink = {
    ...link,
    synced: [...link.synced, ...known.map((a) => ({ id: a.id, at: new Date(0).toISOString() })), ...addedIds.map((id) => ({ id, at: now }))],
    first_synced_at: link.first_synced_at ?? (added ? now : null),
  };
  await saveSampleLink(admin, sheetId, next);
  return { added, moved };
}
