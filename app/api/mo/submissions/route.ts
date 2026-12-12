/**
 * ส่งงาน (รับงานคืน เดิม) — บันทึกการส่งงานรายครั้ง
 * POST { wo_id, qty, wage } → บันทึก wo_submissions + บวก received_qty + ตั้ง labor_cost · ส่งครบ → ปิดใบ (status done)
 * GET  ?search= → รายการส่งงาน (ตารางส่งงาน) ล่าสุด
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { syncWoLabor } from "@/lib/wo-labor";
import { notifyEvent, pushLineTpl, boardLink } from "@/lib/board-notify";
import { syncAutoClose } from "../auto-close";
import { fireFlowRules } from "@/lib/flow-steps-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type WoSubmission = {
  id: string; wo_id: string | null; wo_no: string | null; mo_no: string | null;
  sku: string | null; sku_name: string | null; craftsman_name: string | null; department_name: string | null;
  qty: number; wage: number | null; submitted_at: string; due_date: string | null; created_at: string;
  /** true = ส่งงานไว้ก่อน ยังไม่ลงวันที่/ค่าแรงจริง (รอเติม) */
  info_pending?: boolean;
};

const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  let q = supabaseAdmin().from("wo_submissions")
    .select("id, wo_id, wo_no, mo_no, sku, sku_name, craftsman_name, department_name, qty, wage, submitted_at, due_date, created_at, info_pending")
    .order("submitted_at", { ascending: false }).order("created_at", { ascending: false }).limit(500);
  if (searchParams.get("pending") === "1") q = q.eq("info_pending", true);   // รายงาน "ยังไม่ครบ"
  const woId = (searchParams.get("wo_id") ?? "").trim();
  if (woId) q = q.eq("wo_id", woId);   // ใช้ตอนเปิดป๊อป QC เพื่อดูว่างานใบนี้ยังค้างข้อมูลไหม
  if (search) q = q.or(`wo_no.ilike.%${search}%,mo_no.ilike.%${search}%,sku.ilike.%${search}%,sku_name.ilike.%${search}%,craftsman_name.ilike.%${search}%`);
  const { data, error } = await q;
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const wo_id = String(body.wo_id ?? "");
  const qty = n(body.qty);
  const wage = body.wage == null || body.wage === "" ? null : n(body.wage);
  // แก้ช่างที่ผลิต (กรณีลงผิด แก้ตรงตอนส่ง) — ไม่ส่งมา = ใช้ช่างเดิมของใบงาน
  const overrideWorker = body.worker == null || String(body.worker).trim() === "" ? null : String(body.worker).trim();
  const overrideWorkerId = body.worker_id ? String(body.worker_id) : null;
  const allowOver = body.allow_over === true;   // อนุญาตส่งเกินยอดที่จ่าย (เฉพาะจอ QC ที่เตือนสีเหลืองแล้ว) — จอบอร์ดจ่ายงานไม่ส่ง flag นี้ = คงเดิม
  if (!wo_id) return NextResponse.json({ error: "missing wo_id" }, { status: 400 });
  if (qty <= 0) return NextResponse.json({ error: "จำนวนต้องมากกว่า 0" }, { status: 400 });
  // ส่งงานไว้ก่อน ยังไม่ลงวันที่/ค่าแรง → ข้ามการบังคับใส่ค่าแรง แล้วไปโผล่ในรายงาน "ยังไม่ครบ"
  const infoPending = body.info_pending === true;
  if (wage == null && !infoPending) return NextResponse.json({ error: "กรุณาใส่ค่าแรงก่อนส่งงาน (หรือติ๊ก “ยังไม่ลงวันที่/ค่าแรง”)" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: wo } = await admin.from("mo_work_orders").select("id, wo_no, mo_no, product_sku, product_name, assignee_id, assignee_type, assignee_name, department_name, qty, received_qty, due_date").eq("id", wo_id).single();
  if (!wo) return NextResponse.json({ error: "ไม่พบใบจ่ายงาน" }, { status: 404 });

  // ช่างที่ผลิตจริง (ใช้ที่แก้ ถ้ามี ไม่งั้นช่างเดิม) — สำหรับบันทึก + แจ้งเตือน
  const effWorker = overrideWorker ?? (wo.assignee_name as string | null);
  const effWorkerId = overrideWorkerId ?? (wo.assignee_type === "craftsman" ? wo.assignee_id : null);

  // ส่งเกินยอดที่จ่าย: บล็อคเหมือนเดิม เว้นแต่ allow_over (จอ QC อนุญาต + เตือนสีเหลืองแล้ว)
  const remaining = Number(wo.qty ?? 0) - Number(wo.received_qty ?? 0);
  if (qty > remaining && !allowOver) return NextResponse.json({ error: `ส่งเกินจำนวนที่เหลือ (${remaining})` }, { status: 400 });
  const newReceived = Number(wo.received_qty ?? 0) + qty;

  // วันที่ส่งงาน — หน้าจอส่งมาได้ (เลือกวัน/ลงย้อนหลัง)
  // ⚠️ ถ้าไม่ส่งมา ฐานข้อมูลใส่ CURRENT_DATE ให้ ซึ่งเป็นวันที่ตามเวลา UTC
  //    → ช่วงเที่ยงคืน–07:00 เวลาไทย จะถูกบันทึกเป็น "เมื่อวาน" (กับดัก timezone เดิมของโปรเจกต์)
  const submittedAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body.submitted_at ?? "")) ? String(body.submitted_at) : null;

  // 1) บันทึกการส่งงานรายครั้ง
  const { data: insRow, error: insErr } = await admin.from("wo_submissions").insert({
    wo_id, wo_no: wo.wo_no, mo_no: wo.mo_no, sku: wo.product_sku, sku_name: wo.product_name ?? wo.product_sku,
    craftsman_id: effWorkerId, craftsman_name: effWorker, department_name: wo.department_name,
    qty, wage, due_date: wo.due_date, created_by: user?.id ?? null, created_by_name: user?.email ?? null,
    info_pending: infoPending,
    ...(submittedAt ? { submitted_at: submittedAt } : {}),
  }).select("id").single();
  if (insErr) return NextResponse.json({ error: insErr.message }, { status: 400 });
  const subId = (insRow as { id: string } | null)?.id ?? null;   // ไว้ "ย้อนการอัปเดต" (โหมดอัปเดตงาน)

  // 2) อัปเดตใบจ่ายงาน — บวกยอดส่ง + ค่าแรง + ปิดใบถ้าส่งครบ + แก้ช่างถ้ามีการแก้
  const patch: Record<string, unknown> = { received_qty: newReceived };
  if (overrideWorker) { patch.assignee_name = effWorker; if (overrideWorkerId) { patch.assignee_id = overrideWorkerId; patch.assignee_type = "craftsman"; } }
  if (newReceived >= Number(wo.qty ?? 0)) patch.status = "done";
  await admin.from("mo_work_orders").update(patch).eq("id", wo_id);
  // ค่าแรงรวมของใบ = รวมทุกรอบที่ลงค่าแรง (เดิมเขียนทับด้วยรอบล่าสุด) · ยังไม่ลงค่าแรง → ไม่แตะค่าเดิม
  if (wage != null) await syncWoLabor(admin, wo_id);

  const quiet = body.quiet === true;   // อัปเดตงานย้อนหลัง (โหมด 🔄 อัปเดตงาน) → ไม่แจ้งกระดิ่ง/LINE เรื่องงานเก่า
  await writeAudit(admin, { action: "wo.submit", entityType: "wo_submissions", entityId: wo_id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { sku: wo.product_sku, qty, wage, worker: effWorker, worker_changed: !!overrideWorker, done: newReceived >= Number(wo.qty ?? 0), ...(quiet ? { catch_up: true } : {}) } });
  // ส่งคืนครบ + ขายครบแล้ว → ปิดใบสั่งผลิตให้อัตโนมัติ (กฎกลาง lib/mo-auto-close)
  await syncAutoClose(admin, [wo.mo_no as string | null], { id: user?.id, name: user?.email ?? null }, "submission");
  if (quiet) return NextResponse.json({ id: subId, error: null });
  // ใบจ่ายงานส่งครบ → แนบใบสั่งผลิตเป็นใบต้นทาง (การ์ด "ปิดงานใบสั่งผลิต" รอยืนยัน · ประตูเดิมเช็กกฎปิดงานอีกชั้น)
  const woDone = newReceived >= Number(wo.qty ?? 0);
  const moRow = woDone && wo.mo_no ? (await admin.from("manufacturing_orders").select("id, mo_no, status").eq("mo_no", wo.mo_no).maybeSingle()).data : null;
  const moSrc = moRow && !["done", "cancelled"].includes(String(moRow.status)) ? { source: { kind: "mo" as const, id: String(moRow.id), no: String(moRow.mo_no) } } : {};
  await fireFlowRules(admin, "wo_submitted", { title: `ช่างส่งงาน ${wo.wo_no ?? ""}`, body: `${wo.product_sku ?? ""} ${wo.product_name ?? ""} · ${qty} ชิ้น · ${effWorker ?? "—"}`, link: "/master/qc-warehouse", data: { count: qty, doc_no: String(wo.wo_no ?? ""), ...moSrc } });

  // แจ้งเตือน "มีงานรอ QC" (best-effort): กระดิ่ง (หัวหน้า) + LINE กลุ่ม QC
  await notifyEvent(admin, "qc.pending", "mo_work_order", wo_id, user?.id ?? null, {
    sku: wo.product_sku, product_name: wo.product_name ?? wo.product_sku, worker: effWorker ?? "—", qty, mo_no: wo.mo_no,
  });
  await pushLineTpl(admin, "qc", "qc_pending", {
    sku: wo.product_sku ?? "", product_name: wo.product_name ?? "", worker: effWorker ?? "—", qty, link: boardLink("/master/qc-warehouse"),
  });

  return NextResponse.json({ error: null, done: newReceived >= Number(wo.qty ?? 0) });
}

