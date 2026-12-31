/**
 * 🗃️ ประเภทงานของไฟล์ บนกระดาน flowchart — /api/flowchart/file-kinds (ชุดเดียวใช้ทุกกระดาน)
 *
 * GET → { data: { rev, kinds }, can_edit }  ทุกคนที่ล็อกอินอ่านได้ (มีแค่ชื่อ/ไอคอน ไม่มีข้อมูลลับ)
 * ?set=action = ชุดของกล่อง "งาน" (lib/action-kinds) · ?set=program = ชื่อโปรแกรมที่พิมพ์เอง (lib/flow-programs) · ไม่ส่ง = ประเภทไฟล์
 * PUT { base_rev, kinds } → บันทึก (สิทธิ์ assets.manage) + ประวัติ · base_rev ไม่ตรง = มีคนแก้ก่อน → 409 + ชุดล่าสุด
 * เก็บใน ui_config key = FILE_KINDS_KEY (lib/file-kinds) · คู่มือ docs/flowchart-board.md
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { KIND_SETS, isKindSetName, type KindSetName } from "@/lib/action-kinds";
import { FILE_KINDS_MAX, cleanFileKinds, fileKindProblems, readFileKindSet, type FileKind, type FileKindSet } from "@/lib/file-kinds";
import { FILE_SUBS_MAX } from "@/lib/flowchart";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const EDIT_PERM = "assets.manage";

/** ชุดที่ขอ · ชื่อแปลก = null */
function setOf(request: NextRequest): KindSetName | null {
  const v = request.nextUrl.searchParams.get("set") ?? "file";
  return isKindSetName(v) ? v : null;
}
const BAD_SET = () => NextResponse.json({ data: null, error: "ไม่รู้จักชุดรายการนี้" }, { status: 400 });

async function load(admin: ReturnType<typeof supabaseAdmin>, which: KindSetName): Promise<FileKindSet | null> {
  const { data, error } = await admin.from("ui_config").select("value").eq("key", KIND_SETS[which].key).maybeSingle();
  return error ? null : readFileKindSet((data as { value?: unknown } | null)?.value ?? null, KIND_SETS[which].defaults);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const [{ data: { user } }, canEdit] = await Promise.all([supabaseFromRequest(request).auth.getUser(), apiCan(request, EDIT_PERM)]);
  if (!user) return NextResponse.json({ data: null, error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  const which = setOf(request);
  if (!which) return BAD_SET();
  const set = await load(supabaseAdmin(), which);
  if (!set) return NextResponse.json({ data: null, error: "โหลดรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  return NextResponse.json({ data: set, can_edit: canEdit, error: null }, { headers: { "Cache-Control": "no-store" } });
}

/** รายการ → { ชื่อ: สรุป } ให้หน้าประวัติเทียบก่อน/หลังเป็นภาษาคน */
const forAudit = (kinds: FileKind[]) => Object.fromEntries(kinds.map((k) => [k.key,
  [k.name, k.name_en, k.icon, k.exts.join("+"), k.place && `ที่เก็บ ${k.place}`,
    k.subs.length > 0 && `ย่อย: ${k.subs.map((s) => [s.name, s.name_en && `(${s.name_en})`, s.exts.join("+"), s.place && `→ ${s.place}`, s.hidden && "ลบแล้ว"].filter(Boolean).join(" ")).join(" | ")}`, k.hidden && "ลบแล้ว"].filter(Boolean).join(" · ")]));

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  const which = setOf(request);
  if (!which) return BAD_SET();
  const cfg = KIND_SETS[which];
  let b: { base_rev?: unknown; kinds?: unknown };
  try { b = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  if (!Array.isArray(b.kinds) || b.kinds.length > FILE_KINDS_MAX) return NextResponse.json({ error: `มีได้ไม่เกิน ${FILE_KINDS_MAX} รายการ (นับที่อยู่ในถังขยะด้วย)` }, { status: 400 });
  const kinds = cleanFileKinds(b.kinds, cfg.defaults);
  if (kinds.length !== b.kinds.length) return NextResponse.json({ error: "มีรายการที่ยังไม่ได้ใส่ชื่อ" }, { status: 400 });
  if (kinds.some((k, i) => { const sent = (b.kinds as { subs?: unknown }[])[i]?.subs; return Array.isArray(sent) && sent.length !== k.subs.length; }))
    return NextResponse.json({ error: `ประเภทย่อยต้องมีชื่อ และมีได้ไม่เกิน ${FILE_SUBS_MAX} ตัวต่อประเภท` }, { status: 400 });
  if (which !== "program" && !kinds.some((k) => !k.hidden)) return NextResponse.json({ error: "ต้องเหลืออย่างน้อย 1 รายการ" }, { status: 400 });
  if (Object.keys(fileKindProblems(kinds)).length) return NextResponse.json({ error: "มีชื่อซ้ำกัน" }, { status: 400 });

  const admin = supabaseAdmin();
  const prev = await load(admin, which);
  if (!prev) return NextResponse.json({ error: "อ่านค่าเดิมไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  if (Number(b.base_rev ?? 0) !== prev.rev) return NextResponse.json({ error: "มีคนแก้รายการนี้ก่อนหน้านี้ — โหลดชุดล่าสุดให้แล้ว กรุณาแก้อีกครั้ง", data: prev }, { status: 409 });

  const next: FileKindSet = { rev: prev.rev + 1, kinds };
  const { error } = await admin.from("ui_config").upsert({ key: cfg.key, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });

  const before = { ...forAudit(prev.kinds), order: prev.kinds.map((k) => k.name).join(" › ") };
  const after = { ...Object.fromEntries(prev.kinds.map((k) => [k.key, null])), ...forAudit(kinds), order: kinds.map((k) => k.name).join(" › ") };
  await writeAuditFor(request, admin, { action: cfg.audit, entityType: "ui_config", metadata: { key: cfg.key, changes: auditDiff(before, after) } });
  return NextResponse.json({ data: next, error: null });
}
