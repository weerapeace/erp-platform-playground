/**
 * POST /api/book-library/lookup-cover — หาปกให้ "ร่าง" (ยังไม่มีในคลัง) · ไม่บันทึกอะไร คืนแค่ลิงก์รูปให้หน้าจอโชว์
 *
 * body: { title, series?, volume?, isbn?, web?: boolean }
 *   ค่าเริ่ม = Google Books (ฟรี) · web = true → ร้านหนังสือไทย (AI ค้นเว็บ ~0.5 บาท/เล่ม · หน้าจอถามก่อน)
 * คืน:  { url: string|null, matched: string|null, source: "google"|"shop"|null, error: string|null }
 *
 * ตอนบันทึก /api/book-library/drafts ดึงรูปจากลิงก์นี้ไปเก็บ R2 เอง (ตรวจชนิด/ขนาด/ปลายทางซ้ำอีกรอบ)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { findGoogleCover, findShopCover, type CoverHit } from "@/lib/book-cover-search";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const str = (v: unknown, n = 300) => String(v ?? "").trim().slice(0, n);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ url: null, matched: null, source: null, error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }
  const q = { title: str(body.title), series: str(body.series, 200), volume: str(body.volume, 30), isbn: str(body.isbn, 40) };
  if (!q.title && !q.series) return NextResponse.json({ url: null, matched: null, source: null, error: "ไม่มีชื่อให้ค้น" }, { status: 400 });

  try {
    let hit: CoverHit | null = null;
    if (body.web === true) hit = await findShopCover(q, { request });
    else hit = await findGoogleCover(q, { request });
    return NextResponse.json({ url: hit?.url ?? null, matched: hit?.matched ?? null, source: hit?.source ?? null, error: null });
  } catch (e) {
    return NextResponse.json({ url: null, matched: null, source: null, error: (e as Error).message ?? "หาปกไม่สำเร็จ" });
  }
}
