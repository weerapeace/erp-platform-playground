/**
 * ย้ายระบบสต๊อก (ตั้งค่า › ย้ายระบบ · เจ้าของเลือก 2026-12-14 ข้อ 1, 2, 3, 4, 6) — server lib/stock-migration-server
 *   GET → ภาพรวมทุกแบรนด์ (ขั้น · ยอดตรงกับร้านตอนนี้ + ประวัติรายวัน · ด่านตัดริบบิ้น) · สิทธิ์ stock.view · เก็บผล 60 วิ (?fresh=1)
 *   GET ?opening=1&brand=&source=<ร้าน> → ตารางเทียบยอดตั้งต้นจากร้านต้นทาง + ร้านอื่น (อ่านอย่างเดียว) · stock.view
 *   POST { action, brand_id, ... }
 *     opening_apply { source, rows:[{sku_id,qty}] } · opening_undo → stock.adjust (ลง ledger กลาง ย้อนทั้งชุดได้)
 *     shadow_start · shadow_stop → stock.adjust + products.platforms.edit
 *     tick { key: exported|readonly|cancelled, on } → products.platforms.edit
 *     ribbon_cut { channel_id, confirm_off: true } · ribbon_undo { channel_id } → products.platforms.manage_accounts
 *     match_now → stock.view (เทียบวันนี้ใหม่)
 *   + 2026-12-16 (เจ้าของเลือกรอบ 2 แบบ A + ข้อ 1-8):
 *     opening_apply { overwrite?, confirm_text } — ค่าเริ่มไม่ทับตัวที่มียอดแล้ว · ทับ = พิมพ์ "ตั้งใหม่ทั้งหมด"
 *     opening_file { source, rows:[{code,qty}] } → ตารางเทียบ + เติมจากไฟล์ Zort/BigSeller (อ่านอย่างเดียว · stock.view)
 *     ribbon_cut_brand { confirm_off, confirm_text:"ตัดริบบิ้น", buffer? } · ribbon_undo_brand → manage_accounts (ทุกร้านของแบรนด์)
 *     buffer { qty } | { prev } → products.platforms.edit (กันของไว้ทุกร้านของแบรนด์ · ย้อนด้วย prev)
 *     promo { hours: 6|24|72|0 } | { until } → platform_orders.manage (โหมดโปร ดึงออเดอร์ทุก 5 นาที · ไม่ต้องมี brand_id)
 *   ทุกการเปลี่ยน audit changes · ⚠️ ไม่ส่งอะไรขึ้นร้านเอง (ส่งจริงเกิดจากตัวตั้งเวลาเดิม เฉพาะร้านที่ตัดริบบิ้น)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { isStockShop } from "@/lib/online-stock";
import {
  loadMigrationOverview, openingPreview, openingWithFile, openingApply, cutBrandRibbon, undoBrandRibbon, setBrandBuffer, setPromo, openingUndo, startShadow, stopShadow, tickOldApp, cutRibbon, undoRibbon, recordDailyMatch,
  OLD_APP_KEYS, type MigrationOverview, type OldAppKey,
} from "@/lib/stock-migration-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const TTL_MS = 60_000;
let cache: { at: number; data: MigrationOverview } | null = null;
const UUID_RE = /^[0-9a-f-]{36}$/i;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
/** คำที่ต้องพิมพ์ยืนยัน (ไทย/อังกฤษ ตามภาษาหน้าจอ) */
const OVERWRITE_WORDS = ["ตั้งใหม่ทั้งหมด", "RESET ALL"];
const RIBBON_WORDS = ["ตัดริบบิ้น", "GO LIVE"];

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const admin = supabaseAdmin();
  try {
    if (sp.get("opening") === "1") {
      const brand = sp.get("brand") ?? ""; const source = sp.get("source") ?? "";
      if (!UUID_RE.test(brand) || !isStockShop(source)) return fail("เลือกแบรนด์และร้านต้นทางก่อน");
      return NextResponse.json({ rows: await openingPreview(admin, brand, source) });
    }
    if (sp.get("fresh") === "1" || !cache || Date.now() - cache.at >= TTL_MS) cache = { at: Date.now(), data: await loadMigrationOverview(admin) };
    return NextResponse.json(cache.data);
  } catch (e) {
    console.error("[stock-migration GET]", e);
    return fail("โหลดไม่สำเร็จ กรุณาลองใหม่", 500);
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return fail("ข้อมูลไม่ถูกต้อง"); }
  const action = String(body.action ?? "");
  const brandId = String(body.brand_id ?? "");
  if (action !== "match_now" && action !== "promo" && !UUID_RE.test(brandId)) return fail("ไม่พบแบรนด์");
  const need = async (...keys: Parameters<typeof apiCan>[1][]) => { for (const k of keys) if (!(await apiCan(request, k))) return false; return true; };
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  const audit = (what: string, changes: unknown, extra: Record<string, unknown> = {}) =>
    writeAuditFor(request, admin, { action: "update", entityType: "brands", entityId: brandId || null, metadata: { what: `stock_migration.${what}`, changes, ...extra } });
  try {
    let out: unknown;
    switch (action) {
      case "match_now": {
        out = await recordDailyMatch(admin, { force: true });
        break;
      }
      case "opening_apply": {
        if (!(await need("stock.adjust"))) return fail("ต้องมีสิทธิ์ปรับสต๊อก", 403);
        const source = String(body.source ?? "");
        if (!isStockShop(source) && source !== "file") return fail("เลือกร้านต้นทางก่อน");
        const rows = Array.isArray(body.rows) ? (body.rows as { sku_id?: unknown; qty?: unknown }[]).map((r) => ({ sku_id: String(r.sku_id ?? ""), qty: Number(r.qty) })).filter((r) => UUID_RE.test(r.sku_id)).slice(0, 10000) : [];
        if (!rows.length) return fail("ยังไม่มีรายการ");
        // ข้อ 5: "ตั้งใหม่ทั้งหมด" ทับยอดที่มีอยู่ → ต้องพิมพ์ยืนยัน
        const overwrite = body.overwrite === true;
        if (overwrite && !OVERWRITE_WORDS.includes(String(body.confirm_text ?? "").trim())) return fail("พิมพ์ \"ตั้งใหม่ทั้งหมด\" เพื่อยืนยันการทับยอดเดิม");
        const r = await openingApply(admin, brandId, source, rows, actor, { overwrite });
        await audit("opening", auditDiff({ opening_batch: r.before.opening_batch }, { opening_batch: r.after.opening_batch }), { source, overwrite, applied: r.applied, skipped: r.skipped.length, kept_existing: r.kept.length });
        out = { batch: r.batch, applied: r.applied, skipped: r.skipped, kept: r.kept.length };
        break;
      }
      case "opening_file": {
        // อ่านอย่างเดียว: เติมยอดจากไฟล์ Zort/BigSeller ให้ตัวที่ร้านต้นทางไม่มี (ข้อ 2)
        const source = String(body.source ?? "");
        if (!isStockShop(source)) return fail("เลือกร้านต้นทางก่อน");
        const rows = Array.isArray(body.rows) ? (body.rows as { code?: unknown; qty?: unknown }[]).map((r) => ({ code: String(r.code ?? "").trim(), qty: Number(r.qty) })).filter((r) => r.code && Number.isFinite(r.qty)).slice(0, 20000) : [];
        if (!rows.length) return fail("ไฟล์ไม่มีรหัส + ยอด");
        out = await openingWithFile(admin, brandId, source, rows);
        return NextResponse.json(out);
      }
      case "ribbon_cut_brand": {
        if (!(await need("products.platforms.manage_accounts"))) return fail("ต้องมีสิทธิ์จัดการบัญชีร้าน", 403);
        if (body.confirm_off !== true) return fail("ต้องยืนยันว่าปิดซิงก์สต๊อกในโปรแกรมเดิมแล้ว");
        if (!RIBBON_WORDS.includes(String(body.confirm_text ?? "").trim())) return fail("พิมพ์ \"ตัดริบบิ้น\" เพื่อยืนยัน");
        const buffer = body.buffer == null || body.buffer === "" ? null : Number(body.buffer);
        if (buffer != null && (!Number.isFinite(buffer) || buffer < 0)) return fail("จำนวนกันไว้ไม่ถูกต้อง");
        const r = await cutBrandRibbon(admin, brandId, actor, { buffer });
        await audit("ribbon_cut_brand",
          auditDiff(Object.fromEntries(r.channels.flatMap((c) => [[`${c.label}.mode`, c.prev_mode], [`${c.label}.buffer`, c.prev_buffer]])), Object.fromEntries(r.channels.flatMap((c) => [[`${c.label}.mode`, "live"], [`${c.label}.buffer`, r.buffer ?? c.prev_buffer]]))),
          { channels: r.channels.map((c) => c.id), external_off: true, skipped_unsupported: r.skipped_unsupported });
        out = { channels: r.channels, buffer: r.buffer, skipped_unsupported: r.skipped_unsupported };
        break;
      }
      case "ribbon_undo_brand": {
        if (!(await need("products.platforms.manage_accounts"))) return fail("ต้องมีสิทธิ์จัดการบัญชีร้าน", 403);
        const r = await undoBrandRibbon(admin, brandId, actor);
        await audit("ribbon_undo_brand", auditDiff({ mode: "live" }, { mode: "dry_run", ...(r.relocked ? { external_off: false } : {}) }), { channels: r.undone });
        out = { undone: r.undone.length, relocked: r.relocked };
        break;
      }
      case "buffer": {
        if (!(await need("products.platforms.edit"))) return fail("ต้องมีสิทธิ์แก้ร้าน", 403);
        let set: { qty: number } | { prev: Record<string, number> };
        if (body.prev && typeof body.prev === "object") set = { prev: Object.fromEntries(Object.entries(body.prev as Record<string, unknown>).filter(([k]) => UUID_RE.test(k)).map(([k, v]) => [k, Number(v) || 0])) };
        else { const q = Number(body.qty); if (!Number.isFinite(q) || q < 0) return fail("จำนวนกันไว้ไม่ถูกต้อง"); set = { qty: q }; }
        const r = await setBrandBuffer(admin, brandId, set);
        await audit("buffer", auditDiff(r.prev, r.next));
        out = { prev: r.prev, next: r.next };
        break;
      }
      case "promo": {
        if (!(await need("platform_orders.manage"))) return fail("ต้องมีสิทธิ์จัดการออเดอร์แพลตฟอร์ม", 403);
        const set = "until" in body ? { until: body.until == null ? null : String(body.until) } : { hours: Number(body.hours) || 0 };
        const r = await setPromo(admin, set, actor);
        await writeAuditFor(request, admin, { action: "update", entityType: "settings", entityId: "order_pull_promo", metadata: { what: "order_pull_promo", changes: auditDiff({ until: r.before.until }, { until: r.after.until }) } });
        out = { promo: r.after, previous_until: r.before.until };
        break;
      }
      case "opening_undo": {
        if (!(await need("stock.adjust"))) return fail("ต้องมีสิทธิ์ปรับสต๊อก", 403);
        const r = await openingUndo(admin, brandId, actor);
        await audit("opening_undo", auditDiff({ opening_batch: r.before.opening_batch }, { opening_batch: null }), { undone: r.undone });
        out = { undone: r.undone, skipped: r.skipped };
        break;
      }
      case "shadow_start": {
        if (!(await need("stock.adjust", "products.platforms.edit"))) return fail("ต้องมีสิทธิ์ปรับสต๊อกและแก้ร้าน", 403);
        const r = await startShadow(admin, brandId, actor);
        await audit("shadow_start", auditDiff({ shadow_from: r.before.shadow_from }, { shadow_from: r.after.shadow_from }), { ledger_turned_on: r.ledger_turned_on, channels_to_preview: r.channels_to_preview });
        out = { shadow_from: r.after.shadow_from, ledger_turned_on: r.ledger_turned_on, channels_to_preview: r.channels_to_preview };
        break;
      }
      case "shadow_stop": {
        if (!(await need("stock.adjust", "products.platforms.edit"))) return fail("ต้องมีสิทธิ์ปรับสต๊อกและแก้ร้าน", 403);
        const r = await stopShadow(admin, brandId);
        await audit("shadow_stop", auditDiff({ shadow_from: r.before.shadow_from }, { shadow_from: null }));
        out = { ok: true, previous: r.before.shadow_from };
        break;
      }
      case "tick": {
        if (!(await need("products.platforms.edit"))) return fail("ต้องมีสิทธิ์แก้ร้าน", 403);
        const key = String(body.key) as OldAppKey;
        if (!(OLD_APP_KEYS as readonly string[]).includes(key)) return fail("ข้อไม่ถูกต้อง");
        const r = await tickOldApp(admin, brandId, key, body.on !== false);
        await audit("old_app", auditDiff({ [key]: !!r.before.old_app[key] }, { [key]: !!r.after.old_app[key] }));
        out = { old_app: r.after.old_app };
        break;
      }
      case "ribbon_cut": {
        if (!(await need("products.platforms.manage_accounts"))) return fail("ต้องมีสิทธิ์จัดการบัญชีร้าน", 403);
        if (body.confirm_off !== true) return fail("ต้องยืนยันว่าปิดซิงก์สต๊อกในโปรแกรมเดิมแล้ว");
        const ch = String(body.channel_id ?? "");
        if (!UUID_RE.test(ch)) return fail("ไม่พบร้าน");
        const r = await cutRibbon(admin, brandId, ch, actor);
        await audit("ribbon_cut", auditDiff({ mode: r.prev_mode, external_off: !!r.external.prev?.off_at }, { mode: "live", external_off: true }), { channel_id: ch, label: r.label });
        out = { ribbon: r.after.ribbons[ch] };
        break;
      }
      case "ribbon_undo": {
        if (!(await need("products.platforms.manage_accounts"))) return fail("ต้องมีสิทธิ์จัดการบัญชีร้าน", 403);
        const ch = String(body.channel_id ?? "");
        if (!UUID_RE.test(ch)) return fail("ไม่พบร้าน");
        const r = await undoRibbon(admin, brandId, ch, actor);
        await audit("ribbon_undo", auditDiff({ mode: "live" }, { mode: "dry_run", ...(r.relocked ? { external_off: false } : {}) }), { channel_id: ch });
        out = { ribbon: r.after.ribbons[ch], relocked: r.relocked };
        break;
      }
      default: return fail("คำสั่งไม่ถูกต้อง");
    }
    cache = null;
    return NextResponse.json(out);
  } catch (e) {
    console.error("[stock-migration POST]", e);
    const msg = e instanceof Error && /[ก-๙]/.test(e.message) ? e.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่";
    return fail(msg, 500);
  }
}
