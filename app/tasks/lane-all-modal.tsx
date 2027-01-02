"use client";
/**
 * ป๊อป "ดูทั้งหมด" ของช่องงานที่ย่อไว้ (เจ้าของเลือก 2027-01-02) — ช่องรอตรวจโชว์ 10 ใบ · คอลัมน์กำลังทำโชว์ 4 แถว · ที่เหลืออยู่ที่นี่
 * ค้นชื่องาน/เลขงาน/รหัสสินค้า · กรองแบรนด์ · เฉพาะเกินกำหนด · กดการ์ด = เปิดงานทับป๊อป (ปิดงานแล้วกลับมาที่เดิม)
 * ของกลาง: ERPModal · TaskCard · Choice · EmptyState ของบอร์ด · ใช้ที่ overview-kanban (การ์ด + WIP) + mobile-task-board
 */
import { useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { todayBangkok } from "@/lib/date";
import { isLate, matchClosed } from "@/lib/wip-board";
import { TaskCard } from "./task-card";
import type { CardExtra } from "./task-card";
import type { CreativeTask } from "./data";
import type { KanbanTheme } from "./overview-customizer";

const NONE = "__none__";
const EXTRA: CardExtra = { relDue: true, fill: true, imgW: 160, placeholder: false, statusPill: true };

export function LaneAllModal({ label, tasks, cfg, onOpen, onClose }: {
  label: string; tasks: CreativeTask[];
  /** หน้าตาการ์ด (ใช้ของช่องเล็กในบอร์ด) */
  cfg: KanbanTheme;
  onOpen: (id: string) => void; onClose: () => void;
}) {
  const t = useT();
  const today = todayBangkok();
  const [q, setQ] = useState("");
  const [brand, setBrand] = useState("");
  const [lateOnly, setLateOnly] = useState(false);
  const brands = useMemo(() => {
    const m = new Map<string, { label: string; n: number }>();
    for (const x of tasks) {
      const k = x.brand_id ?? NONE;
      const cur = m.get(k) ?? { label: x.brand_id ? (x.brand_label ?? "-") : t("ไม่ระบุแบรนด์", "No brand"), n: 0 };
      cur.n++; m.set(k, cur);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [tasks, t]);
  const lateN = tasks.filter((x) => isLate(x, today)).length;
  const shown = tasks.filter((x) => matchClosed(x, q) && (!brand || (x.brand_id ?? NONE) === brand) && (!lateOnly || isLate(x, today)));
  const filtered = !!q.trim() || !!brand || lateOnly;
  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="tasks-lane-all" title={`${label} (${tasks.length})`}
      description={t("กดการ์ดเพื่อเปิดงาน", "Click a card to open the task")}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-52">
          <Icon value="i:search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่องาน / เลขงาน / รหัสสินค้า", "Search title / no. / product code")}
            aria-label={t("ค้นหางาน", "Search tasks")} className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-violet-200" />
        </div>
        {brands.length > 1 && (
          <Choice use="one" value={brand} onChange={setBrand} collapseAt={4} collapseAtMobile={2}
            options={[{ key: "", label: "ทุกแบรนด์", label_en: "All brands" }, ...brands.map(([k, b]) => ({ key: k, label: b.label, count: b.n }))]} />
        )}
        {lateN > 0 && (
          <button type="button" onClick={() => setLateOnly((v) => !v)} aria-pressed={lateOnly}
            className={`h-9 whitespace-nowrap rounded-lg border px-3 text-sm ${lateOnly ? "border-orange-500 bg-orange-500 text-white" : "border-orange-200 text-orange-600 hover:bg-orange-50"}`}>
            {t("เกินกำหนด", "Overdue")} {lateN}
          </button>
        )}
      </div>
      {filtered && <p className="mb-2 text-xs text-slate-500" aria-live="polite">{t(`เจอ ${shown.length} งาน`, `${shown.length} tasks found`)}</p>}
      {shown.length === 0 ? <p className="py-12 text-center text-sm text-slate-400">{t("ไม่พบงาน ลองเปลี่ยนคำค้นหรือตัวกรอง", "No tasks found — try another search or filter")}</p> : (
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 230px), 1fr))" }}>
          {shown.map((x) => (
            <div key={x.id} role="button" tabIndex={0} onClick={() => onOpen(x.id)} className="h-full cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(x.id); } }}>
              <TaskCard task={x} cfg={cfg} extra={EXTRA} />
            </div>
          ))}
        </div>
      )}
    </ERPModal>
  );
}
