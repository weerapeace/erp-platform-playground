/**
 * POST /api/reconcile/read-file — AI อ่านสเตทเมนต์จากรูป (หน้า PDF ที่หน้าจอแปลงเป็นรูปแล้ว / รูปถ่าย / แคปหน้าจอ) → บรรทัด (ยังไม่บันทึก)
 *
 * body: { images: string[] }   // data:image/jpeg;base64,... เรียงตามหน้า (≤ 4 รูปต่อครั้ง — หน้าจอแบ่งส่งเป็นชุดเอง)
 * คืน:  { rows: StatementRow[], account_no: string, notes: string[], failed: number }
 *
 * ⚠️ ตัวช่วยกรอกเท่านั้น — ป๊อปโหลดสเตทเมนต์ให้คนตรวจทุกแถวก่อนกดบันทึก (POST /api/reconcile/statements)
 * ผ่านด่านกลาง AI (lib/paid-services-server · key ai.statement_ocr) — ปิดในศูนย์ AI = ตอบข้อความให้ใช้ไฟล์ Excel/CSV แทน
 * แบบเดียวกับ /api/loan-schedule/read-image · สิทธิ์ cashflow.manage
 */
import { NextRequest, NextResponse } from "next/server";
import { aiAvailable, aiChat } from "@/lib/paid-services-server";
import { guardApi } from "@/lib/api-auth";
import { STATEMENT_OCR_SYSTEM, normalizeAiStatementRows, type StatementRow } from "@/lib/reconcile";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const KEY = "ai.statement_ocr";
const MAX_IMAGES = 4;
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage");
  if (denied) return denied;

  let body: { images?: unknown; first_page?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const images = (Array.isArray(body.images) ? body.images : []).map(String).filter((s) => DATA_URL.test(s));
  if (images.length === 0) return NextResponse.json({ error: "ยังไม่มีรูปหน้าสเตทเมนต์" }, { status: 400 });
  if (images.length > MAX_IMAGES) return NextResponse.json({ error: `ส่งได้ไม่เกิน ${MAX_IMAGES} หน้าต่อครั้ง` }, { status: 400 });
  const firstPage = Math.max(1, Number(body.first_page) || 1);

  if (!(await aiAvailable(KEY, { request, place: "reconcile" }))) {
    return NextResponse.json({ rows: [], account_no: "", notes: [], failed: images.length, error: "ตัวอ่านสเตทเมนต์ด้วย AI ปิดอยู่ (ศูนย์ AI/API) — ใช้ไฟล์ Excel/CSV จากแอปธนาคารแทน หรือวางตาราง" });
  }

  const rows: StatementRow[] = [];
  const notes: string[] = [];
  let accountNo = "";
  let failed = 0;
  for (const [i, url] of images.entries()) {
    const page = firstPage + i;
    try {
      const out = await aiChat(KEY, STATEMENT_OCR_SYSTEM, [
        { type: "text", text: `หน้า ${page} — อ่านทุกบรรทัดรายการเดินบัญชีในหน้านี้` },
        { type: "image_url", image_url: { url, detail: "high" } },
      ], 8000, "gpt-4.1-mini", { request, place: "reconcile" });
      const got = normalizeAiStatementRows(out.rows);
      if (!got.length) { failed++; notes.push(`หน้า ${page}: ไม่เจอบรรทัดรายการ`); }
      rows.push(...got);
      const acc = String(out.account_no ?? "").replace(/\D/g, "");
      if (!accountNo && acc.length >= 4) accountNo = acc;
      const note = String(out.note ?? "").trim();
      if (note) notes.push(`หน้า ${page}: ${note.slice(0, 200)}`);
    } catch (e) {
      failed++;
      notes.push(`หน้า ${page}: อ่านไม่สำเร็จ (${String((e as Error)?.message ?? e).slice(0, 120)})`);
    }
  }
  return NextResponse.json({ rows, account_no: accountNo, notes, failed, error: null });
}
