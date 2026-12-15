/**
 * ใบจ่ายงาน (Work Dispatch) API — ผูกใบสั่งผลิต MO
 *
 * GET  /api/mo/work-orders?mo_no=MO-2026-00001  → รายการใบจ่ายงานของ MO นั้น
 * POST /api/mo/work-orders                       → จ่ายงาน 1 ใบ (เลข WO รันอัตโนมัติ)
 *
 * อ่านผ่าน auth (RLS select=true), เขียนผ่าน supabaseAdmin, audit → audit_logs
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { pushLineTpl, dmEmployeeById, boardLink } from "@/lib/board-notify";
import { guardApi } from "@/lib/api-auth";
import { fireFlowRules } from "@/lib/flow-steps-server";
import { docOpenPath } from "@/lib/doc-events";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type WorkOrder = {
  id: string; wo_no: string; mo_no: string; product_sku: string | null; product_name: string | null;
  stage: string; assignee_type: string; assignee_id: string | null; assignee_name: string | null;
  /** คนรับงานหลายคน (assignee_name = ชื่อต่อกัน · assignee_id = คนแรก) — ว่าง = ทั้งโต๊ะ */
  assignees?: { id: string | null; name: string }[];
  department_id: string | null; department_name: string | null;
  qty: number; uom: string | null; received_qty: number;
  dispatch_date: string | null; due_date: string | null; status: string; note: string | null;
  created_at: string; updated_at: string; is_active: boolean;
  labor_cost?: number | null;
  // เสริมจาก board API
  image_url?: string | null; brand?: string | null; brand_color?: string | null; mo_id?: string | null;
  /** สินค้าแม่ (Parent SKU) — บอร์ดจัดกลุ่มตามสินค้าแม่ */
  parent_code?: string | null; parent_name?: string | null; parent_image_url?: string | null;
  labor?: { prod_plan: number; prod_actual: number; piece_plan: number; piece_actual: number };
  central_rate?: number;   // ค่าแรงผลิต/ชิ้น ราคากลางจาก BOM (เติมในตอน board)
};

const num = (v: unknown) => { const n = Number(v); return isFinite(n) ? n : 0; };

async function nextWoNo(admin: ReturnType<typeof supabaseAdmin>): Promise<string> {
  const { data, error } = await admin.rpc("erp_next_number", { p_key: "wo" });
  if (!error && data) return String(data);
  const yr = new Date().getFullYear();
  const { count } = await admin.from("mo_work_orders").select("id", { count: "exact", head: true });
  return `WO-${yr}-${String((count ?? 0) + 1).padStart(5, "0")}`;
}

// ---- GET list ----
// ?mo_no=...  → ใบจ่ายงานของ MO นั้น
// (ไม่ใส่ mo_no) → ทุกใบจ่ายงานที่ยัง active (ใช้กับบอร์ด Kanban ทั้งโรงงาน)
export async function GET(request: NextRequest): Promise<NextResponse> {
  const moNo = (new URL(request.url).searchParams.get("mo_no") ?? "").trim();
  let q = supabaseFromRequest(request).from("mo_work_orders").select("*").eq("is_active", true);
  q = moNo
    ? q.eq("mo_no", moNo).order("stage", { ascending: true }).order("created_at", { ascending: true })
    : q.order("due_date", { ascending: true, nullsFirst: false }).order("created_at", { ascending: true }).limit(1000);
  const { data, error } = await q;
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });
  return NextResponse.json({ data: (data ?? []) as WorkOrder[], error: null });
}

// ---- POST create (จ่ายงาน) ----
type CreateBody = {
  mo_no?: string; product_sku?: string | null; product_name?: string | null;
  stage?: string; assignee_type?: string; assignee_id?: string | null; assignee_name?: string | null;
  assignees?: { id: string | null; name: string }[];   // คนรับงานหลายคน (ป๊อปจ่ายงาน)
  department_id?: string | null; department_name?: string | null;
  /** quiet: อัปเดตงานย้อนหลัง (โหมด 🔄 อัปเดตงาน) → ไม่ส่ง LINE กลุ่ม / ไม่ DM ช่าง เรื่องงานเก่า */
  quiet?: boolean;
  /** dispatch_date: ไม่ส่ง/ว่าง = วันนี้ · null = จำไม่ได้ว่าจ่ายวันไหน (บันทึกเป็นว่าง) */
  qty?: number; uom?: string | null; dispatch_date?: string | null; due_date?: string | null; note?: string | null;
  labor_cost?: number | null;   // ค่าแรงผลิตรวม (กรอกตั้งแต่ตอนจ่ายงาน — default ราคากลาง × จำนวน)
};

