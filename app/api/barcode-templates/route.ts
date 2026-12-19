/**
 * แม่แบบพิมพ์ฉลากบาร์โค้ด/QR (ใช้ร่วมทุกเครื่อง ทั้งทีม) — กติกา lib/barcode-templates
 *   GET  → { templates: TplRow[], default: string | null }            (ล็อกอินแล้ว)
 *   POST { op: save|rename|delete|restore|import, ... } → { templates }   (stock.view หรือ products.view · ลงประวัติ auditDiff)
 *   POST { op: "set_default", name: string | null } → { default }        (⭐ ของตัวเอง)
 * เก็บที่ china_app_settings (ที่เก็บค่าตั้งกลางเดิม) · ลบ = เก็บไว้ (deleted_at) กู้คืนได้
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { TEMPLATES_SKEY, applyTplOp, cleanName, defaultSkey, liveTemplates, parseTemplates, type TplOp, type TplRow } from "@/lib/barcode-templates";

export const dynamic = "force-dynamic";
type Admin = ReturnType<typeof supabaseAdmin>;

async function readList(admin: Admin): Promise<TplRow[]> {
  const { data, error } = await admin.from("china_app_settings").select("sval").eq("skey", TEMPLATES_SKEY).maybeSingle();
  if (error) throw new Error(error.message);
  return parseTemplates((data as { sval?: unknown } | null)?.sval);
}
async function readDefault(admin: Admin, uid: string): Promise<string | null> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", defaultSkey(uid)).maybeSingle();
  const v = (data as { sval?: unknown } | null)?.sval;
  return typeof v === "string" && v ? v : null;
}
const put = (admin: Admin, skey: string, sval: unknown) =>
  admin.from("china_app_settings").upsert({ skey, sval, updated_at: new Date().toISOString() }, { onConflict: "skey" });

export async function GET(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ templates: [], default: null, error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  try {
    const admin = supabaseAdmin();
    const [list, def] = await Promise.all([readList(admin), readDefault(admin, user.id)]);
    return NextResponse.json({ templates: liveTemplates(list), default: def, error: null });
  } catch (e) {
    console.error("[api/barcode-templates] GET", e);
    return NextResponse.json({ templates: [], default: null, error: "โหลดแม่แบบไม่สำเร็จ" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const who = user.email ?? null;

  // ⭐ ค่าเริ่มต้นของตัวเอง — ไม่ต้องมีสิทธิ์จัดการแม่แบบ
  if (body.op === "set_default") {
    const name = body.name == null ? null : cleanName(body.name) || null;
    const { error } = await put(admin, defaultSkey(user.id), name);
    if (error) return NextResponse.json({ error: "ตั้งค่าเริ่มต้นไม่สำเร็จ" }, { status: 500 });
    return NextResponse.json({ default: name, error: null });
  }

  const [canStock, canProd] = await Promise.all([apiCan(request, "stock.view"), apiCan(request, "products.view")]);
  if (!canStock && !canProd) return NextResponse.json({ error: "คุณไม่มีสิทธิ์จัดการแม่แบบฉลาก" }, { status: 403 });
  if (!["save", "rename", "delete", "restore", "import"].includes(String(body.op))) return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });

  try {
    const list = await readList(admin);
    const r = applyTplOp(list, body as unknown as TplOp, who, new Date().toISOString());
    if (r.error) return NextResponse.json({ error: r.error }, { status: 400 });
    const { error } = await put(admin, TEMPLATES_SKEY, r.list);
    if (error) return NextResponse.json({ error: "บันทึกแม่แบบไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    await writeAudit(admin, {
      action: body.op === "save" ? (r.before && !r.before.deleted_at ? "update" : "create") : body.op === "import" ? "import" : String(body.op),
      entityType: "barcode_label_templates", actorId: user.id, actorName: who,
      metadata: {
        label: `แม่แบบฉลาก ${r.after?.name ?? r.before?.name ?? ""}`.trim(),
        ...(body.op === "import" ? { imported: r.list.length - list.length } : { changes: auditDiff(r.before ?? {}, r.after ?? {}) }),
      },
    });
    return NextResponse.json({ templates: liveTemplates(r.list), error: null });
  } catch (e) {
    console.error("[api/barcode-templates] POST", e);
    return NextResponse.json({ error: "บันทึกแม่แบบไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
