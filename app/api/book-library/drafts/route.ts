/**
 * POST /api/book-library/drafts — บันทึก "ร่าง" จากโยนรูปให้ AI ที่คนตรวจแล้ว · และย้อนกลับการบันทึกนั้น
 *
 * บันทึก: { op: "save", rows: Row[] }
 *   Row = { existing_id?, title, series, volume, author, status, cover?: { data?: "data:image/...", url?: "https://..." } }
 *   - ไม่มี existing_id = เพิ่มเล่มใหม่ (ชื่อซ้ำในคลัง → ตกไปที่ failed · DB กันซ้ำอีกชั้น)
 *   - มี existing_id   = อัปเดตเล่มเดิม (เช่น "อยากได้" → "มีแล้ว" + ใส่ปก) เฉพาะช่อง status / cover / author ที่ว่าง
 *   - cover.data = รูปที่หน้าจอตัดจากรูปถ่ายเอง · cover.url = ปกที่หาเจอ (เซิร์ฟเวอร์ดึงไปเก็บ R2 เอง)
 *   คืน { created: [{id,title}], updated: [{id,before}], failed: [{title,error}] }  ← หน้าจอเก็บไว้ทำปุ่ม "ย้อนกลับ"
 *
 * ย้อนกลับ: { op: "undo", created: string[], updated: [{id, before}] }
 *   เล่มที่เพิ่ม → ลบแบบเก็บไว้ (is_active=false · กู้ได้จากหน้าตาราง) · เล่มที่อัปเดต → คืนค่าเดิม
 *
 * ทุกการเปลี่ยนลง audit (changes: auditDiff) · สิทธิ์ books.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit, auditDiff } from "@/lib/audit";
import { decodeCoverDataUrl, fetchCoverImage, putCover, type CoverImage } from "@/lib/book-cover-search";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const MAX_ROWS = 60;
const STATUSES = new Set(["owned", "wishlist", "upcoming", "skipped"]);
/** ช่องที่ "ย้อนกลับ" คืนค่าได้ (ตรงกับช่องที่ op save แก้ในเล่มเดิม) */
const RESTORABLE = ["status", "cover_r2_key", "author"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown, n = 300) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

type Row = { existing_id?: string; title?: string; series?: string; volume?: string; author?: string; status?: string; cover?: { data?: string; url?: string } | null };
type Before = Partial<Record<(typeof RESTORABLE)[number], string | null>>;

