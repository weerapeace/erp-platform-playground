/**
 * โกดัง QC — actions ต่อของบนชั้น (เฟส 1)
 * POST /api/qc-warehouse/items  { action, ... }
 *   receive       { wo_id, shelf_id, good, bad:[{reason,qty}] }   → ดึงเข้า QC (แยกดี/เสีย) + เพิ่ม qc_pulled_qty
 *   move          { item_id, shelf_id }                           → ย้ายชั้น (ห้ามเข้า defect)
 *   ship          { item_id, mode, wh }                           → ส่งออก (ลบของออก) · audit จดชั้น/ใบจ่าย/สถานะ ไว้ให้ unship · คืน audit_id
 *   unship        { ship_audit_id, qty?, shelf_id?, into_item_id? } → ย้อนการส่งออก (ผูกใบขายผิด / ย้อนการอัปเดตงาน) — ของกลับขึ้นชั้นจากประวัติ qc.ship
 *                 into_item_id = บวกเข้าแถวนี้ (แถวที่เพิ่งย้อนกลับมาจากรอบส่งออกก่อน — ส่งแบ่ง 2 รอบจากแถวเดียว จะได้ไม่แตกเป็น 2 แถว)
 *                                                                    ไม่เกินที่ส่งออกไป (หักที่ย้อนแล้ว) · ไม่ส่ง qty = ที่เหลือทั้งหมด
 *   to_defect     { item_id, qty, reason }                        → ย้ายของดี → ชั้นของเสีย
 *   repair_send   { item_id, repair_by }                          → ส่งซ่อม
 *   repair_cancel { item_id }                                     → ยกเลิกซ่อม
 *   repair_receive{ item_id, good, scrap, shelf_id }              → รับจากซ่อม (ดี→ชั้น, เสีย→ทิ้ง)
 *   return_queue  { item_id }                                     → ย้ายกลับงานรอ QC (คืน qc_pulled_qty)
 *   update_item   { item_id, qty?, sku?, source? }                → แก้ของที่ "ใส่เข้าชั้นเอง" (ลงจำนวน/รหัสผิด)
 *                                                                    ของที่มาจากใบจ่ายงานแก้ตรงนี้ไม่ได้ (ยอดผูกกับใบจ่ายงาน → ใช้ return_queue แล้วรับเข้าใหม่)
 *   return_worker { wo_id }                                       → คืนงานรอ QC กลับให้ช่าง (ลดยอดรับคืนส่วนที่ยังไม่ดึงเข้า QC + เปิดใบกลับ + ดึงค่าแรงรอบนั้นกลับ)
 *
 * 🔗 สต็อกกลาง (best-effort ไม่บล็อกงาน QC): รับเข้าของดี → +WH-FG (ตัดวัตถุดิบออกจาก WIP ตามสัดส่วน) · ของเสีย → +WH-SCRAP
 *    ดึงกลับ/ลบ → คืนตามจริง · ของเสียภายหลัง FG→SCRAP · ซ่อมได้ SCRAP→FG · ใส่เอง → +FG
 *    ส่งออก → ไม่แตะสต็อก: ของออกจากคลังเมื่อ "ใบขายกดจัดส่งแล้ว" เท่านั้น (เจ้าของเลือก 2026-11-02 · กันตัดซ้ำ)
 *    ย้อนส่งออกรอบที่เคยตัด FG ไว้ (stocked — ช่วงสั้น ๆ ก่อนกติกานี้) → คืน FG ให้
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { writeAudit, writeAuditId, writeAuditMany } from "@/lib/audit";
import { notifyEvent, pushLineTpl, dmEmployeeByName, boardLink } from "@/lib/board-notify";
import { syncWoLabor } from "@/lib/wo-labor";
import { syncAutoClose } from "../../mo/auto-close";
import { fireFlowRules } from "@/lib/flow-steps-server";
import { qcReceive, qcShip, qcUnship, qcReturnQueue, getItem, defectShelfId, logDefect, stockRpc, markStocked, isStocked, postFg, logParentIssue, type Admin as QcAdmin, type Actor } from "@/lib/qc-warehouse-actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const num = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
const PERM: Record<string, string> = {
  receive: "qc.receive", move: "qc.move", ship: "qc.ship", unship: "qc.ship", to_defect: "qc.defect",
  repair_send: "qc.repair", repair_cancel: "qc.repair", repair_receive: "qc.repair", return_queue: "qc.move", return_worker: "qc.move",
  add_manual: "qc.receive", add_bulk: "qc.receive", update_item: "qc.receive",
  // ลบทิ้งถาวร (ของทดสอบ/ลงผิด) — ล็อกไว้ที่ "แอดมิน" เท่านั้น เพราะลบแล้วหายจริง
  delete_item: "admin.users",
};

type Admin = QcAdmin;


export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const action = String(body.action ?? "");
  const perm = PERM[action];
  if (!perm) return NextResponse.json({ error: "ไม่รู้จัก action" }, { status: 400 });
  const denied = await guardApi(request, perm); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };

  try {
    // ── รับเข้า QC ──
    if (action === "receive") return qcReceive(admin, actor, body);

    // ── ย้ายชั้น ──
    if (action === "move") {
      const item_id = String(body.item_id ?? "");
      const shelf_id = String(body.shelf_id ?? "");
      const { data: shelf } = await admin.from("qc_shelves").select("kind").eq("id", shelf_id).single();
      if (shelf?.kind === "defect") return NextResponse.json({ error: "ย้ายเข้าชั้นของเสียโดยตรงไม่ได้" }, { status: 400 });
      const { data: mv } = await admin.from("qc_warehouse_items").select("sku, qty, mo_no").eq("id", item_id).maybeSingle();   // จำนวนชิ้นลงประวัติ (การ์ดเข้า–ออก QC)
      const up = await admin.from("qc_warehouse_items").update({ shelf_id, updated_at: new Date().toISOString() }).eq("id", item_id);
      if (up.error) return NextResponse.json({ error: friendlyDbError(up.error.message) }, { status: 400 });
      await writeAudit(admin, { action: "qc.move", entityType: "qc_warehouse_items", entityId: item_id, ...actor, metadata: { shelf_id, sku: mv?.sku ?? null, qty: Number(mv?.qty) || 0, mo_no: mv?.mo_no ?? null } });
      return NextResponse.json({ error: null });
    }

    // ── ส่งออก ──
    if (action === "ship") return qcShip(admin, actor, body);

    // ── ย้อนการส่งออก (ผูกใบขายผิด → ของกลับขึ้นชั้น) — คืนของบนชั้นจากประวัติ qc.ship ──
    //    ส่งออกบางส่วน (แถวเดิมยังอยู่ แค่ลดจำนวน) = บวกกลับแถวเดิม · ส่งออกทั้งก้อน (แถวถูกลบ) = สร้างแถวใหม่
    //    ยอด "ดึงเข้า QC" ของใบจ่ายงานไม่ต้องแก้ (ตอนส่งออกไม่ได้ลด) · ใบเก่าที่ audit ไม่ได้จดใบจ่าย = ใบจ่ายของใบสั่งผลิตที่ช่างตรงกัน ไม่งั้นที่ดึงเข้า QC มากสุด
    if (action === "unship") return qcUnship(admin, actor, body);

    // ── ย้ายของดี → ชั้นของเสีย ──
    if (action === "to_defect") {
      const item_id = String(body.item_id ?? "");
      const qty = num(body.qty);
      const reason = String(body.reason ?? "ไม่ระบุ");
      const item = await getItem(admin, item_id);
      if (!item) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
      if (qty < 1 || qty > Number(item.qty)) return NextResponse.json({ error: "จำนวนไม่ถูกต้อง" }, { status: 400 });
      const dsid = await defectShelfId(admin);
      if (!dsid) return NextResponse.json({ error: "ยังไม่มีชั้นของเสีย" }, { status: 400 });
      const remain = Number(item.qty) - qty;
      const wasStocked = await isStocked(admin, item_id);
      if (remain > 0) await admin.from("qc_warehouse_items").update({ qty: remain }).eq("id", item_id);
      else await admin.from("qc_warehouse_items").delete().eq("id", item_id);
      const { data: dRow } = await admin.from("qc_warehouse_items").insert({ shelf_id: dsid, wo_id: item.wo_id, mo_no: item.mo_no, sku: item.sku, sku_name: item.sku_name, worker: item.worker, qty, status: "defect", reason }).select("id").single();
      // 🔗 สต็อก: ของดีที่ลงคลังไว้ถูกคัดเป็นเสีย → ย้าย FG → SCRAP
      if (wasStocked && dRow?.id && await stockRpc(admin, "erp_fg_to_scrap", { p_sku_code: item.sku, p_qty: qty, p_reason: reason, p_actor: actor.actorName }))
        await markStocked(admin, actor, [String(dRow.id)], "SCRAP");
      await logDefect(admin, { sku: item.sku, worker: item.worker, qty, reason, kind: "defect", mo_no: item.mo_no });
      await logParentIssue(admin, actor, { sku: item.sku, reason });
      await writeAudit(admin, { action: "qc.defect", entityType: "qc_warehouse_items", entityId: item_id, ...actor, metadata: { sku: item.sku, qty, reason } });
      // แจ้งเตือน "พบของเสีย" (best-effort): กระดิ่ง + LINE กลุ่ม QC + DM ช่าง
      {
        const link = boardLink("/master/qc-warehouse");
        await notifyEvent(admin, "qc.defect", "qc_warehouse_items", item_id, actor.actorId, { sku: item.sku, product_name: item.sku_name ?? item.sku, reason, qty, worker: item.worker ?? "—", mo_no: item.mo_no });
        await pushLineTpl(admin, "qc", "qc_defect", { sku: item.sku ?? "", product_name: item.sku_name ?? "", reason, qty, worker: item.worker ?? "—", link });
        await dmEmployeeByName(admin, item.worker, `⚠️ งานมีของเสีย\n${item.sku ?? ""} · ${item.sku_name ?? ""}\n${reason} (${qty} ชิ้น)\n🔗 ${link}`, "qc_defect_dm");
      }
      return NextResponse.json({ error: null });
    }

    // ── ส่งซ่อม / ยกเลิกซ่อม ──
    if (action === "repair_send") {
      const item_id = String(body.item_id ?? "");
      const repair_by = String(body.repair_by ?? "");
      const { data: rp } = await admin.from("qc_warehouse_items").select("sku, qty, mo_no").eq("id", item_id).maybeSingle();   // จำนวนชิ้นลงประวัติ
      const up = await admin.from("qc_warehouse_items").update({ status: "repairing", repair_by, updated_at: new Date().toISOString() }).eq("id", item_id);
      if (up.error) return NextResponse.json({ error: friendlyDbError(up.error.message) }, { status: 400 });
      await writeAudit(admin, { action: "qc.repair", entityType: "qc_warehouse_items", entityId: item_id, ...actor, metadata: { sub: "send", repair_by, sku: rp?.sku ?? null, qty: Number(rp?.qty) || 0, mo_no: rp?.mo_no ?? null } });
      return NextResponse.json({ error: null });
    }
    if (action === "repair_cancel") {
      const item_id = String(body.item_id ?? "");
      const up = await admin.from("qc_warehouse_items").update({ status: "defect", repair_by: null, updated_at: new Date().toISOString() }).eq("id", item_id);
      if (up.error) return NextResponse.json({ error: friendlyDbError(up.error.message) }, { status: 400 });
      return NextResponse.json({ error: null });
    }

    // ── รับจากซ่อม (ดี→ชั้น, เสีย→ทิ้ง) ──
    if (action === "repair_receive") {
      const item_id = String(body.item_id ?? "");
      const good = num(body.good), scrap = num(body.scrap);
      const shelf_id = String(body.shelf_id ?? "");
      const item = await getItem(admin, item_id);
      if (!item) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
      if (good + scrap < 1 || good + scrap > Number(item.qty)) return NextResponse.json({ error: "จำนวนไม่ถูกต้อง" }, { status: 400 });
      const remain = Number(item.qty) - good - scrap;
      const wasStocked = await isStocked(admin, item_id);
      if (remain > 0) await admin.from("qc_warehouse_items").update({ qty: remain }).eq("id", item_id);
      else await admin.from("qc_warehouse_items").delete().eq("id", item_id);
      const { data: gRow } = good > 0
        ? await admin.from("qc_warehouse_items").insert({ shelf_id, wo_id: item.wo_id, mo_no: item.mo_no, sku: item.sku, sku_name: item.sku_name, worker: item.worker, qty: good, status: "good" }).select("id").single()
        : { data: null };
      if (scrap > 0) await logDefect(admin, { sku: item.sku, worker: item.worker, qty: scrap, reason: item.reason, kind: "scrap", mo_no: item.mo_no });
      // 🔗 สต็อก: ซ่อมได้ SCRAP → FG · ซ่อมไม่ได้ ตัดทิ้งจาก SCRAP (เฉพาะของเสียที่ลงคลังไว้)
      if (wasStocked && await stockRpc(admin, "erp_qc_repair_receive", { p_sku_code: item.sku, p_good_qty: good, p_scrap_qty: scrap, p_actor: actor.actorName }) && gRow?.id)
        await markStocked(admin, actor, [String(gRow.id)], "FG");
      await writeAudit(admin, { action: "qc.repair", entityType: "qc_warehouse_items", entityId: item_id, ...actor, metadata: { sub: "receive", good, scrap, sku: item.sku ?? null, repair_by: item.repair_by ?? null } });   // ช่าง+SKU ลงประวัติ (สรุปรายเดือน QC)
      return NextResponse.json({ error: null });
    }

    // ── ย้ายกลับงานรอ QC (คืน qc_pulled_qty) ──
    if (action === "return_queue") return qcReturnQueue(admin, actor, body);

    // ── คืนงานรอ QC กลับให้ช่าง (รับผิด / ต้องแก้ใหม่) ──
    // ลดยอดรับคืนเฉพาะส่วนที่ยังไม่ดึงเข้า QC (received_qty − qc_pulled_qty) + เปิดใบกลับ → การ์ดกลับไปที่บอร์ด/โต๊ะช่าง
    // ดึงรอบส่งงานล่าสุดกลับให้ครอบยอดที่คืน (ค่าแรงรอบนั้นหายตาม ไม่จ่ายซ้ำ) แล้วคิดค่าแรงรวมของใบใหม่
    // (กู้คืน 2026-11-02 — หายไปพร้อมปุ่มในหน้า QC ตอนบันทึกทับไฟล์ 11 ก.ค.)
    if (action === "return_worker") {
      const wo_id = String(body.wo_id ?? "");
      const { data: wo } = await admin.from("mo_work_orders").select("id, mo_no, product_sku, product_name, assignee_name, qty, received_qty, qc_pulled_qty, status, is_active").eq("id", wo_id).maybeSingle();
      if (!wo) return NextResponse.json({ error: "ไม่พบใบจ่ายงาน" }, { status: 404 });
      if (wo.status === "cancelled" || wo.is_active === false) return NextResponse.json({ error: "ใบจ่ายงานนี้ถูกยกเลิกแล้ว" }, { status: 400 });
      const remaining = Number(wo.received_qty ?? 0) - Number(wo.qc_pulled_qty ?? 0);
      if (remaining <= 0) return NextResponse.json({ error: "ไม่มีงานรอรับเข้าที่จะคืน" }, { status: 400 });

      const { data: subs } = await admin.from("wo_submissions").select("id, qty, wage").eq("wo_id", wo_id).order("created_at", { ascending: false });
      let toRemove = remaining; const delIds: string[] = [];
      for (const s of (subs ?? []) as { id: string; qty: number; wage: number | null }[]) {
        if (toRemove <= 0) break;
        const sq = Number(s.qty) || 0;
        if (sq <= toRemove) { delIds.push(s.id); toRemove -= sq; continue; }
        const keep = sq - toRemove;   // ตัดบางส่วนของรอบนี้ → ค่าแรงลดตามสัดส่วน
        await admin.from("wo_submissions").update({ qty: keep, ...(s.wage != null ? { wage: Math.round((Number(s.wage) * keep / sq) * 100) / 100 } : {}) }).eq("id", s.id);
        toRemove = 0;
      }
      if (delIds.length) await admin.from("wo_submissions").delete().in("id", delIds);

      const newReceived = Math.max(0, Number(wo.received_qty ?? 0) - remaining);
      const patch: Record<string, unknown> = { received_qty: newReceived, updated_at: new Date().toISOString() };
      if (wo.status === "done" && newReceived < Number(wo.qty ?? 0)) patch.status = "dispatched";   // เปิดใบกลับ → การ์ดกลับมาบนบอร์ด/โต๊ะ
      const up = await admin.from("mo_work_orders").update(patch).eq("id", wo_id);
      if (up.error) return NextResponse.json({ error: friendlyDbError(up.error.message) }, { status: 400 });
      await syncWoLabor(admin, wo_id);
      await writeAudit(admin, { action: "qc.return_worker", entityType: "mo_work_orders", entityId: wo_id, ...actor, metadata: { sku: wo.product_sku, mo_no: wo.mo_no, qty: remaining, removed_submissions: delIds.length } });
      // ตีกลับให้ช่าง = ยอดคืนลด → ใบที่ระบบเคยปิดเองเปิดคืนให้
      await syncAutoClose(admin, [wo.mo_no as string | null], { id: actor.actorId, name: actor.actorName }, "qc_return_worker");
      // แจ้งช่างว่างานถูกตีกลับ (best-effort)
      {
        const link = boardLink("/master/qc-warehouse");
        await dmEmployeeByName(admin, wo.assignee_name, `↩️ งานถูกตีกลับให้แก้/ทำใหม่\n${wo.product_sku ?? ""} · ${wo.product_name ?? ""}\nจำนวน ${remaining} ชิ้น\n🔗 ${link}`, "qc_return_dm");
      }
      return NextResponse.json({ error: null });
    }

    // ── 🗑 ลบรายการทิ้งถาวร (แอดมินเท่านั้น — ใช้กับของทดสอบ/ลงผิด) ──
    //    คืนยอด "ดึงเข้า QC" ให้ใบจ่ายงานด้วย (เหมือน return_queue) ไม่งั้นยอดค้างเพี้ยน
    if (action === "delete_item") {
      const item_id = String(body.item_id ?? "");
      const item = await getItem(admin, item_id);
      if (!item) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
      const del = await admin.from("qc_warehouse_items").delete().eq("id", item_id);
      if (del.error) return NextResponse.json({ error: friendlyDbError(del.error.message) }, { status: 400 });
      if (item.wo_id) {
        const { data: wo } = await admin.from("mo_work_orders").select("qc_pulled_qty").eq("id", item.wo_id).single();
        if (wo) await admin.from("mo_work_orders").update({ qc_pulled_qty: Math.max(0, Number(wo.qc_pulled_qty ?? 0) - Number(item.qty)) }).eq("id", item.wo_id);
      }
      // 🔗 สต็อก: ลบทิ้ง = ย้อนสิ่งที่ลงคลังไว้ (เหมือนดึงกลับ)
      if (await isStocked(admin, item_id))
        await stockRpc(admin, "erp_qc_reverse_item", { p_wo_id: item.wo_id ?? null, p_sku_code: item.sku, p_qty: Number(item.qty), p_is_defect: item.status !== "good", p_actor: actor.actorName });
      await writeAudit(admin, { action: "qc.delete", entityType: "qc_warehouse_items", entityId: item_id, ...actor,
        metadata: { sku: item.sku, sku_name: item.sku_name, mo_no: item.mo_no, qty: item.qty, status: item.status, reason: body.reason ?? null } });
      return NextResponse.json({ error: null });
    }

    // ── ✏️ แก้ของที่ใส่เข้าชั้นเอง (ลงจำนวน/รหัสสินค้า/แหล่งที่มา ผิด) ──
    if (action === "update_item") {
      const item_id = String(body.item_id ?? "");
      const item = await getItem(admin, item_id);
      if (!item) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
      if (item.wo_id) return NextResponse.json({ error: "ของที่รับมาจากใบจ่ายงานแก้จำนวนตรงนี้ไม่ได้ (ยอดผูกกับใบจ่ายงาน) — กด “ย้ายกลับไปงานรอ QC” แล้วรับเข้าใหม่" }, { status: 400 });
      if (item.status !== "good") return NextResponse.json({ error: "แก้ได้เฉพาะของดีบนชั้นเก็บ" }, { status: 400 });

      const patch: Record<string, unknown> = {};
      if (body.qty !== undefined) {
        const qty = num(body.qty);
        if (qty < 1) return NextResponse.json({ error: "จำนวนต้องมากกว่า 0 (ถ้าไม่มีของแล้วให้ส่งออก หรือให้แอดมินลบรายการ)" }, { status: 400 });
        if (qty !== Number(item.qty)) patch.qty = qty;
      }
      if (body.sku !== undefined) {
        const code = String(body.sku ?? "").trim();
        if (!code) return NextResponse.json({ error: "ต้องระบุรหัสสินค้า" }, { status: 400 });
        if (code !== String(item.sku ?? "")) {
          const { data: sk } = await admin.from("skus_v2").select("code, name_th").eq("code", code).maybeSingle();
          if (!sk) return NextResponse.json({ error: `ไม่พบรหัสสินค้า “${code}” ในระบบ` }, { status: 400 });
          patch.sku = sk.code; patch.sku_name = (sk.name_th as string) || sk.code;
        }
      }
      if (body.source !== undefined) {
        const source = String(body.source ?? "").trim() || "stock";
        if (source !== String(item.source ?? "")) patch.source = source;
      }
      if (Object.keys(patch).length === 0) return NextResponse.json({ error: null, changed: 0 });

      const { error } = await admin.from("qc_warehouse_items").update(patch).eq("id", item_id);
      if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
      // 🔗 สต็อก: แถวที่ลงคลังไว้ → ปรับ FG ตามที่แก้ (จำนวนต่าง = ลง/ตัดส่วนต่าง · เปลี่ยนรหัส = ตัดตัวเดิม ลงตัวใหม่)
      if ((patch.qty !== undefined || patch.sku !== undefined) && await isStocked(admin, item_id)) {
        const oldSku = item.sku, oldQty = Number(item.qty);
        const newSku = patch.sku ?? oldSku, newQty = patch.qty !== undefined ? Number(patch.qty) : oldQty;
        const fix = { ref: "qc_update_item", note: "แก้ของที่ใส่เข้าชั้น QC เอง", actor: actor.actorName };
        if (newSku === oldSku) await postFg(admin, { ...fix, sku: oldSku, qty: Math.abs(newQty - oldQty), type: newQty > oldQty ? "in" : "out" });
        else { await postFg(admin, { ...fix, sku: oldSku, qty: oldQty, type: "out" }); await postFg(admin, { ...fix, sku: newSku, qty: newQty, type: "in" }); }
      }
      await writeAudit(admin, { action: "qc.update_item", entityType: "qc_warehouse_items", entityId: item_id, ...actor,
        metadata: { before: { sku: item.sku, qty: item.qty, source: item.source }, after: patch } });
      return NextResponse.json({ error: null, changed: Object.keys(patch).length });
    }

    // ── ใส่ของเข้าชั้นเอง (ยอดยกมา / ไม่ได้มาจากผลิต) ──
    if (action === "add_manual") {
      const shelf_id = String(body.shelf_id ?? "");
      const sku = body.sku ? String(body.sku) : null;
      const sku_name = body.sku_name ? String(body.sku_name) : sku;
      const qty = num(body.qty);
      const source = String(body.source ?? "stock");
      const worker = body.worker ? String(body.worker) : null;
      if (!shelf_id) return NextResponse.json({ error: "เลือกชั้นก่อน" }, { status: 400 });
      if (!sku) return NextResponse.json({ error: "เลือกสินค้าก่อน" }, { status: 400 });
      if (qty < 1) return NextResponse.json({ error: "จำนวนต้องมากกว่า 0" }, { status: 400 });
      const { data: mRow, error } = await admin.from("qc_warehouse_items").insert({ shelf_id, sku, sku_name, qty, status: "good", source, worker }).select("id").single();
      if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
      // 🔗 สต็อก: ใส่ของเข้าชั้นเอง (นับเอง/ยอดยกมา) → +FG
      if (mRow?.id && await stockRpc(admin, "erp_fg_manual_in", { p_sku_code: sku, p_qty: qty, p_actor: actor.actorName }))
        await markStocked(admin, actor, [String(mRow.id)], "FG");
      await writeAudit(admin, { action: "qc.add_manual", entityType: "qc_warehouse_items", entityId: shelf_id, ...actor, metadata: { sku, qty, source } });
      return NextResponse.json({ error: null });
    }

    // ── นำเข้าหลายรายการ (paste SKU,จำนวน) ──
    if (action === "add_bulk") {
      const shelf_id = String(body.shelf_id ?? "");
      const source = String(body.source ?? "stock");
      const rowsIn = Array.isArray(body.rows) ? body.rows : [];
      if (!shelf_id) return NextResponse.json({ error: "เลือกชั้นก่อน" }, { status: 400 });
      const parsed = rowsIn.map((r) => ({ sku: String((r as Record<string, unknown>).sku ?? "").trim(), qty: num((r as Record<string, unknown>).qty) })).filter((r) => r.sku && r.qty > 0);
      if (parsed.length === 0) return NextResponse.json({ error: "ไม่มีรายการที่ถูกต้อง (รูปแบบ: SKU, จำนวน)" }, { status: 400 });
      const codes = [...new Set(parsed.map((r) => r.sku))];
      const { data: sk } = await admin.from("skus_v2").select("code, name_th").in("code", codes);
      const nameMap = new Map((sk ?? []).map((s) => [s.code as string, s.name_th as string]));
      const ins = parsed.map((r) => ({ shelf_id, sku: r.sku, sku_name: nameMap.get(r.sku) ?? r.sku, qty: r.qty, status: "good", source }));
      const { data: bRows, error } = await admin.from("qc_warehouse_items").insert(ins).select("id, sku, qty");
      if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
      // 🔗 สต็อก: นำเข้าหลายรายการ → +FG ทีละแถว
      const okIds: string[] = [];
      for (const r of (bRows ?? []) as { id: string; sku: string; qty: number }[])
        if (await stockRpc(admin, "erp_fg_manual_in", { p_sku_code: r.sku, p_qty: Number(r.qty), p_actor: actor.actorName })) okIds.push(String(r.id));
      await markStocked(admin, actor, okIds, "FG");
      await writeAudit(admin, { action: "qc.add_bulk", entityType: "qc_warehouse_items", entityId: shelf_id, ...actor, metadata: { count: ins.length, source } });
      return NextResponse.json({ error: null, count: ins.length });
    }

    return NextResponse.json({ error: "ไม่รู้จัก action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "ผิดพลาด" }, { status: 500 });
  }
}
