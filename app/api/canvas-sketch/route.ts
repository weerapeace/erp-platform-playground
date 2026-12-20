/**
 * Canvas Sketch API (ของกลาง) — กระดานวาด Excalidraw ผูกกับเอกสารใดก็ได้
 *
 * GET /api/canvas-sketch?entity_type=design_sheet&entity_id=<id> → { scene, preview_url }
 * PUT /api/canvas-sketch { entity_type, entity_id, scene, preview_png_base64? }
 *     → upsert กระดาน + อัปโหลดภาพถ่าย PNG ลง R2 (key ตายตัวต่อเอกสาร — ทับของเก่า ไม่มีไฟล์ขยะ)
 *
 * ใช้โดย: กระดานวาด CanvasSketch (scene Excalidraw) + กระดาน flowchart FlowchartBoard (scene kind="flowchart") — API ไม่สนรูปแบบ scene
 * สิทธิ์: อ่าน products.view / เขียน products.edit (โมดูลอื่นมาใช้แล้วต้องการสิทธิ์ละเอียดกว่านี้ ค่อยเพิ่ม param)
 * audit → audit_logs action=canvas_update
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { r2PutObject, isR2Configured } from "@/lib/r2";
import { FLOW_VIEWS, FLOW_FINANCE_PERM } from "@/lib/flow-map";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// สิทธิ์ของกระดานขึ้นกับชนิดเอกสาร (server เลือกเอง — client ระบุไม่ได้ กันสวมสิทธิ์ข้ามโมดูล)
const PERM: Record<string, { view: string; edit: string }> = {
  design_sheet:     { view: "products.view", edit: "products.edit" },
  creative_board:   { view: "tasks.view",    edit: "tasks.edit" },
  creative_campaign:{ view: "tasks.view",    edit: "tasks.edit" },
  creative_trend:   { view: "tasks.view",    edit: "tasks.edit" },
  // กระดานอ้างอิงของงาน (แท็บ "อ้างอิง" ในลิ้นชักงาน · entity_id = id งาน) — app/tasks/task-reference-board.tsx
  creative_task_ref:{ view: "tasks.view",    edit: "tasks.edit" },
  // กระดานบรีฟของงาน (แท็บ "งาน" ใต้รายละเอียดงาน · entity_id = id งาน) — แยกห้องจากกระดานอ้างอิง
  creative_task_brief:{ view: "tasks.view",  edit: "tasks.edit" },
  // กระดานแผนงานทีม (หน้า /tasks/plan มุมมอง "กระดาน" · entity_id="main" กระดานเดียวทั้งทีม) — สิทธิ์เดียวกับแผนงาน
  team_plan_board:  { view: "tasks.view",    edit: "tasks.edit" },
  // โหมด "ผังระบบ" ของกระดานแผนงาน (entity_id = key แท็บผัง) — ที่วาดเสริม/ตำแหน่งกล่องที่ย้าย แยกจากหน้าแผนผังการทำงาน
  team_plan_flow:   { view: "tasks.view",    edit: "tasks.edit" },
  // ผังวางแผนระบบ (หน้า /tasks/system-map · entity_id = แผนก lib/system-plan) — ผู้ช่วยแก้ผ่าน lib/system-plan-server (เช็ก rev ตัวเดียวกัน)
  system_plan:      { view: "tasks.view",    edit: "tasks.edit" },
  // ที่เก็บ "ก่อนแก้" ของการแก้จากแชต (ย้อนกลับ) — เขียนเฉพาะเซิร์ฟเวอร์ · ห้ามแก้จากหน้าเว็บ
  system_plan_undo: { view: "tasks.view",    edit: "admin.users" },
  // กระดานแคนวาสของบอร์ดจ่ายงาน (1 กระดาน = 1 แผนจ่ายงาน) — ใครดู/แก้สินค้าได้ ก็วาดบนกระดานได้
  // (การย้ายงานเข้าโต๊ะจริง ๆ ยังต้องผ่าน API แผนจ่ายงานที่ขอสิทธิ์ work_board.dispatch อีกชั้น)
  work_board:       { view: "products.view", edit: "products.edit" },
  // กระดานแคนวาสต่อแบรนด์ของ Design Dashboard (entity_id = brand_id / key กลุ่ม) — components/design-dashboard/canvas-view.tsx
  // ลากการ์ดข้ามโซน = เปลี่ยนสถานะผ่าน API ใบงาน (ด่านสิทธิ์ของใบงานอีกชั้น)
  design_brand_canvas: { view: "products.view", edit: "products.edit" },
  // แผนผังการเก็บไฟล์ (หน้า /master/storage-plan · entity_id="main") — ดูได้ตามสิทธิ์คลังไฟล์ · แก้ได้เฉพาะคนจัดการคลัง
  // storage_plan_flow = ตัวปัจจุบัน (กระดาน flowchart กลาง FlowchartBoard · scene.kind="flowchart")
  // storage_plan = รุ่นแรก (Excalidraw) ใช้ได้ครึ่งวัน มีแค่แม่แบบที่วางอัตโนมัติ — เก็บสิทธิ์ไว้ให้ข้อมูลเดิมยังเปิดอ่านได้
  storage_plan_flow:{ view: "assets.view",   edit: "assets.manage" },
  storage_plan:     { view: "assets.view",   edit: "assets.manage" },
  // ที่วาดเสริมบนแผนผังการทำงาน (/master/flow-map · entity_id = key ของแท็บผัง) — ดูได้เท่าคนดูผัง · วาด/ปลดล็อกกล่องได้เฉพาะแอดมิน
  // ผังการเงิน (FlowView.finance) ดูได้เฉพาะ FLOW_FINANCE_PERM — ดู permFor
  flow_map_canvas:  { view: "products.view", edit: "admin.users" },
  // ผังอินเทอร์เน็ต (แอปงานอื่นๆ /misc/network-map · entity_id="main") — lib/network-map.ts · docs/network-map.md
  network_map:      { view: "network_map.view", edit: "network_map.edit" },
};
const FINANCE_VIEW_KEYS = new Set(FLOW_VIEWS.filter((v) => v.finance).map((v) => v.key));
const permFor = (entityType: string, entityId = "") => {
  if (entityType === "flow_map_canvas" && FINANCE_VIEW_KEYS.has(entityId)) return { view: FLOW_FINANCE_PERM, edit: "admin.users" };
  return PERM[entityType] ?? { view: "products.view", edit: "products.edit" };
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const entityType = (searchParams.get("entity_type") ?? "").trim();
  const entityId   = (searchParams.get("entity_id") ?? "").trim();
  if (!entityType || !entityId) return NextResponse.json({ data: null, error: "ต้องส่ง entity_type และ entity_id" }, { status: 400 });
  const denied = await guardApi(request, permFor(entityType, entityId).view); if (denied) return denied;
  // ตรวจสิทธิ์แก้ด้วย (cache แล้ว = ถูก) → client เอาไปทำ read-only ถ้าแก้ไม่ได้ (กันวาดแล้วเซฟไม่ได้)
  const canEdit = (await guardApi(request, permFor(entityType, entityId).edit)) === null;

  const { data } = await supabaseAdmin().from("erp_canvas_sketches")
    .select("scene, preview_r2_key, updated_at, rev")
    .eq("entity_type", entityType).eq("entity_id", entityId).maybeSingle();
  return NextResponse.json({
    data: data ? {
      scene: data.scene ?? null,
      preview_url: data.preview_r2_key ? `/api/r2-image?key=${encodeURIComponent(data.preview_r2_key)}` : null,
      updated_at: data.updated_at, rev: (data.rev as number) ?? 0, can_edit: canEdit,
    } : { scene: null, preview_url: null, rev: 0, can_edit: canEdit },
    error: null,
  });
}

type PutBody = {
  entity_type?: string; entity_id?: string;
  scene?: Record<string, unknown> | null;
  preview_png_base64?: string | null;
  base_rev?: number;   // rev ที่ client โหลดมา — ใช้กันเซฟทับกัน (optimistic lock)
  /** สรุปสิ่งที่เปลี่ยน (ไม่บังคับ) → ลง audit metadata.changes ให้หน้าประวัติอ่านเป็นภาษาคน (เช่น ผังอินเทอร์เน็ต) */
  changes?: unknown;
};

