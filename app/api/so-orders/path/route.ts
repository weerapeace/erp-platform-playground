/**
 * เส้นทางเอกสารของใบสั่งขาย (เจ้าของเลือก 2026-12-11) — /api/so-orders/path
 *   GET ?ids=a,b,c (สูงสุด 300 ใบ) → { data: { [order_id]: DocPath } }
 *   ตัวคิด = lib/so-doc-path (กติกาสี/ขั้น) + lib/so-doc-path-server (รวบรวมข้อเท็จจริงเป็นชุด) · อ่านอย่างเดียว ไม่มียอดเงิน
 *   หน้ารายการเรียกครั้งเดียวหลังโหลดตาราง (ตารางขึ้นก่อน แถบสีตามมา) · แผงในใบเรียก ids=<id>
 * สิทธิ์: so.view
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { loadDocPaths } from "@/lib/so-doc-path-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const MAX = 300;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.view"); if (denied) return denied;
  const ids = [...new Set((new URL(request.url).searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)))];
  if (!ids.length) return NextResponse.json({ data: {} });
  if (ids.length > MAX) return NextResponse.json({ data: {}, error: `ขอได้ครั้งละไม่เกิน ${MAX} ใบ · Max ${MAX} orders per request` }, { status: 400 });
  try {
    const paths = await loadDocPaths(supabaseAdmin(), ids);
    return NextResponse.json({ data: Object.fromEntries(paths) });
  } catch (e) {
    console.error("[so-orders/path]", e);
    return NextResponse.json({ data: {}, error: "โหลดเส้นทางเอกสารไม่สำเร็จ กรุณาลองใหม่ · Couldn't load the document path, please retry" }, { status: 500 });
  }
}
