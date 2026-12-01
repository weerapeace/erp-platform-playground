"use client";

/**
 * แผงข้างลากปรับกว้างได้ (เจ้าของขอ 2026-12-01: หน้าคำนวณผ้า แผงผลขวา · หน้าวาดชิ้นทรงพิเศษ แผงขวา)
 *   ต่างจาก SplitPanes (กดดันฝั่งให้ขยายเป็นขั้น ๆ) — ตัวนี้ "ลากเส้นแบ่ง" ได้ทุกขนาด
 *   • usePaneWidth(prefKey, def, min, max) → { width, hidden, ... } จำกว้าง + ซ่อน/แสดง ต่อคน (user_ui_prefs · ตามไปทุกเครื่อง)
 *     ระหว่างลากเปลี่ยนแค่ในจอ บันทึกตอนปล่อยเมาส์ครั้งเดียว
 *   • <PaneGrip pane={...} /> = เส้นแบ่ง: ลากซ้าย = แผงขวากว้างขึ้น · ดับเบิลคลิก = กลับขนาดเริ่มต้น · คีย์บอร์ด ←/→
 *   ใช้คู่กับ grid: style={{ gridTemplateColumns: `minmax(0,1fr) 12px ${pane.cssWidth}` }} (จอแคบ ซ่อนเส้นแบ่งเอง)
 * ใช้ที่: app/fabric-calc/buy-calc · components/pattern-sheet/shape-editor
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useUserPref } from "@/lib/use-user-pref";

type PaneState = { w: number; hidden: boolean };

export type PaneWidth = {
  width: number; hidden: boolean; def: number; min: number; max: number;
  /** ค่าคอลัมน์สำหรับ grid (ซ่อน = แถบแคบมีปุ่มเปิดกลับ) */
  cssWidth: string;
  setLive: (w: number) => void;
  commit: () => void;
  reset: () => void;
  setHidden: (h: boolean) => void;
};

export function usePaneWidth(prefKey: string, def: number, min: number, max: number, hiddenWidth = "2.25rem"): PaneWidth {
  const clamp = useCallback((w: number) => Math.round(Math.min(max, Math.max(min, w))), [min, max]);
  const [saved, save] = useUserPref<PaneState>(prefKey, { w: def, hidden: false }, (raw) => {
    const r = raw as Partial<PaneState> | null;
    return r && typeof r.w === "number" && isFinite(r.w) ? { w: r.w, hidden: !!r.hidden } : null;
  });
  const [live, setLiveState] = useState<number | null>(null);
  const liveRef = useRef<number | null>(null);
  const width = clamp(live ?? saved.w);
  const setLive = useCallback((w: number) => { liveRef.current = clamp(w); setLiveState(liveRef.current); }, [clamp]);
  const commit = useCallback(() => {
    if (liveRef.current == null) return;
    save({ w: liveRef.current, hidden: false });
    liveRef.current = null; setLiveState(null);
  }, [save]);
  const reset = useCallback(() => { liveRef.current = null; setLiveState(null); save({ w: def, hidden: false }); }, [save, def]);
  const setHidden = useCallback((h: boolean) => save({ w: saved.w, hidden: h }), [save, saved.w]);
  return { width, hidden: saved.hidden, def, min, max, cssWidth: saved.hidden ? hiddenWidth : `${width}px`, setLive, commit, reset, setHidden };
}

/** เส้นแบ่งลากได้ (แผงที่ปรับอยู่ทางขวาของเส้น) */
export function PaneGrip({ pane, className = "", label = "ลากปรับความกว้าง · ดับเบิลคลิก = ขนาดเริ่มต้น" }: { pane: PaneWidth; className?: string; label?: string }) {
  const start = useRef<{ x: number; w: number } | null>(null);
  const [drag, setDrag] = useState(false);
  useEffect(() => {
    if (!drag) return;
    const prev = document.body.style.cursor;
    document.body.style.cursor = "col-resize";
    return () => { document.body.style.cursor = prev; };
  }, [drag]);
  if (pane.hidden) return <div className={className} />;
  return (
    <div role="separator" aria-orientation="vertical" aria-label={label} title={label} tabIndex={0}
      aria-valuemin={pane.min} aria-valuemax={pane.max} aria-valuenow={pane.width}
      className={`group flex cursor-col-resize touch-none select-none items-stretch justify-center outline-none ${className}`}
      onPointerDown={(e) => { start.current = { x: e.clientX, w: pane.width }; setDrag(true); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* บางเบราว์เซอร์ */ } e.preventDefault(); }}
      onPointerMove={(e) => { const s = start.current; if (s) pane.setLive(s.w - (e.clientX - s.x)); }}
      onPointerUp={() => { if (start.current) { start.current = null; setDrag(false); pane.commit(); } }}
      onPointerCancel={() => { if (start.current) { start.current = null; setDrag(false); pane.commit(); } }}
      onDoubleClick={() => pane.reset()}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault(); pane.setLive(pane.width + (e.key === "ArrowLeft" ? 20 : -20)); pane.commit();
      }}>
      <span className={`my-auto h-16 w-1 rounded-full transition-colors ${drag ? "bg-indigo-500" : "bg-slate-300 group-hover:bg-indigo-400 group-focus-visible:bg-indigo-400"}`} />
    </div>
  );
}
