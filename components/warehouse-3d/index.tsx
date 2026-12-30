"use client";

/**
 * 🏭 Warehouse3D — ภาพผังคลัง 3 มิติ (ของกลาง · ใช้ที่ /inventory/layout)
 *
 *   <Warehouse3D model={floorModel(tree, floorId, opts)} onPick={...} canPlace={...} onDragEnd={...}
 *     canResize={...} onResize={...} onRotate={...} onDragMove={...} constrainDrag={...}
 *     tool="select" onDrawWall={...} toolbox={<BoardToolbox …/>} corner={<BoardFullscreenButton …/>}>{ป้ายลอยบนภาพ}</Warehouse3D>
 *
 * - โหลด three.js ตอนเปิดหน้านี้เท่านั้น (lib/three-loader) · หน้าอื่นไม่หนักขึ้น
 * - ปุ่มมุมขวาล่าง: สลับ 2D (มองบน) / 3D · หมุน · ซูม · จัดกล้องใหม่ (จำ 2D/3D ไว้ในเครื่อง) + corner (เช่น ปุ่มเต็มจอ)
 * - tool (รอบ 2): select ลากชิ้นย้าย · hand ลากเลื่อนภาพ · orbit ลากหมุนมุมมอง · resize จุดจับยืด/หด · measure วัดระยะ · wall วาดผนัง
 *   กด Space ค้าง = มือชั่วคราว (ปล่อย = กลับเครื่องมือเดิม) · กล่องเครื่องมือ = ของกลาง board-kit (หน้าส่งมาทาง toolbox)
 * - จุดจับของตัวที่เลือก (model.handles · เฉพาะเครื่องมือ resize): สี่เหลี่ยมที่ขอบ = ลากยืด/หด · วงกลม = หมุน 90°
 * - เมาส์: ล้อซูม (เจ้าของเลือกคงไว้ 2026-12-02) · คลิกขวาลากเลื่อน · Shift+คลิก = เลือกเพิ่ม · นิ้ว: 2 นิ้วซูม
 * - ถือของติดเมาส์ไปวาง (model.placing): placeAt = กรอบ+วางได้ไหม · onPlace = คลิกวาง · onPlaceMove · onPlaceCancel (คลิกขวา) · bottomBar = ปุ่มลอยกลางล่าง (เช่น วาง/หมุน/ยกเลิก บนมือถือ)
 * - สร้างแบบจำลองด้วย ./models (siteModel / buildingModel / floorModel) · เครื่องวาด ./engine
 * คู่มือ: docs/warehouse-layout-3d.md
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useDarkModeAttr } from "@/components/erp-theme/dark-mode-attr";
import { loadThree } from "@/lib/three-loader";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { createStage, type Stage, type StageCallbacks, type StageModel, type StageRect, type StageTool, type StageFloorToolEvent } from "./engine";

export type { StageModel, StagePlate, StageLabel, StageRect, StageTool, StageQuality, StageLighting, StageHeat, StagePrism, StagePath, StageActor, StageActorArt, StageBox, StageFloorToolEvent, StageBoxPreview } from "./engine";
export { siteModel, buildingModel, floorModel, parsePick, rackHeight, COUNT_TINT, COUNT_TINT_LABEL, type Pick } from "./models";

const TOP_KEY = "wh3d.topView";

export type Wh3dStageApi = { screenDir: (right: number, up: number) => { x: number; y: number }; focusOn: (x: number, y: number, span?: number) => void; reveal: (x: number, y: number, w: number, d: number, pad: number) => void; pickAt: (clientX: number, clientY: number) => string | null };

export function Warehouse3D({ stageApi, blockedWhy, model, onPick, canPlace, constrainDrag, onDragEnd, onDropBlocked, onDragMove, canResize, onResize, onRotate, canSpin, spinFits, onSpin, onBoxSelect, onOpeningHeight, onDrawWall, boxDraw, drawLine, onDrawBox, onFloorTool, placeAt, onPlace, onPlaceMove, onPlaceCancel, onHover, onContext, tool = "select", toolbox, corner, cornerLeft = false, bare = false, bottomBar, anchorBar, children, className = "" }: {
  /** คำสั่งที่หน้าเรียกใช้ได้ (ทิศบนจอ → ทิศในผัง สำหรับปุ่มลูกศร) */
  stageApi?: { current: Wh3dStageApi | null };
  blockedWhy?: StageCallbacks["blockedWhy"];
  model: StageModel;
  onPick: (pick: string | null, mods: { shift: boolean }) => void;
  canPlace?: (id: string, x: number, y: number) => boolean;
  constrainDrag?: StageCallbacks["constrainDrag"];
  onDragEnd?: (id: string, x: number, y: number) => void;
  onDropBlocked?: StageCallbacks["onDropBlocked"];
  onDragMove?: (id: string | null, x: number, y: number) => void;
  canResize?: (id: string, r: StageRect) => boolean;
  onResize?: (id: string, r: StageRect) => void;
  onRotate?: (id: string) => void;
  /** กดค้างที่ตัวชิ้นแล้วลากวน = หมุน (แบบ The Sims) */
  canSpin?: StageCallbacks["canSpin"];
  spinFits?: StageCallbacks["spinFits"];
  onSpin?: StageCallbacks["onSpin"];
  /** ตีกรอบเลือก (ลากซ้ายบนที่ว่าง) */
  onBoxSelect?: StageCallbacks["onBoxSelect"];
  /** ลากจุดจับบน/ล่างของหน้าต่าง/ประตู */
  onOpeningHeight?: StageCallbacks["onOpeningHeight"];
  onDrawWall?: StageCallbacks["onDrawWall"];
  /** วาดเป็นกล่อง (มุมถึงมุม) · boxDraw คืน null = วาดเป็นเส้นตามเดิม */
  boxDraw?: StageCallbacks["boxDraw"];
  /** เล็งเป็นช่อง (model.drawCell): กรอบเส้นตรงที่จะได้จริง */
  drawLine?: StageCallbacks["drawLine"];
  onDrawBox?: StageCallbacks["onDrawBox"];
  onFloorTool?: (tool: "erase" | "paint", ev: StageFloorToolEvent) => void;
  placeAt?: StageCallbacks["placeAt"];
  onPlace?: StageCallbacks["onPlace"];
  onPlaceMove?: StageCallbacks["onPlaceMove"];
  onPlaceCancel?: () => void;
  /** เมาส์ลอยเหนือชิ้น (ไม่ได้กด) → pick + จุดเมาส์ · null = ออก */
  onHover?: StageCallbacks["onHover"];
  /** เมนูคลิกขวา: คลิกขวาไม่ลาก / นิ้วกดค้าง (ดู StageCallbacks.onContext) · cam = คำสั่งกล้องไว้ใส่ในเมนู */
  onContext?: (pick: string | null, clientX: number, clientY: number, floor: { x: number; y: number } | null, cam: { reset: () => void }) => void;
  tool?: StageTool;
  /** กล่องเครื่องมือลอย (BoardToolbox) — วางในกรอบภาพ */
  toolbox?: ReactNode;
  /** ปุ่มเพิ่มมุมขวาล่าง (เช่น BoardFullscreenButton) */
  corner?: ReactNode;
  /** ปุ่มมุมล่าง (2D/หมุน/ซูม/corner) ไปอยู่ซ้ายแทนขวา — ใช้เมื่อแถบเมนูหน้าอยู่ขวา (เจ้าของขอ 2026-12-18) */
  cornerLeft?: boolean;
  /** ภาพเล็กไม่มีปุ่มมุม (2D/หมุน/ซูม) — เช่น ภาพ 3D ชั้นวางบนการ์ดช่องเก็บหน้านับสต๊อก (2026-12-18) */
  bare?: boolean;
  /** แถบปุ่มลอยกลางล่างของภาพ (กดได้) */
  bottomBar?: ReactNode;
  /** ปุ่มลอยเหนือชิ้นที่เลือก — ตามกล้องเอง (at = จุดบนสุดของชิ้น ม.) */
  anchorBar?: { at: { x: number; y: number; z: number }; node: ReactNode } | null;
  /** ป้ายลอยมุมขวาบนของภาพ (เช่น ระยะห่างตอนลาก) */
  children?: ReactNode;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [top, setTop] = useState(false);
  const [space, setSpace] = useState(false);
  // ค่าล่าสุดของ callback — เครื่องวาดสร้างครั้งเดียว ไม่ต้องสร้างใหม่ทุกครั้งที่หน้า render
  const cb = useRef({ blockedWhy, onPick, canPlace, constrainDrag, onDragEnd, onDropBlocked, onDragMove, canResize, onResize, onRotate, canSpin, spinFits, onSpin, onBoxSelect, onOpeningHeight, onDrawWall, boxDraw, drawLine, onDrawBox, onFloorTool, placeAt, onPlace, onPlaceMove, onPlaceCancel, onHover, onContext });
  cb.current = { blockedWhy, onPick, canPlace, constrainDrag, onDragEnd, onDropBlocked, onDragMove, canResize, onResize, onRotate, canSpin, spinFits, onSpin, onBoxSelect, onOpeningHeight, onDrawWall, boxDraw, drawLine, onDrawBox, onFloorTool, placeAt, onPlace, onPlaceMove, onPlaceCancel, onHover, onContext };
  // หน้าที่เปิดโหมดแพนดอร่าอยู่ (lib/dark-pages) → ฉากโทนทะเลมืด (เฉพาะฉากที่ไม่ได้ตั้งแสงจริง · หน้าอื่นไม่กระทบ)
  const ocean = useDarkModeAttr() === "pandora";
  const shown = useMemo(() => (ocean && !model.sceneTint ? { ...model, sceneTint: "ocean" as const } : model), [model, ocean]);
  const latest = useRef(shown);
  latest.current = shown;
  const effTool: StageTool = space ? "hand" : tool;
  const toolRef = useRef(effTool);
  toolRef.current = effTool;

  useEffect(() => {
    let dead = false;
    loadThree().then((THREE) => {
      if (dead || !host.current) return;
      try {
        stage.current = createStage(host.current, THREE, {
          onPick: (p, m) => cb.current.onPick(p, m),
          canPlace: (id, x, y) => cb.current.canPlace?.(id, x, y) ?? true,
          blockedWhy: (id, x, y) => cb.current.blockedWhy?.(id, x, y) ?? null,
          constrainDrag: (id, x, y, fine) => (cb.current.constrainDrag ? cb.current.constrainDrag(id, x, y, fine) : { x, y }),
          onDragEnd: (id, x, y) => cb.current.onDragEnd?.(id, x, y),
          onDropBlocked: (id, x, y) => cb.current.onDropBlocked?.(id, x, y),
          onDragMove: (id, x, y) => cb.current.onDragMove?.(id, x, y),
          canResize: (id, r) => cb.current.canResize?.(id, r) ?? true,
          onResize: (id, r) => cb.current.onResize?.(id, r),
          onRotate: (id) => cb.current.onRotate?.(id),
          canSpin: (id) => cb.current.canSpin?.(id) ?? false,
          spinFits: (id, t) => cb.current.spinFits?.(id, t) ?? true,
          onSpin: (id, t) => cb.current.onSpin?.(id, t),
          onBoxSelect: (ids, m) => cb.current.onBoxSelect?.(ids, m),
          onOpeningHeight: (id, a, b) => cb.current.onOpeningHeight?.(id, a, b),
          onDrawWall: (r, k, st) => cb.current.onDrawWall?.(r, k, st),
          boxDraw: (a, b, k, sh, st) => cb.current.boxDraw?.(a, b, k, sh, st) ?? null,
          drawLine: (a, b, k, st) => cb.current.drawLine?.(a, b, k, st) ?? null,
          onDrawBox: (a, b, k, st) => cb.current.onDrawBox?.(a, b, k, st),
          onFloorTool: (t, ev) => cb.current.onFloorTool?.(t, ev),
          placeAt: (x, y, fine) => cb.current.placeAt?.(x, y, fine) ?? null,
          onPlace: (x, y, m) => cb.current.onPlace?.(x, y, m),
          onPlaceMove: (x, y) => cb.current.onPlaceMove?.(x, y),
          onPlaceCancel: () => cb.current.onPlaceCancel?.(),
          onHover: (p, x, y) => cb.current.onHover?.(p, x, y),
          onContext: (p, x, y, f) => { const fn = cb.current.onContext; if (!fn) return false; fn(p, x, y, f, { reset: () => stage.current?.resetCamera() }); return true; },
        });
        let saved = false;
        try { saved = window.localStorage.getItem(TOP_KEY) === "1"; } catch { /* เครื่องไม่ให้เก็บค่า */ }
        if (saved) { stage.current.setTopView(true); setTop(true); }
        if (stageApi) stageApi.current = { screenDir: (r, u) => stage.current?.screenDir(r, u) ?? { x: r, y: -u }, focusOn: (x, y, span) => stage.current?.focusOn(x, y, span), reveal: (x, y, w, d, pad) => stage.current?.reveal(x, y, w, d, pad), pickAt: (x, y) => stage.current?.pickAt(x, y) ?? null };
        stage.current.setTool(toolRef.current);
        stage.current.setModel(latest.current);
        setState("ready");
      } catch { setState("error"); }   // เครื่องไม่รองรับ WebGL
    }).catch(() => { if (!dead) setState("error"); });
    return () => { dead = true; stage.current?.dispose(); stage.current = null; };
  }, []);

  useEffect(() => { stage.current?.setModel(shown); }, [shown]);
  useEffect(() => { stage.current?.setTool(effTool); }, [effTool]);
  // เลือกเครื่องมือวาด / ปรับช่องถี่ขึ้น / เปลี่ยนชั้น → ช่องเล็กจนกดยาก = ขยายภาพให้ (ใช้ tool ไม่ใช่ effTool: Space ค้างไม่ทำให้ซูมซ้ำ)
  const drawingCells = (tool === "wall" || tool === "rail") && !!shown.drawCell;
  useEffect(() => { if (drawingCells && state === "ready") stage.current?.zoomToCell(); }, [drawingCells, tool, state, shown.gridStep, shown.viewKey]);
  const anchorEl = useRef<HTMLDivElement>(null), ax = anchorBar?.at.x, ay = anchorBar?.at.y, az = anchorBar?.at.z;
  useEffect(() => { stage.current?.setAnchor(anchorEl.current, ax != null && ay != null && az != null ? { x: ax, y: ay, z: az } : null); }, [state, ax, ay, az, shown]);

  // Space ค้าง = มือชั่วคราว (ไม่ทำงานตอนพิมพ์ในช่อง/มีป๊อปเปิด)
  useEffect(() => {
    const typing = (el: EventTarget | null) => {
      const t = el as HTMLElement | null;
      return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName));
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector("[role='dialog'][aria-modal='true']")) return;
      e.preventDefault();
      if (!e.repeat) setSpace(true);
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpace(false); };
    const blur = () => setSpace(false);
    window.addEventListener("keydown", down); window.addEventListener("keyup", up); window.addEventListener("blur", blur);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", blur); };
  }, []);

  const t = useT();
  const toggleTop = () => {
    const next = !top;
    setTop(next); stage.current?.setTopView(next);
    try { window.localStorage.setItem(TOP_KEY, next ? "1" : "0"); } catch { /* ไม่เป็นไร */ }
  };

  const btn = "flex h-8 min-w-8 items-center justify-center rounded-lg border border-slate-200 bg-white/90 px-1.5 text-slate-700 shadow-sm hover:bg-white";
  return (
    <div className={`relative overflow-hidden rounded-xl bg-gradient-to-b from-slate-50 to-slate-100 ${className}`}>
      <div ref={host} className="absolute inset-0" data-wh3d-stage="" />
      {state === "loading" && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-500">{t("กำลังเตรียมภาพ 3 มิติ…", "Preparing the 3D view…")}</div>}
      {state === "error" && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-slate-600">
          {t("เครื่องนี้แสดงภาพ 3 มิติไม่ได้ (เบราว์เซอร์ไม่รองรับ WebGL) — ลองเปิดด้วย Chrome รุ่นใหม่ หรือดูรายการในแผงข้าง ๆ แทน", "This device can't show 3D (no WebGL). Try a recent Chrome, or use the list in the side panel.")}
        </div>
      )}
      {state === "ready" && children && <div className="pointer-events-none absolute left-2 top-2 z-[5] flex max-w-[calc(100%-4rem)] flex-col items-start gap-1 md:left-auto md:right-2 md:max-w-[60%] md:items-end">{children}</div>}
      {state === "ready" && toolbox}
      {state === "ready" && anchorBar && <div ref={anchorEl} className="absolute left-0 top-0 z-[6] max-w-[calc(100%-1rem)]" style={{ visibility: "hidden" }}>{anchorBar.node}</div>}
      {state === "ready" && bottomBar && <div className="absolute bottom-16 left-1/2 z-[6] flex w-max max-w-[calc(100%-1rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 md:bottom-12">{bottomBar}</div>}
      {state === "ready" && !bare && (
        <div className={`absolute right-2 top-2 z-[5] flex max-h-[calc(100%-5rem)] flex-col items-end gap-1 overflow-y-auto [scrollbar-width:none] md:bottom-2 md:top-auto md:max-h-none md:flex-row md:items-stretch md:overflow-visible ${cornerLeft ? "md:left-2 md:right-auto" : ""}`}>
          <button type="button" className={`${btn} text-xs font-medium`} onClick={toggleTop} title={top ? t("กลับเป็นภาพ 3 มิติ", "Back to 3D") : t("มองจากด้านบน (แปลน 2D)", "Top view (2D plan)")} aria-label={t("สลับ 2D / 3D", "Switch 2D / 3D")}>{top ? "3D" : "2D"}</button>
          {!top && <button type="button" className={`${btn} hidden md:flex`} onClick={() => stage.current?.rotate(-45)} title={t("หมุนซ้าย", "Rotate left")} aria-label={t("หมุนซ้าย", "Rotate left")}><Icon name="chevron-left" /></button>}
          {!top && <button type="button" className={`${btn} hidden md:flex`} onClick={() => stage.current?.rotate(45)} title={t("หมุนขวา", "Rotate right")} aria-label={t("หมุนขวา", "Rotate right")}><Icon name="chevron-right" /></button>}
          <button type="button" className={btn} onClick={() => stage.current?.zoom(0.8)} title={t("ซูมเข้า", "Zoom in")} aria-label={t("ซูมเข้า", "Zoom in")}><Icon name="zoom-in" /></button>
          <button type="button" className={btn} onClick={() => stage.current?.zoom(1.25)} title={t("ซูมออก", "Zoom out")} aria-label={t("ซูมออก", "Zoom out")}><Icon name="zoom-out" /></button>
          <button type="button" className={btn} onClick={() => stage.current?.resetCamera()} title={t("จัดมุมกล้องใหม่", "Reset view")} aria-label={t("จัดมุมกล้องใหม่", "Reset view")}><Icon name="home" /></button>
          {corner}
        </div>
      )}
    </div>
  );
}
