"use client";
/**
 * วางชิ้นส่วนที่อัปโหลดแบบ "เฉพาะชิ้น (ไม่มีตัว)" ลงบนตัวละคร — กรอบแปลงร่างแบบโปรแกรมแต่งรูป
 *   ลากในกรอบ = ย้าย · จุดมุม = ย่อ/ขยาย (Shift = คงสัดส่วน) · จุดข้าง = ยืดกว้าง/สูงด้านเดียว · วงกลมด้านบน = หมุน (Shift = ทีละ 15°)
 *   ช่องตัวเลข กว้าง/สูง/องศา + ล็อกสัดส่วน · กลับซ้าย-ขวา · ลูกศร = ขยับ (Shift = 5 จุด) · ย้อนกลับ (ปุ่ม / Ctrl+Z) · กลับตำแหน่งเริ่ม
 *   overlay = ตัวละครจริงจาง ๆ ทับด้านบน (เล็งให้ตรงผม/หน้า) เปิดปิดได้
 * คณิตทั้งหมดอยู่ lib/avatar-place · ปล่อยเมาส์แล้วค่อยส่งตำแหน่งใหม่ (onChange) ให้ตัดเป็นชั้นชิ้นส่วน
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { shortcutKey } from "@/lib/shortcut-key";
import { AVATAR_H, AVATAR_W } from "@/lib/avatar-parts";
import { normDeg, placeCenter, resizePlace, resolvePlace, rotateAt, setSize, type Handle, type PartPlace, type PlaceFull } from "@/lib/avatar-place";
import type { PartImage } from "./cut-run";

type Drag = { k: "move"; x: number; y: number; from: PlaceFull } | { k: "size"; h: Handle; x: number; y: number; from: PlaceFull } | { k: "rot"; from: PlaceFull } | null;
const HANDLES: { h: Handle; l: number; t: number; cur: string }[] = [
  { h: "nw", l: 0, t: 0, cur: "nwse-resize" }, { h: "n", l: 50, t: 0, cur: "ns-resize" }, { h: "ne", l: 100, t: 0, cur: "nesw-resize" },
  { h: "e", l: 100, t: 50, cur: "ew-resize" }, { h: "se", l: 100, t: 100, cur: "nwse-resize" }, { h: "s", l: 50, t: 100, cur: "ns-resize" },
  { h: "sw", l: 0, t: 100, cur: "nesw-resize" }, { h: "w", l: 0, t: 50, cur: "ew-resize" },
];

export function PlacePart({ part, baseSrc, value, initial, onChange, overlay }: {
  part: PartImage; baseSrc: string; value: PartPlace; initial: PartPlace; onChange: (p: PartPlace) => void;
  /** ตัวละครจริงจาง ๆ วางทับด้านบนตอนวาง (เปิดปิดได้) */
  overlay?: React.ReactNode;
}) {
  const t = useT();
  const aspect = part.cut.height / part.cut.width;
  const [pl, setPl] = useState<PlaceFull>(() => resolvePlace(value, aspect));
  const [lock, setLock] = useState(true);
  const [showOv, setShowOv] = useState(true);
  const hist = useRef<PlaceFull[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag>(null);
  const hot = useRef(false);
  useEffect(() => { setPl(resolvePlace(value, aspect)); }, [value, aspect]);
  const unit = () => (box.current ? box.current.getBoundingClientRect().width / AVATAR_W : 1);
  const toLayer = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(), u = r.width / AVATAR_W; return { x: (e.clientX - r.left) / u, y: (e.clientY - r.top) / u }; };
  const round = (p: PlaceFull): PlaceFull => ({ ...p, cx: Math.round(p.cx * 10) / 10, top: Math.round(p.top * 10) / 10, w: Math.round(p.w * 10) / 10, h: Math.round(p.h * 10) / 10, rot: Math.round(p.rot * 10) / 10 });
  /** บันทึกตำแหน่ง (เก็บของเดิมไว้ย้อนกลับ) */
  const commit = (p: PlaceFull, from: PlaceFull = pl) => {
    const n = round(p);
    if (JSON.stringify(n) === JSON.stringify(round(from))) { setPl(n); return; }
    hist.current.push(from); if (hist.current.length > 60) hist.current.shift();
    setPl(n); onChange(n);
  };
  const undo = () => { const p = hist.current.pop(); if (p) { setPl(p); onChange(p); } };
  const api = useRef({ undo }); api.current = { undo };
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (hot.current && (e.ctrlKey || e.metaKey) && shortcutKey(e) === "z") { e.preventDefault(); api.current.undo(); } };
    window.addEventListener("keydown", down); return () => window.removeEventListener("keydown", down);
  }, []);
  // ลูกกลิ้ง = ย่อ/ขยายคงสัดส่วน
  useEffect(() => {
    const el = box.current; if (!el) return;
    const wh = (e: WheelEvent) => { e.preventDefault(); setPl((p) => { const k = e.deltaY < 0 ? 1.04 : 0.96, n = round(setSize(p, "w", p.w * k, true)); hist.current.push(p); onChange(n); return n; }); };
    el.addEventListener("wheel", wh, { passive: false }); return () => el.removeEventListener("wheel", wh);
  }, [onChange]);   // eslint-disable-line react-hooks/exhaustive-deps
  const key = (e: React.KeyboardEvent) => {
    const s = e.shiftKey ? 5 : 1;
    const d = e.key === "ArrowLeft" ? [-s, 0] : e.key === "ArrowRight" ? [s, 0] : e.key === "ArrowUp" ? [0, -s] : e.key === "ArrowDown" ? [0, s] : null;
    if (!d) return; e.preventDefault(); commit({ ...pl, cx: pl.cx + d[0], top: pl.top + d[1] });
  };
  const start = (e: React.PointerEvent, d: Drag) => { e.stopPropagation(); e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = d; box.current?.focus(); };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    if (d.k === "move") { const u = unit(); setPl({ ...d.from, cx: d.from.cx + (e.clientX - d.x) / u, top: d.from.top + (e.clientY - d.y) / u }); }
    else if (d.k === "size") { const u = unit(); setPl(resizePlace(d.from, d.h, { x: (e.clientX - d.x) / u, y: (e.clientY - d.y) / u }, lock || (e.shiftKey && d.h.length === 2))); }
    else setPl(rotateAt(d.from, toLayer(e), e.shiftKey));
  };
  const end = () => { const d = drag.current; if (!d) return; drag.current = null; commit(pl, d.from); };

  const c = placeCenter(pl);
  const numCls = "h-8 w-16 rounded-md border border-slate-300 px-1.5 text-xs tabular-nums";
  const btn = "inline-flex h-8 items-center gap-1 rounded-full border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className="space-y-2" onPointerEnter={() => { hot.current = true; }} onPointerLeave={() => { hot.current = false; }}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <label className="flex items-center gap-1">{t("กว้าง", "Width")}
          <input type="number" min={8} max={1200} step={1} value={Math.round(pl.w)} onChange={(e) => { const v = +e.target.value; if (v > 0) commit(setSize(pl, "w", v, lock)); }} className={numCls} />
        </label>
        <label className="flex items-center gap-1">{t("สูง", "Height")}
          <input type="number" min={8} max={1200} step={1} value={Math.round(pl.h)} onChange={(e) => { const v = +e.target.value; if (v > 0) commit(setSize(pl, "h", v, lock)); }} className={numCls} />
        </label>
        <label className="flex items-center gap-1">{t("องศา", "Angle")}
          <input type="number" min={-180} max={180} step={1} value={Math.round(pl.rot)} onChange={(e) => { const v = +e.target.value; if (Number.isFinite(v)) commit({ ...pl, rot: normDeg(v) }); }} className={numCls} />
        </label>
        <label className="flex cursor-pointer items-center gap-1"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> {t("ล็อกสัดส่วน", "Lock ratio")}</label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn} onClick={() => commit({ ...pl, flip: !pl.flip })} aria-pressed={pl.flip}><Icon name="arrows-exchange" /> {t("กลับซ้าย-ขวา", "Flip horizontal")}</button>
        <button type="button" className={btn} onClick={undo} disabled={!hist.current.length}><Icon name="arrow-back-up" /> {t("ย้อนกลับ", "Undo")}</button>
        <button type="button" className={btn} onClick={() => commit(resolvePlace(initial, aspect))}><Icon name="refresh" /> {t("กลับตำแหน่งเริ่ม", "Reset position")}</button>
        {overlay && <label className="flex cursor-pointer items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={showOv} onChange={(e) => setShowOv(e.target.checked)} /> {t("โชว์ตัวละครของฉันจาง ๆ", "Show my character faintly")}</label>}
      </div>
      <div ref={box} tabIndex={0} onKeyDown={key} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        className="relative mx-auto w-full max-w-[362px] touch-none select-none overflow-hidden rounded-xl border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px] outline-none focus:ring-2 focus:ring-blue-300" style={{ aspectRatio: `${AVATAR_W} / ${AVATAR_H}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={baseSrc} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />
        {/* กรอบแปลงร่าง: หมุนทั้งกรอบ (จุดจับหมุนตาม) · รูปกลับซ้ายขวาข้างในกรอบ */}
        <div className="absolute" style={{ left: `${(c.x / AVATAR_W) * 100}%`, top: `${(c.y / AVATAR_H) * 100}%`, width: `${(pl.w / AVATAR_W) * 100}%`, height: `${(pl.h / AVATAR_H) * 100}%`, transform: `translate(-50%, -50%) rotate(${pl.rot}deg)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={part.url} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" style={{ transform: pl.flip ? "scaleX(-1)" : undefined }} />
          <div className="absolute inset-0 cursor-move outline outline-1 outline-dashed outline-blue-500" onPointerDown={(e) => start(e, { k: "move", x: e.clientX, y: e.clientY, from: pl })} />
          <div className="pointer-events-none absolute bottom-full left-1/2 h-6 w-px -translate-x-1/2 bg-blue-500" />
          <div className="absolute left-1/2 flex h-8 w-8 -translate-x-1/2 cursor-grab items-center justify-center" style={{ bottom: "calc(100% + 16px)" }} title={t("หมุน (Shift = ทีละ 15°)", "Rotate (Shift snaps to 15°)")}
            onPointerDown={(e) => start(e, { k: "rot", from: pl })}>
            <span className="h-4 w-4 rounded-full border-2 border-blue-600 bg-white shadow" />
          </div>
          {HANDLES.map((x) => (
            <div key={x.h} className="absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center" style={{ left: `${x.l}%`, top: `${x.t}%`, cursor: x.cur }}
              onPointerDown={(e) => start(e, { k: "size", h: x.h, x: e.clientX, y: e.clientY, from: pl })}>
              <span className={`border-2 border-blue-600 bg-white shadow ${x.h.length === 2 ? "h-3.5 w-3.5" : "h-3 w-3 rounded-sm"}`} />
            </div>
          ))}
        </div>
        {overlay && showOv && <div className="pointer-events-none absolute inset-0 opacity-35">{overlay}</div>}
      </div>
      <p className="text-[11px] text-slate-400">{t("ลากในกรอบ = ย้าย · จุดมุม = ย่อ/ขยาย (Shift = คงสัดส่วน) · จุดข้าง = ยืด · วงกลมบน = หมุน (Shift = ทีละ 15°) · ลูกกลิ้ง = ย่อ/ขยาย · ลูกศร = ขยับ · Ctrl+Z = ย้อนกลับ",
        "Drag inside to move. Corners resize (Shift keeps the ratio). Side handles stretch. The top circle rotates (Shift snaps to 15°). Wheel resizes. Arrow keys nudge. Ctrl+Z undoes.")}</p>
    </div>
  );
}
