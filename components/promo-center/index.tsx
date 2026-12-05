"use client";

/**
 * 🏷 ศูนย์โปรโมชันทุกร้าน — /master/promotions (แอป "ช่องทางขาย" · ทางลัดในศูนย์ร้านออนไลน์)
 * --------------------------------------------------------------------------
 * รอบ 1 (2026-12-01): แบบ A ปฏิทิน + รายการ · อ่านโปรทุกร้าน · ปกโปรในปฏิทิน · เตือนโปรทับกัน/ต่ำกว่าทุน · แจ้งเตือน
 * ปรับหน้า (2026-12-05 สเปก "ช่องทางขาย" ข้อ 4 · เจ้าของเลือกข้อ 1,2,3,4,5,7,8,9):
 *   "ต้องดูวันนี้" (การ์ดภาษาง่าย) + แท็บ ภาพรวม | ไทม์ไลน์ | รายการ · ของแถมพับเป็นแถวเดียว · ไทม์ไลน์เริ่ม 2 สัปดาห์ + "เฉพาะที่ต้องดู"
 *   · ตารางเหลือคอลัมน์สำคัญ (วันที่มีปี พ.ศ. · เหลือกี่วัน · ใช้ไปเป็นแถบ · ผลลัพธ์) · ชื่อเรียกเอง · ผลลัพธ์ต่อโปร · ลิ้นชักขายขาดทุน
 *   · ดึงเองเมื่อเปิดหน้าถ้าข้อมูลเก่ากว่า 1 ชม. · สถานะการดึงบอกร้านที่ติด + ทำอะไรต่อ
 * ข้อมูล GET /api/promotions · ผลลัพธ์ GET /api/promotions/results (โหลดตามหลัง ไม่ถ่วงหน้า) · ดึงจากร้าน POST /api/promotions
 * ของกลาง: ScrollTabs · PeriodTimeline · DataTable · Drawer · CountUp · useToast · Loading/Error/EmptyState
 * ปุ่ม "+ สร้างโปร" (สเปก 4.1 · รอบ 2) = แท็บ "สร้างโปร" (./create) — เฉพาะแอดมิน (เช็กซ้ำที่เซิร์ฟเวอร์)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type DataTableView } from "@/components/data-table";
import { PeriodTimeline, type TimelineBar, type TimelineRow } from "@/components/period-timeline";
import { ScrollTabs } from "@/components/scroll-tabs";
import { CountUp } from "@/components/count-up";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { PRICE_KINDS, PROMO_KINDS, PROMO_KIND_META, PROMO_PLATFORMS, PROMO_PLATFORM_LABEL, PHASE_META, isIdleCoupon, pctChange, type PromoAliases, type PromoPlatform } from "@/lib/promo-center";
import type { CenterCover, CenterPromo, KeyHealth, LossItem, PromoResult, PromoSyncState } from "@/lib/promo-center-server";
import type { PromoKind } from "@/lib/shopee-promos";
import { ChangeTag, HelpTip, KindBadge, PhaseBadge, ShopBadge, baht0, fmtDT, fmtRange, leftLabel, shortBrand } from "./parts";
import { PromoDetailDrawer, UsageBar } from "./promo-detail";
import { LossDrawer, SyncPanel, TodayCards, type TodayCard } from "./today";
import { PromoCreatePanel } from "./create";

type Resp = {
  promos: CenterPromo[]; covers: CenterCover[]; sync: PromoSyncState | null; with_cost: boolean; range: { from: string; to: string }; now: string;
  aliases: PromoAliases; loss_items: LossItem[]; keys: KeyHealth[];
};
type Tab = "overview" | "timeline" | "list" | "create";
type Focus = "ending" | "overlap" | "idle" | "attention" | null;
const DAY = 86400_000;
const bkkYmd = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
const ymdMs = (ymd: string) => Date.parse(`${ymd}T00:00:00+07:00`);
const SPANS = [14, 28, 56] as const;
/** ข้อมูลเก่ากว่านี้ → เปิดหน้าแล้วดึงให้เอง (ตรงกับฝั่ง API ?auto=1) */
const STALE_MS = 60 * 60_000;
const ENDING_DAYS = 7;
const FOCUS_LABEL: Record<Exclude<Focus, null>, string> = { ending: `จะหมดใน ${ENDING_DAYS} วัน`, overlap: "โปรซ้อนกันกับสินค้าเดียวกัน", idle: "คูปองเปิดนานแต่ไม่มีคนใช้", attention: "เฉพาะที่ต้องดู" };
const isLive = (p: CenterPromo) => p.phase === "ongoing" || p.phase === "upcoming";
const ratio = (r: CenterPromo) => (r.usage_quantity ? (r.current_usage ?? 0) / r.usage_quantity : -1);

