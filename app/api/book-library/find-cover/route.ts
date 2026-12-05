/**
 * POST /api/book-library/find-cover — หารูปปกให้เล่มในคลังแล้วเก็บลง R2
 *
 * body: { id: string, web?: boolean }
 *   web = true → ถ้า Google Books ไม่เจอ ให้ AI ค้นร้านหนังสือไทยต่อ (เสียเงิน ~0.5 บาท/เล่ม · หน้าจอถามผู้ใช้ก่อนเสมอ)
 * คืน:  { found: boolean, r2_key: string|null, matched: string|null, source: "google"|"shop"|null, error: string|null }
 *
 * ตัวค้นจริง + บทเรียน "ปกมั่ว" อยู่ใน lib/book-cover-search.ts (ใช้ร่วมกับโยนรูปให้ AI)
 * ต้องตั้ง env `GOOGLE_BOOKS_API_KEY` ก่อน (ดู docs/book-library-import.md)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { coverQueryOf, fetchCoverImage, findGoogleCover, findShopCover, putCover, type CoverHit } from "@/lib/book-cover-search";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const none = (error: string | null = null, status = 200) =>
  NextResponse.json({ found: false, r2_key: null, matched: null, source: null, error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;

  let body: { id?: string; web?: boolean };
  try { body = await request.json(); } catch { return none("ข้อมูลที่ส่งมาไม่ถูกต้อง", 400); }
  const id = String(body.id ?? "").trim();
  if (!id) return none("ไม่ได้ระบุเล่ม", 400);

  const admin = supabaseAdmin();
  const q = await coverQueryOf(admin, id);
  if (!q) return none("ไม่พบเล่มนี้ในคลัง");

  try {
    let hit: CoverHit | null = null;
    let googleErr: string | null = null;
    try { hit = await findGoogleCover(q, { request }); }
    catch (e) { googleErr = (e as Error).message; }
    // ไม่มีกุญแจ Google + ไม่ได้ขอค้นร้านไทย = บอกให้ไปตั้ง (หยุดทั้งรอบ)
    if (!hit && googleErr && !body.web) return none(googleErr);
    if (!hit && body.web) hit = await findShopCover(q, { request });
    if (!hit) return none();

    const img = await fetchCoverImage(hit.url);
    if (!img) return none();
    const { data: before } = await admin.from("book_library").select("cover_r2_key").eq("id", id).maybeSingle();
    const r2Key = await putCover(id, img);
    const { error: upErr } = await admin.from("book_library")
      .update({ cover_r2_key: r2Key, updated_at: new Date().toISOString() }).eq("id", id);
    if (upErr) return none(upErr.message);
    await writeAuditFor(request, admin, {
      action: "update", entityType: "book_library", entityId: id,
      metadata: { via: `find-cover:${hit.source}`, matched: hit.matched, changes: auditDiff(before ?? {}, { cover_r2_key: r2Key }) },
    });
    return NextResponse.json({ found: true, r2_key: r2Key, matched: hit.matched, source: hit.source, error: null });
  } catch (e) {
    return none((e as Error).message ?? "หารูปปกไม่สำเร็จ");
  }
}
