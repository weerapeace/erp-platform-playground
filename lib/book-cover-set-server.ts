/**
 * 🖼 ใส่ปก / คืนปก / อ่านลิงก์ปก ให้เล่มในคลังหนังสือ (ฝั่งเซิร์ฟเวอร์) — ทางบันทึกเดียวของ "ปกที่คนหาเอง"
 * ใช้ร่วม: ป๊อปเติมปกเอง (/api/book-library/set-cover · ล็อกอินเว็บ) · ส่วนเสริม Chrome (/api/book-library/ext · รหัสจับคู่)
 * ทุกการเปลี่ยนลง audit (changes: auditDiff)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit, auditDiff } from "@/lib/audit";
import {
  coverBaseName, coverTitleAccepts, decodeCoverDataUrl, fetchCoverImage, putCover, readCoverLink, type CoverImage,
} from "@/lib/book-cover-search";

export const BOOK_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COVER_KEY = /^book-covers\/[0-9a-f-]{36}\/[\w.-]+$/i;
const str = (v: unknown, n = 300) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export type CoverActor = { actorId: string | null; actorName: string | null };
export type CoverInput = { data?: string; url?: string } | null | undefined;
type Res<T> = ({ ok: true } & T) | { ok: false; error: string };

/** ชื่อหน้าตรงกับเล่มไหม · null = ไม่มีชื่อให้เทียบ */
export function coverMatch(pageTitle: string | null, q: { title?: string; series?: string; volume?: string }): boolean | null {
  if (pageTitle == null) return null;
  const qq = { title: str(q.title), series: str(q.series, 200), volume: str(q.volume, 30) };
  return coverTitleAccepts(pageTitle, [coverBaseName(qq), qq.title].filter(Boolean), qq.volume);
}

