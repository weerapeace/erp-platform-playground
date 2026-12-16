/**
 * ย้ายระบบสต๊อก ฝั่ง server (ตั้งค่า › ย้ายระบบ · เจ้าของเลือก 2026-12-14) — กติกา lib/stock-migration
 *   ใช้ของเดิมทั้งหมด ไม่มีระบบสต๊อก/ส่งยอดตัวที่ 2:
 *     แผนส่งยอด + ยอดบนร้าน = loadSyncOverview · ตั้งสต๊อกกลาง = applyAdjust/undoAdjust (ledger กลาง · ย้อนทั้งชุดได้)
 *     ใช้คู่ (โหมดเงา) = เปิดตัดคลังออนไลน์อัตโนมัติ (setLedgerEnabled) + ร้านโหมด "ดูตัวอย่าง"
 *     ตัดริบบิ้น = ร้านเป็น "ส่งจริง" ผ่านด่านเดิม (ONLINE_STOCK_LIVE + ยืนยันปิดซิงก์โปรแกรมเดิม)
 *   สถานะเก็บ ui_config stock_migration · audit ทำที่ route (/api/stock-migration)
 * ⚠️ ไม่ส่งอะไรขึ้นร้านเอง — การส่งจริงเกิดจากตัวตั้งเวลาเดิม (/api/cron/online-stock) เฉพาะร้านที่ตัดริบบิ้นแล้ว
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadSyncOverview, loadExternalSync, liveAllowed, type SyncOverview } from "@/lib/online-stock-sync-server";
import { loadLedgerSettings, setLedgerEnabled } from "@/lib/online-stock-ledger-server";
import { applyAdjust, undoAdjust } from "@/lib/stock-adjust-server";
import { ONLINE_WAREHOUSE_CODE } from "@/lib/online-stock-server";
import { resolveExternalCodes } from "@/lib/stock-compare-server";
import { EXTERNAL_SYNC_KEY, EXTERNAL_TOOL_LABEL, type ExternalSync, type PlanLine, type SyncMode } from "@/lib/online-stock-sync";
import { ONLINE_STOCK_SHOPS, type StockShop } from "@/lib/online-stock";
import {
  MIGRATION_KEY, RIBBON_UNDO_DAYS, MATCH_HISTORY_DAYS, normalizeMigration, emptyBrand, bkkDate, shopMatch, matchStreak, ribbonGates, planPcts,
  buildOpening, canUndoRibbon, ribbonCut, RIBBON_UNSUPPORTED_SHOPS, mergeOpeningFile, openingAlreadySet, brandRibbonPlan, RIBBON_BUFFER_MAX,
  PROMO_KEY, PROMO_HOURS, normalizePromo, promoDue, type PromoState, type OpeningFileLine, type MigrationState, type BrandMigration, type DayMatch, type Gate, type OpeningRow, type RibbonState, type ShopMatch, type OldAppTicks,
} from "@/lib/stock-migration";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Actor = { id: string | null; name: string | null };
const chunk = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };

export async function loadMigration(admin: Admin): Promise<MigrationState> {
  const { data } = await admin.from("ui_config").select("value").eq("key", MIGRATION_KEY).maybeSingle();
  return normalizeMigration((data as { value?: unknown } | null)?.value);
}
async function saveMigration(admin: Admin, s: MigrationState) {
  const { error } = await admin.from("ui_config").upsert({ key: MIGRATION_KEY, value: s, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error("บันทึกไม่สำเร็จ");
}
/** แก้สถานะของแบรนด์หนึ่ง (อ่าน-แก้-เขียน) → คืนค่าก่อน/หลัง ไว้ทำ audit */
async function mutateBrand(admin: Admin, brandId: string, fn: (b: BrandMigration) => void): Promise<{ before: BrandMigration; after: BrandMigration }> {
  const s = await loadMigration(admin);
  const before = s.brands[brandId] ?? emptyBrand();
  const after: BrandMigration = JSON.parse(JSON.stringify(before));
  fn(after);
  s.brands[brandId] = after;
  await saveMigration(admin, s);
  return { before, after };
}

