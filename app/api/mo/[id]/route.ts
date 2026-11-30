/**
 * MO API — single (detail + save + archive) เฟส A
 * GET    /api/mo/[id] → header + materials
 * PATCH  /api/mo/[id] → update header; ถ้าจำนวน/สูตรเปลี่ยน → กางสูตรใหม่
 * DELETE /api/mo/[id] → archive
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { auditChangeMeta } from "@/lib/audit";
import { explodeBom, fabricModeOf } from "../shared";
import { prLineCodeResolver } from "@/lib/pr-line-code";
import type { MoIssue, MoIssues } from "@/lib/work-order-print";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(_request, "products.view"); if (denied) return denied;   // เดิมไม่เช็กสิทธิ์ (แถมอ่าน PR ผ่าน service role)
  const { id } = await params;
  const supabase = supabaseFromRequest(_request);
  const { data: header, error } = await supabase.from("manufacturing_orders").select("*").eq("id", id).single();
  if (error) return NextResponse.json({ data: null, error: error.message }, { status: 404 });
  const moNo = (header as { mo_no: string }).mo_no;
  const productSku = (header as { product_sku: string | null }).product_sku;

  // ยิงพร้อมกัน (ขนาน) — เดิมทำทีละตัว (sequential) ทำให้เปิดป๊อปอัปช้า
  const [matRes, sumRes, prRes, skRes, woRes, qcRes] = await Promise.all([
    supabase.from("mo_materials").select("*").eq("mo_no", moNo).eq("is_active", true)
      .order("sequence", { ascending: true, nullsFirst: false }).order("id", { ascending: true }),
    supabase.from("mo_material_summary").select("*").eq("mo_no", moNo).eq("is_active", true)
      .order("sequence", { ascending: true, nullsFirst: false }).order("id", { ascending: true }),
    supabaseAdmin().from("purchase_requests_v2").select("item_name, item_sku_id, qty, status")
      .contains("source_mo_nos", [moNo]).eq("is_active", true).not("status", "in", "(rejected,cancelled)"),   // m2m: เช็กทุกใบที่ผูก MO นี้
    productSku
      ? supabase.from("skus_v2").select("cover_image_r2_key, parent_sku_id, parent_skus_v2 ( cover_image_r2_key, code )").eq("code", productSku).eq("is_active", true).maybeSingle()
      : Promise.resolve({ data: null }),
    // ใบจ่ายงานของใบนี้ → กล่อง "ช่างรับงาน" ในใบพิมพ์ (index mo_no · ใบละไม่กี่แถว)
    supabase.from("mo_work_orders").select("wo_no, stage, department_name, assignee_type, assignee_name, assignees, qty, dispatch_date, status")
      .eq("mo_no", moNo).eq("is_active", true).order("created_at", { ascending: true }),
    // ประวัติเปลี่ยนจำนวน (ยังไม่ย้อน) → "เดิม 20" / "แยกจาก MO-…" บนใบพิมพ์ · ตารางนี้อ่านผ่าน service role เหมือนจุดอื่น (ผ่านด่าน products.view แล้ว)
    supabaseAdmin().from("mo_qty_changes").select("mo_no, from_qty, reason, mode, new_mo_no, created_at")
      .or(`mo_no.eq."${moNo}",new_mo_no.eq."${moNo}"`).is("reverted_at", null).order("created_at", { ascending: true }).limit(20),
  ]);
  const materials = matRes.data; const summary = sumRes.data;

  // เก่าก่อน → ครั้งแรกที่เปลี่ยน = จำนวนตอนสั่ง (แยกส่วนเกิน "extra" = ใบนี้จำนวนเดิม ไม่ต้องขึ้น "เดิม") — กติกาเดียวกับ /api/mo/catch-up/all
  type QtyChange = { mo_no: string; from_qty: number | null; reason: string | null; mode: string | null; new_mo_no: string | null };
  const changes = (qcRes.data ?? []) as QtyChange[];
  const own = changes.filter((c) => c.mo_no === moNo && c.mode !== "extra");
  const qty_from = own.length > 0 ? Number(own[0].from_qty) : null;
  const qty_change_reason = own.length > 0 ? (own[own.length - 1].reason ?? null) : null;
  const split_from = changes.find((c) => c.new_mo_no === moNo)?.mo_no ?? null;

  // สถานะ "ขอซื้อแล้ว" — รวมจำนวนจากใบขอซื้อ (PR v2) ที่ผูกใบสั่งผลิตนี้
  const requested: Record<string, number> = {};
  const prRows = (prRes.data ?? []) as { item_name: string | null; item_sku_id: string | null; qty: number | null }[];
  const prCode = await prLineCodeResolver(supabaseAdmin(), prRows);
  for (const p of prRows) {
    const code = prCode(p);
    if (!code) continue;
    requested[code] = (requested[code] ?? 0) + (Number(p.qty) || 0);
  }

  // รูปสินค้า — ใช้รูป SKU รุ่นนั้นก่อน (fallback รูป parent)
  let product_image: string | null = null;
  const sk = skRes.data as { cover_image_r2_key?: string | null; parent_sku_id?: string | null; parent_skus_v2?: unknown } | null;
  const parRel = sk?.parent_skus_v2;
  const par = (Array.isArray(parRel) ? parRel[0] : parRel) as { cover_image_r2_key?: string | null; code?: string | null } | null;
  if (sk) {
    const key = sk.cover_image_r2_key || par?.cover_image_r2_key || "";
    if (key) product_image = `/api/r2-image?key=${encodeURIComponent(key)}`;
  }
  // ปัญหาที่เคยเกิด (ใบพิมพ์ขอด้วย ?issues=1 เท่านั้น — ป๊อปเช็กลิสต์บอร์ดใช้ endpoint นี้ ไม่ต้องจ่ายค่า query เพิ่ม)
  const wantIssues = new URL(_request.url).searchParams.get("issues") === "1";
  const issuesP = wantIssues && productSku ? loadMoIssues(productSku, sk?.parent_sku_id ?? null, par?.code ?? null) : Promise.resolve(null);

  // รูปวัตถุดิบ — วัตถุดิบเก็บใน skus_v2 เหมือนสินค้า (ผูกด้วย code = component_sku) → map เป็น URL รูปย่อ
  const matCodes = [...new Set([...(materials ?? []), ...(summary ?? [])]
    .map((r) => String((r as { component_sku?: string | null }).component_sku ?? "").trim())
    .filter(Boolean))];
  const matImages: Record<string, string> = {};
  if (matCodes.length > 0) {
    const { data: comps } = await supabase.from("skus_v2").select("code, cover_image_r2_key").in("code", matCodes.slice(0, 500)).eq("is_active", true);
    for (const c of (comps ?? []) as { code: string; cover_image_r2_key: string | null }[]) {
      if (c.cover_image_r2_key) matImages[c.code] = `/api/r2-image?key=${encodeURIComponent(c.cover_image_r2_key)}&w=120`;
    }
  }
  const withImage = <T extends { component_sku?: string | null }>(rows: T[]) =>
    rows.map((r) => ({ ...r, image_url: matImages[String(r.component_sku ?? "").trim()] ?? null }));

  const issues = await issuesP;

  // ใบสั่งขายที่ผูก → ลูกค้า · เลข PO ลูกค้า · วันส่งลูกค้า (รายการก่อน ไม่มีค่อยใช้หัวใบ) — โชว์บนหัวใบสั่งผลิต
  let so_order: { id: string; order_no: string | null; status: string; customer_name: string | null; customer_po_no: string | null; due_date: string | null } | null = null;
  const soId = (header as { so_order_id?: string | null }).so_order_id;
  if (soId) {
    const admin = supabaseAdmin();
    const [{ data: so }, { data: ln }] = await Promise.all([
      admin.from("so_orders").select("id, order_no, status, customer_name, customer_po_no, due_date").eq("id", soId).maybeSingle(),
      admin.from("so_order_lines").select("due_date, mo_id, sku").eq("order_id", soId),
    ]);
    if (so) {
      const lines = (ln ?? []) as { due_date: string | null; mo_id: string | null; sku: string | null }[];
      const line = lines.find((l) => l.mo_id === id) ?? lines.find((l) => l.sku === productSku);
      const s = so as { id: string; order_no: string | null; status: string; customer_name: string | null; customer_po_no: string | null; due_date: string | null };
      so_order = { ...s, due_date: line?.due_date || s.due_date || null };
    }
  }
  return NextResponse.json({ data: {
    ...header, materials: withImage(materials ?? []), summary: withImage(summary ?? []), requested, product_image,
    work_orders: woRes.data ?? [], qty_from, qty_change_reason, split_from, so_order,
    ...(issues ? { issues } : {}),
  }, error: null });
}

/**
 * ปัญหาที่เคยเกิด → กล่อง "ข้อควรระวัง" บนใบสั่งงานผลิต
 *  • model = ปัญหาทั้งรุ่น (parent_sku_issues ที่ sku ว่าง — จดเอง + QC จดให้อัตโนมัติ)
 *  • sku   = ปัญหาที่จดเฉพาะสีนี้ (parent_sku_issues.sku) + ของเสียที่ QC บันทึกกับ SKU นี้ (defect_logs) รวมเป็นรายสาเหตุ
 * อ่านด้วย service role (ผ่านด่าน products.view แล้ว) · ไม่มีข้อมูล/พัง = คืนรายการว่าง ใบพิมพ์ไม่พัง
 */
