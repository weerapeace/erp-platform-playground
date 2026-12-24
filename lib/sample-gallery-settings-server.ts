/** ค่ากลางของหน้าลูกค้าต่อแบรนด์ (หลังบ้าน) — กติกา lib/sample-gallery-settings.ts · API /api/sample-gallery/settings */
import { auditDiff, writeAudit } from "@/lib/audit";
import { PortalUserError } from "@/lib/customer-portal";
import { isUuid } from "@/lib/sample-gallery";
import { check, tableMissing } from "@/lib/sample-gallery-db";
import { cleanSettings, defaultSettings, settingsForAudit, settingsProblem, type GallerySettings, type StoredLike } from "@/lib/sample-gallery-settings";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
const TABLE = "sample_gallery_brand_settings";
/** ready false = ยังไม่ได้เพิ่มที่เก็บ · version = รุ่นของค่า (กันสองคนบันทึกทับกัน) */
export type StoredSettings = StoredLike;

/** ยังไม่เคยตั้ง / ยังไม่มีตาราง = ค่าเริ่มต้น (หน้าลูกค้าเปิดได้เสมอ) */
export async function brandSettings(admin: Admin, brandId: string | null): Promise<StoredSettings> {
  if (!brandId) return { ready: true, settings: defaultSettings(), version: 0 };
  const { data, error } = await admin.from(TABLE).select("settings, version").eq("brand_id", brandId).maybeSingle();
  if (tableMissing(error)) return { ready: false, settings: defaultSettings(), version: 0 };
  check(error);
  const row = data as { settings: unknown; version: number } | null;
  return { ready: true, settings: row ? cleanSettings(row.settings) : defaultSettings(), version: row?.version ?? 0 };
}

export async function saveBrandSettings(admin: Admin, raw: Record<string, unknown>, actor: Actor): Promise<StoredSettings> {
  if (!isUuid(raw.brand_id)) throw new PortalUserError("เลือกแบรนด์ก่อน");
  const sent = (raw.settings ?? {}) as GallerySettings;
  if (!Array.isArray(sent.categories)) throw new PortalUserError("ข้อมูลไม่ถูกต้อง ลองโหลดหน้าใหม่");
  const bad = settingsProblem({ categories: sent.categories });
  if (bad) throw new PortalUserError(bad === "name" ? "มีหมวดที่ยังไม่ได้ตั้งชื่อ" : bad === "same" ? "มีหมวดชื่อซ้ำกัน" : "หมวดเยอะเกินไป ลบบางหมวดก่อน");
  const old = await brandSettings(admin, raw.brand_id);
  if (!old.ready) throw new PortalUserError("ยังบันทึกไม่ได้ (ยังไม่ได้เพิ่มที่เก็บข้อมูล)");
  const clash = () => new PortalUserError("มีคนอื่นเพิ่งบันทึกหน้านี้ โหลดหน้าใหม่แล้วแก้อีกครั้ง");
  if (Number(raw.version) !== old.version) throw clash();
  const settings = cleanSettings(sent), version = old.version + 1, row = { settings, version, updated_by: actor.id, updated_by_name: actor.name, updated_at: new Date().toISOString() };
  // เงื่อนไขรุ่นอยู่ในคำสั่งเดียวกับที่เขียน = บันทึกพร้อมกันสองคน คนหลังไม่ทับคนแรก
  const res = old.version ? await admin.from(TABLE).update(row).eq("brand_id", raw.brand_id).eq("version", old.version).select("version") : await admin.from(TABLE).insert({ ...row, brand_id: raw.brand_id }).select("version");
  if (res.error?.code === "23505") throw clash();
  check(res.error);
  if (!res.data?.length) throw clash();
  await writeAudit(admin, { action: "sample_gallery_settings", entityType: "brands", entityId: raw.brand_id, actorId: actor.id, actorName: actor.name, metadata: { changes: auditDiff(settingsForAudit(old.settings), settingsForAudit(settings)) } });
  return { ready: true, settings, version };
}
