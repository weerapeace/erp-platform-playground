/**
 * POST /api/book-library/set-cover — "เติมปกเอง": ผู้ใช้หาปกเอง (ลากรูป · Ctrl+V · วางลิงก์) แล้วใส่ให้เล่ม
 *
 * อ่านลิงก์ (ไม่บันทึก): { op: "resolve", url, title, series?, volume? }
 *   → { image, page_title, matched: true|false|null, error }
 *   matched = ชื่อหน้าสินค้าตรงกับเล่มไหม (null = ลิงก์รูปตรง ๆ ไม่มีชื่อให้เทียบ) — ไม่ตรงก็ยังใช้ได้ หน้าจอแค่เตือน
 *
 * บันทึก: { op: "save", id, cover: { data?: "data:image/...", url?: "https://..." }, matched? }
 *   → { r2_key, before: { cover_r2_key }, error }   ← หน้าจอเก็บ before ไว้ทำปุ่ม "ย้อนกลับ"
 *
 * ย้อนกลับ: { op: "undo", id, before: { cover_r2_key } } → คืนปกเดิม (ไม่มีปกเดิม = กลับเป็นไม่มีปก)
 *
 * ไม่เสียค่า AI · ทุกการเปลี่ยนลง audit (changes: auditDiff) · สิทธิ์ books.edit
 * ตัวอ่านลิงก์/ดึงรูป/กันลิงก์อันตราย อยู่ใน lib/book-cover-search.ts (ใช้ร่วมกับหาปกอัตโนมัติ)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import {
  coverBaseName, coverTitleAccepts, decodeCoverDataUrl, fetchCoverImage, putCover, readCoverLink, type CoverImage,
} from "@/lib/book-cover-search";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COVER_KEY = /^book-covers\/[0-9a-f-]{36}\/[\w.-]+$/i;
const err = (error: string, status = 200) => NextResponse.json({ error }, { status });
const str = (v: unknown, n = 300) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

type Body = {
  op?: string; id?: string; url?: string; title?: string; series?: string; volume?: string;
  cover?: { data?: string; url?: string } | null; matched?: boolean | null; before?: { cover_r2_key?: string | null };
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;
  let body: Body;
  try { body = await request.json(); } catch { return err("ข้อมูลที่ส่งมาไม่ถูกต้อง", 400); }

  // ───────────── อ่านลิงก์ที่วาง
  if (body.op === "resolve") {
    const url = str(body.url, 2000);
    if (!/^https:\/\//i.test(url)) return err("วางลิงก์ที่ขึ้นต้นด้วย https:// (ลิงก์หน้าสินค้า หรือลิงก์รูป)");
    const r = await readCoverLink(url);
    if (!r) return err("เปิดลิงก์นี้ไม่ได้ หรือหน้านั้นไม่มีรูปปก — ลองคลิกขวาที่รูปปก > คัดลอกรูปภาพ แล้วกด Ctrl+V แทน");
    const q = { title: str(body.title), series: str(body.series, 200), volume: str(body.volume, 30) };
    const matched = r.pageTitle == null ? null : coverTitleAccepts(r.pageTitle, [coverBaseName(q), q.title].filter(Boolean), q.volume);
    return NextResponse.json({ image: r.image, page_title: r.pageTitle, matched, error: null });
  }

  const id = str(body.id, 60);
  if (!UUID.test(id)) return err("ไม่ได้ระบุเล่ม", 400);
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("book_library").select("id, cover_r2_key").eq("id", id).eq("is_active", true).maybeSingle();
  if (!cur) return err("ไม่พบเล่มนี้ในคลัง");
  const beforeKey = (cur as { cover_r2_key: string | null }).cover_r2_key ?? null;

  // ───────────── ย้อนกลับ
  if (body.op === "undo") {
    const raw = body.before?.cover_r2_key;
    const restore = raw == null || raw === "" ? null : String(raw);
    if (restore && !COVER_KEY.test(restore)) return err("ข้อมูลย้อนกลับไม่ถูกต้อง", 400);
    const { error } = await admin.from("book_library").update({ cover_r2_key: restore, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return err(error.message);
    await writeAuditFor(request, admin, {
      action: "update", entityType: "book_library", entityId: id,
      metadata: { via: "set-cover-undo", changes: auditDiff({ cover_r2_key: beforeKey }, { cover_r2_key: restore }) },
    });
    return NextResponse.json({ ok: true, error: null });
  }

  // ───────────── บันทึก
  if (body.op !== "save") return err("ไม่รู้จักคำสั่งนี้", 400);
  let img: CoverImage | null = null;
  if (body.cover?.data) img = decodeCoverDataUrl(body.cover.data);
  else if (body.cover?.url) img = await fetchCoverImage(str(body.cover.url, 2000));
  if (!img) return err("ใช้รูปนี้ไม่ได้ (รับ JPG/PNG/WebP ไม่เกิน 3MB) — ลองคัดลอกรูปแล้ว Ctrl+V แทน");
  try {
    const r2Key = await putCover(id, img);
    const { error } = await admin.from("book_library").update({ cover_r2_key: r2Key, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return err(error.message);
    await writeAuditFor(request, admin, {
      action: "update", entityType: "book_library", entityId: id,
      metadata: {
        via: `set-cover:${body.cover?.data ? "image" : "link"}`,
        ...(body.cover?.url ? { source_url: str(body.cover.url, 500) } : {}),
        ...(body.matched === false ? { title_mismatch: true } : {}),
        changes: auditDiff({ cover_r2_key: beforeKey }, { cover_r2_key: r2Key }),
      },
    });
    return NextResponse.json({ r2_key: r2Key, before: { cover_r2_key: beforeKey }, error: null });
  } catch (e) {
    return err((e as Error).message ?? "บันทึกปกไม่สำเร็จ");
  }
}
