/**
 * 🎁 ของแถมตามยอด — /api/gift-rules   (กติกา lib/gift-rules · ตัวดึง lib/gift-rules-server · คู่มือ docs/gift-rules.md)
 *
 * GET                       (gift_rules.view) → { rules, trash_count, settings, fee_hist, platforms, brands, warehouses, can_manage, can_cost }
 * GET ?trash=1              (gift_rules.view) → { rules } ในถังขยะ
 * GET ?report=1&from&to     (gift_rules.view) → { rows, totals } ของแถมที่แจกไปจากบันทึกการแพ็ค (ต้นทุน = เฉพาะสิทธิ์ products.cost.view)
 * POST { action:"test", code, rule? }        (view)   → ยอด 4 ฐานของออเดอร์ + ผลของกติกาที่กำลังแก้ (ยังไม่บันทึกก็ลองได้) + ผลของกติกาที่เปิดอยู่
 * POST { action:"simulate", rule, days? }    (view)   → ลองย้อนหลัง N วัน (ค่าเริ่ม 30) — ต่อขั้น · ของที่ต้องใช้ · เกือบได้ · เหตุผลที่ไม่ได้
 * POST { action:"save", id?, rule }          (manage) → สร้าง/แก้ · audit gift_rules.create / gift_rules.update (changes)
 * POST { action:"toggle", id, is_active }    (manage) → เปิด/ปิดใช้
 * POST { action:"duplicate", id }            (manage) → ทำสำเนา (ปิดใช้ไว้ก่อน)
 * POST { action:"reorder", ids }             (manage) → ลำดับความสำคัญ (กติกาที่ไม่รวมกับตัวอื่น ตัวบนชนะ)
 * POST { action:"delete" | "restore", id }   (manage) → ลงถังขยะ / กู้คืน
 * POST { action:"purge", id }                (manage) → ลบถาวร (เฉพาะในถังขยะ · บันทึกการแพ็คเก่ายังอ่านชื่อกติกาได้ เพราะเก็บชื่อไว้ในตัว)
 * POST { action:"settings", settings }       (manage) → เช็กสต๊อก · ตัดสต๊อก (ค่าเริ่มปิด) · คลัง · % ค่าธรรมเนียม
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { whoAmI } from "@/lib/order-ops-server";
import { loadSkuCosts } from "@/lib/order-profit-server";
import { reqT } from "@/lib/lang-server";
import {
  cleanRuleInput, evaluateGifts, normalizeGiftSettings, summarizeSimulation, giftReport, cleanPackGifts, ruleFromRow,
  type GiftRule,
} from "@/lib/gift-rules";
import {
  loadGiftRules, loadGiftSettings, saveGiftSettings, historicalFeePct, buildGiftContexts, usedCounts, simulateRule, ORDER_MONEY_COLS,
} from "@/lib/gift-rules-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Row = Record<string, unknown>;
type Admin = ReturnType<typeof supabaseAdmin>;
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
/** ช่องที่บันทึก (ใช้เทียบ audit) */
const RULE_COLS = ["name", "name_en", "is_active", "starts_at", "ends_at", "basis", "mode", "tiers", "conditions", "quota", "out_of_stock", "substitutes", "sort", "note"] as const;
const pickCols = (r: Row) => Object.fromEntries(RULE_COLS.map((k) => [k, r[k] ?? null]));
const publicRule = (r: GiftRule & { row: Row }) => ({ ...r, row: undefined, created_by_name: str(r.row.created_by_name), created_at: str(r.row.created_at), updated_at: str(r.row.updated_at), deleted_at: str(r.row.deleted_at) });

