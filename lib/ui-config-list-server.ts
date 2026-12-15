// ============================================================
// 🗂 รายการตั้งค่าที่ทั้งทีมใช้ร่วม เก็บใน ui_config { items: [...] } — ตัวช่วยฝั่งเซิร์ฟเวอร์
//   ใช้กับ: ชุดประเภท+ช่องทาง (content_plan_presets) · ประเภทงาน (content_job_types)
//   POST action: save (เพิ่ม/แก้) · remove / restore (ลบแบบเก็บไว้ก่อน / กู้คืน) · reorder (ลากเรียง)
//   ทุกการเปลี่ยนเขียน audit (changes: auditDiff) · ชื่อซ้ำ (ที่ยังไม่ลบ) บันทึกไม่ได้
// ============================================================
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export type UiListItem = { id: string; name: string; sort_order: number; deleted_at?: string | null; updated_at?: string | null; updated_by?: string | null };

export type UiConfigListCfg<T extends UiListItem> = {
  key: string;
  entityType: string;
  /** คำเรียกในข้อความ error เช่น "ชุด" / "ประเภทงาน" */
  noun: string;
  normalize: (raw: unknown) => T[];
  clean: (raw: unknown) => T | null;
  newId: (input: Record<string, unknown>) => string;
  /** ตรวจเพิ่ม (คืนข้อความ error หรือ null) */
  validate?: (item: T) => string | null;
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
  const action = String(body.action ?? "");
  const before = await loadUiConfigList(cfg);
  const now = new Date().toISOString();
  let by: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); by = user?.email ?? null; } catch { /* ไม่มีตัวตน */ }
  let next = before.map((p) => ({ ...p }));
  let target: T | null = null, old: T | null = null;

  if (action === "save") {
    const input = (body[itemField] && typeof body[itemField] === "object" ? body[itemField] : {}) as Record<string, unknown>;
    const id = String(input.id ?? "").trim() || cfg.newId(input);
    old = before.find((p) => p.id === id) ?? null;
    const clean = cfg.clean({ ...input, id, sort_order: old?.sort_order ?? (before.length ? Math.max(...before.map((p) => p.sort_order)) + 1 : 0), deleted_at: old?.deleted_at ?? null });
    if (!clean) return NextResponse.json({ error: `ใส่ชื่อ${cfg.noun}ก่อน` }, { status: 400 });
    const vErr = cfg.validate?.(clean);
    if (vErr) return NextResponse.json({ error: vErr }, { status: 400 });
    if (before.some((p) => p.id !== id && !p.deleted_at && p.name.trim().toLowerCase() === clean.name.toLowerCase()))
      return NextResponse.json({ error: `มี${cfg.noun}ชื่อ "${clean.name}" แล้ว` }, { status: 400 });
    target = { ...clean, updated_at: now, updated_by: by };
    next = old ? next.map((p) => (p.id === id ? target! : p)) : [...next, target];
  } else if (action === "remove" || action === "restore") {
    old = before.find((p) => p.id === body.id) ?? null;
    if (!old) return NextResponse.json({ error: `ไม่พบ${cfg.noun}นี้` }, { status: 404 });
    target = { ...old, deleted_at: action === "remove" ? now : null, updated_at: now, updated_by: by };
    next = next.map((p) => (p.id === old!.id ? target! : p));
  } else if (action === "reorder") {
    const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
    if (!ids.length) return NextResponse.json({ error: "ต้องส่งลำดับมา" }, { status: 400 });
    const rank = new Map(ids.map((id, i) => [id, i]));
    next = next.map((p) => ({ ...p, sort_order: rank.has(p.id) ? rank.get(p.id)! : ids.length + p.sort_order })).sort((a, b) => a.sort_order - b.sort_order).map((p, i) => ({ ...p, sort_order: i }));
  } else {
    return NextResponse.json({ error: "action ต้องเป็น save / remove / restore / reorder" }, { status: 400 });
  }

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