async function loadMoIssues(sku: string, parentId: string | null, parentCode: string | null): Promise<MoIssues> {
  const admin = supabaseAdmin();
  const safeSku = sku.replace(/["(),]/g, "");
  const [issRes, defRes, sibRes] = await Promise.all([
    parentId
      ? admin.from("parent_sku_issues").select("problem_text, source, sku, created_at, case_ids").eq("parent_sku_id", parentId).eq("is_active", true)
        .or(`sku.is.null,sku.eq."${safeSku}"`).order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] as unknown[] }),
    admin.from("defect_logs").select("defect_type, cause, qty, created_at").eq("sku", sku).eq("is_active", true).order("created_at", { ascending: false }).limit(200),
    parentId
      ? admin.from("skus_v2").select("id", { count: "exact", head: true }).eq("parent_sku_id", parentId).eq("is_active", true)
      : Promise.resolve({ count: 0 }),
  ]);
  type IssueRow = { problem_text: string; source: string; sku: string | null; created_at: string; case_ids: unknown };
  const rows = (issRes.data ?? []) as IssueRow[];
  // จากลูกค้า = เรื่องปัญหาหน้า /order-ops/returns (case_ids = กี่เรื่อง → "n ครั้ง")
  const item = (r: IssueRow): MoIssue => {
    const cases = Array.isArray(r.case_ids) ? r.case_ids.length : 0;
    return { text: r.problem_text, source: r.source === "qc" ? "QC" : r.source === "customer" ? "จากลูกค้า" : "จดเอง", last_at: r.created_at, ...(cases ? { times: cases } : {}) };
  };
  // ของเสียจาก QC รวมเป็นรายสาเหตุ: กี่ครั้ง · กี่ชิ้น · ล่าสุดเมื่อไร (ใหม่ก่อน)
  const byCause = new Map<string, MoIssue>();
  for (const d of (defRes.data ?? []) as { defect_type: string | null; cause: string | null; qty: number | null; created_at: string }[]) {
    const t = String(d.defect_type || d.cause || "").trim();
    if (!t) continue;
    const cur = byCause.get(t) ?? { text: t, source: "QC", times: 0, qty: 0, last_at: d.created_at };
    cur.times = (cur.times ?? 0) + 1;
    cur.qty = (cur.qty ?? 0) + (Number(d.qty) || 0);
    if (d.created_at > (cur.last_at ?? "")) cur.last_at = d.created_at;
    byCause.set(t, cur);
  }
  return {
    parent_code: parentCode,
    siblings: (sibRes as { count?: number | null }).count ?? 0,
    model: rows.filter((r) => !r.sku).map(item),
    sku: [...rows.filter((r) => r.sku).map(item), ...[...byCause.values()].sort((a, b) => String(b.last_at).localeCompare(String(a.last_at)))],
  };
}

