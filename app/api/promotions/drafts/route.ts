/**
 * สร้างโปร (ปุ่ม "+ สร้างโปร" หน้า /master/promotions · สเปก 4.1 · เจ้าของเลือกแบบ A 2026-12-05)
 * --------------------------------------------------------------------------
 * ⚠️ เฉพาะแอดมิน — เช็กที่เซิร์ฟเวอร์ทุกคำขอ (สิทธิ์ products.platforms.publish + ตำแหน่ง admin)
 * GET [?deleted=1] → { drafts, shops (ร้านที่เชื่อม + เปิดให้สร้างไหม), settings, with_cost }
 * POST { action, ... }
 *   save     { id?, kind, name, start_at, end_at, config, sku_ids, targets[{platform,brand_id}], acks } → บันทึกร่าง (ยังไม่แตะร้าน)
 *   preview  { kind, name, start_at, end_at, config, sku_ids, targets }  → ตรวจกำไรต่อสินค้า + เตือนโปรซ้อน/สต๊อก + ประมาณยอด (ไม่บันทึก)
 *   send     { id, confirm: true }      → ส่งขึ้น Shopee จริง (ลดราคาสินค้า/คูปอง) ⚠️ ดึงคืนไม่ได้ (ปิดโปรได้)
 *   close    { id, platform, brand_id } → ปิดโปรบนร้าน (ยังไม่เริ่ม = ลบ · กำลังใช้ = จบทันที)
 *   end      { id, end_at }             → แก้วันจบ (ร่าง + บนร้าน)
 *   probe    { platform, brand_id }     → ตรวจสิทธิ์เขียนโปร (ไม่เปลี่ยนอะไรในร้าน)
 *   delete / restore { id }             → ลบแบบเก็บไว้ก่อน / กู้คืน
 *   settings { shops[{platform,brand_id,enabled}], min_margin_pct } → ตั้งร้านที่สร้างโปรได้ + เกณฑ์กำไรขั้นต่ำ
 * ทุกการเปลี่ยนแปลงลงประวัติ (audit_logs · entity promo_draft / promo_create_settings)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { getUserRole } from "@/lib/field-permissions";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAudit } from "@/lib/audit";
import { COST_PERM } from "@/lib/cost-access";
import { CREATE_KINDS, cleanConfig, draftProblems, parseCreateSettings, type CreateKind, type DraftInput } from "@/lib/promo-create";
import {
  UserError, changeEnd, closeTarget, getDraft, listDrafts, loadCreateSettings, loadCreateShops, previewDraft, probeShop,
  saveCreateSettings, saveDraft, sendDraft, setDraftDeleted,
} from "@/lib/promo-create-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;
const NO_STORE = { "Cache-Control": "no-store" };
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

/** แอดมินเท่านั้น (ตรงกับปุ่มบนหน้า) */
async function guardPromoAdmin(request: NextRequest): Promise<NextResponse | null> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  if ((await getUserRole(request)) !== "admin") return NextResponse.json({ error: "สร้าง/ส่งโปรได้เฉพาะแอดมิน" }, { status: 403 });
  return null;
}

