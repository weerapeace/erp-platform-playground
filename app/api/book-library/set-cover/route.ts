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
 * ลบปก: { op: "remove", ids: [...] } → { removed: [{ id, before }] } (รูปใน R2 ยังเก็บ · ย้อนกลับได้)
 * ย้อนกลับหลายเล่ม: { op: "undo_many", items: [{ id, before }] } → { restored }
 *
 * ไม่เสียค่า AI · ทุกการเปลี่ยนลง audit · สิทธิ์ books.edit
 * ทางบันทึกจริงอยู่ใน lib/book-cover-set-server.ts (ใช้ร่วมกับส่วนเสริม Chrome)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { removeBookCovers, resolveCoverUrl, saveBookCover, undoBookCover } from "@/lib/book-cover-set-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

const err = (error: string, status = 200) => NextResponse.json({ error }, { status });

type Body = {
  op?: string; id?: string; url?: string; title?: string; series?: string; volume?: string;
  cover?: { data?: string; url?: string } | null; matched?: boolean | null; before?: { cover_r2_key?: string | null };
  ids?: string[]; items?: { id?: string; before?: { cover_r2_key?: string | null } }[];
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;
  let body: Body;
  try { body = await request.json(); } catch { return err("ข้อมูลที่ส่งมาไม่ถูกต้อง", 400); }

  if (body.op === "resolve") {
    const r = await resolveCoverUrl(String(body.url ?? ""), body);
    return r.ok ? NextResponse.json({ image: r.image, page_title: r.page_title, matched: r.matched, error: null }) : err(r.error);
  }

  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };
  const id = String(body.id ?? "").trim();

  if (body.op === "undo") {
    const r = await undoBookCover(admin, actor, id, body.before, "set-cover-undo");
    return r.ok ? NextResponse.json({ ok: true, error: null }) : err(r.error);
  }
  if (body.op === "remove") {
    const r = await removeBookCovers(admin, actor, Array.isArray(body.ids) ? body.ids : []);
    return r.ok ? NextResponse.json({ removed: r.removed, error: null }) : err(r.error);
  }
  if (body.op === "undo_many") {
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 500);
    let restored = 0; const errors: string[] = [];
    for (const it of items) {
      const r = await undoBookCover(admin, actor, String(it?.id ?? ""), it?.before, "book-cover-remove-undo");
      if (r.ok) restored++; else errors.push(r.error);
    }
    return NextResponse.json({ restored, error: errors.length ? `คืนไม่ได้ ${errors.length} เล่ม: ${errors[0]}` : null });
  }
  if (body.op !== "save") return err("ไม่รู้จักคำสั่งนี้", 400);
  const r = await saveBookCover(admin, actor, id, body.cover, { via: `set-cover:${body.cover?.data ? "image" : "link"}`, matched: body.matched });
  return r.ok ? NextResponse.json({ r2_key: r.r2_key, before: r.before, error: null }) : err(r.error);
}
