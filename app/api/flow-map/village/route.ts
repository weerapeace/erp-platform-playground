/**
 * 🏡 /api/flow-map/village — ข้อมูลของมุมมองหมู่บ้าน (กฎแจ้งเตือน · บ้านในแผน · ภาพพื้นหลัง) ในกระดานกลาง erp_canvas_sketches (flow_map_canvas/village)
 * GET → { scene, rev, can_edit, runs: { [ruleId]: { n, last } }, art_url: { [r2 key]: url } }   สิทธิ์ดู products.view (เท่าคนดูแผนผัง)
 * PUT { scene, base_rev } → เซฟทั้งก้อนแบบเช็กเวอร์ชัน (rev ไม่ตรง = { conflict, scene, rev } ไม่ทับ)   สิทธิ์ admin.users เท่านั้น
 *     ภาพพื้นหลัง: PUT ห้ามเพิ่ม/ลบรายการภาพ (มาจาก /art เท่านั้น) — เลือกแบบ (art.chosen) / ซ่อน-กู้คืนภาพ (hidden) ได้
 *     audit flow_village.update + changes (สรุปเพิ่ม/ลบ/แก้/ย้อนของกฎและบ้านในแผน)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { cleanVillage, villageDiffSummary } from "@/lib/flow-village";
import { loadVillage, saveVillage, ruleRuns } from "@/lib/flow-village-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VIEW = "products.view", EDIT = "admin.users";
const artUrl = (key: string) => `/api/r2-image?key=${encodeURIComponent(key)}`;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, VIEW); if (denied) return denied;
  const canEdit = (await guardApi(request, EDIT)) === null;
  const admin = supabaseAdmin();
  try {
    const [v, runs] = await Promise.all([loadVillage(admin), ruleRuns(admin).catch(() => ({}))]);
    const art_url = Object.fromEntries(v.scene.art.items.map((a) => [a.key, artUrl(a.key)]));
    return NextResponse.json({ data: { scene: v.scene, rev: v.rev, can_edit: canEdit, runs, art_url }, error: null });
  } catch (e) {
    console.error("[flow-map/village GET]", e);
    return NextResponse.json({ data: null, error: "โหลดข้อมูลหมู่บ้านไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT); if (denied) return denied;
  let body: { scene?: unknown; base_rev?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  if ((Number(request.headers.get("content-length")) || 0) > 1_000_000) return NextResponse.json({ error: "ข้อมูลใหญ่เกิน" }, { status: 400 });
  const admin = supabaseAdmin();
  const cur = await loadVillage(admin).catch(() => null);
  if (!cur) return NextResponse.json({ error: "อ่านข้อมูลเดิมไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const next = cleanVillage(body.scene);
  // ภาพ: รายการภาพมาจาก /art เท่านั้น — PUT เปลี่ยนได้แค่ ซ่อน/กู้คืน (hidden) ไม่เพิ่ม/ไม่ลบรายการ
  const hide = new Map(next.art.items.map((a) => [a.id, !!a.hidden]));
  next.art.items = cur.scene.art.items.map((a) => (hide.has(a.id) ? { ...a, ...(hide.get(a.id) ? { hidden: true } : { hidden: undefined }) } : a))
    .map(({ hidden, ...rest }) => (hidden ? { ...rest, hidden: true } : rest));
  const baseRev = Number.isFinite(Number(body.base_rev)) ? Number(body.base_rev) : 0;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await saveVillage(admin, next, baseRev, user?.id ?? null);
  if (!r.ok) return NextResponse.json({ conflict: true, rev: r.rev, scene: r.scene, error: null });
  await writeAuditFor(request, admin, {
    action: "flow_village.update", entityType: "flow_village", entityId: null,
    metadata: { rev: r.rev, changes: villageDiffSummary(cur.scene, next), rules: next.rules.length, plans: next.plans.length },
  });
  return NextResponse.json({ ok: true, rev: r.rev, scene: next, error: null });
}
