/**
 * ส่งรูปจากมือถือมาจอ PC (สแกน QR) — เจ้าของขอ 2026-12-01 (ป๊อปแกะจากรูป · ข้อเสนอ 2)
 *   PC สร้างรหัสสุ่มยาว (token) → QR เปิด /photo-relay/<token> บนมือถือ → มือถือถ่ายแล้ว POST มาที่นี่
 *   → เก็บชั่วคราวใน R2 `tmp/photo-relay/<token>/…` → PC ถามซ้ำ (GET) เจอรูปแล้วดึงผ่าน /api/r2-image แล้วสั่งลบ (DELETE)
 *   ไม่มีตารางในฐานข้อมูล · ต้องล็อกอินทั้งสองฝั่ง (products.view) · รหัสสุ่ม 32 ตัวเดาไม่ได้
 *
 * POST   multipart { token, file }  → { key }
 * GET    ?token=                    → { keys: string[] }
 * DELETE ?token=&key=               → ลบรูปที่ดึงไปแล้ว
 */
import { NextResponse, type NextRequest } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { getR2Binding, r2DeleteObject, r2ListObjects, r2PutObject } from "@/lib/r2";

export const dynamic = "force-dynamic";

const TOKEN = /^[a-z0-9]{24,64}$/;
const PREFIX = "tmp/photo-relay/";
const MAX_BYTES = 4 * 1024 * 1024;   // เพดานขนาดคำขอของ Vercel ~4.5 MB → มือถือย่อรูปก่อนส่ง
const okType = (t: string) => /^image\/(jpeg|png|webp)$/i.test(t);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  let form: FormData;
  try { form = await request.formData(); } catch { return NextResponse.json({ error: "ส่งรูปไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 400 }); }
  const token = String(form.get("token") ?? "");
  const file = form.get("file");
  if (!TOKEN.test(token)) return NextResponse.json({ error: "ลิงก์ไม่ถูกต้อง — สแกน QR ใหม่จากจอ PC" }, { status: 400 });
  if (!(file instanceof Blob) || !okType(file.type)) return NextResponse.json({ error: "รับเฉพาะรูป JPG / PNG / WEBP" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "รูปใหญ่เกินไป" }, { status: 413 });
  const ext = file.type.includes("png") ? "png" : file.type.includes("webp") ? "webp" : "jpg";
  const key = `${PREFIX}${token}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  try {
    await r2PutObject(key, await file.arrayBuffer(), file.type);
    return NextResponse.json({ key, error: null });
  } catch {
    return NextResponse.json({ error: "เก็บรูปไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const token = request.nextUrl.searchParams.get("token") ?? "";
  if (!TOKEN.test(token)) return NextResponse.json({ keys: [], error: "รหัสไม่ถูกต้อง" }, { status: 400 });
  const bucket = await getR2Binding();
  const page = bucket ? await r2ListObjects(bucket, { prefix: `${PREFIX}${token}/`, limit: 50 }).catch(() => null) : null;
  return NextResponse.json({ keys: (page?.objects ?? []).map((o) => o.key).sort(), error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const token = request.nextUrl.searchParams.get("token") ?? "";
  const key = request.nextUrl.searchParams.get("key") ?? "";
  if (!TOKEN.test(token) || !key.startsWith(`${PREFIX}${token}/`) || key.includes("..")) return NextResponse.json({ error: "รหัสไม่ถูกต้อง" }, { status: 400 });
  try { await r2DeleteObject(key); } catch { /* ลบไม่ได้ = ค้างในโฟลเดอร์ชั่วคราว ไม่กระทบงาน */ }
  return NextResponse.json({ ok: true, error: null });
}
