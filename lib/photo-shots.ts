/**
 * เช็กลิสต์รูปถ่ายต่อหมวดกลางสำหรับลงขาย — pure (ใช้ได้ทั้งหน้าเว็บ/หลังบ้าน/เทสต์) · เจ้าของเลือก 2026-11-30 (รอบ 2: ข้อ 9, 10, 12, 3, 6, 7, 13 · ข้อ 5 แบบ A)
 * --------------------------------------------------------------------------
 * • รายการช็อตตั้งต่อ "หมวดกลางสำหรับลงขาย" (parent_skus_v2.platform_category_id → platform_central_categories) — ไม่ใช่หมวด Odoo (category_id)
 * • ตั้งค่า: ui_config key `photo_shot_lists` = { byCategory: { [central_category_id]: ShotDef[] } } (แก้ที่ /tasks/settings แท็บ "เช็กลิสต์รูปถ่าย" · ประวัติลง audit ที่ /api/ui-config)
 * • ผลถ่ายเก็บ "ต่องาน" (เจ้าของไม่เลือกข้อเก็บที่สินค้า) ในเช็กลิสต์กลาง erp_record_tasks:
 *     module_key = creative_task_shots · record_id = id งาน · issue_key = shot:<parentId>:<shotId> · status open/resolved · metadata.image_keys = รูปที่ถ่าย
 * • นับเข้า "ความพร้อมสินค้า" ข้อ shots (เฉพาะช็อตบังคับ) — lib/task-readiness
 */

export const SHOT_LISTS_KEY = "photo_shot_lists";
export const SHOT_MODULE_KEY = "creative_task_shots";

export type ShotDef = {
  id: string;
  label: string;
  required: boolean;
  /** คำอธิบายสั้น เช่น "วางตรง ไม่เอียง" */
  hint?: string;
  /** รูปตัวอย่าง (R2 keys) — หลายรูปได้ */
  ref_keys: string[];
};
export type ShotLists = { byCategory: Record<string, ShotDef[]> };

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function cleanShot(raw: unknown): ShotDef | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = str(o.id), label = str(o.label);
  if (!id || !label) return null;
  const hint = str(o.hint);
  const refs = Array.isArray(o.ref_keys) ? o.ref_keys.filter((k): k is string => typeof k === "string" && !!k.trim()).slice(0, 12) : [];
  return { id, label: label.slice(0, 120), required: o.required === true, ...(hint ? { hint: hint.slice(0, 200) } : {}), ref_keys: refs };
}

export function cleanShotLists(raw: unknown): ShotLists {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bc = (o.byCategory && typeof o.byCategory === "object" ? o.byCategory : {}) as Record<string, unknown>;
  const byCategory: Record<string, ShotDef[]> = {};
  for (const [cat, list] of Object.entries(bc)) {
    if (!Array.isArray(list)) continue;
    const seen = new Set<string>();
    const shots = list.map(cleanShot).filter((s): s is ShotDef => !!s && !seen.has(s.id) && !!seen.add(s.id));
    if (shots.length) byCategory[cat] = shots;
  }
  return { byCategory };
}

export function shotsFor(lists: ShotLists | null, centralCategoryId: string | null | undefined): ShotDef[] {
  if (!lists || !centralCategoryId) return [];
  return lists.byCategory[centralCategoryId] ?? [];
}

export const shotIssueKey = (parentId: string, shotId: string) => `shot:${parentId}:${shotId}`;
export function parseShotIssueKey(k: string | null | undefined): { parentId: string; shotId: string } | null {
  const m = /^shot:([^:]+):(.+)$/.exec(k ?? "");
  return m ? { parentId: m[1], shotId: m[2] } : null;
}

/** สถานะช็อตที่ถ่ายแล้วของงาน (จาก erp_record_tasks) */
export type ShotState = { done: boolean; image_keys: string[]; by: string | null; at: string | null };
export type ShotStateMap = Record<string, ShotState>;   // key = shotIssueKey

/** สรุปของ Parent 1 ตัว · total = 0 = หมวดนี้ยังไม่ตั้งเช็กลิสต์ */
export function shotSummary(shots: ShotDef[], parentId: string, state: ShotStateMap): { required: number; requiredDone: number; total: number; done: number } {
  let required = 0, requiredDone = 0, done = 0;
  for (const s of shots) {
    const d = state[shotIssueKey(parentId, s.id)]?.done === true;
    if (d) done++;
    if (s.required) { required++; if (d) requiredDone++; }
  }
  return { required, requiredDone, total: shots.length, done };
}

/** id ช็อตใหม่ (สั้น ไม่ซ้ำในรายการ) */
export function newShotId(existing: string[]): string {
  for (let i = 0; i < 50; i++) {
    const id = Math.random().toString(36).slice(2, 8);
    if (!existing.includes(id)) return id;
  }
  return `${Date.now().toString(36)}`;
}
