"use client";

/**
 * 🏭 Warehouse3D — ภาพผังคลัง 3 มิติ (ของกลาง · ใช้ที่ /inventory/layout)
 *
 *   <Warehouse3D model={floorModel(tree, floorId, opts)} onPick={...} canPlace={...} onDragEnd={...} />
 *
 * - โหลด three.js ตอนเปิดหน้านี้เท่านั้น (lib/three-loader) · หน้าอื่นไม่หนักขึ้น
 * - ปุ่มหมุน/ซูม/จัดกล้องใหม่ อยู่มุมขวาล่างของภาพ · เมาส์: ลากหมุน · คลิกขวาลากเลื่อน · ล้อซูม · นิ้ว: 2 นิ้วซูม
 * - สร้างแบบจำลองด้วย ./models (siteModel / buildingModel / floorModel) · เครื่องวาด ./engine
 * คู่มือ: docs/warehouse-layout-3d.md
 */
import { useEffect, useRef, useState } from "react";
import { loadThree } from "@/lib/three-loader";
import { Icon } from "@/components/icon";
import { createStage, type Stage, type StageModel } from "./engine";

export type { StageModel } from "./engine";
export { siteModel, buildingModel, floorModel, parsePick, type Pick } from "./models";

export function Warehouse3D({ model, onPick, canPlace, onDragEnd, className = "" }: {
  model: StageModel;
  onPick: (pick: string | null) => void;
  canPlace?: (id: string, x: number, y: number) => boolean;
  onDragEnd?: (id: string, x: number, y: number) => void;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  // ค่าล่าสุดของ callback — เครื่องวาดสร้างครั้งเดียว ไม่ต้องสร้างใหม่ทุกครั้งที่หน้า render
  const cb = useRef({ onPick, canPlace, onDragEnd });
  cb.current = { onPick, canPlace, onDragEnd };
  const latest = useRef(model);
  latest.current = model;

  useEffect(() => {
    let dead = false;
    loadThree().then((THREE) => {
      if (dead || !host.current) return;
      try {
        stage.current = createStage(host.current, THREE, {
          onPick: (p) => cb.current.onPick(p),
          canPlace: (id, x, y) => cb.current.canPlace?.(id, x, y) ?? true,
          onDragEnd: (id, x, y) => cb.current.onDragEnd?.(id, x, y),
        });
        stage.current.setModel(latest.current);
        setState("ready");
      } catch { setState("error"); }   // เครื่องไม่รองรับ WebGL
    }).catch(() => { if (!dead) setState("error"); });
    return () => { dead = true; stage.current?.dispose(); stage.current = null; };
  }, []);

  useEffect(() => { stage.current?.setModel(model); }, [model]);

  const btn = "flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/90 text-slate-700 shadow-sm hover:bg-white";
  return (
    <div className={`relative overflow-hidden rounded-xl bg-gradient-to-b from-slate-50 to-slate-100 ${className}`}>
      <div ref={host} className="absolute inset-0" />
      {state === "loading" && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">กำลังเตรียมภาพ 3 มิติ…</div>}
      {state === "error" && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-600">
          เครื่องนี้แสดงภาพ 3 มิติไม่ได้ (เบราว์เซอร์ไม่รองรับ WebGL) — ลองเปิดด้วย Chrome รุ่นใหม่ หรือดูรายการในแผงข้าง ๆ แทน
        </div>
      )}
      {state === "ready" && (
        <div className="absolute bottom-2 right-2 flex gap-1">
          <button type="button" className={btn} onClick={() => stage.current?.rotate(-45)} title="หมุนซ้าย" aria-label="หมุนซ้าย"><Icon name="arrow-back-up" /></button>
          <button type="button" className={btn} onClick={() => stage.current?.rotate(45)} title="หมุนขวา" aria-label="หมุนขวา"><Icon name="refresh" /></button>
          <button type="button" className={btn} onClick={() => stage.current?.zoom(0.8)} title="ซูมเข้า" aria-label="ซูมเข้า"><Icon name="zoom-in" /></button>
          <button type="button" className={btn} onClick={() => stage.current?.zoom(1.25)} title="ซูมออก" aria-label="ซูมออก"><Icon name="zoom-out" /></button>
          <button type="button" className={btn} onClick={() => stage.current?.resetCamera()} title="จัดมุมกล้องใหม่" aria-label="จัดมุมกล้องใหม่"><Icon name="maximize" /></button>
        </div>
      )}
    </div>
  );
}
