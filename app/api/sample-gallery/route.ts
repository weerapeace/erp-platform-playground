/**
 * ลิงก์อัลบั้มตัวอย่าง (ฝั่งลูกค้า · ไม่ต้องล็อกอิน) — หน้า app/portal/gallery/[token]
 * POST { token }                                       → อัลบั้ม + รูปที่ส่งให้ดู
 * POST { token, reply: { customer_name, note, items } } → ส่งหัวใจ/ข้อความขอแก้ให้ทีมงาน
 * ใช้ POST เพื่อไม่ให้ token ค้างใน log · กติกา lib/sample-gallery-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PortalUserError } from "@/lib/customer-portal";
import { overLimit } from "@/lib/rate-limit";
import { openGallery, submitReply } from "@/lib/sample-gallery-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const fail = (error: string, status: number) => NextResponse.json({ data: null, error }, { status, headers });

export async function POST(req: NextRequest) {
  let body: { token?: unknown; reply?: unknown };
  try { body = await req.json(); } catch { return fail("ข้อมูลไม่ถูกต้อง", 400); }
  const token = String(body?.token ?? "");
  const reply = body?.reply && typeof body.reply === "object" ? (body.reply as Record<string, unknown>) : null;
  const limited = await overLimit(req, reply
    ? [{ name: "sample-gallery-reply:ip", limit: 10, windowSec: 600 }, { name: "sample-gallery-reply:link", limit: 40, windowSec: 3600, key: token }]
    : [{ name: "sample-gallery:ip", limit: 120, windowSec: 600 }]);
  if (limited) return fail(limited, 429);
  try {
    const admin = supabaseAdmin();
    return NextResponse.json({ data: reply ? await submitReply(admin, token, reply) : await openGallery(admin, token), error: null }, { headers });
  } catch (e) {
    if (e instanceof PortalUserError) return fail(e.message, 404);
    console.error("[sample-gallery]", e);
    return fail("ทำรายการไม่สำเร็จ กรุณาลองใหม่", 500);
  }
}