export type ChannelView = {
  id: string; shop: StockShop; label: string; mode: SyncMode;
  matched_pct: number; counted_pct: number; match_now: Omit<ShopMatch, "diffs"> & { diffs: ShopMatch["diffs"] };
  streak: number; history: { date: string; pct: number | null }[];
  gates: Gate[]; ready: boolean; ribbon: RibbonState | null; can_undo: boolean;
  /** ระบบส่งยอดขึ้นร้านนี้ได้ไหม (LINE ยังไม่ได้) */
  supported: boolean;
  /** กันของไว้ไม่โชว์บนร้าน (ชิ้น · stock_sync_channels.buffer_qty) — ข้อ 7 */
  buffer_qty: number;
};
export type BrandView = {
  brand_id: string; brand_name: string | null; tool: ExternalSync["tool"] | null; tool_label: string; external_off: boolean;
  state: BrandMigration; channels: ChannelView[]; shops_with_stock: StockShop[];
};
export type MigrationOverview = { brands: BrandView[]; ledger_enabled: boolean; master_live: boolean; generated_at: string; promo: PromoState };

function channelLines(ov: SyncOverview, id: string): PlanLine[] { return ov.lines[id] ?? []; }

export async function loadMigrationOverview(admin: Admin, ov?: SyncOverview): Promise<MigrationOverview> {
  const [overview, state, ledger, external, promo] = await Promise.all([ov ?? loadSyncOverview(admin), loadMigration(admin), loadLedgerSettings(admin), loadExternalSync(admin), loadPromo(admin)]);
  const master = liveAllowed();
  const byBrand = new Map<string, BrandView>();
  for (const ch of overview.channels) {
    const st = state.brands[ch.brand_id] ?? emptyBrand();
    const ext = external[ch.brand_id] ?? null;
    const bv = byBrand.get(ch.brand_id) ?? {
      brand_id: ch.brand_id, brand_name: ch.brand_name, tool: ext?.tool ?? null,
      tool_label: ext ? EXTERNAL_TOOL_LABEL[ext.tool] : "โปรแกรมเดิม", external_off: !!ext && (ext.tool === "none" || !!ext.off_at),
      state: st, channels: [], shops_with_stock: [],
    };
    const lines = channelLines(overview, ch.id);
    const { matchedPct, countedPct } = planPcts(lines);
    const m = shopMatch(lines, 100);
    const hist = state.match[ch.brand_id] ?? [];
    const streak = matchStreak(hist, ch.id);
    const { gates, ready } = ribbonGates({ matchedPct, countedPct, shadowFrom: st.shadow_from, streak, exported: !!st.old_app.exported, masterLive: master });
    const ribbon = st.ribbons[ch.id] ?? null;
    if (lines.some((l) => l.shop_now != null && l.sku_id)) bv.shops_with_stock.push(ch.shop);
    bv.channels.push({
      id: ch.id, shop: ch.shop, label: ch.label, mode: ch.mode, matched_pct: matchedPct, counted_pct: countedPct, match_now: m,
      streak, history: hist.slice(-14).map((d) => ({ date: d.date, pct: d.ch[ch.id]?.pct ?? null })),
      gates, ready, ribbon, can_undo: canUndoRibbon(ribbon ?? undefined), supported: !RIBBON_UNSUPPORTED_SHOPS.includes(ch.shop), buffer_qty: ch.buffer_qty ?? 0,
    });
    byBrand.set(ch.brand_id, bv);
  }
  return { brands: [...byBrand.values()], ledger_enabled: ledger.enabled, master_live: master, generated_at: new Date().toISOString(), promo };
}

// ───────── ตั้งสต๊อกกลาง ─────────
export async function openingPreview(admin: Admin, brandId: string, source: StockShop): Promise<OpeningRow[]> {
  const ov = await loadSyncOverview(admin);
  const shops = ov.channels.filter((c) => c.brand_id === brandId).map((c) => ({ shop: c.shop, lines: channelLines(ov, c.id) }));
  return buildOpening(source, shops);
}

