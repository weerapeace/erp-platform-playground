"use client";

/**
 * 📊 แท็บ "สรุปการทำงาน" ในหน้าแพ็คสินค้า (สเปก 6 ธ.ค. ข้อ 6.2) — อ่านอย่างเดียว
 * ข้อมูล /api/packing/summary (คำนวณ lib/packing-summary) · สิทธิ์ตัดสินที่ API: หัวหน้าเห็นทุกคน · พนักงานเห็นเฉพาะของตัวเอง
 * ตัวเลข: เวลาแพ็ครวม · เฉลี่ย/มัธยฐาน/ช้าสุด/เร็วสุด · Instant ทัน 2 ชม. + ส่งวันนี้ เทียบปกติ · ไม่มีบาร์โค้ดกดมือ · บรรจุภัณฑ์ที่ใช้ไป (UsageReport)
 * กดการ์ด = ดูรายการออเดอร์เบื้องหลัง → ปุ่ม "ดูคลิป" ไปแท็บคลิปพร้อมเลขออเดอร์ · รายการ "ควรตรวจ" พร้อมสาเหตุ
 */
import { useEffect, useMemo, useState } from "react";
import { packFetch } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { ErrorState, LoadingState } from "@/components/state-views";
import { BarLineChart } from "@/components/charts";
import { hoursText, perOrderText, pctChange, type PackSummary, type PackSummaryOrder } from "@/lib/packing-summary";
import { UsageReport } from "./packaging";

type Resp = {
  summary: PackSummary;
  prev: { count: number; done: number; totalSec: number; avgSec: number; instantPct: number | null; manualPct: number };
  filters: { packers: { id: string; name: string }[]; platforms: { code: string; name: string }[]; stations: string[] };
  me: { id: string | null; manager: boolean }; cap_min: number; truncated: boolean;
};
type RangeKey = "today" | "yesterday" | "7d" | "month" | "custom";
type Detail = "slow" | "instant" | "manual" | "review" | null;

const BKK = 7 * 3600_000;
/** เที่ยงคืนเวลาไทยของวันนี้ + offset วัน (ms UTC) */
const bkkMidnight = (offset = 0) => { const n = new Date(Date.now() + BKK); return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + offset) - BKK; };
const dayInput = (t: number) => new Date(t + BKK).toISOString().slice(0, 10);
const fromInput = (d: string) => Date.parse(`${d}T00:00:00+07:00`);

function rangeOf(k: RangeKey, custom: { from: string; to: string }): [number, number] {
  if (k === "today") return [bkkMidnight(0), bkkMidnight(1)];
  if (k === "yesterday") return [bkkMidnight(-1), bkkMidnight(0)];
  if (k === "7d") return [bkkMidnight(-6), bkkMidnight(1)];
  if (k === "month") { const n = new Date(Date.now() + BKK); return [Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1) - BKK, bkkMidnight(1)]; }
  const f = fromInput(custom.from), t = fromInput(custom.to);
  return Number.isFinite(f) && Number.isFinite(t) ? [Math.min(f, t), Math.max(f, t) + 86_400_000] : [bkkMidnight(-6), bkkMidnight(1)];
}

function Delta({ now, prev, lowerIsBetter = false }: { now: number; prev: number; lowerIsBetter?: boolean }) {
  const t = useT();
  const d = pctChange(now, prev);
  if (d == null || d === 0) return <span className="text-[11px] text-slate-400">{d === 0 ? t("เท่าช่วงก่อน", "Same as before") : t("ช่วงก่อนไม่มีข้อมูล", "No earlier data")}</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  return <span className={`text-[11px] ${good ? "text-emerald-700" : "text-red-600"}`}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}% {t("จากช่วงก่อน", "vs before")}</span>;
}

function StatCard({ label, value, sub, active, onClick }: { label: string; value: string; sub?: React.ReactNode; active?: boolean; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick} className={`flex flex-col gap-0.5 rounded-xl border p-3 text-left ${active ? "border-sky-400 bg-sky-50" : "border-slate-200 bg-white"} ${onClick ? "hover:border-slate-400" : ""}`}>
      <span className="text-xs text-slate-500">{label}</span>
      <span className="text-2xl font-bold tabular-nums text-slate-900">{value}</span>
      {sub && <span className="text-xs text-slate-500">{sub}</span>}
    </Tag>
  );
}