export function PromoCenterView() {
  const toast = useToast();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useState<Tab>("overview");
  const [span, setSpan] = useState<number>(14);
  const [startYmd, setStartYmd] = useState(() => bkkYmd(Date.now() - 3 * DAY));
  const [d, setD] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [autoPulling, setAutoPulling] = useState(false);
  const [kinds, setKinds] = useState<Set<PromoKind>>(() => new Set(PROMO_KINDS));
  const [shop, setShop] = useState<string>("all");
  const [showAddon, setShowAddon] = useState(false);
  const [focus, setFocus] = useState<Focus>(null);
  const [sel, setSel] = useState<CenterPromo | null>(null);
  const [showSync, setShowSync] = useState(false);
  const [lossOpen, setLossOpen] = useState(false);
  const [results, setResults] = useState<Record<string, PromoResult>>({});
  const [resultsLoading, setResultsLoading] = useState(false);
  const autoTried = useRef(false);

  // ช่วงที่โหลด = ช่วงไทม์ไลน์ ∪ (ย้อน 14 วัน → อีก 45 วัน) — แท็บภาพรวม/รายการเห็นโปรที่ยังไม่จบครบเสมอ
  const startMs = ymdMs(startYmd);
  const endYmd = bkkYmd(startMs + (span - 1) * DAY);
  const fromYmd = [startYmd, bkkYmd(Date.now() - 14 * DAY)].sort()[0];
  const toYmd = [endYmd, bkkYmd(Date.now() + 45 * DAY)].sort()[1];
  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await apiFetch(`/api/promotions?from=${fromYmd}&to=${toYmd}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `โหลดไม่สำเร็จ (${r.status})`);
      setD(j as Resp);
    } catch (e) { setErr((e as Error).message); } finally { setLoading(false); }
  }, [fromYmd, toYmd]);
  useEffect(() => { void load(); }, [load]);

  // ดึงเองเมื่อเปิดหน้า ถ้าข้อมูลเก่ากว่า 1 ชม. (สเปก 4.5) — เบื้องหลัง ไม่บังหน้า · ฝั่ง API ข้ามเองถ้ามีคนเพิ่งดึง
  useEffect(() => {
    if (!d || autoTried.current) return;
    autoTried.current = true;
    const at = d.sync ? Date.parse(d.sync.at) : 0;
    if (Date.now() - at < STALE_MS) return;
    setAutoPulling(true);
    apiFetch("/api/promotions?auto=1", { method: "POST" })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok && !j.skipped) await load(); })
      .catch(() => { /* เงียบ — ปุ่ม "ดึงโปรตอนนี้" ยังกดเองได้ */ })
      .finally(() => setAutoPulling(false));
  }, [d, load]);

  // ผลลัพธ์ต่อโปร (โปรตั้งราคาที่กำลังใช้/เพิ่งจบ) — โหลดตามหลัง
  const resultKeys = useMemo(() => (d?.promos ?? [])
    .filter((p) => PRICE_KINDS.has(p.kind) && (p.phase === "ongoing" || (p.phase === "ended" && p.end_at && Date.now() - Date.parse(p.end_at) < 30 * DAY)))
    .sort((a, b) => (a.phase === "ongoing" ? 0 : 1) - (b.phase === "ongoing" ? 0 : 1)).slice(0, 40).map((p) => p.key).join(","), [d]);
  useEffect(() => {
    if (!resultKeys) { setResults({}); return; }
    let alive = true;
    setResultsLoading(true);
    apiFetch(`/api/promotions/results?keys=${encodeURIComponent(resultKeys)}`)
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (alive && r.ok) setResults(j.results ?? {}); })
      .catch(() => { /* คอลัมน์ผลลัพธ์ขึ้น "—" */ })
      .finally(() => { if (alive) setResultsLoading(false); });
    return () => { alive = false; };
  }, [resultKeys]);

  const pull = async () => {
    setPulling(true);
    try {
      const r = await apiFetch("/api/promotions", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "ดึงไม่สำเร็จ");
      const res = (j.sync as PromoSyncState).results;
      const bad = res.filter((x) => !x.ok).length;
      if (bad) { toast.warning(`ดึงแล้ว — มี ${bad} ร้านที่ดึงไม่ได้ ดูรายละเอียดที่ "สถานะการดึง"`); setShowSync(true); }
      else toast.success(`ดึงโปรแล้ว ${res.reduce((s, x) => s + (x.saved ?? 0), 0)} รายการ`);
      await load();
    } catch (e) { toast.error((e as Error).message); } finally { setPulling(false); }
  };

  const aliases = d?.aliases ?? {};
  const nameOf = useCallback((p: CenterPromo) => aliases[p.key] || p.title, [aliases]);
  const now = Date.now();
  const isEnding = useCallback((p: CenterPromo) => p.phase === "ongoing" && !!p.end_at && Date.parse(p.end_at) - now <= ENDING_DAYS * DAY
    && (!p.start_at || Date.parse(p.end_at) - Date.parse(p.start_at) > DAY), [now]);
  const isIdle = useCallback((p: CenterPromo) => isIdleCoupon(p, now), [now]);
  const needsLook = useCallback((p: CenterPromo) => isLive(p) && ((p.cost?.below ?? 0) > 0 || !!p.overlap || isIdle(p) || isEnding(p)), [isIdle, isEnding]);

  const shops = useMemo(() => {
    const m = new Map<string, { platform: string; brand: string | null }>();
    for (const p of d?.promos ?? []) m.set(`${p.platform}|${p.brand_id ?? ""}`, { platform: p.platform, brand: p.brand_name });
    return [...m].sort((a, b) => PROMO_PLATFORMS.indexOf(a[1].platform as PromoPlatform) - PROMO_PLATFORMS.indexOf(b[1].platform as PromoPlatform) || a[0].localeCompare(b[0]));
  }, [d]);
  const shopOk = useCallback((p: CenterPromo) => shop === "all" || `${p.platform}|${p.brand_id ?? ""}` === shop, [shop]);
  const focusOk = useCallback((p: CenterPromo) => focus === null ? true : focus === "ending" ? isEnding(p) : focus === "overlap" ? !!p.overlap && isLive(p) : focus === "idle" ? isIdle(p) : needsLook(p), [focus, isEnding, isIdle, needsLook]);
  const addonOk = useCallback((p: CenterPromo) => showAddon || p.kind !== "add_on" || focus !== null, [showAddon, focus]);
  const promoByKey = useMemo(() => new Map((d?.promos ?? []).map((p) => [p.key, p])), [d]);

  const listRows = useMemo(() => (d?.promos ?? []).filter((p) => kinds.has(p.kind) && shopOk(p) && focusOk(p) && addonOk(p)), [d, kinds, shopOk, focusOk, addonOk]);
  const overviewRows = useMemo(() => (d?.promos ?? []).filter((p) => isLive(p) && shopOk(p) && addonOk(p)), [d, shopOk, addonOk]);
  const addonCount = useMemo(() => (d?.promos ?? []).filter((p) => p.kind === "add_on" && (tab === "overview" ? isLive(p) : true) && shopOk(p)).length, [d, tab, shopOk]);

  const timelineRows = useMemo<TimelineRow[]>(() => {
    const shown = (d?.promos ?? []).filter((p) => kinds.has(p.kind) && shopOk(p) && addonOk(p) && (focus === null || focusOk(p)));
    const out: TimelineRow[] = shops.filter(([k]) => shop === "all" || k === shop).map(([k, s]) => ({
      key: k, label: <ShopBadge platform={s.platform} brand={s.brand} />,
      bars: shown.filter((p) => `${p.platform}|${p.brand_id ?? ""}` === k).map((p): TimelineBar => ({
        id: p.key, label: nameOf(p), start: p.start_at, end: p.end_at, tone: PROMO_KIND_META[p.kind].tone, muted: p.phase === "ended" || p.phase === "off",
        title: `${PROMO_KIND_META[p.kind].short} · ${nameOf(p)} · ${fmtRange(p.start_at, p.end_at)}${p.detail ? ` · ${p.detail}` : ""}`,
        flag: p.cost && p.cost.below > 0 ? { text: "ขายขาดทุน", tone: "danger" } : p.overlap ? { text: "ซ้อน", tone: "warn" } : isIdle(p) ? { text: "ไม่มีคนใช้", tone: "warn" } : null,
      })),
    })).filter((r) => r.bars.length || focus === null);
    const covers = focus !== null ? [] : (d?.covers ?? []).filter((c) => (c.starts_at || c.ends_at) && (shop === "all" || c.platforms.includes(shop.split("|")[0])));
    if (covers.length) out.push({ key: "covers", label: <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">ชุดปกโปร</span>, bars: covers.map((c) => ({
      id: `cover:${c.id}`, label: `ปก: ${c.name}`, start: c.starts_at, end: c.ends_at, tone: "slate", dashed: true, muted: c.status === "ended",
      title: `ชุดเปลี่ยนปกโปร "${c.name}" · ${fmtRange(c.starts_at, c.ends_at)} · กดเพื่อเปิด`,
    })) });
    return out;
  }, [d, kinds, shopOk, addonOk, focus, focusOk, shops, shop, nameOf, isIdle]);

  const onBar = (b: TimelineBar) => {
    if (b.id.startsWith("cover:")) { window.open(`/master/promo-covers?id=${b.id.slice(6)}`, "_blank", "noopener"); return; }
    const p = promoByKey.get(b.id); if (p) setSel(p);
  };

  const cols = useMemo<ColumnDef<CenterPromo>[]>(() => [
    { id: "shop", header: "ร้าน", accessorFn: (r) => `${PROMO_PLATFORM_LABEL[r.platform as PromoPlatform] ?? r.platform} ${r.brand_name ?? ""}`, cell: ({ row: { original: r } }) => <ShopBadge platform={r.platform} brand={r.brand_name} /> },
    { id: "title", header: "ชื่อโปร", accessorFn: (r) => `${nameOf(r)} ${r.title} ${r.detail ?? ""}`, cell: ({ row: { original: r } }) => (
      <div className="min-w-[180px]">
        <div className="flex flex-wrap items-center gap-1.5"><span className="font-medium text-slate-800">{nameOf(r)}</span>
          {r.cost && r.cost.below > 0 && isLive(r) && <span className="rounded bg-rose-100 px-1.5 text-xs text-rose-700">ขายขาดทุน {r.cost.below}</span>}
          {r.overlap && isLive(r) && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800" title="สินค้าเดียวกันอยู่ใน 2 โปรตั้งราคาพร้อมกัน">ซ้อน {r.overlap.with.length} โปร</span>}
          {isIdle(r) && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800">ไม่มีคนใช้</span>}
          {r.cover_ids.length > 0 && <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-600">มีชุดปก</span>}
        </div>
        <div className="text-xs text-slate-500"><KindBadge kind={r.kind} /> {r.detail ?? ""}{aliases[r.key] ? <span className="text-slate-400"> · ชื่อบนร้าน {r.title}</span> : null}</div>
      </div>
    ) },
    { id: "period", header: "ช่วงเวลา", accessorFn: (r) => fmtRange(r.start_at, r.end_at), sortingFn: (a, b) => (a.original.start_at ?? "").localeCompare(b.original.start_at ?? ""), cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{fmtRange(r.start_at, r.end_at)}</span> },
    { id: "left", header: "เหลือ", accessorFn: (r) => leftLabel(r).text, sortingFn: (a, b) => (a.original.end_at ?? "9").localeCompare(b.original.end_at ?? "9"), cell: ({ row: { original: r } }) => { const l = leftLabel(r); return <span className={`whitespace-nowrap text-sm ${l.tone === "warn" ? "font-medium text-amber-700" : l.tone === "muted" ? "text-slate-400" : "text-slate-600"}`}>{l.text}</span>; } },
    { id: "usage", header: "ใช้ไป", accessorFn: (r) => (r.usage_quantity ? `${r.current_usage ?? 0}/${r.usage_quantity}` : ""), sortingFn: (a, b) => ratio(a.original) - ratio(b.original), cell: ({ row: { original: r } }) => {
      if (r.usage_quantity) return <UsageBar used={r.current_usage} total={r.usage_quantity} compact />;
      const res = results[r.key];
      if (res?.during) return <span className="text-xs text-slate-600">ขายแล้ว {res.during.units.toLocaleString("th-TH")} ชิ้น</span>;
      return <span className="text-xs text-slate-300">{PRICE_KINDS.has(r.kind) && resultsLoading ? "…" : "—"}</span>;
    } },
    { id: "result", header: "ผลลัพธ์", accessorFn: (r) => results[r.key]?.during?.sales ?? -1, cell: ({ row: { original: r } }) => {
      const res = results[r.key];
      if (!PRICE_KINDS.has(r.kind)) return <span className="text-xs text-slate-300" title="คูปอง/Bundle/ของแถม — ออเดอร์ไม่บอกว่าใช้โปรนี้">—</span>;
      if (!res) return <span className="text-xs text-slate-300">{resultsLoading ? "กำลังคำนวณ…" : "—"}</span>;
      if (!res.during) return <span className="text-xs text-slate-400">ยังไม่เริ่ม</span>;
      const ch = res.before ? pctChange(res.during.sales, res.before.sales) : null;
      return <div className="whitespace-nowrap text-sm tabular-nums">{baht0(res.during.sales)}<div><ChangeTag pct={ch} suffix=" จากก่อนโปร" /></div></div>;
    } },
    { id: "phase", header: "สถานะ", accessorFn: (r) => PHASE_META[r.phase].label, cell: ({ row: { original: r } }) => <PhaseBadge phase={r.phase} /> },
  ], [nameOf, aliases, results, resultsLoading, isIdle]);
  const views = useMemo<DataTableView[]>(() => [
    { id: "live", label: "ยังไม่จบ", filter: (r) => isLive(r as unknown as CenterPromo) },
    { id: "ongoing", label: "กำลังใช้", filter: (r) => (r as unknown as CenterPromo).phase === "ongoing" },
    { id: "upcoming", label: "ยังไม่เริ่ม", filter: (r) => (r as unknown as CenterPromo).phase === "upcoming" },
    { id: "ended", label: "จบแล้ว", filter: (r) => (r as unknown as CenterPromo).phase === "ended" },
    { id: "all", label: "ทั้งหมดในช่วงนี้" },
  ], []);

  if (!d && loading) return <LoadingState label="กำลังรวมโปรทุกร้าน…" />;
  if (!d && err) return <ErrorState title="โหลดโปรโมชันไม่สำเร็จ" hint={err} onRetry={() => void load()} />;
  if (!d) return null;

  const live = d.promos.filter(isLive);
  const lossPromos = live.filter((p) => (p.cost?.below ?? 0) > 0);
  const lossItems = d.loss_items.filter((i) => { const p = promoByKey.get(i.promo_key); return p && isLive(p); });
  const ending = live.filter(isEnding);
  const overlap = live.filter((p) => p.overlap);
  const idle = live.filter(isIdle);
  const quota = live.filter((p) => p.kind === "voucher" && p.usage_quantity && (p.current_usage ?? 0) / p.usage_quantity >= 0.9);
  const syncProblems = (d.sync?.results ?? []).filter((r) => !r.ok);
  const keyProblems = d.keys;
  const goFocus = (f: Focus) => { setFocus(f); setTab("list"); };

  const cards: TodayCard[] = [];
  if (d.with_cost && lossPromos.length) cards.push({ id: "loss", tone: "danger", icon: "trending-down", title: `ขายขาดทุน ${lossPromos.length} โปร`, hint: `${lossItems.length.toLocaleString("th-TH")} สินค้าราคาโปรต่ำกว่าทุน (${lossPromos.slice(0, 2).map(nameOf).join(", ")}${lossPromos.length > 2 ? "…" : ""})`, cta: "ดูสินค้า", onClick: () => setLossOpen(true) });
  if (ending.length) cards.push({ id: "ending", tone: "warn", icon: "clock", title: `จะหมดใน ${ENDING_DAYS} วัน ${ending.length} โปร`, hint: ending.slice(0, 2).map((p) => `${nameOf(p)} (${leftLabel(p).text})`).join(", ") + (ending.length > 2 ? "…" : ""), cta: "ดูรายการ", onClick: () => goFocus("ending") });
  if (overlap.length) cards.push({ id: "overlap", tone: "warn", icon: "warning", title: `โปรซ้อนกัน ${overlap.length} โปร`, hint: "สินค้าเดียวกันอยู่ใน 2 โปรตั้งราคาพร้อมกัน — ตรวจว่าตั้งใจไหม", cta: "ดูรายการ", onClick: () => goFocus("overlap") });
  if (idle.length) cards.push({ id: "idle", tone: "warn", icon: "eye", title: `เปิดนานแต่ไม่มีคนใช้ ${idle.length} คูปอง`, hint: idle.slice(0, 2).map(nameOf).join(", "), cta: "ดูรายการ", onClick: () => goFocus("idle") });
  if (!d.with_cost && quota.length) cards.push({ id: "quota", tone: "warn", icon: "warning", title: `คูปองใกล้หมด ${quota.length}`, hint: "ใช้ไปแล้ว ≥ 90% ของสิทธิ์", cta: "ดูรายการ", onClick: () => goFocus("attention") });
  if (syncProblems.length || keyProblems.length) {
    const first = keyProblems[0];
    cards.push({
      id: "shops", tone: keyProblems.some((k) => k.state === "expired") || syncProblems.length ? "danger" : "warn", icon: "plug",
      title: syncProblems.length ? `ดึงโปรไม่ได้ ${syncProblems.length} ร้าน` : `${PROMO_PLATFORM_LABEL[first.platform as PromoPlatform] ?? first.platform} ${first.brand_name ? shortBrand(first.brand_name) : ""}: กุญแจ${first.state === "expired" ? "หมดอายุ" : `เหลือ ${first.days_left} วัน`}`,
      hint: syncProblems.length ? (syncProblems[0].errors ?? [])[0] ?? "ดูว่าติดอะไร" : "ต้องกดเชื่อมต่อร้านใหม่ก่อนหมดอายุ ไม่งั้นดึงโปร/ออเดอร์ไม่ได้",
      cta: "ดูวิธีแก้", onClick: () => setShowSync(true),
    });
  }

  const kpi = { ongoing: live.filter((p) => p.phase === "ongoing").length, upcoming: live.filter((p) => p.phase === "upcoming").length };
  const shift = (days: number) => setStartYmd(bkkYmd(startMs + days * DAY));

  const filterBar = (
    <div className="flex flex-wrap items-center gap-1.5">
      {PROMO_KINDS.filter((k) => k !== "add_on" || showAddon).map((k) => {
        const on = kinds.has(k); const n = d.promos.filter((p) => p.kind === k && shopOk(p)).length;
        return (
          <button key={k} type="button" aria-pressed={on} onClick={() => setKinds((s) => { const x = new Set(s); if (x.has(k)) x.delete(k); else x.add(k); return x; })}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-400"}`}>
            {PROMO_KIND_META[k].short} {n}
          </button>
        );
      })}
      <label className="ml-1 inline-flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={showAddon} onChange={(e) => setShowAddon(e.target.checked)} /> แสดงของแถม</label>
      <select value={shop} onChange={(e) => setShop(e.target.value)} className="ml-auto h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm" aria-label="เลือกร้าน">
        <option value="all">ทุกร้าน</option>
        {shops.map(([k, s]) => <option key={k} value={k}>{PROMO_PLATFORM_LABEL[s.platform as PromoPlatform] ?? s.platform}{s.brand ? ` · ${shortBrand(s.brand)}` : ""}</option>)}
      </select>
    </div>
  );
  const addonRow = !showAddon && addonCount > 0 && focus === null && (
    <button type="button" onClick={() => setShowAddon(true)} className="mt-2 flex w-full items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-left text-sm text-slate-600 hover:bg-slate-100">
      <span><Icon name="gift" /> ของแถม (Add-on) {addonCount} โปร — ซ่อนไว้ไม่ให้รก</span><span className="text-xs text-blue-700">แสดง ›</span>
    </button>
  );
  const table = (rows: CenterPromo[], id: string, withViews: boolean) => rows.length ? (
    <DataTable<CenterPromo> stickyMode="page" tableId={id} data={rows} columns={cols} views={withViews ? views : undefined} pageSize={25} onRowClick={(r) => setSel(r)}
      searchableKeys={["title", "code", "detail", "brand_name"]} searchPlaceholder="ค้นหาชื่อโปร / โค้ด…" exportFilename="promotions-all-shops" emptyMessage="ไม่มีโปรตามตัวกรอง"
      cardConfig={{ primary: "title", badges: ["shop", "phase"], lines: ["period", "left", "usage", "result"] }} />
  ) : <EmptyState title={focus ? `ไม่มีโปร "${FOCUS_LABEL[focus]}"` : "ไม่มีโปรตามตัวกรอง"} hint="ลองล้างตัวกรอง เปิดชนิดโปรที่ปิดไว้ หรือกด “ดึงโปรตอนนี้”" />;

  return (
    <div className={`space-y-4 ${loading ? "opacity-70 transition-opacity" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">โปรโมชันทุกร้าน</h1>
          <p className="text-sm text-slate-500">
            <Icon name="refresh" /> ดึงล่าสุด {d.sync ? fmtDT(d.sync.at) : "ยังไม่เคยดึง"}
            {autoPulling ? <span className="ml-1 text-blue-700">· กำลังดึงข้อมูลล่าสุดจากร้าน…</span> : <span className="ml-1">· ดึงเองทุกเช้า 08:50 และเมื่อเปิดหน้าถ้าเกิน 1 ชม.</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowSync((v) => !v)} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${syncProblems.length || keyProblems.length ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 hover:bg-slate-50"}`}>
            <Icon name={syncProblems.length || keyProblems.length ? "warning" : "info"} /> สถานะการดึง{syncProblems.length + keyProblems.length ? ` (${syncProblems.length + keyProblems.length})` : ""}
          </button>
          <button type="button" disabled={pulling || autoPulling} onClick={() => void pull()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">
            <Icon name="refresh" /> {pulling ? "กำลังดึงจากทุกร้าน…" : "ดึงโปรตอนนี้"}
          </button>
          {isAdmin && (
            <button type="button" onClick={() => setTab("create")} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-800">
              <Icon name="add" /> สร้างโปร
            </button>
          )}
        </div>
      </div>

      {showSync && <SyncPanel sync={d.sync} keys={d.keys} />}

      <TodayCards cards={cards} />

      <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as Tab)} ariaLabel="มุมมองโปรโมชัน" items={[
        { key: "overview", label: "ภาพรวม", icon: "chart" },
        { key: "timeline", label: "ไทม์ไลน์", icon: "clock" },
        { key: "list", label: "รายการ", icon: "list", count: d.promos.length },
        ...(isAdmin ? [{ key: "create", label: "สร้างโปร", icon: "add" }] : []),
      ]} />

      {focus && (
        <div className="flex items-center gap-2 text-sm">
          <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-blue-800">กำลังดู: {FOCUS_LABEL[focus]}</span>
          <button type="button" onClick={() => setFocus(null)} className="text-xs text-slate-500 hover:underline">ล้างตัวกรอง</button>
        </div>
      )}

      {tab === "overview" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi label="กำลังใช้" value={kpi.ongoing} />
            {d.with_cost
              ? <Kpi label="ขายขาดทุน" value={lossPromos.length} tone={lossPromos.length ? "danger" : undefined} hint="จำนวนโปรที่มีสินค้าราคาโปรต่ำกว่าทุน" onClick={lossPromos.length ? () => setLossOpen(true) : undefined} />
              : <Kpi label="คูปองใกล้หมด (≥90%)" value={quota.length} tone={quota.length ? "warn" : undefined} />}
            <Kpi label={`จะหมดใน ${ENDING_DAYS} วัน`} value={ending.length} tone={ending.length ? "warn" : undefined} onClick={ending.length ? () => goFocus("ending") : undefined} />
            <Kpi label="ยังไม่เริ่ม" value={kpi.upcoming} />
          </div>
          <section className="rounded-xl border border-slate-200 bg-white p-2 sm:p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-slate-700">โปรที่ยังไม่จบ</h2>
              <select value={shop} onChange={(e) => setShop(e.target.value)} className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm" aria-label="เลือกร้าน">
                <option value="all">ทุกร้าน</option>
                {shops.map(([k, s]) => <option key={k} value={k}>{PROMO_PLATFORM_LABEL[s.platform as PromoPlatform] ?? s.platform}{s.brand ? ` · ${shortBrand(s.brand)}` : ""}</option>)}
              </select>
            </div>
            {table(overviewRows, "promo-center-live", false)}
            {addonRow}
          </section>
        </div>
      )}

      {tab === "timeline" && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 text-sm">
              <button type="button" aria-label="ช่วงก่อนหน้า" onClick={() => shift(-Math.round(span / 2))} className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50">‹</button>
              <button type="button" onClick={() => setStartYmd(bkkYmd(Date.now() - 3 * DAY))} className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50">วันนี้</button>
              <button type="button" aria-label="ช่วงถัดไป" onClick={() => shift(Math.round(span / 2))} className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50">›</button>
              <span className="ml-2 text-slate-600">{fmtRange(new Date(startMs).toISOString(), new Date(startMs + span * DAY - 1).toISOString())}</span>
            </div>
            <div className="flex items-center gap-1 text-sm">
              {SPANS.map((s) => <button key={s} type="button" onClick={() => setSpan(s)} className={`rounded-lg border px-2 py-1 ${span === s ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 hover:bg-slate-50"}`}>{s === 14 ? "2 สัปดาห์" : s === 28 ? "4 สัปดาห์" : "8 สัปดาห์"}</button>)}
            </div>
          </div>
          {filterBar}
          <label className="inline-flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={focus === "attention"} onChange={(e) => setFocus(e.target.checked ? "attention" : null)} /> เฉพาะที่ต้องดู</label>
          <PeriodTimeline startMs={startMs} days={span} rows={timelineRows} onBarClick={onBar} emptyText="ไม่มีโปรในช่วงนี้ — เลื่อนช่วงเวลา หรือกด “ดึงโปรตอนนี้”" />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
            {PROMO_KINDS.filter((k) => k !== "add_on" || showAddon).map((k) => <KindBadge key={k} kind={k} />)}
            <span className="rounded bg-rose-100 px-1.5 text-rose-700">ขายขาดทุน</span>
            <span className="rounded bg-amber-100 px-1.5 text-amber-800">ซ้อน = โปรซ้อนกันกับสินค้าเดียวกัน <HelpTip text="สินค้าตัวเลือกเดียวกันอยู่ใน 2 โปรตั้งราคา (ลดราคาสินค้า/Flash Sale) ที่เวลาซ้อนกัน ร้านจะใช้ราคาตามกติกาของร้าน" /></span>
            <span>แถบจาง = จบแล้ว · กรอบเส้นประ = ชุดปกโปร · เส้นฟ้า = วันนี้</span>
          </div>
          {!showAddon && addonCount > 0 && focus === null && <p className="text-xs text-slate-500"><Icon name="gift" /> ซ่อนของแถม {addonCount} โปรไว้ — ติ๊ก “แสดงของแถม” เพื่อดู</p>}
        </section>
      )}

      {tab === "list" && (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-2 sm:p-3">
          {filterBar}
          {table(listRows, "promo-center", true)}
          {addonRow}
        </section>
      )}

      {tab === "create" && isAdmin && <PromoCreatePanel onSent={() => void load()} />}

      <PromoDetailDrawer promo={sel} alias={sel ? aliases[sel.key] ?? null : null} onClose={() => setSel(null)}
        onAliasSaved={(a) => setD((prev) => (prev ? { ...prev, aliases: a } : prev))} />
      <LossDrawer open={lossOpen} items={d.loss_items} promoByKey={promoByKey} nameOf={nameOf} onClose={() => setLossOpen(false)} onOpenPromo={(p) => { setLossOpen(false); setSel(p); }} />
    </div>
  );
}

function Kpi({ label, value, tone, hint, onClick }: { label: string; value: number; tone?: "warn" | "danger"; hint?: string; onClick?: () => void }) {
  const cls = tone === "danger" ? "border-rose-200 bg-rose-50 text-rose-800" : tone === "warn" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-900";
  const body = (<><div className="text-xs opacity-75">{label}</div><div className="mt-0.5 text-2xl font-semibold tabular-nums"><CountUp value={value} /></div></>);
  return onClick
    ? <button type="button" onClick={onClick} title={hint} className={`rounded-xl border p-3 text-left hover:brightness-95 ${cls}`}>{body}</button>
    : <div className={`rounded-xl border p-3 ${cls}`} title={hint}>{body}</div>;
}
