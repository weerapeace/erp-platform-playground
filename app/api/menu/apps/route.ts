/**
 * /api/menu/apps — โมดูลใหญ่ (App groups) สำหรับ tabs บนสุด
 * GET (ทุก user) · POST/PATCH/DELETE (admin.users)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { authCacheHeaders } from "@/lib/auth-cache-headers";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { appVisibleTo } from "@/lib/staff-apps";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type AppGroup = { id?: string; key: string; label: string; label_en?: string | null; icon: string | null; sort_order: number; permission_key: string | null; is_active: boolean; default_href?: string | null; deleted_at?: string | null };

async function requireAdmin(request: NextRequest): Promise<string | null> {
  const { data, error } = await supabaseFromRequest(request).rpc("erp_can", { p_permission: "admin.users" });
  if (error) return error.message;
  if (data !== true) return "ไม่มีสิทธิ์จัดการโมดูลใหญ่ (admin.users)";
  return null;
}

export async function GET(request: NextRequest) {
  const { data, error } = await supabaseFromRequest(request)
    .from("erp_app_groups").select("*").order("sort_order", { ascending: true });
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });
  // ร่างของแอปพนักงานไม่ส่งออกที่นี่ (ดู/แก้ผ่าน /api/staff-apps เท่านั้น)
  let rows = ((data ?? []) as Record<string, unknown>[]).map(({ draft: _d, ...a }) => { void _d; return a; });
  // แอปพนักงาน (lib/staff-apps): ร่าง / ถังขยะ = เห็นเฉพาะแอดมิน · ที่เผยแพร่แล้วเห็นตาม audience
  //   แอปหลักเดิมไม่กระทบ — ถามว่าใครดูอยู่เฉพาะตอนมีแถวที่ต้องกรอง (ไม่เพิ่มงานให้ทุกคำขอ)
  if (rows.some((a) => a.kind === "staff" || a.deleted_at)) {
    const sb = supabaseFromRequest(request);
    const { data: { user } } = await sb.auth.getUser();
    const { data: prof } = user ? await sb.from("user_profiles").select("role").eq("id", user.id).maybeSingle() : { data: null };
    const viewer = user ? { id: user.id, role: (prof as { role?: string } | null)?.role ?? null } : null;
    rows = rows.filter((a) => appVisibleTo(a as Parameters<typeof appVisibleTo>[0], viewer));
  }
  return NextResponse.json({ data: rows, error: null }, { headers: authCacheHeaders(request) });
}

export async function POST(request: NextRequest) {
  const err = await requireAdmin(request);
  if (err) return NextResponse.json({ error: err }, { status: 403 });
  let body: { item?: AppGroup };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!body.item?.key || !body.item?.label) return NextResponse.json({ error: "ต้องมี key + label" }, { status: 400 });
  if (!/^[a-z][a-z0-9_-]{0,30}$/.test(body.item.key)) return NextResponse.json({ error: "key: a-z, 0-9, _ - เริ่มด้วยตัวอักษร" }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("erp_app_groups").insert(body.item).select("*").single();
  if (error) return NextResponse.json({ error: /duplicate|unique/i.test(error.message) ? `มีแอปรหัส “${body.item.key}” อยู่แล้ว` : error.message }, { status: error.code === "23505" ? 409 : 500 });
  // ประวัติ: สร้างแอป (หน้าจัดการเมนู + เพิ่มแอป)
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const row = (data ?? {}) as { id?: string; key?: string; label?: string };
  await writeAudit(supabaseAdmin(), {
    action: "menu_app.create", entityType: "erp_app_groups", entityId: row.id ?? null, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { key: row.key ?? null, label: row.label ?? null, item: body.item },
  });
  return NextResponse.json({ data, error: null });
}

export async function PATCH(request: NextRequest) {
  const err = await requireAdmin(request);
  if (err) return NextResponse.json({ error: err }, { status: 403 });
  let body: { id?: string; patch?: Partial<AppGroup> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!body.id || !body.patch) return NextResponse.json({ error: "ต้องมี id + patch" }, { status: 400 });
  const { id: _d, ...patch } = body.patch as Record<string, unknown>; void _d;
  if ("menu_more_label" in patch) patch.menu_more_label = String(patch.menu_more_label ?? "").trim().slice(0, 40) || null;   // ว่าง = "เพิ่มเติม"
  const { data: before } = await supabaseAdmin().from("erp_app_groups").select("*").eq("id", body.id).maybeSingle();
  const { data, error } = await supabaseAdmin().from("erp_app_groups").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", body.id).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // ประวัติ: ช่องที่เปลี่ยนจริง (ตั้งค่าแอป = ตั้งค่ากลาง ต้อง audit)
  const prev = (before ?? {}) as Record<string, unknown>;
  const changes = Object.fromEntries(Object.keys(patch).filter((k) => JSON.stringify(prev[k] ?? null) !== JSON.stringify(patch[k] ?? null)).map((k) => [k, { from: prev[k] ?? null, to: patch[k] ?? null }]));
  if (Object.keys(changes).length) {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    await writeAudit(supabaseAdmin(), {
      action: "menu_app.update", entityType: "erp_app_groups", entityId: body.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { key: prev.key ?? null, label: prev.label ?? null, changes },
    });
  }
  // ล็อกแอป (ตั้ง permission_key) → สร้างสิทธิ์ "เข้าแอป" ให้อัตโนมัติถ้ายังไม่มี (กันตั้งสิทธิ์ role แล้วขึ้น "ไม่พบ permission")
  const pk = typeof patch.permission_key === "string" ? patch.permission_key.trim() : "";
  if (pk) {
    const lbl = (data as { label?: string | null } | null)?.label ?? pk;
    await supabaseAdmin().from("erp_permissions").upsert(
      { key: pk, label: `เข้าแอป: ${lbl}`, category: "เข้าถึง App (Apps)", description: `เห็นและเข้าใช้แอป${lbl}`, is_dangerous: false },
      { onConflict: "key", ignoreDuplicates: true },
    ).then(() => {}, () => {});
  }
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest) {
  const err = await requireAdmin(request);
  if (err) return NextResponse.json({ error: err }, { status: 403 });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "ต้องมี id" }, { status: 400 });
  const { error } = await supabaseAdmin().from("erp_app_groups").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, error: null });
}
