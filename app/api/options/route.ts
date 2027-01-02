/**
 * /api/options — ตัวจัดการตัวเลือกกลาง (แท็ก · ประเภท · สี · หน่วย) ดู lib/option-kinds.ts
 *   GET  ?kind=tag|type|color|uom[&usage=1][&archived=1] → { items: OptionItem[], groups?: [...] }
 *   POST { op: create | rename | merge | archive | restore | set_color | set_prefix | bulk_tag | undo, ... }
 *        ทุกครั้งลง audit (changes) และคืน audit_id ไว้กด "ย้อนกลับ" (op: undo)
 * สิทธิ์: อ่าน products.view · สร้างตัวเลือกใหม่ / ติด-ถอดแท็ก = products.edit
 *        เปลี่ยนชื่อ · รวม · ลบ (เก็บเข้าถังขยะ) · ตั้งสี · ตั้งรหัสนำหน้า = products.options.manage
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditId, auditDiff } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { normName } from "@/lib/count-new-product";
import { getTrendOptions, postTrendOptions } from "@/lib/trend-themes-server";
import { TYPE_ROOT_GROUPS, isTrendKind, type OptionItem, type OptionKind, type OptionOp } from "@/lib/option-kinds";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Grp = { id: string; name: string; parent_group_id: string | null; color: string | null };
type Fam = { id: string; name: string; name_en: string | null; group_id: string | null; color: string | null; default_tag_ids: string[] | null; code_prefix: string | null; default_uom_id: string | null; is_active: boolean | null };
const SKU_J = "skus_v2_product_family_m2m";
const PARENT_J = "parent_skus_v2_product_family_m2m";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS: OptionKind[] = ["tag", "type", "color", "uom"];
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const HEX = /^#[0-9a-f]{6}$/i;

async function actorOf(request: NextRequest) {
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    return { id: user?.id ?? null, name: (user?.user_metadata?.name as string | undefined) ?? user?.email ?? null };
  } catch { return { id: null, name: null }; }
}

/** กลุ่มชั้นบนสุดของกลุ่มนี้ */
function rootOf(groups: Map<string, Grp>, gid: string | null): Grp | null {
  let g = gid ? groups.get(gid) ?? null : null;
  for (let i = 0; g?.parent_group_id && i < 10; i++) g = groups.get(g.parent_group_id) ?? g;
  return g;
}

async function loadFamilies(admin: Admin, archived: boolean) {
  const [f, g] = await Promise.all([
    admin.from("product_families").select("id, name, name_en, group_id, color, code_prefix, default_uom_id, default_tag_ids, is_active").order("name"),
    admin.from("product_family_groups").select("id, name, parent_group_id, color").eq("is_active", true),
  ]);
  const groups = new Map(((g.data ?? []) as Grp[]).map((x) => [x.id, x]));
  const fams = ((f.data ?? []) as Fam[]).filter((x) => (archived ? x.is_active === false : x.is_active !== false));
  return { fams, groups };
}

async function tagUsage(admin: Admin): Promise<Map<string, number>> {
  const [a, b] = await Promise.all([
    fetchAllPages<{ tgt_id: string }>((from, to) => admin.from(SKU_J).select("tgt_id").order("id").range(from, to)),
    fetchAllPages<{ tgt_id: string }>((from, to) => admin.from(PARENT_J).select("tgt_id").order("id").range(from, to)),
  ]);
  const m = new Map<string, number>();
  for (const r of [...a, ...b]) m.set(r.tgt_id, (m.get(r.tgt_id) ?? 0) + 1);
  return m;
}

