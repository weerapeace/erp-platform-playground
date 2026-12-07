"use client";
/**
 * Vector Editor — ตั้งค่าการอ่าน DXF: หน่วย (ไฟล์ไม่บอกหน่วย = ต้องเลือก) + ระยะ "เส้นไม่เชื่อม"
 *   โชว์ขนาดจริงที่จะได้ของแต่ละหน่วย + ป้าย "ขนาดสมเหตุสมผล" (5 มม. – 3 ม.) ให้เลือกง่าย
 *   กดใช้ = แปลงไฟล์ใหม่ในเครื่อง (ไม่โหลดซ้ำ) · เปลี่ยนกลับได้ทุกเมื่อ (ไม่แตะไฟล์ต้นฉบับ)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useRef, useState } from "react";
import { BottomSheet, ERPModal } from "@/components/modal";
import { DXF_GAP_TOL_MM, DXF_UNIT_CHOICES, dxfSizeLooksRight, type DxfInfo } from "@/lib/vector-editor/import";

const fmtMm = (mm: number) => (mm >= 1000 ? `${(mm / 1000).toFixed(2)} ม.` : mm >= 100 ? `${(mm / 10).toFixed(1)} ซม.` : `${mm.toFixed(1)} มม.`);
const TOLS = [0.05, 0.1, 0.5, 1];

export function DxfUnitModal({ open, onClose, phone, info, onApply }: {
  open: boolean; onClose: () => void; phone: boolean; info: DxfInfo;
  onApply: (unitMm: number, gapTolMm: number) => void;
}) {
  const [unit, setUnit] = useState(info.unitMm);
  const [tol, setTol] = useState(info.gapTolMm || DXF_GAP_TOL_MM);
  const opened = useRef(false);
  if (open && !opened.current) { opened.current = true; setUnit(info.unitMm); setTol(info.gapTolMm || DXF_GAP_TOL_MM); }
  if (!open && opened.current) opened.current = false;
  const changed = unit !== info.unitMm || tol !== info.gapTolMm;

  const body = (
    <div className="space-y-4">
      <section>
        <h4 className="mb-1 text-[13px] font-medium text-slate-700">หน่วยของไฟล์</h4>
        <p className="mb-2 text-[12px] text-slate-500">
          {info.fileUnitMm == null ? "ไฟล์นี้ไม่ได้บอกหน่วย — เลือกหน่วยที่ทำให้ขนาดตรงกับงานจริง" : `หัวไฟล์บอกว่าเป็น ${DXF_UNIT_CHOICES.find((c) => c.mm === info.fileUnitMm)?.label ?? `${info.fileUnitMm} มม./หน่วย`} — เปลี่ยนได้ถ้าขนาดดูผิด`}
        </p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {DXF_UNIT_CHOICES.map((c) => {
            const w = info.fileW * c.mm, h = info.fileH * c.mm;
            const ok = dxfSizeLooksRight(w, h);
            const on = unit === c.mm;
            return (
              <button key={c.mm} type="button" onClick={() => setUnit(c.mm)} aria-pressed={on}
                className={`rounded-lg border px-3 py-2 text-left ${on ? "border-blue-400 bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-medium text-slate-800">{c.label}</span>
                  {ok && <span className="rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700">ขนาดสมเหตุสมผล</span>}
                  {info.fileUnitMm === c.mm && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-600">ตามหัวไฟล์</span>}
                </div>
                <div className="text-[12px] tabular-nums text-slate-500">ได้ขนาด {fmtMm(w)} × {fmtMm(h)}</div>
              </button>
            );
          })}
        </div>
      </section>
      <section>
        <h4 className="mb-1 text-[13px] font-medium text-slate-700">นับว่า "เส้นไม่เชื่อม" เมื่อปลายเส้นห่างกันไม่เกิน</h4>
        <div className="flex flex-wrap gap-1.5">
          {TOLS.map((v) => (
            <button key={v} type="button" onClick={() => setTol(v)} aria-pressed={tol === v}
              className={`h-8 rounded-lg border px-3 text-[13px] ${tol === v ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>
              {v} มม.{v === DXF_GAP_TOL_MM ? " (แนะนำ)" : ""}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-slate-500">ตอนนี้แค่นับและไฮไลต์ให้เห็น — เครื่องมือเชื่อมเส้นอัตโนมัติจะมาในเซสชันวาดเส้น</p>
      </section>
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-3 text-[13px] text-slate-700 hover:bg-slate-50">ยกเลิก</button>
        <button type="button" disabled={!changed} onClick={() => { onApply(unit, tol); onClose(); }}
          className="h-9 rounded-lg bg-blue-600 px-4 text-[13px] text-white hover:bg-blue-700 disabled:opacity-40">ใช้ค่านี้</button>
      </div>
    </div>
  );
  return phone
    ? <BottomSheet open={open} onClose={onClose} title="ตั้งค่าไฟล์ DXF">{body}</BottomSheet>
    : <ERPModal open={open} onClose={onClose} title="ตั้งค่าไฟล์ DXF" size="md" defaultExpanded={false} storageKey="vector-dxf-unit">{body}</ERPModal>;
}