async function findOrderByCode(admin: Admin, code: string): Promise<Row | null> {
  const c = code.trim().replace(/[",()]/g, "");
  if (!c) return null;
  const vs = [...new Set([c, c.toUpperCase()])];
  const { data } = await admin.from("platform_orders").select(ORDER_MONEY_COLS + ", order_no, external_order_id")
    .or(vs.flatMap((v) => [`order_no.eq."${v}"`, `external_order_id.eq."${v}"`, `tracking_no.eq."${v}"`, `package_no.eq."${v}"`]).join(",")).limit(1);
  return ((data ?? []) as unknown as Row[])[0] ?? null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "gift_rules.view"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  try {
    if (sp.get("trash") === "1") return NextResponse.json({ rules: (await loadGiftRules(admin, { trash: true })).map(publicRule), error: null });
    if (sp.get("report") === "1") return report(request, admin, sp);
    const [rules, trash, settings, canManage, canCost, plats, brands, whs] = await Promise.all([
      loadGiftRules(admin),
      admin.from("gift_rules").select("id", { count: "exact", head: true }).not("deleted_at", "is", null),
      loadGiftSettings(admin),
      apiCan(request, "gift_rules.manage"),
      apiCan(request, "products.cost.view"),
      admin.from("erp_platforms").select("code, name_th, name_en, sort_order").not("is_active", "is", false).order("sort_order"),
      admin.from("brands").select("id, name, name_en").not("is_active", "is", false).order("sort_order").order("name"),
      admin.from("erp_playground_warehouses").select("id, code, name").eq("active", true).order("code"),
    ]);
    const feeHist = await historicalFeePct(admin).catch(() => ({}));
    const sellCodes = new Set(["shopee", "lazada", "tiktok", "line_shopping", "website", "line_oa", "facebook", "instagram"]);
    return NextResponse.json({
      rules: rules.map(publicRule), trash_count: trash.count ?? 0, settings, fee_hist: feeHist,
      platforms: ((plats.data ?? []) as Row[]).filter((p) => sellCodes.has(String(p.code))).map((p) => ({ code: String(p.code), name: str(p.name_th) ?? String(p.code), name_en: str(p.name_en) })),
      brands: ((brands.data ?? []) as Row[]).map((b) => ({ id: String(b.id), name: String(b.name ?? ""), name_en: str(b.name_en) })),
      warehouses: ((whs.data ?? []) as Row[]).map((w) => ({ id: String(w.id), code: String(w.code ?? ""), name: String(w.name ?? "") })),
      can_manage: canManage, can_cost: canCost, error: null,
    });
  } catch (e) {
    console.error("[gift-rules] GET", e);
    return NextResponse.json({ error: t("โหลดกติกาของแถมไม่สำเร็จ กรุณาลองใหม่", "Couldn't load the gift rules — try again") }, { status: 500 });
  }
}

/** รายงานของแถมที่แจกไป — ช่วงวันที่ (เวลาไทย YYYY-MM-DD · ค่าเริ่ม 30 วันล่าสุด) */
async function report(request: NextRequest, admin: Admin, sp: URLSearchParams) {
  const t = reqT(request);
  const day = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 10);
  const today = day(new Date().toISOString());
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("to") ?? "") ? String(sp.get("to")) : today;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("from") ?? "") ? String(sp.get("from")) : day(new Date(Date.now() - 29 * 86_400_000).toISOString());
  const fromIso = new Date(Date.parse(`${from}T00:00:00Z`) - 7 * 3600_000).toISOString();
  const toIso = new Date(Date.parse(`${to}T00:00:00Z`) + 17 * 3600_000).toISOString();   // จบวัน `to` เวลาไทย
  const { data, error } = await admin.from("packing_sessions").select("order_id, finished_at, gifts").in("status", ["done", "problem"]).not("gifts", "is", null)
    .gte("finished_at", fromIso).lt("finished_at", toIso).order("finished_at").limit(20_000);
  if (error) return NextResponse.json({ rows: [], error: t("โหลดรายงานไม่สำเร็จ", "Couldn't load the report") }, { status: 500 });
  const sessions = ((data ?? []) as Row[]).map((r) => ({ order_id: String(r.order_id), day: day(String(r.finished_at)), gifts: cleanPackGifts(r.gifts) }));
  const rows = giftReport(sessions);
  const canCost = await apiCan(request, "products.cost.view");
  const skuIds = [...new Set(rows.flatMap((r) => r.items.map((i) => i.sku_id)).filter((x): x is string => !!x))];
  const costs = canCost && skuIds.length ? await loadSkuCosts(admin, skuIds, true).catch(() => new Map()) : new Map();
  const unit = (id: string | null) => (id ? (costs.get(id)?.unit as number | null | undefined) ?? null : null);
  const out = rows.map((r) => {
    const items = r.items.map((i) => ({ ...i, unit_cost: canCost ? unit(i.sku_id) : null }));
    const known = items.filter((i) => i.unit_cost != null);
    return { ...r, items, cost: canCost && known.length ? Math.round(known.reduce((a, i) => a + Number(i.unit_cost) * i.qty, 0)) : null, cost_partial: canCost && known.length < items.length };
  });
  return NextResponse.json({
    from, to, rows: out, can_cost: canCost,
    totals: { orders: new Set(sessions.filter((s) => s.gifts?.length).map((s) => s.order_id)).size, given: out.reduce((a, r) => a + r.given, 0), skipped: out.reduce((a, r) => a + r.skipped, 0), cost: canCost ? out.reduce((a, r) => a + (r.cost ?? 0), 0) : null },
    error: null,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "gift_rules.view"); if (denied) return denied;
  const t = reqT(request);
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as Row;
  const action = String(body.action ?? "");

  // ── ลอง (ไม่บันทึกอะไร) ──
  if (action === "test") {
    const order = await findOrderByCode(admin, String(body.code ?? ""));
    if (!order) return NextResponse.json({ error: t("ไม่พบออเดอร์นี้ — ลองเลขออเดอร์หรือเลขพัสดุ", "Order not found — try the order or tracking number") }, { status: 404 });
    const draft = body.rule ? { ...cleanRuleInput(body.rule).value, id: str(body.id) ?? "00000000-0000-4000-8000-000000000000" } as GiftRule : null;
    const [active, settings] = await Promise.all([loadGiftRules(admin, { activeOnly: true }), loadGiftSettings(admin)]);
    const all = draft ? [draft, ...active.filter((r) => r.id !== draft.id)] : active;
    const ctx = (await buildGiftContexts(admin, [order], all, settings)).get(String(order.id))!;
    const used = await usedCounts(admin, all);
    return NextResponse.json({
      order: { id: String(order.id), order_no: str(order.order_no) ?? str(order.external_order_id), platform: ctx.platform, customer_name: str(order.customer_name), ordered_at: ctx.ordered_at, status: str(order.status) },
      amounts: ctx.amounts, has_platform_gift: ctx.hasPlatformGift, new_customer: ctx.newCustomer,
      draft: draft ? evaluateGifts([draft], ctx, { used, ignoreActive: true }) : null,
      active: active.length ? evaluateGifts(active, ctx, { used }) : null,
      error: null,
    });
  }
  if (action === "simulate") {
    const { value } = cleanRuleInput(body.rule);   // ลองได้แม้ยังไม่ตั้งชื่อ/ยังไม่ผ่านตรวจ
    if (!value.tiers.length) return NextResponse.json({ error: t("ใส่ขั้นบันไดอย่างน้อย 1 ขั้นก่อนลอง", "Add at least one tier before simulating") }, { status: 400 });
    const rule = { ...value, id: str(body.id) ?? "00000000-0000-4000-8000-000000000000" } as GiftRule;
    const days = Math.min(90, Math.max(7, Math.round(Number(body.days) || 30)));
    try {
      const sim = await simulateRule(admin, rule, days);
      return NextResponse.json({ days, from: sim.from, to: sim.to, summary: summarizeSimulation(rule, sim.evals), error: null });
    } catch (e) {
      console.error("[gift-rules] simulate", e);
      return NextResponse.json({ error: t("ลองย้อนหลังไม่สำเร็จ กรุณาลองใหม่", "Simulation failed — try again") }, { status: 500 });
    }
  }

  // ── เขียน = ต้องมีสิทธิ์ตั้งกติกา ──
  if (!(await apiCan(request, "gift_rules.manage"))) return NextResponse.json({ error: t("คุณไม่มีสิทธิ์ตั้งกติกาของแถม", "You don't have permission to manage gift rules") }, { status: 403 });
  const me = await whoAmI(request, admin);
  const now = new Date().toISOString();
  const audit = (act: string, id: string, metadata: Row) => writeAudit(admin, { action: act, entityType: "gift_rules", entityId: id, actorId: me.id, actorName: me.name, metadata });
  const loadOne = async (id: string | null) => {
    if (!id) return null;
    const { data } = await admin.from("gift_rules").select("*").eq("id", id).maybeSingle();
    return (data as Row | null) ?? null;
  };

  if (action === "save") {
    const { value, error } = cleanRuleInput(body.rule);
    if (error) return NextResponse.json({ error: t(error.th, error.en) }, { status: 400 });
    const id = str(body.id);
    if (!id) {
      const { data: last } = await admin.from("gift_rules").select("sort").is("deleted_at", null).order("sort", { ascending: false }).limit(1);
      const sort = ((last ?? []) as Row[]).length ? Number(((last ?? []) as Row[])[0].sort) + 1 : 0;
      const { data, error: e } = await admin.from("gift_rules").insert({ ...value, sort, created_by: me.id, created_by_name: me.name, updated_by: me.id }).select("*").single();
      if (e || !data) return NextResponse.json({ error: t("บันทึกกติกาไม่สำเร็จ", "Couldn't save the rule") }, { status: 500 });
      await audit("gift_rules.create", String((data as Row).id), { name: value.name, changes: auditDiff({}, pickCols(data as Row)) });
      return NextResponse.json({ rule: ruleFromRow(data as Row), error: null });
    }
    const old = await loadOne(id);
    if (!old || old.deleted_at) return NextResponse.json({ error: t("ไม่พบกติกานี้ (อาจถูกลบไปแล้ว)", "Rule not found (it may have been deleted)") }, { status: 404 });
    const patch = { ...value, sort: Number(old.sort) || 0 };
    const changes = auditDiff(pickCols(old), patch);
    if (!changes.length) return NextResponse.json({ rule: ruleFromRow(old), unchanged: true, error: null });
    const { data, error: e } = await admin.from("gift_rules").update({ ...patch, updated_by: me.id, updated_at: now }).eq("id", id).select("*").single();
    if (e || !data) return NextResponse.json({ error: t("บันทึกกติกาไม่สำเร็จ", "Couldn't save the rule") }, { status: 500 });
    await audit("gift_rules.update", id, { name: value.name, changes });
    return NextResponse.json({ rule: ruleFromRow(data as Row), error: null });
  }

  if (action === "toggle") {
    const old = await loadOne(str(body.id));
    if (!old || old.deleted_at) return NextResponse.json({ error: t("ไม่พบกติกานี้", "Rule not found") }, { status: 404 });
    const on = body.is_active === true;
    if (on && !ruleFromRow(old).tiers.length) return NextResponse.json({ error: t("เปิดใช้ไม่ได้ — ยังไม่มีขั้นที่มีของแถม", "Can't activate — no tier has a gift yet") }, { status: 400 });
    const { error } = await admin.from("gift_rules").update({ is_active: on, updated_by: me.id, updated_at: now }).eq("id", String(old.id));
    if (error) return NextResponse.json({ error: t("เปลี่ยนสถานะไม่สำเร็จ", "Couldn't change the status") }, { status: 500 });
    await audit("gift_rules.update", String(old.id), { name: old.name, changes: auditDiff({ is_active: old.is_active }, { is_active: on }) });
    return NextResponse.json({ ok: true, error: null });
  }

  if (action === "duplicate") {
    const old = await loadOne(str(body.id));
    if (!old) return NextResponse.json({ error: t("ไม่พบกติกานี้", "Rule not found") }, { status: 404 });
    const src = pickCols(old);
    const { data, error } = await admin.from("gift_rules").insert({ ...src, name: `${old.name} (สำเนา)`, name_en: old.name_en ? `${old.name_en} (copy)` : null, is_active: false, sort: (Number(old.sort) || 0) + 1, created_by: me.id, created_by_name: me.name, updated_by: me.id }).select("*").single();
    if (error || !data) return NextResponse.json({ error: t("ทำสำเนาไม่สำเร็จ", "Couldn't duplicate") }, { status: 500 });
    await audit("gift_rules.create", String((data as Row).id), { name: (data as Row).name, copied_from: old.id, changes: auditDiff({}, pickCols(data as Row)) });
    return NextResponse.json({ rule: ruleFromRow(data as Row), error: null });
  }

  if (action === "reorder") {
    const ids = (Array.isArray(body.ids) ? body.ids : []).map((x) => String(x)).filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200);
    if (!ids.length) return NextResponse.json({ error: t("ไม่มีรายการให้จัดลำดับ", "Nothing to reorder") }, { status: 400 });
    const { data: before } = await admin.from("gift_rules").select("id, sort").in("id", ids);
    const old = new Map(((before ?? []) as Row[]).map((r) => [String(r.id), Number(r.sort) || 0]));
    for (let i = 0; i < ids.length; i++) if (old.get(ids[i]) !== i) await admin.from("gift_rules").update({ sort: i, updated_at: now }).eq("id", ids[i]);
    await audit("gift_rules.reorder", ids[0], { changes: auditDiff({ order: ids.slice().sort((a, b) => (old.get(a) ?? 0) - (old.get(b) ?? 0)).join(",") }, { order: ids.join(",") }) });
    return NextResponse.json({ ok: true, error: null });
  }

  if (action === "delete" || action === "restore") {
    const old = await loadOne(str(body.id));
    if (!old) return NextResponse.json({ error: t("ไม่พบกติกานี้", "Rule not found") }, { status: 404 });
    const del = action === "delete";
    const patch = del ? { deleted_at: now, deleted_by: me.id, is_active: false } : { deleted_at: null, deleted_by: null };
    const { error } = await admin.from("gift_rules").update({ ...patch, updated_at: now }).eq("id", String(old.id));
    if (error) return NextResponse.json({ error: del ? t("ลบไม่สำเร็จ", "Couldn't delete") : t("กู้คืนไม่สำเร็จ", "Couldn't restore") }, { status: 500 });
    await audit(del ? "gift_rules.delete" : "gift_rules.restore", String(old.id), { name: old.name, changes: auditDiff({ deleted_at: old.deleted_at, is_active: old.is_active }, patch) });
    return NextResponse.json({ ok: true, error: null });
  }

  if (action === "purge") {
    const old = await loadOne(str(body.id));
    if (!old) return NextResponse.json({ error: t("ไม่พบกติกานี้", "Rule not found") }, { status: 404 });
    if (!old.deleted_at) return NextResponse.json({ error: t("ลบถาวรได้เฉพาะกติกาในถังขยะ", "Only rules in the trash can be deleted permanently") }, { status: 400 });
    const { error } = await admin.from("gift_rules").delete().eq("id", String(old.id));
    if (error) return NextResponse.json({ error: t("ลบถาวรไม่สำเร็จ", "Couldn't delete permanently") }, { status: 500 });
    await audit("gift_rules.purge", String(old.id), { name: old.name, snapshot: pickCols(old) });
    return NextResponse.json({ ok: true, error: null });
  }

  if (action === "settings") {
    const before = await loadGiftSettings(admin);
    const next = normalizeGiftSettings(body.settings);
    try { await saveGiftSettings(admin, next); } catch { return NextResponse.json({ error: t("บันทึกการตั้งค่าไม่สำเร็จ", "Couldn't save the settings") }, { status: 500 }); }
    await writeAudit(admin, { action: "gift_rules.settings", entityType: "gift_rules", entityId: null, actorId: me.id, actorName: me.name, metadata: { changes: auditDiff(before as unknown as Row, next as unknown as Row) } });
    return NextResponse.json({ settings: next, error: null });
  }

  return NextResponse.json({ error: t("ไม่รู้จักคำสั่งนี้", "Unknown action") }, { status: 400 });
}
