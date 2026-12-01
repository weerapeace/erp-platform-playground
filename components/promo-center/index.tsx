"use client";

/**
 * 🏷 ศูนย์โปรโมชันทุกร้าน — /master/promotions (แอป "ช่องทางขาย" · ทางลัดในศูนย์ร้านออนไลน์)
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-01 แบบ A = ปฏิทินบน + รายการล่าง (หน้าเดียว) + ข้อ 1 อ่านโปรทุกร้าน · 2 ปกโปรในปฏิทินเดียวกัน · 3 เตือนโปรทับกัน/ต่ำกว่าทุน · 6 แจ้งเตือน
 *   (ข้อ 5 ส่งหลายร้าน + ข้อ 6 สำเนาโปรเก่า = รอบ 2 · ต้องมีหน้ายืนยันทุกครั้ง)
 * ข้อมูล GET /api/promotions · ดึงจากร้านตอนนี้ POST /api/promotions · รายละเอียด components/promo-center/promo-detail
 * ของกลาง: PeriodTimeline (ปฏิทินแถบช่วงเวลา) · DataTable (มุมมอง/ค้นหา/ส่งออก · จอแคบเป็นการ์ด) · Drawer · useToast · Loading/Error/EmptyState
 * ⚠️ อ่านอย่างเดียว — ไม่สร้าง/แก้/ปิดโปรบนร้าน
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type DataTableView } from "@/components/data-table";
import { PeriodTimeline, type TimelineBar, type TimelineRow } from "@/components/period-timeline";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { PHASE_META, PLATFORM_CAPS, PROMO_KINDS, PROMO_KIND_META, PROMO_PLATFORMS, PROMO_PLATFORM_LABEL, type PromoPlatform } from "@/lib/promo-center";
import type { CenterCover, CenterPromo, PromoSyncState } from "@/lib/promo-center-server";
import type { PromoKind } from "@/lib/shopee-promos";
import { KindBadge, PhaseBadge, ShopBadge, fmtDT, fmtRange, shortBrand } from "./parts";
import { PromoDetailDrawer } from "./promo-detail";

type Resp = { promos: CenterPromo[]; covers: CenterCover[]; sync: PromoSyncState | null; with_cost: boolean; range: { from: string; to: string }; now: string };
const DAY = 86400_000;
const bkkYmd = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
const ymdMs = (ymd: string) => Date.parse(`${ymd}T00:00:00+07:00`);
const SPANS = [14, 28, 56] as const;
const ratio = (r: CenterPromo) => (r.usage_quantity ? (r.current_usage ?? 0) / r.usage_quantity : -1);

export function PromoCenterView() {
  const toast = useToast();
  const [span, setSpan] = useState<number>(28);
  const [startYmd, setStartYmd] = useState(() => bkkYmd(Date.now() - 7 * DAY));
  const [d, setD] = useState<Resp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [kinds, setKinds] = useState<Set<PromoKind>>(() => new Set(PROMO_KINDS));
  const [shop, setShop] = useState<string>("all");
  const [sel, setSel] = useState<CenterPromo | null>(null);
  const [showSync, setShowSync] = useState(false);

  const startMs = ymdMs(startYmd);
  const endYmd = bkkYmd(startMs + (span - 1) * DAY);
  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await apiFetch(`/api/promotions?from=${startYmd}&to=${endYmd}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `โหลดไม่สำเร็จ (${r.status})`);
      setD(j as Resp);
    } catch (e) { setErr((e as Error).message); } finally { setLoading(false); }
  }, [startYmd, endYmd]);
  useEffect(() => { void load(); }, [load]);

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

  const shops = useMemo(() => {
    const m = new Map<string, { platform: string; brand: string | null }>();
    for (const p of d?.promos ?? []) m.set(`${p.platform}|${p.brand_id ?? ""}`, { platform: p.platform, brand: p.brand_name });
    return [...m].sort((a, b) => PROMO_PLATFORMS.indexOf(a[1].platform as PromoPlatform) - PROMO_PLATFORMS.indexOf(b[1].platform as PromoPlatform) || a[0].localeCompare(b[0]));
  }, [d]);
  const shown = useMemo(() => (d?.promos ?? []).filter((p) => kinds.has(p.kind) && (shop === "all" || `${p.platform}|${p.brand_id ?? ""}` === shop)), [d, kinds, shop]);
  const promoByKey = useMemo(() => new Map((d?.promos ?? []).map((p) => [p.key, p])), [d]);

  const rows = useMemo<TimelineRow[]>(() => {
    const out: TimelineRow[] = shops.filter(([k]) => shop === "all" || k === shop).map(([k, s]) => ({
      key: k, label: <ShopBadge platform={s.platform} brand={s.brand} />,
      bars: shown.filter((p) => `${p.platform}|${p.brand_id ?? ""}` === k).map((p): TimelineBar => ({
        id: p.key, label: p.title, start: p.start_at, end: p.end_at, tone: PROMO_KIND_META[p.kind].tone, muted: p.phase === "ended" || p.phase === "off",
        title: `${PROMO_KIND_META[p.kind].short} · ${p.title} · ${fmtRange(p.start_at, p.end_at)}${p.detail ? ` · ${p.detail}` : ""}`,
        flag: p.cost && p.cost.below > 0 ? { text: "ต่ำกว่าทุน", tone: "danger" } : p.overlap ? { text: "ทับ", tone: "warn" } : null,
      })),
    }));
    const covers = (d?.covers ?? []).filter((c) => (c.starts_at || c.ends_at) && (shop === "all" || c.platforms.includes(shop.split("|")[0])));
    if (covers.length) out.push({ key: "covers", label: <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">ชุดปกโปร</span>, bars: covers.map((c) => ({
      id: `cover:${c.id}`, label: `ปก: ${c.name}`, start: c.starts_at, end: c.ends_at, tone: "slate", dashed: true, muted: c.status === "ended",
      title: `ชุดเปลี่ยนปกโปร "${c.name}" · ${fmtRange(c.starts_at, c.ends_at)} · กดเพื่อเปิด`,
    })) });
    return out;
  }, [shops, shown, d, shop]);

  const onBar = (b: TimelineBar) => {
    if (b.id.startsWith("cover:")) { window.open(`/master/promo-covers?id=${b.id.slice(6)}`, "_blank", "noopener"); return; }
    const p = promoByKey.get(b.id); if (p) setSel(p);
  };

  const cols = useMemo<ColumnDef<CenterPromo>[]>(() => [
    { id: "shop", header: "ร้าน", accessorFn: (r) => `${PROMO_PLATFORM_LABEL[r.platform as PromoPlatform] ?? r.platform} ${r.brand_name ?? ""}`, cell: ({ row: { original: r } }) => <ShopBadge platform={r.platform} brand={r.brand_name} /> },
    { id: "title", header: "โปร", accessorFn: (r) => r.title, cell: ({ row: { original: r } }) => (
      <div className="min-w-[160px]">
        <div className="flex flex-wrap items-center gap-1.5"><span className="font-medium text-slate-800">{r.title}</span>
          {r.overlap && <span className="rounded bg-amber-100 px-1.5 text-xs text-amber-800">ทับ {r.overlap.with.length} โปร</span>}
          {r.cost && r.cost.below > 0 && <span className="rounded bg-rose-100 px-1.5 text-xs text-rose-700">ต่ำกว่าทุน {r.cost.below}</span>}
          {r.cover_ids.length > 0 && <span className="rounded bg-slate-100 px-1.5 text-xs text-slate-600">มีชุดปก</span>}
        </div>
        {r.detail && <div className="text-xs text-slate-500">{r.detail}</div>}
      </div>
    ) },
    { id: "kind", header: "ชนิด", accessorFn: (r) => PROMO_KIND_META[r.kind].short, cell: ({ row: { original: r } }) => <KindBadge kind={r.kind} /> },
    { id: "period", header: "ช่วงเวลา", accessorFn: (r) => fmtRange(r.start_at, r.end_at), sortingFn: (a, b) => (a.original.start_at ?? "").localeCompare(b.original.start_at ?? ""), cell: ({ row: { original: r } }) => <span className="whitespace-nowrap text-sm">{fmtRange(r.start_at, r.end_at)}</span> },
    { id: "usage", header: "ใช้ไป", accessorFn: (r) => (r.usage_quantity ? `ใช้ไป ${r.current_usage ?? 0}/${r.usage_quantity}` : ""), sortingFn: (a, b) => ratio(a.original) - ratio(b.original), cell: ({ row: { original: r } }) => r.usage_quantity ? <span className="tabular-nums text-sm">{r.current_usage ?? 0}/{r.usage_quantity}</span> : <span className="text-slate-300">—</span> },
    { id: "phase", header: "สถานะ", accessorFn: (r) => PHASE_META[r.phase].label, cell: ({ row: { original: r } }) => <PhaseBadge phase={r.phase} /> },
  ], []);
  const views = useMemo<DataTableView[]>(() => [
    { id: "live", label: "ยังไม่จบ", filter: (r) => ["ongoing", "upcoming"].includes((r as unknown as CenterPromo).phase) },
    { id: "warn", label: "มีเตือน", filter: (r) => { const p = r as unknown as CenterPromo; return !!p.overlap || (p.cost?.below ?? 0) > 0; } },
    { id: "ongoing", label: "กำลังใช้", filter: (r) => (r as unknown as CenterPromo).phase === "ongoing" },
    { id: "upcoming", label: "ยังไม่เริ่ม", filter: (r) => (r as unknown as CenterPromo).phase === "upcoming" },
    { id: "all", label: "ทั้งหมดในช่วงนี้" },
  ], []);

  if (!d && loading) return <LoadingState label="กำลังรวมโปรทุกร้าน…" />;
  if (!d && err) return <ErrorState title="โหลดโปรโมชันไม่สำเร็จ" hint={err} onRetry={() => void load()} />;
  if (!d) return null;

  const live = d.promos.filter((p) => p.phase === "ongoing" || p.phase === "upcoming");
  const kpi = {
    ongoing: d.promos.filter((p) => p.phase === "ongoing").length,
    upcoming: d.promos.filter((p) => p.phase === "upcoming").length,
    overlap: live.filter((p) => p.overlap).length,
    below: live.filter((p) => (p.cost?.below ?? 0) > 0).length,
    quota: live.filter((p) => p.kind === "voucher" && p.usage_quantity && (p.current_usage ?? 0) / p.usage_quantity >= 0.9).length,
  };
  const problems = (d.sync?.results ?? []).filter((r) => !r.ok || r.errors?.length);
  const shift = (days: number) => setStartYmd(bkkYmd(startMs + days * DAY));

  return (
    <div className={`space-y-4 ${loading ? "opacity-70 transition-opacity" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">โปรโมชันทุกร้าน</h1>
          <p className="text-sm text-slate-500">คูปอง · Flash Sale · ลดราคาสินค้า · Bundle · Add-on ของทุกร้านในที่เดียว · ดึงล่าสุด {d.sync ? fmtDT(d.sync.at) : "ยังไม่เคยดึง"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowSync((v) => !v)} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm ${problems.length ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 hover:bg-slate-50"}`}>
            <Icon name={problems.length ? "warning" : "info"} /> สถานะการดึง{problems.length ? ` (${problems.length} ร้านติดปัญหา)` : ""}
          </button>
          <button type="button" disabled={pulling} onClick={() => void pull()} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-700 disabled:opacity-50">
            <Icon name="refresh" /> {pulling ? "กำลังดึงจากทุกร้าน…" : "ดึงโปรตอนนี้"}
          </button>
        </div>
      </div>

      {showSync && <SyncPanel sync={d.sync} />}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label="กำลังใช้" value={kpi.ongoing} />
        <Kpi label="ยังไม่เริ่ม (ในช่วงนี้)" value={kpi.upcoming} />
        <Kpi label="โปรทับกัน" value={kpi.overlap} tone={kpi.overlap ? "warn" : undefined} hint="สินค้าเดียวกันอยู่ 2 โปรตั้งราคาพร้อมกัน" />
        {d.with_cost
          ? <Kpi label="ราคาโปรต่ำกว่าทุน" value={kpi.below} tone={kpi.below ? "danger" : undefined} hint="นับเป็นจำนวนโปร" />
          : <Kpi label="คูปองใกล้หมด (≥90%)" value={kpi.quota} tone={kpi.quota ? "warn" : undefined} />}
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-sm">
            <button type="button" aria-label="ช่วงก่อนหน้า" onClick={() => shift(-Math.round(span / 2))} className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50">‹</button>
            <button type="button" onClick={() => setStartYmd(bkkYmd(Date.now() - 7 * DAY))} className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50">วันนี้</button>
            <button type="button" aria-label="ช่วงถัดไป" onClick={() => shift(Math.round(span / 2))} className="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50">›</button>
            <span className="ml-2 text-slate-600">{fmtRange(new Date(startMs).toISOString(), new Date(startMs + span * DAY - 1).toISOString())}</span>
          </div>
          <div className="flex items-center gap-1 text-sm">
            {SPANS.map((s) => <button key={s} type="button" onClick={() => setSpan(s)} className={`rounded-lg border px-2 py-1 ${span === s ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 hover:bg-slate-50"}`}>{s === 14 ? "2 สัปดาห์" : s === 28 ? "4 สัปดาห์" : "8 สัปดาห์"}</button>)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {PROMO_KINDS.map((k) => {
            const on = kinds.has(k); const n = d.promos.filter((p) => p.kind === k).length;
            return (
              <button key={k} type="button" aria-pressed={on} onClick={() => setKinds((s) => { const x = new Set(s); if (x.has(k)) x.delete(k); else x.add(k); return x; })}
                className={`rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-400"}`}>
                {PROMO_KIND_META[k].short} {n}
              </button>
            );
          })}
          <select value={shop} onChange={(e) => setShop(e.target.value)} className="ml-auto h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm" aria-label="เลือกร้าน">
            <option value="all">ทุกร้าน</option>
            {shops.map(([k, s]) => <option key={k} value={k}>{PROMO_PLATFORM_LABEL[s.platform as PromoPlatform] ?? s.platform}{s.brand ? ` · ${shortBrand(s.brand)}` : ""}</option>)}
          </select>
        </div>
        <PeriodTimeline startMs={startMs} days={span} rows={rows} onBarClick={onBar} emptyText="ไม่มีโปรในช่วงนี้ — เลื่อนช่วงเวลา หรือกด “ดึงโปรตอนนี้”" />
        <p className="text-xs text-slate-500">สีแถบ = ชนิดโปร · แถบจาง = จบแล้ว/ปิด · กรอบเส้นประ = ชุดเปลี่ยนปกโปร · เส้นฟ้า = ตอนนี้ · กดแถบเพื่อดูรายละเอียด</p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-2 sm:p-3">
        {shown.length ? (
          <DataTable<CenterPromo> tableId="promo-center" data={shown} columns={cols} views={views} pageSize={25} onRowClick={(r) => setSel(r)}
            searchableKeys={["title", "code", "detail", "brand_name"]} searchPlaceholder="ค้นหาชื่อโปร / โค้ด…" exportFilename="promotions-all-shops" emptyMessage="ไม่มีโปรตามตัวกรอง"
            cardConfig={{ primary: "title", badges: ["shop", "kind", "phase"], lines: ["period", "usage"] }} />
        ) : <EmptyState title="ไม่มีโปรในช่วงนี้" hint="ลองเลื่อนช่วงเวลา เปิดชนิดโปรที่ปิดไว้ หรือกด “ดึงโปรตอนนี้”" />}
      </section>

      <PromoDetailDrawer promo={sel} onClose={() => setSel(null)} onCoverMade={() => void load()} />
    </div>
  );
}

function Kpi({ label, value, tone, hint }: { label: string; value: number; tone?: "warn" | "danger"; hint?: string }) {
  const cls = tone === "danger" ? "border-rose-200 bg-rose-50 text-rose-800" : tone === "warn" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-900";
  return (
    <div className={`rounded-xl border p-3 ${cls}`} title={hint}>
      <div className="text-xs opacity-75">{label}</div>
      <div className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function SyncPanel({ sync }: { sync: PromoSyncState | null }) {
  const byPlatform = (pf: PromoPlatform) => (sync?.results ?? []).filter((r) => r.platform === pf);
  return (
    <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
      {PROMO_PLATFORMS.map((pf) => {
        const res = byPlatform(pf); const cap = PLATFORM_CAPS[pf];
        return (
          <div key={pf} className="rounded-lg border border-slate-200 bg-white p-2.5">
            <div className="mb-1 font-medium">{PROMO_PLATFORM_LABEL[pf]}</div>
            {pf === "line_shopping" ? <div className="text-xs text-slate-500">ไม่มี API โปร — ใช้ส่วนลดทันทีรายสินค้าที่หน้าราคาเดิม</div>
              : !res.length ? <div className="text-xs text-slate-500">ยังไม่มีร้านที่เชื่อม API{sync ? "" : " · ยังไม่เคยดึง"}</div>
              : res.map((r) => (
                <div key={`${r.platform}|${r.brand_id}`} className="mb-1 text-xs">
                  <div className={r.ok && !r.errors?.length ? "text-emerald-700" : "text-amber-800"}>
                    {r.brand_name ?? "—"}: {r.ok ? `ได้ ${r.saved ?? 0} โปร${r.items ? ` · สินค้า ${r.items} ตัวเลือก` : ""}` : "ดึงไม่ได้"}
                  </div>
                  {(r.errors ?? []).slice(0, 3).map((e, i) => <div key={i} className="text-slate-600">• {e}</div>)}
                </div>
              ))}
            <div className="mt-1 border-t border-slate-100 pt-1 text-[11px] text-slate-500">อ่านได้: {cap.read} · {cap.limit}</div>
          </div>
        );
      })}
    </div>
  );
}
