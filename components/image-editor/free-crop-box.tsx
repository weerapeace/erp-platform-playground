"use client";
/**
 * กรอบครอปอิสระของตัวแต่งรูปกลาง — วางทับจอตัวอย่าง (พื้นที่ = รูปหลังแปลงทั้งรูป)
 *   ลากในกรอบ = ย้าย · ลากมุม/ขอบ = ย่อขยาย · ลากที่ว่าง = วาดกรอบใหม่ · นอกกรอบมืดลง = ส่วนที่ถูกตัด
 *   rect = % ของพื้นที่ (0-100)
 */
import { useRef, type PointerEvent as RPointerEvent } from "react";
import type { Rect } from "@/lib/image-editor";

type H = "move" | "new" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const MIN = 3;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function FreeCropBox({ rect, onChange, onStart, label }: { rect: Rect; onChange: (r: Rect) => void; onStart: () => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ h: H; p: { x: number; y: number }; r: Rect } | null>(null);
  const pct = (e: RPointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    return { x: clamp(((e.clientX - b.left) / b.width) * 100, 0, 100), y: clamp(((e.clientY - b.top) / b.height) * 100, 0, 100) };
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    const h = ((e.target as HTMLElement).dataset.h as H | undefined) ?? "new";
    e.currentTarget.setPointerCapture(e.pointerId);
    onStart();
    drag.current = { h, p: pct(e), r: rect };
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = pct(e), dx = p.x - d.p.x, dy = p.y - d.p.y, r0 = d.r;
    if (d.h === "move") { onChange({ ...r0, x: clamp(r0.x + dx, 0, 100 - r0.w), y: clamp(r0.y + dy, 0, 100 - r0.h) }); return; }
    if (d.h === "new") {
      const x = Math.min(d.p.x, p.x), y = Math.min(d.p.y, p.y);
      onChange({ x, y, w: Math.max(MIN, Math.abs(dx)), h: Math.max(MIN, Math.abs(dy)) });
      return;
    }
    let x0 = r0.x, y0 = r0.y, x1 = r0.x + r0.w, y1 = r0.y + r0.h;
    if (d.h.includes("w")) x0 = clamp(x0 + dx, 0, x1 - MIN);
    if (d.h.includes("e")) x1 = clamp(x1 + dx, x0 + MIN, 100);
    if (d.h.includes("n")) y0 = clamp(y0 + dy, 0, y1 - MIN);
    if (d.h.includes("s")) y1 = clamp(y1 + dy, y0 + MIN, 100);
    onChange({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  };
  const up = () => { drag.current = null; };
  const dim = "absolute bg-slate-950/55 pointer-events-none";
  const hd = "absolute h-3.5 w-3.5 rounded-sm border-2 border-white bg-violet-600 shadow";
  const { x, y, w, h } = rect;
  return (
    <div ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="absolute inset-0 touch-none cursor-crosshair" aria-label={label}>
      <span className={dim} style={{ left: 0, top: 0, width: "100%", height: `${y}%` }} />
      <span className={dim} style={{ left: 0, top: `${y + h}%`, width: "100%", height: `${Math.max(0, 100 - y - h)}%` }} />
      <span className={dim} style={{ left: 0, top: `${y}%`, width: `${x}%`, height: `${h}%` }} />
      <span className={dim} style={{ left: `${x + w}%`, top: `${y}%`, width: `${Math.max(0, 100 - x - w)}%`, height: `${h}%` }} />
      <div data-h="move" className="absolute cursor-move border-2 border-white/90 outline outline-1 outline-violet-600" style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}>
        <span className="pointer-events-none absolute inset-0" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.45) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.45) 1px,transparent 1px)", backgroundSize: "33.333% 33.333%" }} />
        {(["nw", "ne", "sw", "se"] as const).map((c) => (
          <span key={c} data-h={c} className={`${hd} ${c.includes("n") ? "-top-2" : "-bottom-2"} ${c.includes("w") ? "-left-2" : "-right-2"} ${c === "nw" || c === "se" ? "cursor-nwse-resize" : "cursor-nesw-resize"}`} />
        ))}
        <span data-h="n" className="absolute -top-1.5 left-1/2 h-3 w-6 -translate-x-1/2 cursor-ns-resize" />
        <span data-h="s" className="absolute -bottom-1.5 left-1/2 h-3 w-6 -translate-x-1/2 cursor-ns-resize" />
        <span data-h="w" className="absolute -left-1.5 top-1/2 h-6 w-3 -translate-y-1/2 cursor-ew-resize" />
        <span data-h="e" className="absolute -right-1.5 top-1/2 h-6 w-3 -translate-y-1/2 cursor-ew-resize" />
      </div>
    </div>
  );
}
