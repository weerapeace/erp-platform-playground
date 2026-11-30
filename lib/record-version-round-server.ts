/**
 * ↩ ย้อนทั้งรอบ — ของกลาง (ย้ายมาจาก POST /api/record-versions {round_id} 2026-11-30)
 *   ทุกช่องที่ถูกแก้ "รอบเดียวกัน" (meta.round · เช่น Claude บันทึก 3 ช่องพร้อมกัน) กลับเป็นค่าก่อนรอบนั้น
 *   แต่ละช่องผ่าน restoreVersion (ค่าปัจจุบันถูกจดเป็นเวอร์ชันใหม่ → ย้อนกลับได้อีก) · ช่องที่ไม่มีสิทธิ์แก้ = ข้าม
 *   ใช้ที่: ปุ่ม "ย้อนทั้งรอบ" ในหน้าประวัติเวอร์ชัน · ประตู Claude คำสั่ง undo_last ("ย้อนเมื่อกี้")
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import type { FieldAccess } from "@/lib/field-permissions";
import { syncComputedAfterSave } from "@/lib/parent-computed-sync-server";
import { restoreVersion, VERSIONED_TABLES } from "@/lib/record-versions";

type Admin = ReturnType<typeof supabaseAdmin>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RoundRestoreResult =
  | { ok: true; restored: string[]; skipped: string[]; failed: string[] }
  | { ok: false; status: number; error: string };

export async function restoreVersionRound(
  admin: Admin, roundId: string, entityId: string,
  actor: { id: string; name: string | null; taskId?: string | null; subtaskId?: string | null },
  accessFor: (table: string) => Promise<Pick<FieldAccess, "readonlyCols" | "hiddenCols">>,
  extraAudit: Record<string, unknown> = {},
): Promise<RoundRestoreResult> {
  if (!UUID.test(roundId) || !UUID.test(entityId)) return { ok: false, status: 400, error: "round_id / entity_id ไม่ถูกต้อง" };
  // รอบเดียวกันอาจมีทั้งช่องของสินค้าแม่ + สีของ SKU ลูก (lib/product-text-save-server) → ย้อนทุกแถวของรอบ
  const { data } = await admin.from("entity_field_history").select("id, entity_type, entity_id, field_key, kind")
    .eq("kind", "field").eq("meta->>round", roundId).order("changed_at", { ascending: true }).limit(400);
  const all = (data ?? []) as { id: string; entity_type: string; entity_id: string; field_key: string; kind: string }[];
  // ความปลอดภัย: เอาเฉพาะแถวของสินค้านี้ หรือ SKU ที่เป็นลูกของสินค้านี้
  const skuIds = [...new Set(all.filter((r) => r.entity_type === "skus_v2").map((r) => r.entity_id))];
  const { data: kids } = skuIds.length ? await admin.from("skus_v2").select("id").in("id", skuIds).eq("parent_sku_id", entityId) : { data: [] };
  const myKids = new Set(((kids ?? []) as { id: string }[]).map((k) => k.id));
  const rows = all.filter((r) => (r.entity_id === entityId) || (r.entity_type === "skus_v2" && myKids.has(r.entity_id)));
  if (!rows.length) return { ok: false, status: 404, error: "ไม่พบการแก้รอบนี้ (อาจเก่าเกินจำนวนที่เก็บ)" };
  if (rows.some((r) => !VERSIONED_TABLES.includes(r.entity_type))) return { ok: false, status: 400, error: "ข้อมูลนี้ไม่รองรับการย้อนเวอร์ชัน" };
  const accessBy = new Map<string, Pick<FieldAccess, "readonlyCols" | "hiddenCols">>();
  for (const t of new Set(rows.map((r) => r.entity_type))) accessBy.set(t, await accessFor(t));
  const done: string[] = [], skipped: string[] = [], failed: string[] = [];
  for (const r of rows) {
    const access = accessBy.get(r.entity_type)!;
    const tag = r.entity_type === "skus_v2" ? `sku:${r.entity_id}:${r.field_key}` : r.field_key;
    if (access.readonlyCols.includes(r.field_key) || access.hiddenCols.includes(r.field_key)) { skipped.push(tag); continue; }
    const res = await restoreVersion(admin, r.id, { actorId: actor.id, actorName: actor.name, taskId: actor.taskId ?? null, subtaskId: actor.subtaskId ?? null });
    if (res.ok) { if (!res.already) done.push(tag); } else failed.push(tag);
  }
  if (done.length) {
    await writeAudit(admin, {
      action: "version_restore", entityType: "parent_skus_v2", entityId,
      actorId: actor.id, actorName: actor.name,
      metadata: { round_id: roundId, fields: done, ...(skipped.length ? { skipped_no_permission: skipped } : {}), ...(failed.length ? { failed } : {}), ...extraAudit },
    });
    syncComputedAfterSave("parent_skus_v2", [entityId], { actorId: actor.id, actorName: actor.name });
  }
  return { ok: true, restored: done, skipped, failed };
}
