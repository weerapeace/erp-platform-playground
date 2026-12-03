"use client";
// พอร์ทัลลูกค้า — หน้าส่วน "สถานะงาน" · หลังบ้าน lib/customer-portal/status-server.ts · คู่มือ docs/customer-portal-status.md
// เจ้าของเลือก 2026-12-03 (widget 3 รอบ): ชิปกรอง 5 ตัวพร้อมจำนวน · ค้นหา · การ์ด/ตาราง/ปฏิทิน (จำแบบที่เลือก) · จับกลุ่มตามเดือนนัดส่ง
//   ปฏิทินซ่อนของที่ส่งครบแล้วเป็นค่าเริ่มต้น (กดชิป "ส่งแล้ว" เพื่อดู) · อ่านอย่างเดียว ไม่มีราคา
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useViewPref } from "@/lib/use-view-pref";
import {
  STATUS_BUCKETS, STATUS_BUCKET_LABEL, countBuckets, groupByDueMonth, matchSearch,
  type PortalStatusData, type StatusFilter,
} from "@/lib/customer-portal/status-rules";
import { Box } from "../liff-parts";
import { ComingSoon } from "./coming-soon";
import { StatusCalendar, StatusCards, StatusTable } from "./status-views";
import { isNotReady, type PortalSectionProps } from "./types";

const VIEWS = ["card", "table", "calendar"] as const;
type View = (typeof VIEWS)[number];
const VIEW_META: Record<View, { icon: string; label: string }> = {
  card: { icon: "grid-view", label: "การ์ด" }, table: { icon: "table-view", label: "ตาราง" }, calendar: { icon: "calendar", label: "ปฏิทิน" },
};
const FILTERS: StatusFilter[] = ["all", ...STATUS_BUCKETS];

export function StatusSection({ data }: PortalSectionProps) {
  const { view, setView, saveDefault } = useViewPref<View>("portal_status_view", VIEWS, "card");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [q, setQ] = useState("");
  const [byMonth, setByMonth] = useState(true);

  const d = data as PortalStatusData | null;
  const all = useMemo(() => (d && Array.isArray(d.lines) ? d.lines : []), [d]);
  const searched = useMemo(() => all.filter((l) => matchSearch(l, q)), [all, q]);
  const counts = useMemo(() => countBuckets(searched), [searched]);
  const shown = useMemo(() => searched.filter((l) => (filter === "all"
    ? view !== "calendar" || l.bucket !== "shipped"        // ปฏิทิน: ซ่อนที่ส่งครบแล้วเป็นค่าเริ่มต้น
    : l.bucket === filter)), [searched, filter, view]);

  if (isNotReady(data)) return <ComingSoon icon="truck" label="สถานะงาน" />;
  if (all.length === 0) return <Box tone="muted" title="ยังไม่มีงานในระบบ" body="ถ้าสั่งงานไปแล้วแต่ยังไม่ขึ้น พิมพ์ถามในแชตได้เลย" />;

  const pickView = (v: View) => { setView(v); void saveDefault(v); };
  const body = (lines: typeof shown) => view === "table" ? <StatusTable lines={lines} /> : <StatusCards lines={lines} />;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <label className="flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-400">
          <Icon name="search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเลขใบ / PO / สินค้า" className="min-w-0 flex-1 bg-transparent text-slate-800 outline-none placeholder:text-slate-400" />
          {q && <button type="button" onClick={() => setQ("")} aria-label="ล้างคำค้น" className="px-1 text-slate-400">✕</button>}
        </label>
        <div className="flex shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {VIEWS.map((v) => (
            <button key={v} type="button" onClick={() => pickView(v)} aria-label={VIEW_META[v].label} title={VIEW_META[v].label}
              className={`flex h-9 w-9 items-center justify-center ${view === v ? "bg-emerald-50 text-emerald-700" : "text-slate-500"}`}>
              <Icon name={VIEW_META[v].icon} />
            </button>
          ))}
        </div>
      </div>

      <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {FILTERS.map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)}
            className={`h-8 shrink-0 rounded-full border px-3 text-[13px] ${filter === f ? "border-emerald-600 bg-emerald-50 font-semibold text-emerald-700" : "border-slate-200 bg-white text-slate-600"}`}>
            {f === "all" ? "ทั้งหมด" : STATUS_BUCKET_LABEL[f]} {counts[f]}
          </button>
        ))}
      </div>

      {view !== "calendar" && (
        <div className="flex justify-end">
          <button type="button" onClick={() => setByMonth((v) => !v)}
            className={`flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs ${byMonth ? "border-emerald-600 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-500"}`}>
            <Icon name="calendar" /> ตามเดือนนัดส่ง
          </button>
        </div>
      )}

      {view === "calendar" ? (
        <StatusCalendar lines={shown} today={d?.today ?? new Date().toISOString().slice(0, 10)} />
      ) : shown.length === 0 ? (
        <Box tone="muted" title="ไม่มีงานในกลุ่มนี้" body={q ? "ลองเปลี่ยนคำค้น หรือกด ทั้งหมด" : "ลองเลือกกลุ่มอื่น"} />
      ) : byMonth ? (
        groupByDueMonth(shown).map((g) => (
          <section key={g.key} className="space-y-1.5">
            <div className="flex items-center justify-between px-1 pt-1 text-xs font-semibold text-slate-500">
              <span>{g.label}</span><span className="font-normal">{g.items.length} รายการ</span>
            </div>
            {body(g.items)}
          </section>
        ))
      ) : body(shown)}

      <p className="pt-1 text-center text-[11px] text-slate-400">สถานะอัปเดตจากโรงงานทุกครั้งที่เปิดหน้านี้ · &ldquo;~&rdquo; = วันโดยประมาณ · สงสัยอะไรพิมพ์ถามในแชตได้เลย</p>
    </div>
  );
}
