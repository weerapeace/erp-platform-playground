/**
 * ประเภท/หมวดย่อยของเทรนด์ — ฝั่ง server ของ /api/options (kind = trend_type · trend_theme)
 *   สิทธิ์: อ่าน tasks.view · ทุกการแก้ tasks.edit (ชุดเดียวกับหน้าเทรนด์ ไม่ใช่สิทธิ์สินค้า)
 *   ทุกคำสั่งลง audit (changes) + คืน audit_id ไว้กด "ย้อนกลับ"
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditId } from "@/lib/audit";
import { normName } from "@/lib/count-new-product";
import { isTrendKind, type OptionItem, type OptionOp, type TrendOptionKind } from "@/lib/option-kinds";
import { cleanTrendRefMeta } from "@/lib/creative-trends-meta";
import { cleanTrendColors } from "@/lib/creative-trends-server";
import { THEME_CARD_PREFIX, cleanSearchTerms, countImages, flattenTrendImages, groupByTheme, withThemes } from "@/lib/trend-themes";
import { r2ImageUrl } from "@/lib/r2-image";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
type Row = { id: string; parent_id: string | null; name: string; name_en: string | null; icon: string | null; summary: string | null; how_to_use: string | null; colors: string[] | null; search_terms: string[] | null; sort_order: number; is_active: boolean };
const TABLE = "erp_trend_themes";
const COLS = "id, parent_id, name, name_en, icon, summary, how_to_use, colors, search_terms, sort_order, is_active";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const FAIL = "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง";
const txt = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;
const label = (k: TrendOptionKind) => (k === "trend_type" ? "ประเภท" : "หมวดย่อย");

async function loadRows(admin: Admin): Promise<Row[]> {
  const { data, error } = await admin.from(TABLE).select(COLS).order("sort_order").order("created_at").limit(1000);
  if (error) { console.error("[trend-themes]", error.message); throw new Error("โหลดประเภทเทรนด์ไม่สำเร็จ"); }
  return (data ?? []) as Row[];
}

async function loadImages(admin: Admin) {
  const { data, error } = await admin.from("erp_creative_trends").select("id, title, is_active, ref_images, ref_meta, start_date")
    .eq("is_active", true).order("start_date", { ascending: false, nullsFirst: false }).limit(1000);
  if (error) { console.error("[trend-themes]", error.message); throw new Error("โหลดรูปเทรนด์ไม่สำเร็จ"); }
  return flattenTrendImages(((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id), title: String(r.title ?? ""), is_active: true,
    ref_images: Array.isArray(r.ref_images) ? (r.ref_images as string[]) : [], ref_meta: cleanTrendRefMeta(r.ref_meta),
  })));
}

export async function listTrendOptions(admin: Admin, kind: TrendOptionKind, withUsage: boolean, archived: boolean): Promise<OptionItem[]> {
  const [rows, images] = await Promise.all([loadRows(admin), withUsage ? loadImages(admin) : Promise.resolve([])]);
  const types = new Map(rows.filter((r) => !r.parent_id).map((r) => [r.id, r]));
  const subs = rows.filter((r) => r.parent_id);
  const { byTheme } = groupByTheme(images, subs.map((s) => s.id));
  const order = (r: Row) => (r.parent_id ? types.get(r.parent_id)?.sort_order ?? 0 : 0);
  return (kind === "trend_type" ? [...types.values()] : subs)
    // หมวดย่อยของประเภทที่ถูกลบ = ไม่โชว์ในรายการใช้งาน (กู้ประเภทคืน หมวดกลับมาครบ)
    .filter((r) => (archived ? !r.is_active : r.is_active && (!r.parent_id || types.get(r.parent_id)?.is_active)))
    .sort((a, b) => order(a) - order(b) || a.sort_order - b.sort_order)
    .map((r) => {
      const p = r.parent_id ? types.get(r.parent_id) : null;
      return {
        id: r.id, name: r.name, name_en: r.name_en, group_id: r.parent_id, group: p?.name ?? null, group_en: p?.name_en ?? null, active: r.is_active,
        usage: withUsage ? countImages(byTheme, r.parent_id ? [r.id] : subs.filter((s) => s.parent_id === r.id).map((s) => s.id)) : null,
        detail: { icon: r.icon, summary: r.summary, how_to_use: r.how_to_use, colors: r.colors ?? [], search_terms: r.search_terms ?? [] },
      };
    });
}

/** การ์ดหมวดบนกระดานแคมเปญ: ชื่อ · รูปแรก + รูปเพิ่ม · โทนสี (ids = รหัสหมวด ไม่มีคำนำหน้า) */
export async function trendThemeCards(admin: Admin, ids: string[]) {
  const want = ids.filter(isId);
  if (!want.length) return [];
  const [items, images] = await Promise.all([listTrendOptions(admin, "trend_theme", false, false), loadImages(admin)]);
  const { byTheme } = groupByTheme(images, want);
  return items.filter((x) => want.includes(x.id)).map((x) => {
    const keys = [...new Set((byTheme.get(x.id) ?? []).map((i) => i.key))];
    return {
      id: `${THEME_CARD_PREFIX}${x.id}`, title: x.name, title_en: x.name_en ?? null, heat: null, brand_name: null, total: null,
      cover_url: keys[0] ? r2ImageUrl(keys[0], 800) : null,
      extra_images: keys.slice(1, 4).map((k) => r2ImageUrl(k, 400)).filter(Boolean), colors: x.detail?.colors ?? [],
    };
  });
}

