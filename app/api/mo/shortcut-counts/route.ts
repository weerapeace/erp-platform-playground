/**
 * ตัวเลขแจ้งงานบนแถบเมนูลัดของแดชบอร์ดผลิต (ของกลาง components/shortcut-bar · prop badges)
 *   GET → { counts: { "<href>": n } } — หน้าโหลดทีหลัง ไม่ถ่วงหน้าแรก
 *   /master/work-board       = ใบสั่งผลิตที่ใช้งานอยู่ ยังไม่จ่ายงานเลย (ไม่มีใบจ่ายงาน)
 *   /master/work-submissions = ส่งงานคืนที่ยังรอข้อมูล (info_pending)
 *   /master/production-home  = เรื่องต้องแก้ ใบสั่งผลิต↔ใบสั่งขาย (ไม่นับ — หน้านั้นนับเอง)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/fetch-all";

export const dynamic = "force-dynamic";
type Row = Record<string, unknown>;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const [mos, wos, subs] = await Promise.all([
      fetchAllPages<Row>((f, t) => admin.from("manufacturing_orders").select("id, mo_no, status").eq("is_active", true).order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("mo_work_orders").select("id, mo_no").eq("is_active", true).order("id").range(f, t), { strict: true }),
      admin.from("wo_submissions").select("id", { count: "exact", head: true }).eq("info_pending", true),
    ]);
    const dispatched = new Set(wos.map((w) => String(w.mo_no ?? "")));
    const notDispatched = mos.filter((m) => !["done", "cancelled", "cancel"].includes(String(m.status ?? "")) && !dispatched.has(String(m.mo_no ?? ""))).length;
    return NextResponse.json({
      counts: { "/master/work-board": notDispatched, "/master/work-submissions": subs.count ?? 0 },
      error: null,
    }, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch {
    return NextResponse.json({ counts: {}, error: "โหลดตัวเลขไม่สำเร็จ" }, { status: 503 });
  }
}
