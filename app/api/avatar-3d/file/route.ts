/**
 * /api/avatar-3d/file — ไฟล์ของชิ้นที่นำเข้าในตัวละคร 3D ของฉัน (ส่ง/รับทีละก้อน ≤ 3 MB เพราะ Vercel รับได้ ~4.5 MB ต่อครั้ง)
 *   POST ?up=<รหัสรอบส่ง>&n=<ก้อนที่>   เนื้อ = ก้อนนั้น → เก็บใน R2 avatar3d/<ผู้ใช้>/<up>/<n>.bin แล้วค่อยผูกกับชิ้นด้วย PUT /api/avatar-3d { file }
 *   GET  ?id=<ชิ้น>&n=<ก้อนที่>          อ่านได้เฉพาะชิ้นของตัวเอง
 *   ≤ 10 MB ต่อชิ้น · ≤ 100 MB ต่อคน (ตรวจอีกครั้งด้วยขนาดจริงตอนผูก)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requireSignedIn } from "@/lib/api-auth";
import { reqT } from "@/lib/lang-server";
import { r2GetObject, r2PutObject } from "@/lib/r2";
import { A3D_CHUNK, A3D_ID, A3D_PIECE_MAX, A3D_TOTAL_MAX } from "@/lib/avatar3d";
import { chunkKey, isMissingDb, isUp, usedBytes } from "@/lib/avatar3d-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status = 400, code?: string) => NextResponse.json({ data: null, error, ...(code ? { code } : {}) }, { status });
const partOf = (v: string | null) => (v && /^\d$/.test(v) && Number(v) < Math.ceil(A3D_PIECE_MAX / A3D_CHUNK) ? Number(v) : null);
async function who(request: NextRequest) { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user; }

export async function POST(request: NextRequest) {
  const t = reqT(request);
  const gate = requireSignedIn(request); if (gate) return gate;
  const user = await who(request); if (!user) return err(t("กรุณาเข้าสู่ระบบ", "Please sign in"), 401);
  const sp = request.nextUrl.searchParams, up = sp.get("up"), n = partOf(sp.get("n"));
  if (!isUp(up) || n === null) return err(t("ข้อมูลไม่ถูกต้อง", "Invalid data"));
  const buf = await request.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > A3D_CHUNK) return err(t("ก้อนไฟล์ใหญ่เกินไป", "This part of the file is too large"), 413, "big");
  const admin = supabaseAdmin();
  const { error } = await admin.from("avatar3d_items").select("id").eq("user_id", user.id).limit(1);
  if (error) return isMissingDb(error) ? err(t("ยังไม่ได้เปิดที่เก็บในฐานข้อมูล", "Account storage isn't open yet"), 503, "off") : err(t("บันทึกไม่สำเร็จ", "Couldn't save"), 500);
  if ((await usedBytes(admin, user.id)) + n * A3D_CHUNK + buf.byteLength > A3D_TOTAL_MAX) return err(t("ที่เก็บของคุณเต็มแล้ว (100 MB)", "Your storage is full (100 MB)"), 413, "quota");
  try { await r2PutObject(chunkKey(user.id, up, n), buf, "application/octet-stream"); }
  catch { return err(t("ส่งไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't upload the file. Try again."), 502); }
  return NextResponse.json({ data: { ok: true }, error: null });
}

export async function GET(request: NextRequest) {
  const t = reqT(request);
  const gate = requireSignedIn(request); if (gate) return gate;
  const user = await who(request); if (!user) return err(t("กรุณาเข้าสู่ระบบ", "Please sign in"), 401);
  const sp = request.nextUrl.searchParams, id = sp.get("id") ?? "", n = partOf(sp.get("n"));
  if (!A3D_ID.test(id) || n === null) return err(t("ข้อมูลไม่ถูกต้อง", "Invalid data"));
  const { data } = await supabaseAdmin().from("avatar3d_items").select("file_up,file_parts").eq("user_id", user.id).eq("id", id).maybeSingle();
  const r = data as { file_up: string | null; file_parts: number | null } | null;
  if (!r?.file_up || n >= (r.file_parts ?? 0)) return err(t("ไม่พบไฟล์", "File not found"), 404);
  const o = await r2GetObject(chunkKey(user.id, r.file_up, n)).catch(() => null);
  if (!o) return err(t("ไม่พบไฟล์", "File not found"), 404);
  return new Response(o.body, { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
