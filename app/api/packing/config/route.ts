/**
 * 🎬 ค่ากลางสถานีแพ็ค — /api/packing/config   (lib/packing-config · สเปก 6 ธ.ค. ข้อ 4.2)
 * GET (packing.pack)   → { config, can_manage } ความยาวคลิป (นาที) + เพดานเวลาต่อออเดอร์ (ใช้ร่วมทุกโต๊ะ)
 * PUT (packing.manage) { clipMin?, capMin? } → บันทึก ui_config + audit "packing.clip_config" (changes: auditDiff)
 *   ย้อนกลับ = PUT ค่าเดิม (หน้าตั้งค่ามีปุ่มย้อนในแจ้งผล)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { cleanPackClipConfig, PACK_CLIP_CONFIG_KEY } from "@/lib/packing-config";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
type Admin = ReturnType<typeof supabaseAdmin>;

async function loadConfig(admin: Admin) {
  const { data } = await admin.from("ui_config").select("value").eq("key", PACK_CLIP_CONFIG_KEY).maybeSingle();
  return cleanPackClipConfig((data as { value?: unknown } | null)?.value);
}

async function whoAmI(request: Request, admin: Admin): Promise<{ id: string | null; name: string | null }> {
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user) return { id: null, name: null };
    const { data } = await admin.from("user_profiles").select("display_name, username, email").eq("id", user.id).maybeSingle();
    const p = data as { display_name?: string; username?: string; email?: string } | null;
    return { id: user.id, name: p?.display_name || p?.username || p?.email || user.email || null };
  } catch { return { id: null, name: null }; }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.pack"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const [config, canManage] = await Promise.all([loadConfig(admin), apiCan(request, "packing.manage")]);
  return NextResponse.json({ config, can_manage: canManage, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "packing.manage"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const old = await loadConfig(admin);
  const next = cleanPackClipConfig({ ...old, ...body });
  const changes = auditDiff(old, next);
  if (!changes.length) return NextResponse.json({ ok: true, config: next, unchanged: true, error: null });
  const { error } = await admin.from("ui_config").upsert({ key: PACK_CLIP_CONFIG_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: t("บันทึกค่าตั้งไม่สำเร็จ ลองใหม่", "Couldn't save settings — try again") }, { status: 500 });
  const me = await whoAmI(request, admin);
  await writeAudit(admin, { action: "packing.clip_config", entityType: "ui_config", entityId: PACK_CLIP_CONFIG_KEY, actorId: me.id, actorName: me.name, metadata: { changes } });
  return NextResponse.json({ ok: true, config: next, error: null });
}