export function PackSummaryTab({ onOpenClip }: { onOpenClip: (orderNo: string) => void }) {
  const t = useT();
  const { lang } = useLang();
  const [range, setRange] = useState<RangeKey>("7d");
  const [custom, setCustom] = useState({ from: dayInput(bkkMidnight(-6)), to: dayInput(bkkMidnight(0)) });
  const [packer, setPacker] = useState("");
  const [platform, setPlatform] = useState("");
  const [station, setStation] = useState("");
  const [res, setRes] = useState<Resp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail>(null);
  const [reload, setReload] = useState(0);

  const [from, to] = useMemo(() => rangeOf(range, custom), [range, custom]);
  useEffect(() => {
    const qs = new URLSearchParams({ from: new Date(from).toISOString(), to: new Date(to).toISOString() });
    if (packer) qs.set("packer", packer);
    if (platform) qs.set("platform", platform);
    if (station) qs.set("station", station);
    let alive = true;
    setRes(null); setError(null);
    packFetch(`/api/packing/summary?${qs}`).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!alive) return;
      if (!r.ok) setError(j.error || t("โหลดสรุปไม่สำเร็จ", "Couldn't load summary")); else setRes(j as Resp);
    }).catch(() => { if (alive) setError(t("เน็ตหลุด — โหลดไม่ได้", "Connection lost — couldn't load")); });
    return () => { alive = false; };
  }, [from, to, packer, platform, station, reload, t]);

  const s = res?.summary;
  const chips: [RangeKey, string][] = [["today", t("วันนี้", "Today")], ["yesterday", t("เมื่อวาน", "Yesterday")], ["7d", t("7 วัน", "7 days")], ["month", t("เดือนนี้", "This month")], ["custom", t("เลือกเอง", "Custom")]];
  const toggle = (d: Detail) => setDetail((x) => (x === d ? null : d));

  const detailRows: PackSummaryOrder[] = !s ? [] : detail === "instant" ? s.instant.late : detail === "manual" ? s.manual.orders : detail === "review" ? s.review
    : detail === "slow" ? [s.slowest, s.fastest].filter((x): x is PackSummaryOrder => !!x) : [];

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
        <div className="flex flex-wrap gap-1">
          {chips.map(([k, l]) => <button key={k} type="button" onClick={() => setRange(k)} className={`rounded-full px-2.5 py-1 text-xs ${range === k ? "bg-sky-100 font-medium text-sky-800" : "bg-slate-100 text-slate-600"}`}>{l}</button>)}
        </div>
        {range === "custom" && (
          <span className="flex items-center gap-1 text-xs">
            <input type="date" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="rounded-md border border-slate-300 px-1.5 py-0.5" />
            {t("ถึง", "to")} <input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="rounded-md border border-slate-300 px-1.5 py-0.5" />
          </span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-xs">
          {res?.me.manager && (
            <select value={packer} onChange={(e) => setPacker(e.target.value)} className="rounded-md border border-slate-200 px-1.5 py-1" aria-label={t("คนแพ็ค", "Packer")}>
              <option value="">{t("ทุกคน", "Everyone")}</option>{res.filters.packers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="rounded-md border border-slate-200 px-1.5 py-1" aria-label={t("ร้าน", "Shop")}>
            <option value="">{t("ทุกร้าน", "All shops")}</option>{(res?.filters.platforms ?? []).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
          <select value={station} onChange={(e) => setStation(e.target.value)} className="rounded-md border border-slate-200 px-1.5 py-1" aria-label={t("โต๊ะ", "Station")}>
            <option value="">{t("ทุกโต๊ะ", "All stations")}</option>{(res?.filters.stations ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </span>
      </div>
      {res && !res.me.manager && <p className="-mt-1 text-xs text-slate-500">{t("แสดงเฉพาะงานของคุณ (หัวหน้าเห็นรายคน)", "Showing only your work (managers see each person)")}</p>}

      {error ? <ErrorState title={t("โหลดสรุปไม่ได้", "Couldn't load summary")} hint={error} onRetry={() => setReload((n) => n + 1)} />
        : !res || !s ? <LoadingState label={t("กำลังรวมตัวเลข…", "Adding up numbers…")} />
        : s.count === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            <Icon name="chart" className="text-3xl text-slate-300" />
            <p className="mt-1 font-medium text-slate-700">{t("ยังไม่มีออเดอร์ที่แพ็คเสร็จในช่วงนี้", "No packed orders in this period yet")}</p>
            <p>{t("ตัวเลขจะขึ้นเองเมื่อทีมแพ็คผ่านหน้าสถานีแพ็ค (ยิงใบปะหน้า → แพ็คเสร็จ)", "Numbers appear once the team packs at the packing station (scan label → done)")}</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <StatCard label={t("เวลาแพ็ครวม", "Total packing time")} value={hoursText(s.totalSec, lang)} sub={<>{s.done.toLocaleString()} {t("ใบ", "orders")} · <Delta now={s.totalSec} prev={res.prev.totalSec} /></>} />
              <StatCard label={t("เฉลี่ยต่อออเดอร์", "Average per order")} value={perOrderText(s.avgSec, lang)} active={detail === "slow"} onClick={() => toggle("slow")}
                sub={<>{t("กลาง", "Median")} {perOrderText(s.medianSec, lang)} · {t("ช้าสุด", "Slowest")} {s.slowest ? perOrderText(s.slowest.duration_sec, lang) : "-"} · <Delta now={s.avgSec} prev={res.prev.avgSec} lowerIsBetter /></>} />
              <StatCard label={t("Instant แพ็คทัน 2 ชม.", "Instant packed within 2 h")} value={s.instant.onTimePct == null ? "-" : `${s.instant.onTimePct}%`} active={detail === "instant"} onClick={() => toggle("instant")}
                sub={s.instant.count ? `${s.instant.count} ${t("ใบ", "orders")} · ${t("เฉลี่ย", "avg")} ${perOrderText(s.instant.avgSec, lang)} · ${t("ไม่ทัน", "late")} ${s.instant.late.length}` : t("ช่วงนี้ไม่มี Instant", "No Instant orders in this period")} />
              <StatCard label={t("ไม่มีบาร์โค้ด ต้องกดมือ", "No barcode, ticked by hand")} value={`${s.manual.count.toLocaleString()} ${t("ใบ", "orders")}`} active={detail === "manual"} onClick={() => toggle("manual")}
                sub={`${s.manual.pct}% ${t("ของทั้งหมด · กดดูรายการ", "of all · tap to see list")}`} />
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              {([[t("Instant (2 ชม.)", "Instant (2 h)"), s.instant], [t("ส่งวันนี้", "Ship today"), s.shipToday], [t("ออเดอร์ปกติ", "Normal orders"), s.normal]] as const).map(([l, g]) => (
                <div key={l} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span className="text-slate-600">{l} <span className="text-xs text-slate-400">{g.count.toLocaleString()} {t("ใบ", "orders")}</span></span>
                  <b className="tabular-nums">{g.count ? perOrderText(g.avgSec, lang) : "-"}<span className="text-xs font-normal text-slate-400"> {t("/ใบ", "/order")}</span></b>
                </div>
              ))}
            </div>

            {detail && (
              <div className="rounded-xl border border-sky-200 bg-white p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-semibold text-slate-800">{detail === "slow" ? t("ช้าสุด / เร็วสุด", "Slowest / fastest") : detail === "instant" ? t("Instant ที่แพ็คไม่ทัน 2 ชม.", "Instant not packed within 2 h") : detail === "manual" ? t("ออเดอร์ที่ต้องกดมือ", "Orders ticked by hand") : t("ควรตรวจ", "To check")}</p>
                  <button type="button" onClick={() => setDetail(null)} className="text-xs text-slate-500">{t("ปิด", "Close")}</button>
                </div>
                {detail === "manual" && s.manual.topCodes.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1 text-xs">
                    <span className="text-slate-500">{t("สินค้าที่กดมือบ่อย:", "Often ticked by hand:")}</span>
                    {s.manual.topCodes.map((c) => <span key={c.code} className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">{c.code} ×{c.count}</span>)}
                    <span className="ml-2 text-slate-500">{t("ร้าน:", "Shops:")}</span>
                    {s.manual.topPlatforms.map((p) => <span key={p.name} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{p.name} {p.count}</span>)}
                  </div>
                )}
                <OrderList rows={detailRows} onOpenClip={onOpenClip} />
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="mb-1 font-semibold text-slate-800">{t("รายวัน", "Daily")}</p>
              <BarLineChart labels={s.daily.map((d) => `${Number(d.day.slice(8))}/${Number(d.day.slice(5, 7))}`)} height={190}
                bars={{ label: t("ชั่วโมงแพ็ครวม", "Total packing hours"), color: "#7dd3fc", values: s.daily.map((d) => Math.round((d.totalSec / 3600) * 10) / 10) }}
                lines={[{ label: t("นาทีต่อออเดอร์", "Minutes per order"), color: "#f97316", values: s.daily.map((d) => Math.round((d.avgSec / 60) * 10) / 10) }]}
                format={(v) => (Math.round(v * 10) / 10).toString()} ariaLabel={t("ชั่วโมงแพ็ครวมและนาทีต่อออเดอร์รายวัน", "Daily packing hours and minutes per order")} />
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="mb-1 font-semibold text-slate-800">{res.me.manager ? t("รายคน", "By person") : t("ของฉัน", "Mine")}</p>
                <div className="divide-y divide-slate-100 text-sm">
                  {s.packers.map((p) => (
                    <div key={p.id ?? p.name} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="min-w-0 truncate">{p.name} <span className="text-xs text-slate-400">{p.count.toLocaleString()} {t("ใบ", "orders")}</span></span>
                      <span className="shrink-0 text-xs text-slate-600 tabular-nums">{hoursText(p.totalSec, lang)} · {perOrderText(p.avgSec, lang)}{t("/ใบ", "/order")}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-1 flex items-center justify-between">
                  <p className="font-semibold text-slate-800">{t("ควรตรวจ", "To check")} <span className="text-sm font-normal text-slate-500">({s.review.length})</span></p>
                  <span className="text-[11px] text-slate-400">{t("เพดาน", "Cap")} {res.cap_min} {t("นาที/ใบ", "min/order")}</span>
                </div>
                {s.review.length ? <OrderList rows={s.review.slice(0, 8)} onOpenClip={onOpenClip} /> : <p className="py-3 text-center text-sm text-slate-400">{t("ไม่มีออเดอร์ผิดปกติ", "No unusual orders")}</p>}
                {s.review.length > 8 && <button type="button" onClick={() => setDetail("review")} className="mt-1 text-xs text-sky-700 underline">{t("ดูทั้งหมด", "See all")} {s.review.length} {t("ใบ", "orders")}</button>}
              </div>
            </div>
            {res.truncated && <p className="text-xs text-amber-700">{t("ข้อมูลช่วงนี้เยอะมาก นับแค่ 6,000 ใบแรก — เลือกช่วงสั้นลงเพื่อดูครบ", "Too much data — only the first 6,000 orders counted. Pick a shorter period to see all")}</p>}
          </>
        )}

      <UsageReport />
    </div>
  );
}

function OrderList({ rows, onOpenClip }: { rows: PackSummaryOrder[]; onOpenClip: (orderNo: string) => void }) {
  const t = useT();
  const { lang } = useLang();
  if (!rows.length) return <p className="py-3 text-center text-sm text-slate-400">{t("ไม่มีรายการ", "Nothing here")}</p>;
  return (
    <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-auto text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-2 py-1.5">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-slate-900">{r.order_no ?? "-"} <span className="text-xs font-normal text-slate-500">{[r.platform, r.packer_name, r.station].filter(Boolean).join(" · ")}</span></p>
            <p className="truncate text-xs text-slate-500">{perOrderText(r.duration_sec, lang)}{r.reason ? ` · ${r.reason}` : ""}</p>
          </div>
          {r.order_no && r.has_clip && <button type="button" onClick={() => onOpenClip(r.order_no!)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs"><Icon name="video" /> {t("ดูคลิป", "View clip")}</button>}
        </li>
      ))}
    </ul>
  );
}