/**
 * เติมข้อมูลที่ค้าง (วันที่/ค่าแรง) ของรายการส่งงาน — /api/mo/submissions PATCH
 * body { id, submitted_at?, wage?, info_pending?, qty?, via?, label? }
 * ใส่ค่าแรงแล้ว → อัปเดต labor_cost ของใบจ่ายงานให้ด้วย + ปลดธง "ยังไม่ครบ" อัตโนมัติ
 * qty = แก้จำนวนของรอบนี้ (ป๊อป "แก้ไข" โหมดอัปเดตงาน) → ยอดรับคืนของใบจ่ายตาม · ห้ามต่ำกว่าที่ดึงเข้า QC แล้ว / เกินยอดจ่าย
 */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const id = String(body.id ?? "");
  if (!id) return NextResponse.json({ error: "missing id" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: sub } = await admin.from("wo_submissions").select("id, wo_id, mo_no, qty, wage, submitted_at, info_pending").eq("id", id).single();
  if (!sub) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });

  const patch: Record<string, unknown> = {};
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(body.submitted_at ?? ""))) patch.submitted_at = String(body.submitted_at);
  const wage = body.wage == null || body.wage === "" ? null : n(body.wage);
  if ("wage" in body) patch.wage = wage;
  // ครบเมื่อ: มีค่าแรงแล้ว (หรือสั่งปลดธงเอง)
  const nextWage = "wage" in body ? wage : (sub.wage as number | null);
  if ("info_pending" in body) patch.info_pending = body.info_pending === true;
  else if (nextWage != null) patch.info_pending = false;
  // แก้จำนวนของรอบ → ยอดรับคืนของใบจ่ายตาม (กันข้อมูลขัดกันแบบเดียวกับตอนลบรอบ)
  let woPatch: Record<string, unknown> | null = null;
  if (body.qty != null) {
    const q = n(body.qty);
    if (!(q > 0)) return NextResponse.json({ error: "จำนวนต้องมากกว่า 0 (ถ้าไม่มีให้ลบรอบนี้)" }, { status: 400 });
    if (Math.abs(q - n(sub.qty)) > 0.0001) {
      patch.qty = q;
      if (sub.wo_id) {
        const { data: wo } = await admin.from("mo_work_orders").select("qty, received_qty, qc_pulled_qty, status").eq("id", sub.wo_id).single();
        if (wo) {
          const recv = Math.round((n(wo.received_qty) - n(sub.qty) + q) * 100) / 100;
          if (recv < n(wo.qc_pulled_qty) - 0.0001) return NextResponse.json({ error: `ของใบนี้ถูกดึงเข้าโกดัง QC แล้ว ${n(wo.qc_pulled_qty)} ชิ้น — ลดยอดส่งคืนต่ำกว่านั้นไม่ได้ (ย้อนของออกจาก QC ก่อน)` }, { status: 400 });
          if (recv > n(wo.qty) + 0.0001) return NextResponse.json({ error: `เกินยอดที่จ่าย (${n(wo.qty)} ชิ้น) — แก้จำนวนใบจ่ายก่อน` }, { status: 400 });
          woPatch = { received_qty: recv };
          if (wo.status !== "cancelled") woPatch.status = recv >= n(wo.qty) - 0.0001 && recv > 0 ? "done" : recv > 0 ? "partial_return" : "dispatched";
        }
      }
    }
  }
  if (Object.keys(patch).length === 0) return NextResponse.json({ data: { id }, error: null });

  const { error } = await admin.from("wo_submissions").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (woPatch && sub.wo_id) await admin.from("mo_work_orders").update(woPatch).eq("id", sub.wo_id);
  // ใส่ค่าแรงแล้ว → ใบจ่ายงานต้องเห็นด้วย (ยอดค่าแรงรวมของโต๊ะคิดจากตรงนี้)
  if (sub.wo_id && (nextWage != null || woPatch)) await syncWoLabor(admin, String(sub.wo_id));

  await writeAudit(admin, { action: "wo.submit_fill", entityType: "wo_submissions", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { ...patch, mo_no: sub.mo_no ?? null, before: { qty: n(sub.qty), wage: sub.wage ?? null, submitted_at: sub.submitted_at ?? null }, ...(body.via ? { via: String(body.via).slice(0, 30), label: String(body.label ?? "").slice(0, 300) } : {}) } });
  if (woPatch) await syncAutoClose(admin, [sub.mo_no as string | null], { id: user?.id, name: user?.email ?? null }, "submission_edit");
  return NextResponse.json({ data: { id, ...patch }, error: null });
}

