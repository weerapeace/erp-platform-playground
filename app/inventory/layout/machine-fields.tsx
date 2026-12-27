"use client";

/** 🪡 เก้าอี้ของเครื่องจักร (2026-12-26) — ปุ่มเลือกชุดเดียว ใช้ทั้งแถบตอนถือของ · แผงแก้ · Workflow (ใช้ Choice กลาง) */
import { Choice } from "@/components/choice";
import { StepInput } from "@/components/step-input";
import { useT } from "@/components/i18n";
import type { SeatKind } from "@/lib/warehouse-catalog";
import { ROW_MAX, ROWS_MAX, type RowSpec } from "@/lib/warehouse-machines";

export function SeatChoice({ value, onChange, disabled, label, note }: { value: SeatKind | null; onChange: (v: SeatKind) => void; disabled?: boolean; label?: string; note?: string }) {
  return (
    <Choice use="one" fill={!!label} collapseAtMobile={false} disabled={disabled} label={label} note={note} value={value ?? "none"} onChange={onChange}
      options={[{ key: "back", label: "มีพนักพิง", label_en: "Chair", icon: "i:armchair" }, { key: "round", label: "เก้าอี้กลม", label_en: "Stool" }, { key: "plastic", label: "พลาสติก", label_en: "Plastic" }, { key: "none", label: "ยืนทำ", label_en: "Stand", icon: "i:user" }]} />
  );
}

/** ตอนถือเครื่องจักร: เก้าอี้ + วางกี่ตัวกี่แถว */
export function HeldMachineBar({ seat, row, onSeat, onRow }: { seat: SeatKind | null; row: RowSpec; onSeat: (v: SeatKind) => void; onRow: (r: RowSpec) => void }) {
  const t = useT();
  return (
    <div className="flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
      <SeatChoice value={seat} onChange={onSeat} />
      <span className="inline-flex items-center gap-1.5">{t("แถวละ", "Per row")}<StepInput integer className="h-8 w-24" min={1} max={ROW_MAX} value={row.n} ariaLabel={t("แถวละกี่ตัว", "Machines per row")} onChange={(v) => onRow({ ...row, n: Math.min(ROW_MAX, Math.max(1, v ?? 1)) })} /></span>
      <span className="inline-flex items-center gap-1.5">{t("จำนวนแถว", "Rows")}<StepInput integer className="h-8 w-24" min={1} max={ROWS_MAX} value={row.rows} ariaLabel={t("จำนวนแถว", "Rows")} onChange={(v) => onRow({ ...row, rows: Math.min(ROWS_MAX, Math.max(1, v ?? 1)) })} /></span>
    </div>
  );
}
