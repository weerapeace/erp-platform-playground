// ============================================================
// 🗂 รายการตั้งค่าที่ทั้งทีมใช้ร่วม เก็บใน ui_config { items: [...] } — ตัวช่วยฝั่งเซิร์ฟเวอร์
//   ใช้กับ: ชุดประเภท+ช่องทาง (content_plan_presets) · ประเภทงาน (content_job_types) · ประเภทชิ้นงาน + สูตรของแผน Mass
//   กติกาเปลี่ยนรายการ = lib/ui-config-list (pure · โหมดทดลองใช้ตัวเดียวกัน)
//   POST action: save (เพิ่ม/แก้) · remove / restore (ลบแบบเก็บไว้ก่อน / กู้คืน) · reorder (ลากเรียง)
//   ทุกการเปลี่ยนเขียน audit (changes: auditDiff) · ชื่อซ้ำ (ที่ยังไม่ลบ) บันทึกไม่ได้
// ============================================================
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { applyUiListAction, type UiListItem, type UiListRules } from "@/lib/ui-config-list";

export type { UiListItem };

export type UiConfigListCfg<T extends UiListItem> = UiListRules<T> & {
  key: string;
  entityType: string;
  normalize: (raw: unknown) => T[];
  /** ค่าที่ใช้เทียบใน audit */
  strip: (item: T) => Record<string, unknown>;
};

export async function loadUiConfigList<T extends UiListItem>(cfg: UiConfigListCfg<T>): Promise<T[]> {
  const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", cfg.key).maybeSingle();
  return cfg.normalize((data as { value?: unknown } | null)?.value ?? null);
}

export async function postUiConfigList<T extends UiListItem>(request: NextRequest, cfg: UiConfigListCfg<T>, itemField: string): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const before = await loadUiConfigList(cfg);
  const now = new Date().toISOString();
  let by: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); by = user?.email ?? null; } catch { /* ไม่มีตัวตน */ }
  const r = applyUiListAction(before, body, itemField, cfg, now, by);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  const { next, old, target, action } = r;

  const admin = supabaseAdmin();
  const { error } = await admin.from("ui_config").upsert({ key: cfg.key, value: { items: next }, updated_at: now }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: `บันทึก${cfg.noun}ไม่สำเร็จ กรุณาลองใหม่` }, { status: 500 });
  const strip = (p: T | null) => (p ? { ...cfg.strip(p), deleted: !!p.deleted_at } : {});
  await writeAuditFor(request, admin, {
    action: action === "remove" ? "delete" : action === "restore" ? "restore" : action === "reorder" ? "reorder" : old ? "update" : "create",
    entityType: cfg.entityType, entityId: null,
    metadata: action === "reorder"
      ? { op: "reorder", order: next.map((p) => p.name) }
      : { op: action, id: target?.id, name: target?.name, changes: auditDiff(strip(old), strip(target)) },
  });
  return NextResponse.json({ data: next, error: null });
}
