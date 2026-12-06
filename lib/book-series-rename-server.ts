/**
 * ✏️ เปลี่ยนชื่อเรื่อง (ชุด) ทั้งเรื่องทีเดียว — ฝั่งเซิร์ฟเวอร์ · ทางเดียวของการเปลี่ยนชื่อเรื่อง
 * ใช้ร่วม: ป๊อปแก้ชื่อเรื่อง (มุมมองรวมเป็นเรื่อง) · ป๊อปจัดการชุด — ผ่าน /api/book-library/series-rename
 *
 * - เปลี่ยน series ทุกเล่มที่ชื่อเรื่องตรงกัน · เลือกได้ว่าจะเปลี่ยนชื่อเล่มที่ขึ้นต้นด้วยชื่อเดิมด้วยไหม
 * - ชื่ออังกฤษ (ถ้าส่งมา) → ตั้ง title_en ทุกเล่มเป็น "<ชื่อ> Vol. N"
 * - ชื่อใหม่ซ้ำกับเรื่องอื่นที่มีอยู่ = ไม่ยอม (กันรวมสองเรื่องโดยไม่ตั้งใจ)
 * - คืน before ทุกเล่ม → ย้อนกลับได้ทั้งรอบ (undoSeriesRename) · audit ทุกเล่ม (changes: auditDiff)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit, auditDiff } from "@/lib/audit";
import { bookEnTitleFor, titleFollowsSeries } from "@/lib/book-series";

export type SeriesActor = { actorId: string | null; actorName: string | null };
export type SeriesBefore = { id: string; series: string; title: string; title_en: string };
type Res<T> = ({ ok: true } & T) | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (v: unknown, n = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
type Row = { id: string; series: string | null; title: string | null; title_en: string | null; volume: string | null };

export async function renameSeries(
  admin: SupabaseClient, actor: SeriesActor,
  input: { from: string; to: string; toEn?: string | null; renameTitles?: boolean },
): Promise<Res<{ changed: number; before: SeriesBefore[] }>> {
  const from = clean(input.from), to = clean(input.to);
  const setEn = input.toEn !== undefined && input.toEn !== null;
  const toEn = clean(input.toEn);
  if (!from) return { ok: false, error: "ไม่ได้ระบุเรื่องที่จะเปลี่ยน" };
  if (!to) return { ok: false, error: "ใส่ชื่อเรื่องใหม่ก่อน" };
  if (to === from && !setEn) return { ok: false, error: "ชื่อเหมือนเดิม ไม่มีอะไรต้องเปลี่ยน" };

  const { data, error } = await admin.from("book_library")
    .select("id, series, title, title_en, volume").eq("series", from).eq("is_active", true).limit(2000);
  if (error) return { ok: false, error: error.message };
  const rows = (data ?? []) as Row[];
  if (rows.length === 0) return { ok: false, error: "ไม่พบเล่มในเรื่องนี้ (อาจถูกเปลี่ยนชื่อไปแล้ว — ลองโหลดหน้าใหม่)" };

  if (to !== from) {
    const { count } = await admin.from("book_library").select("id", { count: "exact", head: true }).eq("series", to).eq("is_active", true);
    if ((count ?? 0) > 0) return { ok: false, error: `มีเรื่องชื่อ "${to}" อยู่แล้ว ${count} เล่ม — ตั้งชื่ออื่น หรือแก้ชื่อเรื่องนั้นก่อน` };
  }

  const before: SeriesBefore[] = [];
  const errors: string[] = [];
  for (const r of rows) {
    const old = { series: r.series ?? "", title: r.title ?? "", title_en: r.title_en ?? "" };
    const next = { ...old };
    if (to !== from) {
      next.series = to;
      if (input.renameTitles !== false && titleFollowsSeries(old.title, from)) next.title = to + old.title.slice(from.length);
    }
    if (setEn) next.title_en = bookEnTitleFor(toEn, r.volume ?? "");
    const patch: Record<string, string> = {};
    for (const k of ["series", "title", "title_en"] as const) if (next[k] !== old[k]) patch[k] = next[k];
    if (Object.keys(patch).length === 0) continue;
    const { error: e } = await admin.from("book_library").update(patch).eq("id", r.id);
    if (e) { errors.push(e.message); continue; }
    before.push({ id: r.id, ...old });
    await writeAudit(admin, {
      ...actor, action: "update", entityType: "book_library", entityId: r.id,
      metadata: { via: "series-rename", from, to, changes: auditDiff(old, next) },
    });
  }
  if (errors.length && before.length === 0) return { ok: false, error: `เปลี่ยนไม่สำเร็จ: ${errors[0]}` };
  return { ok: true, changed: before.length, before };
}

/** ย้อนกลับทั้งรอบ — คืนค่าเดิมเฉพาะเล่มที่ยังเป็นชื่อเรื่องที่ตั้งไว้ (เล่มที่มีคนแก้ต่อแล้วไม่ทับ) */
export async function undoSeriesRename(
  admin: SupabaseClient, actor: SeriesActor, to: string, items: Partial<SeriesBefore>[],
): Promise<Res<{ restored: number; skipped: number }>> {
  const list = items.filter((x) => UUID.test(String(x?.id ?? ""))).slice(0, 2000);
  if (list.length === 0) return { ok: false, error: "ไม่มีข้อมูลให้ย้อนกลับ" };
  const { data, error } = await admin.from("book_library").select("id, series, title, title_en").in("id", list.map((x) => String(x.id)));
  if (error) return { ok: false, error: error.message };
  const cur = new Map(((data ?? []) as Row[]).map((r) => [r.id, r]));
  const target = clean(to);
  let restored = 0, skipped = 0;
  for (const it of list) {
    const r = cur.get(String(it.id));
    if (!r || (target && (r.series ?? "") !== target)) { skipped++; continue; }
    const now = { series: r.series ?? "", title: r.title ?? "", title_en: r.title_en ?? "" };
    const back = { series: clean(it.series), title: clean(it.title, 500), title_en: clean(it.title_en, 500) };
    if (!back.series || !back.title) { skipped++; continue; }
    const { error: e } = await admin.from("book_library").update(back).eq("id", r.id);
    if (e) { skipped++; continue; }
    restored++;
    await writeAudit(admin, {
      ...actor, action: "update", entityType: "book_library", entityId: r.id,
      metadata: { via: "series-rename-undo", changes: auditDiff(now, back) },
    });
  }
  return { ok: true, restored, skipped };
}
