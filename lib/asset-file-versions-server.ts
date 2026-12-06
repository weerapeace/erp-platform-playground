/**
 * 🕘 ของกลาง — ประวัติเวอร์ชัน "ไฟล์" ในคลังไฟล์กลาง (assets) · ฝั่ง server เท่านั้น
 *
 * ก่อนเขียนทับไฟล์เดิม (ปุ่ม "แทนที่ไฟล์" · ย่อไซส์แบบแทนที่) → คัดลอกไฟล์เดิมไปเก็บที่ asset-versions/<id>/...
 * แล้วจดลง entity_field_history (ตารางเวอร์ชันกลางเดียวกับสินค้า — lib/record-versions)
 *   entity_type = "asset" · kind = "image" · field_key = "file" · r2_key = ไฟล์สำรอง
 *   old_value = ข้อมูลไฟล์เดิม (ชื่อ/ชนิด/ขนาด/กว้างสูง/checksum) · new_value = ไฟล์ใหม่ · meta.batch_id = รอบย่อไซส์ (ย้อนทั้งชุด)
 * ไฟล์สำรองถูกนับว่า "ยังมีคนใช้" (lib/r2-refs นับ entity_field_history.r2_key) → ไม่ถูกย้ายเข้าถังขยะ R2
 * กู้คืน = เขียนไฟล์สำรองกลับลง key เดิม (ลิงก์และทุกที่ที่ใช้ยังใช้ได้) · ไฟล์ปัจจุบันถูกเก็บเป็นเวอร์ชันใหม่ก่อน → กู้แล้วย้อนได้อีก
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { r2GetObject, r2PutObject } from "@/lib/r2";
import { detectAssetType, extOf } from "@/lib/assets";

type Admin = ReturnType<typeof supabaseAdmin>;

export const ASSET_VERSION_ENTITY = "asset";
export const ASSET_VERSION_FIELD = "file";
/** asset_replace = กดแทนที่ไฟล์เอง · asset_resize = ย่อไซส์ · asset_restore = ไฟล์ที่ถูกเก็บตอนกดกู้คืน */
export type AssetVersionSource = "asset_replace" | "asset_resize" | "asset_restore";

export type AssetFileMeta = {
  file_name: string | null; content_type: string | null; ext: string | null;
  size_bytes: number | null; width: number | null; height: number | null; checksum: string | null;
};

type AssetFileRow = AssetFileMeta & { id: string; r2_key: string };

const FILE_COLS = "id, r2_key, file_name, content_type, ext, size_bytes, width, height, checksum";

export function fileMetaOf(r: Partial<AssetFileMeta>): AssetFileMeta {
  return {
    file_name: r.file_name ?? null, content_type: r.content_type ?? null, ext: r.ext ?? null,
    size_bytes: r.size_bytes ?? null, width: r.width ?? null, height: r.height ?? null, checksum: r.checksum ?? null,
  };
}

async function readAll(key: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const obj = await r2GetObject(key);
  if (!obj) return null;
  const buf = await new Response(obj.body).arrayBuffer();
  return { bytes: new Uint8Array(buf), contentType: obj.httpMetadata?.contentType ?? "application/octet-stream" };
}

/**
 * เก็บไฟล์ปัจจุบันของ asset เป็นเวอร์ชันเก่า — เรียกก่อนเขียนทับ
 * โยน error ถ้าคัดลอกไม่ได้ (ผู้เรียกต้องหยุด ไม่เขียนทับ → ต้นฉบับไม่หาย)
 */