export async function getTrendOptions(request: NextRequest, kind: TrendOptionKind): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  try {
    return NextResponse.json({ items: await listTrendOptions(supabaseAdmin(), kind, sp.get("usage") === "1", sp.get("archived") === "1"), error: null });
  } catch (e) { return NextResponse.json({ items: [], error: (e as Error).message }, { status: 503 }); }
}

type Assign = { trend_id: string; key: string; themes: string[] };

/** ตั้งหมวดของหลายรูป — อ่านค่าล่าสุดแล้วแก้เฉพาะรูปที่สั่ง · มีคนแก้พร้อมกัน = อ่านใหม่แล้วลองซ้ำ · คืนค่าเดิมไว้ย้อน */
async function assignThemes(admin: Admin, items: Assign[]): Promise<{ before: Assign[]; failed: number }> {
  const byTrend = new Map<string, Assign[]>();
  for (const it of items) byTrend.set(it.trend_id, [...(byTrend.get(it.trend_id) ?? []), it]);
  const before: Assign[] = [];
  let failed = 0;
  for (const [id, list] of byTrend) {
    let done = false;
    for (let n = 0; n < 3 && !done; n++) {
      const { data } = await admin.from("erp_creative_trends").select("ref_images, ref_meta, updated_at").eq("id", id).maybeSingle();
      if (!data) break;
      const keys = new Set((data.ref_images as string[] | null) ?? []);
      const cur = cleanTrendRefMeta(data.ref_meta);
      const real = list.filter((x) => keys.has(x.key));
      if (!real.length) break;
      let meta = cur;
      for (const x of real) meta = withThemes(meta, x.key, x.themes);
      const { data: ok, error } = await admin.from("erp_creative_trends").update({ ref_meta: meta, updated_at: new Date().toISOString() })
        .eq("id", id).eq("updated_at", data.updated_at as string).select("id");
      if (error) { console.error("[trend-themes]", error.message); break; }
      if (ok?.length) { done = true; failed += list.length - real.length; before.push(...real.map((x) => ({ trend_id: id, key: x.key, themes: cur[x.key]?.themes ?? [] }))); }
    }
    if (!done) failed += list.length;
  }
  return { before, failed };
}

const isAssign = (x: unknown): x is Assign => { const a = x as Assign | null; return !!a && isId(a.trend_id) && typeof a.key === "string" && a.key.length < 500 && Array.isArray(a.themes); };

