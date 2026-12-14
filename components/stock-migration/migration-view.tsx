"use client";

/**
 * หน้า ตั้งค่า › ย้ายระบบสต๊อก (เจ้าของเลือก 2026-12-14 ข้อ 1, 2, 3, 4, 6) — เลิกใช้ Zort / BigSeller ทีละร้าน
 *   ซ้าย = 5 ขั้น (จับคู่ · ตั้งสต๊อกกลาง · ใช้คู่กัน 14 วัน · ปิดแอปเก่า · ย้ายแอปสลักชื่อ/รอของ) · ขวา = ปุ่มตัดริบบิ้นทีละร้าน
 *   ข้อมูล /api/stock-migration · กติกา lib/stock-migration · ของกลาง: ScrollTabs · ERPModal · ConfirmDialog · DataTable · useToast · useT
 * ⚠️ หน้านี้ไม่ส่งยอดขึ้นร้านเอง — ตัดริบบิ้นแล้วตัวตั้งเวลาเดิมถึงเริ่มส่ง (เฉพาะร้านนั้น) · ย้อนเป็นโหมดเงาได้ 7 วัน
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DataTable } from "@/components/data-table";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";
import { SYNC_MODE_LABEL } from "@/lib/online-stock-sync";
import { MIGRATION_MIN_PCT, SHADOW_RECOMMEND_DAYS, MATCH_STREAK_DAYS, RIBBON_UNDO_DAYS, daysSince, ribbonCut } from "@/lib/stock-migration";
import type { MigrationOverview, BrandView, ChannelView } from "@/lib/stock-migration-server";
import { OpeningModal } from "./opening-modal";
import { RibbonButton } from "./ribbon-button";

const n0 = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString("th-TH"));
type Diff = ChannelView["match_now"]["diffs"][number] & Record<string, unknown>;

async function post(body: Record<string, unknown>) {
  const r = await apiFetch("/api/stock-migration", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error ?? "ทำรายการไม่สำเร็จ");
  return j;
}

/** ขั้นตอนปิดซิงก์ในโปรแกรมเดิม (ภาษาคน · เจ้าของต้องทำเองในโปรแกรมนั้น) */
const OFF_STEPS: Record<string, [string, string][]> = {
  zort: [
    ["เข้า Zort ด้วยบัญชีเจ้าของร้าน", "Sign in to Zort with the owner account"],
    ["ไปหน้าตั้งค่าการเชื่อมต่อร้านค้า เลือกร้านที่จะตัดริบบิ้น", "Open the shop connection settings and pick the shop you're switching"],
    ["ปิดการอัปเดตสต๊อกอัตโนมัติของร้านนั้น (ดึงออเดอร์ต่อได้ตามปกติ)", "Turn off automatic stock updates for that shop (orders can keep syncing)"],
    ["หาเมนูไม่เจอ ส่งภาพหน้าจอมาให้ช่วยดูได้", "Can't find it? Send a screenshot and we'll help"],
  ],
  bigseller: [
    ["เข้า BigSeller ด้วยบัญชีเจ้าของร้าน", "Sign in to BigSeller with the owner account"],
    ["ไปหน้าตั้งค่าซิงก์สต๊อก (Inventory sync) เลือกร้านที่จะตัดริบบิ้น", "Open the inventory sync settings and pick the shop you're switching"],
    ["ปิดการซิงก์สต๊อกของร้านนั้น (ดึงออเดอร์ต่อได้ตามปกติ)", "Turn off stock sync for that shop (orders can keep syncing)"],
    ["หาเมนูไม่เจอ ส่งภาพหน้าจอมาให้ช่วยดูได้", "Can't find it? Send a screenshot and we'll help"],
  ],
};