/** คนรับงานจากฝั่ง client → [{id, name}] ที่สะอาด (ตัดชื่อว่าง/ซ้ำ) */
function cleanCrew(v: unknown): { id: string | null; name: string }[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>(); const out: { id: string | null; name: string }[] = [];
  for (const a of v.slice(0, 50)) {
    const name = typeof a?.name === "string" ? a.name.trim().slice(0, 120) : "";
    const id = typeof a?.id === "string" && a.id ? a.id : null;
    const key = id ?? `n:${name}`;
    if (!name || seen.has(key)) continue;
    seen.add(key); out.push({ id, name });
  }
  return out;
}
const isYmd = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "work_board.dispatch"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้อง login" }, { status: 401 });
  let body: CreateBody;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  if (!body.mo_no) return NextResponse.json({ error: "ไม่พบใบสั่งผลิต" }, { status: 400 });
  const qty = num(body.qty);
  if (qty <= 0) return NextResponse.json({ error: "จำนวนที่จ่ายต้องมากกว่า 0" }, { status: 400 });
  if (!body.assignee_name) return NextResponse.json({ error: "ต้องเลือกผู้รับงาน" }, { status: 400 });

  const crew = cleanCrew(body.assignees);
  const admin = supabaseAdmin();
  const woNo = await nextWoNo(admin);

  /**
   * ค่าแรงของใบจ่ายงาน — ถ้าฝั่งที่จ่ายไม่ได้ส่งมา ให้เติมให้อัตโนมัติ
   * เดิม: จ่ายงานแล้วค่าแรงว่าง ต้องไล่ตามใส่ทีหลังเป็นสิบ ๆ ใบ
   * ลำดับที่ใช้: ค่าแรง/ชิ้นที่วางแผนไว้ในใบสั่งผลิต (est_labor_cost ÷ จำนวนทั้งใบ)
   *              ถ้าใบสั่งผลิตยังไม่ตั้ง → ราคากลาง/ชิ้น จาก BOM ของสินค้านั้น
   */
  let laborCost: number | null = body.labor_cost != null ? num(body.labor_cost) : null;
  if (laborCost == null) {
    const { data: moRow } = await admin.from("manufacturing_orders")
      .select("qty, est_labor_cost, bom_code").eq("mo_no", body.mo_no).maybeSingle();
    const moQty = Number(moRow?.qty) || 0;
    const est = Number(moRow?.est_labor_cost) || 0;
    let perPiece = moQty > 0 && est > 0 ? est / moQty : 0;
    if (perPiece <= 0 && moRow?.bom_code) {
      const { data: rate } = await admin.from("bom_labor_rates").select("rate")
        .eq("bom_code", moRow.bom_code).is("craftsman_id", null)
        .eq("is_current", true).eq("is_active", true).maybeSingle();
      perPiece = Number(rate?.rate) || 0;
    }
    if (perPiece > 0) laborCost = Math.round(perPiece * qty * 100) / 100;
  }

  const { data: wo, error } = await admin.from("mo_work_orders").insert({
    wo_no: woNo, mo_no: body.mo_no, product_sku: body.product_sku ?? null, product_name: body.product_name ?? null,
    stage: body.stage || "cut", assignee_type: body.assignee_type || "craftsman",
    assignee_id: body.assignee_id ?? null, assignee_name: body.assignee_name ?? null,
    assignees: crew,
    department_id: body.department_id ?? null, department_name: body.department_name ?? null,
    qty, uom: body.uom ?? null, received_qty: 0,
    labor_cost: laborCost,
    dispatch_date: body.dispatch_date === null ? null : (isYmd(body.dispatch_date) ? body.dispatch_date : new Date().toISOString().slice(0, 10)),
    due_date: body.due_date || null, status: "dispatched", note: body.note ?? null,
    created_by: user.id, is_active: true,
  }).select("id, wo_no").single();
  if (error) return NextResponse.json({ error: "จ่ายงานไม่สำเร็จ: " + error.message }, { status: 400 });

  await writeAudit(admin, { action: "create", entityType: "mo_work_order", entityId: wo.id, actorId: user.id,
    actorName: user.email ?? null, metadata: { wo_no: woNo, mo_no: body.mo_no, qty, stage: body.stage, ...(body.quiet ? { catch_up: true } : {}),
      ...(typeof (body as { via?: unknown }).via === "string" ? { via: String((body as { via?: unknown }).via).slice(0, 30), label: String((body as { label?: unknown }).label ?? "").slice(0, 300) } : {}) } });

  // B1: จ่ายงานใบแรกของ MO → ย้ายวัตถุดิบตาม BOM จาก WH-RAW → WH-WIP อัตโนมัติ (ระดับ MO ครั้งเดียว)
  // best-effort — ถ้าย้ายไม่สำเร็จ (ไม่มี BOM/คลัง) ก็ให้การจ่ายงานสำเร็จไปก่อน ไม่บล็อค
  try {
    const { data: mo } = await admin.from("manufacturing_orders")
      .select("id, materials_issued").eq("mo_no", body.mo_no).maybeSingle();
    const moRow = mo as { id?: string; materials_issued?: boolean } | null;
    if (moRow?.id && !moRow.materials_issued) {
      await admin.rpc("erp_mo_issue_to_wip", { p_mo_id: moRow.id, p_actor: user.email ?? null });
    }
  } catch (e) { console.error("[dispatch] ย้ายวัตถุดิบเข้า WIP ไม่สำเร็จ:", e instanceof Error ? e.message : e); }

  // อัปเดตย้อนหลัง = งานเก่าที่จ่ายไปนานแล้ว → ไม่แจ้งใคร
  if (body.quiet === true) return NextResponse.json({ id: wo.id, wo_no: woNo, error: null });
  await fireFlowRules(admin, "wo_issued", { title: `จ่ายงาน ${woNo}`, body: `${body.product_sku ?? ""} ${body.product_name ?? ""} · ${qty} ชิ้น · ${body.assignee_name ?? body.department_name ?? ""}`, link: docOpenPath("wo", { mo_no: body.mo_no }), data: { count: qty, doc_no: woNo } });
  // แจ้งเตือน (best-effort): DM ช่างที่รับงาน + LINE กลุ่มผลิต (จ่ายงานบ่อย จึงไม่เด้งกระดิ่ง)
  const isCraft = body.assignee_type === "craftsman" && !!body.assignee_id;
  const link = boardLink("/master/work-board");
  await pushLineTpl(admin, "production", "wo_dispatched", {
    sku: body.product_sku ?? "", product_name: body.product_name ?? "",
    worker: isCraft ? (body.assignee_name ?? "") : "ทั้งแผนก", dept: body.department_name ?? "แผนก",
    qty, due: body.due_date ?? "—", mo_no: body.mo_no, link,
  });
  // แจ้งทุกคนที่รับงาน (หลายคน) — ของเก่าที่ส่งมาแค่ assignee_id ก็ยังแจ้งเหมือนเดิม
  const dmIds = isCraft ? [...new Set([...crew.map((c) => c.id).filter((x): x is string => !!x), body.assignee_id as string])] : [];
  for (const id of dmIds) await dmEmployeeById(admin, id, `📤 คุณได้รับงานใหม่\n${body.product_sku ?? ""} · ${body.product_name ?? ""}\nจำนวน ${qty} ชิ้น${body.due_date ? ` · กำหนด ${body.due_date}` : ""}\n🔗 ${link}`, "wo_dispatched_dm");

  return NextResponse.json({ id: wo.id, wo_no: woNo, error: null });
}

