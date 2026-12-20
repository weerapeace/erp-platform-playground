"use client";

/**
 * 📦 Box Studio — ผังช่อง (มองจากบน): ลากแผ่นกั้นแล้วปล่อย = ลงร่องว่างที่ใกล้ที่สุด (กันลงร่องซ้ำ)
 *   ตำแหน่งเก็บเป็นระยะจากด้านหน้า (มม.) · เพิ่ม/เอาแผ่นออกได้ · แผ่นที่ร่องหายหลังเปลี่ยนขนาด = แดง (ให้ผู้ใช้ยืนยันย้ายเองที่แถบล่าง)
 *   ทรงชิ้นตัดแผ่นกั้นไม่เปลี่ยนเมื่อย้ายตำแหน่ง (เปลี่ยนแค่ 3D และผังช่อง)
 */
import { useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { nearestFreeSlot, round, toDisplay, type BoxDoc, type Generated } from "@/lib/box-studio";
import { PanZoom } from "./flat-view";

const PALETTE = ["#ef4444", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899"];

export function TopView({ doc, g, readOnly, onPositions, lostIdx }: {
  doc: BoxDoc; g: Generated; readOnly: boolean; onPositions: (pos: number[]) => void; lostIdx: number[];
}) {
  const t = useT();
  const p = doc.parameters, o = doc.options;
  const [dragY, setDragY] = useState<{ i: number; s: number } | null>(null);
  const kRef = useRef(1);
  if (!o.rails || !g.slots) return <div className="flex h-full items-center justify-center p-6 text-sm text-slate-400">{t("เปิดรางก่อน จึงจะจัดช่องได้", "Turn rails on to plan slots")}</div>;
  const slots = g.slots.centersFromFront;
  const pos = o.dividerPositionsFromFront;
  const W = p.W, D = p.D;
  const railW = Math.max(4, o.railLayersPerSide * p.t);
  const y = (s: number) => D - s;
  const L = (v: number) => `${toDisplay(v, doc.displayUnit)}`;

  const add = () => {
    const s = nearestFreeSlot(D / 2, slots, pos);
    if (s != null) onPositions([...pos, s].sort((a, b) => a - b));
  };
  const remove = (i: number) => onPositions(pos.filter((_, j) => j !== i));
  const startDrag = (i: number) => (e: React.PointerEvent) => {
    if (readOnly) return;
    e.stopPropagation();
    const el = e.currentTarget as Element;
    el.setPointerCapture(e.pointerId);
    const s0 = pos[i], y0 = e.clientY;
    setDragY({ i, s: s0 });
    let cur = s0;
    const move = (ev: PointerEvent) => { cur = s0 - (ev.clientY - y0) / kRef.current; setDragY({ i, s: cur }); };
    const up = () => {
      el.removeEventListener("pointermove", move as EventListener); el.removeEventListener("pointerup", up);
      setDragY(null);
      const others = pos.filter((_, j) => j !== i);
      const snap = nearestFreeSlot(cur, slots, others);
      if (snap != null && snap !== s0) { const next = [...pos]; next[i] = snap; onPositions(next); }
    };
    el.addEventListener("pointermove", move as EventListener);
    el.addEventListener("pointerup", up);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        <PanZoom w={W + 120} h={D + 40} pad={24}>
          {(k) => {
            kRef.current = k;
            const fs = Math.max(4, 11 / k);
            return (
              <g transform="translate(60 20)">
                <rect x={0} y={0} width={W} height={D} fill="#f6ecdc" stroke="#8a6a3d" strokeWidth={2 / k} />
                <text x={W / 2} y={-6 / k} fontSize={fs} textAnchor="middle" fill="#57534e">{t("หลัง", "Back")}</text>
                <text x={W / 2} y={D + 14 / k} fontSize={fs} textAnchor="middle" fill="#57534e">{t("หน้า", "Front")}</text>
                {[0, W - railW].map((x) => <rect key={x} x={x} y={p.M} width={railW} height={D - 2 * p.M} fill="#d6b98c" stroke="#8a6a3d" strokeWidth={0.6 / k} />)}
                {slots.map((s) => {
                  const used = pos.some((v) => round(v, 2) === round(s, 2));
                  return <g key={s}>
                    {[0, W - railW].map((x) => <rect key={x} x={x} y={y(s) - g.slots!.width / 2} width={railW} height={g.slots!.width} fill={used ? "#334155" : "#fff"} />)}
                    <text x={-6 / k} y={y(s)} dy={3 / k} fontSize={fs * 0.8} textAnchor="end" fill={used ? "#1e293b" : "#94a3b8"}>{L(s)}</text>
                  </g>;
                })}
                {pos.map((s0, i) => {
                  const s = dragY?.i === i ? dragY.s : s0;
                  const lost = lostIdx.includes(i);
                  const c = lost ? "#dc2626" : PALETTE[i % PALETTE.length];
                  return (
                    <g key={i} data-hit onPointerDown={startDrag(i)} style={{ cursor: readOnly ? "default" : "ns-resize" }}>
                      <rect x={0} y={y(s) - 6 / k} width={W} height={12 / k} fill="transparent" />
                      <line x1={railW * 0.2} y1={y(s)} x2={W - railW * 0.2} y2={y(s)} stroke={c} strokeWidth={Math.max(p.dividerT, 3 / k)} strokeDasharray={lost ? `${6 / k} ${3 / k}` : undefined} />
                      <text x={W + 8 / k} y={y(s)} dy={3 / k} fontSize={fs} fill={c}>#{i + 1} {L(round(s, 1))}{lost ? ` ⚠ ${t("ไม่มีร่อง", "no slot")}` : ""}</text>
                    </g>
                  );
                })}
              </g>
            );
          }}
        </PanZoom>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-3 py-1.5 text-xs">
        <span className="text-slate-500">{t(`ร่อง ${slots.length} ร่อง · ใช้ ${pos.length} แผ่น`, `${slots.length} slots · ${pos.length} dividers`)}</span>
        {!readOnly && <>
          <button type="button" onClick={add} disabled={pos.length >= slots.length} className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:plus" />{t("เพิ่มแผ่น", "Add divider")}</button>
          {pos.map((s, i) => <button key={i} type="button" onClick={() => remove(i)} className="flex items-center gap-0.5 rounded-md border border-slate-200 px-1.5 py-0.5 text-slate-600 hover:bg-rose-50 hover:text-rose-600" title={t("เอาแผ่นนี้ออก", "Remove this divider")}>#{i + 1} {L(s)}<Icon value="i:x" /></button>)}
        </>}
        <span className="ml-auto text-slate-400">{t("ลากแผ่นแล้วปล่อย = ลงร่องว่างใกล้สุด", "Drag and drop = snaps to nearest free slot")}</span>
      </div>
    </div>
  );
}
