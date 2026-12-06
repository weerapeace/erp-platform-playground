/**
 * GET /api/dept-status/[dept] → สรุปสถานะแผนก (DeptSummary) ให้หน้า /status/[dept]
 *   ข้อมูลก้อนเดียวกับที่ Claude ได้จาก department_summary (lib/dept-status-server)
 *   สิทธิ์: ต้องล็อกอิน · เห็นเฉพาะเมนู/ตัวเลขที่ตัวเองมีสิทธิ์ (loadMyAccess — กฎเดียวกับเมนู)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { loadMyAccess } from "@/lib/menu-pages-server";
import { deptByKey } from "@/lib/dept-status";
import { buildDeptSummary } from "@/lib/dept-status-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ dept: string }> }): Promise<NextResponse> {
  const { dept: key } = await params;
  const dept = deptByKey(key);
  if (!dept) return NextResponse.json({ error: "ไม่รู้จักแผนกนี้" }, { status: 404 });
  const sb = supabaseFromRequest(request);
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  let access;
  try { access = await loadMyAccess(sb, auth.user.id); }
  catch { return NextResponse.json({ error: "ตรวจสิทธิ์ไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 503 }); }
  const data = await buildDeptSummary(dept, access.can);
  return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
}
