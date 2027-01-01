/**
 * พักแจ้งเตือน LINE รายกลุ่ม (สวิตช์ใน ตั้งค่าครีเอทีฟ › LINE และ ศูนย์ LINE)
 * GET  → { groups: [{ id, slots, main, can, pause }] }
 * POST { set: { "<group id>": { until: ISO | null } | null } }  null = เปิดกลับ · ใช้ทั้งปิด/เปิด/ย้อนกลับ
 * สิทธิ์: แอดมิน (admin.users) ทุกกลุ่ม · ผู้ตั้งค่าครีเอทีฟ เฉพาะกลุ่มของงานครีเอทีฟ (ที่เหลือดูได้อย่างเดียว)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { TASKS_SETTINGS_PERM } from "@/lib/creative-perms";
import { loadLineConfig } from "@/lib/line-send";
import { creativeOwnsGroup, lineGroupRows } from "@/lib/line-group-pause";
import { loadGroupPauses, saveGroupPauses } from "@/lib/line-group-pause-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_MS = 31 * 86400_000;
const err = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const isAdmin = await apiCan(request, "admin.users");
  if (!isAdmin) { const denied = await guardApi(request, TASKS_SETTINGS_PERM); if (denied) return denied; }
  const admin = supabaseAdmin();
  try {
    const [cfg, pauses] = await Promise.all([loadLineConfig(admin), loadGroupPauses(admin)]);
    return NextResponse.json({
      groups: lineGroupRows(cfg.groups, cfg.group_id).map((r) => ({ ...r, can: isAdmin || creativeOwnsGroup(r), pause: pauses[r.id] ?? null })),
      error: null,
    });
  } catch { return err("อ่านสวิตช์กลุ่ม LINE ไม่สำเร็จ ลองใหม่อีกครั้ง", 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const isAdmin = await apiCan(request, "admin.users");
  if (!isAdmin) { const denied = await guardApi(request, TASKS_SETTINGS_PERM); if (denied) return denied; }
  const body = (await request.json().catch(() => null)) as { set?: Record<string, { until?: unknown } | null> } | null;
  const entries = body?.set && typeof body.set === "object" && !Array.isArray(body.set) ? Object.entries(body.set) : [];
  if (!entries.length) return err("ต้องระบุกลุ่มที่จะเปิด/ปิด", 400);

  const admin = supabaseAdmin();
  const [cfg, before] = await Promise.all([loadLineConfig(admin), loadGroupPauses(admin).catch(() => null)]);
  if (!before) return err("อ่านสวิตช์เดิมไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  const rows = new Map(lineGroupRows(cfg.groups, cfg.group_id).map((r) => [r.id, r]));
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();

  const now = Date.now(), after = { ...before };
  for (const [id, v] of entries) {
    const row = rows.get(id);
    if (!row) return err("ไม่พบกลุ่มนี้แล้ว กดรีเฟรชแล้วลองใหม่", 400);
    if (!isAdmin && !creativeOwnsGroup(row)) return err("กลุ่มนี้ใช้กับระบบอื่นด้วย ให้แอดมินเป็นคนเปิด/ปิด", 403);
    if (v === null) { delete after[id]; continue; }
    const until = v?.until ?? null;
    if (until !== null) {
      const ms = typeof until === "string" ? Date.parse(until) : NaN;
      if (!Number.isFinite(ms) || ms > now + MAX_MS) return err("เวลาเปิดกลับไม่ถูกต้อง", 400);
      if (ms <= now) { delete after[id]; continue; }
    }
    after[id] = { until: until === null ? null : new Date(until as string).toISOString(), at: new Date(now).toISOString(), by: user?.email ?? null };
  }
  if (await saveGroupPauses(admin, after)) return err("บันทึกสวิตช์ไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  const say = (p?: { until: string | null }) => (p ? (p.until ? `ปิดถึง ${p.until}` : "ปิดจนกว่าจะเปิดเอง") : "เปิด");
  await writeAuditFor(request, admin, {
    action: "update", entityType: "line_group_pause", entityId: null,
    metadata: { changes: entries.map(([id]) => ({ field: id, label: [...(rows.get(id)?.slots ?? []), ...(rows.get(id)?.main ? ["main"] : [])].join(", "), old: say(before[id]), new: say(after[id]) })).filter((c) => c.old !== c.new) },
  });
  return NextResponse.json({ ok: true, error: null });
}
