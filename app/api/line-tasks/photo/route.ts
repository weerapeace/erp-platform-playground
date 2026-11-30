/**
 * POST /api/line-tasks/photo (multipart: id_token, task_id, file) — รูปประกอบตอนตีกลับงานจากหน้าเล็กในไลน์
 * ตรวจ id_token กับ LINE → บัญชี ERP → ต้องมีสิทธิ์แก้งาน · เก็บ R2 + ไฟล์แนบของงาน (lib/line-task-view-server lineTaskPhoto)
 * คืน { data: { key } } — ส่ง key นี้ใน op=transition / op=subtask (photos) · ไม่ใช้ = op=photo_remove
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { lineTaskAuth, lineTaskPhoto } from "@/lib/line-task-view-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "อ่านไฟล์ไม่ได้" }, { status: 400 }); }
  const admin = supabaseAdmin();
  let auth;
  try { auth = await lineTaskAuth(admin, form.get("id_token")); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "ยืนยันบัญชี LINE ไม่สำเร็จ" }, { status: 401 }); }
  if (!auth.ok) return NextResponse.json({ error: "บัญชีนี้ยังใช้หน้านี้ไม่ได้" }, { status: 403 });
  const file = form.get("file");
  if (!(file instanceof Blob) || !file.size) return NextResponse.json({ error: "ไม่พบรูป" }, { status: 400 });
  const r = await lineTaskPhoto(auth.ctx, String(form.get("task_id") ?? ""), {
    bytes: new Uint8Array(await file.arrayBuffer()), type: file.type || "image/jpeg", name: (file as File).name ?? "line-photo.jpg",
  });
  return r.ok ? NextResponse.json({ data: { key: r.key }, error: null }) : NextResponse.json({ error: r.error }, { status: r.status });
}