async function colorUsage(admin: Admin): Promise<Map<string, number>> {
  const rows = await fetchAllPages<{ color: string | null; color_th: string | null }>((from, to) =>
    admin.from("skus_v2").select("color, color_th").or("color.not.is.null,color_th.not.is.null").order("id").range(from, to));
  const m = new Map<string, number>();
  for (const r of rows) {
    const keys = new Set([r.color, r.color_th].filter(Boolean).map((s) => normName(String(s))));
    for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

async function listItems(admin: Admin, kind: OptionKind, withUsage: boolean, archived: boolean): Promise<OptionItem[]> {
  if (kind === "tag" || kind === "type") {
    const { fams, groups } = await loadFamilies(admin, archived);
    const usage = withUsage ? await tagUsage(admin) : null;
    const out: OptionItem[] = [];
    for (const f of fams) {
      const g = f.group_id ? groups.get(f.group_id) ?? null : null;
      const root = rootOf(groups, f.group_id);
      const k = root ? TYPE_ROOT_GROUPS[root.name.trim()] ?? null : null;
      if (kind === "type" && !k) continue;
      out.push({
        id: f.id, name: f.name, name_en: f.name_en, color: f.color ?? g?.color ?? root?.color ?? null,
        group_id: f.group_id, group: g ? (root && root.id !== g.id ? `${root.name} › ${g.name}` : g.name) : null,
        kind: k, code_prefix: f.code_prefix, default_uom_id: f.default_uom_id, default_tag_ids: f.default_tag_ids ?? [],
        usage: usage ? usage.get(f.id) ?? 0 : null, active: f.is_active !== false,
      });
    }
    return out;
  }
  if (kind === "color") {
    let q = admin.from("erp_color_dictionary").select("id, th, en, is_active").order("th");
    q = archived ? q.eq("is_active", false) : q.not("is_active", "is", false);
    const { data } = await q;
    const usage = withUsage ? await colorUsage(admin) : null;
    return ((data ?? []) as { id: string; th: string; en: string | null; is_active: boolean | null }[]).map((c) => ({
      id: c.id, name: c.th, name_en: c.en, usage: usage ? usage.get(normName(c.th)) ?? 0 : null, active: c.is_active !== false,
    }));
  }
  // uom
  let q = admin.from("uoms").select("id, name, name_th, name_en, display_name, aliases, active, merged_into").order("name");
  q = archived ? q.eq("active", false) : q.not("active", "is", false);
  const [{ data }, counts] = await Promise.all([q, withUsage ? admin.rpc("uom_usage_counts") : Promise.resolve({ data: [] })]);
  const cm = new Map(((counts.data ?? []) as { uom_id: string; skus: number; purchase_skus: number }[]).map((r) => [r.uom_id, Number(r.skus ?? 0)]));
  return ((data ?? []) as { id: string; name: string; name_th: string | null; name_en: string | null; display_name: string | null; aliases: string | null; active: boolean | null; merged_into: string | null }[])
    .filter((u) => archived || !u.merged_into)
    .map((u) => ({
      id: u.id, name: u.name_th || u.name, name_en: u.name_en ?? (u.name_th ? u.name : null),
      aliases: String(u.aliases ?? "").split(/[,;|]/).map((s) => s.trim()).filter(Boolean),
      usage: withUsage ? cm.get(u.id) ?? 0 : null, active: u.active !== false,
    }));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const trendKind = new URL(request.url).searchParams.get("kind");
  if (isTrendKind(trendKind)) return getTrendOptions(request, trendKind);   // เทรนด์ = สิทธิ์งาน ไม่ใช่สิทธิ์สินค้า
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const kind = sp.get("kind") as OptionKind;
  if (!KINDS.includes(kind)) return bad("ไม่รู้จักชนิดตัวเลือก");
  const admin = supabaseAdmin();
  try {
    const items = await listItems(admin, kind, sp.get("usage") === "1", sp.get("archived") === "1");
    let groups: { id: string; name: string }[] | undefined;
    if (kind === "tag" || kind === "type") {
      const { data } = await admin.from("product_family_groups").select("id, name, parent_group_id").eq("is_active", true).order("sort_order");
      groups = ((data ?? []) as { id: string; name: string; parent_group_id: string | null }[]).map((g) => ({ id: g.id, name: g.name }));
    }
    return NextResponse.json({ items, groups, error: null });
  } catch (e) {
    return NextResponse.json({ items: [], error: e instanceof Error ? e.message : "โหลดตัวเลือกไม่สำเร็จ" }, { status: 503 });
  }
}

const isFam = (k: OptionKind) => k === "tag" || k === "type";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = (await request.json().catch(() => null)) as OptionOp | null;
  if (body && typeof body === "object" && "op" in body && "kind" in body && isTrendKind(body.kind)) return postTrendOptions(request, body, await actorOf(request));
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  if (!body || typeof body !== "object" || !("op" in body)) return bad("คำขอไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const actor = await actorOf(request);
  const canEdit = await apiCan(request, "products.edit");
  const canManage = await apiCan(request, "products.options.manage");
  const needManage = () => (canManage ? null : bad("ต้องมีสิทธิ์ \"จัดการตัวเลือก\" (products.options.manage) — ขอแอดมินเปิดให้", 403));
  const audit = (action: string, kind: string, id: string | null, metadata: Record<string, unknown>) =>
    writeAuditId(admin, { action, entityType: `options.${kind}`, entityId: id, actorId: actor.id, actorName: actor.name, metadata });

  // ── อ่านแท็กของ SKU หลายตัว (ตัวกรองตามแท็กในหน้านับ) ──
  if (body.op === "tags_of") {
    const ids = [...new Set((Array.isArray(body.sku_ids) ? body.sku_ids : []).map(String).filter((x) => UUID.test(x)))].slice(0, 5000);
    const map: Record<string, string[]> = {};
    for (let i = 0; i < ids.length; i += 300) {
      const { data } = await admin.from(SKU_J).select("src_id, tgt_id").in("src_id", ids.slice(i, i + 300));
      for (const r of (data ?? []) as { src_id: string; tgt_id: string }[]) (map[r.src_id] ??= []).push(r.tgt_id);
    }
    return NextResponse.json({ sku: map, error: null });
  }

  // ── สร้างตัวเลือกใหม่ (ชื่อเหมือนของเดิม = คืนตัวเดิม ไม่สร้างซ้ำ) ──
  if (body.op === "create") {
    if (!canEdit) return bad("ต้องมีสิทธิ์แก้สินค้าจึงสร้างตัวเลือกใหม่ได้", 403);
    const kind = body.kind, name = String(body.name ?? "").trim().replace(/\s+/g, " ");
    if (!KINDS.includes(kind) || kind === "uom") return bad("หน่วยนับเพิ่มที่หน้า \"หน่วยนับ\" (/master/uoms)");
    if (!name || name.length > 80) return bad("ใส่ชื่อ 1-80 ตัวอักษร");
    const existing = (await listItems(admin, kind, false, false)).find((x) => normName(x.name) === normName(name));
    if (existing) return NextResponse.json({ item: existing, existed: true, error: null });
    if (isFam(kind)) {
      let groupId = body.group_id && UUID.test(body.group_id) ? body.group_id : null;
      if (kind === "type" && !groupId) {
        const rootName = Object.entries(TYPE_ROOT_GROUPS).find(([, k]) => k === (body.item_kind ?? "material"))?.[0];
        const { data: g } = await admin.from("product_family_groups").select("id").eq("name", rootName ?? "").is("parent_group_id", null).eq("is_active", true).limit(1).maybeSingle();
        groupId = (g?.id as string | undefined) ?? null;
      }
      // ชื่อซ้ำที่อยู่ในถังขยะ → กู้คืนแทนสร้างใหม่
      const { data: old } = await admin.from("product_families").select("id").ilike("name", name).eq("is_active", false).limit(1).maybeSingle();
      const color = body.color && HEX.test(body.color) ? body.color : null;
      const res = old
        ? await admin.from("product_families").update({ is_active: true, group_id: groupId, updated_at: new Date().toISOString() }).eq("id", old.id).select("id").single()
        : await admin.from("product_families").insert({ name, name_en: (body.name_en ?? "").trim() || null, group_id: groupId, color, is_active: true }).select("id").single();
      if (res.error) return bad(res.error.message, 500);
      const auditId = await audit("create", kind, res.data.id as string, { name, group_id: groupId, restored: !!old, undo: { type: "archive", table: "product_families", id: res.data.id } });
      const item = (await listItems(admin, kind, false, false)).find((x) => x.id === res.data.id) ?? null;
      return NextResponse.json({ item, audit_id: auditId, error: null });
    }
    // color
    const { data: old } = await admin.from("erp_color_dictionary").select("id").ilike("th", name).limit(1).maybeSingle();
    const res = old
      ? await admin.from("erp_color_dictionary").update({ is_active: true, updated_at: new Date().toISOString(), updated_by: actor.id }).eq("id", old.id).select("id, th, en").single()
      : await admin.from("erp_color_dictionary").insert({ th: name, en: (body.name_en ?? "").trim() || name, is_active: true, updated_by: actor.id, note: body.name_en ? null : "เพิ่มจากหน้านับสต๊อก — ยังไม่มีคำอังกฤษ" }).select("id, th, en").single();
    if (res.error) return bad(res.error.message, 500);
    const auditId = await audit("create", kind, res.data.id as string, { name, undo: { type: "archive", table: "erp_color_dictionary", id: res.data.id } });
    return NextResponse.json({ item: { id: res.data.id, name: res.data.th, name_en: res.data.en, active: true, usage: 0 } satisfies OptionItem, audit_id: auditId, error: null });
  }

  // ── ติด/ถอดแท็กหลายรายการ (SKU จริง + สินค้าใหม่ในรอบนับ) ──
  if (body.op === "bulk_tag") {
    if (!canEdit) return bad("ต้องมีสิทธิ์แก้สินค้าจึงติด/ถอดแท็กได้", 403);
    const skuIds = [...new Set((body.sku_ids ?? []).filter((x) => UUID.test(x)))].slice(0, 2000);
    const niIds = [...new Set((body.new_item_ids ?? []).filter((x) => UUID.test(x)))].slice(0, 2000);
    const add = [...new Set((body.add ?? []).filter((x) => UUID.test(x)))];
    const remove = [...new Set((body.remove ?? []).filter((x) => UUID.test(x) && !add.includes(x)))];
    if (!add.length && !remove.length) return bad("เลือกแท็กที่จะติดหรือถอดก่อน");
    if (!skuIds.length && !niIds.length) return bad("เลือกรายการก่อน");
    const inserted: string[] = [], removedRows: { src_id: string; tgt_id: string }[] = [];
    for (let i = 0; i < skuIds.length; i += 300) {
      const part = skuIds.slice(i, i + 300);
      const tags = [...add, ...remove];
      const { data: have } = await admin.from(SKU_J).select("id, src_id, tgt_id").in("src_id", part).in("tgt_id", tags);
      const set = new Set(((have ?? []) as { src_id: string; tgt_id: string }[]).map((r) => `${r.src_id}|${r.tgt_id}`));
      const rows = part.flatMap((s) => add.filter((t) => !set.has(`${s}|${t}`)).map((t) => ({ src_id: s, tgt_id: t })));
      if (rows.length) {
        const { data: ins, error } = await admin.from(SKU_J).insert(rows).select("id");
        if (error) return bad(error.message, 500);
        inserted.push(...((ins ?? []) as { id: string }[]).map((r) => r.id));
      }
      const del = ((have ?? []) as { id: string; src_id: string; tgt_id: string }[]).filter((r) => remove.includes(r.tgt_id));
      if (del.length) {
        const { error } = await admin.from(SKU_J).delete().in("id", del.map((r) => r.id));
        if (error) return bad(error.message, 500);
        removedRows.push(...del.map((r) => ({ src_id: r.src_id, tgt_id: r.tgt_id })));
      }
    }
    const niBefore: { id: string; data: Record<string, unknown> }[] = [];
    if (niIds.length) {
      const { data: items } = await admin.from("erp_stock_count_new_items").select("id, data, status").in("id", niIds).eq("status", "pending");
      for (const it of (items ?? []) as { id: string; data: Record<string, unknown> | null }[]) {
        const d = it.data ?? {};
        const cur = Array.isArray(d.tag_ids) ? (d.tag_ids as unknown[]).map(String) : [];
        const next = [...new Set([...cur.filter((x) => !remove.includes(x)), ...add])];
        if (next.join() === cur.join()) continue;
        niBefore.push({ id: it.id, data: d });
        await admin.from("erp_stock_count_new_items").update({ data: { ...d, tag_ids: next }, updated_at: new Date().toISOString() }).eq("id", it.id);
      }
    }
    const auditId = await audit("bulk_tag", "tag", null, {
      sku_count: skuIds.length, new_item_count: niIds.length, add, remove,
      changes: [{ field: "tags", old: remove.length ? `ถอด ${remove.length} แท็ก` : null, new: add.length ? `ติด ${add.length} แท็ก` : null, label: `แท็ก ${skuIds.length + niIds.length} รายการ` }],
      undo: { type: "bulk_tag", inserted, removed: removedRows, new_items: niBefore },
    });
    return NextResponse.json({ added: inserted.length, removed: removedRows.length, new_items: niBefore.length, audit_id: auditId, error: null });
  }

  // ── ย้อนกลับ (อ่านจาก audit ที่ตัวเองเขียน) ──
  if (body.op === "undo") {
    if (!UUID.test(String(body.audit_id ?? ""))) return bad("ไม่พบรายการที่จะย้อน");
    const { data: log } = await admin.from("audit_logs").select("id, action, entity_type, entity_id, metadata").eq("id", body.audit_id).maybeSingle();
    const meta = (log?.metadata ?? {}) as Record<string, unknown>;
    const u = meta.undo as Record<string, unknown> | undefined;
    if (!log || !String(log.entity_type).startsWith("options.") || String(log.entity_type).startsWith("options.trend_") || !u) return bad("รายการนี้ย้อนไม่ได้");
    if (meta.undone_at) return bad("ย้อนไปแล้ว");
    const needEditOnly = u.type === "archive" && log.action === "create" || u.type === "bulk_tag";
    if (!(needEditOnly ? canEdit : canManage)) return bad("ไม่มีสิทธิ์ย้อนรายการนี้", 403);
    const err = await applyUndo(admin, u);
    if (err) return bad(err, 500);
    await admin.from("audit_logs").update({ metadata: { ...meta, undone_at: new Date().toISOString(), undone_by: actor.name } }).eq("id", log.id);
    await audit("undo", String(log.entity_type).replace("options.", ""), (log.entity_id as string | null) ?? null, { undo_of: log.id, action: log.action, changes: [{ field: "undo", old: log.action, new: "ย้อนกลับแล้ว", label: "ย้อนกลับ" }] });
    return NextResponse.json({ ok: true, error: null });
  }

  // ── ที่เหลือต้องมีสิทธิ์จัดการตัวเลือก ──
  const m = needManage(); if (m) return m;
  const kind = body.kind;
  if (!KINDS.includes(kind)) return bad("ไม่รู้จักชนิดตัวเลือก");

  if (body.op === "rename") {
    const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
    if (!UUID.test(body.id) || !name) return bad("ใส่ชื่อใหม่ก่อน");
    const others = await listItems(admin, kind, false, false);
    const clash = others.find((x) => x.id !== body.id && normName(x.name) === normName(name));
    if (clash) return bad(`มี "${clash.name}" อยู่แล้ว — ใช้ "รวม" แทนการเปลี่ยนชื่อ`);
    const nameEn = body.name_en === undefined ? undefined : (String(body.name_en ?? "").trim() || null);
    if (isFam(kind)) {
      const { data: before } = await admin.from("product_families").select("name, name_en").eq("id", body.id).maybeSingle();
      if (!before) return bad("ไม่พบตัวเลือก", 404);
      const patch: Record<string, unknown> = { name, updated_at: new Date().toISOString() };
      if (nameEn !== undefined) patch.name_en = nameEn;
      const { error } = await admin.from("product_families").update(patch).eq("id", body.id);
      if (error) return bad(error.message, 500);
      const auditId = await audit("rename", kind, body.id, { changes: auditDiff(before, { name, ...(nameEn !== undefined ? { name_en: nameEn } : {}) }), undo: { type: "set", table: "product_families", id: body.id, values: before } });
      return NextResponse.json({ ok: true, audit_id: auditId, error: null });
    }
    if (kind === "color") {
      const { data: before } = await admin.from("erp_color_dictionary").select("th, en").eq("id", body.id).maybeSingle();
      if (!before) return bad("ไม่พบสี", 404);
      const moved = await recolorSkus(admin, String(before.th), name);
      const patch: Record<string, unknown> = { th: name, updated_at: new Date().toISOString(), updated_by: actor.id };
      if (nameEn) patch.en = nameEn;
      const { error } = await admin.from("erp_color_dictionary").update(patch).eq("id", body.id);
      if (error) return bad(error.message, 500);
      const auditId = await audit("rename", kind, body.id, { sku_changed: moved.color.length + moved.color_th.length, changes: auditDiff(before, { th: name, ...(nameEn ? { en: nameEn } : {}) }), undo: { type: "color", id: body.id, values: before, moved, from: name, to: String(before.th), reactivate: false } });
      return NextResponse.json({ ok: true, sku_changed: moved.color.length, audit_id: auditId, error: null });
    }
    // uom: เปลี่ยนชื่อไทยที่โชว์ (ชื่อหลักจาก Odoo คงไว้)
    const { data: before } = await admin.from("uoms").select("name_th, name_en").eq("id", body.id).maybeSingle();
    if (!before) return bad("ไม่พบหน่วย", 404);
    const patch: Record<string, unknown> = { name_th: name };
    if (nameEn !== undefined) patch.name_en = nameEn;
    const { error } = await admin.from("uoms").update(patch).eq("id", body.id);
    if (error) return bad(error.message, 500);
    const auditId = await audit("rename", kind, body.id, { changes: auditDiff(before, patch), undo: { type: "set", table: "uoms", id: body.id, values: before } });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }

  if (body.op === "merge") {
    const { from_id, into_id } = body;
    if (!UUID.test(from_id) || !UUID.test(into_id) || from_id === into_id) return bad("เลือกตัวที่จะรวม และตัวที่จะเก็บไว้");
    if (isFam(kind)) {
      const { data: pair } = await admin.from("product_families").select("id, name").in("id", [from_id, into_id]);
      const from = pair?.find((x) => x.id === from_id), into = pair?.find((x) => x.id === into_id);
      if (!from || !into) return bad("ไม่พบตัวเลือก", 404);
      const moved: Record<string, string[]> = {}, dropped: Record<string, { src_id: string; tgt_id: string }[]> = {};
      for (const tbl of [SKU_J, PARENT_J]) {
        const fromRows = await fetchAllPages<{ id: string; src_id: string }>((a, b) => admin.from(tbl).select("id, src_id").eq("tgt_id", from_id).order("id").range(a, b));
        const intoRows = await fetchAllPages<{ src_id: string }>((a, b) => admin.from(tbl).select("src_id").eq("tgt_id", into_id).order("id").range(a, b));
        const has = new Set(intoRows.map((r) => r.src_id));
        const dup = fromRows.filter((r) => has.has(r.src_id)), mv = fromRows.filter((r) => !has.has(r.src_id));
        for (let i = 0; i < mv.length; i += 300) { const { error } = await admin.from(tbl).update({ tgt_id: into_id }).in("id", mv.slice(i, i + 300).map((r) => r.id)); if (error) return bad(error.message, 500); }
        for (let i = 0; i < dup.length; i += 300) { const { error } = await admin.from(tbl).delete().in("id", dup.slice(i, i + 300).map((r) => r.id)); if (error) return bad(error.message, 500); }
        moved[tbl] = mv.map((r) => r.id); dropped[tbl] = dup.map((r) => ({ src_id: r.src_id, tgt_id: from_id }));
      }
      // สินค้าใหม่ในรอบนับที่ติดแท็กตัวเก่า → ตัวใหม่
      const niChanged: { id: string; data: Record<string, unknown> }[] = [];
      const { data: nis } = await admin.from("erp_stock_count_new_items").select("id, data").eq("status", "pending").contains("data", { tag_ids: [from_id] });
      for (const it of (nis ?? []) as { id: string; data: Record<string, unknown> }[]) {
        const tags = ((it.data.tag_ids as string[]) ?? []).map((x) => (x === from_id ? into_id : x));
        niChanged.push({ id: it.id, data: it.data });
        await admin.from("erp_stock_count_new_items").update({ data: { ...it.data, tag_ids: [...new Set(tags)], ...(it.data.type_id === from_id ? { type_id: into_id, type_name: into.name } : {}) } }).eq("id", it.id);
      }
      await admin.from("product_families").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", from_id);
      const n = Object.values(moved).reduce((s, a) => s + a.length, 0);
      const auditId = await audit("merge", kind, from_id, {
        from: from.name, into: into.name, into_id, moved_links: n,
        changes: [{ field: "merged_into", old: from.name, new: into.name, label: "รวมเข้า" }, { field: "is_active", old: true, new: false, label: "ใช้งาน" }],
        undo: { type: "merge_fam", from_id, into_id, moved, dropped, new_items: niChanged },
      });
      return NextResponse.json({ ok: true, moved: n, audit_id: auditId, error: null });
    }
    if (kind === "color") {
      const { data: pair } = await admin.from("erp_color_dictionary").select("id, th").in("id", [from_id, into_id]);
      const from = pair?.find((x) => x.id === from_id), into = pair?.find((x) => x.id === into_id);
      if (!from || !into) return bad("ไม่พบสี", 404);
      const moved = await recolorSkus(admin, String(from.th), String(into.th));
      await admin.from("erp_color_dictionary").update({ is_active: false, updated_at: new Date().toISOString(), updated_by: actor.id }).eq("id", from_id);
      const auditId = await audit("merge", kind, from_id, {
        from: from.th, into: into.th, sku_changed: moved.color.length,
        changes: [{ field: "merged_into", old: from.th, new: into.th, label: "รวมสีเข้า" }],
        undo: { type: "color", id: from_id, values: null, moved, from: String(into.th), to: String(from.th), reactivate: true },
      });
      return NextResponse.json({ ok: true, moved: moved.color.length, audit_id: auditId, error: null });
    }
    // uom → ฟังก์ชันฐานข้อมูลเดิม (ย้าย SKU/ค่าตั้งต้นของประเภท แล้วเก็บตัวรองเข้าถังขยะ)
    const { data: mergeId, error } = await admin.rpc("uom_merge", { p_primary: into_id, p_secondary: from_id, p_actor_id: actor.id, p_actor_name: actor.name });
    if (error) return bad(error.message, 400);
    const auditId = await audit("merge", kind, from_id, { into_id, merge_id: mergeId, changes: [{ field: "merged_into", old: null, new: into_id, label: "รวมเข้าหน่วย" }], undo: { type: "uom_merge", merge_id: mergeId } });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }

  if (body.op === "archive" || body.op === "restore") {
    if (!UUID.test(body.id)) return bad("ไม่พบตัวเลือก");
    const on = body.op === "restore";
    if (!on) {
      // ห้ามลบจนเหลือ 0 (สเปกนับสต๊อก E6) — ประเภทนับแยกตามกลุ่มสินค้า/วัตถุดิบ
      const act = await listItems(admin, kind, false, false);
      const me = act.find((x) => x.id === body.id);
      const same = me?.kind ? act.filter((x) => x.kind === me.kind) : act;
      if (me && same.length <= 1) return bad("ต้องเหลืออย่างน้อย 1 ตัว — เพิ่มตัวใหม่ก่อนแล้วค่อยลบ");
    }
    const [table, col] = isFam(kind) ? ["product_families", "is_active"] : kind === "color" ? ["erp_color_dictionary", "is_active"] : ["uoms", "active"];
    const { error } = await admin.from(table).update({ [col]: on }).eq("id", body.id);
    if (error) return bad(error.message, 500);
    const auditId = await audit(on ? "restore" : "archive", kind, body.id, { changes: [{ field: col, old: !on, new: on, label: on ? "กู้คืนจากถังขยะ" : "เก็บเข้าถังขยะ" }], undo: { type: "flag", table, col, id: body.id, value: !on } });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }

  if (body.op === "set_color") {
    if (!isFam(kind) || !UUID.test(body.id)) return bad("ตั้งสีได้เฉพาะแท็ก/ประเภท");
    const color = body.color && HEX.test(body.color) ? body.color.toLowerCase() : null;
    const { data: before } = await admin.from("product_families").select("color").eq("id", body.id).maybeSingle();
    const { error } = await admin.from("product_families").update({ color, updated_at: new Date().toISOString() }).eq("id", body.id);
    if (error) return bad(error.message, 500);
    const auditId = await audit("set_color", kind, body.id, { changes: auditDiff(before, { color }), undo: { type: "set", table: "product_families", id: body.id, values: before ?? { color: null } } });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }

  if (body.op === "set_prefix") {
    if (kind !== "type" || !UUID.test(body.id)) return bad("ตั้งรหัสนำหน้าได้เฉพาะประเภท");
    const code_prefix = String(body.code_prefix ?? "").trim().toUpperCase().replace(/\s+/g, "") || null;
    const { data: before } = await admin.from("product_families").select("code_prefix").eq("id", body.id).maybeSingle();
    const { error } = await admin.from("product_families").update({ code_prefix, updated_at: new Date().toISOString() }).eq("id", body.id);
    if (error) return bad(error.message, 500);
    const auditId = await audit("set_prefix", kind, body.id, { changes: auditDiff(before, { code_prefix }), undo: { type: "set", table: "product_families", id: body.id, values: before ?? { code_prefix: null } } });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }

  // ประเภท → แท็ก/หน่วยที่เติมให้อัตโนมัติ (หน้าจัดการประเภท · 2026-12-18)
  if (body.op === "set_type_defaults") {
    if (kind !== "type" || !UUID.test(body.id)) return bad("ตั้งค่าเริ่มต้นได้เฉพาะประเภท");
    const patch: Record<string, unknown> = {};
    if (Array.isArray(body.default_tag_ids)) patch.default_tag_ids = [...new Set((body.default_tag_ids as unknown[]).map(String).filter((x) => UUID.test(x)))].slice(0, 30);
    if (body.default_uom_id !== undefined) patch.default_uom_id = body.default_uom_id && UUID.test(String(body.default_uom_id)) ? String(body.default_uom_id) : null;
    if (!Object.keys(patch).length) return bad("ไม่มีอะไรเปลี่ยน");
    const { data: before } = await admin.from("product_families").select("default_tag_ids, default_uom_id").eq("id", body.id).maybeSingle();
    const { error } = await admin.from("product_families").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", body.id);
    if (error) return bad(error.message, 500);
    const prev = (before ?? {}) as Record<string, unknown>;
    const undoVals = Object.fromEntries(Object.keys(patch).map((k) => [k, prev[k] ?? (k === "default_tag_ids" ? [] : null)]));
    const auditId = await audit("set_type_defaults", kind, body.id, { changes: auditDiff(undoVals, patch), undo: { type: "set", table: "product_families", id: body.id, values: undoVals } });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }
  // แท็กที่สินค้าประเภทนี้ติดบ่อย (นับจากของเดิม · ชิป "ประเภทนี้มักใช้")
  if (body.op === "type_tag_stats") {
    if (!UUID.test(body.id)) return bad("ไม่รู้จักประเภท");
    const skuRows = await fetchAllPages<{ src_id: string }>((a, b) => admin.from(SKU_J).select("src_id").eq("tgt_id", body.id).order("src_id").range(a, b));
    const ids = [...new Set(skuRows.map((r) => r.src_id))].slice(0, 3000);
    const count = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 300) {
      const { data } = await admin.from(SKU_J).select("tgt_id").in("src_id", ids.slice(i, i + 300));
      for (const r of (data ?? []) as { tgt_id: string }[]) if (r.tgt_id !== body.id) count.set(r.tgt_id, (count.get(r.tgt_id) ?? 0) + 1);
    }
    const top = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ id, n, pct: ids.length ? Math.round((n / ids.length) * 100) : 0 }));
    return NextResponse.json({ total: ids.length, top, error: null });
  }

  return bad("ไม่รู้จักคำสั่ง");
}

