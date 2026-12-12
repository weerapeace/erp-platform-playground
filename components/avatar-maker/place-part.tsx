"use client";
/**
 * วางชิ้นส่วนที่อัปโหลดแบบ "เฉพาะชิ้น (ไม่มีตัว)" ลงบนตัวละคร — ลากย้าย · ปรับขนาด (แถบ / ลูกกลิ้ง) · ลูกศรขยับทีละจุด · กลับตำแหน่งเริ่ม
 * ปล่อยเมาส์แล้วค่อยส่งตำแหน่งใหม่ (onChange) ให้ตัดเป็นชั้นชิ้นส่วน
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { AVATAR_H, AVATAR_W } from "@/lib/avatar-parts";
import type { PartImage, PartPlace } from "./cut-run";

export function PlacePart({ part, baseSrc, value, initial, onChange }: {
  part: PartImage; baseSrc: string; value: PartPlace; initial: PartPlace; onChange: (p: PartPlace) => void;
}) {
  const t = useT();
  const [pl, setPl] = useState(value);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; from: PartPlace } | null>(null);
  useEffect(() => { setPl(value); }, [value]);
  const unit = () => (box.current ? box.current.getBoundingClientRect().width / AVATAR_W : 1);
  const h = (pl.w * part.cut.height) / part.cut.width;
  const commit = (p: PartPlace) => { setPl(p); onChange(p); };
  useEffect(() => {
    const el = box.current; if (!el) return;
    const wh = (e: WheelEvent) => { e.preventDefault(); setPl((p) => { const n = { ...p, w: Math.max(20, Math.min(600, p.w * (e.deltaY < 0 ? 1.04 : 0.96))) }; onChange(n); return n; }); };
    el.addEventListener("wheel", wh, { passive: false }); return () => el.removeEventListener("wheel", wh);
  }, [onChange]);
  const key = (e: React.KeyboardEvent) => {
    const s = e.shiftKey ? 5 : 1;
    const d = e.key === "ArrowLeft" ? [-s, 0] : e.key === "ArrowRight" ? [s, 0] : e.key === "ArrowUp" ? [0, -s] : e.key === "ArrowDown" ? [0, s] : null;
    if (!d) return; e.preventDefault(); commit({ ...pl, cx: pl.cx + d[0], top: pl.top + d[1] });
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <label className="flex items-center gap-1">{t("ขนาด", "Size")}
          <input type="range" min={20} max={600} value={Math.round(pl.w)} onChange={(e) => setPl({ ...pl, w: +e.target.value })} onPointerUp={() => onChange(pl)} onKeyUp={() => onChange(pl)} className="w-32" />
        </label>
        <button type="button" onClick={() => commit(initial)} className="inline-flex h-8 items-center gap-1 rounded-full border border-slate-300 bg-white px-3 hover:bg-slate-50"><Icon name="refresh" /> {t("กลับตำแหน่งเริ่ม", "Reset position")}</button>
        <span className="text-[11px] text-slate-400">{t("ลากชิ้นให้พอดีหัว · ลูกกลิ้ง = ย่อ/ขยาย · ลูกศร = ขยับทีละนิด", "Drag the part into place. Wheel resizes. Arrow keys nudge.")}</span>
      </div>
      <div ref={box} tabIndex={0} onKeyDown={key} className="relative mx-auto w-full max-w-[362px] select-none overflow-hidden rounded-xl border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px] outline-none focus:ring-2 focus:ring-blue-300" style={{ aspectRatio: `${AVATAR_W} / ${AVATAR_H}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={baseSrc} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={part.url} alt="" draggable={false} className="absolute cursor-move touch-none outline outline-1 outline-dashed outline-blue-400"
          style={{ left: `${((pl.cx - pl.w / 2) / AVATAR_W) * 100}%`, top: `${(pl.top / AVATAR_H) * 100}%`, width: `${(pl.w / AVATAR_W) * 100}%`, height: `${(h / AVATAR_H) * 100}%` }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, from: pl }; }}
          onPointerMove={(e) => { const d = drag.current; if (!d) return; const u = unit(); setPl({ ...d.from, cx: d.from.cx + (e.clientX - d.x) / u, top: d.from.top + (e.clientY - d.y) / u }); }}
          onPointerUp={() => { if (drag.current) { drag.current = null; onChange(pl); } }} />
      </div>
    </div>
  );
}
