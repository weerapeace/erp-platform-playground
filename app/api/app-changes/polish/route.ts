/**
 * ✨ ให้ AI เรียบเรียงคำขอแก้แอปให้ชัด ก่อนบันทึก (กล่อง "ขอเพิ่ม" — components/app-change/page-requests.tsx)
 * POST { text, page_path?, topic? } → { text } · ไม่บันทึกอะไร (ผู้ใช้ดู/แก้แล้วค่อยกดบันทึกเอง)
 * บริการเสียเงิน ai.change_request (เปิด/ปิด · งบ · รุ่น ที่ศูนย์ AI /admin/paid-services) · สิทธิ์ report.create
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { aiChat, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SYSTEM = `คุณช่วยเจ้าของธุรกิจ (ไม่รู้โค้ด) เรียบเรียง "คำขอเพิ่มความสามารถ" ในระบบ ERP ให้ชัดพอที่โปรแกรมเมอร์ AI จะลงมือได้
- เขียนภาษาไทย สั้น เป็นข้อ ๆ: อยากได้อะไร · เกิดเมื่อไหร่/บ่อยแค่ไหน · ส่งไปที่ไหน (ห้อง/กลุ่ม/ใคร) · ข้อความควรมีอะไร · ใครควรเห็น
- ห้ามแต่งข้อเท็จจริงที่ผู้ใช้ไม่ได้บอก (ชื่อห้อง เวลา คน) — ส่วนที่ยังไม่รู้ให้เขียน "(ยังไม่ระบุ: …)" ให้ผู้ใช้เติม
- ไม่เกิน 12 บรรทัด ไม่ใส่คำเกริ่น
ตอบเป็น JSON: {"text": "..."}`;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "report.create"); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { text?: unknown; page_path?: unknown; topic?: unknown } | null;
  const text = String(body?.text ?? "").trim().slice(0, 3000);
  if (text.length < 5) return NextResponse.json({ error: "พิมพ์คำขอก่อนสักประโยค" }, { status: 400 });
  const topic = String(body?.topic ?? "").slice(0, 80);
  const page = String(body?.page_path ?? "").slice(0, 200);
  try {
    const out = await aiChat("ai.change_request", SYSTEM, [{ type: "text", text: `หน้า: ${page || "-"}\nเรื่อง: ${topic || "-"}\nคำขอ:\n${text}` }], 800, undefined, { request });
    const polished = typeof out.text === "string" ? out.text.trim() : "";
    if (!polished) return NextResponse.json({ error: "AI ตอบกลับว่าง ลองใหม่อีกครั้ง" }, { status: 502 });
    return NextResponse.json({ text: polished, error: null });
  } catch (e) {
    if (e instanceof ServiceOffError) return NextResponse.json({ error: "ผู้ดูแลปิดฟีเจอร์นี้ไว้" }, { status: 403 });
    if (e instanceof AccessDeniedError) return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI ตัวนี้" }, { status: 403 });
    if (e instanceof BudgetExceededError) return NextResponse.json({ error: e.message }, { status: 429 });
    return NextResponse.json({ error: "เรียบเรียงไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
