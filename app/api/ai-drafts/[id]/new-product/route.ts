/**
 * 🆕 ร่างสินค้าใหม่จาก Claude — ฝั่งฟอร์ม "เพิ่ม Parent SKU" (components/master-crud · ?new=1&ai_draft=<id>)
 *   GET  → { values (ค่าเติมฟอร์ม), banner (ใครร่าง · SKU ลูก · งานที่จะผูก · โน้ต · รหัสใกล้เคียง) } · สิทธิ์ products.create
 *   POST { parent_id } → หลังกดบันทึกฟอร์ม (Parent ถูกสร้างทางกลางแล้ว) → สร้าง SKU ลูก + ผูกงาน + ปิดร่าง + แจ้งคนร่าง
 *   ส่งกลับ/ทิ้ง = POST /api/ai-drafts/[id] { action: "return" | "discard" } (ของเดิม)
 * กติกา lib/ai-new-product-drafts-server · docs/ai-connect.md
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { browserPerson } from "@/lib/ai-connect-server";
import { applyNewParentDraft, checkNewParent, getNewParentDraft } from "@/lib/ai-new-product-drafts-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.create"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const d = await getNewParentDraft(admin, id);
  if (!d) return NextResponse.json({ error: "ไม่พบร่างสินค้าใหม่นี้" }, { status: 404 });
  const [check, { data: task }] = await Promise.all([
    checkNewParent(admin, d.f),
    d.f.task_id ? admin.from("erp_creative_tasks").select("task_no, title").eq("id", d.f.task_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const t = task as { task_no: string; title: string | null } | null;
  return NextResponse.json({
    data: {
      values: { code: d.f.code, name_th: d.f.name_th, name_en: d.f.name_en ?? "", brand_id: d.f.brand_id ?? "", platform_category_id: d.f.platform_category_id ?? "" },
      banner: {
        id: d.id, status: d.status, by: d.created_by_name, at: d.created_at, note: d.note, review_note: d.review_note,
        skus: d.f.skus, task: t ? `${t.task_no} ${t.title ?? ""}`.trim() : null,
        near: check.near, problems: check.errors,
      },
    },
    error: null,
  });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.create"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  let body: { parent_id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!body.parent_id || !UUID.test(body.parent_id)) return NextResponse.json({ error: "parent_id ไม่ถูกต้อง" }, { status: 400 });
  const r = await applyNewParentDraft(supabaseAdmin(), id, body.parent_id, { id: me.id, name: me.name }, (perm) => apiCan(request, perm));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ data: r, error: null });
}
