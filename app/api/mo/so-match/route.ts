/**
 * แดชบอร์ดผลิต · เทียบใบสั่งผลิต ↔ ใบสั่งขาย (งานแบรนด์ลูกค้า) — เจ้าของเลือกจาก widget 2026-12-10
 *
 *   GET  → กอง + แถว (กติกา pure lib/mo-so-match.ts · ยอดต่อรายการ lib/mo-so-rule soLineProgress)
 *   POST { action: "link", mo_ids, so_link }     ผูกใบสั่งผลิต (ที่ยังไม่มีใบสั่งขาย) เข้าใบสั่งขายเดิม / สร้างใหม่ — หลายใบทีเดียวได้
 *        { action: "unlink", undo }               ย้อนกลับการผูกล่าสุด (ปุ่ม "ย้อนกลับ" ในแจ้งผล)
 *        { action: "ignore", keys, kind, reason } กด "ไม่ต้องตรวจ" (ต้องมีเหตุผล)
 *        { action: "unignore", keys }             กดคืน
 *   ผูกจริงใช้ของกลางเดิม app/api/mo/so-link (attachMoToSo / createSoForMo / loadSoTarget) ตัวเดียวกับป๊อปสร้างใบสั่งผลิต
 *   ทุกการกระทำลง audit log · สิทธิ์: ดู = products.view (ไม่มีราคา) · ทำ = so.create
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/fetch-all";
import { writeAudit, auditDiff } from "@/lib/audit";
import { classifyMoSoMatch, normSku, type BrandIn, type MoIn, type SoLineIn, type SoOrderIn, type IgnoreIn } from "@/lib/mo-so-match";
import { soLinkError, type MoSoLinkInput } from "@/lib/mo-so-rule";
import { attachMoToSo, brandInfoOfSkus, createSoForMo, loadSoTarget, type SoTarget } from "../so-link";

export const dynamic = "force-dynamic";
type Row = Record<string, unknown>;
const n = (v: unknown) => Number(v) || 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const [moRows, orderRows, lineRows, linkRows, ignoreRows] = await Promise.all([
      fetchAllPages<Row>((f, t) => admin.from("manufacturing_orders")
        .select("id, mo_no, product_sku, product_name, qty, status, due_date, is_active, so_order_id, so_order_no")
        .order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("so_orders").select("id, order_no, status, customer_name, due_date, merged_into_id").order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("so_order_lines").select("id, order_id, sku, product_name, qty, due_date, mo_id, mo_no").order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("mo_sales_links").select("id, mo_id, qty").eq("is_active", true).order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("mo_so_match_ignores").select("id, issue_key, reason, created_by_name, created_at").order("id").range(f, t), { strict: true }),
    ]);
    // ใบสั่งผลิตที่ยกเลิกแล้วเก็บไว้แค่ที่ผูกใบสั่งขาย (ใช้ตรวจ "ยกเลิกไม่พร้อมกัน")
    const mos: MoIn[] = moRows.filter((m) => m.is_active !== false || m.so_order_id).map((m) => ({
      id: String(m.id), mo_no: String(m.mo_no ?? ""), product_sku: (m.product_sku as string) ?? null, product_name: (m.product_name as string) ?? null,
      qty: n(m.qty), status: (m.status as string) ?? null, due_date: (m.due_date as string) ?? null, is_active: m.is_active as boolean | null,
      so_order_id: (m.so_order_id as string) ?? null, so_order_no: (m.so_order_no as string) ?? null,
    }));
    const lines: SoLineIn[] = lineRows.map((l) => ({
      id: String(l.id), order_id: String(l.order_id), sku: (l.sku as string) ?? null, product_name: (l.product_name as string) ?? null,
      qty: n(l.qty), due_date: (l.due_date as string) ?? null, mo_id: (l.mo_id as string) ?? null, mo_no: (l.mo_no as string) ?? null,
    }));
    const codes = [...mos.map((m) => m.product_sku ?? ""), ...lines.map((l) => l.sku ?? "")];
    const info = await brandInfoOfSkus(admin, codes);
    const brandOfSku = new Map<string, BrandIn>();
    for (const [code, b] of info) {
      const v: BrandIn = b ? { brand_name: b.brand_name, is_customer_job: b.is_customer_job } : null;
      brandOfSku.set(code, v); brandOfSku.set(normSku(code), v);
    }
    const shippedByMo = new Map<string, number>();
    for (const k of linkRows) { const id = String(k.mo_id ?? ""); if (id) shippedByMo.set(id, (shippedByMo.get(id) ?? 0) + n(k.qty)); }
    const { rows, counts } = classifyMoSoMatch({
      mos, brandOfSku, lines, shippedByMo,
      orders: orderRows as unknown as SoOrderIn[],
      ignores: ignoreRows as unknown as IgnoreIn[],
    });
    const canAct = await apiCan(request, "so.create");
    return NextResponse.json({ rows, counts, can_act: canAct, generated_at: new Date().toISOString(), error: null });
  } catch (e) {
    return NextResponse.json({ rows: [], counts: null, error: "โหลดข้อมูลไม่ครบ ลองใหม่อีกครั้ง", retryable: true, detail: e instanceof Error ? e.message : String(e) }, { status: 503 });
  }
}

type UndoInfo = { links: { mo_id: string; so_order_id: string; line_id: string | null; added_line: boolean; prev_line_mo: boolean; prev_status?: string | null }[]; created_so_id: string | null };
type PostBody = {
  action?: "link" | "unlink" | "ignore" | "unignore";
  mo_ids?: string[]; so_link?: MoSoLinkInput; undo?: UndoInfo;
  keys?: string[]; kind?: string; reason?: string;
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.create"); if (denied) return denied;
  let b: PostBody;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };

  // ── ไม่ต้องตรวจ / กดคืน ─────────────────────────────────
  if (b.action === "ignore" || b.action === "unignore") {
    const keys = [...new Set((b.keys ?? []).map(String).filter((k) => /^(mo|sol):/.test(k)))].slice(0, 500);
    if (!keys.length) return NextResponse.json({ error: "ยังไม่ได้เลือกรายการ" }, { status: 400 });
    if (b.action === "ignore") {
      const reason = String(b.reason ?? "").trim();
      if (!reason) return NextResponse.json({ error: "ใส่เหตุผลก่อน ว่าทำไมไม่ต้องตรวจ" }, { status: 400 });
      const { error } = await admin.from("mo_so_match_ignores").upsert(keys.map((k) => ({
        issue_key: k, kind: String(b.kind ?? k.split(":")[0]), reason, created_by: user?.id ?? null, created_by_name: user?.email ?? null,
      })), { onConflict: "issue_key" });
      if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 400 });
      await writeAudit(admin, { action: "mo_so_match.ignore", entityType: "mo_so_match", entityId: null, ...actor,
        metadata: { keys, reason, changes: auditDiff({ ignored: false }, { ignored: true }) } });
      return NextResponse.json({ ok: true, count: keys.length, error: null });
    }
    const { data: old } = await admin.from("mo_so_match_ignores").select("issue_key, reason").in("issue_key", keys);
    await admin.from("mo_so_match_ignores").delete().in("issue_key", keys);
    await writeAudit(admin, { action: "mo_so_match.unignore", entityType: "mo_so_match", entityId: null, ...actor,
      metadata: { keys, was: old ?? [], changes: auditDiff({ ignored: true }, { ignored: false }) } });
    return NextResponse.json({ ok: true, count: keys.length, error: null });
  }

  // ── ผูกใบสั่งผลิตเข้าใบสั่งขาย (หลายใบทีเดียว) ──────────────
  if (b.action === "link") {
    const ids = [...new Set((b.mo_ids ?? []).map(String))].slice(0, 200);
    const link = b.so_link ?? null;
    if (!ids.length) return NextResponse.json({ error: "ยังไม่ได้เลือกใบสั่งผลิต" }, { status: 400 });
    const err = soLinkError("required", link);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
    const { data: moData } = await admin.from("manufacturing_orders").select("id, mo_no, product_sku, product_name, qty, due_date, is_active, so_order_id, so_order_no, status").in("id", ids);
    const list = ((moData ?? []) as Row[]);
    if (list.length !== ids.length) return NextResponse.json({ error: "หาใบสั่งผลิตบางใบไม่เจอ — โหลดหน้าใหม่แล้วลองอีกครั้ง" }, { status: 400 });
    const bad = list.find((m) => m.is_active === false || m.so_order_id);
    if (bad) return NextResponse.json({ error: `${bad.mo_no} ${bad.is_active === false ? "ถูกยกเลิกแล้ว" : `ผูก ${bad.so_order_no ?? "ใบสั่งขาย"} อยู่แล้ว`}` }, { status: 400 });
    // เลือกรายการเจาะจง (ยืนยันคู่ที่ระบบเดา) ได้เฉพาะ 1 ใบ และรหัสต้องตรง
    let target: SoTarget | null = null;
    if (link?.so_order_id) {
      const t = await loadSoTarget(admin, link.so_order_id, ids.length === 1 ? link.so_line_id ?? null : null);
      if (typeof t === "string") return NextResponse.json({ error: t }, { status: 400 });
      if (t.line && t.line.sku && normSku(t.line.sku) !== normSku(String(list[0].product_sku ?? ""))) {
        return NextResponse.json({ error: `รหัสสินค้าไม่ตรง: รายการ ${t.line.sku} · ใบสั่งผลิต ${list[0].product_sku}` }, { status: 400 });
      }
      target = t;
    }
    const undo: UndoInfo = { links: [], created_so_id: null };
    const done: string[] = [];
    let soNo: string | null = target?.order_no ?? null;
    try {
      for (const m of list.sort((a, c) => String(a.mo_no).localeCompare(String(c.mo_no)))) {
        const moRow = { id: String(m.id), mo_no: String(m.mo_no), product_sku: String(m.product_sku ?? ""), product_name: (m.product_name as string) ?? null, qty: n(m.qty), due_date: (m.due_date as string) ?? null };
        if (!target && link?.new_so) {
          const c = await createSoForMo(admin, moRow, link.new_so, { id: user?.id ?? null, email: user?.email ?? null });
          undo.created_so_id = c.id; soNo = c.order_no;
          undo.links.push({ mo_id: moRow.id, so_order_id: c.id, line_id: c.line_id, added_line: true, prev_line_mo: false, prev_status: (m.status as string) ?? null });
          target = { id: c.id, order_no: c.order_no, due_date: link.new_so.due_date ?? null, line: null };
        } else if (target) {
          const prevLineMo = !!target.line?.mo_id;
          const a = await attachMoToSo(admin, moRow, target);
          undo.links.push({ mo_id: moRow.id, so_order_id: target.id, line_id: a.line_id, added_line: a.added_line, prev_line_mo: prevLineMo, prev_status: (m.status as string) ?? null });
          if (target.line) target = { ...target, line: null };   // รายการเจาะจงใช้ได้กับใบแรกเท่านั้น
        }
        // ผูกใบสั่งขาย = ยืนยันแล้ว (กติกาเดียวกับป๊อปสร้างใบสั่งผลิต)
        if (!m.status || m.status === "draft") await admin.from("manufacturing_orders").update({ status: "confirmed" }).eq("id", moRow.id);
        await writeAudit(admin, { action: "mo.so_link", entityType: "mo", entityId: moRow.id, ...actor,
          metadata: { mo_no: moRow.mo_no, so_order_no: soNo, from: "production_dashboard",
            changes: auditDiff({ so_order_no: null, status: m.status ?? null }, { so_order_no: soNo, status: !m.status || m.status === "draft" ? "confirmed" : m.status }) } });
        done.push(moRow.mo_no);
      }
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "ผูกไม่สำเร็จ", done, undo }, { status: 400 });
    }
    if (target) await writeAudit(admin, { action: undo.created_so_id ? "create" : "so_order.link_mo", entityType: "so_order", entityId: target.id, ...actor,
      metadata: { order_no: soNo, mo_nos: done, from: "production_dashboard" } });
    return NextResponse.json({ ok: true, so_order_no: soNo, done, undo, error: null });
  }

  // ── ย้อนกลับการผูก ───────────────────────────────────────
  if (b.action === "unlink") {
    const u = b.undo;
    if (!u?.links?.length) return NextResponse.json({ error: "ไม่มีอะไรให้ย้อน" }, { status: 400 });
    for (const l of u.links) {
      await admin.from("manufacturing_orders").update({ so_order_id: null, so_order_no: null, ...(l.prev_status === undefined ? {} : { status: l.prev_status || "draft" }) }).eq("id", l.mo_id).eq("so_order_id", l.so_order_id);
      if (l.line_id && l.added_line) await admin.from("so_order_lines").delete().eq("id", l.line_id).eq("mo_id", l.mo_id);
      else if (l.line_id && !l.prev_line_mo) await admin.from("so_order_lines").update({ mo_id: null, mo_no: null }).eq("id", l.line_id).eq("mo_id", l.mo_id);
      await writeAudit(admin, { action: "mo.so_unlink", entityType: "mo", entityId: l.mo_id, ...actor,
        metadata: { from: "production_dashboard_undo", changes: auditDiff({ so_order_id: l.so_order_id }, { so_order_id: null }) } });
    }
    if (u.created_so_id) {
      const { count } = await admin.from("so_order_lines").select("id", { count: "exact", head: true }).eq("order_id", u.created_so_id);
      if (!count) {
        await admin.from("so_orders").update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancel_reason: "ย้อนกลับจากแดชบอร์ดผลิต" }).eq("id", u.created_so_id);
        await writeAudit(admin, { action: "cancel", entityType: "so_order", entityId: u.created_so_id, ...actor, metadata: { from: "production_dashboard_undo" } });
      }
    }
    return NextResponse.json({ ok: true, error: null });
  }

  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
