/**
 * POST /api/loan-schedule/read-image — AI อ่านรูปตารางผ่อน → งวด (ยังไม่บันทึก)
 *
 * body: { keys: string[] }   // R2 key ของรูปที่อัปไว้แล้ว (ตารางยาวหลายหน้า = หลายรูป เรียงตามหน้า)
 * คืน:  { rows: ImportRow[], notes: string[], failed: number }
 *
 * ⚠️ ตัวช่วยกรอกเท่านั้น — ป๊อปนำเข้าให้คนตรวจทุกแถวก่อนกดบันทึก (POST /api/loan-schedule/import)
 * ผ่านด่านกลาง AI (lib/paid-services-server · key ai.loan_schedule_ocr) — ปิดในศูนย์ AI = ตอบข้อความให้กรอก/วางเอง
 * สิทธิ์: loan_schedules.create
 */
import { NextRequest, NextResponse } from "next/server";
import { r2GetObject } from "@/lib/r2";
import { aiAvailable, aiChat } from "@/lib/paid-services-server";
import { guardApi } from "@/lib/api-auth";
import { SCHEDULE_OCR_SYSTEM, mergeRows, normalizeAiRows, type ImportRow } from "@/lib/loan-schedule-import";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const KEY = "ai.loan_schedule_ocr";
const SAFE_KEY = /^[a-zA-Z0-9._/-]+$/;
const MAX_IMAGES = 6;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_schedules.create");
  if (denied) return denied;

  let body: { keys?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const keys = (Array.isArray(body.keys) ? body.keys : []).map(String).filter((k) => k && SAFE_KEY.test(k));
  if (keys.length === 0) return NextResponse.json({ error: "ยังไม่ได้แนบรูป" }, { status: 400 });
  if (keys.length > MAX_IMAGES) return NextResponse.json({ error: `แนบได้ไม่เกิน ${MAX_IMAGES} รูปต่อครั้ง` }, { status: 400 });

  if (!(await aiAvailable(KEY, { request }))) {
    return NextResponse.json({ error: "ตัวอ่านรูปด้วย AI ปิดอยู่ — นำเข้าจากไฟล์ Excel หรือวางตารางแทนได้" }, { status: 200 });
  }

  const parts: ImportRow[][] = [];
  const notes: string[] = [];
  let failed = 0;
  for (const [i, key] of keys.entries()) {
    if (key.toLowerCase().endsWith(".pdf")) { failed++; notes.push(`รูปที่ ${i + 1}: ไฟล์ PDF อ่านไม่ได้ — แคปหน้าจอเป็นรูปแทน`); continue; }
    try {
      const obj = await r2GetObject(key);
      if (!obj) { failed++; notes.push(`รูปที่ ${i + 1}: ไม่พบไฟล์`); continue; }
      const buf = Buffer.from(await new Response(obj.body).arrayBuffer());
      const mime = obj.httpMetadata?.contentType?.startsWith("image/") ? obj.httpMetadata.contentType : "image/jpeg";
      const out = await aiChat(KEY, SCHEDULE_OCR_SYSTEM, [
        { type: "text", text: `รูปที่ ${i + 1} จาก ${keys.length} — อ่านทุกแถวงวดในรูปนี้` },
        { type: "image_url", image_url: { url: `data:${mime};base64,${buf.toString("base64")}`, detail: "high" } },
      ], 6000, "gpt-4.1-mini", { request });
      const rows = normalizeAiRows(out.rows);
      if (rows.length === 0) { failed++; notes.push(`รูปที่ ${i + 1}: ไม่เจอแถวงวดในรูป`); }
      parts.push(rows);
      const note = String(out.note ?? "").trim();
      if (note) notes.push(`รูปที่ ${i + 1}: ${note.slice(0, 200)}`);
    } catch (e) {
      failed++;
      notes.push(`รูปที่ ${i + 1}: อ่านไม่สำเร็จ (${String((e as Error)?.message ?? e).slice(0, 120)})`);
    }
  }

  return NextResponse.json({ rows: mergeRows(parts), notes, failed, error: null });
}