export async function postTrendOptions(request: NextRequest, body: OptionOp, actor: Actor): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const admin = supabaseAdmin();
  const audit = (action: string, kind: string, id: string | null, metadata: Record<string, unknown>) =>
    writeAuditId(admin, { action, entityType: `options.${kind}`, entityId: id, actorId: actor.id, actorName: actor.name, metadata });
  const now = () => new Date().toISOString();

  if (body.op === "undo") {
    if (!isId(body.audit_id)) return bad("ไม่พบรายการที่จะย้อน");
    const { data: log } = await admin.from("audit_logs").select("id, action, entity_type, entity_id, metadata").eq("id", body.audit_id).maybeSingle();
    const meta = (log?.metadata ?? {}) as Record<string, unknown>;
    const u = meta.undo as { type: string; id?: string; values?: Record<string, unknown>; items?: Assign[]; rows?: { id: string; sort_order: number }[] } | undefined;
    if (!log || !String(log.entity_type).startsWith("options.trend_") || !u) return bad("รายการนี้ย้อนไม่ได้");
    if (meta.undone_at) return bad("ย้อนไปแล้ว");
    if (u.type === "trend_set") {
      const { error } = await admin.from(TABLE).update({ ...u.values, updated_at: now() }).eq("id", String(u.id));
      if (error) return bad(FAIL, 500);
    } else if (u.type === "trend_order") {
      const res = await Promise.all((u.rows ?? []).map((r) => admin.from(TABLE).update({ sort_order: r.sort_order }).eq("id", r.id)));
      if (res.some((r) => r.error)) return bad(FAIL, 500);
    } else if (u.type === "trend_assign") {
      const r = await assignThemes(admin, u.items ?? []);
      if (!r.before.length) return bad(FAIL, 409);
    } else return bad("รายการนี้ย้อนไม่ได้");
    await admin.from("audit_logs").update({ metadata: { ...meta, undone_at: now(), undone_by: actor.name } }).eq("id", log.id);
    await audit("undo", String(log.entity_type).replace("options.", ""), (log.entity_id as string | null) ?? null, { undo_of: log.id, action: log.action, changes: [{ field: "undo", old: log.action, new: "ย้อนกลับแล้ว", label: "ย้อนกลับ" }] });
    return NextResponse.json({ ok: true, error: null });
  }

  let rows: Row[];
  try { rows = await loadRows(admin); } catch (e) { return bad((e as Error).message, 503); }
  const activeType = (id: unknown) => rows.find((r) => r.id === id && !r.parent_id && r.is_active);

  if (body.op === "trend_assign") {
    const items = (Array.isArray(body.items) ? body.items : []).filter(isAssign).slice(0, 2000)
      .map((x) => ({ ...x, themes: [...new Set(x.themes.filter((id) => rows.some((r) => r.id === id && r.parent_id)))] }));
    if (!items.length) return bad("เลือกรูปก่อน");
    const { before, failed } = await assignThemes(admin, items);
    if (!before.length) return bad("ย้ายหมวดไม่สำเร็จ รูปอาจถูกลบหรือมีคนแก้พร้อมกัน ลองโหลดหน้าใหม่", 409);
    const nameOf = (ids: string[]) => ids.map((id) => rows.find((r) => r.id === id)?.name).filter(Boolean).join(", ") || null;
    const one = before.length === 1 ? items.find((x) => x.trend_id === before[0].trend_id && x.key === before[0].key) : null;
    const auditId = await audit("assign", "trend_theme", null, {
      image_count: before.length,
      changes: [{ field: "themes", old: one ? nameOf(before[0].themes) : null, new: nameOf([...new Set((one ? [one] : items).flatMap((x) => x.themes))]), label: `หมวดของรูป ${before.length} รูป` }],
      undo: { type: "trend_assign", items: before },
    });
    return NextResponse.json({ ok: true, changed: before.length, failed, audit_id: auditId, error: null });
  }

  const kind = "kind" in body ? body.kind : null;
  if (!isTrendKind(kind)) return bad("ไม่รู้จักชนิดตัวเลือก");
  const isSub = kind === "trend_theme";
  const sameLevel = (parent: string | null) => rows.filter((r) => r.parent_id === parent);

  if (body.op === "create") {
    const name = String(body.name ?? "").trim().replace(/\s+/g, " ");
    if (!name || name.length > 80) return bad("ใส่ชื่อ 1-80 ตัวอักษร");
    const parent = isSub ? body.group_id ?? null : null;
    if (isSub && !activeType(parent)) return bad("เลือกประเภทก่อน");
    const hit = sameLevel(parent).find((r) => normName(r.name) === normName(name));
    if (hit?.is_active) return bad(`มี${label(kind)} "${hit.name}" อยู่แล้ว`);
    const res = hit
      ? await admin.from(TABLE).update({ is_active: true, updated_at: now() }).eq("id", hit.id).select("id").single()
      : await admin.from(TABLE).insert({ parent_id: parent, name, name_en: txt(body.name_en, 80), created_by: actor.id, sort_order: Math.max(0, ...sameLevel(parent).map((r) => r.sort_order)) + 1 }).select("id").single();
    if (res.error) return bad(FAIL, 500);
    const id = String(res.data.id);
    const auditId = await audit("create", kind, id, { name, restored: !!hit, changes: [{ field: "name", old: null, new: name, label: `เพิ่ม${label(kind)}` }], undo: { type: "trend_set", id, values: { is_active: false } } });
    return NextResponse.json({ item: { id, name, name_en: hit?.name_en ?? txt(body.name_en, 80), group_id: parent, active: true } satisfies OptionItem, audit_id: auditId, error: null });
  }

  if (body.op === "reorder") {
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).filter(isId))];
    const list = ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is Row => !!r);
    if (!list.length || list.some((r) => r.parent_id !== list[0].parent_id || !!r.parent_id !== isSub)) return bad("จัดลำดับได้เฉพาะรายการในกลุ่มเดียวกัน");
    const res = await Promise.all(list.map((r, i) => admin.from(TABLE).update({ sort_order: i + 1 }).eq("id", r.id)));
    if (res.some((r) => r.error)) return bad(FAIL, 500);
    const old = [...list].sort((a, b) => a.sort_order - b.sort_order);
    const auditId = await audit("reorder", kind, list[0].parent_id, {
      changes: [{ field: "sort_order", old: old.map((r) => r.name).join(" › "), new: list.map((r) => r.name).join(" › "), label: "ลำดับ" }],
      undo: { type: "trend_order", rows: list.map((r) => ({ id: r.id, sort_order: r.sort_order })) },
    });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }

  // ที่เหลือทำกับตัวเดียว
  const me = "id" in body ? rows.find((r) => r.id === body.id && !!r.parent_id === isSub) : undefined;
  if (!me) return bad(`ไม่พบ${label(kind)}นี้`, 404);

  if (body.op === "archive" || body.op === "restore") {
    const on = body.op === "restore";
    if (on && isSub && !activeType(me.parent_id)) return bad("ประเภทของหมวดนี้อยู่ในถังขยะ กู้ประเภทคืนก่อน");
    if (on && sameLevel(me.parent_id).some((r) => r.id !== me.id && r.is_active && normName(r.name) === normName(me.name))) return bad(`มี "${me.name}" ตัวใหม่อยู่แล้ว เปลี่ยนชื่อตัวนั้นก่อน`);
    const { error } = await admin.from(TABLE).update({ is_active: on, updated_at: now() }).eq("id", me.id);
    if (error) return bad(FAIL, 500);
    const auditId = await audit(body.op, kind, me.id, { name: me.name, changes: [{ field: "is_active", old: !on, new: on, label: on ? "กู้คืนจากถังขยะ" : "เก็บเข้าถังขยะ" }], undo: { type: "trend_set", id: me.id, values: { is_active: !on } } });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }

  if (body.op === "rename" || body.op === "set_detail") {
    const b = body as Partial<Record<"name" | "name_en" | "group_id" | "icon" | "summary" | "how_to_use" | "colors" | "search_terms", unknown>>;
    const patch: Record<string, unknown> = {};
    if (b.name !== undefined) {
      const name = String(b.name ?? "").trim().replace(/\s+/g, " ");
      if (!name || name.length > 80) return bad("ใส่ชื่อ 1-80 ตัวอักษร");
      patch.name = name;
    }
    if (b.name_en !== undefined) patch.name_en = txt(b.name_en, 80);
    if (b.icon !== undefined) patch.icon = txt(b.icon, 200);
    if (b.summary !== undefined) patch.summary = txt(b.summary, 2000);
    if (b.how_to_use !== undefined) patch.how_to_use = txt(b.how_to_use, 2000);
    if (b.colors !== undefined) patch.colors = cleanTrendColors(b.colors);
    if (isSub && b.search_terms !== undefined) patch.search_terms = cleanSearchTerms(b.search_terms);
    if (isSub && b.group_id !== undefined) {
      if (!activeType(b.group_id)) return bad("เลือกประเภทก่อน");
      patch.parent_id = b.group_id;
      if (b.group_id !== me.parent_id) patch.sort_order = Math.max(0, ...sameLevel(b.group_id as string).map((r) => r.sort_order)) + 1;
    }
    const parent = (patch.parent_id as string | undefined) ?? me.parent_id, name = String(patch.name ?? me.name);
    if (sameLevel(parent).some((r) => r.id !== me.id && r.is_active && normName(r.name) === normName(name))) return bad(`มี${label(kind)} "${name}" อยู่แล้ว`);
    const before = me as unknown as Record<string, unknown>;
    const changes = auditDiff(before, patch);
    if (!changes.length) return NextResponse.json({ ok: true, audit_id: null, error: null });
    const { error } = await admin.from(TABLE).update({ ...patch, updated_at: now() }).eq("id", me.id);
    if (error) return bad(FAIL, 500);
    const auditId = await audit("update", kind, me.id, { name, changes, undo: { type: "trend_set", id: me.id, values: Object.fromEntries(Object.keys(patch).map((k) => [k, before[k] ?? (k === "colors" || k === "search_terms" ? [] : null)])) } });
    return NextResponse.json({ ok: true, audit_id: auditId, error: null });
  }
  return bad("ไม่รู้จักคำสั่ง");
}
