"use client";

/**
 * 📊 แท็บ "สรุปการทำงาน" ในหน้าแพ็คสินค้า (สเปก 6 ธ.ค. ข้อ 6.2) — อ่านอย่างเดียว
 * ข้อมูล /api/packing/summary (คำนวณ lib/packing-summary) · สิทธิ์ตัดสินที่ API: หัวหน้าเห็นทุกคน · พนักงานเห็นเฉพาะของตัวเอง
 * ตัวเลข: เวลาแพ็ครวม · เฉลี่ย/มัธยฐาน/ช้าสุด/เร็วสุด · Instant ทัน 2 ชม. + ส่งวันนี้ เทียบปกติ · ไม่มีบาร์โค้ดกดมือ · บรรจุภัณฑ์ที่ใช้ไป (UsageReport)
 * กดการ์ด = ดูรายการออเดอร์เบื้องหลัง → ปุ่ม "ดูคลิป" ไปแท็บคลิปพร้อมเลขออเดอร์ · รายการ "ควรตรวจ" พร้อมสาเหตุ
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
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
  const d = pctChange(now, prev);
  if (d == null || d === 0) return <span className="text-[11px] text-slate-400">{d === 0 ? "เท่าช่วงก่อน" : "ช่วงก่อนไม่มีข้อมูล"}</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  return <span className={`text-[11px] ${good ? "text-emerald-700" : "text-red-600"}`}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}% จากช่วงก่อน</span>;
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
    apiFetch(`/api/packing/summary?${qs}`).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!alive) return;
      if (!r.ok) setError(j.error || "โหลดสรุปไม่สำเร็จ"); else setRes(j as Resp);
    }).catch(() => { if (alive) setError("เน็ตหลุด — โหลดไม่ได้"); });
    return () => { alive = false; };
  }, [from, to, packer, platform, station, reload]);

  const s = res?.summary;
  const chips: [RangeKey, string][] = [["today", "วันนี้"], ["yesterday", "เมื่อวาน"], ["7d", "7 วัน"], ["month", "เดือนนี้"], ["custom", "เลือกเอง"]];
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
            ถึง <input type="date" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="rounded-md border border-slate-300 px-1.5 py-0.5" />
          </span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-1.5 text-xs">
          {res?.me.manager && (
            <select value={packer} onChange={(e) => setPacker(e.target.value)} className="rounded-md border border-slate-200 px-1.5 py-1" aria-label="คนแพ็ค">
              <option value="">ทุกคน</option>{res.filters.packers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="rounded-md border border-slate-200 px-1.5 py-1" aria-label="ร้าน">
            <option value="">ทุกร้าน</option>{(res?.filters.platforms ?? []).map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
          </select>
          <select value={station} onChange={(e) => setStation(e.target.value)} className="rounded-md border border-slate-200 px-1.5 py-1" aria-label="โต๊ะ">
            <option value="">ทุกโต๊ะ</option>{(res?.filters.stations ?? []).map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </span>
      </div>
      {res && !res.me.manager && <p className="-mt-1 text-xs text-slate-500">แสดงเฉพาะงานของคุณ (หัวหน้าเห็นรายคน)</p>}

      {error ? <ErrorState title="โหลดสรุปไม่ได้" hint={error} onRetry={() => setReload((n) => n + 1)} />
        : !res || !s ? <LoadingState label="กำลังรวมตัวเลข…" />
        : s.count === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
            <Icon name="chart" className="text-3xl text-slate-300" />
            <p className="mt-1 font-medium text-slate-700">ยังไม่มีออเดอร์ที่แพ็คเสร็จในช่วงนี้</p>
            <p>ตัวเลขจะขึ้นเองเมื่อทีมแพ็คผ่านหน้าสถานีแพ็ค (ยิงใบปะหน้า → แพ็คเสร็จ)</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <StatCard label="เวลาแพ็ครวม" value={hoursText(s.totalSec)} sub={<>{s.done.toLocaleString()} ใบ · <Delta now={s.totalSec} prev={res.prev.totalSec} /></>} />
              <StatCard label="เฉลี่ยต่อออเดอร์" value={perOrderText(s.avgSec)} active={detail === "slow"} onClick={() => toggle("slow")}
                sub={<>กลาง {perOrderText(s.medianSec)} · ช้าสุด {s.slowest ? perOrderText(s.slowest.duration_sec) : "-"} · <Delta now={s.avgSec} prev={res.prev.avgSec} lowerIsBetter /></>} />
              <StatCard label="Instant แพ็คทัน 2 ชม." value={s.instant.onTimePct == null ? "-" : `${s.instant.onTimePct}%`} active={detail === "instant"} onClick={() => toggle("instant")}
                sub={s.instant.count ? `${s.instant.count} ใบ · เฉลี่ย ${perOrderText(s.instant.avgSec)} · ไม่ทัน ${s.instant.late.length}` : "ช่วงนี้ไม่มี Instant"} />
              <StatCard label="ไม่มีบาร์โค้ด ต้องกดมือ" value={`${s.manual.count.toLocaleString()} ใบ`} active={detail === "manual"} onClick={() => toggle("manual")}
                sub={`${s.manual.pct}% ของทั้งหมด · กดดูรายการ`} />
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              {([["Instant (2 ชม.)", s.instant], ["ส่งวันนี้", s.shipToday], ["ออเดอร์ปกติ", s.normal]] as const).map(([l, g]) => (
                <div key={l} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                  <span className="text-slate-600">{l} <span className="text-xs text-slate-400">{g.count.toLocaleString()} ใบ</span></span>
                  <b className="tabular-nums">{g.count ? perOrderText(g.avgSec) : "-"}<span className="text-xs font-normal text-slate-400"> /ใบ</span></b>
                </div>
              ))}
            </div>

            {detail && (
              <div className="rounded-xl border border-sky-200 bg-white p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-semibold text-slate-800">{detail === "slow" ? "ช้าสุด / เร็วสุด" : detail === "instant" ? "Instant ที่แพ็คไม่ทัน 2 ชม." : detail === "manual" ? "ออเดอร์ที่ต้องกดมือ" : "ควรตรวจ"}</p>
                  <button type="button" onClick={() => setDetail(null)} className="text-xs text-slate-500">ปิด</button>
                </div>
                {detail === "manual" && s.manual.topCodes.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1 text-xs">
                    <span className="text-slate-500">สินค้าที่กดมือบ่อย:</span>
                    {s.manual.topCodes.map((c) => <span key={c.code} className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800">{c.code} ×{c.count}</span>)}
                    <span className="ml-2 text-slate-500">ร้าน:</span>
                    {s.manual.topPlatforms.map((p) => <span key={p.name} className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{p.name} {p.count}</span>)}
                  </div>
                )}
                <OrderList rows={detailRows} onOpenClip={onOpenClip} />
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="mb-1 font-semibold text-slate-800">รายวัน</p>
              <BarLineChart labels={s.daily.map((d) => `${Number(d.day.slice(8))}/${Number(d.day.slice(5, 7))}`)} height={190}
                bars={{ label: "ชั่วโมงแพ็ครวม", color: "#7dd3fc", values: s.daily.map((d) => Math.round((d.totalSec / 3600) * 10) / 10) }}
                lines={[{ label: "นาทีต่อออเดอร์", color: "#f97316", values: s.daily.map((d) => Math.round((d.avgSec / 60) * 10) / 10) }]}
                format={(v) => (Math.round(v * 10) / 10).toString()} ariaLabel="ชั่วโมงแพ็ครวมและนาทีต่อออเดอร์รายวัน" />
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <p className="mb-1 font-semibold text-slate-800">{res.me.manager ? "รายคน" : "ของฉัน"}</p>
                <div className="divide-y divide-slate-100 text-sm">
                  {s.packers.map((p) => (
                    <div key={p.id ?? p.name} className="flex items-center justify-between gap-2 py-1.5">
                      <span className="min-w-0 truncate">{p.name} <span className="text-xs text-slate-400">{p.count.toLocaleString()} ใบ</span></span>
                      <span className="shrink-0 text-xs text-slate-600 tabular-nums">{hoursText(p.totalSec)} · {perOrderText(p.avgSec)}/ใบ</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-1 flex items-center justify-between">
                  <p className="font-semibold text-slate-800">ควรตรวจ <span className="text-sm font-normal text-slate-500">({s.review.length})</span></p>
                  <span className="text-[11px] text-slate-400">เพดาน {res.cap_min} นาที/ใบ</span>
                </div>
                {s.review.length ? <OrderList rows={s.review.slice(0, 8)} onOpenClip={onOpenClip} /> : <p className="py-3 text-center text-sm text-slate-400">ไม่มีออเดอร์ผิดปกติ</p>}
                {s.review.length > 8 && <button type="button" onClick={() => setDetail("review")} className="mt-1 text-xs text-sky-700 underline">ดูทั้งหมด {s.review.length} ใบ</button>}
              </div>
            </div>
            {res.truncated && <p className="text-xs text-amber-700">ข้อมูลช่วงนี้เยอะมาก นับแค่ 6,000 ใบแรก — เลือกช่วงสั้นลงเพื่อดูครบ</p>}
          </>
        )}

      <UsageReport />
    </div>
  );
}

function OrderList({ rows, onOpenClip }: { rows: PackSummaryOrder[]; onOpenClip: (orderNo: string) => void }) {
  if (!rows.length) return <p className="py-3 text-center text-sm text-slate-400">ไม่มีรายการ</p>;
  return (
    <ul className="max-h-[50vh] divide-y divide-slate-100 overflow-auto text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-2 py-1.5">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-slate-900">{r.order_no ?? "-"} <span className="text-xs font-normal text-slate-500">{[r.platform, r.packer_name, r.station].filter(Boolean).join(" · ")}</span></p>
            <p className="truncate text-xs text-slate-500">{perOrderText(r.duration_sec)}{r.reason ? ` · ${r.reason}` : ""}</p>
          </div>
          {r.order_no && r.has_clip && <button type="button" onClick={() => onOpenClip(r.order_no!)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs"><Icon name="video" /> ดูคลิป</button>}
        </li>
      ))}
    </ul>
  );
}
