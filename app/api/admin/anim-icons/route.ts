/**
 * 🎞️ คลังไอคอนขยับที่อัปโหลดเอง (ตาราง erp_anim_icons · lib/anim-icons · หน้า /admin/icons แท็บ "คลังไอคอนขยับ")
 *
 * GET    /api/admin/anim-icons                 → ทุกไอคอน (รวมในถังขยะ) · ต้องล็อกอิน
 * POST   /api/admin/anim-icons {name,name_en,category,kind,tint, r2_key+asset_id+size_bytes | svg_markup}
 *          → เพิ่ม · สิทธิ์ files.upload (คนที่อัปโหลดไฟล์ได้อยู่แล้ว — เพิ่มจากตัวเลือกไอคอนได้)
 *          ไฟล์ lottie/webp/gif/apng อัปผ่าน /api/admin/upload (folder anim-icons · ลงคลังไฟล์กลาง) ก่อน แล้วส่ง r2_key มา
 *          svg = ส่งโค้ดมา · ตรวจด้วย checkSvgMarkup อีกรอบที่นี่ (ไม่เชื่อหน้าจอ)
 * PATCH  /api/admin/anim-icons {id, name?, name_en?, category?, tint?, sort?, kind?+r2_key?/svg_markup? (เปลี่ยนไฟล์), restore?}
 *          → แก้/เปลี่ยนไฟล์/กู้คืนจากถังขยะ · สิทธิ์ admin.users หรือคนที่สร้างไอคอนนั้น
 * DELETE /api/admin/anim-icons?id=…            → ย้ายเข้าถังขยะ (ไม่ลบถาวร · ที่ที่ใช้อยู่ยังวาดได้) · สิทธิ์เดียวกับ PATCH
 * ทุกการเปลี่ยนลง audit_logs (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { ANIM_FOLDER, checkSvgMarkup, cleanAnimCategory, isAnimIconKind, newAnimCode, type AnimIconKind } from "@/lib/anim-icons";
import { ANIM_ICON_COLS } from "@/lib/anim-icons-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const R2_RE = /^[\w\-./]{1,200}$/;
const EXT_OK: Record<Exclude<AnimIconKind, "svg">, RegExp> = { lottie: /\.json$/i, webp: /\.webp$/i, gif: /\.gif$/i, apng: /\.(png|apng)$/i };

async function whoami(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  return user;
}

/** ช่องชื่อ/หมวด/สี ที่ส่งมา → ค่าที่เก็บได้ (ไม่ส่ง = ไม่แตะ) */
function cleanMeta(b: Record<string, unknown>): { patch: Record<string, unknown>; error?: string } {
  const patch: Record<string, unknown> = {};
  if ("name" in b) {
    const n = String(b.name ?? "").trim().slice(0, 80);
    if (!n) return { patch, error: "ใส่ชื่อไอคอน (ภาษาไทย) ก่อน" };
    patch.name = n;
  }
  if ("name_en" in b) patch.name_en = String(b.name_en ?? "").trim().slice(0, 80) || null;
  if ("category" in b) patch.category = cleanAnimCategory(b.category);
  if ("tint" in b) patch.tint = b.tint === true;
  if ("sort" in b && Number.isFinite(Number(b.sort))) patch.sort = Math.max(-100000, Math.min(100000, Math.round(Number(b.sort))));
  return { patch };
}

