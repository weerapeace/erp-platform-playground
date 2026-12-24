"use client";

import { useT } from "@/components/i18n";
/** แถวเลือกสี: ปุ่ม "สีเดิม/ตามผม" (ถ้ามี) + สีสำเร็จรูป + เลือกสีเอง */
export function ColorRow({ label, value, swatches, onPick, orig }: {
  label: string; value: string; swatches: readonly string[]; onPick: (v: string) => void;
  orig?: { label: string; title: string; color: string; on: boolean; onClick: () => void };
}) {
  const t = useT();
  const custom = !!value && !swatches.includes(value) && !orig?.on;
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium text-slate-600">{label}</div>
      <div className="flex flex-wrap items-center gap-2">
        {orig && (
          <button type="button" onClick={orig.onClick} aria-pressed={orig.on} title={orig.title}
            className={`h-8 rounded-full border-2 border-white px-3 text-[11px] text-white shadow-[0_0_0_1px_#e2e8f0] ${orig.on ? "ring-2 ring-blue-500" : ""}`}
            style={{ background: orig.color, textShadow: "0 0 2px #0008" }}>{orig.label}</button>
        )}
        {swatches.map((h) => (
          <button key={h} type="button" onClick={() => onPick(h)} aria-label={h} aria-pressed={value === h && !orig?.on}
            className={`h-8 w-8 rounded-full border-2 border-white shadow-[0_0_0_1px_#e2e8f0] ${value === h && !orig?.on ? "ring-2 ring-blue-500" : ""}`}
            style={{ background: h }} />
        ))}
        <label title={t("เลือกสีเอง", "Custom color")}
          className={`relative h-8 w-8 cursor-pointer overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#e2e8f0] ${custom ? "ring-2 ring-blue-500" : ""}`}
          style={{ background: custom ? value : "conic-gradient(#f66,#fc6,#6c6,#6cf,#96f,#f6c,#f66)" }}>
          <input type="color" value={value || "#888888"} onChange={(e) => onPick(e.target.value)} className="absolute -inset-2 h-12 w-12 cursor-pointer opacity-0" />
        </label>
      </div>
    </div>
  );
}
