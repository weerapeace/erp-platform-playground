/**
 * GET /api/voice-assistant/link?t=<token> — ลิงก์ "ทำต่อใน ERP" จากแชต LINE (ผู้ช่วยสั่งงาน · lib/voice-link-token)
 * คืน { data: VoiceLinkPayload } ให้ผู้ช่วยในหน้าเว็บเปิดฟอร์ม/ตัวช่วยเดิมพร้อมค่า (ไม่บันทึกอะไรที่นี่)
 * โทเคนผูกกับคนที่สั่ง: ต้องล็อกอินเป็นคนเดียวกัน · หมดอายุ 1 วัน · ผิด/หมดอายุ = 410 ข้อความภาษาคน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { verifyVoiceLink } from "@/lib/voice-link-token";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { data } = await supabaseFromRequest(request).auth.getUser().catch(() => ({ data: { user: null } }));
  if (!data.user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const payload = verifyVoiceLink(token, data.user.id);
  if (!payload) return NextResponse.json({ error: "ลิงก์นี้หมดอายุ หรือเป็นของบัญชีอื่น — สั่งใหม่ในไลน์ได้เลย" }, { status: 410 });
  if (payload.k === "new" && !(payload.href.startsWith("/") && !payload.href.startsWith("//"))) return NextResponse.json({ error: "ลิงก์ไม่ถูกต้อง" }, { status: 400 });
  return NextResponse.json({ data: payload, error: null }, { headers: { "Cache-Control": "no-store" } });
}
