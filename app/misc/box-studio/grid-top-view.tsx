"use client";

/**
 * 📦 Box Studio — ผังช่องถาดช่องตาราง (มองจากบน): ลากเส้นแผ่นกั้นเพื่อปรับความกว้างช่อง (ปล่อยแล้วบันทึกเป็น 1 ขั้นย้อนกลับ)
 *   แผ่นแนวยาว (หน้า→หลัง) = เส้นตั้ง ลากซ้าย-ขวา · แผ่นแนวขวาง (ซ้าย→ขวา) = เส้นนอน ลากขึ้น-ลง
 *   ตำแหน่งเก็บเป็นระยะศูนย์แผ่นจากผนังในซ้าย / ผนังในหน้า (มม.) · กันช่องแคบกว่า MIN_CELL ตอนลาก
 *   เพิ่ม (แบ่งช่องกว้างสุด) / เอาออก / แบ่งเท่า ได้ที่แถบล่าง · ตั้งค่าทีละช่องแบบพิมพ์ได้ที่แผงซ้าย
 */
import { useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { cellSizes, equalGrid, gridInner, MIN_CELL, round, toDisplay, type BoxDoc } from "@/lib/box-studio";
import { PanZoom } from "./flat-view";

type Axis = "x" | "z";

export function GridTopView({ doc, readOnly, onGrid, inner: innerIn, dt: dtIn, lines }: {
  doc: BoxDoc; readOnly: boolean; onGrid: (patch: { gridX?: number[]; gridZ?: number[] }) => void;
  /** แผ่นกั้นไขว้ (ใส่กล่องที่มีอยู่): ช่องใน = ขนาดด้านในกล่อง · ความหนาแผ่น = t · เส้นที่ใช้จริง (แบ่งเท่าเมื่อยังไม่ได้ลาก) */
  inner?: { W: number; D: number }; dt?: number; lines?: { x: number[]; z: number[] };
}) {
  const t = useT();
  const p = doc.parameters, o = doc.options;
  const inner = innerIn ?? gridInner(p);
  const W = inner.W, D = inner.D, dt = dtIn ?? p.dividerT;
  const [drag, setDrag] = useState<{ axis: Axis; i: number; v: number } | null>(null);
  const kRef = useRef(1);
  const L = (v: number) => `${toDisplay(round(v, 1), doc.displayUnit)}`;
  const list = (axis: Axis) => (lines ? (axis === "x" ? lines.x : lines.z) : axis === "x" ? o.gridX : o.gridZ);
  const len = (axis: Axis) => (axis === "x" ? W : D);
  const shown = (axis: Axis) => list(axis).map((v, i) => (drag && drag.axis === axis && drag.i === i ? drag.v : v));
  const set = (axis: Axis, next: number[]) => onGrid(axis === "x" ? { gridX: next } : { gridZ: next });

  const clampAt = (axis: Axis, i: number, v: number) => {
    const c = list(axis);
    const lo = (i > 0 ? c[i - 1] + dt / 2 : 0) + MIN_CELL + dt / 2;
    const hi = (i < c.length - 1 ? c[i + 1] - dt / 2 : len(axis)) - MIN_CELL - dt / 2;
    return round(Math.min(hi, Math.max(lo, v)), 1);
  };
  const startDrag = (axis: Axis, i: number) => (e: React.PointerEvent) => {
    if (readOnly) return;
    e.stopPropagation();
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const v0 = list(axis)[i], c0 = axis === "x" ? e.clientX : e.clientY;
    let cur = v0;
    setDrag({ axis, i, v: v0 });
    const move = (ev: PointerEvent) => {
      const d = ((axis === "x" ? ev.clientX : ev.clientY) - c0) / kRef.current;
      cur = clampAt(axis, i, axis === "x" ? v0 + d : v0 - d);   // แนวลึก: ขึ้นจอ = ไปทางหลัง
      setDrag({ axis, i, v: cur });
    };
    const up = () => {
      el.removeEventListener("pointermove", move as EventListener); el.removeEventListener("pointerup", up);
      setDrag(null);
      if (cur !== v0) { const next = [...list(axis)]; next[i] = cur; set(axis, next); }
    };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
  };
  /** เพิ่มแผ่น = แบ่งครึ่งช่องที่กว้างที่สุด */
  const add = (axis: Axis) => {
    const c = list(axis);
    const cells = cellSizes(len(axis), c, dt);
    const i = cells.indexOf(Math.max(...cells));
    if (cells[i] < 2 * MIN_CELL + dt) return;
    const start = i === 0 ? 0 : c[i - 1] + dt / 2;
    set(axis, [...c, round(start + cells[i] / 2, 1)].sort((a, b) => a - b));
  };
  const removeAt = (axis: Axis, i: number) => set(axis, list(axis).filter((_, j) => j !== i));
  const xs = shown("x"), zs = shown("z");
  const cellsX = cellSizes(W, xs, dt), cellsZ = cellSizes(D, zs, dt);
  const y = (z: number) => D - z;

  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        <PanZoom w={W + 120} h={D + 80} pad={24}>
          {(k) => {
            kRef.current = k;
            const fs = Math.max(4, 11 / k);
            const sw = Math.max(dt, 3 / k);
            let acc = 0;
            return (
              <g transform="translate(60 40)">
                <rect x={0} y={0} width={W} height={D} fill="#f6ecdc" stroke="#8a6a3d" strokeWidth={2 / k} />
                <text x={W / 2} y={-22 / k} fontSize={fs} textAnchor="middle" fill="#57534e">{t("หลัง", "Back")}</text>
                <text x={W / 2} y={D + 16 / k} fontSize={fs} textAnchor="middle" fill="#57534e">{t("หน้า", "Front")}</text>
                {cellsX.map((w, i) => { const cx = acc + w / 2; acc += w + dt; return <text key={`cx${i}`} x={cx} y={-8 / k} fontSize={fs * 0.9} textAnchor="middle" fill={w < MIN_CELL ? "#dc2626" : "#334155"}>{L(w)}</text>; })}
                {(() => { let a = 0; return cellsZ.map((w, i) => { const cz = a + w / 2; a += w + dt; return <text key={`cz${i}`} x={-8 / k} y={y(cz)} dy={3 / k} fontSize={fs * 0.9} textAnchor="end" fill={w < MIN_CELL ? "#dc2626" : "#334155"}>{L(w)}</text>; }); })()}
                {xs.map((x, i) => (
                  <g key={`x${i}`} data-hit onPointerDown={startDrag("x", i)} style={{ cursor: readOnly ? "default" : "ew-resize" }}>
                    <rect x={x - 8 / k} y={0} width={16 / k} height={D} fill="transparent" />
                    <line x1={x} y1={0} x2={x} y2={D} stroke="#2563eb" strokeWidth={sw} />
                    <text x={x} y={D + 30 / k} fontSize={fs * 0.85} textAnchor="middle" fill="#2563eb">{t("ยาว", "L")}{i + 1}</text>
                  </g>
                ))}
                {zs.map((z, j) => (
                  <g key={`z${j}`} data-hit onPointerDown={startDrag("z", j)} style={{ cursor: readOnly ? "default" : "ns-resize" }}>
                    <rect x={0} y={y(z) - 8 / k} width={W} height={16 / k} fill="transparent" />
                    <line x1={0} y1={y(z)} x2={W} y2={y(z)} stroke="#ea580c" strokeWidth={sw} />
                    <text x={W + 8 / k} y={y(z)} dy={3 / k} fontSize={fs * 0.85} fill="#ea580c">{t("ขวาง", "X")}{j + 1}</text>
                  </g>
                ))}
                {xs.flatMap((x) => zs.map((z) => <circle key={`${x}-${z}`} cx={x} cy={y(z)} r={Math.max(dt, 2.5 / k)} fill="#fff" stroke="#334155" strokeWidth={0.8 / k} pointerEvents="none" />))}
              </g>
            );
          }}
        </PanZoom>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-3 py-1.5 text-xs">
        <span className="text-slate-500">{t(`${cellsX.length} × ${cellsZ.length} ช่อง`, `${cellsX.length} × ${cellsZ.length} cells`)}</span>
        {!readOnly && <>
          <button type="button" onClick={() => add("x")} className="flex items-center gap-1 rounded-md border border-blue-200 px-2 py-0.5 text-blue-700 hover:bg-blue-50"><Icon value="i:plus" />{t("แผ่นแนวยาว", "Long divider")}</button>
          <button type="button" onClick={() => add("z")} className="flex items-center gap-1 rounded-md border border-orange-200 px-2 py-0.5 text-orange-700 hover:bg-orange-50"><Icon value="i:plus" />{t("แผ่นแนวขวาง", "Cross divider")}</button>
          <button type="button" onClick={() => onGrid({ gridX: equalGrid(W, cellsX.length, dt), gridZ: equalGrid(D, cellsZ.length, dt) })} className="rounded-md border border-slate-200 px-2 py-0.5 hover:bg-slate-50">{t("แบ่งเท่าทั้งหมด", "Equalize all")}</button>
          {o.gridX.map((_, i) => <button key={`rx${i}`} type="button" onClick={() => removeAt("x", i)} className="flex items-center gap-0.5 rounded-md border border-slate-200 px-1.5 py-0.5 text-blue-700 hover:bg-rose-50 hover:text-rose-600" title={t("เอาแผ่นนี้ออก", "Remove this divider")}>{t("ยาว", "L")}{i + 1}<Icon value="i:x" /></button>)}
          {o.gridZ.map((_, j) => <button key={`rz${j}`} type="button" onClick={() => removeAt("z", j)} className="flex items-center gap-0.5 rounded-md border border-slate-200 px-1.5 py-0.5 text-orange-700 hover:bg-rose-50 hover:text-rose-600" title={t("เอาแผ่นนี้ออก", "Remove this divider")}>{t("ขวาง", "X")}{j + 1}<Icon value="i:x" /></button>)}
        </>}
        <span className="ml-auto text-slate-400">{t("ลากเส้นแผ่นกั้น = ปรับความกว้างช่อง · Ctrl+Z ย้อนได้", "Drag a divider to resize cells · Ctrl+Z to undo")}</span>
      </div>
    </div>
  );
}