/** ไฟล์ที่ส่งมา (เพิ่มใหม่/เปลี่ยนไฟล์) → ช่องที่เก็บ */
function cleanFile(b: Record<string, unknown>): { file?: Record<string, unknown>; error?: string } {
  if (!isAnimIconKind(b.kind)) return { error: "ชนิดไฟล์ไม่รองรับ (ใช้ Lottie / SVG / WebP / GIF / APNG)" };
  if (b.kind === "svg") {
    const c = checkSvgMarkup(String(b.svg_markup ?? ""));
    if (!c.ok) return { error: c.error };
    return { file: { kind: "svg", svg_markup: c.svg, r2_key: null, asset_id: null, size_bytes: new TextEncoder().encode(c.svg).length, tint: false } };
  }
  const key = String(b.r2_key ?? "");
  if (!R2_RE.test(key) || key.includes("..") || !key.startsWith(`${ANIM_FOLDER}/`) || !EXT_OK[b.kind].test(key))
    return { error: "ที่อยู่ไฟล์ไม่ถูกต้อง — อัปโหลดไฟล์ใหม่อีกครั้ง" };
  const asset = typeof b.asset_id === "string" && UUID_RE.test(b.asset_id) ? b.asset_id : null;
  const size = Number.isFinite(Number(b.size_bytes)) ? Math.max(0, Math.round(Number(b.size_bytes))) : null;
  return { file: { kind: b.kind, r2_key: key, svg_markup: null, asset_id: asset, size_bytes: size, ...(b.kind === "lottie" ? {} : { tint: false }) } };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!(await whoami(request))) return NextResponse.json({ data: [], error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const { data, error } = await supabaseAdmin().from("erp_anim_icons").select(ANIM_ICON_COLS).order("sort").order("created_at", { ascending: false }).limit(2000);
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });
  return NextResponse.json({ data, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const user = await whoami(request);
  if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  if (!(await apiCan(request, "files.upload"))) return NextResponse.json({ error: "ไม่มีสิทธิ์อัปโหลดไฟล์ (files.upload)" }, { status: 403 });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const meta = cleanMeta({ category: "other", tint: false, ...b, name: b.name ?? "" });
  if (meta.error) return NextResponse.json({ error: meta.error }, { status: 400 });
  const f = cleanFile(b);
  if (f.error) return NextResponse.json({ error: f.error }, { status: 400 });

  const admin = supabaseAdmin();
  const row = { ...meta.patch, ...f.file, code: newAnimCode(), created_by: user.id, created_by_name: (typeof b.actor === "string" && b.actor.slice(0, 80)) || user.email || null };
  const { data, error } = await admin.from("erp_anim_icons").insert(row).select(ANIM_ICON_COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAudit(admin, {
    action: "create", entityType: "erp_anim_icons", entityId: data.id as string,
    actorId: user.id, actorName: row.created_by_name,
    metadata: { code: data.code, name: data.name, kind: data.kind, record_label: data.name },
  });
  return NextResponse.json({ data, error: null });
}

/** อ่านแถว + เช็กสิทธิ์แก้ (admin.users หรือคนสร้าง) */
async function loadEditable(request: NextRequest, id: string) {
  const user = await whoami(request);
  if (!user) return { res: NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 }) };
  if (!UUID_RE.test(id)) return { res: NextResponse.json({ error: "ไม่พบไอคอน" }, { status: 400 }) };
  const admin = supabaseAdmin();
  const { data: before } = await admin.from("erp_anim_icons").select(ANIM_ICON_COLS).eq("id", id).maybeSingle();
  if (!before) return { res: NextResponse.json({ error: "ไม่พบไอคอน" }, { status: 404 }) };
  if (before.created_by !== user.id && !(await apiCan(request, "admin.users")))
    return { res: NextResponse.json({ error: "แก้ได้เฉพาะคนที่เพิ่มไอคอนนี้ หรือผู้ดูแลไอคอน (admin.users)" }, { status: 403 }) };
  return { res: null, user, admin, before: before as Record<string, unknown> };
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const ctx = await loadEditable(request, String(b.id ?? ""));
  if (ctx.res) return ctx.res;
  const { user, admin, before } = ctx;

  const meta = cleanMeta(b);
  if (meta.error) return NextResponse.json({ error: meta.error }, { status: 400 });
  let patch: Record<string, unknown> = { ...meta.patch };
  if ("kind" in b) {   // เปลี่ยนไฟล์
    const f = cleanFile(b);
    if (f.error) return NextResponse.json({ error: f.error }, { status: 400 });
    patch = { ...patch, ...f.file };
  }
  if (patch.tint === true && (patch.kind ?? before.kind) !== "lottie") patch.tint = false;   // เปลี่ยนสีได้เฉพาะ Lottie
  if (b.restore === true) patch.deleted_at = null;
  if (!Object.keys(patch).length) return NextResponse.json({ error: "ไม่มีอะไรเปลี่ยน" }, { status: 400 });
  patch.updated_at = new Date().toISOString();

  const { data, error } = await admin.from("erp_anim_icons").update(patch).eq("id", before.id as string).select(ANIM_ICON_COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAudit(admin, {
    action: b.restore === true ? "restore" : "update", entityType: "erp_anim_icons", entityId: data.id as string,
    actorId: user.id, actorName: (typeof b.actor === "string" && b.actor.slice(0, 80)) || user.email || null,
    metadata: { code: data.code, record_label: data.name, changes: auditDiff(before, patch, { secret: [] }) },
  });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const ctx = await loadEditable(request, id);
  if (ctx.res) return ctx.res;
  const { user, admin, before } = ctx;
  if (before.deleted_at) return NextResponse.json({ data: before, error: null });
  const deleted_at = new Date().toISOString();
  const { data, error } = await admin.from("erp_anim_icons").update({ deleted_at, updated_at: deleted_at }).eq("id", id).select(ANIM_ICON_COLS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAudit(admin, {
    action: "delete", entityType: "erp_anim_icons", entityId: id,
    actorId: user.id, actorName: user.email ?? null,
    metadata: { code: before.code, record_label: before.name, soft: true, changes: auditDiff(before, { deleted_at }) },
  });
  return NextResponse.json({ data, error: null });
}