/**
 * เติมจากไฟล์ Zort/BigSeller (เจ้าของเลือก 2026-12-16 ข้อ 2) — อ่านอย่างเดียว คืนตารางเทียบที่รวมยอดไฟล์แล้ว
 *   รหัสในไฟล์ → SKU ด้วยตัวหาเดียวกับหน้าเทียบยอด (resolveExternalCodes) · รหัสซ้ำ = รวมยอด
 *   SKU ที่ไม่อยู่ในร้านไหนเลย → เพิ่มแถวเฉพาะ SKU ของแบรนด์นี้ (กันไฟล์ปนแบรนด์)
 */
export async function openingWithFile(admin: Admin, brandId: string, source: StockShop, file: { code: string; qty: number }[]) {
  const rows = await openingPreview(admin, brandId, source);
  const sum = new Map<string, { code: string; qty: number }>();
  for (const f of file) { const code = String(f.code ?? "").trim(); const q = Number(f.qty); if (!code || !Number.isFinite(q)) continue; const k = code.toUpperCase(); sum.set(k, { code: sum.get(k)?.code ?? code, qty: (sum.get(k)?.qty ?? 0) + q }); }
  const { skuOf } = await resolveExternalCodes(admin, [...sum.values()].map((v) => v.code));
  const bySku = new Map<string, { sku_code: string | null; qty: number }>();
  let noSku = 0;
  for (const v of sum.values()) {
    const s = skuOf(v.code);
    if (!s) { noSku++; continue; }
    bySku.set(s.id, { sku_code: s.code, qty: (bySku.get(s.id)?.qty ?? 0) + v.qty });
  }
  const inRows = new Set(rows.map((r) => r.sku_id));
  const extra = [...bySku.keys()].filter((id) => !inRows.has(id));
  const mine = new Set<string>(); const cur = new Map<string, number>();
  for (const c of chunk(extra, 300)) {
    const { data } = await admin.from("skus_v2").select("id, parent_skus_v2!inner(brand_id)").in("id", c).eq("parent_skus_v2.brand_id", brandId);
    for (const s of (data ?? []) as { id: string }[]) mine.add(s.id);
  }
  const { data: wh } = await admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle();
  const whId = (wh as { id?: string } | null)?.id;
  if (whId) for (const c of chunk([...mine], 300)) {
    const { data } = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", whId).in("product_id", c);
    for (const b of (data ?? []) as { product_id: string; qty_on_hand: number | string | null }[]) cur.set(b.product_id, Number(b.qty_on_hand) || 0);
  }
  const lines: OpeningFileLine[] = [...bySku.entries()].filter(([id]) => inRows.has(id) || mine.has(id)).map(([id, v]) => ({ sku_id: id, sku_code: v.sku_code, qty: v.qty, current: cur.has(id) ? cur.get(id)! : null }));
  return { rows: mergeOpeningFile(rows, lines), file: { codes: sum.size, matched: lines.length, no_sku: noSku, other_brand: extra.length - mine.size } };
}

/**
 * ตั้งสต๊อกกลาง — ค่าเริ่ม "ไม่ทับตัวที่มียอดแล้ว" (ข้อ 3): server เช็กยอดจริงอีกรอบ ข้ามตัวที่มียอดในคลังออนไลน์แล้ว
 *   overwrite = "ตั้งใหม่ทั้งหมด" (ข้อ 5 · route บังคับพิมพ์ยืนยัน) · ทุกครั้ง = 1 ชุดใน ledger กลาง ย้อนทีละชุดได้
 */