export function StockMigrationView() {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canAdjust = can("stock.adjust");
  const canEdit = can("products.platforms.edit");
  const canManage = can("products.platforms.manage_accounts");
  const [data, setData] = useState<MigrationOverview | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [brandId, setBrandId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [opening, setOpening] = useState<StockShop | null>(null);
  const [source, setSource] = useState<StockShop | null>(null);
  const [ask, setAsk] = useState<null | { kind: "shadow_start" | "shadow_stop" | "opening_undo" } | { kind: "ribbon_undo"; ch: ChannelView }>(null);
  const [cutAsk, setCutAsk] = useState<ChannelView | null>(null);
  const [offTicked, setOffTicked] = useState(false);
  const [cutting, setCutting] = useState<string | null>(null);
  const [diffs, setDiffs] = useState<ChannelView | null>(null);
  const srcLabel = (s: string | null) => (s && s in STOCK_SHOP_LABEL ? STOCK_SHOP_LABEL[s as StockShop] : s === "file" ? t("ไฟล์โปรแกรมเดิม", "old app file") : s ?? "-");
  const dateFmt = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short", year: "2-digit" }) : "–");

  const load = useCallback(async (fresh = false) => {
    setErr(null);
    try {
      const r = await apiFetch(`/api/stock-migration${fresh ? "?fresh=1" : ""}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j as MigrationOverview);
    } catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  const brand: BrandView | null = useMemo(() => data?.brands.find((b) => b.brand_id === brandId) ?? data?.brands[0] ?? null, [data, brandId]);
  // ร้านต้นทางเริ่มต้น: Shopee ถ้าต่อระบบอยู่ ไม่งั้น Lazada (ข้อ 3: Shopee IG ยังไม่ต่อระบบ)
  const defaultSource: StockShop | null = useMemo(() => {
    const s = brand?.shops_with_stock ?? [];
    return (["shopee", "lazada", "tiktok", "line_shopping"] as StockShop[]).find((x) => s.includes(x)) ?? null;
  }, [brand]);
  useEffect(() => { setSource(defaultSource); }, [defaultSource]);

  const run = async (key: string, body: Record<string, unknown>, ok: string) => {
    setBusy(key);
    try { await post(body); toast.success(ok); await load(true); return true; }
    catch (e) { toast.error(e instanceof Error ? e.message : t("ทำรายการไม่สำเร็จ", "Something went wrong")); return false; }
    finally { setBusy(null); setAsk(null); }
  };

  if (err) return <ErrorState title={err} onRetry={() => void load(true)} />;
  if (!data) return <LoadingState />;
  if (!data.brands.length || !brand) return <EmptyState title={t("ยังไม่มีร้านที่เชื่อมต่อ", "No connected shops yet")} />;

  const st = brand.state;
  const shadowDays = daysSince(st.shadow_from);
  const tool = brand.tool ?? "zort";

  const doCut = async () => {
    if (!cutAsk) return;
    const ch = cutAsk;
    setBusy("cut");
    try {
      await post({ action: "ribbon_cut", brand_id: brand.brand_id, channel_id: ch.id, confirm_off: true });
      setCutAsk(null); setOffTicked(false); setCutting(ch.id);
      toast.success(t(`ตัดริบบิ้น ${ch.label} แล้ว · ระบบเริ่มส่งยอดรอบถัดไป`, `${ch.label} is live · stock sending starts next round`));
      window.setTimeout(() => { setCutting(null); void load(true); }, 1000);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ตัดริบบิ้นไม่สำเร็จ", "Couldn't go live")); }
    finally { setBusy(null); }
  };

  const diffCols: ColumnDef<Diff>[] = [
    { accessorKey: "code", header: t("รหัสบนร้าน", "Shop code"), cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { accessorKey: "sku_code", header: "SKU", cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku_code ?? "–"}</span> },
    { accessorKey: "ours", header: t("ระบบเรา", "Ours"), cell: ({ row }) => n0(row.original.ours) },
    { accessorKey: "shop", header: t("บนร้าน", "On shop"), cell: ({ row }) => n0(row.original.shop) },
  ];

  const Step = ({ n, ok, title, children }: { n: number; ok: boolean | null; title: string; children: React.ReactNode }) => (
    <div className="flex gap-3 border-t border-slate-100 py-3 first:border-t-0">
      <span className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${ok ? "bg-emerald-100 text-emerald-700" : ok === false ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"}`}>
        {ok ? <Icon value="i:check" /> : n}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5"><div className="font-medium text-slate-800">{title}</div>{children}</div>
    </div>
  );
  const allMatched = brand.channels.every((c) => c.matched_pct >= MIGRATION_MIN_PCT);
  const allCounted = brand.channels.every((c) => c.counted_pct >= MIGRATION_MIN_PCT);
  const btn = "rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-800 sm:text-2xl"><Icon value="i:truck-delivery" /> {t("ย้ายระบบสต๊อก", "Stock system migration")}</h1>
          <p className="mt-0.5 text-sm text-slate-500">{t("เลิกใช้ Zort / BigSeller ทีละร้าน · ใช้คู่กันก่อน แล้วค่อยตัดริบบิ้น · ย้อนกลับได้ 7 วัน", "Move off Zort / BigSeller shop by shop · run side by side first, then go live · undo within 7 days")}</p>
        </div>
        <button type="button" onClick={() => void load(true)} className={btn}><Icon value="i:refresh" /> {t("โหลดใหม่", "Refresh")}</button>
      </div>

      <ScrollTabs activeKey={brand.brand_id} onChange={setBrandId}
        items={data.brands.map((b) => ({ key: b.brand_id, label: `${b.brand_name ?? t("แบรนด์", "Brand")} · ${b.tool_label}`, count: b.channels.filter((c) => ribbonCut(c.ribbon ?? undefined)).length || null }))} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {/* ───── ซ้าย: ขั้นตอน ───── */}
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2">
          <Step n={1} ok={allMatched} title={t("จับคู่รหัสสินค้า", "Match product codes")}>
            <div className="flex flex-wrap gap-1.5">
              {brand.channels.map((c) => <span key={c.id} className={`rounded-full px-2 py-0.5 text-xs ${c.matched_pct >= MIGRATION_MIN_PCT ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>{STOCK_SHOP_LABEL[c.shop]} {c.matched_pct}%</span>)}
            </div>
            {!allMatched && <Link href="/master/online-stock?tab=match" className="text-sm text-blue-700 hover:underline">{t("ไปจับคู่รหัส →", "Go match codes →")}</Link>}
          </Step>

          <Step n={2} ok={allCounted && !!st.opening_at} title={t("ตั้งสต๊อกกลาง", "Set opening stock")}>
            {st.opening_at ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <span>{t(`ตั้งแล้วจาก ${srcLabel(st.opening_source)} เมื่อ ${dateFmt(st.opening_at)}`, `Set from ${srcLabel(st.opening_source)} on ${dateFmt(st.opening_at)}`)}</span>
                {canAdjust && <button type="button" onClick={() => setAsk({ kind: "opening_undo" })} className="text-xs text-rose-700 hover:underline">{t("ย้อนยอดตั้งต้น", "Undo opening stock")}</button>}
              </div>
            ) : (
              <p className="text-sm text-slate-600">{t("ดึงยอดจากร้านต้นทาง + บวกยอดที่ลูกค้าสั่งแต่ยังไม่ส่ง · ร้านอื่นบอกไม่ตรงจะให้เลือกเอง", "Takes stock from the source shop + orders not shipped yet · if other shops disagree you pick")}</p>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500">{t("ต้นทาง", "Source")}</span>
              {brand.shops_with_stock.length ? brand.shops_with_stock.map((s) => (
                <button key={s} type="button" onClick={() => setSource(s)} className={`rounded-full px-2.5 py-0.5 text-xs ${source === s ? "bg-blue-100 text-blue-800 ring-1 ring-blue-300" : "bg-slate-100 text-slate-600"}`}>{STOCK_SHOP_LABEL[s]}</button>
              )) : <span className="text-xs text-slate-400">{t("ยังไม่มีร้านที่ดึงยอดได้", "No shop with stock data yet")}</span>}
              {!brand.shops_with_stock.includes("shopee") && <span className="text-[11px] text-amber-700">{t("Shopee ของแบรนด์นี้ยังไม่ได้ต่อระบบ", "This brand's Shopee isn't connected")}</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!source} onClick={() => source && setOpening(source)} className={btn}>{t("ดูตารางเทียบ / ตั้งยอด", "Compare and set")}</button>
              <Link href="/master/online-stock?tab=compare" className={btn}>{t(`อัปไฟล์ ${brand.tool_label} แทน`, `Upload a ${brand.tool_label} file instead`)}</Link>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {brand.channels.map((c) => <span key={c.id} className="rounded-full bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">{t(`${STOCK_SHOP_LABEL[c.shop]} มียอดในระบบ ${c.counted_pct}%`, `${STOCK_SHOP_LABEL[c.shop]} counted ${c.counted_pct}%`)}</span>)}
            </div>
          </Step>

          <Step n={3} ok={st.shadow_from ? shadowDays >= SHADOW_RECOMMEND_DAYS : null} title={t(`ใช้คู่กัน ${SHADOW_RECOMMEND_DAYS} วัน (โหมดเงา)`, `Run side by side for ${SHADOW_RECOMMEND_DAYS} days`)}>
            <p className="text-sm text-slate-600">{t(`${brand.tool_label} ยังส่งยอดขึ้นร้านตามเดิม · ระบบเราตัด/คืนสต๊อกตามออเดอร์จริงแต่ไม่ส่งขึ้นร้าน · ทุกเช้าเทียบยอดของเรากับยอดบนร้านให้อัตโนมัติ`, `${brand.tool_label} keeps sending stock to shops · our system tracks orders but sends nothing · every morning we compare our numbers with the shops automatically`)}</p>
            {!st.shadow_from ? (
              (canAdjust && canEdit) ? <button type="button" disabled={busy != null} onClick={() => setAsk({ kind: "shadow_start" })} className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm text-white disabled:opacity-40">{t("เริ่มใช้คู่กัน", "Start side by side")}</button>
                : <p className="text-xs text-slate-400">{t("ต้องมีสิทธิ์ปรับสต๊อกและแก้ร้าน", "Needs stock adjust and shop edit rights")}</p>
            ) : (
              <>
                <div>
                  <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (shadowDays / SHADOW_RECOMMEND_DAYS) * 100)}%` }} /></div>
                  <div className="mt-1 text-[11px] text-slate-500">{t(`วันที่ ${shadowDays}/${SHADOW_RECOMMEND_DAYS} · เริ่ม ${dateFmt(st.shadow_from)}`, `Day ${shadowDays}/${SHADOW_RECOMMEND_DAYS} · started ${dateFmt(st.shadow_from)}`)}</div>
                </div>
                <div className="space-y-1.5">
                  {brand.channels.map((c) => (
                    <div key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="w-24 shrink-0 text-slate-600">{STOCK_SHOP_LABEL[c.shop]}</span>
                      <span className={`font-semibold tabular-nums ${c.match_now.pct != null && c.match_now.pct >= MIGRATION_MIN_PCT ? "text-emerald-700" : "text-amber-700"}`}>{c.match_now.pct == null ? "–" : `${c.match_now.pct}%`}</span>
                      <span className="flex items-end gap-0.5" aria-hidden>{c.history.map((h) => <span key={h.date} title={`${h.date} ${h.pct ?? "–"}%`} className={`w-1.5 rounded-sm ${h.pct != null && h.pct >= MIGRATION_MIN_PCT ? "bg-emerald-400" : "bg-amber-300"}`} style={{ height: `${Math.max(3, ((h.pct ?? 0) / 100) * 16)}px` }} />)}</span>
                      <span className="text-[11px] text-slate-500">{t(`ติดกัน ${c.streak}/${MATCH_STREAK_DAYS} วัน`, `${c.streak}/${MATCH_STREAK_DAYS} days in a row`)}</span>
                      {c.match_now.diffs.length > 0 && <button type="button" onClick={() => setDiffs(c)} className="text-xs text-blue-700 hover:underline">{t(`ต่าง ${n0(c.match_now.total - c.match_now.same)}`, `${n0(c.match_now.total - c.match_now.same)} differ`)}</button>}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy != null} onClick={() => void run("match", { action: "match_now" }, t("เทียบยอดวันนี้แล้ว", "Today's comparison saved"))} className={btn}>{t("เทียบตอนนี้", "Compare now")}</button>
                  {canAdjust && canEdit && <button type="button" onClick={() => setAsk({ kind: "shadow_stop" })} className="text-xs text-slate-500 hover:underline">{t("หยุดใช้คู่", "Stop side by side")}</button>}
                </div>
              </>
            )}
          </Step>

          <Step n={4} ok={!!st.old_app.exported && brand.external_off} title={t(`ปิดแอปเก่า (${brand.tool_label})`, `Retire the old app (${brand.tool_label})`)}>
            {([
              ["exported", t(`ส่งออกข้อมูลจาก ${brand.tool_label} เก็บไว้ (สินค้า · สต๊อก · ออเดอร์)`, `Export data from ${brand.tool_label} and keep it (products, stock, orders)`), t("ต้องทำก่อนตัดริบบิ้น", "Needed before going live")],
              ["readonly", t(`หลังตัดริบบิ้นครบทุกร้าน เก็บ ${brand.tool_label} ไว้ดูอย่างเดียว`, `After every shop is live, keep ${brand.tool_label} read-only`), null],
              ["cancelled", t(`ยกเลิกแพ็กเกจ ${brand.tool_label}${tool === "bigseller" ? " (หมดอายุ 25 ม.ค. 2027 ไม่ต้องต่อ)" : ""}`, `Cancel the ${brand.tool_label} plan${tool === "bigseller" ? " (expires 25 Jan 2027, don't renew)" : ""}`), null],
            ] as const).map(([key, label, hint]) => (
              <label key={key} className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" className="mt-0.5" disabled={!canEdit || busy != null} checked={!!st.old_app[key]}
                  onChange={(e) => void run(`tick_${key}`, { action: "tick", brand_id: brand.brand_id, key, on: e.target.checked }, t("บันทึกแล้ว", "Saved"))} />
                <span>{label}{st.old_app[key] && <span className="ml-1 text-[11px] text-slate-400">· {dateFmt(st.old_app[key])}</span>}{hint && <span className="block text-[11px] text-amber-700">{hint}</span>}</span>
              </label>
            ))}
            <details className="text-sm text-slate-600">
              <summary className="cursor-pointer text-blue-700">{t(`วิธีปิดซิงก์สต๊อกใน ${brand.tool_label}`, `How to turn off stock sync in ${brand.tool_label}`)}</summary>
              <ol className="ml-5 mt-1 list-decimal space-y-0.5">{(OFF_STEPS[tool] ?? OFF_STEPS.zort).map(([th, en]) => <li key={th}>{t(th, en)}</li>)}</ol>
              <p className="mt-1 text-[11px] text-slate-500">{t("ทำทีละร้าน ตอนกดตัดริบบิ้นร้านนั้น · ปิดก่อนแล้วตัดริบบิ้นทันที จะได้ไม่มีช่วงที่ไม่มีใครส่งยอด", "Do it one shop at a time, right when you go live with that shop, so there's no gap with nobody sending stock")}</p>
            </details>
          </Step>

          <Step n={5} ok={null} title={t("ย้ายแอปสลักชื่อ / รอของ-ตามของ", "Move the engraving / back-order app")}>
            <p className="text-sm text-slate-600">{t("จะดึงเฉพาะรายการที่ยังค้าง เข้าหน้างานพิเศษ (มีช่องชื่อสลักอยู่แล้ว) · รอเจ้าของบอกชื่อแอปเก่าก่อน", "We'll bring over only open items into Special jobs (it already has an engraving field) · waiting for the old app's name")}</p>
            <Link href="/order-ops" className="text-sm text-blue-700 hover:underline">{t("เปิดหน้างานพิเศษ →", "Open Special jobs →")}</Link>
          </Step>
        </div>

        {/* ───── ขวา: ตัดริบบิ้นทีละร้าน ───── */}
        <div className="space-y-3">
          {!data.master_live && <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{t("สวิตช์ใหญ่ส่งยอดยังปิด — พร้อมแล้วบอกทีม Claude ให้เปิดให้ (ตั้งค่าบนเซิร์ฟเวอร์)", "The main send switch is off — when ready, ask the Claude team to turn it on (server setting)")}</div>}
          {brand.channels.map((c) => {
            const cut = ribbonCut(c.ribbon ?? undefined);
            return (
              <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-2 flex items-center gap-2">
                  <span className="font-medium text-slate-800">{c.label}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{t(SYNC_MODE_LABEL[c.mode], c.mode === "live" ? "Live" : c.mode === "dry_run" ? "Preview" : "Off")}</span>
                </div>
                {!c.supported && !cut ? (
                  <p className="rounded-lg bg-slate-50 px-2 py-2 text-xs text-slate-600">{t("ระบบยังส่งยอดขึ้นร้านนี้อัตโนมัติไม่ได้ (ยังไม่มีตัวส่งของ LINE) — ตอนนี้ตั้งยอดบนร้านเอง", "We can't send stock to this shop automatically yet (no LINE sender) — set stock on the shop by hand for now")}</p>
                ) : <>
                {!cut && (
                  <ul className="mb-2 space-y-0.5 text-xs">
                    {c.gates.map((g) => <li key={g.key} className={`flex items-center gap-1.5 ${g.ok ? "text-emerald-700" : "text-slate-500"}`}><Icon value={g.ok ? "i:circle-check" : "i:circle-dashed"} /> {t(g.detail, g.detail_en)}</li>)}
                  </ul>
                )}
                <RibbonButton ready={c.ready} cut={cut} cutting={cutting === c.id}
                  label={cut ? t("เปิดใช้แล้ว", "Live") : t("พร้อมใช้แล้ว ตัดริบบิ้น", "Ready — cut the ribbon")}
                  onClick={() => {
                    if (cut) return;
                    if (!canManage) { toast.error(t("ต้องมีสิทธิ์จัดการบัญชีร้าน", "Needs shop account rights")); return; }
                    if (!c.ready) { toast.error(t(`ยังไม่พร้อม: ${c.gates.filter((g) => !g.ok).map((g) => g.detail).join(" · ")}`, `Not ready: ${c.gates.filter((g) => !g.ok).map((g) => g.detail_en).join(" · ")}`)); return; }
                    setOffTicked(false); setCutAsk(c);
                  }} />
                </>}
                {cut && c.ribbon && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span>{t(`ส่งยอดเองตั้งแต่ ${dateFmt(c.ribbon.cut_at)}`, `Sending since ${dateFmt(c.ribbon.cut_at)}`)}</span>
                    {c.can_undo && canManage && <button type="button" onClick={() => setAsk({ kind: "ribbon_undo", ch: c })} className="text-rose-700 hover:underline">{t(`ย้อนกลับ (ถึง ${dateFmt(c.ribbon.undo_until)})`, `Undo (until ${dateFmt(c.ribbon.undo_until)})`)}</button>}
                  </div>
                )}
              </div>
            );
          })}
          <p className="text-[11px] text-slate-400">{t(`ตัดริบบิ้นได้ทีละร้าน · ยอดตรงกับร้าน ≥ ${MIGRATION_MIN_PCT}% ${MATCH_STREAK_DAYS} วันติด · ย้อนเป็นโหมดเงาได้ภายใน ${RIBBON_UNDO_DAYS} วัน`, `Go live one shop at a time · match ≥ ${MIGRATION_MIN_PCT}% for ${MATCH_STREAK_DAYS} days · undo to side-by-side within ${RIBBON_UNDO_DAYS} days`)}</p>
        </div>
      </div>

      {opening && <OpeningModal brandId={brand.brand_id} brandName={brand.brand_name ?? ""} source={opening} shops={brand.shops_with_stock} canApply={canAdjust} onClose={() => setOpening(null)} onDone={() => { setOpening(null); void load(true); }} />}

      {diffs && (
        <ERPModal open onClose={() => setDiffs(null)} size="lg" title={t(`ยอดที่ต่างกัน · ${diffs.label}`, `Differences · ${diffs.label}`)} description={t(`ระบบเรา vs ยอดบนร้านตอนนี้ (${brand.tool_label} ส่งไว้) · แสดงสูงสุด 100 รายการ`, `Ours vs the shop's current stock (sent by ${brand.tool_label}) · up to 100 shown`)}>
          <DataTable<Diff> data={diffs.match_now.diffs as Diff[]} columns={diffCols} tableId="stock-migration-diffs" pageSize={50} searchableKeys={["code", "sku_code"]} searchPlaceholder={t("ค้นรหัส", "Search code")} exportFilename="stock-migration-diffs" exportEntityType="stock_migration_diffs" enableCards cardConfig={{ primary: "code", metrics: ["ours", "shop"] }} />
        </ERPModal>
      )}

      {cutAsk && (
        <ERPModal open onClose={() => setCutAsk(null)} size="md" closeOnBackdrop={false} title={t(`ตัดริบบิ้น ${cutAsk.label}?`, `Go live with ${cutAsk.label}?`)}
          footer={<div className="flex w-full justify-end gap-2">
            <button type="button" onClick={() => setCutAsk(null)} className={btn}>{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={!offTicked || busy === "cut"} onClick={() => void doCut()} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40"><Icon value="i:scissors" /> {busy === "cut" ? t("กำลังตัด…", "Going live…") : t("ตัดเลย", "Cut it")}</button>
          </div>}>
          <ul className="ml-5 list-disc space-y-1 text-sm text-slate-700">
            <li>{t(`ระบบเราเริ่มส่งยอดขึ้น ${cutAsk.label} แทน ${brand.tool_label} (รอบถัดไป ภายใน ~10 นาที)`, `We start sending stock to ${cutAsk.label} instead of ${brand.tool_label} (next round, within ~10 min)`)}</li>
            <li>{t(`ย้อนกลับเป็นโหมดเงาได้ภายใน ${RIBBON_UNDO_DAYS} วัน (แล้วเปิดซิงก์ใน ${brand.tool_label} กลับ)`, `You can undo to side-by-side within ${RIBBON_UNDO_DAYS} days (then turn ${brand.tool_label} sync back on)`)}</li>
            <li>{t("บันทึกในประวัติว่าใครกด เมื่อไหร่", "Logged with who and when")}</li>
          </ul>
          <label className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
            <input type="checkbox" className="mt-0.5" checked={offTicked} onChange={(e) => setOffTicked(e.target.checked)} />
            <span>{t(`ปิดซิงก์สต๊อกของร้านนี้ใน ${brand.tool_label} แล้ว (ไม่งั้นสองระบบจะส่งยอดทับกัน)`, `I've turned off stock sync for this shop in ${brand.tool_label} (otherwise both systems overwrite each other)`)}</span>
          </label>
        </ERPModal>
      )}

      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} loading={busy != null}
        variant={ask?.kind === "shadow_start" ? "default" : "danger"}
        title={ask?.kind === "shadow_start" ? t("เริ่มใช้คู่กัน?", "Start side by side?") : ask?.kind === "shadow_stop" ? t("หยุดใช้คู่?", "Stop side by side?") : ask?.kind === "opening_undo" ? t("ย้อนยอดตั้งต้นทั้งชุด?", "Undo the opening stock batch?") : t(`ย้อน ${ask && "ch" in ask ? ask.ch.label : ""} กลับเป็นโหมดเงา?`, `Undo ${ask && "ch" in ask ? ask.ch.label : ""} back to side-by-side?`)}
        message={ask?.kind === "shadow_start" ? t("เปิดตัดคลังออนไลน์อัตโนมัติตามออเดอร์ + ร้านของแบรนด์นี้ที่ปิดอยู่เป็นโหมด \"ดูตัวอย่าง\" · ไม่ส่งอะไรขึ้นร้าน · หยุดได้ทุกเมื่อ", "Turns on automatic online stock deduction from orders and puts this brand's off shops in Preview · nothing is sent to shops · stop any time")
          : ask?.kind === "shadow_stop" ? t("หยุดนับวันใช้คู่ (ประวัติเทียบยังอยู่) · ตัดคลังอัตโนมัติยังเปิด ปิดได้ที่หน้าสต๊อกรวม › ส่งยอดขึ้นร้าน", "Stops the side-by-side count (history stays) · automatic deduction stays on; turn it off in Stock › Send to shops")
            : ask?.kind === "opening_undo" ? t("ลงส่วนต่างกลับทั้งชุด · ถ้าของถูกขายไปแล้วจะย้อนไม่ได้บางรายการ (แจ้งให้ทราบ)", "Reverses the whole batch · items already sold may not be reversible (you'll be told)")
              : t(`ร้านนี้กลับเป็น "ดูตัวอย่าง" ระบบเราหยุดส่งยอด · อย่าลืมเปิดซิงก์สต๊อกใน ${brand.tool_label} กลับ`, `This shop goes back to Preview and we stop sending · remember to turn ${brand.tool_label} stock sync back on`)}
        onConfirm={() => {
          if (!ask) return;
          if (ask.kind === "ribbon_undo") void run("ribbon_undo", { action: "ribbon_undo", brand_id: brand.brand_id, channel_id: ask.ch.id }, t("ย้อนกลับเป็นโหมดเงาแล้ว", "Back to side-by-side"));
          else void run(ask.kind, { action: ask.kind, brand_id: brand.brand_id }, ask.kind === "shadow_start" ? t("เริ่มใช้คู่แล้ว", "Side by side started") : t("บันทึกแล้ว", "Saved"));
        }} />
    </div>
  );
}
