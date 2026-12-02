"use client";

/**
 * 🏭 Warehouse3D — ภาพผังคลัง 3 มิติ (ของกลาง · ใช้ที่ /inventory/layout)
 *
 *   <Warehouse3D model={floorModel(tree, floorId, opts)} onPick={...} canPlace={...} onDragEnd={...}
 *     canResize={...} onResize={...} onRotate={...} onDragMove={...}>{ป้ายลอยบนภาพ}</Warehouse3D>
 *
 * - โหลด three.js ตอนเปิดหน้านี้เท่านั้น (lib/three-loader) · หน้าอื่นไม่หนักขึ้น
 * - ปุ่มมุมขวาล่าง: สลับ 2D (มองบน) / 3D · หมุน · ซูม · จัดกล้องใหม่ (จำ 2D/3D ไว้ในเครื่อง)
 * - จุดจับของตัวที่เลือก (model.handles): สี่เหลี่ยมที่ขอบ = ลากยืด/หด · วงกลม = หมุน 90°
 * - เมาส์: ลากหมุน · คลิกขวาลากเลื่อน · ล้อซูม · Shift+คลิก = เลือกเพิ่ม · นิ้ว: 2 นิ้วซูม
 * - สร้างแบบจำลองด้วย ./models (siteModel / buildingModel / floorModel) · เครื่องวาด ./engine
 * คู่มือ: docs/warehouse-layout-3d.md
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { loadThree } from "@/lib/three-loader";
import { Icon } from "@/components/icon";
import { createStage, type Stage, type StageModel, type StageRect } from "./engine";

export type { StageModel, StageRect } from "./engine";
export { siteModel, buildingModel, floorModel, parsePick, rackHeight, type Pick } from "./models";

const TOP_KEY = "wh3d.topView";

export function Warehouse3D({ model, onPick, canPlace, onDragEnd, onDragMove, canResize, onResize, onRotate, children, className = "" }: {
  model: StageModel;
  onPick: (pick: string | null, mods: { shift: boolean }) => void;
  canPlace?: (id: string, x: number, y: number) => boolean;
  onDragEnd?: (id: string, x: number, y: number) => void;
  onDragMove?: (id: string | null, x: number, y: number) => void;
  canResize?: (id: string, r: StageRect) => boolean;
  onResize?: (id: string, r: StageRect) => void;
  onRotate?: (id: string) => void;
  /** ป้ายลอยมุมซ้ายบนของภาพ (เช่น ระยะห่างตอนลาก) */
  children?: ReactNode;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [top, setTop] = useState(false);
  // ค่าล่าสุดของ callback — เครื่องวาดสร้างครั้งเดียว ไม่ต้องสร้างใหม่ทุกครั้งที่หน้า render
  const cb = useRef({ onPick, canPlace, onDragEnd, onDragMove, canResize, onResize, onRotate });
  cb.current = { onPick, canPlace, onDragEnd, onDragMove, canResize, onResize, onRotate };
  const latest = useRef(model);
  latest.current = model;

  useEffect(() => {
    let dead = false;
    loadThree().then((THREE) => {
      if (dead || !host.current) return;
      try {
        stage.current = createStage(host.current, THREE, {
          onPick: (p, m) => cb.current.onPick(p, m),
          canPlace: (id, x, y) => cb.current.canPlace?.(id, x, y) ?? true,
          onDragEnd: (id, x, y) => cb.current.onDragEnd?.(id, x, y),
          onDragMove: (id, x, y) => cb.current.onDragMove?.(id, x, y),
          canResize: (id, r) => cb.current.canResize?.(id, r) ?? true,
          onResize: (id, r) => cb.current.onResize?.(id, r),
          onRotate: (id) => cb.current.onRotate?.(id),
        });
        let saved = false;
        try { saved = window.localStorage.getItem(TOP_KEY) === "1"; } catch { /* เครื่องไม่ให้เก็บค่า */ }
        if (saved) { stage.current.setTopView(true); setTop(true); }
        stage.current.setModel(latest.current);
        setState("ready");
      } catch { setState("error"); }   // เครื่องไม่รองรับ WebGL
    }).catch(() => { if (!dead) setState("error"); });
    return () => { dead = true; stage.current?.dispose(); stage.current = null; };
  }, []);

  useEffect(() => { stage.current?.setModel(model); }, [model]);

  const toggleTop = () => {
    const next = !top;
    setTop(next); stage.current?.setTopView(next);
    try { window.localStorage.setItem(TOP_KEY, next ? "1" : "0"); } catch { /* ไม่เป็นไร */ }
  };

  const btn = "flex h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/90 px-1.5 text-slate-700 shadow-sm hover:bg-white";
  return (
    <div className={`relative overflow-hidden rounded-xl bg-gradient-to-b from-slate-50 to-slate-100 ${className}`}>
      <div ref={host} className="absolute inset-0" />
      {state === "loading" && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">กำลังเตรียมภาพ 3 มิติ…</div>}
      {state === "error" && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-600">
          เครื่องนี้แสดงภาพ 3 มิติไม่ได้ (เบราว์เซอร์ไม่รองรับ WebGL) — ลองเปิดด้วย Chrome รุ่นใหม่ หรือดูรายการในแผงข้าง ๆ แทน
        </div>
      )}
      {state === "ready" && children && <div className="pointer-events-none absolute left-2 top-2 flex max-w-[calc(100%-1rem)] flex-col items-start gap-1">{children}</div>}
      {state === "ready" && (
        <div className="absolute bottom-2 right-2 flex gap-1">
          <button type="button" className={`${btn} text-xs font-medium`} onClick={toggleTop} title={top ? "กลับเป็นภาพ 3 มิติ" : "มองจากด้านบน (แปลน 2D)"} aria-label="สลับ 2D / 3D">{top ? "3D" : "2D"}</button>
          {!top && <button type="button" className={btn} onClick={() => stage.current?.rotate(-45)} title="หมุนซ้าย" aria-label="หมุนซ้าย"><Icon name="arrow-back-up" /></button>}
          {!top && <button type="button" className={btn} onClick={() => stage.current?.rotate(45)} title="หมุนขวา" aria-label="หมุนขวา"><Icon name="refresh" /></button>}
          <button type="button" className={btn} onClick={() => stage.current?.zoom(0.8)} title="ซูมเข้า" aria-label="ซูมเข้า"><Icon name="zoom-in" /></button>
          <button type="button" className={btn} onClick={() => stage.current?.zoom(1.25)} title="ซูมออก" aria-label="ซูมออก"><Icon name="zoom-out" /></button>
          <button type="button" className={btn} onClick={() => stage.current?.resetCamera()} title="จัดมุมกล้องใหม่" aria-label="จัดมุมกล้องใหม่"><Icon name="maximize" /></button>
        </div>
      )}
    </div>
  );
}
