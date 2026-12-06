"use client";
/**
 * 🧵 ไฟล์ปัก — เช็กจุดที่ถมไม่แน่น (ชุด T · 2026-12-06)
 *   ใต้กระดานเมื่อเปิดมุมมอง "ความแน่น": คำอธิบายสี + รายการชิ้นโปร่ง/พอใช้ + รูโหว่ · กดชื่อ = เลือก+ซูม · ปุ่ม "ทำให้แน่นขึ้น" (หน้าเป็นคนแก้ · ย้อนกลับได้)
 *   ตัวเลขมาจาก densityReport (lib/embroidery-ready) — ด้ายยาวกี่ มม. ต่อพื้นที่ 1 ตร.มม. · ไฟล์ร้านแน่น ≈ 5
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { DENSE_LOW, DENSE_OK, guessPieceNames, pieceLabel, type densityReport, type DensityLevel } from "@/lib/embroidery-ready";
import type { BoxMm, EmbPlan } from "@/lib/embroidery";

export const DENSITY_COLOR: Record<DensityLevel, string> = { low: "#E24B4A", mid: "#EF9F27", ok: "#1D9E75" };
const TH: Record<DensityLevel, string> = { low: "โปร่ง", mid: "พอใช้", ok: "แน่น" };
const SHOW = 8;

export function DensityPanel({ plan, report, canEdit, onShow, onDense }: {
  plan: EmbPlan; report: ReturnType<typeof densityReport>; canEdit: boolean;
  /** เลือกชิ้น + ซูมไปกรอบ */ onShow: (ids: string[], box: BoxMm) => void;
  /** ทำให้ชิ้นเหล่านี้แน่นขึ้น (ไม่ส่ง = ไม่มีปุ่ม) */ onDense?: (ids: string[]) => void;
}) {
  const [more, setMore] = useState(false);
  const guessed = useMemo(() => guessPieceNames(plan), [plan]);
  const byId = useMemo(() => new Map(plan.pieces.map((p) => [p.id, p])), [plan]);
  const bad = report.pieces.filter((p) => p.level !== "ok").sort((a, b) => a.density - b.density);
  const count = (l: DensityLevel) => report.pieces.filter((p) => p.level === l).length;
  const list = more ? bad : bad.slice(0, SHOW);
  const row = "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs text-slate-700 hover:bg-slate-50";
  return (
    <div className="flex max-h-[40%] min-h-0 shrink-0 flex-col gap-1.5 overflow-y-auto text-[11px] text-slate-600">
      <div className="flex flex-wrap items-center gap-2">
        {(["low", "mid", "ok"] as const).map((l) => (
          <span key={l} className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm" style={{ background: DENSITY_COLOR[l], opacity: 0.85 }} />{TH[l]} ({count(l)})</span>
        ))}
        <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-dashed border-red-700" />รูโหว่ ({report.holes.length})</span>
        <span className="text-slate-400">โปร่ง &lt; {DENSE_LOW} · แน่น ≥ {DENSE_OK} มม.ด้าย/ตร.มม. (ร้าน ≈ 5)</span>
      </div>
      {bad.length + report.holes.length > 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-1">
          {list.map((d) => {
            const p = byId.get(d.id); if (!p) return null;
            return (
              <div key={d.id} className="flex items-center gap-1">
                <button type="button" onClick={() => onShow([d.id], p.box)} className={row}>
                  <span className="h-2.5 w-2.5 flex-shrink-0 rounded-sm" style={{ background: DENSITY_COLOR[d.level] }} />
                  <span className="min-w-0 flex-1 truncate">{pieceLabel(p, guessed)}</span>
                  <span className={`tabular-nums ${d.level === "low" ? "text-red-600" : "text-amber-700"}`}>{d.density}</span>
                </button>
                {canEdit && onDense && <button type="button" onClick={() => onDense([d.id])} className="flex-shrink-0 rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50" title="เพิ่มความแน่นชิ้นนี้">แน่นขึ้น</button>}
              </div>
            );
          })}
          {bad.length > SHOW && <button type="button" onClick={() => setMore((m) => !m)} className="w-full px-2 py-1 text-left text-[11px] text-indigo-600 hover:underline">{more ? "ย่อ" : `ดูอีก ${bad.length - SHOW} ชิ้น`}</button>}
          {report.holes.map((h) => {
            const p = byId.get(h.id);
            return (
              <button key={h.key} type="button" onClick={() => onShow([h.id], h.box)} className={row}>
                <span className="h-2.5 w-2.5 flex-shrink-0 rounded-sm border border-dashed border-red-700" />
                <span className="min-w-0 flex-1 truncate">รูโหว่ใน{p ? pieceLabel(p, guessed) : "ชิ้น"} {h.box.w.toFixed(1)}×{h.box.h.toFixed(1)} มม.</span>
              </button>
            );
          })}
          {canEdit && onDense && bad.length > 1 && (
            <button type="button" onClick={() => onDense(bad.map((d) => d.id))} className="mt-1 inline-flex h-8 w-full items-center justify-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 text-xs text-indigo-700 hover:bg-indigo-100">
              <Icon value="i:sparkles" size={13} /> ทำให้แน่นขึ้นทั้งหมด ({bad.length} ชิ้น)
            </button>
          )}
        </div>
      ) : <p className="text-emerald-700">ทุกชิ้นถมแน่นดีแล้ว ไม่มีรูโหว่</p>}
    </div>
  );
}