/** เปลี่ยนชื่อสีบน SKU (color / color_th ที่ตรงตัว) — คืนรายการ id ที่เปลี่ยนไว้ย้อน */
async function recolorSkus(admin: Admin, from: string, to: string): Promise<{ color: string[]; color_th: string[] }> {
  const out = { color: [] as string[], color_th: [] as string[] };
  for (const col of ["color", "color_th"] as const) {
    const rows = await fetchAllPages<{ id: string }>((a, b) => admin.from("skus_v2").select("id").eq(col, from).order("id").range(a, b));
    for (let i = 0; i < rows.length; i += 300) await admin.from("skus_v2").update({ [col]: to }).in("id", rows.slice(i, i + 300).map((r) => r.id));
    out[col] = rows.map((r) => r.id);
  }
  return out;
}

async function applyUndo(admin: Admin, u: Record<string, unknown>): Promise<string | null> {
  const t = u.type;
  if (t === "archive") {
    const { error } = await admin.from(String(u.table)).update({ is_active: false }).eq("id", String(u.id));
    return error?.message ?? null;
  }
  if (t === "flag") {
    const { error } = await admin.from(String(u.table)).update({ [String(u.col)]: u.value }).eq("id", String(u.id));
    return error?.message ?? null;
  }
  if (t === "set") {
    const { error } = await admin.from(String(u.table)).update(u.values as Record<string, unknown>).eq("id", String(u.id));
    return error?.message ?? null;
  }
  if (t === "color") {
    const moved = (u.moved ?? { color: [], color_th: [] }) as { color: string[]; color_th: string[] };
    for (const col of ["color", "color_th"] as const) {
      const ids = moved[col] ?? [];
      for (let i = 0; i < ids.length; i += 300) await admin.from("skus_v2").update({ [col]: String(u.to) }).in("id", ids.slice(i, i + 300));
    }
    const patch: Record<string, unknown> = { ...(u.values as Record<string, unknown> | null ?? {}) };
    if (u.reactivate) patch.is_active = true;
    if (Object.keys(patch).length) { const { error } = await admin.from("erp_color_dictionary").update(patch).eq("id", String(u.id)); if (error) return error.message; }
    return null;
  }
  if (t === "merge_fam") {
    const fromId = String(u.from_id);
    const moved = (u.moved ?? {}) as Record<string, string[]>;
    const dropped = (u.dropped ?? {}) as Record<string, { src_id: string; tgt_id: string }[]>;
    for (const [tbl, ids] of Object.entries(moved)) for (let i = 0; i < ids.length; i += 300) await admin.from(tbl).update({ tgt_id: fromId }).in("id", ids.slice(i, i + 300));
    for (const [tbl, rows] of Object.entries(dropped)) if (rows.length) await admin.from(tbl).insert(rows);
    for (const it of (u.new_items ?? []) as { id: string; data: Record<string, unknown> }[]) await admin.from("erp_stock_count_new_items").update({ data: it.data }).eq("id", it.id);
    const { error } = await admin.from("product_families").update({ is_active: true }).eq("id", fromId);
    return error?.message ?? null;
  }
  if (t === "uom_merge") {
    const { error } = await admin.rpc("uom_merge_undo", { p_merge_id: String(u.merge_id), p_actor_name: null });
    return error?.message ?? null;
  }
  if (t === "bulk_tag") {
    const ins = (u.inserted ?? []) as string[];
    for (let i = 0; i < ins.length; i += 300) await admin.from(SKU_J).delete().in("id", ins.slice(i, i + 300));
    const rem = (u.removed ?? []) as { src_id: string; tgt_id: string }[];
    if (rem.length) await admin.from(SKU_J).insert(rem);
    for (const it of (u.new_items ?? []) as { id: string; data: Record<string, unknown> }[]) await admin.from("erp_stock_count_new_items").update({ data: it.data }).eq("id", it.id);
    return null;
  }
  return "ย้อนรายการนี้ไม่ได้";
}