// ย้อนกลับ (ลบรายการส่งงาน กรณีส่งผิด) — คืน received_qty + เปิดใบกลับถ้าเคยปิด
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return NextResponse.json({ error: "missing id" }, { status: 400 });
  const url = new URL(request.url), via = url.searchParams.get("via"), label = url.searchParams.get("label");
  const viaMeta = via ? { via: via.slice(0, 30), label: (label ?? "").slice(0, 300) } : {};

  const admin = supabaseAdmin();
  const { data: sub } = await admin.from("wo_submissions").select("id, wo_id, mo_no, qty, sku").eq("id", id).single();
  if (!sub) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });

  if (sub.wo_id) {
    const { data: wo } = await admin.from("mo_work_orders").select("received_qty, qc_pulled_qty, qty, status").eq("id", sub.wo_id).single();
    if (wo) {
      const newReceived = Number(wo.received_qty ?? 0) - Number(sub.qty);
      // กันข้อมูลขัดกัน: ถ้างานถูกดึงเข้า QC ไปแล้วเกินที่จะคืนได้ → ย้อนไม่ได้
      if (newReceived < Number(wo.qc_pulled_qty ?? 0)) return NextResponse.json({ error: "ส่งงานนี้ถูกดึงเข้าโกดัง QC แล้ว ย้อนกลับไม่ได้ (เอาออกจากโกดัง QC ก่อน)" }, { status: 400 });
      const patch: Record<string, unknown> = { received_qty: Math.max(0, newReceived) };
      if (wo.status === "done" && newReceived < Number(wo.qty ?? 0)) patch.status = "dispatched";   // เปิดใบกลับ → การ์ดกลับมาบนบอร์ด
      await admin.from("mo_work_orders").update(patch).eq("id", sub.wo_id);
    }
  }
  await admin.from("wo_submissions").delete().eq("id", id);
  if (sub.wo_id) await syncWoLabor(admin, String(sub.wo_id));   // เหลือรอบที่ลงค่าแรง → คิดค่าแรงรวมใหม่
  await writeAudit(admin, { action: "wo.submit_undo", entityType: "wo_submissions", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { wo_id: sub.wo_id, qty: sub.qty, mo_no: sub.mo_no ?? null, ...viaMeta } });
  // ย้อนส่งคืน → ใบที่ระบบเคยปิดเองเปิดคืนให้ (การ์ดกลับมาบนบอร์ด)
  await syncAutoClose(admin, [sub.mo_no as string | null], { id: user?.id, name: user?.email ?? null }, "submission_undo");
  return NextResponse.json({ error: null });
}
