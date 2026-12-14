/**
 * ชุดแต่งรูปของทีม — ของกลาง lib/photo-fx-team · เก็บ ui_config "photo_fx_team_presets"
 * GET  → { items, trash, canEdit } (ล็อกอินแล้วอ่านได้ทุกคน — ข้อมูลเป็นแค่ค่าแต่งรูป)
 * POST { op, ... } → add / edit / remove (ถังขยะ) / restore / purge (ลบถาวร) / reorder
 *   สิทธิ์ = TASKS_SETTINGS_PERM "แก้เทมเพลตงาน" (หัวหน้า + แอดมิน) · ทุกคำสั่งจดประวัติ (audit_logs · แก้ = changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { TASKS_SETTINGS_PERM } from "@/lib/creative-perms";
import { TEAM_PRESETS_KEY, activeTeam, applyTeamOp, cleanTeamPresets, trashTeam, type TeamOp, type TeamPreset } from "@/lib/photo-fx-team";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;

async function readAll(admin: Admin): Promise<TeamPreset[]> {
  const { data, error } = await admin.from("ui_config").select("value").eq("key", TEAM_PRESETS_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  return cleanTeamPresets((data as { value?: unknown } | null)?.value ?? null);
}

async function whoAmI(request: Request): Promise<{ id: string | null; name: string } | null> {
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    return user ? { id: user.id, name: user.email ?? user.id } : null;
  } catch { return null; }
}

const shape = (all: TeamPreset[], canEdit: boolean) => ({ items: activeTeam(all), trash: canEdit ? trashTeam(all) : [], canEdit, error: null });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const me = await whoAmI(request);
  if (!me) return NextResponse.json({ items: [], trash: [], canEdit: false, error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  try {
    const admin = supabaseAdmin();
    const [all, canEdit] = await Promise.all([readAll(admin), apiCan(request, TASKS_SETTINGS_PERM)]);
    return NextResponse.json(shape(all, canEdit));
  } catch {
    return NextResponse.json({ items: [], trash: [], canEdit: false, error: "โหลดชุดของทีมไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

const ACTION: Record<TeamOp["op"], string> = {
  add: "photo_fx_team_preset_create", edit: "photo_fx_team_preset_update", remove: "photo_fx_team_preset_delete",
  restore: "photo_fx_team_preset_restore", purge: "photo_fx_team_preset_purge", reorder: "photo_fx_team_preset_reorder",
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, TASKS_SETTINGS_PERM); if (denied) return denied;
  let body: TeamOp;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  if (!body || !(body.op in ACTION)) return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
  const me = await whoAmI(request);
  const admin = supabaseAdmin();
  let all: TeamPreset[];
  try { all = await readAll(admin); } catch { return NextResponse.json({ error: "โหลดชุดของทีมไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 }); }

  const res = applyTeamOp(all, body, me?.name ?? "", new Date().toISOString(), () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  const { error } = await admin.from("ui_config").upsert(
    { key: TEAM_PRESETS_KEY, value: { items: res.items }, updated_at: new Date().toISOString() },
    { onConflict: "key" },
  );
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });

  const target = res.after ?? res.before;
  const pick = (p?: TeamPreset) => (p ? { name: p.name, name_en: p.name_en ?? null, look: p.look } : null);
  await writeAudit(admin, {
    action: ACTION[body.op], entityType: "photo_fx_team_presets", entityId: null, actorId: me?.id ?? null, actorName: me?.name ?? null,
    metadata: {
      preset_id: target?.id ?? null, preset_name: target?.name ?? null,
      ...(body.op === "edit" && res.before && res.after ? { changes: auditDiff(pick(res.before), pick(res.after) as Record<string, unknown>) } : {}),
      ...(body.op === "reorder" ? { order: activeTeam(res.items).map((p) => p.name) } : {}),
    },
  });
  return NextResponse.json(shape(res.items, true));
}