type MatEdit = { id: string; on_hand_qty: number; is_ready: boolean; to_purchase_qty: number };
type SaveBody = {
  fabric_calc_mode?: "lay" | "classic";   // วิธีคิดผ้าของใบนี้ (เปลี่ยน = กางสูตรใหม่)
  product_sku?: string; product_name?: string; qty?: number; due_date?: string | null;
  bom_code?: string | null; bom_version?: string | null; status?: string; note?: string; reexplode?: boolean;
  preserve?: boolean;      // กางสูตรใหม่แบบเก็บค่าที่เคยกรอก (ปุ่ม "อัพเดตวัตถุดิบตาม BOM")
  materials?: MatEdit[];   // แก้ checklist เตรียม/จำนวนที่มี/ขอซื้อ (เฟส B)
  size_breakdown?: { label: string; qty: number }[] | null;   // กลุ่ม C: แบ่งจำนวนตามไซส์
};

function cleanSizes(raw: unknown): { label: string; qty: number }[] | null {
  if (!Array.isArray(raw)) return null;
  const out = raw
    .map((s) => ({ label: String((s as { label?: unknown })?.label ?? "").trim(), qty: Number((s as { qty?: unknown })?.qty) || 0 }))
    .filter((s) => s.label && s.qty > 0);
  return out.length > 0 ? out : null;
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้อง login" }, { status: 401 });
  let body: SaveBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const admin = supabaseAdmin();
  const { data: existing, error: exErr } = await admin.from("manufacturing_orders").select("mo_no, qty, bom_code, size_breakdown, fabric_calc_mode, product_sku, product_name, status, due_date, bom_version, note").eq("id", id).single();
  if (exErr) return NextResponse.json({ error: "ไม่พบใบสั่งผลิตนี้" }, { status: 404 });
  const moNo = (existing as { mo_no: string }).mo_no;
  const newBom = body.bom_code !== undefined ? body.bom_code : (existing as { bom_code: string | null }).bom_code;
  // ไซส์: ถ้าส่งมาใช้ของใหม่ ไม่งั้นคงของเดิม — จำนวนรวมคิดจากผลบวกไซส์ถ้ามี
  const sizesProvided = body.size_breakdown !== undefined;
  const effSizes = sizesProvided ? cleanSizes(body.size_breakdown) : cleanSizes((existing as { size_breakdown?: unknown }).size_breakdown);
  const newQty = effSizes ? effSizes.reduce((a, s) => a + s.qty, 0) : (body.qty != null ? Number(body.qty) : (existing as { qty: number }).qty);
  // ใบที่แบ่งจำนวนตามไซส์: จำนวนรวมมาจากผลบวกไซส์เสมอ — ถ้ามีคนส่ง qty มาเปล่า ๆ ต้องบอกให้รู้
  // (เดิมเงียบ ๆ ไม่เปลี่ยนอะไร → ฝั่งหน้าจอขึ้นว่าบันทึกสำเร็จ แต่ตัวเลขไม่ขยับ)
  if (!sizesProvided && effSizes && body.qty != null && Number(body.qty) !== newQty) {
    return NextResponse.json({ error: "ใบนี้แบ่งจำนวนตามไซส์ — แก้จำนวนรวมตรง ๆ ไม่ได้ ให้แก้จำนวนรายไซส์ที่หน้าใบสั่งผลิต" }, { status: 400 });
  }

  // ⚠️ อัปเดตเฉพาะฟิลด์ที่ "ส่งมาจริง" — เดิมเขียนทุกฟิลด์เสมอ (product_name/due_date/note/bom_version
  //    ที่ไม่ได้ส่งมาจะกลายเป็น null) → ใครยิง PATCH แค่ {qty} จากหน้าอื่น ข้อมูลใบนั้นหายไปเงียบ ๆ
  //    ฟอร์มแก้ใบสั่งผลิตส่งครบทุกช่องอยู่แล้ว พฤติกรรมเดิมจึงไม่เปลี่ยน
  const patch: Record<string, unknown> = { qty: newQty, bom_code: newBom };
  if ("product_sku"  in body) patch.product_sku  = body.product_sku;
  if ("product_name" in body) patch.product_name = body.product_name ?? null;
  if ("status"       in body) patch.status       = body.status;
  if ("due_date"     in body) patch.due_date     = body.due_date || null;
  if ("bom_version"  in body) patch.bom_version  = body.bom_version ?? null;
  if ("note"         in body) patch.note         = body.note ?? null;
  if (sizesProvided)          patch.size_breakdown = effSizes;
  const oldMode = fabricModeOf((existing as { fabric_calc_mode?: unknown }).fabric_calc_mode);
  const newMode = body.fabric_calc_mode !== undefined ? fabricModeOf(body.fabric_calc_mode) : oldMode;
  if (newMode !== oldMode)    patch.fabric_calc_mode = newMode;
  const { error } = await admin.from("manufacturing_orders").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });

  // กางสูตรใหม่เมื่อจำนวน/สูตร/ไซส์เปลี่ยน หรือสั่ง reexplode
  // ไซส์: ฟอร์มส่ง size_breakdown มาทุกครั้งที่บันทึก → นับว่าเปลี่ยนเฉพาะเมื่อค่าต่างจากเดิมจริง
  //   (เดิมใบแยกไซส์กางสูตรใหม่ทุกครั้งที่กดบันทึก)
  // เก็บค่าที่เคยกรอก (เตรียม/ตัด/มีของ/ขอซื้อ) เป็นค่าเริ่มต้น — ล้างทิ้งเฉพาะเมื่อส่ง preserve: false มาชัด ๆ
  //   (เดิมฟอร์มแก้ใบสั่งผลิตไม่ส่ง preserve → แก้จำนวน/สูตรทีไร ติ๊กหน้างานหายหมด · บอร์ด/ปุ่มอัพเดต BOM ส่ง true อยู่แล้ว)
  const qtyChanged = newQty !== (existing as { qty: number }).qty;
  const bomChanged = newBom !== (existing as { bom_code: string | null }).bom_code;
  const sizesChanged = sizesProvided && JSON.stringify(effSizes) !== JSON.stringify(cleanSizes((existing as { size_breakdown?: unknown }).size_breakdown));
  const reexploded = body.reexplode || qtyChanged || bomChanged || sizesChanged || newMode !== oldMode;
  if (reexploded) {
    await explodeBom(admin, newBom ?? null, moNo, newQty, effSizes, body.preserve !== false, newMode);
  } else if (Array.isArray(body.materials)) {
    // อัปเดต checklist เตรียม/จำนวนที่มี/ขอซื้อ ที่ "สรุปต่อวัตถุดิบ" (เฉพาะเมื่อไม่ได้กางสูตรใหม่)
    for (const m of body.materials) {
      await admin.from("mo_material_summary").update({
        on_hand_qty: Number(m.on_hand_qty) || 0,
        is_ready: !!m.is_ready,
        to_purchase_qty: Number(m.to_purchase_qty) || 0,
      }).eq("id", m.id).eq("mo_no", moNo);
    }
  }

  // จดค่าเดิม → ใหม่ · จำนวนตามไซส์แปลงเป็นข้อความอ่านง่าย (S×10, M×20) ก่อนเทียบ
  const sizesText = (v: unknown) => { const xs = cleanSizes(v); return xs ? xs.map((s) => `${s.label}×${s.qty}`).join(", ") : null; };
  const ex = existing as Record<string, unknown>;
  const chMeta = auditChangeMeta(
    { ...ex, size_breakdown: sizesText(ex.size_breakdown), fabric_calc_mode: oldMode },
    { ...patch, ...(sizesProvided ? { size_breakdown: sizesText(effSizes) } : {}) },
  );
  await admin.from("audit_logs").insert({
    actor_user_id: user.id, action: "update", entity_type: "mo", entity_id: id,
    metadata: { mo_no: moNo, product_name: (patch.product_name ?? ex.product_name ?? null), qty: newQty, ...chMeta, ...(reexploded ? { reexploded: true } : {}) },
  }).then(() => {}, () => {});
  return NextResponse.json({ id, error: null });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้อง login" }, { status: 401 });
  const admin = supabaseAdmin();
  const { error } = await admin.from("manufacturing_orders").update({ is_active: false }).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  await admin.from("audit_logs").insert({ actor_user_id: user.id, action: "archive", entity_type: "mo", entity_id: id }).then(() => {}, () => {});
  return NextResponse.json({ data: { archived: true }, error: null });
}
