/**
 * 🧭 ผังวางแผนระบบ — ผังเริ่มต้นของแผนก (ครั้งแรกที่เปิด) · GET ?dept=qc → { data: FlowScene }
 *   กล่องเขียว = หน้าจริงในเมนูของแผนก · QC มีทางเข้า/ออกจากแผนผังการทำงาน · lib/system-plan starterScene
 *   สิทธิ์ tasks.view (บันทึกจริงผ่าน /api/canvas-sketch ที่เช็ก tasks.edit)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isSystemPlanDept } from "@/lib/system-plan";
import { buildStarter } from "@/lib/system-plan-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const dept = request.nextUrl.searchParams.get("dept");
  if (!isSystemPlanDept(dept)) return NextResponse.json({ data: null, error: "ไม่รู้จักแผนกนี้" }, { status: 400 });
  const en = request.nextUrl.searchParams.get("lang") === "en";
  const scene = await buildStarter(supabaseAdmin(), dept, (th, e) => (en ? e : th));
  return NextResponse.json({ data: scene, error: null });
}
