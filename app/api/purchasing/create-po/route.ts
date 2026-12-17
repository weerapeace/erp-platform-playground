/**
 * POST /api/purchasing/create-po
 * สร้างใบสั่งซื้อ (PO) จากใบขอซื้อ (PR) ที่เลือก
 *
 * body: { pr_ids: string[], actor?: string }
 * - โหลด PR ที่ status='waiting' และยังไม่ถูกผูก PO
 * - จัดกลุ่มตาม (ร้าน + สกุลเงิน) → สร้าง PO แยกใบละกลุ่ม
 * - คัดลอกแต่ละ PR เป็นรายการใน PO + คิดยอดรวม + ออกเลขที่อัตโนมัติ
 * - อัปเดต PR: status='rfq_created' + po_id
 *
 * หมายเหตุ: เขียนผ่าน service role (supabaseAdmin) — bypass RLS
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { guardApi } from "@/lib/api-auth";
import { pushLineText } from "@/lib/board-notify";
import { fireFlowRules } from "@/lib/flow-steps-server";
import { buildPartnerMatcher } from "@/lib/partner-match";
import { PO_NEW_STATUS } from "@/lib/po-status";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type PR = {
  id: string;
  pr_no: string | null;
  item_sku_id: string | null;
  item_name: string | null;
  qty: number | null;
  uom: string | null;
  seller_name: string | null;
  price_est: number | null;
  currency: string | null;
  note: string | null;
  order_date: string | null;
  requester: string | null;
  status: string | null;
  po_id: string | null;
  image_key: string | null;
  used_for_sku_id: string | null;
  used_for_label: string | null;
  company_id: string | null;
  target_warehouse_code: string | null;
};

const num = (v: unknown) => { const n = Number(v); return isFinite(n) ? n : 0; };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  // ตรวจ login
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้อง login" }, { status: 401 });

  let body: { pr_ids?: unknown; actor?: string; order_date?: string; items?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  // รองรับ 2 รูปแบบ: items:[{pr_id, qty, keep_remainder}] (ใหม่ — แก้จำนวน/สั่งไม่ครบ) หรือ pr_ids:[] (เดิม)
  const overrides = new Map<string, { qty?: number; keep: boolean }>();
  let prIds: string[] = [];
  if (Array.isArray(body.items)) {
    for (const it of body.items as Array<Record<string, unknown>>) {
      const id = typeof it?.pr_id === "string" ? it.pr_id : null;
      if (!id) continue;
      prIds.push(id);
      const q = Number(it.qty);
      overrides.set(id, { qty: isFinite(q) && q > 0 ? q : undefined, keep: it.keep_remainder === true });
    }
  } else {
    prIds = Array.isArray(body.pr_ids) ? body.pr_ids.filter((x): x is string => typeof x === "string") : [];
  }
  if (prIds.length === 0) return NextResponse.json({ error: "ไม่ได้เลือกรายการ" }, { status: 400 });
  const ordQty = (p: PR) => overrides.get(p.id)?.qty ?? num(p.qty);

  const admin = supabaseAdmin();

  // โหลด PR ที่เลือก (เฉพาะที่ยังไม่ถูกแปลงเป็น PO)
  const { data: prs, error: prErr } = await admin
    .from("purchase_requests_v2")
    .select("id, pr_no, item_sku_id, item_name, qty, uom, seller_name, price_est, currency, note, order_date, requester, status, po_id, image_key, used_for_sku_id, used_for_label, company_id, target_warehouse_code")
    .in("id", prIds);
  if (prErr) return NextResponse.json({ error: prErr.message }, { status: 500 });

  // หน้าสั่งซื้อ: สั่งได้ทุกใบที่ "ยังไม่ถูกสั่ง (po_id ว่าง) + ไม่ถูกปฏิเสธ/ยกเลิก"
  // ใบที่ยังไม่อนุมัติ → จะบันทึกอนุมัติให้อัตโนมัติตอนสั่ง (เก็บร่องรอยผู้อนุมัติ)
  const usable = (prs ?? []).filter((p) => !(p as PR).po_id && !["rejected", "cancelled"].includes(String((p as PR).status ?? ""))) as PR[];
  if (usable.length === 0) return NextResponse.json({ error: "ไม่มีรายการที่สั่งได้ (ต้องยังไม่ถูกสั่งซื้อ และไม่ถูกปฏิเสธ)" }, { status: 400 });

  // จัดกลุ่มตามร้าน + สกุลเงิน + บริษัทผู้ซื้อ + คลังที่รับเข้า (ซื้อเข้าคลังออนไลน์ ไม่ปนกับวัตถุดิบในใบเดียวกัน)
  const groups = new Map<string, PR[]>();
  for (const p of usable) {
    const key = `${p.seller_name ?? "ไม่ระบุร้าน"}|||${p.currency ?? "THB"}|||${p.company_id ?? ""}|||${p.target_warehouse_code ?? ""}`;
    const arr = groups.get(key) ?? [];
    arr.push(p);
    groups.set(key, arr);
  }

  // ผูก "id ร้าน" ลงใบตั้งแต่ตอนสร้าง (ไม่ใช่เก็บแค่ชื่อ) — เปลี่ยนชื่อร้านทีหลังก็ยังตามเจอ
  // ของกลาง lib/partner-match: ชื่อสลับคำ/วงเล็บ/เว้นวรรคต่างก็จับคู่ได้
  const { data: allPartners } = await admin.from("partners_v2").select("id, display_name, name_th, is_supplier, is_active");
  const partnerMatcher = buildPartnerMatcher((allPartners ?? []) as unknown as { id: string; display_name: string | null; name_th: string | null; is_supplier: boolean | null; is_active: boolean | null }[]);

  // เลขที่ PO: ใช้ระบบเลขเอกสารกลาง erp_next_number('po') — atomic กันเลขซ้ำ
  // ตั้งค่ารูปแบบได้ที่หน้า /admin/numbering (ไม่ต้องแก้โค้ด)
  const now = new Date();
  const actor = body.actor ?? user.email ?? "system";
  const created: Array<{ id: string; po_no: string; seller_name: string; currency: string; grand_total: number; line_count: number }> = [];

  for (const [key, items] of groups) {
    const [seller, currency, companyId, targetWh] = key.split("|||");
    const { data: poNo, error: numErr } = await admin.rpc("erp_next_number", { p_key: "po" });
    if (numErr || !poNo) return NextResponse.json({ error: "ออกเลข PO ไม่สำเร็จ: " + (numErr?.message ?? "") }, { status: 500 });
    const grandTotal = items.reduce((a, p) => a + ordQty(p) * num(p.price_est), 0);
    const orderDate = (typeof body.order_date === "string" && body.order_date)
      ? body.order_date
      : (items.find((p) => p.order_date)?.order_date ?? now.toISOString().slice(0, 10));
    const requester = items.find((p) => p.requester)?.requester ?? actor;

    // header
    const { data: po, error: poErr } = await admin
      .from("purchase_orders_v2")
      .insert({ po_no: poNo, seller_name: seller, seller_partner_id: partnerMatcher.match(seller)?.id ?? null, currency, order_date: orderDate, status: PO_NEW_STATUS, grand_total: grandTotal, requester, company_id: companyId || null, target_warehouse_code: targetWh || null })   // ออก PO = สั่งกับร้านแล้ว (lib/po-status)
      .select("id")
      .single();
    if (poErr || !po) return NextResponse.json({ error: "สร้าง PO ไม่สำเร็จ: " + (poErr?.message ?? "") }, { status: 500 });

    // lines
    const lines = items.map((p, i) => ({
      po_id: po.id,
      pr_id: p.id,
      item_sku_id: p.item_sku_id,
      item_name: p.item_name,
      qty: ordQty(p),
      uom: p.uom,
      price_est: num(p.price_est),
      line_total: ordQty(p) * num(p.price_est),
      currency,
      note: p.note,
      sort_order: i,
    }));
    const { error: lineErr } = await admin.from("purchase_order_lines_v2").insert(lines);
    if (lineErr) return NextResponse.json({ error: "สร้างรายการ PO ไม่สำเร็จ: " + lineErr.message }, { status: 500 });

    // อัปเดต PR → rfq_created + ผูก po + ตั้ง qty = จำนวนที่สั่งจริง (ต่อรายการ เพราะจำนวนต่างกันได้)
    for (const p of items) {
      const { error: updErr } = await admin
        .from("purchase_requests_v2")
        .update({ status: "rfq_created", po_id: po.id, qty: ordQty(p) })
        .eq("id", p.id);
      if (updErr) return NextResponse.json({ error: "อัปเดตสถานะ PR ไม่สำเร็จ: " + updErr.message }, { status: 500 });
    }

    // บันทึก "อนุมัติแล้วสั่งเลย" เฉพาะใบที่ยังไม่เคยอนุมัติ (เก็บผู้อนุมัติ+เวลา)
    await admin.from("purchase_requests_v2")
      .update({ approved_by: actor, approved_at: now.toISOString() })
      .in("id", items.map((p) => p.id)).is("approved_at", null);

    // "รอซื้ออีก": สั่งไม่ครบ + ติ๊กเก็บส่วนที่เหลือ → สร้างใบขอซื้อใหม่ (เปิดอยู่) เป็นจำนวนที่เหลือ
    const remainders = items
      .map((p) => ({ p, rem: num(p.qty) - ordQty(p) }))
      .filter(({ p, rem }) => overrides.get(p.id)?.keep && rem > 0)
      .map(({ p, rem }) => ({
        pr_no: p.pr_no, item_sku_id: p.item_sku_id, item_name: p.item_name, qty: rem, uom: p.uom,
        seller_name: p.seller_name, price_est: p.price_est, currency: p.currency, note: p.note,
        order_date: p.order_date, requester: p.requester, status: "approved", is_active: true,
        image_key: p.image_key, used_for_sku_id: p.used_for_sku_id, used_for_label: p.used_for_label,
        company_id: p.company_id, target_warehouse_code: p.target_warehouse_code,
        approved_by: actor, approved_at: now.toISOString(),
      }));
    if (remainders.length > 0) {
      const { error: remErr } = await admin.from("purchase_requests_v2").insert(remainders);
      if (remErr) return NextResponse.json({ error: "สร้างใบขอซื้อส่วนที่เหลือไม่สำเร็จ: " + remErr.message }, { status: 500 });
    }

    // audit — 1 แถวต่อ 1 ใบสั่งซื้อ (ของกลาง, เขียนลงตาราง audit_logs จริง)
    await writeAudit(admin, {
      action:     "create",
      entityType: "purchase_orders_v2",
      entityId:   po.id,
      actorId:    user.id,
      actorName:  actor,
      metadata:   { po_no: poNo, seller, currency, company_id: companyId || null, target_warehouse_code: targetWh || null, grand_total: grandTotal, line_count: items.length },
    });

    created.push({ id: po.id, po_no: poNo, seller_name: seller, currency, grand_total: grandTotal, line_count: items.length });
  }

  // ---- เตือนไลน์: "สั่งซื้อแล้ว" (ออก PO) → กลุ่มสั่งซื้อ (fallback กลุ่มขอซื้อ) · best-effort ----
  try {
    const n = created.length;
    const fmtCur = (v: number, c: string) => (c || "THB").toUpperCase() === "THB"
      ? `฿${Math.round(v).toLocaleString("th-TH")}` : `${Math.round(v).toLocaleString("th-TH")} ${c}`;
    const poLines = created.map((c) => `• ${c.po_no} · ${c.seller_name} · ${fmtCur(c.grand_total, c.currency)} (${c.line_count} รายการ)`);
    const lineText = `🧾 สั่งซื้อแล้ว ${n} ใบ\nโดย: ${actor}\n${poLines.join("\n")}\n→ เปิดแอปจัดซื้อเพื่อติดตามของเข้า`;
    await pushLineText(admin, ["purchase_order", "purchase_request"], lineText, "po_created");
  } catch (e) { console.warn("[create-po] LINE notify failed:", e); }

  // กฎแจ้งเตือนจากแผนผังการทำงาน (เส้นทางงาน แดชบอร์ดผลิต · lib/flow-steps) — ล้มเงียบ ไม่กระทบ PO
  if (created.length) await fireFlowRules(admin, "po_created", { title: `ออกใบสั่งซื้อ ${created.length} ใบ`, body: created.slice(0, 5).map((c) => `${c.po_no} · ${c.seller_name}`).join(", "), link: "/purchasing", data: { count: created.length, amount: created.reduce((s, c) => s + (Number(c.grand_total) || 0), 0), supplier: [...new Set(created.map((c) => c.seller_name))].join(", "), doc_no: created.map((c) => c.po_no).join(", ") } });

  return NextResponse.json({ ok: true, created, error: null });
}