function inputOf(b: Record<string, unknown>): DraftInput & { acks: string[] } {
  const kind = (CREATE_KINDS as string[]).includes(String(b.kind)) ? String(b.kind) as CreateKind : "discount";
  const iso = (v: unknown) => { const t = Date.parse(String(v ?? "")); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
  const targets = (Array.isArray(b.targets) ? b.targets : []).map((t) => t && typeof t === "object" ? t as Record<string, unknown> : null)
    .filter((t): t is Record<string, unknown> => !!t && typeof t.platform === "string" && isUuid(t.brand_id))
    .map((t) => ({ platform: String(t.platform), brand_id: String(t.brand_id) }));
  return {
    kind, name: String(b.name ?? "").slice(0, 120), start_at: iso(b.start_at), end_at: iso(b.end_at), config: cleanConfig(b.config),
    sku_ids: (Array.isArray(b.sku_ids) ? b.sku_ids : []).filter(isUuid), targets,
    acks: (Array.isArray(b.acks) ? b.acks : []).filter((x): x is string => typeof x === "string").slice(0, 500),
  };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardPromoAdmin(request); if (denied) return denied;
  try {
    const admin = supabaseAdmin();
    const settings = await loadCreateSettings(admin);
    const [drafts, shops, withCost] = await Promise.all([listDrafts(admin, { deleted: request.nextUrl.searchParams.get("deleted") === "1" }), loadCreateShops(admin, settings), apiCan(request, COST_PERM)]);
    return NextResponse.json({ drafts, shops, settings, with_cost: withCost }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/promotions/drafts GET]", e);
    return NextResponse.json({ error: "โหลดร่างโปรไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardPromoAdmin(request); if (denied) return denied;
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  const action = String(b.action ?? "");
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const audit = (act: string, entityId: string | null, metadata: Record<string, unknown>, entityType = "promo_draft") =>
    writeAudit(admin, { action: act, entityType, entityId, actorId: actor.id, actorName: actor.name, metadata });
  try {
    if (action === "save") {
      const input = inputOf(b);
      const probs = draftProblems(input);
      if (probs.length) return NextResponse.json({ error: probs.join(" · ") }, { status: 400 });
      const settings = await loadCreateSettings(admin);
      const shops = await loadCreateShops(admin, settings);
      const id = isUuid(b.id) ? b.id : null;
      const { draft, before } = await saveDraft(admin, input, id, actor, shops);
      const pick = (d: typeof draft | null) => d && { kind: d.kind, name: d.name, start_at: d.start_at, end_at: d.end_at, config: d.config, sku_ids: d.sku_ids, targets: d.targets.map((t) => `${t.platform}|${t.brand_id}`) };
      await audit(before ? "update" : "create", draft.id, { name: draft.name, changes: auditDiff(pick(before) ?? {}, pick(draft) ?? {}) });
      return NextResponse.json({ ok: true, draft }, { headers: NO_STORE });
    }
    if (action === "preview") {
      const input = inputOf(b);
      const [settings, withCost] = await Promise.all([loadCreateSettings(admin), apiCan(request, COST_PERM)]);
      const res = await previewDraft(admin, input, { withCost, settings });
      return NextResponse.json(res, { headers: NO_STORE });
    }
    if (action === "send") {
      if (!isUuid(b.id) || b.confirm !== true) return NextResponse.json({ error: "ต้องกดยืนยันในหน้ายืนยันก่อนส่งขึ้นร้าน" }, { status: 400 });
      const r = await sendDraft(admin, b.id);
      await audit("send", r.draft.id, { name: r.draft.name, kind: r.draft.kind, sent: r.sent, failed: r.failed, targets: r.draft.targets.map((t) => ({ shop: `${t.platform}|${t.brand_id}`, status: t.status, promo_id: t.promo_id ?? null, error: t.error ?? null })) });
      return NextResponse.json({ ok: true, ...r }, { headers: NO_STORE });
    }
    if (action === "close") {
      if (!isUuid(b.id) || typeof b.platform !== "string" || !isUuid(b.brand_id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
      const d = await closeTarget(admin, b.id, b.platform, b.brand_id);
      await audit("close", d.id, { name: d.name, shop: `${b.platform}|${b.brand_id}`, changes: auditDiff({ status: "sent" }, { status: "closed" }) });
      return NextResponse.json({ ok: true, draft: d }, { headers: NO_STORE });
    }
    if (action === "end") {
      if (!isUuid(b.id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
      const r = await changeEnd(admin, b.id, String(b.end_at ?? ""));
      await audit("update", r.draft.id, { name: r.draft.name, changes: auditDiff({ end_at: r.before }, { end_at: r.draft.end_at }), shop_errors: r.errors });
      return NextResponse.json({ ok: true, draft: r.draft, errors: r.errors }, { headers: NO_STORE });
    }
    if (action === "probe") {
      if (typeof b.platform !== "string" || !isUuid(b.brand_id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
      const r = await probeShop(admin, b.platform, b.brand_id);
      return NextResponse.json({ ok: true, ...r }, { headers: NO_STORE });
    }
    if (action === "delete" || action === "restore") {
      if (!isUuid(b.id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
      const d = await setDraftDeleted(admin, b.id, action === "delete");
      await audit(action === "delete" ? "delete" : "restore", d.id, { name: d.name, changes: auditDiff({ deleted: action !== "delete" }, { deleted: action === "delete" }) });
      return NextResponse.json({ ok: true, draft: d }, { headers: NO_STORE });
    }
    if (action === "settings") {
      const next = parseCreateSettings({ shops: b.shops, min_margin_pct: b.min_margin_pct });
      const before = await saveCreateSettings(admin, next);
      await audit("update", null, { key: "promo_create_settings", changes: auditDiff(before as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>) }, "promo_create_settings");
      const shops = await loadCreateShops(admin, next);
      return NextResponse.json({ ok: true, settings: next, shops }, { headers: NO_STORE });
    }
    if (action === "get") {
      if (!isUuid(b.id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
      const d = await getDraft(admin, b.id);
      return d ? NextResponse.json({ draft: d }, { headers: NO_STORE }) : NextResponse.json({ error: "ไม่พบร่างนี้" }, { status: 404 });
    }
    return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(`[api/promotions/drafts ${action}]`, e);
    return NextResponse.json({ error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
