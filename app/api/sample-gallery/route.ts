/**
 * ลิงก์อัลบั้มตัวอย่าง (ฝั่งลูกค้า · ไม่ต้องล็อกอิน) — หน้า app/portal/gallery/[token]
 * POST { token }                                       → อัลบั้ม + รูปที่ส่งให้ดู
 * POST { token, card }                                 → รูปครบ + สถานะ + คุยงานของชุดนั้น (โหลดตอนกดเข้าชุด)
 * POST { token, card, info: { name, code, author } }    → ลูกค้าตั้งชื่อรุ่น/รหัสของตัวเอง
 * POST { token, card, message: { kind, body, author } } → คุยงาน / อนุมัติ · { token, card, remove: id } = ลบข้อความที่เพิ่งส่ง
 * POST { token, reply: { client, customer_name, items } } → หัวใจทั้งหมดของเครื่องนี้ (หน้าเว็บส่งเองทุกครั้งที่กด)
 * ใช้ POST เพื่อไม่ให้ token ค้างใน log · กติกา lib/sample-gallery-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PortalUserError } from "@/lib/customer-portal";
import { overLimit } from "@/lib/rate-limit";
import { actOnCard, openCard, openGallery, submitReply } from "@/lib/sample-gallery-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const fail = (error: string, status: number) => NextResponse.json({ data: null, error }, { status, headers });

export async function POST(req: NextRequest) {
  let body: { token?: unknown; reply?: unknown; card?: unknown; info?: unknown; message?: unknown; remove?: unknown };
  try { body = await req.json(); } catch { return fail("ข้อมูลไม่ถูกต้อง", 400); }
  const token = String(body?.token ?? "");
  const reply = body?.reply && typeof body.reply === "object" ? (body.reply as Record<string, unknown>) : null;
  const card = body?.card !== undefined, act = card && !!(body.info || body.message || body.remove);
  const limited = await overLimit(req, act
    ? [{ name: "sample-gallery-talk:ip", limit: 40, windowSec: 600 }, { name: "sample-gallery-talk:link", limit: 200, windowSec: 3600, key: token }]
    : card ? [{ name: "sample-gallery-card:ip", limit: 400, windowSec: 600 }]
    : reply
    ? [{ name: "sample-gallery-reply:ip", limit: 100, windowSec: 600 }, { name: "sample-gallery-reply:link", limit: 600, windowSec: 3600, key: token }]
    : [{ name: "sample-gallery:ip", limit: 120, windowSec: 600 }]);
  if (limited) return fail(limited, 429);
  try {
    const admin = supabaseAdmin();
    return NextResponse.json({ data: act ? await actOnCard(admin, token, body.card, body as Record<string, unknown>) : card ? await openCard(admin, token, body.card) : reply ? await submitReply(admin, token, reply) : await openGallery(admin, token), error: null }, { headers });
  } catch (e) {
    if (e instanceof PortalUserError) return fail(e.message, 404);
    console.error("[sample-gallery]", e);
    return fail("ทำรายการไม่สำเร็จ กรุณาลองใหม่", 500);
  }
}
