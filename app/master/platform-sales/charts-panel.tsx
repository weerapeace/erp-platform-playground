"use client";

// 📊 แผงกราฟของหน้าสินค้าที่ขายได้ (ข้อ 2.5) — ใช้กราฟกลาง components/charts
//   รายเดือน: เส้นเดือนนี้ vs เดือนก่อน (วันต่อวัน) · แท่งซ้อนรายวันแยกช่องทาง (กดแท่ง = เปิดวันนั้น · กดช่องทาง = กรองตาราง)
//   ทุกโหมด: 10 อันดับขายดี (กด = กรองตารางเหลือตัวนั้น) · โดนัทสัดส่วนช่องทาง · โดนัทจับคู่แล้ว vs ยังไม่จับคู่ (กด = กรอง)
import { useMemo } from "react";
import { DonutChart, HBarChart, LineCompareChart, StackedBarChart } from "@/components/charts";
import { platformColor } from "@/components/platform-icon";
import type { Report } from "./types";
import type { RowFilter } from "./products-section";

const baht = (n: number) => `฿${Math.round(n || 0).toLocaleString("th-TH")}`;
const dd = (d: string) => String(Number(d.slice(8, 10)));

export function ChartsPanel({ rep, mode, playKey, filter, onFilter, onOpenDay }: {
  rep: Report; mode: "month" | "day"; playKey: string; filter: RowFilter; onFilter: (f: RowFilter) => void; onOpenDay?: (date: string) => void;
}) {
  const series = useMemo(() => rep.by_platform.map((p) => ({ key: p.code, label: p.name, color: platformColor(p.code) })), [rep.by_platform]);

  const line = useMemo(() => {
    if (mode !== "month") return [];
    const prev = new Map(rep.prev_daily.map((d) => [dd(d.date), d.amount]));
    const cur = new Map(rep.daily.map((d) => [dd(d.date), d.amount]));
    const [y, m] = rep.month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const todayDay = rep.today.slice(0, 7) === rep.month ? Number(rep.today.slice(8, 10)) : last;
    return Array.from({ length: last }, (_, i) => {
      const k = String(i + 1);
      return { key: k, label: k, cur: i + 1 <= todayDay ? cur.get(k) ?? 0 : null, prev: prev.get(k) ?? (rep.prev_daily.length ? 0 : null) };
    });
  }, [mode, rep]);

  const stack = useMemo(() => rep.daily.map((d) => ({ key: d.date, label: dd(d.date), values: d.by_platform ?? {} })), [rep.daily]);
  const top10 = useMemo(() => [...rep.rows].sort((a, b) => b.amt - a.amt).slice(0, 10)
    .map((r) => ({ key: r.key, label: r.code ? `${r.code}${r.color ? ` ${r.color}` : ""}` : r.title, value: r.amt, hint: `${r.title} · ${r.qty.toLocaleString("th-TH")} ชิ้น` })), [rep.rows]);
  const s = rep.summary;
  const matchedAmt = Math.max(0, s.amount - s.unmatched_amount);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {mode === "month" && (
        <section className="lg:col-span-2">
          <h3 className="mb-1 text-xs font-semibold text-slate-600">ยอดขายรายวัน — {rep.compare ? `เทียบ${rep.compare.label}` : "เดือนนี้"}</h3>
          <LineCompareChart data={line} curLabel="เดือนนี้" prevLabel="เดือนก่อน" format={baht} playKey={playKey} />
        </section>
      )}
      {mode === "month" && series.length > 0 && (
        <section className="lg:col-span-2">
          <h3 className="mb-1 text-xs font-semibold text-slate-600">ยอดรายวันแยกช่องทาง <span className="font-normal text-slate-400">— กดแท่งเพื่อดูวันนั้น · กดชื่อช่องทางเพื่อกรองตาราง</span></h3>
          <StackedBarChart data={stack} series={series} format={baht} playKey={playKey} onPick={onOpenDay}
            activeSeries={filter.platform ?? null} onPickSeries={(k) => onFilter(filter.platform === k ? { ...filter, platform: undefined } : { ...filter, platform: k })} />
        </section>
      )}
      <section>
        <h3 className="mb-1 text-xs font-semibold text-slate-600">10 อันดับขายดี (฿) <span className="font-normal text-slate-400">— กดเพื่อกรองตาราง</span></h3>
        <HBarChart data={top10} format={baht} playKey={playKey} activeKey={filter.key ?? null}
          onPick={(k) => onFilter(filter.key === k ? { ...filter, key: undefined } : { ...filter, key: k })} />
      </section>
      <section className="space-y-4">
        <div>
          <h3 className="mb-1 text-xs font-semibold text-slate-600">สัดส่วนช่องทาง (฿)</h3>
          <DonutChart playKey={playKey} format={baht} data={rep.by_platform.map((p) => ({ key: p.code, label: p.name, value: p.amount, color: platformColor(p.code) }))}
            activeKey={filter.platform ?? null} onPick={(k) => onFilter(filter.platform === k ? { ...filter, platform: undefined } : { ...filter, platform: k })}
            center={<><span className="font-semibold text-slate-800">{rep.by_platform.length}</span><span className="text-slate-500">ช่องทาง</span></>} />
        </div>
        <div>
          <h3 className="mb-1 text-xs font-semibold text-slate-600">จับคู่ SKU แล้ว vs ยังไม่จับคู่ (฿)</h3>
          <DonutChart playKey={playKey} format={baht} size={120}
            data={[{ key: "matched", label: "จับคู่แล้ว", value: matchedAmt, color: "#10b981" }, { key: "none", label: "ยังไม่จับคู่", value: s.unmatched_amount, color: "#f59e0b" }]}
            activeKey={filter.match ?? null} onPick={(k) => { const m = k as "matched" | "none"; onFilter(filter.match === m ? { ...filter, match: undefined } : { ...filter, match: m }); }}
            center={<><span className="font-semibold text-slate-800">{s.amount ? Math.round((matchedAmt / s.amount) * 100) : 0}%</span><span className="text-slate-500">จับคู่แล้ว</span></>} />
        </div>
      </section>
    </div>
  );
}
