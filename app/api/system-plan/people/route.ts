/**
 * 🧑 ผังวางแผนระบบ — ข้อมูลคนบนผัง · GET ?u=<uid,uid>&e=<eid,eid> → { data: { "u:<uid>" | "e:<eid>": PlanPersonInfo } }
 *   ชื่อ · รูป · ตัวละครจิบิ (ชุดแผนก/ชุดเทศกาลให้เอง) · แผนก — อ่านอย่างเดียว ไม่มีข้อมูลอ่อนไหว · lib/system-plan-people-server
 *   สิทธิ์ tasks.view (ชุดเดียวกับหน้าผัง)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadPlanPeopleInfo } from "@/lib/system-plan-people-server";

export const dynamic = "force-dynamic";

const ids = (v: string | null) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 200);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  try {
    const data = await loadPlanPeopleInfo(supabaseAdmin(), { uids: ids(sp.get("u")), eids: ids(sp.get("e")) });
    return NextResponse.json({ data, error: null });
  } catch (e) {
    console.error("[system-plan people]", e);
    return NextResponse.json({ data: null, error: "โหลดข้อมูลคนไม่สำเร็จ" }, { status: 500 });
  }
}
