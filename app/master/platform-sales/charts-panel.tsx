"use client";

// 📊 แผงกราฟของหน้าสินค้าที่ขายได้ (ข้อ 2.5) — ใช้กราฟกลาง components/charts (ตัวเดียวกับแดชบอร์ดช่องทางขาย · คู่มือ docs/charts.md)
//   รายเดือน: เส้นเดือนนี้ vs เดือนก่อน (วันต่อวัน) · แท่งซ้อนรายวันแยกช่องทาง (กดแท่ง = เปิดวันนั้น)
//   ทุกโหมด: 10 อันดับขายดี (กด = กรองตารางเหลือตัวนั้น) · โดนัทสัดส่วนช่องทาง (กด = กรอง) · โดนัทจับคู่แล้ว vs ยังไม่จับคู่ (กด = กรอง)
//   playKey เปลี่ยน (เปิดหน้า/เปลี่ยนตัวกรอง) = วาดใหม่พร้อมแอนิเมชันเข้า · รีเฟรชเบื้องหลังไม่วาดซ้ำ
import { useMemo } from "react";
import { DonutChart, HBarChart, LineCompareChart, StackedBarChart, type LineSeries } from "@/components/charts";
import { platformColor } from "@/components/platform-icon";
import { productThumb } from "@/lib/sold-products";
import type { Report } from "./types";
import type { RowFilter } from "./products-section";

const baht = (n: number) => `฿${Math.round(n || 0).toLocaleString("th-TH")}`;
const dd = (d: string) => String(Number(d.slice(8, 10)));

export function ChartsPanel({ rep, mode, playKey, filter, onFilter, onOpenDay }: {
  rep: Report; mode: "month" | "day"; playKey: string; filter: RowFilter; onFilter: (f: RowFilter) => void; onOpenDay?: (date: string) => void;
}) {
  const series = useMemo(() => rep.by_platform.map((p) => ({ key: p.code, label: p.name, color: platformColor(p.code) })), [rep.by_platform]);

  const line = useMemo<LineSeries[]>(() => {
    if (mode !== "month") return [];
    const prev = new Map(rep.prev_daily.map((d) => [dd(d.date), d.amount]));
    const cur = new Map(rep.daily.map((d) => [dd(d.date), d.amount]));
    const [y, m] = rep.month.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const todayDay = rep.today.slice(0, 7) === rep.month ? Number(rep.today.slice(8, 10)) : last;
    const days = Array.from({ length: last }, (_, i) => String(i + 1));
    const out: LineSeries[] = [{ label: "เดือนนี้", color: "#2563eb", points: days.filter((k) => Number(k) <= todayDay).map((k) => ({ x: k, y: cur.get(k) ?? 0 })) }];
    if (rep.prev_daily.length) out.push({ label: "เดือนก่อน", color: "#94a3b8", dashed: true, points: days.map((k) => ({ x: k, y: prev.get(k) ?? 0 })) });
    return out;
  }, [mode, rep]);

  const stackCats = useMemo(() => rep.daily.map((d) => ({ key: d.date, label: dd(d.date) })), [rep.daily]);
  const stackSeries = useMemo(() => series.map((s) => ({ ...s, values: rep.daily.map((d) => d.by_platform?.[s.key] ?? 0) })), [series, rep.daily]);
  const top10 = useMemo(() => [...rep.rows].sort((a, b) => b.amt - a.amt).slice(0, 10).map((r) => ({
    key: r.key, label: r.code ? `${r.code}${r.color ? ` ${r.color}` : ""}` : r.title, sub: r.code ? r.title : null,
    value: r.amt, hint: `${r.qty.toLocaleString("th-TH")} ชิ้น`, image: productThumb(r.image, 120),
  })), [rep.rows]);
  const s = rep.summary;
  const matchedAmt = Math.max(0, s.amount - s.unmatched_amount);
  const toggle = (patch: RowFilter) => {
    const k = Object.keys(patch)[0] as keyof RowFilter;
    onFilter(filter[k] === patch[k] ? { ...filter, [k]: undefined } : { ...filter, ...patch });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {mode === "month" && (
        <section className="lg:col-span-2">
          <h3 className="mb-1 text-xs font-semibold text-slate-600">ยอดขายรายวัน — {rep.compare ? `เทียบ${rep.compare.label}` : "เดือนนี้"}</h3>
          <LineCompareChart key={playKey} series={line} format={baht} xLabel={(x) => `วันที่ ${x}`} />
        </section>
      )}
      {mode === "month" && series.length > 0 && (
        <section className="lg:col-span-2">
          <h3 className="mb-1 text-xs font-semibold text-slate-600">ยอดรายวันแยกช่องทาง <span className="font-normal text-slate-400">— กดแท่งเพื่อดูวันนั้น</span></h3>
          <StackedBarChart key={playKey} categories={stackCats} series={stackSeries} format={baht} onBarClick={onOpenDay} />
        </section>
      )}
      <section>
        <h3 className="mb-1 text-xs font-semibold text-slate-600">10 อันดับขายดี (฿) <span className="font-normal text-slate-400">— กดเพื่อกรองตาราง</span></h3>
        <HBarChart key={playKey} rows={top10} format={baht} onRowClick={(k) => toggle({ key: k })} />
      </section>
      <section className="space-y-4">
        <div>
          <h3 className="mb-1 text-xs font-semibold text-slate-600">สัดส่วนช่องทาง (฿) <span className="font-normal text-slate-400">— กดเพื่อกรองตาราง</span></h3>
          <DonutChart key={playKey} format={baht} centerLabel="ช่องทาง" centerValue={String(rep.by_platform.length)}
            slices={rep.by_platform.map((p) => ({ key: p.code, label: p.name, value: p.amount, color: platformColor(p.code) }))}
            onSliceClick={(k) => toggle({ platform: k })} />
        </div>
        <div>
          <h3 className="mb-1 text-xs font-semibold text-slate-600">จับคู่ SKU แล้ว vs ยังไม่จับคู่ (฿) <span className="font-normal text-slate-400">— กดเพื่อกรองตาราง</span></h3>
          <DonutChart key={playKey} format={baht} size={120} centerLabel="จับคู่แล้ว" centerValue={`${s.amount ? Math.round((matchedAmt / s.amount) * 100) : 0}%`}
            slices={[{ key: "matched", label: "จับคู่แล้ว", value: matchedAmt, color: "#10b981" }, { key: "none", label: "ยังไม่จับคู่", value: s.unmatched_amount, color: "#f59e0b" }]}
            onSliceClick={(k) => toggle({ match: k as "matched" | "none" })} />
        </div>
      </section>
    </div>
  );
}
