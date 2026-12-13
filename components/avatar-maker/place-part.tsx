"use client";
/**
 * กรอบแปลงร่างของชิ้นส่วน (ใช้ในตัวแต่งชิ้นเต็มจอ part-editor.tsx · เครื่องมือ ย้าย/แปลงร่าง)
 *   จุดมุม = ย่อ/ขยาย (Shift หรือ ล็อกสัดส่วน = คงสัดส่วน) · จุดข้าง = ยืดกว้าง/สูงด้านเดียว · วงกลมด้านบน = หมุน (Shift = ทีละ 15°)
 *   วางอยู่ในพิกัดตัวละคร 362×620 (กรอบเวที) · จุดจับขนาดคงที่บนจอ (44 จุด ใช้นิ้วได้) ไม่ว่าจะซูมแค่ไหน
 *   ลากในกรอบ = ย้าย (ตัวแต่งรับเอง) · คณิตทั้งหมดอยู่ lib/avatar-place
 */
import { useRef } from "react";
import { useT } from "@/components/i18n";
import { placeCenter, resizePlace, rotateAt, type Handle, type PlaceFull, type Pt2 } from "@/lib/avatar-place";

const HANDLES: { h: Handle; l: number; t: number; cur: string }[] = [
  { h: "nw", l: 0, t: 0, cur: "nwse-resize" }, { h: "n", l: 50, t: 0, cur: "ns-resize" }, { h: "ne", l: 100, t: 0, cur: "nesw-resize" },
  { h: "e", l: 100, t: 50, cur: "ew-resize" }, { h: "se", l: 100, t: 100, cur: "nwse-resize" }, { h: "s", l: 50, t: 100, cur: "ns-resize" },
  { h: "sw", l: 0, t: 100, cur: "nesw-resize" }, { h: "w", l: 0, t: 50, cur: "ew-resize" },
];
type Drag = { k: "size"; h: Handle; x: number; y: number; from: PlaceFull } | { k: "rot"; from: PlaceFull } | null;

/** กรอบ + จุดจับ · scale = จุดบนจอต่อ 1 หน่วยตัวละคร · toStage = จุดบนจอ → พิกัดตัวละคร · onLive = ระหว่างลาก · onCommit = ปล่อย */
export function TransformFrame({ pl, scale, toStage, lock, onLive, onCommit }: {
  pl: PlaceFull; scale: number; toStage: (clientX: number, clientY: number) => Pt2; lock: boolean;
  onLive: (p: PlaceFull) => void; onCommit: (p: PlaceFull, from: PlaceFull) => void;
}) {
  const t = useT();
  const drag = useRef<Drag>(null);
  const last = useRef<PlaceFull>(pl);
  const u = 1 / scale, hit = 44 * u, STEM = 38;
  const start = (e: React.PointerEvent, d: Drag) => { e.stopPropagation(); e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = d; last.current = pl; };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return; e.stopPropagation();
    const n = d.k === "size" ? resizePlace(d.from, d.h, { x: (e.clientX - d.x) / scale, y: (e.clientY - d.y) / scale }, lock || (e.shiftKey && d.h.length === 2)) : rotateAt(d.from, toStage(e.clientX, e.clientY), e.shiftKey);
    last.current = n; onLive(n);
  };
  const end = (e: React.PointerEvent) => { const d = drag.current; if (!d) return; e.stopPropagation(); drag.current = null; onCommit(last.current, d.from); };
  const c = placeCenter(pl);
  const ev = { onPointerMove: move, onPointerUp: end, onPointerCancel: end };
  return (
    <div className="pointer-events-none absolute" style={{ left: c.x, top: c.y, width: pl.w, height: pl.h, transform: `translate(-50%, -50%) rotate(${pl.rot}deg)` }}>
      <div className="absolute inset-0" style={{ outline: `${1.5 * u}px dashed #2563eb` }} />
      <div className="absolute left-1/2 bg-blue-500" style={{ bottom: "100%", width: u, height: STEM * u, transform: "translateX(-50%)" }} />
      {HANDLES.map((x) => (
        <div key={x.h} className="pointer-events-auto absolute flex touch-none items-center justify-center" style={{ left: `${x.l}%`, top: `${x.t}%`, width: hit, height: hit, transform: "translate(-50%, -50%)", cursor: x.cur }}
          onPointerDown={(e) => start(e, { k: "size", h: x.h, x: e.clientX, y: e.clientY, from: pl })} {...ev}>
          <span className={`border-blue-600 bg-white shadow ${x.h.length === 2 ? "" : "rounded-sm"}`} style={{ width: (x.h.length === 2 ? 13 : 11) * u, height: (x.h.length === 2 ? 13 : 11) * u, borderWidth: 2 * u }} />
        </div>
      ))}
      {/* วงหมุนวาดทีหลัง = อยู่บนสุด (ถ้าพื้นที่กดซ้อนกับจุดกลางบน วงหมุนได้ก่อน) */}
      <div className="pointer-events-auto absolute left-1/2 flex cursor-grab touch-none items-center justify-center" style={{ width: hit, height: hit, bottom: `calc(100% + ${STEM * u - hit / 2}px)`, transform: "translateX(-50%)" }}
        title={t("หมุน (Shift = ทีละ 15°)", "Rotate (Shift snaps to 15°)")} onPointerDown={(e) => start(e, { k: "rot", from: pl })} {...ev}>
        <span className="rounded-full border-blue-600 bg-white shadow" style={{ width: 16 * u, height: 16 * u, borderWidth: 2 * u }} />
      </div>
    </div>
  );
}
