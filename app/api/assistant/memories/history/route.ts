/**
 * 🧠 ประวัติความจำผู้ช่วย — ใครสั่ง · ช่องทางไหน (Claude / ChatGPT / ไมค์ / LINE / หน้าเว็บ) · เมื่อไร
 *   GET ?id=<memory id> = เฉพาะเรื่องเดียว · ไม่ใส่ = ทั้งหมดที่เห็น (ของตัวเอง + ทีม + สิ่งที่ตัวเองทำ)
 *   ความจำที่ลบจริงแล้ว = ข้อความถูกล้างออก (text_removed) เหลือ ใคร/ช่องทาง/เวลา · กติกา lib/assistant-memory-server memoryHistory
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { browserPerson } from "@/lib/ai-connect-server";
import { memoryHistory } from "@/lib/assistant-memory-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const id = request.nextUrl.searchParams.get("id") ?? "";
  const data = await memoryHistory(supabaseAdmin(), me.id, { memoryId: UUID.test(id) ? id : undefined, limit: id ? 50 : 100 });
  return NextResponse.json({ data, error: null }, { headers: { "Cache-Control": "no-store" } });
}