export async function openingApply(admin: Admin, brandId: string, source: string, rows: { sku_id: string; qty: number }[], actor: Actor, opts: { overwrite?: boolean } = {}) {
  let ok = rows.filter((r) => r.sku_id && Number.isInteger(r.qty) && r.qty >= 0);
  const kept: string[] = [];
  if (!opts.overwrite && ok.length) {
    const { data: wh } = await admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle();
    const whId = (wh as { id?: string } | null)?.id;
    const has = new Set<string>();
    if (whId) for (const c of chunk(ok.map((r) => r.sku_id), 300)) {
      const { data } = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", whId).in("product_id", c);
      for (const b of (data ?? []) as { product_id: string; qty_on_hand: number | string | null }[]) if (openingAlreadySet({ current: Number(b.qty_on_hand) })) has.add(b.product_id);
    }
    kept.push(...ok.filter((r) => has.has(r.sku_id)).map((r) => r.sku_id));
    ok = ok.filter((r) => !has.has(r.sku_id));
  }
  const lines = ok.map((r) => ({ sku_id: r.sku_id, warehouse: ONLINE_WAREHOUSE_CODE, mode: "set" as const, qty: r.qty }));
  if (!lines.length) throw new Error(kept.length ? "ทุกรายการมียอดในระบบแล้ว (ไม่ทับ) — ถ้าจะทับ เปิด \"ตั้งใหม่ทั้งหมด\"" : "ยังไม่มีรายการ");
  const res = await applyAdjust(admin, { lines, reason: "opening", note: `ตั้งสต๊อกกลางจาก ${source}${opts.overwrite ? " · ตั้งใหม่ทั้งหมด" : ""} (ย้ายระบบ)`, source: "migration_opening", actor });
  const { before, after } = await mutateBrand(admin, brandId, (b) => {
    if (!res.batch) return;
    if (b.opening_batch) b.opening_prev = [...(b.opening_prev ?? []), { batch: b.opening_batch, at: b.opening_at, source: b.opening_source }].slice(-10);
    b.opening_batch = res.batch; b.opening_at = new Date().toISOString(); b.opening_source = source;
  });
  return { ...res, before, after, kept };
}

/** ย้อนชุดตั้งยอดล่าสุด → ชุดก่อนหน้ากลับมาเป็น "ล่าสุด" (ย้อนต่อได้) */
export async function openingUndo(admin: Admin, brandId: string, actor: Actor) {
  const s = await loadMigration(admin);
  const batch = s.brands[brandId]?.opening_batch;
  if (!batch) throw new Error("ยังไม่ได้ตั้งสต๊อกกลาง");
  if (Object.values(s.brands[brandId].ribbons).some(ribbonCut)) throw new Error("ตัดริบบิ้นไปแล้ว ย้อนยอดตั้งต้นไม่ได้ — ย้อนริบบิ้นก่อน");
  const res = await undoAdjust(admin, batch, actor);
  const { before, after } = await mutateBrand(admin, brandId, (b) => {
    const prev = (b.opening_prev ?? []).slice();
    const last = prev.pop();
    b.opening_prev = prev;
    b.opening_batch = last?.batch ?? null; b.opening_at = last?.at ?? null; b.opening_source = last?.source ?? null;
  });
  return { ...res, before, after };
}

// ───────── ใช้คู่กัน (โหมดเงา) ─────────
export async function startShadow(admin: Admin, brandId: string, actor: Actor) {
  const ledger = await loadLedgerSettings(admin);
  if (!ledger.enabled) await setLedgerEnabled(admin, true, actor.name);
  // ร้านของแบรนด์ที่ยังปิด → ดูตัวอย่าง (คิดแผนให้เทียบ ไม่ส่ง)
  const { data: chs } = await admin.from("stock_sync_channels").select("id, mode").eq("brand_id", brandId).eq("is_active", true).eq("mode", "off");
  const turned = ((chs ?? []) as { id: string }[]).map((c) => c.id);
  if (turned.length) await admin.from("stock_sync_channels").update({ mode: "dry_run", updated_at: new Date().toISOString() }).in("id", turned);
  const r = await mutateBrand(admin, brandId, (b) => { b.shadow_from = b.shadow_from ?? new Date().toISOString(); b.shadow_by = b.shadow_by ?? actor.name; });
  return { ...r, ledger_turned_on: !ledger.enabled, channels_to_preview: turned.length };
}

