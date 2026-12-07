/**
 * แท็บ "ใช้จริง" ของใบสั่งผลิต — สมุดบันทึก mo_material_usage (สเปก BOM Enhancement §6 · เจ้าของเลือก 2026-12-07)
 *   GET                         ใบ (จำนวนสั่ง/ตัด/ดี) + มาตรฐานต่อวัสดุ (mo_material_summary) + บันทึกที่ยังใช้อยู่ + คลัง
 *   POST   { rows[], warehouse_id?, post_stock? }   บันทึกหลายแถว (กันซ้ำด้วย client_key) · post_stock = เบิกตัด/คืนเพิ่มสต็อก (ข้อเสนอ 4)
 *   PATCH  { cut_qty?, good_qty? }                  จำนวนตัด / จำนวนดี
 *   DELETE ?entry=<id>[&restore=1]                  ลบแบบเก็บไว้ (กลับรายการสต็อกให้) · restore = ปุ่มย้อนกลับ
 *   ทุกครั้งที่บันทึก → syncCutChecks: ผ้าที่ข้อมูลครบ ส่งผลไปตาราง fabric_cut_checks เดิม (ป้าย "วัดจริงแล้ว" หน้าคิดผ้า · ข้อเสนอ 3)
 * ของกลาง: guardApi · supabaseAdmin · requestActor · writeAudit/auditDiff · lib/mo-usage (summarizeUsage) · lib/fabric-buy (piecesFingerprint)
 * ⚠️ ไม่แตะสูตร BOM — ยอดแนะนำส่งผ่านคำขอแก้สูตรเดิม (components/bom-change-request) เท่านั้น
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { writeAudit, auditDiff } from "@/lib/audit";
import { summarizeUsage, USAGE_KINDS, type UsageEntry, type StdMaterial } from "@/lib/mo-usage";
import { piecesFingerprint } from "@/lib/fabric-buy";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const txt = (v: unknown, max = 120) => String(v ?? "").trim().slice(0, max);
const ENTRY_COLS = "id, component_sku, kind, qty, uom, lot_no, actual_width_cm, note, actor_name, created_at, stock_movement_id";
const MO_COLS = "id, mo_no, product_sku, product_name, qty, bom_code, bom_version, cut_qty, good_qty, materials_issued";
const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

type MoRow = { id: string; mo_no: string; product_sku: string | null; product_name: string | null; qty: number | null; bom_code: string | null; bom_version: string | null; cut_qty: number | null; good_qty: number | null; materials_issued: boolean | null };

async function loadMo(admin: Admin, id: string): Promise<MoRow | null> {
  const { data } = await admin.from("manufacturing_orders").select(MO_COLS).eq("id", id).maybeSingle();
  return (data as MoRow | null) ?? null;
}

async function loadAll(admin: Admin, mo: MoRow) {
  const [sumRes, entRes, matRes] = await Promise.all([
    admin.from("mo_material_summary").select("component_sku, component_name, material_type, uom, required_qty").eq("mo_no", mo.mo_no).eq("is_active", true).order("sequence"),
    admin.from("mo_material_usage").select(ENTRY_COLS).eq("mo_no", mo.mo_no).eq("is_active", true).order("created_at"),
    admin.from("mo_materials").select("component_sku, cut_width, cut_length, pieces, size_label").eq("mo_no", mo.mo_no).eq("is_active", true),
  ]);
  if (sumRes.error || entRes.error) throw new Error("load");
  const std = ((sumRes.data ?? []) as (StdMaterial & { material_type: string | null })[])
    .filter((s) => s.component_sku)
    .map((s) => ({ ...s, required_qty: Number(s.required_qty) || 0 }));
  const entries = ((entRes.data ?? []) as UsageEntry[]).map((e) => ({ ...e, qty: Number(e.qty), actual_width_cm: e.actual_width_cm != null ? Number(e.actual_width_cm) : null }));
  // ชิ้นตัดต่อวัสดุ (ไว้ทำลายนิ้วมือชิ้นให้ตรงกับหน้าคิดผ้า) — ไซส์ตั้งต้น = แถวที่ไม่ระบุไซส์ ถ้าไม่มีใช้ทุกแถว
  const cutRows = (matRes.data ?? []) as { component_sku: string | null; cut_width: number | null; cut_length: number | null; pieces: number | null; size_label: string | null }[];
  const pieces: Record<string, { width_cm: number; length_cm: number; per_unit: number }[]> = {};
  for (const sku of new Set(cutRows.map((r) => r.component_sku).filter(Boolean) as string[])) {
    const rows = cutRows.filter((r) => r.component_sku === sku && Number(r.cut_width) > 0 && Number(r.cut_length) > 0);
    const base = rows.some((r) => !r.size_label) ? rows.filter((r) => !r.size_label) : rows;
    if (base.length) pieces[sku] = base.map((r) => ({ width_cm: Number(r.cut_width), length_cm: Number(r.cut_length), per_unit: Number(r.pieces) || 1 }));
  }
  return { std, entries, pieces };
}

/** ข้อเสนอ 3 — ผ้า (มีชิ้นตัด) ที่คิดใช้จริงต่อใบได้แล้ว → 1 แถวใน fabric_cut_checks ต่อ (ใบ + ผ้า) · ข้อมูลกลับไม่ครบ = ยกเลิกแถวของใบนี้ */
async function syncCutChecks(admin: Admin, mo: MoRow, actor: { id: string | null; name: string | null }) {
  if (!mo.product_sku) return;
  try {
    const { std, entries, pieces } = await loadAll(admin, mo);
    const sums = summarizeUsage(std, entries, Number(mo.qty) || 0, mo.good_qty != null ? Number(mo.good_qty) : null);
    const { data: existing } = await admin.from("fabric_cut_checks").select("id, component_sku, actual_per_unit, actual_qty")
      .eq("mo_no", mo.mo_no).eq("product_sku", mo.product_sku).eq("is_active", true).like("note", "แท็บใช้จริง%");
    const ex = new Map(((existing ?? []) as { id: string; component_sku: string; actual_per_unit: number; actual_qty: number | null }[]).map((r) => [r.component_sku, r]));
    for (const s of sums) {
      const ps = pieces[s.component_sku];
      if (!ps?.length) continue;   // ไม่ใช่ผ้าที่มีชิ้นตัด
      const old = ex.get(s.component_sku);
      if (!s.complete || s.actual_per_unit == null) {
        if (old) await admin.from("fabric_cut_checks").update({ is_active: false }).eq("id", old.id);
        continue;
      }
      if (old && Number(old.actual_per_unit) === s.actual_per_unit && Number(old.actual_qty) === Number(mo.good_qty)) continue;
      if (old) await admin.from("fabric_cut_checks").update({ is_active: false }).eq("id", old.id);
      await admin.from("fabric_cut_checks").insert({
        product_sku: mo.product_sku, component_sku: s.component_sku, pieces_fp: piecesFingerprint(ps), unit: s.uom,
        est_per_unit: s.std_per_unit, actual_per_unit: s.actual_per_unit, actual_total: s.net, actual_qty: Math.round(Number(mo.good_qty)),
        variance_pct: s.variance_pct, mo_no: mo.mo_no, note: `แท็บใช้จริง ${mo.mo_no}${s.lots.length ? ` · ล็อต ${s.lots.join(", ")}` : ""}`,
        measured_by: actor.id, measured_by_name: actor.name,
      });
    }
  } catch (e) { console.error("[mo-usage] sync fabric_cut_checks:", e instanceof Error ? e.message : e); }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return bad("รหัสใบสั่งผลิตไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const mo = await loadMo(admin, id);
  if (!mo) return bad("ไม่พบใบสั่งผลิต", 404);
  try {
    const [{ std, entries, pieces }, whRes] = await Promise.all([
      loadAll(admin, mo),
      admin.from("erp_playground_warehouses").select("id, code, name").eq("active", true).order("code"),
    ]);
    return NextResponse.json({ data: { mo, std, entries, fabric_skus: Object.keys(pieces), warehouses: whRes.data ?? [] }, error: null });
  } catch { return bad("โหลดข้อมูลใช้จริงไม่สำเร็จ ลองใหม่อีกครั้ง", 500); }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return bad("รหัสใบสั่งผลิตไม่ถูกต้อง");
  const b = await request.json().catch(() => null) as { rows?: unknown[]; warehouse_id?: unknown; post_stock?: unknown } | null;
  const kinds = new Set(USAGE_KINDS.map((k) => k.key));
  const rows = (Array.isArray(b?.rows) ? b!.rows : []).slice(0, 200).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const w = Number(o.actual_width_cm);
    return {
      component_sku: txt(o.component_sku, 80), kind: txt(o.kind, 20), qty: Math.round(Number(o.qty) * 10000) / 10000,
      uom: txt(o.uom, 20) || null, lot_no: txt(o.lot_no, 60) || null, actual_width_cm: w > 0 && w < 1000 ? Math.round(w * 100) / 100 : null,
      note: txt(o.note, 300) || null, client_key: txt(o.client_key, 120),
      post_stock: !!b?.post_stock && (o.kind === "issue" || o.kind === "return"),
    };
  });
  if (rows.length === 0) return bad("ยังไม่มีรายการให้บันทึก");
  for (const r of rows) {
    if (!r.component_sku) return bad("ไม่รู้ว่าเป็นวัสดุตัวไหน");
    if (!kinds.has(r.kind as never)) return bad("ชนิดรายการไม่ถูกต้อง");
    if (!(r.qty > 0)) return bad("จำนวนต้องมากกว่า 0");
    if (r.client_key.length < 8) return bad("ข้อมูลไม่ครบ ลองกดบันทึกใหม่");
  }
  const wh = txt(b?.warehouse_id, 40);
  if (b?.post_stock && rows.some((r) => r.post_stock) && !isUuid(wh)) return bad("เลือกคลังก่อน (ปรับสต็อกด้วย)");
  const admin = supabaseAdmin();
  const mo = await loadMo(admin, id);
  if (!mo) return bad("ไม่พบใบสั่งผลิต", 404);
  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.rpc("erp_mo_usage_post", {
    p_mo_id: id, p_rows: rows, p_warehouse_id: isUuid(wh) ? wh : null, p_actor: actor.name ?? actor.email ?? "system", p_actor_id: actor.id,
  });
  if (error) return bad(/[ก-๙]/.test(error.message) ? error.message : "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 400);
  const res = data as { inserted: number; duplicates: number; stock_posted: number };
  if (res.inserted > 0) {
    await writeAudit(admin, { action: "create", entityType: "mo_material_usage", entityId: id, actorId: actor.id, actorName: actor.name,
      metadata: { code: mo.mo_no, name: `${mo.mo_no} · บันทึกใช้จริง ${res.inserted} รายการ`, rows: rows.map((r) => ({ sku: r.component_sku, kind: r.kind, qty: r.qty, uom: r.uom, lot: r.lot_no })), stock_posted: res.stock_posted, warehouse_id: isUuid(wh) ? wh : null } });
    await syncCutChecks(admin, mo, actor);
  }
  return NextResponse.json({ data: res, error: null });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return bad("รหัสใบสั่งผลิตไม่ถูกต้อง");
  const b = await request.json().catch(() => null) as Record<string, unknown> | null;
  const patch: Record<string, number | null> = {};
  for (const k of ["cut_qty", "good_qty"] as const) {
    if (!b || !(k in b)) continue;
    if (b[k] === null || b[k] === "") { patch[k] = null; continue; }
    const n = Number(b[k]);
    if (!Number.isFinite(n) || n < 0 || n > 10_000_000) return bad(k === "good_qty" ? "จำนวนดีต้องเป็นตัวเลข 0 ขึ้นไป" : "จำนวนตัดต้องเป็นตัวเลข 0 ขึ้นไป");
    patch[k] = Math.round(n * 100) / 100;
  }
  if (Object.keys(patch).length === 0) return bad("ไม่มีอะไรเปลี่ยน");
  const admin = supabaseAdmin();
  const mo = await loadMo(admin, id);
  if (!mo) return bad("ไม่พบใบสั่งผลิต", 404);
  const { error } = await admin.from("manufacturing_orders").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  const actor = await requestActor(supabaseFromRequest(request));
  const before = { cut_qty: mo.cut_qty, good_qty: mo.good_qty };
  await writeAudit(admin, { action: "update", entityType: "manufacturing_orders", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { code: mo.mo_no, name: `${mo.mo_no} · จำนวนตัด/ดี`, changes: auditDiff(before, { ...before, ...patch }) } });
  await syncCutChecks(admin, { ...mo, ...patch }, actor);
  return NextResponse.json({ data: patch, error: null });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  const sp = new URL(request.url).searchParams;
  const entry = sp.get("entry") ?? "";
  const restore = sp.get("restore") === "1";
  if (!isUuid(id) || !isUuid(entry)) return bad("รหัสไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const mo = await loadMo(admin, id);
  if (!mo) return bad("ไม่พบใบสั่งผลิต", 404);
  const { data: row } = await admin.from("mo_material_usage").select("id, mo_no, component_sku, kind, qty, uom").eq("id", entry).maybeSingle();
  if (!row || (row as { mo_no: string }).mo_no !== mo.mo_no) return bad("ไม่พบรายการนี้ในใบสั่งผลิตนี้", 404);
  const actor = await requestActor(supabaseFromRequest(request));
  const { error } = await admin.rpc("erp_mo_usage_void", { p_id: entry, p_actor: actor.name ?? actor.email ?? "system", p_restore: restore });
  if (error) return bad(/[ก-๙]/.test(error.message) ? error.message : "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", 400);
  const r = row as { component_sku: string; kind: string; qty: number; uom: string | null };
  await writeAudit(admin, { action: restore ? "restore" : "delete", entityType: "mo_material_usage", entityId: entry, actorId: actor.id, actorName: actor.name,
    metadata: { code: mo.mo_no, name: `${mo.mo_no} · ${r.component_sku}`, kind: r.kind, qty: r.qty, uom: r.uom } });
  await syncCutChecks(admin, mo, actor);
  return NextResponse.json({ data: { id: entry, active: restore }, error: null });
}
