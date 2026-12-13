/**
 * ➡️ /api/flow-map/steps — กฎแจ้งเตือนของ "เส้นทางงาน" (แดชบอร์ดผลิต) ในกระดานกลาง erp_canvas_sketches (flow_map_canvas/steps)
 * GET → { scene, rev, can_edit, runs: { [ruleId]: { n, last } } }   สิทธิ์ดู products.view (เท่าคนดูแผนผัง/แดชบอร์ดผลิต)
 * PUT { scene, base_rev } → เซฟทั้งก้อนแบบเช็กเวอร์ชัน (rev ไม่ตรง = { conflict, scene, rev } ไม่ทับ)   สิทธิ์ admin.users เท่านั้น
 *     audit flow_steps.update + changes (สรุปเพิ่ม/ลบ/แก้/ย้อนของกฎ)
 *     กฎสถานะต่อกัน (scene.chains · หน้า /master/automation): เจ้าของกฎ (owner) ตั้งที่นี่เท่านั้น — กฎใหม่/แก้เงื่อนไข = คนกดบันทึก · กฎที่อาจวนกัน = หน้าจอเตือนก่อนบันทึก (ตอนทำงานมีตัวกันความลึก)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { cleanFlowSteps, flowStepsDiff } from "@/lib/flow-steps";
import { loadFlowSteps, saveFlowSteps, ruleRuns } from "@/lib/flow-steps-server";
import { syncEventWatch } from "@/lib/doc-events-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VIEW = "products.view", EDIT = "admin.users";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, VIEW); if (denied) return denied;
  const canEdit = (await guardApi(request, EDIT)) === null;
  const admin = supabaseAdmin();
  try {
    const [v, runs] = await Promise.all([loadFlowSteps(admin), ruleRuns(admin).catch(() => ({}))]);
    return NextResponse.json({ data: { scene: v.scene, rev: v.rev, can_edit: canEdit, runs }, error: null });
  } catch (e) {
    console.error("[flow-map/steps GET]", e);
    return NextResponse.json({ data: null, error: "โหลดกฎเส้นทางงานไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT); if (denied) return denied;
  if ((Number(request.headers.get("content-length")) || 0) > 1_000_000) return NextResponse.json({ error: "ข้อมูลใหญ่เกิน" }, { status: 400 });
  let body: { scene?: unknown; base_rev?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const cur = await loadFlowSteps(admin).catch(() => null);
  if (!cur) return NextResponse.json({ error: "อ่านข้อมูลเดิมไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const next = cleanFlowSteps(body.scene);
  // หน้าจอรุ่นเก่า (ยังไม่รู้จัก chains) ส่งมาไม่มีช่องนี้ = เก็บกฎสถานะต่อกันเดิมไว้ ไม่ลบทิ้ง
  if (!body.scene || typeof body.scene !== "object" || !("chains" in (body.scene as object))) next.chains = cur.scene.chains ?? [];
  // หน้าจอรุ่นเก่า (ยังไม่รู้จักข้อความ "ขั้นนี้คืออะไร") = เก็บของเดิมไว้
  if (!body.scene || typeof body.scene !== "object" || !("about" in (body.scene as object))) { if (cur.scene.about) next.about = cur.scene.about; }
  const baseRev = Number.isFinite(Number(body.base_rev)) ? Number(body.base_rev) : 0;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  // เจ้าของกฎ "ทำให้เลย" = คนที่บันทึกเงื่อนไขล่าสุด (ไม่เชื่อค่าจากหน้าจอ)
  const prevChains = new Map((cur.scene.chains ?? []).map((c) => [c.id, c]));
  const sig = (c: { when: unknown; if: unknown; then: unknown; on: boolean }) => JSON.stringify([c.when, c.if, c.then, c.on]);
  let me: { id: string; name: string } | null = null;
  if (user) {
    const { data: p } = await admin.from("user_profiles").select("display_name, email").eq("id", user.id).maybeSingle();
    me = { id: user.id, name: String(p?.display_name || p?.email || user.email || "—") };
  }
  next.chains = next.chains.map((c) => {
    const prev = prevChains.get(c.id);
    const keep = prev && prev.owner && sig(prev) === sig(c);
    const owner = keep ? prev!.owner : me ?? undefined;
    const { owner: _drop, ...rest } = c; void _drop;
    return owner ? { ...rest, owner } : rest;
  });
  // กฎที่อาจวนกัน: หน้าจอเตือนก่อนบันทึก (chainLoop) · ตอนทำงานมีตัวกันอีกชั้น (ความลึก + ใบเดียวกันไม่ทำซ้ำในรอบ)
  const r = await saveFlowSteps(admin, next, baseRev, user?.id ?? null);
  if (!r.ok) return NextResponse.json({ conflict: true, rev: r.rev, scene: r.scene, error: null });
  await syncEventWatch(admin, next);   // บอกตัวจดในฐานข้อมูลว่าต้องจดเหตุการณ์ชนิดไหน (สร้าง/แก้/ลบ/แนบ/ความเห็น)
  await writeAuditFor(request, admin, {
    action: "flow_steps.update", entityType: "flow_steps", entityId: null,
    metadata: { rev: r.rev, changes: flowStepsDiff(cur.scene, next), rules: next.rules.length, chains: next.chains.length },
  });
  return NextResponse.json({ ok: true, rev: r.rev, scene: next, error: null });
}