/** หยุดใช้คู่ (เก็บประวัติเทียบไว้) — ตัดคลังอัตโนมัติยังเปิดอยู่ ปิดได้ที่หน้าสต๊อกรวม › ส่งยอดขึ้นร้าน */
export async function stopShadow(admin: Admin, brandId: string) {
  const s = await loadMigration(admin);
  if (Object.values(s.brands[brandId]?.ribbons ?? {}).some(ribbonCut)) throw new Error("มีร้านที่ตัดริบบิ้นแล้ว — ย้อนริบบิ้นก่อน");
  return mutateBrand(admin, brandId, (b) => { b.shadow_from = null; b.shadow_by = null; });
}

// ───────── เช็กลิสต์ปิดแอปเก่า ─────────
export const OLD_APP_KEYS = ["exported", "readonly", "cancelled"] as const;
export type OldAppKey = (typeof OLD_APP_KEYS)[number];
export async function tickOldApp(admin: Admin, brandId: string, key: OldAppKey, on: boolean) {
  return mutateBrand(admin, brandId, (b) => { (b.old_app as OldAppTicks)[key] = on ? (b.old_app[key] ?? new Date().toISOString()) : null; });
}

// ───────── เทียบยอดรายวัน (ตัวตั้งเวลาเรียก · เฉพาะแบรนด์ที่เริ่มใช้คู่แล้ว · วันละครั้งหลัง 07:00 เวลาไทย) ─────────
export async function recordDailyMatch(admin: Admin, opts: { force?: boolean } = {}): Promise<{ recorded: number; skipped?: string }> {
  const s = await loadMigration(admin);
  const shadowBrands = Object.entries(s.brands).filter(([, b]) => b.shadow_from).map(([id]) => id);
  if (!shadowBrands.length) return { recorded: 0, skipped: "ยังไม่มีแบรนด์ที่ใช้คู่" };
  const today = bkkDate();
  const bkkHour = new Date(Date.now() + 7 * 3600_000).getUTCHours();
  const pending = shadowBrands.filter((id) => opts.force || !(s.match[id] ?? []).some((d) => d.date === today));
  if (!pending.length) return { recorded: 0, skipped: "วันนี้เทียบแล้ว" };
  if (!opts.force && bkkHour < 7) return { recorded: 0, skipped: "รอหลัง 07:00" };
  const ov = await loadSyncOverview(admin, { ensure: false });
  const fresh = await loadMigration(admin); // อ่านใหม่ กันทับค่าที่เพิ่งเปลี่ยน
  for (const id of pending) {
    const ch: DayMatch["ch"] = {};
    for (const c of ov.channels.filter((x) => x.brand_id === id)) { const m = shopMatch(channelLines(ov, c.id), 0); ch[c.id] = { pct: m.pct, same: m.same, total: m.total }; }
    const hist = (fresh.match[id] ?? []).filter((d) => d.date !== today);
    hist.push({ date: today, ch });
    fresh.match[id] = hist.slice(-MATCH_HISTORY_DAYS);
  }
  await saveMigration(admin, fresh);
  return { recorded: pending.length };
}