async function coverImage(c: Row["cover"]): Promise<CoverImage | null> {
  if (!c) return null;
  if (c.data) return decodeCoverDataUrl(c.data);
  if (c.url) return fetchCoverImage(c.url);
  return null;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;
  let body: { op?: string; rows?: Row[]; created?: unknown[]; updated?: { id?: unknown; before?: Record<string, unknown> }[] };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }

  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };
  const now = () => new Date().toISOString();

  // ───────────── ย้อนกลับ
  if (body.op === "undo") {
    const created = (body.created ?? []).map(String).filter((id) => UUID.test(id)).slice(0, MAX_ROWS);
    const updated = (body.updated ?? []).filter((u) => UUID.test(String(u?.id ?? ""))).slice(0, MAX_ROWS);
    let n = 0;
    if (created.length) {
      const { error } = await admin.from("book_library").update({ is_active: false, updated_at: now() }).in("id", created);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      n += created.length;
      for (const id of created) {
        await writeAudit(admin, { ...actor, action: "delete", entityType: "book_library", entityId: id,
          metadata: { via: "photo-import-undo", changes: auditDiff({ is_active: true }, { is_active: false }) } });
      }
    }
    for (const u of updated) {
      const id = String(u.id);
      const patch: Record<string, string | null> = {};
      for (const k of RESTORABLE) if (u.before && k in u.before) patch[k] = u.before[k] == null ? null : String(u.before[k]);
      if (Object.keys(patch).length === 0) continue;
      if (patch.status && !STATUSES.has(patch.status)) delete patch.status;
      const { data: cur } = await admin.from("book_library").select(RESTORABLE.join(",")).eq("id", id).maybeSingle();
      const { error } = await admin.from("book_library").update({ ...patch, updated_at: now() }).eq("id", id);
      if (error) continue;
      n++;
      await writeAudit(admin, { ...actor, action: "update", entityType: "book_library", entityId: id,
        metadata: { via: "photo-import-undo", changes: auditDiff((cur ?? {}) as Record<string, unknown>, patch) } });
    }
    return NextResponse.json({ undone: n, error: null });
  }

  // ───────────── บันทึก
  const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, MAX_ROWS);
  if (rows.length === 0) return NextResponse.json({ error: "ยังไม่ได้เลือกเล่มไหนเลย" }, { status: 400 });

  const created: { id: string; title: string }[] = [];
  const updated: { id: string; before: Before }[] = [];
  const failed: { title: string; error: string }[] = [];

  for (const r of rows) {
    const title = str(r.title);
    const status = STATUSES.has(String(r.status)) ? String(r.status) : "owned";
    try {
      // ── อัปเดตเล่มเดิม
      if (r.existing_id) {
        const id = String(r.existing_id);
        if (!UUID.test(id)) { failed.push({ title, error: "รหัสเล่มไม่ถูกต้อง" }); continue; }
        const { data: cur } = await admin.from("book_library").select("id, title, status, cover_r2_key, author").eq("id", id).eq("is_active", true).maybeSingle();
        if (!cur) { failed.push({ title, error: "ไม่พบเล่มนี้ในคลังแล้ว" }); continue; }
        const c = cur as { title: string; status: string | null; cover_r2_key: string | null; author: string | null };
        const patch: Record<string, string> = {};
        if (status !== c.status) patch.status = status;
        const author = str(r.author, 200);
        if (author && !(c.author ?? "").trim()) patch.author = author;
        const img = await coverImage(r.cover);
        if (img) patch.cover_r2_key = await putCover(id, img);
        if (Object.keys(patch).length === 0) continue;
        const { error } = await admin.from("book_library").update({ ...patch, updated_at: now() }).eq("id", id);
        if (error) { failed.push({ title: c.title, error: error.message }); continue; }
        const before: Before = {};
        for (const k of Object.keys(patch) as (typeof RESTORABLE)[number][]) before[k] = c[k] ?? null;
        updated.push({ id, before });
        await writeAudit(admin, { ...actor, action: "update", entityType: "book_library", entityId: id,
          metadata: { via: "photo-import", changes: auditDiff(c as unknown as Record<string, unknown>, patch) } });
        continue;
      }

      // ── เพิ่มเล่มใหม่
      if (!title) { failed.push({ title: "(ไม่มีชื่อ)", error: "ต้องมีชื่อเรื่อง" }); continue; }
      const id = crypto.randomUUID();
      const img = await coverImage(r.cover);
      const coverKey = img ? await putCover(id, img) : null;
      const row: Record<string, unknown> = {
        id, title, status, is_active: true,
        series: str(r.series, 200) || null, volume: str(r.volume, 30) || null, author: str(r.author, 200) || null,
        cover_r2_key: coverKey, created_by: user?.id ?? null,
      };
      const { error } = await admin.from("book_library").insert(row);
      if (error) {
        failed.push({ title, error: /book_library_active_title_uniq|duplicate key/i.test(error.message) ? "ชื่อนี้มีในคลังแล้ว" : error.message });
        continue;
      }
      created.push({ id, title });
      await writeAudit(admin, { ...actor, action: "create", entityType: "book_library", entityId: id,
        metadata: { via: "photo-import", changes: auditDiff(null, { title, status, series: row.series, volume: row.volume, author: row.author, cover_r2_key: coverKey }) } });
    } catch (e) {
      failed.push({ title, error: (e as Error).message ?? "บันทึกไม่สำเร็จ" });
    }
  }
  return NextResponse.json({ created, updated, failed, error: null });
}
