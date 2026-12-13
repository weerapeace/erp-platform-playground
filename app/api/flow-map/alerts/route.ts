/**
 * 🔔 ป๊อปตั้งค่าแจ้งเตือน (เส้นทางงาน › แจ้งเตือน › ตั้งค่าเพิ่ม) — ตัวเลือก + ตัวอย่าง + ลองส่งหาตัวเอง
 *   GET  → จอทีวี · ห้อง Discord · แผนก · ตำแหน่ง (สิทธิ์แก้กฎ admin.users เท่านั้น)
 *   POST { op: "preview", rule } → ข้อความตัวอย่างจากเอกสารล่าสุดจริง + ผู้รับ
 *   POST { op: "test", rule }    → ส่งหาคนที่กดเท่านั้น (ไม่เข้าห้อง Discord / LINE / ทีวีจริง) · ลง audit flow_rule.test
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { cleanFlowSteps } from "@/lib/flow-steps";
import { previewRule, testRule } from "@/lib/doc-events-server";
import { discordGuildOptions, discordReady } from "@/lib/discord";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const EDIT = "admin.users";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT); if (denied) return denied;
  const admin = supabaseAdmin();
  const [tv, deps, discord] = await Promise.all([
    admin.from("erp_tv_devices").select("id, name").is("revoked_at", null).is("deleted_at", null).order("name"),
    admin.from("departments").select("id, name, name_en").order("name"),
    discordReady().bot ? discordGuildOptions().then((o) => o.channels).catch(() => []) : Promise.resolve([]),
  ]);
  return NextResponse.json({
    data: { tv: tv.data ?? [], depts: deps.data ?? [], discord, discord_ready: discordReady().bot, roles: [{ id: "admin", th: "แอดมิน", en: "Admin" }, { id: "staff", th: "พนักงาน", en: "Staff" }] },
    error: null,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT); if (denied) return denied;
  let body: { op?: unknown; rule?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const rule = cleanFlowSteps({ kind: "flow_steps", v: 1, rules: [body.rule], chains: [] }).rules[0];
  if (!rule?.ev) return NextResponse.json({ error: "ยังไม่ได้เลือกเอกสาร / เหตุการณ์" }, { status: 400 });
  const admin = supabaseAdmin();
  try {
    if (body.op === "preview") return NextResponse.json({ data: await previewRule(admin, rule), error: null });
    if (body.op === "test") {
      const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
      if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
      return NextResponse.json({ data: await testRule(admin, rule, user.id), error: null });
    }
    return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
  } catch (e) {
    console.error("[flow-map/alerts]", e);
    return NextResponse.json({ error: "ทำไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