// ───────── ✂️ ตัดริบบิ้น / ย้อนกลับ ─────────
async function setExternalOff(admin: Admin, brandId: string, off: boolean, actor: Actor): Promise<{ prev: ExternalSync | null; next: ExternalSync }> {
  const all = await loadExternalSync(admin);
  const prev = all[brandId] ?? null;
  const tool = prev?.tool ?? "zort";
  const next: ExternalSync = { tool, off_at: tool !== "none" && off ? (prev?.off_at ?? new Date().toISOString()) : null, off_by: tool !== "none" && off ? (prev?.off_by ?? actor.name) : null };
  const { error } = await admin.from("ui_config").upsert({ key: EXTERNAL_SYNC_KEY, value: { ...all, [brandId]: next }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error("บันทึกไม่สำเร็จ");
  return { prev, next };
}

export async function cutRibbon(admin: Admin, brandId: string, channelId: string, actor: Actor) {
  const ov = await loadMigrationOverview(admin);
  const ch = ov.brands.find((b) => b.brand_id === brandId)?.channels.find((c) => c.id === channelId);
  if (!ch) throw new Error("ไม่พบร้าน");
  if (!ch.supported) throw new Error("ร้านนี้ระบบยังส่งยอดอัตโนมัติไม่ได้");
  if (ribbonCut(ch.ribbon ?? undefined)) throw new Error("ร้านนี้ตัดริบบิ้นไปแล้ว");
  if (!ch.ready) throw new Error(`ยังไม่พร้อม: ${ch.gates.filter((g) => !g.ok).map((g) => g.detail).join(" · ")}`);
  // ผู้กดยืนยันในหน้ายืนยันแล้วว่าปิดซิงก์สต๊อกของร้านนี้ในโปรแกรมเดิม → ปลดล็อกแบรนด์ (ด่านเดิมของโหมดส่งจริง)
  const ext = await setExternalOff(admin, brandId, true, actor);
  const { error } = await admin.from("stock_sync_channels").update({ mode: "live", updated_at: new Date().toISOString() }).eq("id", channelId);
  if (error) throw new Error("เปลี่ยนร้านเป็นส่งจริงไม่สำเร็จ");
  const now = new Date();
  const r = await mutateBrand(admin, brandId, (b) => {
    b.ribbons[channelId] = { cut_at: now.toISOString(), cut_by: actor.name, undo_until: new Date(now.getTime() + RIBBON_UNDO_DAYS * 86400_000).toISOString(), undone_at: null, undone_by: null, prev_mode: ch.mode };
  });
  return { ...r, label: ch.label, prev_mode: ch.mode, external: ext };
}

export async function undoRibbon(admin: Admin, brandId: string, channelId: string, actor: Actor) {
  const s = await loadMigration(admin);
  const rib = s.brands[brandId]?.ribbons[channelId];
  if (!canUndoRibbon(rib)) throw new Error(rib?.undone_at ? "ย้อนไปแล้ว" : "พ้นกำหนดย้อนกลับแล้ว (7 วัน)");
  const { error } = await admin.from("stock_sync_channels").update({ mode: "dry_run", updated_at: new Date().toISOString() }).eq("id", channelId);
  if (error) throw new Error("ย้อนไม่สำเร็จ");
  const r = await mutateBrand(admin, brandId, (b) => { b.ribbons[channelId] = { ...b.ribbons[channelId], undone_at: new Date().toISOString(), undone_by: actor.name }; });
  // ไม่มีร้านไหนของแบรนด์ส่งจริงแล้ว → ล็อกแบรนด์กลับ (ต้องเปิดซิงก์ในโปรแกรมเดิมกลับ)
  const stillCut = Object.values(r.after.ribbons).some(ribbonCut);
  const ext = stillCut ? null : await setExternalOff(admin, brandId, false, actor);
  return { ...r, relocked: !stillCut, external: ext };
}

// ───────── ✂️ ตัดริบบิ้นทั้งแบรนด์ปุ่มเดียว (เจ้าของเลือก 2026-12-16 แบบ A) ─────────
/**
 * ทุกร้านของแบรนด์ที่ระบบส่งยอดได้ → "ส่งจริง" พร้อมกัน · ต้องพร้อมครบทุกร้าน (ไม่ตัดครึ่ง ๆ กลาง ๆ)
 *   buffer = ตั้ง "กันไว้" ทุกร้านไปด้วย (ข้อ 7 · null = คงเดิม) — จำค่าเดิมไว้ ย้อนแล้วคืนให้
 *   ล้มกลางทาง → คืนร้านที่เปลี่ยนไปแล้วกลับ (ไม่มีสถานะครึ่ง ๆ)
 */
export async function cutBrandRibbon(admin: Admin, brandId: string, actor: Actor, opts: { buffer: number | null }) {
  const ov = await loadMigrationOverview(admin);
  const brand = ov.brands.find((b) => b.brand_id === brandId);
  if (!brand) throw new Error("ไม่พบแบรนด์");
  const plan = brandRibbonPlan(brand.channels.map((c) => ({ id: c.id, label: c.label, supported: c.supported, ready: c.ready, cut: ribbonCut(c.ribbon ?? undefined), gates: c.gates })));
  if (!plan.targets.length) throw new Error("ทุกร้านของแบรนด์นี้ตัดริบบิ้นไปแล้ว");
  if (!plan.ready) throw new Error(`ยังไม่พร้อม: ${plan.blocked.map((c) => `${c.label} (${c.gates.filter((g) => !g.ok).map((g) => g.detail).join(" · ")})`).join(" / ")}`);
  const buffer = opts.buffer == null ? null : Math.max(0, Math.min(RIBBON_BUFFER_MAX, Math.floor(opts.buffer)));
  const targets = brand.channels.filter((c) => plan.targets.some((t) => t.id === c.id));
  const ids = targets.map((c) => c.id);
  const now = new Date();
  const patch: Record<string, unknown> = { mode: "live", updated_at: now.toISOString() };
  if (buffer != null) patch.buffer_qty = buffer;
  const ext = await setExternalOff(admin, brandId, true, actor);
  const { error } = await admin.from("stock_sync_channels").update(patch).in("id", ids);
  if (error) {
    // คืนทีละร้านตามค่าเดิม (update แบบ .in ล้มทั้งก้อนอยู่แล้ว แต่กันไว้)
    for (const c of targets) await admin.from("stock_sync_channels").update({ mode: c.mode, buffer_qty: c.buffer_qty, updated_at: new Date().toISOString() }).eq("id", c.id);
    if (!ext.prev?.off_at) await setExternalOff(admin, brandId, false, actor);
    throw new Error("เปลี่ยนร้านเป็นส่งจริงไม่สำเร็จ (คืนค่าเดิมแล้ว)");
  }
  const until = new Date(now.getTime() + RIBBON_UNDO_DAYS * 86400_000).toISOString();
  const r = await mutateBrand(admin, brandId, (b) => {
    for (const c of targets) b.ribbons[c.id] = { cut_at: now.toISOString(), cut_by: actor.name, undo_until: until, undone_at: null, undone_by: null, prev_mode: c.mode, prev_buffer: c.buffer_qty, brand_cut: true };
  });
  return { ...r, channels: targets.map((c) => ({ id: c.id, label: c.label, prev_mode: c.mode, prev_buffer: c.buffer_qty })), buffer, external: ext, skipped_unsupported: plan.unsupported.map((c) => c.label) };
}

/** ย้อนทุกร้านของแบรนด์ที่ยังย้อนได้ (ภายใน 7 วัน) → ดูตัวอย่าง + คืน "กันไว้" เดิม + ล็อกแบรนด์กลับ */
export async function undoBrandRibbon(admin: Admin, brandId: string, actor: Actor) {
  const s = await loadMigration(admin);
  const ribbons = s.brands[brandId]?.ribbons ?? {};
  const ids = Object.entries(ribbons).filter(([, rib]) => canUndoRibbon(rib)).map(([id]) => id);
  if (!ids.length) throw new Error("ไม่มีร้านที่ย้อนได้ (ย้อนไปแล้ว หรือพ้น 7 วัน)");
  for (const id of ids) {
    const prevBuf = ribbons[id].prev_buffer;
    const { error } = await admin.from("stock_sync_channels").update({ mode: "dry_run", ...(prevBuf != null ? { buffer_qty: prevBuf } : {}), updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error("ย้อนไม่สำเร็จ");
  }
  const at = new Date().toISOString();
  const r = await mutateBrand(admin, brandId, (b) => { for (const id of ids) b.ribbons[id] = { ...b.ribbons[id], undone_at: at, undone_by: actor.name }; });
  const stillCut = Object.values(r.after.ribbons).some(ribbonCut);
  const ext = stillCut ? null : await setExternalOff(admin, brandId, false, actor);
  return { ...r, undone: ids, relocked: !stillCut, external: ext };
}

// ───────── กันของไว้ (ข้อ 7) — ตั้งทุกร้านของแบรนด์ทีเดียว ─────────
/** qty = ชิ้นที่กันไว้ไม่โชว์บนร้าน · ทุกร้านของแบรนด์ (คืนค่าเดิมรายร้านไว้ทำปุ่มย้อน) · prev = ย้อนกลับเป็นค่ารายร้าน */
export async function setBrandBuffer(admin: Admin, brandId: string, set: { qty: number } | { prev: Record<string, number> }) {
  const { data } = await admin.from("stock_sync_channels").select("id, buffer_qty").eq("brand_id", brandId).eq("is_active", true).in("provider", [...ONLINE_STOCK_SHOPS]);   // ไม่รวมแถวเทียบ BigSeller (provider bigseller)
  const rows = (data ?? []) as { id: string; buffer_qty: number | string | null }[];
  if (!rows.length) throw new Error("แบรนด์นี้ยังไม่มีร้านที่ตั้งส่งยอด");
  const prev = Object.fromEntries(rows.map((r) => [r.id, Number(r.buffer_qty) || 0]));
  const clamp = (n: number) => Math.max(0, Math.min(RIBBON_BUFFER_MAX, Math.floor(Number(n) || 0)));
  const at = new Date().toISOString();
  if ("qty" in set) {
    const { error } = await admin.from("stock_sync_channels").update({ buffer_qty: clamp(set.qty), updated_at: at }).in("id", rows.map((r) => r.id));
    if (error) throw new Error("บันทึกไม่สำเร็จ");
  } else {
    for (const r of rows) if (r.id in set.prev) {
      const { error } = await admin.from("stock_sync_channels").update({ buffer_qty: clamp(set.prev[r.id]), updated_at: at }).eq("id", r.id);
      if (error) throw new Error("บันทึกไม่สำเร็จ");
    }
  }
  const next = "qty" in set ? Object.fromEntries(rows.map((r) => [r.id, clamp(set.qty)])) : Object.fromEntries(rows.map((r) => [r.id, r.id in set.prev ? clamp(set.prev[r.id]) : prev[r.id]]));
  return { prev, next };
}

// ───────── โหมดโปร: ดึงออเดอร์ Shopee/Lazada ทุก 5 นาที (ข้อ 8) ─────────
export async function loadPromo(admin: Admin): Promise<PromoState> {
  const { data } = await admin.from("ui_config").select("value").eq("key", PROMO_KEY).maybeSingle();
  return normalizePromo((data as { value?: unknown } | null)?.value);
}
async function savePromo(admin: Admin, p: PromoState) {
  const { error } = await admin.from("ui_config").upsert({ key: PROMO_KEY, value: p, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error("บันทึกไม่สำเร็จ");
}
/** เปิด (hours ∈ PROMO_HOURS) / ปิด (hours = 0) · until = กำหนดเวลาเดิมสำหรับปุ่มย้อน */
export async function setPromo(admin: Admin, set: { hours: number } | { until: string | null }, actor: Actor) {
  const before = await loadPromo(admin);
  let until: string | null;
  if ("hours" in set) {
    if (set.hours !== 0 && !(PROMO_HOURS as readonly number[]).includes(set.hours)) throw new Error("ระยะเวลาไม่ถูกต้อง");
    until = set.hours ? new Date(Date.now() + set.hours * 3600_000).toISOString() : null;
  } else until = set.until && Date.parse(set.until) > Date.now() ? set.until : null;
  const after: PromoState = { until, by: until ? actor.name : before.by, last_pull: before.last_pull };
  await savePromo(admin, after);
  return { before, after };
}
/** ตัวตั้งเวลา (ทุก 2 นาที) ถามว่าถึงรอบดึงหรือยัง → จองรอบไว้ก่อน (กันสองรอบซ้อน) */
export async function claimPromoRound(admin: Admin): Promise<boolean> {
  const p = await loadPromo(admin);
  if (!promoDue(p)) return false;
  await savePromo(admin, { ...p, last_pull: new Date().toISOString() });
  return true;
}
