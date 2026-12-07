/**
 * 🧠 ความจำผู้ช่วย — รายการ / เพิ่ม (หน้า /account/assistant · ปุ่มไมค์ใน ERP)
 *   GET  ?status=active|disabled|forgotten|usable (ค่าเริ่ม usable = ใช้อยู่+ปิดไว้ · trash=1 = forgotten) → ของตัวเอง + ทีม
 *   POST { text, scope?, category?, brand?, source?: "manual"|"mic", replace_id?, add_anyway? }
 *     → 200 ความจำใหม่/ที่แก้ · 409 code=similar + candidates (ถามว่าแก้อันเดิมหรือเพิ่มใหม่) · 422 code=sensitive|instruction (ไม่จำ)
 *   ทางบันทึกเดียว lib/assistant-memory-server (ด่านข้อมูลอ่อนไหว · สิทธิ์ตามหมวด · ป้ายลืม · ซ้ำ/ขัดกัน) · ลง audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { browserPerson } from "@/lib/ai-connect-server";
import { addMemory, listMemories, type MemoryStatusFilter } from "@/lib/assistant-memory-server";
import { memoryPermsFor } from "@/lib/assistant-memory-perms-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const STATUSES: MemoryStatusFilter[] = ["active", "disabled", "forgotten", "usable"];

export async function GET(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const raw = sp.get("trash") === "1" ? "forgotten" : sp.get("status") ?? "usable";
  const status = (STATUSES as string[]).includes(raw) ? (raw as MemoryStatusFilter) : "usable";
  const data = await listMemories(supabaseAdmin(), me.id, { status });
  return NextResponse.json({ data, error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const r = await addMemory(supabaseAdmin(), { id: me.id, name: me.name }, {
    text: body.text, scope: body.scope, category: body.category, brand: body.brand,
    source: body.source === "mic" ? "mic" : "manual", perms: await memoryPermsFor(request),
    replaceId: typeof body.replace_id === "string" ? body.replace_id : undefined, addAnyway: body.add_anyway === true,
    via: body.source === "mic" ? "ไมค์ใน ERP" : "หน้าเว็บ",
  });
  if (!r.ok) return NextResponse.json({ error: r.error, code: r.code, candidates: r.candidates, kinds: r.kinds }, { status: r.status });
  return NextResponse.json({ data: r.data, replaced: r.replaced ?? null, error: null });
}
