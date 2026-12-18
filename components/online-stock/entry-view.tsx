"use client";

/**
 * หน้าทางเข้า "คลังสินค้าออนไลน์" (/master/online-stock) — เจ้าของเลือกจาก artifact OnlineStock.dc.html 2026-12-18
 *   เปิดมาเจอ: รูปแบบการดู (ERPSelect · แบบรายการ ใหม่ = ค่าเริ่ม / แบบละเอียด เดิม) · แบรนด์ (Choice · ค่าเริ่ม Louis Montini)
 *   การ์ดคลัง (StatFilterCards) กดแล้วเข้าเลย: แบบรายการ = list-view (หน้าตาแบบ Zort) · แบบละเอียด = หน้าสต๊อกรวมเดิม (stock-view ไม่แตะ)
 *   จำรูปแบบ/คลัง/แบรนด์ล่าสุดในเครื่อง · ลิงก์ตรง ?mode=&wh=&brand= · ปุ่มย้อนกลับของเบราว์เซอร์ = กลับหน้าทางเข้า
 *   ลิงก์เก่าของหน้าเดิม (?view= · ?tab= · ?sku=) เปิดแบบละเอียดตรงเหมือนเดิม
 *   ตรรกะ lib/online-stock-entry · ข้อมูล GET /api/online-stock + /api/online-stock/platform-wh (สิทธิ์ stock.view) · 2 ภาษา
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { LoadingState } from "@/components/state-views";
import { ERPSelect } from "@/components/form";
import { Choice } from "@/components/choice";
import { StatFilterCards, type StatFilterCard } from "@/components/stat-filter-cards";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { apiFetch } from "@/lib/api";
import { countViews, type OnlineStockRow } from "@/lib/online-stock";
import { inPlatformWhView, type PlatformWhRow } from "@/lib/platform-warehouse";
import {
  readEntryState, entryQuery, defaultBrandId, buildListRows, entryWhLabel, entryWhHint, brandMatches,
  ALL_BRANDS, ENTRY_STORAGE_KEY, ENTRY_COUNTS_KEY, readEntrySnapshot, writeEntrySnapshot, type EntryCounts, type EntrySnapshot, type EntryMode, type EntryState, type EntryWh,
} from "@/lib/online-stock-entry";

const tabLoading = () => <LoadingState />;
const OnlineStockView = dynamic(() => import("./stock-view").then((m) => m.OnlineStockView), { ssr: false, loading: tabLoading });
const OnlineStockListView = dynamic(() => import("./list-view").then((m) => m.OnlineStockListView), { ssr: false, loading: tabLoading });

type StockApi = { rows: OnlineStockRow[]; window_days: number; error?: string };
type PlatformApi = { rows: PlatformWhRow[]; window_days: number; error?: string };
const n0 = (n: number) => n.toLocaleString("th-TH");

export function OnlineStockEntry() {
  const t = useT();
  const { can } = useAuth();
  const canPlatform = can("stock.view");
  const [ready, setReady] = useState(false);
  const [state, setStateRaw] = useState<EntryState>({ mode: "list", wh: null, brand: null });
  const [initialTab, setInitialTab] = useState<string | undefined>(undefined);
  const [brands, setBrands] = useState<{ id: string; name: string }[] | null>(null);
  const [stock, setStock] = useState<StockApi | null>(null);
  const [platform, setPlatform] = useState<PlatformApi | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** เลขการ์ดที่จำไว้จากครั้งก่อน — โชว์ทันที ไม่ต้องรอข้อมูลทั้งก้อน (ความเร็ว 2026-12-18) */
  const [snap, setSnap] = useState<EntrySnapshot | null>(null);

  // อ่านลิงก์ + ค่าที่จำไว้ (ฝั่งเบราว์เซอร์เท่านั้น)
  useEffect(() => {
    const read = () => {
      let stored: string | null = null;
      try { stored = localStorage.getItem(ENTRY_STORAGE_KEY); } catch { /* เปิดแบบส่วนตัว */ }
      const s = readEntryState(window.location.search, stored);
      setStateRaw({ mode: s.mode, wh: s.wh, brand: s.brand });
      try { setSnap(readEntrySnapshot(localStorage.getItem(ENTRY_COUNTS_KEY))); } catch { /* ไม่เป็นไร */ }
      setReady(true);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  useEffect(() => {
    apiFetch("/api/platform-accounts").then((r) => r.json())
      .then((j) => setBrands(((j.brands ?? []) as { id: string; name: string }[]).map((b) => ({ id: b.id, name: b.name }))))
      .catch(() => setBrands([]));
  }, []);
  // ยังไม่เคยเลือกแบรนด์ = Louis Montini
  const brandList = brands ?? (snap?.brands.length ? snap.brands : null);
  const brand = state.brand ?? (brandList ? defaultBrandId(brandList) : null);

  /** เปลี่ยนสถานะ + จำในเครื่อง + เขียนลิงก์ (เข้าคลัง = push ให้ปุ่มย้อนกลับพากลับหน้าทางเข้า) */
  const setState = useCallback((next: EntryState, push = false) => {
    setStateRaw(next);
    try { localStorage.setItem(ENTRY_STORAGE_KEY, JSON.stringify(next)); } catch { /* ไม่เป็นไร */ }
    try {
      const u = new URL(window.location.href);
      for (const k of ["mode", "wh", "brand", "tab", "view", "sku"]) u.searchParams.delete(k);
      const url = `${u.pathname}${entryQuery(next) || (u.search ? u.search : "")}`;
      if (push) window.history.pushState(null, "", url); else window.history.replaceState(null, "", url);
    } catch { /* ไม่เป็นไร */ }
  }, []);

  const needData = ready && (state.wh === null || state.mode === "list");
  const load = useCallback(async (fresh = false) => {
    setLoading(true); setError(null);
    try {
      const [s, p] = await Promise.all([
        apiFetch(`/api/online-stock${fresh ? "?fresh=1" : ""}`).then(async (r) => { const j = (await r.json()) as StockApi; if (!r.ok || j.error) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Couldn't load")); return j; }),
        canPlatform ? apiFetch("/api/online-stock/platform-wh?platform=shopee&overview=1").then(async (r) => (r.ok ? ((await r.json()) as PlatformApi) : null)).catch(() => null) : Promise.resolve(null),
      ]);
      setStock(s); setPlatform(p);
    } catch (e) { setError(e instanceof Error ? e.message : tr("เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่", "Couldn't load the data — please try again")); }
    finally { setLoading(false); }
  }, [canPlatform]);
  useEffect(() => { if (needData && !stock && !loading && !error) void load(); }, [needData, stock, loading, error, load]);

  const patchRows = useCallback((parentId: string | null, patch: Partial<OnlineStockRow>) => {
    if (!parentId) return;
    setStock((d) => d && { ...d, rows: d.rows.map((r) => (r.parent_id === parentId ? { ...r, ...patch } : r)) });
  }, []);

  const brandName = brand === ALL_BRANDS || !brand ? t("ทุกแบรนด์", "All brands") : brandList?.find((b) => b.id === brand)?.name ?? "…";
  const listRows = useMemo(() => (state.wh && stock ? buildListRows(state.wh, stock.rows, platform?.rows ?? null, brand) : []), [state.wh, stock, platform, brand]);

  // ── ตัวเลขการ์ดหน้าทางเข้า ──
  const byBrand = (stock?.rows ?? []).filter((r) => brandMatches(brand, r.brand_id));
  const online = byBrand.filter((r) => r.erp != null);
  const onlineViews = stock ? countViews(online) : null;
  const fgRows = byBrand.filter((r) => (r.fg ?? 0) > 0);
  const pfRows = (platform?.rows ?? []).filter((p) => brandMatches(brand, p.brand_id));
  const pfLow = platform ? pfRows.filter((p) => inPlatformWhView("low", p, platform.window_days)).length : 0;
  const allCount = stock ? new Set([...byBrand.map((r) => r.sku_id), ...pfRows.map((p) => p.sku_id)]).size : null;
  const sku = (n: number) => t(`${n0(n)} SKU`, `${n0(n)} SKUs`);
  // ยังโหลดไม่เสร็จ → ใช้เลขที่จำไว้ของแบรนด์นี้ (ถ้ามี) · โหลดเสร็จ → เลขจริง
  const live: EntryCounts | null = stock && onlineViews ? { online: online.length, urgent: onlineViews.urgent, low: onlineViews.low, shopee: platform ? pfRows.length : canPlatform ? null : 0, shopeeLow: pfLow, fg: fgRows.length, all: allCount ?? 0 } : null;
  const c = live ?? (brand ? snap?.counts[brand] ?? null : null);
  // จำเลขการ์ดไว้ในเครื่อง (ครั้งหน้าเปิดแล้วเห็นเลขทันที)
  useEffect(() => {
    if (!live || !brand) return;
    setSnap((prev) => {
      const next = writeEntrySnapshot(prev, brands, brand, live);
      try { localStorage.setItem(ENTRY_COUNTS_KEY, JSON.stringify(next)); } catch { /* เต็ม/ส่วนตัว */ }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stock, platform, brand, brands]);

  if (!ready) return <LoadingState />;

  // ── แบบละเอียด (หน้าเดิม) ──
  if (state.wh && state.mode === "detail") {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2 text-sm">
          <button type="button" onClick={() => setState({ ...state, wh: null })} className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-slate-600 hover:bg-slate-50">← {t("เปลี่ยน", "Change")}</button>
          <span className="font-semibold text-slate-900">{entryWhLabel(state.wh)} · {brandName}</span>
          <button type="button" onClick={() => setState({ ...state, mode: "list" })} className="ml-auto text-xs text-blue-600 hover:underline">{t("ดูแบบรายการ", "List view")}</button>
        </div>
        <OnlineStockView key={`${state.wh}-${brand}`} initialBrandId={brand && brand !== ALL_BRANDS ? brand : ""} initialTab={initialTab ?? (state.wh === "shopee" ? "platform" : undefined)} />
      </div>
    );
  }

  // ── แบบรายการ (Zort) ──
  if (state.wh) {
    return (
      <OnlineStockListView wh={state.wh} rows={listRows} brandName={brandName} loading={loading || !stock} error={error} windowDays={stock?.window_days ?? 30}
        onBack={() => setState({ ...state, wh: null })}
        onOpenDetail={(tab) => { setInitialTab(tab); setState({ ...state, mode: "detail" }, true); }}
        onReload={() => void load(true)} onPatchRows={patchRows} />
    );
  }

  // ── หน้าทางเข้า ──
  const enter = (wh: EntryWh) => { setInitialTab(undefined); setState({ ...state, wh, brand: brand ?? ALL_BRANDS }, true); };
  // ไอคอนขยับ (เจ้าของเลือกแบบ A + ข้อ 1, 2, 3 · 2026-12-18): ชี้การ์ดแล้วขยับ · ยังโหลดเลข = ขยับวน · คลังออนไลน์มีของด่วน = ส่ายเตือน · ตั้งลดการเคลื่อนไหว = นิ่ง (ของกลาง)
  const cardIcon = (v: string, waiting: boolean, alert = false) => <Icon value={alert ? v.replace(/~\w+$/, "") + "~shake" : v} animate={waiting || alert ? "loop" : "hover"} size={16} />;
  const waiting = loading || !stock;
  const cards: StatFilterCard[] = [
    { key: "online", label: entryWhLabel("online"), value: c ? c.online : null, tone: "info", icon: cardIcon("a:building-store~float", waiting, !!live && live.urgent > 0),
      hint: c ? `${entryWhHint("online")} · ${t(`ด่วน ${n0(c.urgent)} · ใกล้หมด ${n0(c.low)}`, `urgent ${n0(c.urgent)} · low ${n0(c.low)}`)}` : entryWhHint("online") },
    ...(canPlatform ? [{ key: "shopee", label: entryWhLabel("shopee"), value: platform ? pfRows.length : c?.shopee ?? (stock ? 0 : null), tone: "warning" as const, icon: cardIcon("a:shopping-cart", waiting),
      hint: (platform ? pfLow : c?.shopeeLow) ? `${entryWhHint("shopee")} · ${t(`ใกล้หมด ${n0(platform ? pfLow : c!.shopeeLow)}`, `low ${n0(platform ? pfLow : c!.shopeeLow)}`)}` : entryWhHint("shopee") }] : []),
    { key: "fg", label: entryWhLabel("fg"), value: c ? c.fg : null, tone: "success", icon: cardIcon("a:package", waiting),
      hint: c?.fg ? `${entryWhHint("fg")} · ${t(`รอโอน ${sku(c.fg)}`, `${sku(c.fg)} to move`)}` : entryWhHint("fg") },
    { key: "all", label: entryWhLabel("all"), value: c ? c.all : null, tone: "neutral", icon: cardIcon("a:building-warehouse~bounce", waiting), hint: entryWhHint("all") },
  ];
  const brandOptions = [...(brandList ?? []).map((b) => ({ key: b.id, label: b.name })), { key: ALL_BRANDS, label: "ทุกแบรนด์", label_en: "All brands" }];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">{t("คลังสินค้าออนไลน์", "Online warehouse")}</h1>
        <p className="text-xs text-slate-500">{t("กดคลังแล้วเข้าเลย · เปลี่ยนรูปแบบหรือแบรนด์ได้ก่อนกดคลัง · ระบบจำที่เลือกล่าสุดไว้ให้", "Tap a warehouse to open it · change the view or brand first if needed · your last choice is remembered")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-slate-800">{t("รูปแบบการดู", "View")}</span>
        <div className="w-60">
          <ERPSelect value={state.mode} onChange={(e) => setState({ ...state, mode: e.target.value as EntryMode })}
            options={[{ value: "list", label: t("แบบรายการ (ใหม่) — ดูง่าย", "List (new) — easy to read") }, { value: "detail", label: t("แบบละเอียด (เดิม) — ครบทุกคอลัมน์", "Detailed (old) — every column") }]} />
        </div>
      </div>
      {brandList === null ? <div className="h-9 w-64 animate-pulse rounded-lg bg-slate-100" /> : (
        <Choice use="one" label={t("แบรนด์", "Brand")} options={brandOptions} value={brand}
          onChange={(k) => setState({ ...state, brand: k })} />
      )}
      <div>
        <div className="mb-2 text-sm font-semibold text-slate-800">{t("กดคลังเพื่อเข้าดูสต๊อกได้เลย", "Tap a warehouse to see its stock")}</div>
        {error && <div className="mb-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error} · <button type="button" onClick={() => void load(true)} className="underline">{t("ลองใหม่", "Retry")}</button></div>}
        {/* value="" = ไม่ไฮไลต์ใบไหน → กดใบไหนก็เข้าใบนั้น (ของกลางกดใบที่เลือกซ้ำ = กลับใบแรก) */}
        <StatFilterCards tinted showZero cards={cards} value="" onChange={(k) => enter(k as EntryWh)} />
      </div>
    </div>
  );
}
