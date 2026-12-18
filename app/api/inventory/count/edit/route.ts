/**
 * /api/inventory/count/edit — แก้รายการที่บันทึกแล้วในรอบนับ · Parent ของสินค้าใหม่ · ประวัติ/ย้อนกลับ (สเปกนับสต๊อก ข้อ 4 · 5 · ภาคผนวก D)
 * แยกจาก /api/inventory/count (หลายงานแก้ไฟล์นั้นพร้อมกัน) · กติกา pure = lib/count-item-edit.ts
 *
 * GET  ?count_id=                       → { masters: SkuMaster[], drafts: CountDraft[], new_parents: {new_item_id → parent}, uoms }
 * GET  ?history=1&count_id=&product_id= | &new_item_id=  → ประวัติการแก้ของสินค้านั้นในรอบ (audit_logs)
 * POST { action }
 *   save_draft        {count_id, product_id, data}           ร่างที่แก้ (ยังไม่ทับ SKU หลัก) · data ว่าง = ลบร่าง (เก็บประวัติ)
 *   update_line       {line_id, qty?, location_code?, note?} แก้จำนวน/ย้ายช่อง/โน้ต ของผลนับ
 *   split_line        {line_id, parts:[{location_code, qty}]}  จัดผลนับ "ทั้งชั้น/ทั้งตู้" ลงช่องจริง (แบ่งจำนวนได้ · ย้อนได้)
 *   revert            {audit_id}                             ย้อนรายการประวัติ (ร่าง / ผลนับ / Parent ของสินค้าใหม่)
 *   attach_images     {product_id, keys[]}                   ตอนอัปเดต SKU หลัก: แนบรูปในร่างเข้าแกลเลอรี SKU (ไม่อัปโหลดซ้ำ)
 *   mark_synced       {count_id, product_id, changes[]}      จดว่าอัปเดต SKU หลักแล้ว (+ ประวัติ เก่า → ใหม่)
 *   set_new_item_parent {new_item_id, parent_sku_id|null}    จำ Parent ให้สินค้าใหม่ (ผูกตอนได้ SKU จริง)
 * สิทธิ์: ร่าง/ผลนับ = stock.view (คนนับ) · ส่ง SKU หลัก = products.edit (+ files.upload ถ้ามีรูป) · Parent = products.edit
 *   การเขียน SKU หลักจริง (ฟิลด์/ร้าน/ลบรูป/รูปหลัก/แม่ของ SKU) = หน้าเว็บเรียก API กลางเดิม → ได้เวอร์ชัน + audit + สิทธิ์ระดับฟิลด์ของระบบเดิม
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, writeAuditId, auditDiff } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { EDIT_FIELDS, type CountDraft, type DraftData } from "@/lib/count-item-edit";
import { loadSkuMasters } from "@/lib/count-item-edit-server";
import { isTrialCount, TRIAL_BLOCK_MSG } from "@/lib/stock-count-trial-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
const DRAFT_KEYS = new Set<string>([...EDIT_FIELDS.map((f) => f.key), "images_add", "images_remove", "primary"]);
const isUuid = (s: unknown) => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);

async function lockedReason(admin: Admin, countId: unknown): Promise<string | null> {
  if (!isUuid(countId)) return "ไม่พบรอบนับ";
  const { data } = await admin.from("erp_stock_counts").select("status, count_no").eq("id", String(countId)).maybeSingle();
  if (!data) return "ไม่พบรอบนับ";
  if (data.status === "cancelled") return `รอบนับ ${data.count_no ?? ""} ถูกยกเลิกแล้ว — เปิดกลับมานับต่อก่อนถึงจะแก้ได้`;
  if (data.status === "applied") return `รอบนับ ${data.count_no ?? ""} ปรับสต๊อกไปแล้ว แก้ไม่ได้`;
  return null;
}

/** ทำ data ร่างให้สะอาด: เก็บเฉพาะ key ที่รู้จัก · รูปเป็นรายการ key/ id */
function cleanDraft(raw: unknown): DraftData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!DRAFT_KEYS.has(k)) continue;
    if (k === "images_add") { if (Array.isArray(v)) out[k] = v.filter((x) => x && typeof (x as { key?: unknown }).key === "string").map((x) => ({ key: String((x as { key: string }).key) })); continue; }
    if (k === "images_remove") { if (Array.isArray(v)) out[k] = v.filter(isUuid).map(String); continue; }
    if (k === "primary") { if (typeof v === "string" && /^(a|k):/.test(v)) out[k] = v; continue; }
    if (v === null || typeof v === "string" || (typeof v === "number" && isFinite(v))) out[k] = typeof v === "string" ? v.slice(0, 4000) : v;
  }
  return out as DraftData;
}
/** ร่าง → ก้อนแบนสำหรับ auditDiff (รูปเป็นจำนวน) */
function flatDraft(d: DraftData | null | undefined): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const f of EDIT_FIELDS) o[f.key] = d?.[f.key] ?? null;
  o.images_add = d?.images_add?.length ?? 0;
  o.images_remove = d?.images_remove?.length ?? 0;
  o.primary = d?.primary ?? null;
  return o;
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const q = new URL(request.url).searchParams;
  const countId = q.get("count_id");
  if (!isUuid(countId)) return NextResponse.json({ error: "ไม่พบรอบนับ" }, { status: 400 });

  if (q.get("history") === "1") {
    const productId = q.get("product_id"), newItemId = q.get("new_item_id");
    let lq = admin.from("erp_stock_count_lines").select("id").eq("count_id", countId as string);
    lq = isUuid(productId) ? lq.eq("product_id", productId as string) : isUuid(newItemId) ? lq.eq("new_item_id", newItemId as string) : lq.eq("id", "00000000-0000-0000-0000-000000000000");
    const { data: ls } = await lq.limit(500);
    const ids = ((ls ?? []) as { id: string }[]).map((l) => l.id);
    if (isUuid(productId)) {
      const { data: d } = await admin.from("erp_stock_count_item_drafts").select("id").eq("count_id", countId as string).eq("product_id", productId as string).maybeSingle();
      if (d?.id) ids.push(String(d.id));
    }
    if (isUuid(newItemId)) ids.push(String(newItemId));
    if (!ids.length) return NextResponse.json({ history: [], error: null });
    const { data, error } = await admin.from("audit_logs").select("id, action, entity_type, entity_id, metadata, created_at")
      .in("entity_id", ids).order("created_at", { ascending: false }).limit(100);
    if (error) return NextResponse.json({ error: "โหลดประวัติไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
    // ลบผลนับ/ย้อนแล้ว = ย้อนซ้ำไม่ได้ (กันย้อนทับของใหม่)
    const reverted = new Set(((data ?? []) as { metadata: Record<string, unknown> | null }[]).map((r) => r.metadata?.reverted_audit_id).filter(Boolean) as string[]);
    const history = ((data ?? []) as { id: string; action: string; entity_type: string; metadata: Record<string, unknown> | null; created_at: string }[]).map((r) => ({
      id: r.id, action: r.action, entity_type: r.entity_type, created_at: r.created_at,
      actor: (r.metadata?.actor as string) ?? null, changes: (r.metadata?.changes as unknown[]) ?? [],
      location_code: (r.metadata?.location_code as string) ?? null,
      can_revert: !!r.metadata?.revert && !reverted.has(r.id),
      reverted: reverted.has(r.id),
    }));
    return NextResponse.json({ history, error: null });
  }

  // หน้านับ: ข้อมูล SKU หลัก + ร่าง ของสินค้าที่กำลังนับ (ยังไม่มีผลนับก็ได้) — แถบข้อมูลสินค้าใต้รายการ
  if (q.get("product_ids") != null) {
    const ids = [...new Set((q.get("product_ids") ?? "").split(",").filter(isUuid))].slice(0, 100);
    if (!ids.length) return NextResponse.json({ masters: [], drafts: [], error: null });
    try {
      const [masters, { data: drafts }] = await Promise.all([
        loadSkuMasters(admin, ids),
        admin.from("erp_stock_count_item_drafts").select("id, count_id, product_id, data, synced_at, synced_by, updated_by, updated_at").eq("count_id", countId as string).in("product_id", ids).is("deleted_at", null),
      ]);
      return NextResponse.json({ masters, drafts: drafts ?? [], error: null });
    } catch (e) {
      console.error("[count/edit GET product_ids]", e);
      return NextResponse.json({ error: "โหลดข้อมูลสินค้าไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
    }
  }

  const lines = await fetchAllPages<{ product_id: string | null; new_item_id: string | null; counted_qty: number | null }>((from, to) =>
    admin.from("erp_stock_count_lines").select("product_id, new_item_id, counted_qty").eq("count_id", countId as string).order("id", { ascending: true }).range(from, to));
  const skuIds = [...new Set(lines.filter((l) => l.product_id && l.counted_qty != null).map((l) => l.product_id as string))];
  try {
    const [masters, { data: drafts }, { data: newItems }] = await Promise.all([
      loadSkuMasters(admin, skuIds),
      admin.from("erp_stock_count_item_drafts").select("id, count_id, product_id, data, synced_at, synced_by, updated_by, updated_at").eq("count_id", countId as string).is("deleted_at", null),
      admin.from("erp_stock_count_new_items").select("id, parent_sku_id").eq("count_id", countId as string).is("deleted_at", null).not("parent_sku_id", "is", null),
    ]);
    const pids = [...new Set(((newItems ?? []) as { parent_sku_id: string }[]).map((n) => n.parent_sku_id))];
    const { data: ps } = pids.length ? await admin.from("parent_skus_v2").select("id, code, name_th").in("id", pids) : { data: [] };
    const pm = new Map(((ps ?? []) as { id: string; code: string; name_th: string | null }[]).map((p) => [p.id, p]));
    const new_parents: Record<string, { id: string; code: string; name: string | null }> = {};
    for (const n of (newItems ?? []) as { id: string; parent_sku_id: string }[]) {
      const p = pm.get(n.parent_sku_id); if (p) new_parents[n.id] = { id: p.id, code: p.code, name: p.name_th };
    }
    // ชื่อหน่วย/ร้าน ที่ร่างอ้างถึง (ไว้โชว์ เก่า → ใหม่ เป็นชื่อ ไม่ใช่รหัส)
    const ds = (drafts ?? []) as unknown as CountDraft[];
    const uomIds = [...new Set([...masters.map((m) => m.uom_id), ...ds.map((d) => d.data?.uom_id as string | null)].filter(Boolean))] as string[];
    const partnerIds = [...new Set(ds.map((d) => d.data?.buy_partner_id as string | null).filter(Boolean))] as string[];
    const [{ data: uoms }, { data: partners }] = await Promise.all([
      uomIds.length ? admin.from("uoms").select("id, name_th, name").in("id", uomIds) : Promise.resolve({ data: [] }),
      partnerIds.length ? admin.from("partners_v2").select("id, display_name, name_th").in("id", partnerIds) : Promise.resolve({ data: [] }),
    ]);
    const uomNames: Record<string, string> = {};
    for (const u of (uoms ?? []) as { id: string; name_th: string | null; name: string | null }[]) uomNames[u.id] = u.name_th || u.name || "";
    const partnerNames: Record<string, string> = {};
    for (const m of masters) if (m.seller_partner_id && m.seller_name) partnerNames[m.seller_partner_id] = m.seller_name;
    for (const p of (partners ?? []) as { id: string; display_name: string | null; name_th: string | null }[]) partnerNames[p.id] = p.display_name || p.name_th || "";
    return NextResponse.json({ masters, drafts: ds, new_parents, uom_names: uomNames, partner_names: partnerNames, error: null });
  } catch (e) {
    console.error("[count/edit GET]", e);
    return NextResponse.json({ error: "โหลดข้อมูลสินค้าไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const action = String(body.action ?? "");
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = user?.email ?? null;
  const who = { actorId: user?.id ?? null, actorName: actor };

  // ── ร่างที่แก้ในรอบ ──
  if (action === "save_draft") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const countId = body.count_id, productId = body.product_id;
    if (!isUuid(productId)) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 400 });
    const locked = await lockedReason(admin, countId); if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    const data = cleanDraft(body.data);
    if (!data) return NextResponse.json({ error: "ข้อมูลที่แก้ไม่ถูกต้อง" }, { status: 400 });
    const { data: before } = await admin.from("erp_stock_count_item_drafts").select("*").eq("count_id", String(countId)).eq("product_id", String(productId)).maybeSingle();
    const empty = Object.keys(data).length === 0;
    const now = new Date().toISOString();
    const row = { count_id: String(countId), product_id: String(productId), data, synced_at: null, synced_by: null, updated_by: actor, updated_at: now, deleted_at: empty ? now : null };
    const { data: saved, error } = before
      ? await admin.from("erp_stock_count_item_drafts").update(row).eq("id", before.id).select("*").single()
      : await admin.from("erp_stock_count_item_drafts").insert({ ...row, created_by: actor }).select("*").single();
    if (error) return NextResponse.json({ error: "บันทึกที่แก้ไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    const prevData = before && !before.deleted_at ? (before.data as DraftData) : null;
    const changes = auditDiff(flatDraft(prevData), flatDraft(empty ? null : data));
    const auditId = changes.length
      ? await writeAuditId(admin, { action: "count_draft_save", entityType: "erp_stock_count_item_drafts", entityId: String(saved.id), ...who,
          metadata: { count_id: countId, product_id: productId, changes, revert: { kind: "draft", draft_id: saved.id, data: prevData } } })
      : null;
    return NextResponse.json({ draft: empty ? null : saved, audit_id: auditId, error: null });
  }

  // ── แก้จำนวน / ย้ายช่อง / โน้ต ของผลนับ ──
  if (action === "update_line") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    if (!isUuid(body.line_id)) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 400 });
    const { data: line } = await admin.from("erp_stock_count_lines").select("*").eq("id", String(body.line_id)).maybeSingle();
    if (!line) return NextResponse.json({ error: "ไม่พบรายการ (อาจถูกลบไปแล้ว)" }, { status: 404 });
    const locked = await lockedReason(admin, line.count_id); if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    const patch: Record<string, unknown> = {};
    if ("qty" in body) {
      const q = Number(body.qty);
      if (body.qty === null || body.qty === "" || !isFinite(q) || q < 0) return NextResponse.json({ error: "จำนวนที่นับต้องเป็น 0 ขึ้นไป" }, { status: 400 });
      patch.counted_qty = q;
    }
    if ("location_code" in body) {
      const loc = typeof body.location_code === "string" ? body.location_code.trim().toUpperCase().replace(/\s+/g, "") || null : null;
      if (loc !== (line.location_code ?? null)) {
        // 1 รอบ × 1 สินค้า × 1 ช่อง = 1 บรรทัด → ช่องปลายทางมีอยู่แล้ว ต้องแก้ที่บรรทัดนั้นแทน
        let cq = admin.from("erp_stock_count_lines").select("id, counted_qty").eq("count_id", line.count_id).neq("id", line.id);
        cq = line.product_id ? cq.eq("product_id", line.product_id) : cq.eq("new_item_id", line.new_item_id).is("product_id", null);
        cq = loc ? cq.eq("location_code", loc) : cq.is("location_code", null);
        const { data: clash } = await cq.limit(1).maybeSingle();
        if (clash) return NextResponse.json({ error: `ช่อง ${loc ?? "ยังไม่มีบนผัง"} มีผลนับสินค้านี้อยู่แล้ว (${Number(clash.counted_qty ?? 0)}) — แก้จำนวนที่รายการนั้นแทน หรือลบรายการนี้` }, { status: 409 });
      }
      patch.location_code = loc;
    }
    if ("note" in body) patch.note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (line as Record<string, unknown>)[k] ?? null]));
    const changes = auditDiff(before, patch);
    if (!changes.length) return NextResponse.json({ line, error: null });
    const { data: after, error } = await admin.from("erp_stock_count_lines").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", line.id).select("*").single();
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    const auditId = await writeAuditId(admin, { action: "count_line_edit", entityType: "erp_stock_count_lines", entityId: String(line.id), ...who,
      metadata: { count_id: line.count_id, product_sku: line.product_sku, location_code: after.location_code, changes, revert: { kind: "line", line_id: line.id, patch: before } } });
    return NextResponse.json({ line: after, audit_id: auditId, before, error: null });
  }

  // ── จัดผลนับทั้งชั้น/ทั้งตู้ ลงช่องจริง (2026-12-18) ──
  //   ช่องปลายทางมีผลนับสินค้านี้อยู่แล้ว = บวกเพิ่ม · ไม่มี = สร้างบรรทัดใหม่ · ที่เหลือค้างอยู่ที่รหัสกลุ่ม (หมด = ลบบรรทัดกลุ่ม)
  if (action === "split_line") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    if (!isUuid(body.line_id)) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 400 });
    const { data: line } = await admin.from("erp_stock_count_lines").select("*").eq("id", String(body.line_id)).maybeSingle();
    if (!line) return NextResponse.json({ error: "ไม่พบรายการ (อาจถูกลบไปแล้ว)" }, { status: 404 });
    const locked = await lockedReason(admin, line.count_id); if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    const raw = Array.isArray(body.parts) ? (body.parts as { location_code?: unknown; qty?: unknown }[]) : [];
    const parts = new Map<string, number>();
    for (const p of raw.slice(0, 50)) {
      const code = typeof p.location_code === "string" ? p.location_code.trim().toUpperCase().replace(/\s+/g, "") : "";
      const q = Number(p.qty);
      if (!code || !isFinite(q) || q <= 0) continue;
      if (/-0$/.test(code)) return NextResponse.json({ error: `เลือกช่องจริง ไม่ใช่ทั้งชั้น (${code})` }, { status: 400 });
      if (code === line.location_code) continue;
      parts.set(code, (parts.get(code) ?? 0) + q);
    }
    if (!parts.size) return NextResponse.json({ error: "ยังไม่ได้ใส่ช่องและจำนวน" }, { status: 400 });
    const have = Number(line.counted_qty ?? 0);
    const sum = [...parts.values()].reduce((a, b) => a + b, 0);
    if (sum > have + 1e-9) return NextResponse.json({ error: `จัดเกินที่นับไว้ (${sum} จาก ${have})` }, { status: 400 });
    const now = new Date().toISOString();
    const created: string[] = [], bumped: { id: string; prev: number }[] = [];
    for (const [code, q] of parts) {
      let cq = admin.from("erp_stock_count_lines").select("id, counted_qty").eq("count_id", line.count_id).eq("location_code", code);
      cq = line.product_id ? cq.eq("product_id", line.product_id) : cq.eq("new_item_id", line.new_item_id).is("product_id", null);
      const { data: ex } = await cq.limit(1).maybeSingle();
      if (ex) {
        const prev = Number(ex.counted_qty ?? 0);
        const { error } = await admin.from("erp_stock_count_lines").update({ counted_qty: prev + q, counted_by: actor, counted_at: now, updated_at: now }).eq("id", ex.id);
        if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
        bumped.push({ id: String(ex.id), prev });
      } else {
        const { data: ins, error } = await admin.from("erp_stock_count_lines").insert({
          count_id: line.count_id, product_id: line.product_id, product_sku: line.product_sku, product_name: line.product_name, system_qty: line.system_qty,
          new_item_id: line.new_item_id, system_snap_at: line.system_snap_at, location_code: code, counted_qty: q, counted_by: actor, counted_at: now,
        }).select("id").single();
        if (error || !ins) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
        created.push(String(ins.id));
      }
    }
    const left = Math.round((have - sum) * 1000) / 1000;
    const drop = left <= 0 && !Number(line.damaged_qty) && !Number(line.sample_qty);
    const { error: e2 } = drop
      ? await admin.from("erp_stock_count_lines").delete().eq("id", line.id)
      : await admin.from("erp_stock_count_lines").update({ counted_qty: left, updated_at: now }).eq("id", line.id);
    if (e2) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    const auditId = await writeAuditId(admin, { action: "count_line_split", entityType: "erp_stock_count_lines", entityId: String(line.id), ...who,
      metadata: { count_id: line.count_id, product_sku: line.product_sku, location_code: line.location_code,
        changes: [{ field: "location_code", old: `${line.location_code} × ${have}`, new: [...parts].map(([c, q]) => `${c} × ${q}`).join(", ") + (drop ? "" : ` · เหลือ ${left}`) }],
        revert: { kind: "split", orig: line, dropped: drop, created, bumped } } });
    return NextResponse.json({ ok: true, left: drop ? 0 : left, audit_id: auditId, error: null });
  }

  // ── ย้อนรายการในประวัติ ──
  if (action === "revert") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    if (!isUuid(body.audit_id)) return NextResponse.json({ error: "ไม่พบประวัติ" }, { status: 400 });
    const { data: log } = await admin.from("audit_logs").select("id, action, metadata").eq("id", String(body.audit_id)).maybeSingle();
    const meta = (log?.metadata ?? {}) as Record<string, unknown>;
    const rv = meta.revert as Record<string, unknown> | undefined;
    if (!log || !rv) return NextResponse.json({ error: "รายการนี้ย้อนไม่ได้" }, { status: 400 });
    const { data: done } = await admin.from("audit_logs").select("id").eq("metadata->>reverted_audit_id", String(log.id)).limit(1).maybeSingle();
    if (done) return NextResponse.json({ error: "รายการนี้ย้อนไปแล้ว" }, { status: 409 });
    const locked = await lockedReason(admin, meta.count_id); if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    const now = new Date().toISOString();
    if (rv.kind === "line") {
      const { data: cur } = await admin.from("erp_stock_count_lines").select("*").eq("id", String(rv.line_id)).maybeSingle();
      if (!cur) return NextResponse.json({ error: "ผลนับนี้ถูกลบไปแล้ว ย้อนไม่ได้" }, { status: 404 });
      const patch = rv.patch as Record<string, unknown>;
      const before = Object.fromEntries(Object.keys(patch).map((k) => [k, (cur as Record<string, unknown>)[k] ?? null]));
      const { error } = await admin.from("erp_stock_count_lines").update({ ...patch, updated_at: now }).eq("id", cur.id);
      if (error) return NextResponse.json({ error: error.message.includes("uq_scl") ? "ช่องเดิมมีผลนับสินค้านี้แล้ว ย้อนไม่ได้" : "ย้อนไม่สำเร็จ" }, { status: 409 });
      await writeAudit(admin, { action: "count_line_edit", entityType: "erp_stock_count_lines", entityId: String(cur.id), ...who,
        metadata: { count_id: cur.count_id, product_sku: cur.product_sku, changes: auditDiff(before, patch), reverted_audit_id: log.id } });
    } else if (rv.kind === "split") {
      const orig = rv.orig as Record<string, unknown>;
      const created = (rv.created as string[] | undefined) ?? [];
      if (created.length) await admin.from("erp_stock_count_lines").delete().in("id", created);
      for (const b of (rv.bumped as { id: string; prev: number }[] | undefined) ?? []) await admin.from("erp_stock_count_lines").update({ counted_qty: b.prev, updated_at: now }).eq("id", b.id);
      const { error } = rv.dropped
        ? await admin.from("erp_stock_count_lines").insert(orig)
        : await admin.from("erp_stock_count_lines").update({ counted_qty: orig.counted_qty, updated_at: now }).eq("id", String(orig.id));
      if (error) return NextResponse.json({ error: "ย้อนไม่สำเร็จ" }, { status: 500 });
      await writeAudit(admin, { action: "count_line_split", entityType: "erp_stock_count_lines", entityId: String(orig.id), ...who,
        metadata: { count_id: orig.count_id, product_sku: orig.product_sku, changes: [{ field: "location_code", old: "จัดลงช่องแล้ว", new: String(orig.location_code) }], reverted_audit_id: log.id } });
    } else if (rv.kind === "draft") {
      const { data: cur } = await admin.from("erp_stock_count_item_drafts").select("*").eq("id", String(rv.draft_id)).maybeSingle();
      if (!cur) return NextResponse.json({ error: "ไม่พบร่าง" }, { status: 404 });
      const prev = (rv.data as DraftData | null) ?? null;
      const { error } = await admin.from("erp_stock_count_item_drafts").update({ data: prev ?? {}, deleted_at: prev ? null : now, synced_at: null, updated_by: actor, updated_at: now }).eq("id", cur.id);
      if (error) return NextResponse.json({ error: "ย้อนไม่สำเร็จ" }, { status: 500 });
      await writeAudit(admin, { action: "count_draft_save", entityType: "erp_stock_count_item_drafts", entityId: String(cur.id), ...who,
        metadata: { count_id: cur.count_id, product_id: cur.product_id, changes: auditDiff(flatDraft(cur.deleted_at ? null : (cur.data as DraftData)), flatDraft(prev)), reverted_audit_id: log.id } });
    } else if (rv.kind === "new_parent") {
      const { error } = await admin.from("erp_stock_count_new_items").update({ parent_sku_id: (rv.parent_sku_id as string | null) ?? null, updated_at: now }).eq("id", String(rv.new_item_id));
      if (error) return NextResponse.json({ error: "ย้อนไม่สำเร็จ" }, { status: 500 });
      await writeAudit(admin, { action: "count_new_item_parent", entityType: "erp_stock_count_new_items", entityId: String(rv.new_item_id), ...who,
        metadata: { count_id: meta.count_id, changes: auditDiff({ parent_sku_id: null }, { parent_sku_id: rv.parent_sku_id ?? null }), reverted_audit_id: log.id } });
    } else return NextResponse.json({ error: "รายการนี้ย้อนไม่ได้" }, { status: 400 });
    return NextResponse.json({ ok: true, error: null });
  }

  // ── อัปเดต SKU หลัก: แนบรูปในร่างเข้าแกลเลอรี SKU (ชี้ไฟล์เดิม ไม่อัปโหลดซ้ำ) ──
  if (action === "attach_images") {
    const denied = (await guardApi(request, "products.edit")) ?? (await guardApi(request, "files.upload")); if (denied) return denied;
    const productId = body.product_id;
    const keys = Array.isArray(body.keys) ? [...new Set(body.keys.filter((k): k is string => typeof k === "string" && k.startsWith("stock-count/")))] : [];
    if (!isUuid(productId) || !keys.length) return NextResponse.json({ error: "ไม่มีรูปที่จะแนบ" }, { status: 400 });
    if (await isTrialCount(admin, isUuid(body.count_id) ? String(body.count_id) : null)) return NextResponse.json({ error: TRIAL_BLOCK_MSG }, { status: 400 });
    const db = supabaseFromRequest(request);
    const out: { key: string; id: string | null }[] = [];
    for (const key of keys) {
      const name = key.split("/").pop() || "photo.jpg";
      const { error } = await db.rpc("erp_playground_attachments_add", {
        p_entity_type: "skus_v2", p_entity_id: String(productId), p_file_name: name, p_file_path: key,
        p_public_url: `/api/r2-image?key=${encodeURIComponent(key)}`, p_content_type: "image/jpeg", p_size_bytes: null, p_uploaded_by: actor,
      });
      if (error) return NextResponse.json({ error: `แนบรูปไม่สำเร็จ: ${error.message}`, attached: out }, { status: 500 });
      const { data: a } = await admin.from("erp_playground_attachments").select("id").eq("entity_type", "skus_v2").eq("entity_id", String(productId)).eq("file_path", key).order("created_at", { ascending: false }).limit(1).maybeSingle();
      out.push({ key, id: (a?.id as string) ?? null });
    }
    await writeAudit(admin, { action: "attach_images", entityType: "skus_v2", entityId: String(productId), ...who, metadata: { source: "stock_count", keys } });
    return NextResponse.json({ attached: out, error: null });
  }

  // ── อัปเดต SKU หลักเสร็จ → จดว่าส่งแล้ว + ประวัติ เก่า → ใหม่ ──
  if (action === "mark_synced") {
    const denied = await guardApi(request, "products.edit"); if (denied) return denied;
    if (await isTrialCount(admin, isUuid(body.count_id) ? String(body.count_id) : null)) return NextResponse.json({ error: TRIAL_BLOCK_MSG }, { status: 400 });
    const { data: d } = await admin.from("erp_stock_count_item_drafts").select("*").eq("count_id", String(body.count_id)).eq("product_id", String(body.product_id)).maybeSingle();
    if (!d) return NextResponse.json({ error: "ไม่พบร่าง" }, { status: 404 });
    const now = new Date().toISOString();
    // ส่งแล้ว = ล้างรายการรูปในร่าง (รูปเข้าแกลเลอรี SKU แล้ว) · ช่องข้อมูลเก็บไว้ดูย้อนหลัง
    const data = { ...(d.data as DraftData) }; delete data.images_add; delete data.images_remove; delete data.primary;
    const { error } = await admin.from("erp_stock_count_item_drafts").update({ data, synced_at: now, synced_by: actor, updated_at: now }).eq("id", d.id);
    if (error) return NextResponse.json({ error: "จดสถานะไม่สำเร็จ" }, { status: 500 });
    const changes = Array.isArray(body.changes) ? (body.changes as { field?: string; old?: unknown; new?: unknown }[]).slice(0, 50) : [];
    await writeAudit(admin, { action: "count_master_sync", entityType: "erp_stock_count_item_drafts", entityId: String(d.id), ...who,
      metadata: { count_id: d.count_id, product_id: d.product_id, changes, images: body.images ?? null } });
    return NextResponse.json({ ok: true, error: null });
  }

  // ── สินค้าใหม่ (ยังไม่มี SKU) จำ Parent ไว้ก่อน ──
  if (action === "set_new_item_parent") {
    const denied = await guardApi(request, "products.edit"); if (denied) return denied;
    if (!isUuid(body.new_item_id)) return NextResponse.json({ error: "ไม่พบสินค้าใหม่" }, { status: 400 });
    const parentId = isUuid(body.parent_sku_id) ? String(body.parent_sku_id) : null;
    const { data: it } = await admin.from("erp_stock_count_new_items").select("id, count_id, temp_code, parent_sku_id, status").eq("id", String(body.new_item_id)).is("deleted_at", null).maybeSingle();
    if (!it) return NextResponse.json({ error: "ไม่พบสินค้าใหม่ (อาจถูกลบไปแล้ว)" }, { status: 404 });
    if (it.status !== "pending") return NextResponse.json({ error: `${it.temp_code} เชื่อม SKU จริงแล้ว — ใส่ Parent ที่ SKU แทน` }, { status: 400 });
    const locked = await lockedReason(admin, it.count_id); if (locked) return NextResponse.json({ error: locked }, { status: 400 });
    if ((it.parent_sku_id ?? null) === parentId) return NextResponse.json({ ok: true, error: null });
    const { error } = await admin.from("erp_stock_count_new_items").update({ parent_sku_id: parentId, updated_at: new Date().toISOString() }).eq("id", it.id);
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
    await writeAudit(admin, { action: "count_new_item_parent", entityType: "erp_stock_count_new_items", entityId: String(it.id), ...who,
      metadata: { count_id: it.count_id, temp_code: it.temp_code, changes: auditDiff({ parent_sku_id: it.parent_sku_id ?? null }, { parent_sku_id: parentId }), revert: { kind: "new_parent", new_item_id: it.id, parent_sku_id: it.parent_sku_id ?? null } } });
    return NextResponse.json({ ok: true, error: null });
  }

  return NextResponse.json({ error: "action ไม่รองรับ" }, { status: 400 });
}
