/**
 * GET /api/tv/preview?draft=1&dept=<แผนก>&device=<id> — ข้อมูลจอทีวีสำหรับ "ดูตัวอย่างทีวี" ใน ERP (สิทธิ์ tv.manage)
 *   device = ดูแบบที่ทีวีเครื่องนั้นเห็น (ค่าตั้งเฉพาะเครื่อง) · ไม่ใส่ = ค่ากลาง
 *   ก้อนเดียวกับที่ทีวีได้ (buildTvFeed) · draft=1 = ใช้ร่างที่ยังไม่เผยแพร่ · dept = ดูจอเดียว
 *   ใช้สิทธิ์ของทีวี (tvCan) ไม่ใช่สิทธิ์ของคนดู → เห็นเหมือนทีวีจริงทุกอย่าง · ไม่นับเป็นสัญญาณทีวี
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { deptByKey } from "@/lib/dept-status";
import { buildTvFeed, type TvDevice } from "@/lib/tv-dashboard-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const dept = sp.get("dept");
  const only = dept ? deptByKey(dept)?.key ?? null : null;
  try {
    const admin = supabaseAdmin();
    // device = ดูตัวอย่างแบบที่ทีวีเครื่องนั้นเห็น (ค่าตั้งของเครื่อง + ประกาศเฉพาะเครื่อง)
    const devId = sp.get("device");
    type Dev = Pick<TvDevice, "id" | "name" | "settings_override">;
    const device: Dev | null = devId && /^[0-9a-f-]{36}$/i.test(devId)
      ? ((await admin.from("erp_tv_devices").select("id, name, settings_override").eq("id", devId).maybeSingle()).data as Dev | null)
      : null;
    // extra = หน้าแผนกอื่นที่ตัวแก้ทีวีเพิ่งเลือก (ยังไม่บันทึก) → โหลดการ์ดมาให้ดูตัวอย่างได้ทันที
    const extra = (sp.get("extra") ?? "").split(",").map((x) => x.trim()).filter((x) => x.startsWith("/")).slice(0, 6);
    const feed = await buildTvFeed(admin, { draft: sp.get("draft") === "1", onlyDept: only, noCache: sp.get("draft") === "1", device, extra });
    return NextResponse.json({ data: { ...feed, device: device ? { id: device.id, name: `ดูตัวอย่าง: ${device.name}` } : { name: "ดูตัวอย่างใน ERP" } } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[tv/preview]", e);
    return NextResponse.json({ error: "โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