export async function captureAssetFileVersion(admin: Admin, asset: AssetFileRow, o: {
  source: AssetVersionSource; newMeta?: Partial<AssetFileMeta>; batchId?: string | null;
  actorId?: string | null; actorName?: string | null;
}): Promise<string> {
  const cur = await readAll(asset.r2_key);
  if (!cur) throw new Error("ไม่พบไฟล์เดิมในที่เก็บ — ยกเลิกเพื่อไม่ให้ต้นฉบับหาย");
  const ext = (asset.ext || extOf(asset.file_name ?? "") || "bin").replace(/[^a-z0-9]/gi, "").slice(0, 8) || "bin";
  const backupKey = `asset-versions/${asset.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await r2PutObject(backupKey, cur.bytes, asset.content_type || cur.contentType);
  const { data, error } = await admin.from("entity_field_history").insert({
    entity_type: ASSET_VERSION_ENTITY, entity_id: asset.id, kind: "image", field_key: ASSET_VERSION_FIELD,
    r2_key: backupKey, old_value: { ...fileMetaOf(asset), size_bytes: asset.size_bytes ?? cur.bytes.byteLength },
    new_value: o.newMeta ? fileMetaOf(o.newMeta) : null,
    source: o.source, changed_by: o.actorId ?? null, actor_name: o.actorName ?? null,
    meta: o.batchId ? { batch_id: o.batchId } : {},
  }).select("id").single();
  if (error || !data) throw new Error("จดประวัติเวอร์ชันไม่สำเร็จ: " + (error?.message ?? ""));
  return (data as { id: string }).id;
}

/** ใส่ข้อมูลไฟล์ใหม่ลงเวอร์ชันที่เพิ่งจด (รู้ขนาดจริงหลังเขียนทับเสร็จ) */
export async function setVersionNewMeta(admin: Admin, versionId: string, newMeta: Partial<AssetFileMeta>) {
  await admin.from("entity_field_history").update({ new_value: fileMetaOf(newMeta) }).eq("id", versionId);
}

export type AssetFileVersion = {
  id: string; changed_at: string; source: string; actor_name: string | null;
  old: AssetFileMeta; new: AssetFileMeta | null; r2_key: string; batch_id: string | null; restored_at: string | null;
};

type HistRow = { id: string; changed_at: string; source: string | null; actor_name: string | null; old_value: unknown; new_value: unknown; r2_key: string | null; meta: unknown };

function toVersion(r: HistRow): AssetFileVersion {
  const meta = (r.meta ?? {}) as { batch_id?: string; restored_at?: string };
  return {
    id: r.id, changed_at: r.changed_at, source: r.source ?? "", actor_name: r.actor_name,
    old: fileMetaOf((r.old_value ?? {}) as Partial<AssetFileMeta>),
    new: r.new_value ? fileMetaOf(r.new_value as Partial<AssetFileMeta>) : null,
    r2_key: r.r2_key ?? "", batch_id: meta.batch_id ?? null, restored_at: meta.restored_at ?? null,
  };
}

const HIST_COLS = "id, changed_at, source, actor_name, old_value, new_value, r2_key, meta";

export async function listAssetFileVersions(admin: Admin, assetId: string): Promise<AssetFileVersion[]> {
  const { data } = await admin.from("entity_field_history").select(HIST_COLS)
    .eq("entity_type", ASSET_VERSION_ENTITY).eq("entity_id", assetId).eq("field_key", ASSET_VERSION_FIELD)
    .order("changed_at", { ascending: false }).limit(50);
  return ((data ?? []) as HistRow[]).map(toVersion);
}

/** กู้ไฟล์จากเวอร์ชัน → เขียนกลับลง key เดิม · ไฟล์ปัจจุบันเก็บเป็นเวอร์ชันใหม่ก่อน (กู้แล้วย้อนได้) */
export async function restoreAssetFileVersion(admin: Admin, assetId: string, versionId: string, actor: { actorId?: string | null; actorName?: string | null }): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: v } = await admin.from("entity_field_history").select(HIST_COLS)
    .eq("id", versionId).eq("entity_type", ASSET_VERSION_ENTITY).eq("entity_id", assetId).maybeSingle();
  if (!v) return { ok: false, error: "ไม่พบเวอร์ชันนี้" };
  const ver = toVersion(v as HistRow);
  const { data: asset } = await admin.from("assets").select(FILE_COLS).eq("id", assetId).maybeSingle();
  if (!asset) return { ok: false, error: "ไม่พบไฟล์" };
  const backup = await readAll(ver.r2_key).catch(() => null);
  if (!backup) return { ok: false, error: "ไม่พบไฟล์สำรองของเวอร์ชันนี้" };
  try {
    await captureAssetFileVersion(admin, asset as AssetFileRow, { source: "asset_restore", newMeta: ver.old, ...actor });
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : "เก็บไฟล์ปัจจุบันไม่สำเร็จ" }; }
  const a = asset as AssetFileRow;
  await r2PutObject(a.r2_key, backup.bytes, ver.old.content_type || backup.contentType);
  const name = ver.old.file_name ?? a.file_name ?? "";
  const { error } = await admin.from("assets").update({
    file_name: name || a.file_name, content_type: ver.old.content_type, ext: ver.old.ext ?? (extOf(name) || null),
    asset_type: detectAssetType(ver.old.content_type ?? "", name), size_bytes: ver.old.size_bytes ?? backup.bytes.byteLength,
    width: ver.old.width, height: ver.old.height, checksum: ver.old.checksum, updated_at: new Date().toISOString(),
  }).eq("id", assetId);
  if (error) return { ok: false, error: "บันทึกไม่สำเร็จ: " + error.message };
  const meta = { ...((v as HistRow).meta as Record<string, unknown> ?? {}), restored_at: new Date().toISOString() };
  await admin.from("entity_field_history").update({ meta }).eq("id", versionId);
  return { ok: true };
}

/** เวอร์ชันย่อไซส์ทั้งรอบ (ย้อนกลับทั้งชุด) — เอาเวอร์ชันแรกสุดของแต่ละไฟล์ในรอบที่ยังไม่ถูกกู้ */
export async function batchVersions(admin: Admin, batchId: string): Promise<{ assetId: string; versionId: string }[]> {
  const { data } = await admin.from("entity_field_history").select("id, entity_id, changed_at, meta")
    .eq("entity_type", ASSET_VERSION_ENTITY).eq("field_key", ASSET_VERSION_FIELD).eq("meta->>batch_id", batchId)
    .order("changed_at", { ascending: true }).limit(1000);
  const seen = new Map<string, string>();
  for (const r of (data ?? []) as { id: string; entity_id: string; meta: { restored_at?: string } | null }[]) {
    if (r.meta?.restored_at || seen.has(r.entity_id)) continue;
    seen.set(r.entity_id, r.id);
  }
  return [...seen].map(([assetId, versionId]) => ({ assetId, versionId }));
}

/** พื้นที่ที่ประหยัดได้จากการย่อไซส์แบบแทนที่ (ไม่นับรอบที่กู้คืนแล้ว) */
export async function resizeSavings(admin: Admin): Promise<{ files: number; saved_bytes: number }> {
  let files = 0, saved = 0;
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await admin.from("entity_field_history").select("old_value, new_value, meta")
      .eq("entity_type", ASSET_VERSION_ENTITY).eq("field_key", ASSET_VERSION_FIELD).eq("source", "asset_resize")
      .range(from, from + 999);
    if (error || !data?.length) break;
    for (const r of data as { old_value: { size_bytes?: number } | null; new_value: { size_bytes?: number } | null; meta: { restored_at?: string } | null }[]) {
      if (r.meta?.restored_at) continue;
      const d = (r.old_value?.size_bytes ?? 0) - (r.new_value?.size_bytes ?? 0);
      if (r.new_value?.size_bytes && d > 0) { files++; saved += d; }
    }
    if (data.length < 1000) break;
  }
  return { files, saved_bytes: saved };
}