/** รับเฉพาะรูป { field, old, new, label? } ไม่เกิน 60 แถว · ค่ายาวตัดเหลือ 300 ตัวอักษร */
function cleanChanges(v: unknown): { field: string; old: unknown; new: unknown; label?: string }[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const cut = (x: unknown) => (typeof x === "string" && x.length > 300 ? x.slice(0, 300) + "…" : x ?? null);
  const out = v.filter((c) => c && typeof c === "object" && typeof (c as { field?: unknown }).field === "string").slice(0, 60)
    .map((c) => { const r = c as Record<string, unknown>; return { field: String(r.field).slice(0, 120), old: cut(r.old), new: cut(r.new), ...(typeof r.label === "string" ? { label: r.label.slice(0, 120) } : {}) }; });
  return out.length ? out : undefined;
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  let body: PutBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const entityType = (body.entity_type ?? "").trim();
  const entityId   = (body.entity_id ?? "").trim();
  if (!entityType || !entityId) return NextResponse.json({ error: "ต้องส่ง entity_type และ entity_id" }, { status: 400 });
  const denied = await guardApi(request, permFor(entityType, entityId).edit); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();

  // กันกระดานบวมเกิน — วัดจาก content-length ของ request (ไม่ stringify ทั้ง scene ซ้ำ = ประหยัด CPU)
  const sceneSize = Number(request.headers.get("content-length")) || 0;
  if (sceneSize > 10_000_000) {
    return NextResponse.json({ error: "กระดานใหญ่เกิน — ลองลดขนาด/จำนวนรูปที่วางลงกระดาน" }, { status: 400 });
  }

  // ภาพถ่ายกระดาน → R2 key ตายตัวต่อเอกสาร (ทับของเก่าอัตโนมัติ — เปลี่ยนภาพไม่ทิ้งไฟล์ขยะ)
  let previewKey: string | null = null;
  if (body.preview_png_base64 && (await isR2Configured())) {
    try {
      previewKey = `canvas-sketch/${entityType}/${entityId}.png`;
      await r2PutObject(previewKey, Buffer.from(body.preview_png_base64, "base64"), "image/png");
    } catch (e) {
      console.error("[canvas-sketch] preview upload failed:", e);
      previewKey = null;   // บันทึก scene ต่อได้ แค่ไม่มีภาพถ่าย
    }
  }

  const admin = supabaseAdmin();
  const baseRev = Number.isFinite(body.base_rev) ? Number(body.base_rev) : 0;
  const patch: Record<string, unknown> = {
    scene: body.scene ?? null, updated_by: user?.id ?? null, updated_at: new Date().toISOString(), rev: baseRev + 1,
  };
  if (previewKey) patch.preview_r2_key = previewKey;

  // เซฟแบบเช็คเวอร์ชัน: อัปเดตเฉพาะเมื่อ rev ใน DB == base_rev ที่ client โหลดมา (กันทับงานคนอื่น)
  const { data: updated } = await admin.from("erp_canvas_sketches").update(patch)
    .eq("entity_type", entityType).eq("entity_id", entityId).eq("rev", baseRev)
    .select("rev").maybeSingle();

  if (!updated) {
    // ไม่มีแถวถูกอัปเดต → ยังไม่มีกระดาน (สร้างใหม่) หรือ rev ไม่ตรง (มีคนเซฟแทรก)
    const { data: existing } = await admin.from("erp_canvas_sketches")
      .select("rev, scene, preview_r2_key").eq("entity_type", entityType).eq("entity_id", entityId).maybeSingle();
    if (!existing) {
      const { data: ins, error: insErr } = await admin.from("erp_canvas_sketches")
        .insert({ entity_type: entityType, entity_id: entityId, scene: body.scene ?? null, updated_by: user?.id ?? null, preview_r2_key: previewKey, rev: 1 })
        .select("rev").single();
      if (insErr) {
        // ชนกันตอนสร้างพร้อมกัน → ถือเป็น conflict ให้ client รวมงาน
        const { data: cur } = await admin.from("erp_canvas_sketches").select("rev, scene, preview_r2_key").eq("entity_type", entityType).eq("entity_id", entityId).maybeSingle();
        return NextResponse.json({ conflict: true, rev: (cur?.rev as number) ?? 0, scene: cur?.scene ?? null, error: null });
      }
      await writeAudit(admin, { action: "canvas_update", entityType, entityId, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { size: sceneSize, has_preview: !!previewKey, rev: 1, ...(cleanChanges(body.changes) ? { changes: cleanChanges(body.changes) } : {}) } });
      return NextResponse.json({ ok: true, rev: ins.rev, preview_key: previewKey, error: null });
    }
    // มีคนเซฟแทรก → ส่งของล่าสุดกลับให้ client รวมงานเอง (ไม่ทับ)
    return NextResponse.json({ conflict: true, rev: (existing.rev as number) ?? 0, scene: existing.scene ?? null, error: null });
  }

  await writeAudit(admin, {
    action: "canvas_update", entityType, entityId,
    actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { size: sceneSize, has_preview: !!previewKey, rev: updated.rev, ...(cleanChanges(body.changes) ? { changes: cleanChanges(body.changes) } : {}) },
  });
  return NextResponse.json({ ok: true, rev: updated.rev, preview_key: previewKey, error: null });
}