/** ลิงก์ที่วาง → รูปปก + ชื่อหน้า + ตรงไหม (ไม่บันทึก) */
export async function resolveCoverUrl(url: string, q: { title?: string; series?: string; volume?: string }): Promise<Res<{ image: string; page_title: string | null; matched: boolean | null }>> {
  const u = str(url, 2000);
  if (!/^https:\/\//i.test(u)) return { ok: false, error: "วางลิงก์ที่ขึ้นต้นด้วย https:// (ลิงก์หน้าสินค้า หรือลิงก์รูป)" };
  const r = await readCoverLink(u);
  if (!r) return { ok: false, error: "เปิดลิงก์นี้ไม่ได้ หรือหน้านั้นไม่มีรูปปก — ลองคลิกขวาที่รูปปก > คัดลอกรูปภาพ แล้วกด Ctrl+V แทน" };
  return { ok: true, image: r.image, page_title: r.pageTitle, matched: coverMatch(r.pageTitle, q) };
}

async function currentCover(admin: SupabaseClient, id: string): Promise<{ found: boolean; key: string | null }> {
  const { data } = await admin.from("book_library").select("id, cover_r2_key").eq("id", id).eq("is_active", true).maybeSingle();
  return { found: !!data, key: (data as { cover_r2_key?: string | null } | null)?.cover_r2_key ?? null };
}

/** ใส่ปกให้เล่ม (เก็บ R2 + อัปเดต + audit) → คืน key ใหม่ + ปกเดิม (ไว้ทำปุ่มย้อนกลับ) */
export async function saveBookCover(
  admin: SupabaseClient, actor: CoverActor, id: string, cover: CoverInput,
  meta: { via: string; matched?: boolean | null; sourceUrl?: string | null; pageTitle?: string | null },
): Promise<Res<{ r2_key: string; before: { cover_r2_key: string | null } }>> {
  if (!BOOK_UUID.test(id)) return { ok: false, error: "ไม่ได้ระบุเล่ม" };
  const cur = await currentCover(admin, id);
  if (!cur.found) return { ok: false, error: "ไม่พบเล่มนี้ในคลัง" };
  let img: CoverImage | null = null;
  if (cover?.data) img = decodeCoverDataUrl(cover.data);
  else if (cover?.url) img = await fetchCoverImage(str(cover.url, 2000));
  if (!img) return { ok: false, error: "ใช้รูปนี้ไม่ได้ (รับ JPG/PNG/WebP ไม่เกิน 3MB) — ลองคัดลอกรูปแล้ว Ctrl+V แทน" };
  try {
    const r2Key = await putCover(id, img);
    const { error } = await admin.from("book_library").update({ cover_r2_key: r2Key, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return { ok: false, error: error.message };
    await writeAudit(admin, {
      ...actor, action: "update", entityType: "book_library", entityId: id,
      metadata: {
        via: meta.via,
        ...(cover?.url || meta.sourceUrl ? { source_url: str(meta.sourceUrl || cover?.url, 500) } : {}),
        ...(meta.pageTitle ? { page_title: str(meta.pageTitle, 300) } : {}),
        ...(meta.matched === false ? { title_mismatch: true } : {}),
        changes: auditDiff({ cover_r2_key: cur.key }, { cover_r2_key: r2Key }),
      },
    });
    return { ok: true, r2_key: r2Key, before: { cover_r2_key: cur.key } };
  } catch (e) {
    return { ok: false, error: (e as Error).message ?? "บันทึกปกไม่สำเร็จ" };
  }
}

/** คืนปกเดิม (ไม่มีปกเดิม = กลับเป็นไม่มีปก) */
export async function undoBookCover(admin: SupabaseClient, actor: CoverActor, id: string, before: { cover_r2_key?: string | null } | null | undefined, via: string): Promise<Res<object>> {
  if (!BOOK_UUID.test(id)) return { ok: false, error: "ไม่ได้ระบุเล่ม" };
  const cur = await currentCover(admin, id);
  if (!cur.found) return { ok: false, error: "ไม่พบเล่มนี้ในคลัง" };
  const raw = before?.cover_r2_key;
  const restore = raw == null || raw === "" ? null : String(raw);
  if (restore && !COVER_KEY.test(restore)) return { ok: false, error: "ข้อมูลย้อนกลับไม่ถูกต้อง" };
  const { error } = await admin.from("book_library").update({ cover_r2_key: restore, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  await writeAudit(admin, {
    ...actor, action: "update", entityType: "book_library", entityId: id,
    metadata: { via, changes: auditDiff({ cover_r2_key: cur.key }, { cover_r2_key: restore }) },
  });
  return { ok: true };
}

/**
 * ลบปก (เล่มเดียว/หลายเล่ม · โหมดลบปก) — แค่เอา key ออกจากเล่ม · รูปใน R2 ยังเก็บไว้ (ย้อนกลับได้ด้วย undoBookCover)
 * คืน before ต่อเล่ม ไว้ทำปุ่ม "ย้อนกลับ" ทั้งรอบ · audit ทุกเล่ม (via book-cover-remove)
 */
export async function removeBookCovers(admin: SupabaseClient, actor: CoverActor, ids: string[]): Promise<Res<{ removed: { id: string; before: { cover_r2_key: string } }[] }>> {
  const list = [...new Set(ids.map((x) => String(x ?? "").trim()))].filter((x) => BOOK_UUID.test(x)).slice(0, 500);
  if (list.length === 0) return { ok: false, error: "ไม่ได้เลือกเล่ม" };
  const { data, error } = await admin.from("book_library").select("id, cover_r2_key").in("id", list);
  if (error) return { ok: false, error: error.message };
  const rows = ((data ?? []) as { id: string; cover_r2_key: string | null }[]).filter((r) => r.cover_r2_key);
  if (rows.length === 0) return { ok: true, removed: [] };
  const { error: upErr } = await admin.from("book_library").update({ cover_r2_key: null, updated_at: new Date().toISOString() }).in("id", rows.map((r) => r.id));
  if (upErr) return { ok: false, error: upErr.message };
  for (const r of rows) {
    await writeAudit(admin, {
      ...actor, action: "update", entityType: "book_library", entityId: r.id,
      metadata: { via: "book-cover-remove", changes: auditDiff({ cover_r2_key: r.cover_r2_key }, { cover_r2_key: null }) },
    });
  }
  return { ok: true, removed: rows.map((r) => ({ id: r.id, before: { cover_r2_key: r.cover_r2_key as string } })) };
}