// PATCH — แก้ใบงานจริง (ค่าแรง / ผู้รับงาน) หลังจ่ายแล้ว
type PatchBody = { id?: string; labor_cost?: number | null; assignee_type?: string | null; assignee_id?: string | null; assignee_name?: string | null; assignees?: { id: string | null; name: string }[];
  // ย้ายโต๊ะ (ลากการ์ดข้ามคอลัมน์บนบอร์ด)
  department_id?: string | null; department_name?: string | null; stage?: string | null;
  /** แก้วันที่จ่าย (คีย์ผิด/นึกออกทีหลัง) · null = ไม่ระบุวัน */
  dispatch_date?: string | null };
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "work_board.dispatch"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้อง login" }, { status: 401 });
  let body: PatchBody;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!body.id) return NextResponse.json({ error: "ไม่พบใบงาน" }, { status: 400 });

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ("labor_cost" in body)    patch.labor_cost    = body.labor_cost != null ? num(body.labor_cost) : null;
  if ("assignee_type" in body) patch.assignee_type = body.assignee_type ?? "department";
  if ("assignee_id" in body)   patch.assignee_id   = body.assignee_id ?? null;
  if ("assignees" in body)     patch.assignees     = cleanCrew(body.assignees);
  if ("dispatch_date" in body) {
    if (body.dispatch_date !== null && !isYmd(body.dispatch_date)) return NextResponse.json({ error: "วันที่จ่ายไม่ถูกต้อง" }, { status: 400 });
    patch.dispatch_date = body.dispatch_date;
  }
  if ("assignee_name" in body) patch.assignee_name = body.assignee_name ?? null;
  // ย้ายโต๊ะ — ลากการ์ดใบจ่ายงานข้ามคอลัมน์ (บอร์ด "ของจริง")
  if ("department_id" in body)   patch.department_id   = body.department_id ?? null;
  if ("department_name" in body) patch.department_name = body.department_name ?? null;
  if ("stage" in body)           patch.stage           = body.stage ?? null;
  if (Object.keys(patch).length === 1) return NextResponse.json({ id: body.id, error: null });   // มีแค่ updated_at = ไม่มีอะไรแก้

  const admin = supabaseAdmin();
  const { error } = await admin.from("mo_work_orders").update(patch).eq("id", body.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAudit(admin, { action: "update", entityType: "mo_work_order", entityId: body.id, actorId: user.id, actorName: user.email ?? null, metadata: patch });
  return NextResponse.json({ id: body.id, error: null });
}
