"use client";

/**
 * คิดผ้าก่อนซื้อ — แท็บแรกของหน้า /fabric-calc (เฟส 1 2026-11-13 · เฟส 2 วันเดียวกัน · เลือกแบบจาก widget ทั้งสองรอบ)
 *   โหมด "ผ้าเดียว": ชิ้นตัด (พิมพ์เอง / สูตร BOM ของ SKU / ก๊อปจากใบสั่งผลิตเก่า) × จำนวน → วางชิ้นบนผ้าจริง → ต้องใช้/ควรซื้อ/ต้องซื้อเพิ่ม/งบ
 *   โหมด "ทั้งตระกูล แบ่งสี": family-calc.tsx (Parent SKU → จำนวนต่อสี → รวมผ้าทุกสี)
 *   ค่าตั้ง (ริม ทางผ้า หดตัว ลายซ้ำ เว้น เผื่อเสีย หน่วยซื้อ ปัดขึ้น ความยาวม้วน) ใช้ชุดเดียวกันทั้งสองโหมด
 *   บันทึก/เปิดกลับ/แชร์ลิงก์: saved-calcs.tsx (ตาราง fabric_buy_calcs)
 *   รอบ 3 (2026-11-13): ปุ่มแก้สูตร BOM (BomEditorModal) · ป้าย คาดการณ์/วัดจริงแล้ว (cut-check.tsx · ตาราง fabric_cut_checks) · ราคาผ้าชัด ๆ
 *     · ใบพิมพ์วิธีตัด (lib/fabric-cut-sheet) · เลขชิ้นในผัง · ชิ้นทรงพิเศษ: วาดเอง (ShapeEditor) + วางตามรูปจริง (NestPanel → buyFromLength)
 *   รอบ 4: ปรับทรงรายแถว (กดรูปทรงหลังชื่อ / ปุ่มปรับทรง) · ถ่ายรูปแบบกระดาษ (PhotoModal traceOnly → ตรวจในตัววาด) · กล่องวิธีใช้ · ชื่อชิ้นจาก BOM (piece_name)
 * ของกลาง: calcFabricBuy/compareWidths/piecesFromMoBlocks (lib/fabric-buy → packFabric) · FabricLayoutPreview · ComponentPicker · SkuPicker · MoMultiPickerModal · MiniTable · addToPrCart · พิมพ์ผ่าน FabricPrintSetup (print-setup.tsx → PrintSetupDialog กลาง) · useToast
 */
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { ComponentPicker, type BomComponent } from "@/components/material-picker";
import { MoMultiPickerModal } from "@/components/mo-picker";
import { FabricLayoutPreview } from "@/components/design-sheet-detail/fabric-layout-preview";
import { layoutPieceCheck } from "@/lib/fabric-calc";
import { BomEditorModal } from "@/components/bom-editor-modal";
import type { EditorPiece, ShapeEditorResult } from "@/components/pattern-sheet/shape-editor";
import type { NestResult } from "@/lib/pattern-nest";
import { nestItemsFromPieces, panelNestToFabric, rollNestToFabric, type NestPanelsResult } from "@/lib/fabric-nest";
import type { FabricResult } from "@/lib/fabric-calc";
import { pieceLegend, pieceNumbers, planCutMarkers, type CutSheetInput } from "@/lib/fabric-cut-sheet";
import { addToPrCart } from "@/lib/pr-cart";
import { layoutSheetLen, adjustedPieces, buyFromLength, calcFabricBuy, maxQtyForFabric, nextRoundQty, type ReverseResult, type FixAction, compareWidths, convertLength, cutCheckState, piecesFingerprint, piecesFromMoBlocks, unitFromUomName, type BuyInput, type BuyPiece, type BuyRound, type BuyUnit, type WidthCompareRow } from "@/lib/fabric-buy";
import type { FabricPrintItem } from "@/lib/fabric-buy-print";
import { FabricPrintSetup } from "./print-setup";
import { YARD_CM } from "@/lib/fabric-calc";
import type { PlanGroupInput } from "@/lib/fabric-plan";
import type { FabricPlanMo } from "@/app/api/mo/fabric-plan/route";
import type { FabricBuyCalcRow } from "@/app/api/fabric-buy-calcs/route";
import { Card, Field, FixBox, Group, Metric, Num, Seg, StepBar, fmt, gotoFix, inputCls, panelOf, textCls, unitComparable, type FabricSettings } from "./buy-ui";
import { useUserPref } from "@/lib/use-user-pref";
import { SHAPE_MODES, parseShapeMode, type Pt, type ShapeMode } from "@/lib/piece-outline";
import { usePageOwnsBottomBar } from "@/lib/app-shell-bar";
import { useMediaQuery } from "@/lib/use-media-query";
import { PaneGrip, usePaneWidth } from "@/components/split-panes/pane-resizer";
import { FamilyCalc, emptyFamily, type FamilyState, type FamilySummary, type OpenSingleArgs } from "./family-calc";
import { SavedCalcsBar, type SavePack } from "./saved-calcs";
import { BomPickModal, bomLabel, fabricsFromBom, type BomHead, type SrcFabric } from "./bom-pick";
import { FreeTextPicker } from "@/components/free-text-picker";
import { CutStatusBadge, MeasureModal, useCutChecks, type MeasureTarget } from "./cut-check";
import { DesignSheetPickerModal, type PickedDesignSheet } from "@/components/design-sheet-picker";
import { nameFromKey, sheetFabrics, type SheetCostLine } from "@/lib/fabric-buy-sheet";
import { CostMaterialPicker, costPriceOptions, loadCostMats, type CostMat, type CostPriceKind } from "./cost-material-pick";
import { QuickFabricCalc, QUICK_HANDOFF_KEY, type QuickSend } from "./quick-calc";

// ตัววาดชิ้นขนาดจริง (ของกลาง · หนัก) — โหลดเมื่อกดเปิดเท่านั้น
const ShapeEditor = dynamic(() => import("@/components/pattern-sheet/shape-editor").then((m) => m.ShapeEditor), { ssr: false });
// ลอกเส้นจากรูปแบบกระดาษ (ของสตูดิโอแพทเทิร์น · ในเครื่อง ไม่ใช้ AI) — โหลดเมื่อกด
const PhotoModal = dynamic(() => import("@/components/pattern-studio/photo-modal").then((m) => m.PhotoModal), { ssr: false });

/** ชิ้นสี่เหลี่ยมในตาราง → ชิ้นของตัววาด (ไว้ปรับทรงรายแถว) */
const rectEditorPiece = (p: BuyPiece): EditorPiece => ({ shape: { k: "rect", x: 0, y: 0, w: p.width_cm || 10, h: p.length_cm || 10 }, count: Math.max(1, Math.round(p.per_unit || 1)), allow: 0, name: p.label || "" });

/** รูปทรงเล็ก ๆ หลังชื่อชิ้น (เส้นรอบจริง หรือสี่เหลี่ยมตามสัดส่วน) */
function ShapeThumb({ p }: { p: BuyPiece }) {
  const w = p.width_cm > 0 ? p.width_cm : 1, h = p.length_cm > 0 ? p.length_cm : 1;
  const k = Math.min(26 / w, 20 / h);
  const pts = p.outline && p.outline.length >= 3 ? p.outline.map(([x, y]) => `${(x * k + 1).toFixed(1)},${(y * k + 1).toFixed(1)}`).join(" ") : null;
  return (
    <svg width={28} height={22} viewBox="0 0 28 22" className="shrink-0" aria-hidden>
      {pts ? <polygon points={pts} fill="#ddd6fe" stroke="#7c3aed" strokeWidth={1} /> : <rect x={1} y={1} width={Math.max(1, w * k)} height={Math.max(1, h * k)} fill="#e0e7ff" stroke="#6366f1" strokeWidth={1} />}
    </svg>
  );
}

let _k = 0;
const newPiece = (p?: Partial<BuyPiece>): BuyPiece => ({ label: "", width_cm: 0, length_cm: 0, per_unit: 1, no_rotate: false, ...p, total: undefined, key: `p${_k++}` });   // key ใหม่เสมอ (ก๊อปชิ้น = แถวใหม่) · ไม่พกยอดรวมจากโหมดตระกูล
const QUICK_WIDTHS = [110, 137, 147, 150, 160];   // หน้ากว้างที่พบบ่อย (ซม.) — 137 ≈ 54" · 147 ≈ 58"

/** ผ้าให้เลือก (จากสูตร หรือจากใบสั่งผลิตเก่า) → กดแล้วได้ชิ้นตัด */
type Origin = { product_sku: string; component_sku: string; mo_no?: string | null; mo_qty?: number };
type Mode = "single" | "family";

export function FabricBuyCalc() {
  const toast = useToast();
  const [mode, setMode] = useState<Mode>("single");
  // ── ชิ้นตัด ──
  const [pieces, setPieces] = useState<BuyPiece[]>([newPiece()]);
  const [source, setSource] = useState<string | null>(null);        // "สูตร BOM-XXX" — โชว์/พิมพ์ว่าชิ้นมาจากไหน
  const [srcPanel, setSrcPanel] = useState<"" | "bom" | "mo" | "ds">("");
  const [dsPick, setDsPick] = useState(false);                        // ป๊อปเลือกใบงาน Design Dashboard
  const [curSheet, setCurSheet] = useState<PickedDesignSheet | null>(null);   // ใบออกแบบที่ดึงชิ้นมา (ตั้งชื่ออัตโนมัติ · คิดทุกผ้า)
  const [bomPick, setBomPick] = useState(false);   // ป๊อปดึงจากสูตร BOM (ค้นจากใบสั่งงาน · 2026-11-14)
  const [srcFabrics, setSrcFabrics] = useState<SrcFabric[] | null>(null);
  const [srcBusy, setSrcBusy] = useState(false);
  const [moPick, setMoPick] = useState(false);
  const [curBom, setCurBom] = useState<BomHead | null>(null);        // สูตรที่ดึงชิ้นมา (ไว้กดแก้สูตร)
  const [bomEdit, setBomEdit] = useState<string | null>(null);       // รหัสสินค้าที่เปิดตัวทำสูตรอยู่
  const [origin, setOrigin] = useState<Origin | null>(null);         // สินค้า + ผ้า ของชิ้นชุดนี้ (ไว้ผูกผลวัดจริง)
  const [shapeOpen, setShapeOpen] = useState(false);
  const [shapeInit, setShapeInit] = useState<EditorPiece[] | null>(null);   // ชิ้นตั้งต้นของตัววาด (จากรูปถ่าย / แถวที่กดปรับทรง) · null = ชิ้นทรงพิเศษที่มีอยู่
  const [rowEdit, setRowEdit] = useState<string | null>(null);             // แถวที่กำลังปรับทรง
  const [photoOpen, setPhotoOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  // แผงผลด้านขวา ลากปรับกว้างได้ · จำต่อคน (เจ้าของขอ 2026-12-01)
  const sumPane = usePaneWidth("fabric_buy_summary_pane", 380, 240, 900);   // คอลัมน์ขวา = ผังการวาง (เจ้าของขอ 2026-12-01 แบบ B)
  const wide = useMediaQuery("(min-width: 1024px)");                         // ผังอยู่ขวา (จอกว้าง) หรือล่างสุด (จอแคบ) — วาดที่เดียว ไม่คิดซ้ำ
  const sumRef = useRef<HTMLElement>(null);
  const [sumH, setSumH] = useState(0);                                        // ความสูงแถบสรุปที่ติดด้านบน → ผังขวาติดต่อจากนั้น
  const [winH, setWinH] = useState(900);
  useEffect(() => {
    const el = sumRef.current;
    const onWin = () => setWinH(window.innerHeight);
    onWin(); window.addEventListener("resize", onWin);
    const ro = el ? new ResizeObserver(() => setSumH(el.offsetHeight)) : null;
    if (el && ro) ro.observe(el);
    return () => { window.removeEventListener("resize", onWin); ro?.disconnect(); };
  }, [mode]);
  const layoutMaxH = Math.max(320, winH - 110);   // สรุปไม่ลอยแล้ว (เจ้าของขอ 2026-12-01) → ผังขวาสูงเกือบเต็มจอ
  const [layoutFull, setLayoutFull] = useState(false);   // ผังการวางเต็มจอ
  // ผังโชว์ทรง: สี่เหลี่ยม / ทรงจริง / ทั้งคู่ (ค่าเริ่มทั้งคู่ · จำต่อคน · เจ้าของขอ 2026-12-01)
  const [shapeMode, setShapeMode] = useUserPref<ShapeMode>("fabric_layout_shape_mode", "both", parseShapeMode);
  const [fullZoom, setFullZoom] = useState(1);
  const [calcCur, setCalcCur] = useState<{ id: string; name: string } | null>(null);   // ชุดที่บันทึก/เปิดอยู่ → QR ในใบพิมพ์
  // ── วางแบบ: กรอบสี่เหลี่ยม / ตามทรงจริง / อัตโนมัติ (คุ้มสุด) — เจ้าของเลือก 2026-12-02 · ค่าเริ่มอัตโนมัติ · จำต่อคน ──
  type NestMode = "box" | "nest" | "auto";
  const [nestMode, setNestMode] = useUserPref<NestMode>("fabric_layout_nest_mode", "auto", (v) => (v === "box" || v === "nest" || v === "auto" ? v : null));
  const [tsNest, setTsNest] = useState<{ sig: string; fab: FabricResult; usedCm: number; sheets: number | null; approx: boolean; failed: string[] } | null>(null);
  const [tsBusy, setTsBusy] = useState<number | null>(null);   // กำลังวางทรงจริง (แผ่นที่ทำไปแล้ว)
  const tsWorker = useRef<Worker | null>(null);
  const [measure, setMeasure] = useState<MeasureTarget | null>(null);
  // ขั้นตอน ① ชิ้นตัด → ② ผ้า + ค่าตั้ง → ③ ผล + ซื้อ (เจ้าของขอ 2026-11-13 "ทำเป็น flow ขั้นตอน 1,2,3" · iPad แนวนอน)
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const stepTop = useRef<HTMLDivElement>(null);
  const goStep = (n: 1 | 2 | 3) => { setStep(n); requestAnimationFrame(() => stepTop.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })); };
  // ── จำนวน + ผ้า ──
  const [qtyIn, setQty] = useState(100);
  // คำนวณย้อนกลับ (เจ้าของเลือก 2026-12-02): "ผลิตกี่ใบ → ต้องซื้อกี่หลา" / "ผ้ามีเท่านี้ → ทำได้กี่ใบ"
  const [calcDir, setCalcDir] = useState<"buy" | "have">("buy");
  const [have, setHave] = useState(0);   // ผ้าที่มี (หน่วยซื้อ · ผ้าผืน = ผืน)
  const [revBump, setRevBump] = useState<{ base: ReverseResult; q: number; fit: number; lock: boolean; n: number } | null>(null);   // วางทรงจริงได้มากกว่าแบบกรอบ → ลองจำนวนที่มากขึ้น
  const [fabric, setFabric] = useState<BomComponent | null>(null);
  // ผ้าจาก "วัตถุดิบที่ตีราคา" (2026-12-02) — ใช้คู่/แทน SKU · ผูก SKU ตัวเดียว = fabric เป็น SKU นั้นด้วย (ได้สต็อก)
  const [costMat, setCostMat] = useState<CostMat | null>(null);
  const [costKind, setCostKind] = useState<CostPriceKind>("set");
  const [fabricSrc, setFabricSrc] = useState<"sku" | "cost">("sku");
  const [face, setFace] = useState(150);
  const [form, setForm] = useState<"roll" | "sheet">("roll");
  const [sheetLen, setSheetLen] = useState(0);
  const [price, setPrice] = useState(0);
  // ── ค่าตั้งที่ใช้ทั้งสองโหมด ──
  const [trim, setTrim] = useState(3);
  const [rotate, setRotate] = useState(true);
  const [shrink, setShrink] = useState(0);
  const [repeat, setRepeat] = useState(0);
  const [gap, setGap] = useState(1);   // ค่าเริ่ม 1 ซม. (เจ้าของสั่ง 2026-12-01)
  const [waste, setWaste] = useState(3);
  const [unit, setUnit] = useState<BuyUnit>("yd");
  const [round, setRound] = useState<BuyRound>("unit");
  const [rollLen, setRollLen] = useState(50);
  // ── ตัดเป็นแผ่นก่อน (ใช้บล็อกตัด · เจ้าของขอ 2026-12-01) — ค่าเริ่มจำต่อคน ──
  type PanelPref = { on: boolean; max: number; edge: number };
  const [panelPref, savePanelPref] = useUserPref<PanelPref>("fabric_panel_defaults", { on: false, max: 100, edge: 1.5 }, (v) => {
    const o = v as Partial<PanelPref> | null;
    return o && typeof o.max === "number" ? { on: !!o.on, max: o.max, edge: Number(o.edge) || 0 } : null;
  });
  const [panelOn, setPanelOnS] = useState(false);
  const [panelMax, setPanelMaxS] = useState(100);
  const [panelEdge, setPanelEdgeS] = useState(1.5);
  const [panelLen, setPanelLen] = useState<number | null>(null);   // ผู้ใช้เลือกความยาวแผ่นเอง (null = ระบบเลือกตัวคุ้มสุด)
  void savePanelPref;   // ค่าเดิม (ก่อนมีชุดค่าเริ่มต้น) — อ่านอย่างเดียวเป็นชั้นล่างสุด
  const setPanel = (p: Partial<PanelPref>) => {
    const next = { on: p.on ?? panelOn, max: p.max ?? panelMax, edge: p.edge ?? panelEdge };
    setPanelOnS(next.on); setPanelMaxS(next.max); setPanelEdgeS(next.edge); setPanelLen(null);
  };
  // ── ปุ่มในกล่องเตือน "คิดไม่ได้" (2026-12-03): แก้ทันที (ย้อนได้ 10 วิ) / พาไปช่องที่ต้องแก้ ──
  const onFix = (a: FixAction) => {
    if (a.kind === "goto") {
      setStep(a.target === "piece" || a.target === "pieces" ? 2 : 1);
      void gotoFix(a.target, a.piece_key).then((ok) => { if (!ok) toast.info("ช่องนี้แก้ที่หน้าคิดทีละผ้า — กดชื่อผ้าในตารางเพื่อเปิด"); });
      return;
    }
    const pt = a.patch;
    const prev = { on: panelOn, max: panelMax, edge: panelEdge, len: panelLen, rotate, trim, pieces };
    if (pt.panel_max != null || pt.panel_off) setPanel({ ...(pt.panel_max != null ? { max: pt.panel_max } : {}), ...(pt.panel_off ? { on: false } : {}) });
    if (pt.allow_rotate) setRotate(true);
    if (pt.trim_cm != null) setTrim(pt.trim_cm);
    if (pt.piece_rotate) setPieces((ps) => ps.map((x) => (x.key === pt.piece_rotate ? { ...x, no_rotate: false, match: false } : x)));
    toast.action(`แก้แล้ว: ${a.label}`, "ย้อนกลับ", () => {
      setPanelOnS(prev.on); setPanelMaxS(prev.max); setPanelEdgeS(prev.edge); setPanelLen(prev.len);
      setRotate(prev.rotate); setTrim(prev.trim); setPieces(prev.pieces);
    });
  };
  // ทั้งตระกูล: ชิ้น/หน้ากว้างมาจากสูตรของแต่ละผ้า → ปุ่มที่ใช้ได้คือค่าตั้งรวม (ริม · ทางผ้า · ตัดเป็นแผ่น)
  const famFix = (a: FixAction) => onFix(a);
  // ── สต็อก (หน่วยของ SKU) ──
  const [stockRaw, setStockRaw] = useState<number | null>(null);
  const [stockErr, setStockErr] = useState("");
  // ── เทียบหน้ากว้าง ──
  const [widths, setWidths] = useState<{ key: string; face: number; price: number }[]>([]);
  // ── โหมดทั้งตระกูล (เก็บไว้ที่นี่เพื่อบันทึก) ──
  const famRef = useRef<FamilyState>(emptyFamily());
  const famSumRef = useRef<FamilySummary>({ fabrics: 0, qty: 0, cost_buy: 0, short: 0 });
  const [famInit, setFamInit] = useState<FamilyState>(emptyFamily());
  const [famKey, setFamKey] = useState(0);
  const onFamState = useCallback((s: FamilyState) => { famRef.current = s; }, []);
  const onFamSummary = useCallback((s: FamilySummary) => { famSumRef.current = s; }, []);

  // ── ชุดค่าเริ่มต้นของค่าตั้งผ้า (เจ้าของขอ 2026-12-01): ของระบบ ← ของบริษัท (ui_config fabric_calc_defaults · ต้องสิทธิ์แก้) ← ของฉัน (user pref) ──
  const { can } = useAuth();
  const canCompany = can("products.edit");
  type CalcDefaults = { trim: number; rotate: boolean; shrink: number; gap: number; waste: number; unit: BuyUnit; round: BuyRound; rollLen: number; panelOn: boolean; panelMax: number; panelEdge: number; shapeMode: ShapeMode };
  const BUILTIN: CalcDefaults = { trim: 3, rotate: true, shrink: 0, gap: 1, waste: 3, unit: "yd", round: "unit", rollLen: 50, panelOn: false, panelMax: 100, panelEdge: 1.5, shapeMode: "both" };
  const cleanDef = (v: unknown): Partial<CalcDefaults> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Partial<CalcDefaults>) : null);
  const [myDef, saveMyDef] = useUserPref<Partial<CalcDefaults>>("fabric_calc_defaults_mine", {}, cleanDef);
  const [coDef, setCoDef] = useState<Partial<CalcDefaults> | null>(null);   // null = ยังโหลดไม่เสร็จ
  useEffect(() => {
    let alive = true;
    apiFetch("/api/ui-config?key=fabric_calc_defaults", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (alive) setCoDef(cleanDef(j.value) ?? {}); }).catch(() => { if (alive) setCoDef({}); });
    return () => { alive = false; };
  }, []);
  const effDef: CalcDefaults = { ...BUILTIN, panelOn: panelPref.on, panelMax: panelPref.max, panelEdge: panelPref.edge, ...(coDef ?? {}), ...myDef };
  const curDef: CalcDefaults = { trim, rotate, shrink, gap, waste, unit, round, rollLen, panelOn, panelMax, panelEdge, shapeMode };
  const chg = (k: keyof CalcDefaults) => curDef[k] !== effDef[k];
  const applyDef = (d: CalcDefaults) => {
    setTrim(d.trim); setRotate(d.rotate); setShrink(d.shrink); setGap(d.gap); setWaste(d.waste); setUnit(d.unit); setRound(d.round); setRollLen(d.rollLen);
    setPanelOnS(d.panelOn); setPanelMaxS(d.panelMax); setPanelEdgeS(d.panelEdge); setPanelLen(null);
    if (d.shapeMode !== shapeMode) setShapeMode(d.shapeMode);
  };
  // ใช้ค่าเริ่มต้นตอนเปิดหน้า · ค่าที่มาทีหลัง (จากเซิร์ฟเวอร์) ใช้ต่อเมื่อผู้ใช้ยังไม่ได้แก้อะไร และยังไม่ได้เปิดชุดที่บันทึกไว้
  const appliedDef = useRef<string | null>(null);
  const effKey = JSON.stringify(effDef);
  useEffect(() => {
    if (coDef === null || calcCur) return;
    const untouched = appliedDef.current === null || appliedDef.current === JSON.stringify(curDef);
    if (untouched && appliedDef.current !== effKey) { applyDef(effDef); appliedDef.current = effKey; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effKey, coDef === null, calcCur]);
  const [coConfirm, setCoConfirm] = useState(false);
  const saveMine = () => {
    const prev = myDef;
    saveMyDef(curDef); appliedDef.current = JSON.stringify(curDef);
    toast.undo("บันทึกเป็นค่าเริ่มต้นของคุณแล้ว — เปิดหน้าใหม่จะได้ค่านี้", () => saveMyDef(prev));
  };
  const clearMine = () => { const prev = myDef; saveMyDef({}); toast.undo("ล้างค่าของคุณแล้ว — ใช้ค่าของบริษัท", () => saveMyDef(prev)); };
  const putCompany = async (v: Partial<CalcDefaults>) => {
    const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "fabric_calc_defaults", value: v }) }).then((x) => x.json()).catch(() => ({ error: "บันทึกไม่สำเร็จ" }));
    if (r.error) { toast.error(r.error === "forbidden" ? "ไม่มีสิทธิ์ตั้งค่าของบริษัท" : r.error); return false; }
    setCoDef(v); return true;
  };
  const saveCompany = async () => {
    setCoConfirm(false);
    const prev = coDef ?? {};
    if (await putCompany(curDef)) toast.undo("ตั้งเป็นค่าเริ่มต้นของบริษัทแล้ว (ทุกคนที่ยังไม่ได้ตั้งค่าของตัวเอง)", () => void putCompany(prev));
  };
  const nChg = (Object.keys(BUILTIN) as (keyof CalcDefaults)[]).filter(chg).length;
  const defaultsBar = (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12px]">
      <b className="font-semibold text-slate-600">ค่าตั้งผ้า</b>
      <span className="text-slate-400">{nChg ? <>แก้จากค่าเริ่มต้น {nChg} ช่อง <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500 align-middle" /></> : Object.keys(myDef).length ? "ใช้ค่าเริ่มต้นของคุณ" : Object.keys(coDef ?? {}).length ? "ใช้ค่าเริ่มต้นของบริษัท" : "ใช้ค่าเริ่มต้นของระบบ"}</span>
      <span className="ml-auto flex flex-wrap gap-1.5">
        {nChg > 0 && <button type="button" onClick={() => applyDef(effDef)} className="h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-600 hover:bg-slate-50">กลับค่าเริ่มต้น</button>}
        <button type="button" onClick={saveMine} className="inline-flex h-7 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-indigo-700 hover:bg-indigo-100"><Icon name="save" /> บันทึกเป็นค่าเริ่มต้นของฉัน</button>
        {Object.keys(myDef).length > 0 && <button type="button" onClick={clearMine} className="h-7 rounded-lg px-2 text-slate-500 hover:bg-slate-100" title="เลิกใช้ค่าของฉัน กลับไปใช้ค่าของบริษัท">ล้างค่าของฉัน</button>}
        {canCompany && <button type="button" onClick={() => setCoConfirm(true)} className="h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-600 hover:bg-slate-50">ตั้งเป็นค่าของบริษัท</button>}
      </span>
    </div>
  );

  const settings: FabricSettings = useMemo(() => ({ trim, rotate, shrink, repeat, gap, waste, unit, round, rollLen, panelOn, panelMax, panelEdge }), [trim, rotate, shrink, repeat, gap, waste, unit, round, rollLen, panelOn, panelMax, panelEdge]);

  const stockUnit = unitFromUomName(fabric?.uom_name);
  const unitOk = unitComparable(fabric?.uom_name, form);
  const stock = stockRaw == null || !unitOk ? 0 : form === "roll" && stockUnit ? convertLength(stockRaw, stockUnit, unit) : stockRaw;

  // โหลดสต็อกเมื่อเลือกผ้า
  useEffect(() => {
    setStockRaw(null); setStockErr("");
    if (!fabric?.id) return;
    let alive = true;
    apiFetch(`/api/inventory/sku-stock?ids=${encodeURIComponent(fabric.id)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => { if (!alive) return; if (j.error) { setStockErr(j.error); return; } setStockRaw(Number(j.data?.[0]?.qty_on_hand) || 0); })
      .catch(() => { if (alive) setStockErr("โหลดสต็อกไม่สำเร็จ"); });
    return () => { alive = false; };
  }, [fabric?.id]);

  const pickFabric = (c: BomComponent, keepCost = false) => {
    setFabric(c);
    if (!keepCost) setCostMat(null);
    const sheetForm = c.supply_form === "sheet" || (!c.fabric_width_cm && Number(c.sheet_width_cm) > 0 && Number(c.sheet_length_cm) > 0);
    if (sheetForm) { setForm("sheet"); setFace(Number(c.sheet_width_cm) || 0); setSheetLen(Number(c.sheet_length_cm) || 0); setTrim(0); }   // ผืน (PU/ตัวเสริม) ส่วนใหญ่ไม่มีริม
    else { setForm("roll"); if (Number(c.fabric_width_cm) > 0) setFace(Number(c.fabric_width_cm)); }
    const u = unitFromUomName(c.uom_name);
    if (u) setUnit(u);
    // ราคาต้นทุนของ SKU เป็นราคาต่อหน่วยของ SKU — เติมให้เฉพาะเมื่อหน่วยตรงกับหน่วยซื้อ (cm²/kg = ไม่เติม ให้กรอกเอง)
    if (Number(c.standard_price) > 0 && unitComparable(c.uom_name, sheetForm ? "sheet" : "roll")) setPrice(Number(c.standard_price));
    else setPrice(0);
  };
  const pickFabricByCode = async (code: string) => {
    if (!code || code.startsWith("(")) return;
    try {
      const j = await apiFetch(`/api/bom/components?search=${encodeURIComponent(code)}&limit=5`).then((r) => r.json());
      const hit = ((j.data ?? []) as BomComponent[]).find((c) => c.code === code);
      if (hit) pickFabric(hit);
    } catch { /* ไม่เจอผ้า = ผู้ใช้เลือกเอง */ }
  };

  // ── เลือกผ้าจากวัตถุดิบที่ตีราคา: หน้ากว้าง + ราคา (เลือกชนิดราคาได้) · ผูก SKU ตัวเดียว → ดึง SKU นั้นมาด้วย (สต็อก) ──
  const applyCostMat = async (m: CostMat, kind?: CostPriceKind) => {
    const opts = costPriceOptions(m);
    const k = kind && opts.some((o) => o.key === kind) ? kind : opts[0]?.key ?? "set";
    const priceV = opts.find((o) => o.key === k)?.value ?? 0;
    setCostMat(m); setCostKind(k); setFabricSrc("cost");
    const codes = m.sku_codes ?? [];
    let linked: BomComponent | null = null;
    if (codes.length === 1) {
      try {
        const j = await apiFetch(`/api/bom/components?search=${encodeURIComponent(codes[0])}&limit=5`).then((r) => r.json());
        linked = ((j.data ?? []) as BomComponent[]).find((c) => c.code === codes[0]) ?? null;
      } catch { /* ไม่มี SKU = ไม่หักสต็อก */ }
    }
    if (linked) pickFabric(linked, true); else setFabric(null);
    // ค่าจากวัสดุตีราคาชนะ (ผู้ใช้เลือกตัวนี้)
    setForm("roll");
    if (Number(m.face_width_cm) > 0) setFace(Number(m.face_width_cm));
    if (/เมตร|^m$/i.test(m.uom ?? "")) setUnit("m"); else setUnit("yd");
    setPrice(priceV);
  };

  // วัสดุจากใบออกแบบไม่มีรหัส → ค้นด้วยชื่อ ใช้เฉพาะตัวที่ชื่อตรงเป๊ะ (ไม่เดา)
  const pickFabricByName = async (name: string) => {
    const nm = name.trim().toLowerCase();
    if (!nm) return;
    // ชื่อวัสดุในใบงานมาจากรายการวัตถุดิบที่ตีราคา → จับคู่ตรงนั้นก่อน (แม่นกว่า)
    try {
      const cm = await loadCostMats();
      const hitCost = cm.restricted ? null : cm.items.find((m) => m.name.trim().toLowerCase() === nm);
      if (hitCost) { await applyCostMat(hitCost); return; }
    } catch { /* ไปค้นในคลังต่อ */ }
    try {
      const j = await apiFetch(`/api/bom/components?search=${encodeURIComponent(name.trim())}&limit=10`).then((r) => r.json());
      const hit = ((j.data ?? []) as BomComponent[]).find((c) => (c.name ?? "").trim().toLowerCase() === nm);
      if (hit) pickFabric(hit); else toast.success(`ไม่พบผ้าชื่อ “${name}” ในคลัง — เลือกผ้าเองที่ขั้น 2 (ได้ราคา/สต็อก)`);
    } catch { /* ผู้ใช้เลือกเอง */ }
  };

  // ── ดึงจากใบงาน Design Dashboard (บรรทัดตีราคาที่มี กว้าง × ยาว × ชิ้น) ──
  const loadSheet = async (sh: PickedDesignSheet) => {
    setDsPick(false); setSrcBusy(true); setSrcFabrics(null); setSrcPanel("ds"); setCurBom(null); setCurSheet(sh);
    try {
      const j = await apiFetch(`/api/design-sheets/${encodeURIComponent(sh.id)}/cost-lines`, { cache: "no-store" }).then((r) => r.json());
      if (j.restricted) { toast.error("ไม่มีสิทธิ์ดูตีราคา — ขนาดชิ้นอยู่ในตารางตีราคาของใบงาน"); setSrcFabrics([]); return; }
      if (j.error) { toast.error(j.error); return; }
      const list = sheetFabrics((j.data ?? []) as SheetCostLine[]);
      setSrcFabrics(list.map((f) => ({ sku: f.sku, name: f.name, note: f.note, pieces: f.pieces, face: f.face })));
      setSource(`ใบออกแบบ ${sh.code} ${sh.name}`.trim());
    } catch { toast.error("โหลดใบงานไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setSrcBusy(false); }
  };
  // คิดทุกผ้าในใบนี้พร้อมกัน → โหมดทั้งตระกูล (1 แถว = แท็บ / สี ในใบงาน)
  const sheetToFamily = () => {
    if (!curSheet) return;
    const init: FamilyState = { ...emptyFamily(), sheet: { id: curSheet.id, code: curSheet.code, name: curSheet.name } };
    famRef.current = init; setFamInit(init); setFamKey((k) => k + 1); setMode("family");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ── คิดเร็ว → ส่งเข้าคิดละเอียด ──
  const fromQuick = (q: QuickSend) => {
    setPieces(q.pieces.map((x) => newPiece(x))); setFace(q.face); setForm("roll"); setQty(q.qty); setSource("คิดเร็ว"); setOrigin(null); setCostMat(null); setCurBom(null); setCurSheet(null);
    setMode("single"); goStep(1);
    toast.success("ยกชิ้นจากคิดเร็วมาแล้ว — เลือกผ้า/ราคาต่อที่ขั้น 2");
  };

  // คิดเร็วจากแท็บสูตร BOM ฝากค่าไว้ → หยิบมาใช้ครั้งเดียว
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(QUICK_HANDOFF_KEY);
      if (!raw) return;
      sessionStorage.removeItem(QUICK_HANDOFF_KEY);
      const q = JSON.parse(raw) as QuickSend;
      if (Array.isArray(q.pieces) && q.pieces.length) fromQuick(q);
    } catch { /* ค่าเสีย = ข้าม */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // เปลี่ยนหน่วยซื้อ → แปลงราคา/ความยาวม้วนตาม (ราคาต่อหลา ↔ ต่อเมตร)
  const changeUnit = (u: BuyUnit) => {
    if (u === unit) return;
    const k = u === "m" ? 100 / YARD_CM : YARD_CM / 100;   // ราคาต่อหน่วยใหม่ = ราคาเดิม × (cm หน่วยใหม่ / cm หน่วยเดิม)
    setPrice((p) => Math.round(p * k * 100) / 100);       // 85 บาท/หลา → 92.96 บาท/เมตร
    setRollLen((l) => Math.round((l / k) * 100) / 100);   // 50 หลา → 45.72 เมตร
    setHave((h) => Math.round((h / k) * 100) / 100);       // ผ้าที่มี แปลงหน่วยตาม
    setUnit(u);
  };

  // ── ดึงจากสูตร BOM: ป๊อปค้นจากใบสั่งงาน (bom-pick.tsx) → เลือกสินค้า → เลือกผ้าในสูตร ──
  const onBomPicked = ({ bom, fabric, qty: q }: { bom: BomHead; fabric: SrcFabric; qty: number | null }) => {
    setBomPick(false); setCurBom(bom); setCurSheet(null); setSource(bomLabel(bom)); setSrcFabrics(null);
    if (q && q > 0) setQty(q);
    useSrcFabric(fabric);
  };
  const loadBom = async (b: BomHead): Promise<SrcFabric[]> => {
    setSrcBusy(true); setSrcFabrics(null); setCurBom(b);
    try {
      const list = await fabricsFromBom(b);
      setSrcFabrics(list);
      setSource(bomLabel(b));
      return list;
    } catch { toast.error("โหลดสูตรไม่สำเร็จ ลองใหม่อีกครั้ง"); return []; }
    finally { setSrcBusy(false); }
  };
  // ปิดตัวทำสูตร → ถ้าบันทึกแล้ว ดึงชิ้นของผ้าเดิมใหม่ให้เอง
  const afterBomEdit = async (changed: boolean) => {
    setBomEdit(null);
    if (!changed || !curBom) return;
    const list = await loadBom(curBom);
    const same = origin ? list.find((x) => x.sku === origin.component_sku) : null;
    if (same) { setPieces(same.pieces.map((p) => newPiece(p))); setSource((s) => `${s ?? ""} · ${same.name}`); setSrcPanel(""); toast.success("ดึงชิ้นตัดใหม่จากสูตรที่แก้แล้ว"); }
    else { setSrcPanel("bom"); toast.success("บันทึกสูตรแล้ว — เลือกผ้าเพื่อดึงชิ้นใหม่"); }
  };
  // ── ก๊อปจากใบสั่งผลิตเก่า: ผังที่ระบบเคยวางไว้ของใบนั้น (lay_layout) ÷ จำนวนในใบ = ชิ้นต่อใบ ──
  const loadMo = async (moNo: string) => {
    setSrcBusy(true); setSrcFabrics(null); setSrcPanel("mo"); setCurBom(null); setCurSheet(null);
    try {
      const j = await apiFetch(`/api/mo/fabric-plan?mo_nos=${encodeURIComponent(moNo)}`).then((r) => r.json());
      if (j.error) { toast.error(j.error); return; }
      const groups = (j.data?.groups ?? []) as PlanGroupInput[];
      const mo = (j.data?.mos ?? {})[moNo] as FabricPlanMo | undefined;
      const moQty = Number(mo?.qty) || 0;
      setSrcFabrics(groups.map((g) => ({
        sku: g.sku, name: g.name ?? g.sku, note: `หน้า ${fmt(g.face_width_cm, 1)} ซม.${g.sheet_length_cm ? ` · ผืนยาว ${fmt(g.sheet_length_cm, 1)}` : ""}`,
        pieces: piecesFromMoBlocks(g.blocks, moQty), product: mo?.product_sku ?? null, mo_no: moNo, mo_qty: moQty,
      })).filter((f) => f.pieces.length > 0));
      setSource(`ใบสั่งผลิต ${moNo}${mo?.product_sku ? ` (${mo.product_sku} · ${fmt(moQty, 0)} ใบ)` : ""}`);
      if (moQty <= 0) toast.error("ใบนี้ไม่มีจำนวนสั่ง — คิดชิ้นต่อใบไม่ได้");
    } catch { toast.error("โหลดใบสั่งผลิตไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setSrcBusy(false); }
  };
  const useSrcFabric = (f: SrcFabric) => {
    setPieces(f.pieces.map((p) => newPiece(p)));
    setOrigin(f.product && !f.sku.startsWith("(") ? { product_sku: f.product, component_sku: f.sku, mo_no: f.mo_no ?? null, mo_qty: f.mo_qty } : null);
    setSource((s) => `${s ?? "สูตร BOM"} · ${f.name}`);
    setSrcPanel("");
    const byName = nameFromKey(f.sku);
    if (byName) { if (f.face && f.face > 0) { setForm("roll"); setFace(f.face); } void pickFabricByName(byName); }   // ใบออกแบบ: วัสดุไม่มีรหัส
    else void pickFabricByCode(f.sku);   // ผ้าในสูตร/ใบ → เลือกผ้าให้ด้วย (ได้หน้ากว้าง ราคา สต็อก)
    toast.success(`ดึงชิ้นตัด ${f.pieces.length} แบบแล้ว${f.sized ? " (บางชิ้นแยกไซส์ — ใช้ขนาดตั้งต้น)" : ""}`);
  };

  // ── เปิดผ้าจากโหมดทั้งตระกูลมาแก้ละเอียด ──
  const openSingle = (a: OpenSingleArgs) => {
    setPieces(a.pieces.map((p) => newPiece({ ...p, per_unit: p.per_unit })));
    setCostMat(null); setFabricSrc("sku");
    setQty(a.qty); setFabric(a.fabric); setFace(a.face); setForm(a.form); setSheetLen(a.sheetLen); setPrice(a.price); setSource(a.source); setOrigin(a.origin ?? null); setCurBom(null); setCurSheet(null);
    setMode("single");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ── คำนวณ (เลื่อนผลเล็กน้อยตอนพิมพ์รัว ๆ ไม่ให้หน้าค้าง) ──
  const baseIn: BuyInput = useMemo(() => ({
    pieces, qty: qtyIn, face_width_cm: face, trim_cm: trim, form, sheet_length_cm: sheetLen, allow_rotate: rotate,
    gap_cm: gap, waste_pct: waste, shrink_pct: shrink, repeat_cm: repeat, unit, round, roll_length: rollLen, price,
    stock: calcDir === "have" ? have : stock,   // ย้อนกลับ: ผ้าที่มี = สต็อกของงานนี้ (ต้องซื้อเพิ่ม = 0)
    panel: panelOf({ panelOn, panelMax, panelEdge }, form, panelLen),
  }), [pieces, qtyIn, face, trim, form, sheetLen, rotate, gap, waste, shrink, repeat, unit, round, rollLen, price, stock, panelOn, panelMax, panelEdge, panelLen, calcDir, have]);
  // ย้อนกลับ: หาจำนวนมากสุดที่ใช้ผ้าไม่เกินที่มี (ตัวคำนวณเดียวกัน · lib/fabric-buy maxQtyForFabric) → ใช้จำนวนนั้นคิดผัง/ใบพิมพ์ต่อ
  const dBase = useDeferredValue(baseIn);
  const rev = useMemo(() => (calcDir === "have" ? maxQtyForFabric(dBase, Number(dBase.stock) || 0) : null), [calcDir, dBase]);
  const revQ = rev ? (revBump?.base === rev ? revBump.q : rev.qty) : 0;
  const qty = calcDir === "have" ? revQ : qtyIn;
  const input: BuyInput = useMemo(() => (calcDir === "have" ? { ...baseIn, qty: revQ, pieces: baseIn.pieces.map((p) => (Number(p.total) > 0 ? { ...p, total: undefined } : p)) } : baseIn), [baseIn, calcDir, revQ]);
  const dIn = useDeferredValue(input);
  const res = useMemo(() => calcFabricBuy(dIn), [dIn]);
  const dWidths = useDeferredValue(widths);
  const cmp: WidthCompareRow[] = useMemo(() => dWidths.length === 0 ? [] : compareWidths(dIn, [
    { face_width_cm: dIn.face_width_cm, price: dIn.price }, ...dWidths.map((w) => ({ face_width_cm: w.face, price: w.price })),
  ]), [dIn, dWidths]);
  const stale = dIn !== input;
  // วางตามรูปจริง (มีชิ้นทรงพิเศษ · ผ้าม้วน) → ตัวเลขซื้อจากความยาวที่วางได้
  // วางทรงจริงเบื้องหลัง (Web Worker · lib/fabric-nest) — มีชิ้นทรงพิเศษ + ผ้าม้วน + ไม่ได้เลือก "กรอบ"
  const shapedNow = dIn.pieces.some((p) => (p.outline?.length ?? 0) >= 3);
  const nestWanted = shapedNow && form === "roll" && nestMode !== "box" && res.ok;
  const nestSig = useMemo(() => !nestWanted ? "" : JSON.stringify({ p: dIn.pieces.map((x) => [x.key, x.width_cm, x.length_cm, x.per_unit, x.total ?? 0, x.no_rotate ? 1 : 0, x.outline ?? null]), q: dIn.qty, w: res.usable_width_cm, r: dIn.allow_rotate !== false, g: dIn.gap_cm ?? 0, s: dIn.shrink_pct ?? 0, pl: res.panel ? [res.panel.usable_len_cm, res.panel.length_cm] : null }), [nestWanted, dIn, res.usable_width_cm, res.panel]);
  useEffect(() => {
    if (!nestSig) { tsWorker.current?.terminate(); tsWorker.current = null; setTsBusy(null); return; }
    if (tsNest?.sig === nestSig) return;
    const timer = setTimeout(() => {
      tsWorker.current?.terminate();
      let w: Worker;
      try { w = new Worker(new URL("../../components/pattern-sheet/nest.worker.ts", import.meta.url)); } catch { return; }
      tsWorker.current = w;
      const items = nestItemsFromPieces(dIn.pieces, dIn.qty, { shrinkPct: dIn.shrink_pct, rotate: dIn.allow_rotate !== false });
      const width = res.usable_width_cm, panel = res.panel;
      setTsBusy(0);
      w.onmessage = (e: MessageEvent<{ type: string; done?: number; result?: NestResult | NestPanelsResult }>) => {
        const d = e.data;
        if (d.type === "progress") { if (panel) setTsBusy(d.done ?? 0); return; }
        if (d.type === "done" && d.result) {
          if (panel) {
            const r = d.result as NestPanelsResult;
            if (r.sheets.length) setTsNest({ sig: nestSig, fab: panelNestToFabric(r, width, panel.usable_len_cm, panel.length_cm), usedCm: r.total_sheets * panel.length_cm, sheets: r.total_sheets, approx: r.approx, failed: r.failed });
          } else {
            const r = d.result as NestResult;
            if (r.places.length) setTsNest({ sig: nestSig, fab: rollNestToFabric(r, width), usedCm: r.length, sheets: null, approx: false, failed: r.failed });
          }
        }
        setTsBusy(null); w.terminate(); if (tsWorker.current === w) tsWorker.current = null;
      };
      w.onerror = () => { setTsBusy(null); w.terminate(); if (tsWorker.current === w) tsWorker.current = null; };
      w.postMessage({ items, opts: { width, gap: dIn.gap_cm ?? 0 }, ...(panel ? { panel: { sheetLen: panel.usable_len_cm } } : {}) });
    }, 700);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nestSig]);
  useEffect(() => () => { tsWorker.current?.terminate(); }, []);
  const tsOk = tsNest && tsNest.sig === nestSig ? tsNest : null;
  const lb = useMemo(() => (tsOk ? buyFromLength(dIn, tsOk.usedCm) : null), [tsOk, dIn]);
  // ใช้ผลรูปจริงเฉพาะตอนที่สั้นกว่าวางเป็นกรอบ (ชิ้นสี่เหลี่ยมเกือบหมด รูปจริงมักยาวกว่าเพราะตารางละเอียด/เว้นรอยตัด — ทดสอบจริง 2026-11-13)
  const nestBetter = !!tsOk && tsOk.usedCm < res.used_length_cm - 0.5;
  const nestOn = !!lb && !!tsOk && (nestMode === "nest" || (nestMode === "auto" && nestBetter));
  // ใช้แบบทรงจริง → ยอดซื้อ + ผัง + จำนวนแผ่น มาจากผลทรงจริง (ใบพิมพ์/ผังบนจอใช้ eff)
  const eff = nestOn && lb && tsOk ? { ...res, ...lb, used_length_cm: tsOk.usedCm, layout: tsOk.fab, efficiency_pct: Math.round(tsOk.fab.packEfficiencyPercent * 10) / 10, panel: res.panel ? { ...res.panel, sheets: tsOk.sheets ?? res.panel.sheets } : res.panel } : res;
  // ย้อนกลับ × วางทรงจริง: ทรงจริงใช้ผ้าน้อยกว่าต่อใบ → ลองจำนวนที่มากขึ้น (ไม่เกิน 4 รอบ) · เกินผ้าที่มี → ถอยกลับจำนวนล่าสุดที่พอ
  useEffect(() => {
    if (calcDir !== "have" || !rev?.ok || !tsOk || !lb || !nestOn || rev.qty <= 0) return;
    const cur = revBump?.base === rev ? revBump : { base: rev, q: rev.qty, fit: rev.qty, lock: false, n: 0 };
    if (dIn.qty !== cur.q) return;
    const perBag = lb.need / Math.max(1, cur.q);
    if (lb.need > rev.have + 1e-6) {
      if (cur.q > cur.fit) setRevBump({ ...cur, q: cur.fit, lock: true });
      else if (cur.n < 6 && cur.q > 0) { let est = Math.floor(rev.have / perBag); if (est >= cur.q) est = cur.q - 1; setRevBump({ ...cur, q: Math.max(0, est), fit: Math.max(0, est), lock: true, n: cur.n + 1 }); }
      return;
    }
    if (cur.lock || cur.n >= 4) return;
    const est = Math.floor(rev.have / perBag);
    if (est > cur.q) setRevBump({ ...cur, fit: cur.q, q: est, n: cur.n + 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calcDir, rev, tsOk, lb, nestOn, dIn.qty]);
  // ชิ้นที่ต้องมีทั้งงาน → ผังเช็กวางครบ + เตือนในสรุป (2026-12-02)
  const expected = useMemo(() => dIn.pieces.filter((p) => p.width_cm > 0 && p.length_cm > 0 && (Number(p.total) > 0 || p.per_unit > 0))
    .map((p) => ({ key: p.key, label: p.label || `${p.width_cm}×${p.length_cm}`, need: Math.round(Number(p.total) > 0 ? Number(p.total) : p.per_unit * dIn.qty) })), [dIn]);
  const pcheck = useMemo(() => layoutPieceCheck(eff.layout ?? null, expected), [eff.layout, expected]);
  const adj = useMemo(() => adjustedPieces(input), [input]);
  const nums = useMemo(() => pieceNumbers(adj), [adj]);
  const fp = useMemo(() => piecesFingerprint(pieces), [pieces]);
  const outlines = useMemo(() => Object.fromEntries(pieces.filter((p) => (p.outline?.length ?? 0) >= 3).map((p) => [p.key, p.outline as Pt[]])), [pieces]);
  const hasShapes = Object.keys(outlines).length > 0;
  const nestSwitch = hasShapes && form === "roll" ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-normal text-slate-500">วางแบบ
      <span className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
        {([["box", "กรอบ"], ["nest", "ทรงจริง"], ["auto", "อัตโนมัติ"]] as ["box" | "nest" | "auto", string][]).map(([k, l]) => <button key={k} type="button" onClick={() => setNestMode(k)} title={k === "auto" ? "คิดทั้ง 2 แบบ แล้วใช้แบบที่ผ้าสั้นกว่า" : undefined} className={`rounded px-1.5 py-0.5 ${nestMode === k ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-violet-50"}`}>{l}</button>)}
      </span>
    </span>
  ) : null;
  const nestStatus = hasShapes && form === "roll" && nestMode !== "box" ? (
    <div className="mt-2 rounded-lg bg-violet-50 px-2.5 py-1.5 text-[11.5px] text-violet-800">
      {tsBusy != null ? <>กำลังวางตามทรงจริง…{tsBusy > 0 ? ` (แผ่นที่ ${fmt(tsBusy, 0)})` : ""}</>
        : tsOk ? <>กรอบ {fmt(res.used_length_cm / (unit === "m" ? 100 : YARD_CM))} {res.unit_label}{res.panel ? ` (${fmt(res.panel.sheets, 0)} แผ่น)` : ""} · ทรงจริง {fmt(tsOk.usedCm / (unit === "m" ? 100 : YARD_CM))} {res.unit_label}{tsOk.sheets != null ? ` (${fmt(tsOk.sheets, 0)} แผ่น)` : ""} → <b>{nestOn ? "ใช้แบบทรงจริง" : "ใช้แบบกรอบ (สั้นกว่า)"}</b>{tsOk.failed.length ? <span className="text-rose-600"> · วางไม่ลง: {tsOk.failed.join(", ")}</span> : null}</>
        : <>รอคำนวณวางตามทรงจริง…</>}
      <div className="text-[10.5px] text-violet-600/80">ใบวิธีตัดยังวางเป็นกรอบ (ทรงจริงดูบนผังนี้/ใบสรุป)</div>
    </div>
  ) : null;
  const shapeSwitch = hasShapes ? (
    <span className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-[11px] font-normal">
      {SHAPE_MODES.map((m) => <button key={m.key} type="button" onClick={() => setShapeMode(m.key)} className={`rounded px-1.5 py-0.5 ${shapeMode === m.key ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-indigo-50"}`}>{m.label}</button>)}
    </span>
  ) : null;
  const pairKey = origin ? `${origin.product_sku}|${origin.component_sku}` : "";
  const { checks, reload: reloadChecks } = useCutChecks(pairKey ? [pairKey] : []);
  const cst = cutCheckState(pairKey ? checks[pairKey] : null, fp);
  const shaped = pieces.some((p) => (p.outline?.length ?? 0) >= 3);
  const unitCm = unit === "m" ? 100 : YARD_CM;
  const estPerUnit = form === "sheet" ? (res.layout?.sheetsUsed ?? 0) / Math.max(1, qty) : ((nestOn && tsOk ? tsOk.usedCm : res.used_length_cm) / Math.max(1, qty)) / unitCm;

  const patch = (key: string, p: Partial<BuyPiece>) => setPieces((prev) => prev.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const u = res.unit_label;
  const fabricLabel = fabric ? `[${fabric.code}] ${fabric.name}` : costMat ? `${costMat.code ? `[${costMat.code}] ` : ""}${costMat.name} (วัตถุดิบตีราคา)` : `ผ้าหน้า ${fmt(face, 1)} ซม.`;

  const addCart = () => {
    const res = eff;
    if (!res.ok) { toast.error(res.error ?? "ยังคำนวณไม่ได้"); return; }
    if (res.to_buy <= 0) { toast.success("สต็อกพอแล้ว ไม่ต้องซื้อเพิ่ม"); return; }
    const n = addToPrCart([{
      label: fabricLabel, qty: res.to_buy, uom: u, seller: "", price: price > 0 ? price : 0, currency: "THB",
      image: fabric?.image_key ? `/api/r2-image?key=${encodeURIComponent(fabric.image_key)}` : null,
      variationId: null, skuRef: fabric?.code ?? null, skuId: fabric?.id ?? null,
      note: `คิดผ้าก่อนซื้อ: ผลิต ${fmt(qty, 0)} ใบ${source ? ` · ${source}` : ""} · ต้องใช้ ${fmt(res.need)} ${u} มี ${fmt(res.stock)} ${u}`,
      reason: "คิดผ้าก่อนซื้อ",
    }]);
    toast.success(`ใส่ตะกร้าขอซื้อแล้ว ${fmt(res.to_buy)} ${u} (ตะกร้ามี ${n} รายการ) — ไปกดยืนยันที่หน้า “ขอซื้อ”`);
  };
  // ── พิมพ์ / ส่งจัดซื้อ → หน้าปรับก่อนพิมพ์ (print-setup.tsx · เลือกใบ/ส่วน/ช่วงผัง) ──
  const printDate = new Date().toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });
  const printItems = useMemo<FabricPrintItem[]>(() => [{ key: fabric?.code ?? `w${face}`, input: dIn, res: eff, compare: cmp, fabric_name: fabricLabel }], [fabric?.code, face, dIn, eff, cmp, fabricLabel]);
  const revLine = calcDir === "have" && rev?.ok && eff.ok ? `ผ้ามี ${fmt(rev.have)} ${eff.unit_label} → ทำได้ ${fmt(qty, 0)} ใบ (ใช้ ${fmt(eff.need)} · เหลือ ${fmt(Math.max(0, rev.have - eff.need))} ${eff.unit_label})` : null;
  const printMeta = useMemo(() => ({ title: `คิดผ้าก่อนซื้อ ${fabric?.code ?? ""}`.trim(), date: printDate, source_label: source, heading: revLine }), [fabric?.code, printDate, source, revLine]);
  const doPrint = () => {
    if (!eff.ok) { toast.error(eff.error ?? "ยังคำนวณไม่ได้"); return; }
    if (shaped) toast.success("ชิ้นทรงพิเศษในใบพิมพ์วาดเป็นกรอบสี่เหลี่ยม — ผังรูปจริงดูบนจอ");
    setPrintOpen(true);
  };

  // ── ใบวิธีตัด (แบบตัดซ้ำ ×รอบ · เลขชิ้น · ช่วง 90 ซม. · ตราสถานะ) — ประกอบเข้าหน้าปรับก่อนพิมพ์ ──
  const buildCut = useCallback((): CutSheetInput[] => {
    if (!adj.length || !(face - trim > 0)) return [];
    const sl = res.ok ? layoutSheetLen(input, res) : form === "sheet" ? sheetLen : null;
    const plan = planCutMarkers({ pieces: adj, qty, faceWidthCm: face - trim, sheetLengthCm: sl, allowRotate: rotate, gapCm: gap });
    return [{
      title: "ใบวิธีตัด", date: printDate, fabric_name: fabricLabel, product_label: source, face_full_cm: face, usable_cm: face - trim, sheet_length_cm: sl, panel: res.panel ? { length_cm: res.panel.length_cm, edge_cm: res.panel.edge_cm } : null, outlines, shape_mode: shapeMode,
      qty, legend: pieceLegend(adj, qty), plan, waste_pct: waste, unit_label: u,
      status: { measured: cst.state === "measured", text: cst.state === "measured" ? cst.detail : cst.state === "stale" ? "ขนาดชิ้นเปลี่ยนหลังวัด — ต้องวัดใหม่" : "" },
    }];
  }, [adj, face, trim, qty, form, sheetLen, rotate, gap, printDate, fabricLabel, source, waste, u, cst.state, cst.detail, res, input, outlines, shapeMode]);
  // ── ชิ้นทรงพิเศษ (วาดเอง) → ชิ้นที่มีเส้นรอบรูป ──
  // ชิ้นจากตัววาด → แถวในตาราง (สี่เหลี่ยมล้วนไม่มีรู = แถวธรรมดา · ทรงอื่น = ทรงพิเศษมีเส้นรอบจริง)
  const fromEditor = (p: ShapeEditorResult["pieces"][number], base?: BuyPiece): BuyPiece => {
    const b = p.geo.cutBox;
    // สี่เหลี่ยมล้วน (รวมกรณีเปิดแก้จุดแล้วยังเป็นสี่เหลี่ยมตั้งตรง 4 จุด ไม่มีหูจับ) = แถวธรรมดา
    const axisRect = p.shape.k === "path" && p.shape.nodes.length === 4 && p.shape.nodes.every((n, i, a) => !(n.ix || n.iy || n.ox || n.oy) && (Math.abs(n.x - a[(i + 1) % 4].x) < 1e-6 || Math.abs(n.y - a[(i + 1) % 4].y) < 1e-6));
    const plainRect = (p.shape.k === "rect" || axisRect) && !(p.holes?.length) && !(p.allow > 0);
    const outline = plainRect ? null : p.geo.cut.map(([x, y]) => [Math.round((x - b.x) * 100) / 100, Math.round((y - b.y) * 100) / 100] as [number, number]);
    return newPiece({
      ...(base ? { no_rotate: base.no_rotate, match: base.match } : {}),
      label: p.name || base?.label || (plainRect ? "" : "ชิ้นทรงพิเศษ"), width_cm: Math.round(b.w * 10) / 10, length_cm: Math.round(b.h * 10) / 10,
      per_unit: Math.max(1, Math.round(p.count || 1)), outline,
      shape: { shape: p.shape, holes: p.holes, count: p.count, allow: p.allow, allowEdges: p.allowEdges, name: p.name, pid: p.pid },
    });
  };
  const closeEditor = () => { setShapeOpen(false); setShapeInit(null); setRowEdit(null); };
  const applyShapes = (r: ShapeEditorResult) => {
    if (rowEdit) {   // ปรับทรงแถวเดียว → แทนแถวนั้น (วาดเพิ่มหลายชิ้น = แทรกต่อท้ายแถว)
      const key = rowEdit;
      setPieces((prev) => {
        const i = prev.findIndex((x) => x.key === key);
        if (i < 0 || !r.pieces.length) return prev;
        const made = r.pieces.map((p, j) => fromEditor(p, j === 0 ? prev[i] : undefined));
        const n = [...prev]; n.splice(i, 1, ...made); return n;
      });
      closeEditor();
      toast.success("ปรับทรงแล้ว");
      return;
    }
    const made: BuyPiece[] = r.pieces.map((p) => fromEditor(p));
    setPieces((prev) => { const keep = prev.filter((x) => !x.shape && (x.width_cm > 0 || x.length_cm > 0 || x.label)); const n = [...keep, ...made]; return n.length ? n : [newPiece()]; });
    closeEditor();
    toast.success(`ได้ชิ้นจากตัววาด ${made.length} ชิ้น${made.some((m) => m.outline) ? " — มีทรงพิเศษ กด “วางตามรูปจริง” ในผลคำนวณได้" : ""}`);
  };
  const openRowShape = (p: BuyPiece) => { setRowEdit(p.key); setShapeInit([p.shape ? (p.shape as EditorPiece) : rectEditorPiece(p)]); setShapeOpen(true); };
  // รูปถ่ายแบบกระดาษ → ชิ้นที่ลอกได้ → เปิดตัววาดให้ตรวจขนาด/เกลาเส้นก่อนใช้
  const fromPhoto = (ps: EditorPiece[]) => {
    setPhotoOpen(false);
    if (!ps.length) return;
    setRowEdit(null);
    setShapeInit([...pieces.filter((p) => p.shape).map((p) => p.shape as EditorPiece), ...ps]);
    setShapeOpen(true);
    toast.success(`ลอกได้ ${ps.length} ชิ้น — ตรวจขนาดกับของจริง เกลาเส้น ตั้งจำนวนต่อใบ แล้วกด “ใช้ขนาดนี้”`);
  };

  // ── ชื่ออัตโนมัติ (เจ้าของขอ 2026-11-18): ใบออกแบบ → "DS-xxxx ชื่องาน" · สูตร/ใบสั่งผลิต → รหัส SKU · ทั้งตระกูล → Parent/ใบงาน · ไม่มีที่มา → รหัสผ้า ──
  //   ชื่อซ้ำ → SavedCalcsBar ต่อท้าย v2, v3 ตอนบันทึกเป็นชุดใหม่
  const [famLabel, setFamLabel] = useState("");
  const autoName = mode === "family" ? famLabel
    : curSheet ? `${curSheet.code} ${curSheet.name}`.trim()
    : curBom?.product_sku ? curBom.product_sku
    : origin?.product_sku ? origin.product_sku
    : fabric?.code ? `${fabric.code} × ${qty}` : "";

  // ── บันทึก / เปิดกลับ ──
  const pack = (): SavePack => {
    const s = { trim, rotate, shrink, repeat, gap, waste, unit, round, rollLen, panelOn, panelMax, panelEdge, panelLen };
    if (mode === "family") {
      const f = famRef.current, sm = famSumRef.current;
      return { mode, payload: { v: 1, settings: s, family: f }, summary: { fabrics: sm.fabrics, qty: sm.qty, cost_buy: sm.cost_buy }, suggestName: autoName };
    }
    return {
      mode, payload: { v: 1, settings: s, single: { pieces: pieces.map(({ key: _key, ...p }) => p), qty: qtyIn, calcDir, have, fabric, face, form, sheetLen, price, widths: widths.map((w) => ({ face: w.face, price: w.price })), source, origin, costMat, costKind } },
      summary: res.ok ? { need: res.need, to_buy: res.to_buy, cost_buy: res.cost_buy, unit: res.unit_label, qty } : { qty },
      suggestName: autoName,
    };
  };
  const onLoad = (row: FabricBuyCalcRow) => {
    appliedDef.current = "loaded";   // เปิดชุดที่บันทึกไว้ = ใช้ค่าของชุดนั้น ไม่ให้ค่าเริ่มต้นที่โหลดมาทีหลังทับ
    const p = (row.payload ?? {}) as Record<string, unknown>;
    const s = (p.settings ?? {}) as Partial<FabricSettings>;
    const n = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : d);
    setTrim(n(s.trim, 3)); setRotate(s.rotate !== false); setShrink(n(s.shrink, 0)); setRepeat(n(s.repeat, 0)); setGap(n(s.gap, 0)); setWaste(n(s.waste, 3));
    setUnit(s.unit === "m" ? "m" : "yd"); setRound(s.round === "roll" || s.round === "none" ? s.round : "unit"); setRollLen(n(s.rollLen, 50));
    { const ps = s as Partial<FabricSettings> & { panelLen?: number | null }; setPanelOnS(!!ps.panelOn); setPanelMaxS(n(ps.panelMax, panelMax)); setPanelEdgeS(n(ps.panelEdge, panelEdge)); setPanelLen(typeof ps.panelLen === "number" ? ps.panelLen : null); }
    if (row.mode === "family") {
      const f = (p.family ?? emptyFamily()) as FamilyState;
      const init: FamilyState = { parent: f.parent ?? null, sheet: f.sheet ?? null, qty: f.qty ?? {}, over: f.over ?? {}, reverse: !!f.reverse };
      famRef.current = init; setFamInit(init); setFamKey((k) => k + 1); setMode("family");
      return;
    }
    const g = (p.single ?? {}) as Record<string, unknown>;
    const ps = Array.isArray(g.pieces) ? (g.pieces as Partial<BuyPiece>[]) : [];
    setPieces(ps.length ? ps.map((x) => newPiece(x)) : [newPiece()]);
    setQty(n(g.qty, 100)); setCalcDir(g.calcDir === "have" ? "have" : "buy"); setHave(n(g.have, 0)); setFabric((g.fabric as BomComponent | null) ?? null);
    { const cm = (g.costMat as CostMat | null) ?? null; setCostMat(cm); setCostKind((g.costKind as CostPriceKind) ?? "set"); setFabricSrc(cm && !g.fabric ? "cost" : "sku"); } setFace(n(g.face, 150)); setForm(g.form === "sheet" ? "sheet" : "roll");
    setSheetLen(n(g.sheetLen, 0)); setPrice(n(g.price, 0)); setSource((g.source as string | null) ?? null); setOrigin((g.origin as Origin | null) ?? null); setCurBom(null); setCurSheet(null);
    setWidths(Array.isArray(g.widths) ? (g.widths as { face: number; price: number }[]).map((w) => ({ key: `w${_k++}`, face: n(w.face, 0), price: n(w.price, 0) })) : []);
    setStep(1);   // เปิดผลที่บันทึกไว้ = ไปขั้นผ้า + ค่าตั้ง (ผลอยู่ด้านบน · ผังอยู่ขวา)
    setMode("single");
  };

  // ── ตารางชิ้นตัด (แก้ในตาราง) ──
  const pieceCols: MiniColumn<BuyPiece>[] = [
    { key: "no", header: "เลข", width: "2.6rem", align: "center", cell: (p) => nums[p.key] != null ? <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-indigo-300 bg-white text-[12px] font-bold text-indigo-700">{nums[p.key]}</span> : <span className="text-slate-300">—</span> },
    { key: "label", header: "ชื่อชิ้น · รูปทรง", width: "2.2fr", cell: (p) => (
      <span data-fix={`piece:${p.key}`} className="flex items-center gap-1.5 rounded-lg">
        {p.outline && <span className="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 text-[10.5px] text-violet-700" title="ชิ้นทรงพิเศษ — กว้าง×ยาว = กรอบของรูป">ทรงพิเศษ</span>}
        <FreeTextPicker kind="cut_piece" title="รายการชื่อชิ้นประจำ" value={p.label} onChange={(v) => patch(p.key, { label: v })} placeholder="เช่น ชิ้นหน้า" className="min-w-0 flex-1" inputClassName={`${textCls} min-w-0 flex-1`} />
        <button type="button" onClick={() => openRowShape(p)} title="ปรับทรงชิ้นนี้ (โค้ง/ตัดมุม/วงกลม/เจาะรู)" className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-violet-200 bg-white px-1.5 py-1 text-[11px] text-violet-700 hover:bg-violet-50">
          <ShapeThumb p={p} /> ปรับทรง
        </button>
      </span>
    ) },
    { key: "w", header: "กว้าง (ซม.)", width: "1fr", align: "right", cell: (p) => p.outline ? <span className="text-[12.5px] text-slate-600">{fmt(p.width_cm, 1)}</span> : <Num value={p.width_cm} onChange={(v) => patch(p.key, { width_cm: v })} /> },
    { key: "l", header: "ยาว (ซม.)", width: "1fr", align: "right", cell: (p) => p.outline ? <span className="text-[12.5px] text-slate-600">{fmt(p.length_cm, 1)}</span> : <Num value={p.length_cm} onChange={(v) => patch(p.key, { length_cm: v })} /> },
    { key: "n", header: "ชิ้น/ใบ", width: "0.8fr", align: "right", cell: (p) => <Num value={p.per_unit} onChange={(v) => patch(p.key, { per_unit: v })} /> },
    { key: "tot", header: "รวมทั้งงาน", width: "0.9fr", align: "right", cell: (p) => <span className="text-[12px] text-slate-500">{fmt(p.per_unit * qty, 0)}</span> },
    { key: "nr", header: "ห้ามหมุน", width: "0.7fr", align: "center", cell: (p) => <input type="checkbox" checked={!!p.no_rotate} onChange={(e) => patch(p.key, { no_rotate: e.target.checked })} title="ชิ้นนี้ต้องตามลาย/เกรน ห้ามหมุน" /> },
    ...(repeat > 0 ? [{ key: "m", header: "ตรงลาย", width: "0.7fr", align: "center" as const, cell: (p: BuyPiece) => <input type="checkbox" checked={!!p.match} onChange={(e) => patch(p.key, { match: e.target.checked })} title={`ความยาวปัดขึ้นเป็นรอบลาย ${repeat} ซม. + ห้ามหมุน`} /> }] : []),
    { key: "x", header: "", width: "4.5rem", align: "right", cell: (p) => (
      <span className="inline-flex gap-1">
        <button type="button" title="ก๊อปชิ้นนี้" onClick={() => setPieces((prev) => { const i = prev.findIndex((x) => x.key === p.key); const n = [...prev]; n.splice(i + 1, 0, newPiece(p)); return n; })} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"><Icon name="list" /></button>
        <button type="button" title="ลบชิ้นนี้" onClick={() => setPieces((prev) => (prev.length > 1 ? prev.filter((x) => x.key !== p.key) : [newPiece()]))} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="delete" /></button>
      </span>
    ) },
  ];

  const cmpCols: MiniColumn<WidthCompareRow>[] = [
    { key: "f", header: "หน้ากว้าง", width: "1.3fr", cell: (r) => <span className={r.best ? "font-semibold text-emerald-700" : ""}>{fmt(r.face_width_cm, 1)} ซม.{r.face_width_cm === face && " (ตัวที่เลือก)"}{r.best && <span className="ml-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">{cmp.every((c) => !c.result.ok || c.price != null) ? "ถูกสุด" : "ใช้น้อยสุด"}</span>}</span> },
    { key: "p", header: `ราคา/${u}`, width: "1fr", align: "right", cell: (r) => r.price != null ? fmt(r.price) : "—" },
    { key: "n", header: `ต้องใช้ (${u})`, width: "1fr", align: "right", cell: (r) => r.result.ok ? fmt(r.result.need) : <span className="text-rose-600 text-[12px]">{r.result.error}</span> },
    { key: "nr", header: "ปัดแล้ว", width: "0.9fr", align: "right", cell: (r) => r.result.ok ? fmt(r.result.need_rounded) : "" },
    { key: "e", header: "คุ้ม %", width: "0.8fr", align: "right", cell: (r) => r.result.ok ? `${fmt(r.result.efficiency_pct, 1)}%` : "" },
    { key: "c", header: "งบ", width: "1fr", align: "right", cell: (r) => r.result.ok && r.price != null ? `฿${fmt(r.result.need_rounded * r.price, 0)}` : "—" },
  ];

  const hints = (res.layout?.fitHints ?? []).filter((h) => h.leftoverCm >= 3).slice(0, 2);
  const family = mode === "family";
  usePageOwnsBottomBar(false);   // แถบสรุปย้ายขึ้นด้านบนแล้ว (2026-12-01) — ใช้แถบล่างของแอปตามปกติ
  const okPieces = pieces.filter((p) => p.width_cm > 0 && p.length_cm > 0 && p.per_unit > 0);
  const stepItems = [   // ขั้น ① ผ้า + ค่าตั้ง → ② ชิ้นตัด (เจ้าของสลับ 2026-12-01)
    { t: "ผ้า + ค่าตั้ง", sub: `${calcDir === "have" ? `ผ้ามี ${fmt(have)} → ` : ""}${fmt(qty, 0)} ใบ · หน้า ${fmt(face, 1)} ซม.${fabric ? ` · ${fabric.code}` : ""}`, done: qty > 0 && face > 0 },
    { t: "ชิ้นตัด", sub: okPieces.length ? `${okPieces.length} แบบ · ${fmt(okPieces.reduce((s, p) => s + p.per_unit, 0), 0)} ชิ้น/ใบ` : "ยังไม่มีชิ้น", done: okPieces.length > 0 },
  ];

  const uHave = form === "sheet" ? "ผืน" : unit === "m" ? "เมตร" : "หลา";
  const stockReady = !!fabric && unitOk && stockRaw != null && !stockErr;
  // ค่าตั้งผ้าทั่วไป (ใช้ทั้งสองโหมด)
  const generalFields = (
    <>
      <Field fix="trim" dot={chg("trim")} label="หักริม ข้างละ (ซม.)" hint={`รวม 2 ข้าง = ${fmt(trim, 1)} ซม. · ${family ? "ผ้าม้วน · ผ้าผืนไม่หักริม" : "ริมผ้าตัดใช้ไม่ได้ · ปกติข้างละ 1-2"}`}><Num value={Math.round((trim / 2) * 100) / 100} onChange={(v) => setTrim(Math.round(v * 2 * 100) / 100)} /></Field>
      <Field fix="rotate" dot={chg("rotate")} label="ทางผ้า">
        <select value={rotate ? "1" : "0"} onChange={(e) => setRotate(e.target.value === "1")} className={textCls}><option value="1">หมุนชิ้นได้ (ผ้าเรียบ)</option><option value="0">ห้ามหมุน (ลาย/ขน/เงา)</option></select>
      </Field>
      <Field dot={chg("shrink")} label="ผ้าหดตัว %" hint="ขยายชิ้นตัดเผื่อหด · ไม่หด = 0"><Num value={shrink} onChange={setShrink} /></Field>
      <Field label="ลายซ้ำ (ซม.)" hint={repeat > 0 ? (family ? "ติ๊ก “ตรงลาย” ที่ผ้าแต่ละตัว" : "ติ๊ก “ตรงลาย” ที่ชิ้นในตาราง") : "ผ้าลายที่ต้องตรงลาย · ไม่มี = 0"}><Num value={repeat} onChange={setRepeat} /></Field>
    </>
  );
  // ── วิธีตัด: ต่อเนื่องทั้งม้วน / ตัดเป็นแผ่นก่อน (ใช้ทั้ง 2 โหมด) ──
  const pRes = !family && res.ok ? res.panel ?? null : null;
  const panelCard = (
    <Card title={family ? "วิธีตัด (ใช้กับทุกผ้าม้วน)" : "วิธีตัด"} tag="rec">
      {!family && form === "sheet" ? <div className="text-[12px] text-slate-400">ผ้าผืนตัดเป็นผืนอยู่แล้ว — ใช้กับผ้าม้วนเท่านั้น</div> : <>
      <div data-fix="panel_mode" className="mb-2 inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[12px]">
        {([[false, "ตัดต่อเนื่องทั้งม้วน"], [true, "ตัดเป็นแผ่นก่อน (ใช้บล็อกตัด)"]] as [boolean, string][]).map(([v, l]) => (
          <button key={String(v)} type="button" onClick={() => setPanel({ on: v })} className={`rounded-md px-3 py-1 ${panelOn === v ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-indigo-50"}`}>{l}</button>
        ))}
      </div>
      {panelOn && <>
        <div className="grid grid-cols-2 gap-2 sm:max-w-md">
          <Field fix="panel_max" dot={chg("panelMax")} label="แผ่นยาวไม่เกิน (ซม.)"><Num value={panelMax} onChange={(v) => setPanel({ max: v })} /></Field>
          <Field fix="panel_edge" dot={chg("panelEdge")} label="เสียขอบบน + ล่าง ข้างละ (ซม.)" hint={`รวมบน + ล่าง = ${fmt(panelEdge * 2, 1)} ซม. ต่อแผ่น`}><Num value={panelEdge} onChange={(v) => setPanel({ edge: v })} /></Field>
        </div>
        <div className="mt-1 text-[11.5px] text-slate-400">ระบบลองความยาวแผ่นทีละ 1 ซม. (ไม่เกินที่ตั้ง) แล้วเลือกแบบที่ใช้ผ้ารวมน้อยสุด · ค่านี้จำไว้เป็นค่าเริ่มของคุณ</div>
        {pRes && (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[420px] text-[12px]">
              <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-1 text-left font-normal">ยาวแผ่น</th><th className="py-1 text-right font-normal">กี่แผ่น</th><th className="py-1 text-right font-normal">ยาวรวม</th><th className="py-1 text-right font-normal">เทียบตัดต่อเนื่อง</th><th /></tr></thead>
              <tbody>
                {[...(pRes.options.some((o) => o.length_cm === pRes.length_cm) ? [] : [{ length_cm: pRes.length_cm, sheets: pRes.sheets, total_cm: pRes.length_cm * pRes.sheets }]), ...pRes.options].slice(0, 5).map((o, i) => {
                  const cur = o.length_cm === pRes.length_cm, best = o.length_cm === pRes.options[0]?.length_cm;
                  const unitCm = unit === "m" ? 100 : YARD_CM;
                  return (
                    <tr key={o.length_cm} className={`border-b border-slate-100 ${cur ? "bg-indigo-50" : ""}`}>
                      <td className="py-1">{fmt(o.length_cm, 0)} ซม.{best && <span className="ml-1 rounded bg-emerald-50 px-1 text-[10.5px] text-emerald-700">คุ้มสุด</span>}{cur && <span className="ml-1 text-[10.5px] text-indigo-600">● ใช้อยู่</span>}</td>
                      <td className="py-1 text-right tabular-nums">{fmt(o.sheets, 0)}</td>
                      <td className="py-1 text-right tabular-nums">{fmt(o.total_cm / unitCm)} {u}</td>
                      <td className="py-1 text-right tabular-nums text-slate-500">+{fmt(Math.max(0, o.total_cm - pRes.continuous_cm) / unitCm)} {u}</td>
                      <td className="py-1 text-right">{!cur && <button type="button" onClick={() => setPanelLen(o.length_cm)} className="h-6 rounded border border-indigo-200 px-2 text-[11px] text-indigo-700 hover:bg-indigo-50">ใช้ยาวนี้</button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-slate-500">
              <span>ตัดต่อเนื่องทั้งม้วน = {fmt(pRes.continuous_cm / (unit === "m" ? 100 : YARD_CM))} {u} (ไม่รวมเผื่อเสีย)</span>
              {pRes.picked && <button type="button" onClick={() => setPanelLen(null)} className="text-indigo-600 underline">กลับไปให้ระบบเลือกตัวคุ้มสุด</button>}
            </div>
          </div>
        )}
      </>}
      </>}
    </Card>
  );
  const buyCard = (
    <Card title={family ? "3. เผื่อ + หน่วยซื้อ (ใช้กับทุกผ้า)" : "3. เผื่อ + หน่วยซื้อ"} tag="rec">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Field dot={chg("gap")} label="เว้นระหว่างชิ้น (ซม.)" hint="ค่าเริ่ม 1 (ตรงกับใบสั่งผลิต)"><Num value={gap} onChange={setGap} /></Field>
        <Field dot={chg("waste")} label="เผื่อเสีย %" hint="หัว-ท้ายม้วน/ตำหนิ · แนะนำ 3"><Num value={waste} onChange={setWaste} /></Field>
        {(family || form === "roll") && (
          <Field dot={chg("unit")} label="ซื้อเป็น (ผ้าม้วน)">
            <select value={unit} onChange={(e) => changeUnit(e.target.value as BuyUnit)} className={textCls}><option value="yd">หลา</option><option value="m">เมตร</option></select>
          </Field>
        )}
        {(family || form === "roll") && (
          <Field dot={chg("round")} label="ปัดขึ้น">
            <select value={round} onChange={(e) => setRound(e.target.value as BuyRound)} className={textCls}><option value="unit">{unit === "m" ? "เมตร" : "หลา"}เต็ม</option><option value="roll">ม้วนเต็ม</option><option value="none">ไม่ปัด</option></select>
          </Field>
        )}
        {(family || form === "roll") && <Field dot={chg("rollLen")} label={`1 ม้วนยาว (${unit === "m" ? "เมตร" : "หลา"})`}><Num value={rollLen} onChange={setRollLen} /></Field>}
        {!family && <Field label={`ราคา / ${u} (บาท)`} hint={!fabric?.standard_price ? undefined : unitOk ? "ดึงต้นทุนจากรหัสผ้า แก้ได้" : `ต้นทุนในระบบเป็นต่อ ${fabric.uom_name} — กรอกราคาต่อ${u}เอง`}><Num value={price} onChange={setPrice} /></Field>}
      </div>
    </Card>
  );

  // ── สรุปแบบย้อนกลับ: ทำได้กี่ใบ · ใช้จริง · เหลือ · ต่อใบ + เพิ่มอีกเท่าไหร่ได้ +1 ใบ / ถึงจำนวนกลม ──
  const revView = (r: ReverseResult) => {
    const bumped = revBump?.base === r && revBump.q !== r.qty;
    const pending = bumped && !tsOk;
    // ทรงจริงใช้อยู่ → ประมาณจากต่อใบของทรงจริง · กรอบ → ตัวเลขจากตัวค้น (คิดจริง)
    const per = eff.need / Math.max(1, qty);
    const nextMore = nestOn ? Math.max(0, (qty + 1) * per - r.have) : r.next_more;
    const target = nestOn ? nextRoundQty(qty) : r.target;
    const targetMore = nestOn && target ? Math.max(0, target * per - r.have) : r.target_more;
    const left = Math.max(0, r.have - eff.need);
    return (
      <>
        {nestOn && tsOk && <div className="mb-2 rounded-lg bg-violet-50 px-3 py-1.5 text-[12px] text-violet-800">คิดจาก <b>วางตามทรงจริง</b>{bumped ? <> · วางทรงจริงได้มากกว่าแบบกรอบ (กรอบได้ {fmt(r.qty, 0)} ใบ)</> : null}</div>}
        {pending && <div className="mb-2 rounded-lg bg-violet-50 px-3 py-1.5 text-[12px] text-violet-800">กำลังลองวางตามทรงจริงที่ {fmt(qty, 0)} ใบ…</div>}
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <div className="rounded-xl bg-indigo-600 px-3 py-2 text-white"><div className="text-[11.5px] opacity-80">ทำได้</div><div className="text-2xl font-bold tabular-nums">{fmt(qty, 0)} ใบ</div><div className="text-[11px] opacity-80">จากผ้า {fmt(r.have)} {eff.unit_label}</div></div>
          <Metric label="ใช้ผ้าจริง (รวมเผื่อเสีย)" value={`${fmt(eff.need)} ${eff.unit_label}`} sub={eff.panel ? `ตัดเป็นแผ่น ${fmt(eff.panel.sheets, 0)} แผ่น` : form === "sheet" ? undefined : `วางจริง ${fmt(eff.used_length_cm / 100)} ม.`} />
          <Metric label="เหลือเศษ" value={`${fmt(left)} ${eff.unit_label}`} sub={eff.cost_total != null && price > 0 ? `ค่าผ้าที่ใช้ ฿${fmt(eff.cost_total, 0)}` : undefined} />
          <Metric label="ใช้ต่อใบ" value={form === "sheet" ? `${fmt(eff.per_unit, 3)} ผืน` : `${fmt(eff.per_unit_cm, 1)} ซม.`} sub={form === "sheet" ? undefined : `${fmt(eff.per_unit, 3)} ${eff.unit_label}${eff.cost_per_unit != null ? ` · ฿${fmt(eff.cost_per_unit)}/ใบ` : ""}`} />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
          {nextMore != null && <span>เพิ่มผ้าอีก <b>{fmt(nextMore)} {eff.unit_label}</b> ได้อีก 1 ใบ</span>}
          {target != null && targetMore != null && <span>อยากได้ {fmt(target, 0)} ใบ ต้องเพิ่มอีก <b>{fmt(targetMore)} {eff.unit_label}</b>{nestOn ? " (ประมาณ)" : ""}</span>}
          <span className="text-emerald-700/70">รวมเผื่อเสีย {fmt(waste, 1)}% · ใช้ค่าตั้งเดียวกับโหมดซื้อ</span>
        </div>
      </>
    );
  };

  return (
    <div className="space-y-4">
      <SavedCalcsBar pack={pack} onLoad={onLoad} onCurrent={setCalcCur} autoName={autoName} autoSku={curBom?.product_sku ?? origin?.product_sku ?? null} />

      <div className="inline-flex rounded-xl border border-indigo-200 bg-white p-1 text-sm">
        {([["single", "ผ้าเดียว"], ["family", "ทั้งตระกูล (แบ่งตามสี)"]] as [Mode, string][]).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setMode(k)} className={`rounded-lg px-4 py-1.5 font-medium ${mode === k ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-indigo-50"}`}>{label}</button>
        ))}
      </div>

      {/* ทั้งตระกูล (คงไว้ใน DOM ตอนสลับไปผ้าเดียว เพื่อไม่ต้องโหลดใหม่) */}
      <div className={family ? "space-y-4" : "hidden"}>
        <FamilyCalc key={famKey} onFix={famFix} settings={settings} initial={famInit} onState={onFamState} onSummary={onFamSummary} onOpenSingle={openSingle} calcId={calcCur?.id ?? null} onLabel={setFamLabel} />
        {defaultsBar}
        <Card title="2. ค่าตั้งผ้า (ใช้กับทุกผ้า)" tag="rec">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{generalFields}</div>
        </Card>
        {buyCard}
        {panelCard}
      </div>

      {!family && <>
      <section ref={sumRef} className={`rounded-2xl border-2 border-indigo-300 bg-white p-3 shadow-sm transition-opacity lg:p-4 ${stale ? "opacity-60" : ""}`}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-indigo-700"><Icon name="calc" /> สรุป</h2>
          <span className="hidden text-[12px] text-slate-500 sm:inline">{fabricLabel} · {calcDir === "have" ? `ผ้ามี ${fmt(have)} ${uHave} → ทำได้` : "ผลิต"} {fmt(qty, 0)} ใบ · {res.ok ? `ชิ้นรวม ${fmt(res.total_pieces, 0)} ชิ้น` : "ยังคิดไม่ได้"}</span>
          <span className="ml-auto flex flex-wrap gap-2">
            <button type="button" onClick={addCart} className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 text-[12px] text-rose-700 hover:bg-rose-50"><Icon name="cart" /> ใส่ตะกร้าขอซื้อ</button>
            <button type="button" onClick={doPrint} className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-600 px-3 text-[12px] font-medium text-white hover:bg-indigo-700"><Icon name="print" /> พิมพ์ / ส่งจัดซื้อ</button>
          </span>
        </div>
        {calcDir === "have" && rev && (!rev.ok || rev.qty <= 0) ? (
          !rev.ok ? <FixBox fix={rev.fix} error={rev.error} onAction={onFix} /> : <div className="rounded-xl bg-amber-50 px-3 py-6 text-center text-sm text-amber-800">{<>ผ้า {fmt(rev.have)} {rev.unit_label} ยังไม่พอทำ 1 ใบ{rev.next_more != null ? <> — ต้องเพิ่มอีก <b>{fmt(rev.next_more)} {rev.unit_label}</b></> : null}</>}</div>
        ) : !res.ok ? (
          <FixBox fix={res.fix} error={res.error} onAction={onFix} />
        ) : calcDir === "have" && rev ? revView(rev) : (
          <>
            {!pcheck.ok && !pcheck.sampled && <div className="mb-2 rounded-lg bg-rose-50 px-3 py-1.5 text-[12px] text-rose-800"><b>ผังวางไม่ครบ ขาด {fmt(pcheck.missing, 0)} ชิ้น</b> ({pcheck.rows.filter((r) => !r.ok).map((r) => `${r.label} ${fmt(r.placed, 0)}/${fmt(r.need, 0)}`).join(" · ")}) — ยอดซื้ออาจไม่พอ ลองเพิ่มหน้ากว้าง/ความยาวแผ่น หรือเปลี่ยนวิธีวาง</div>}
            {nestOn && tsOk && <div className="mb-2 rounded-lg bg-violet-50 px-3 py-1.5 text-[12px] text-violet-800">ตัวเลขคิดจาก <b>วางตามทรงจริง</b> ({tsOk.sheets != null ? `${fmt(tsOk.sheets, 0)} แผ่น` : `ยาว ${fmt(tsOk.usedCm / 100)} ม.`}){nestBetter ? <> · ประหยัดกว่าวางเป็นกรอบ {fmt(res.need - eff.need)} {u}</> : <> · ยาวกว่าวางเป็นกรอบ (เลือก "ทรงจริง" ไว้)</>}{tsOk.approx ? " · แผ่นท้าย ๆ ประมาณจากพื้นที่" : ""}</div>}
            {/* มือถือ: แถบเล็ก */}
            <div className="flex items-baseline gap-3 text-[12px] text-slate-600 lg:hidden">
              <span>ควรซื้อ <b className="text-base text-indigo-700">{fmt(eff.need_rounded)} {u}</b></span>
              <span>ต้องซื้อ <b className={eff.to_buy > 0 ? "text-rose-700" : "text-emerald-700"}>{fmt(eff.to_buy)}</b></span>
              {eff.cost_buy != null && <span>งบ <b className="text-slate-800">฿{fmt(eff.cost_buy, 0)}</b></span>}
              <span className="ml-auto text-slate-400">คุ้ม {fmt(res.efficiency_pct, 1)}%</span>
            </div>
            <div className="hidden grid-cols-5 gap-2 lg:grid">
              <Metric label="ต้องใช้จริง (รวมเผื่อเสีย)" value={`${fmt(eff.need)} ${u}`} sub={form === "sheet" ? `ใช้ต่อใบ ${fmt(eff.per_unit, 3)} ผืน` : `ใช้ต่อใบ ${fmt(eff.per_unit_cm, 1)} ซม. (${fmt(eff.per_unit, 3)} ${u})`} />
              <Metric label="ควรซื้อ (ปัดแล้ว)" value={`${fmt(eff.need_rounded)} ${u}`} sub={eff.rolls ? `${eff.rolls} ม้วน (ม้วนละ ${fmt(rollLen)} ${u})` : undefined} />
              <Metric label="ราคาผ้า" value={price > 0 ? `฿${fmt(price)}` : "—"} sub={price > 0 ? `ต่อ${u} · ค่าผ้าทั้งงาน ฿${fmt(eff.cost_total ?? 0, 0)}` : "ใส่ราคาที่ขั้น 2 (การซื้อ)"} />
              <Metric label="ต้องซื้อเพิ่ม (หักสต็อก)" value={`${fmt(eff.to_buy)} ${u}`} tone={eff.to_buy > 0 ? "danger" : "success"}
                sub={!fabric ? "ยังไม่ได้เลือกผ้า = ไม่หักสต็อก" : stockErr ? stockErr : stockRaw == null ? "กำลังโหลดสต็อก…" : !unitOk ? `สต็อกนับเป็น ${fabric.uom_name} (${fmt(stockRaw)}) เทียบกับ${u}ไม่ได้ — ไม่หักสต็อก` : `สต็อกมี ${fmt(stock)} ${u}`} />
              <Metric label="งบซื้อเพิ่ม" value={eff.cost_buy != null ? `฿${fmt(eff.cost_buy, 0)}` : "—"} sub={eff.cost_per_unit != null ? `ค่าผ้าต่อใบ ฿${fmt(eff.cost_per_unit)}` : "ใส่ราคาเพื่อดูงบ"} />
            </div>
            <div className="mt-2 hidden text-[12px] text-slate-500 lg:block">
              {form === "sheet" ? <>วางจริง {fmt(res.layout?.sheetsUsed ?? 0, 0)} ผืน (ก่อนเผื่อเสีย)</> : <>วางชิ้นจริงยาว {fmt(res.used_length_cm / 100)} ม. (ก่อนเผื่อเสีย)</>} · ใช้ผ้าคุ้ม <b className="text-slate-700">{fmt(res.efficiency_pct, 1)}%</b>
              {form === "roll" && res.naive > 0 && <> · ถ้าคิดแบบเดิม (พื้นที่ ÷ หน้ากว้าง) = {fmt(res.naive)} {u}</>}
              {repeat > 0 && pieces.some((p) => p.match) && <> · ชิ้นตรงลายปัดความยาวเป็นรอบลาย {fmt(repeat, 1)} ซม.</>}
              {res.layout?.sampledFrom && <> · งานล็อตใหญ่: จำลอง {fmt(res.layout.sampledFrom.simulated, 0)} จาก {fmt(res.layout.sampledFrom.total, 0)} ชิ้น แล้วขยายผล</>}
            </div>
            {hints.length > 0 && (
              <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
                <Icon name="tip" /> ทำไมเหลือเศษ:{" "}
                {hints.map((h, i) => <span key={i}>{i > 0 && " · "}ชิ้น {h.label} กว้าง {fmt(h.w, 1)} วางได้ {h.perRow} ชิ้น/แถว เหลือขอบ {fmt(h.leftoverCm, 1)} ซม.{h.suggestFaceCm ? ` (ผ้าหน้า ${fmt(h.suggestFaceCm + trim, 1)} ซม. จะลงตัวกว่า)` : ""}</span>)}
              </div>
            )}
          </>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_12px_var(--pane-w)] lg:gap-x-1" style={{ "--pane-w": sumPane.cssWidth } as CSSProperties}>
      <div className="min-w-0 space-y-4">
      <div ref={stepTop} className="scroll-mt-3"><StepBar step={step} onStep={goStep} items={stepItems} /></div>

      {/* ① ชิ้นตัด */}
      <div className={step === 2 ? "space-y-4" : "hidden"}>
      <Card title="ชิ้นตัด" tag="need" right={source && <span className="truncate text-[12px] text-slate-500">จาก {source}</span>}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setBomPick(true)} className={`inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[12px] ${srcPanel === "bom" ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"}`}><Icon name="measure" /> ดึงจากสูตร BOM</button>
          <button type="button" onClick={() => setMoPick(true)} className={`inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[12px] ${srcPanel === "mo" ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"}`}><Icon name="repeat" /> ก๊อปจากใบสั่งผลิตเก่า</button>
          <button type="button" onClick={() => setDsPick(true)} className={`inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[12px] ${srcPanel === "ds" ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50"}`}><Icon name="palette" /> ดึงจาก Design Dashboard</button>
          <button type="button" onClick={() => setShapeOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 bg-white px-3 text-[12px] text-violet-700 hover:bg-violet-50"><Icon name="edit" /> วาดชิ้นทรงพิเศษ{shaped ? ` (${pieces.filter((p) => p.outline).length})` : ""}</button>
          <button type="button" onClick={() => setPhotoOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-200 bg-white px-3 text-[12px] text-violet-700 hover:bg-violet-50" title="ถ่ายรูปแพทเทิร์นกระดาษ → ลอกเส้นรอบชิ้นให้ (ในเครื่อง ไม่ใช้ AI)"><Icon name="camera" /> ถ่ายรูปแบบกระดาษ</button>
          <button type="button" onClick={() => setHelp((v) => !v)} className={`inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[12px] ${help ? "border-slate-400 bg-slate-100 text-slate-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}><Icon name="help" /> วิธีใช้</button>
          {curBom?.product_sku && <button type="button" onClick={() => setBomEdit(curBom.product_sku)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 text-[12px] text-amber-800 hover:bg-amber-100" title="ขนาดชิ้นในสูตรไม่ตรง → แก้ที่สูตรเลย (บันทึกแล้วดึงชิ้นใหม่ให้)"><Icon name="edit" /> แก้สูตร BOM นี้</button>}
          <span className="text-[12px] text-slate-400">หรือพิมพ์ขนาดชิ้นเองในตารางด้านล่าง</span>
        </div>
        {help && <HowTo onClose={() => setHelp(false)} />}
        {mode === "single" && <FabricPrintSetup open={printOpen} onClose={() => setPrintOpen(false)} items={printItems} meta={printMeta} buildCut={buildCut} calcId={calcCur?.id ?? null} docNo={fabric?.code ?? calcCur?.name ?? null} shapeMode={shapeMode} />}
        {srcPanel !== "" && (
          <div className="mb-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
            {srcPanel === "bom" && <div className="mb-1 text-[12px] text-slate-600">บันทึกสูตร {curBom?.bom_code ?? ""} แล้ว → เลือกผ้าเพื่อดึงชิ้นใหม่ <button type="button" onClick={() => setBomPick(true)} className="ml-1 text-indigo-600 underline">เลือกสินค้าอื่น</button></div>}
            {srcPanel === "ds" && <div className="mb-1 flex flex-wrap items-center gap-2 text-[12px] text-slate-600">ผ้าในใบออกแบบ {curSheet?.code ?? ""} (แยกตามแท็บ) → เลือกผ้า <button type="button" onClick={() => setDsPick(true)} className="text-indigo-600 underline">เลือกใบอื่น</button>
              {(srcFabrics?.length ?? 0) > 1 && <button type="button" onClick={sheetToFamily} className="ml-auto inline-flex h-7 items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2.5 text-[12px] font-medium text-violet-700 hover:bg-violet-100"><Icon name="stack-2" /> คิดทุกผ้าในใบนี้พร้อมกัน</button>}</div>}
            {srcPanel === "mo" && <div className="mb-1 text-[12px] text-slate-600">ผ้าในใบที่เลือก (ชิ้นต่อใบ = ชิ้นที่ระบบวางไว้ ÷ จำนวนในใบ) → เลือกผ้า <button type="button" onClick={() => setMoPick(true)} className="ml-1 text-indigo-600 underline">เลือกใบอื่น</button></div>}
            {srcBusy && <div className="mt-2 text-[12px] text-slate-500">กำลังโหลด…</div>}
            {srcFabrics && (srcFabrics.length === 0
              ? <div className="mt-2 text-[12px] text-amber-700">{srcPanel === "ds" ? "ใบนี้ยังไม่มีบรรทัดตีราคาที่ใส่ กว้าง × ยาว × ชิ้น — ไปใส่ขนาดชิ้นในแท็บตีราคาของใบงานก่อน" : srcPanel === "mo" ? "ใบนี้ยังไม่มีผังชิ้นตัด (ยังไม่ได้กด “อัพเดตวัตถุดิบตาม BOM” หรือไม่มีผ้าที่ใส่ขนาดชิ้น)" : "สูตรนี้ยังไม่มีบรรทัดที่ใส่ขนาดชิ้นตัด (กว้าง × ยาว)"}</div>
              : <div className="mt-2 flex flex-wrap gap-1.5">
                  {srcFabrics.map((f) => (
                    <button key={`${f.sku}|${f.note}`} type="button" onClick={() => useSrcFabric(f)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[12px] hover:border-indigo-400">
                      <div className="font-medium text-slate-700">{f.name}</div>
                      <div className="text-slate-400">{f.sku.startsWith("(") ? "" : `${f.sku} · `}{f.note ? `${f.note} · ` : ""}{f.pieces.length} แบบชิ้น</div>
                    </button>
                  ))}
                </div>)}
          </div>
        )}
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
          <CutStatusBadge st={cst} />
          <span className="min-w-0 flex-1 text-[12px] text-slate-500">{cst.detail}</span>
          {origin
            ? <button type="button" onClick={() => setMeasure({ product_sku: origin.product_sku, component_sku: origin.component_sku, label: `${origin.product_sku} · ${fabricLabel}`, fp, unit: u, est_per_unit: estPerUnit, mo_no: origin.mo_no ?? null, qty: origin.mo_qty })}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 text-[12px] font-medium text-emerald-700 hover:bg-emerald-50"><Icon name="measure" /> {cst.state === "measured" ? "วัดใหม่ / ดูผลวัด" : "บันทึกผลวัดจริง"}</button>
            : <span className="text-[11.5px] text-slate-400">ดึงชิ้นจากสูตร BOM หรือใบสั่งผลิตก่อน ถึงบันทึกผลวัดจริงได้</span>}
        </div>
        <div data-fix="pieces" className="rounded-lg"><MiniTable rows={pieces} columns={pieceCols} rowKey={(p) => p.key} hideToolbar dense zebra={false} /></div>
        <button type="button" onClick={() => setPieces((p) => [...p, newPiece()])} className="mt-2 inline-flex h-8 items-center gap-1 rounded-full border-2 border-dashed border-indigo-200 px-3 text-[12px] font-medium text-indigo-600 hover:bg-indigo-50"><Icon name="add" /> เพิ่มชิ้น</button>
      </Card>
      </div>

      {/* ② ผ้า + ค่าตั้ง — 3 ระดับ: กล่องหลัก (ต้องกรอก) → กลุ่มเทา (ปรับบ้าง) → ขั้นสูง (ยุบไว้) */}
      <div className={step === 1 ? "space-y-3" : "hidden"}>
      {defaultsBar}
        <section className="rounded-2xl border-2 border-indigo-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center gap-2"><h3 className="text-sm font-bold text-slate-800">{calcDir === "have" ? "ผ้ามีเท่าไหร่" : "ผลิตกี่ใบ"} · ผ้าอะไร</h3><span className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700">จำเป็น</span>
            <span className="ml-auto inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[12px]">
              {([["buy", `ผลิตกี่ใบ → ต้องซื้อกี่${uHave}`], ["have", "ผ้ามีเท่านี้ → ทำได้กี่ใบ"]] as ["buy" | "have", string][]).map(([k, l]) => (
                <button key={k} type="button" onClick={() => { setCalcDir(k); if (k === "have" && !(have > 0) && stockReady) setHave(Math.floor(stock * 100) / 100); }} className={`rounded-md px-2.5 py-1 ${calcDir === k ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-indigo-50"}`}>{l}</button>
              ))}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {calcDir === "have"
              ? <Field fix="have" label={`ผ้าที่มี (${uHave})`} hint={stockReady ? `สต็อกมี ${fmt(stock)} ${uHave}` : fabric ? undefined : "พิมพ์เอง หรือเลือกผ้าแล้วกด “ใช้สต็อกที่มี”"}>
                  <div className="flex gap-1.5"><div className="min-w-0 flex-1"><Num value={have} onChange={setHave} big /></div>
                    <button type="button" disabled={!stockReady} onClick={() => setHave(Math.floor(stock * 100) / 100)} title={stockReady ? "ใช้ยอดสต็อกของผ้าที่เลือก" : "เลือกผ้า (SKU) ที่นับสต็อกเป็นหลา/เมตร/ผืนก่อน"} className="shrink-0 whitespace-nowrap rounded-lg border border-indigo-200 bg-white px-2 text-[11.5px] text-indigo-700 hover:bg-indigo-50 disabled:opacity-40">ใช้สต็อกที่มี</button></div>
                </Field>
              : <Field fix="qty" label="จำนวนผลิต (ใบ)"><Num value={qtyIn} onChange={setQty} big /></Field>}
            <div className="col-span-2 md:col-span-3">
              <div className="min-w-0">
                <div className="mb-0.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">เลือกผ้า — ไม่เลือกก็ได้
                  <span className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 font-normal">
                    {([["sku", "วัตถุดิบในคลัง (SKU)"], ["cost", "วัตถุดิบที่ตีราคา"]] as ["sku" | "cost", string][]).map(([k, l]) => (
                      <button key={k} type="button" onClick={() => setFabricSrc(k)} className={`rounded px-2 py-0.5 ${fabricSrc === k ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-indigo-50"}`}>{l}</button>
                    ))}
                  </span>
                </div>
                {fabricSrc === "sku"
                  ? <ComponentPicker sku={fabric?.code ?? ""} name={fabric?.name ?? ""} imageKey={fabric?.image_key} placeholder="— ค้นผ้า / วัตถุดิบ —" onPick={(c) => pickFabric(c)} />
                  : <CostMaterialPicker value={costMat} onPick={(m) => void applyCostMat(m)} />}
                {costMat && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-slate-500">
                    <span>ใช้ <b className="font-medium text-slate-700">{costMat.name}</b>{fabric ? <> · ผูก SKU {fabric.code} (หักสต็อก)</> : (costMat.sku_codes?.length ?? 0) > 1 ? <> · ผูก SKU {costMat.sku_codes!.length} ตัว (ไม่หักสต็อก — เลือก SKU เองได้)</> : <> · ไม่ได้ผูก SKU (ไม่หักสต็อก)</>}</span>
                    {costPriceOptions(costMat).length > 1 && <span className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
                      {costPriceOptions(costMat).map((o) => <button key={o.key} type="button" onClick={() => { setCostKind(o.key); setPrice(o.value); }} className={`rounded px-1.5 py-0.5 ${costKind === o.key ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-indigo-50"}`}>{o.label} ฿{o.value.toLocaleString("th-TH")}</button>)}
                    </span>}
                  </div>
                )}
              </div>
            </div>
            <Field label="ผ้ามาเป็น"><Seg value={form} onChange={setForm} options={[["roll", "ม้วน"], ["sheet", "ผืน"]]} /></Field>
            <Field fix="face" label={form === "sheet" ? "ผืนกว้าง (ซม.)" : "หน้ากว้างเต็ม (ซม.)"}><Num value={face} onChange={setFace} big /></Field>
            {form === "sheet" && <Field fix="sheet_len" label="ผืนยาว (ซม.)"><Num value={sheetLen} onChange={setSheetLen} big /></Field>}
            <div className="col-span-2 flex items-end pb-1 text-[12px] text-slate-500 md:col-span-1">หน้าใช้ได้จริง&nbsp;<b className="text-slate-800">{fmt(face - trim, 1)} ซม.</b></div>
          </div>
        </section>
        <div className="grid gap-3 lg:grid-cols-2">
          <Group title="การตัด" fix={["trim", "rotate"]} chips={[`หักริม ${fmt(trim, 1)} ซม.`, rotate ? "หมุนชิ้นได้" : "ห้ามหมุน"]}>
            <div className="grid grid-cols-2 gap-2">
              <Field fix="trim" dot={chg("trim")} label="หักริม ข้างละ (ซม.)" hint={`รวม 2 ข้าง = ${fmt(trim, 1)} ซม. · ${family ? "ผ้าม้วน · ผ้าผืนไม่หักริม" : "ริมผ้าตัดใช้ไม่ได้ · ปกติข้างละ 1-2"}`}><Num value={Math.round((trim / 2) * 100) / 100} onChange={(v) => setTrim(Math.round(v * 2 * 100) / 100)} /></Field>
              <Field fix="rotate" dot={chg("rotate")} label="ทางผ้า" hint={rotate ? "ผ้าเรียบ" : "ผ้าลาย/ขน/เงา"}><Seg value={rotate ? "1" : "0"} onChange={(v) => setRotate(v === "1")} options={[["1", "หมุนได้"], ["0", "ห้ามหมุน"]]} /></Field>
            </div>
          </Group>
          <Group title="การซื้อ" chips={[...(form === "roll" ? [unit === "m" ? "เมตร" : "หลา", round === "roll" ? "ปัดม้วนเต็ม" : round === "none" ? "ไม่ปัด" : `ปัด${u}เต็ม`] : []), price > 0 ? `฿${fmt(price)}/${u}` : "ยังไม่ใส่ราคา"]}>
            <div className="grid grid-cols-2 gap-2">
              {form === "roll" && <Field dot={chg("unit")} label="ซื้อเป็น"><Seg value={unit} onChange={changeUnit} options={[["yd", "หลา"], ["m", "เมตร"]]} /></Field>}
              {form === "roll" && <Field dot={chg("round")} label="ปัดขึ้น"><Seg value={round} onChange={setRound} options={[["unit", `${unit === "m" ? "เมตร" : "หลา"}เต็ม`], ["roll", "ม้วนเต็ม"], ["none", "ไม่ปัด"]]} /></Field>}
              <Field label={`ราคา / ${u} (บาท)`} hint={!fabric?.standard_price ? "ใส่เพื่อดูงบ" : unitOk ? "ดึงต้นทุนจากรหัสผ้า แก้ได้" : `ต้นทุนในระบบเป็นต่อ ${fabric.uom_name} — กรอกเอง`}><Num value={price} onChange={setPrice} /></Field>
              {form === "roll" && <Field dot={chg("rollLen")} label={`1 ม้วนยาว (${unit === "m" ? "เมตร" : "หลา"})`}><Num value={rollLen} onChange={setRollLen} /></Field>}
            </div>
          </Group>
        </div>
        <Group title="ขั้นสูง" tone="plain" defaultOpen={waste !== 3 || shrink > 0 || repeat > 0 || gap > 0} chips={[`เผื่อเสีย ${fmt(waste, 1)}%`, `หด ${fmt(shrink, 1)}%`, repeat > 0 ? `ลายซ้ำ ${fmt(repeat, 1)} ซม.` : "ไม่มีลายซ้ำ", `เว้น ${fmt(gap, 1)} ซม.`]}>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Field dot={chg("waste")} label="เผื่อเสีย %" hint="หัว-ท้ายม้วน/ตำหนิ · แนะนำ 3"><Num value={waste} onChange={setWaste} /></Field>
            <Field dot={chg("shrink")} label="ผ้าหดตัว %" hint="ขยายชิ้นเผื่อหด · ไม่หด = 0"><Num value={shrink} onChange={setShrink} /></Field>
            <Field label="ลายซ้ำ (ซม.)" hint={repeat > 0 ? "ติ๊ก “ตรงลาย” ที่ชิ้นในขั้น 1" : "ผ้าลายต้องตรงลาย · ไม่มี = 0"}><Num value={repeat} onChange={setRepeat} /></Field>
            <Field dot={chg("gap")} label="เว้นระหว่างชิ้น (ซม.)" hint="ค่าเริ่ม 1 (ตรงกับใบสั่งผลิต)"><Num value={gap} onChange={setGap} /></Field>
          </div>
        </Group>
      {panelCard}
      {/* เทียบหน้ากว้าง */}
      <Card title="เทียบหน้ากว้าง — ผ้าหน้าไหนคุ้มสุด" tag="rec">
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px]">
          <span className="text-slate-500">เพิ่มหน้าที่จะเทียบ:</span>
          {QUICK_WIDTHS.filter((w) => w !== face && !widths.some((x) => x.face === w)).map((w) => (
            <button key={w} type="button" onClick={() => setWidths((p) => [...p, { key: `w${_k++}`, face: w, price }])} className="h-7 rounded-full border border-slate-200 bg-white px-2.5 hover:border-indigo-300">+ {w} ซม.</button>
          ))}
          <button type="button" onClick={() => setWidths((p) => [...p, { key: `w${_k++}`, face: 0, price }])} className="h-7 rounded-full border border-dashed border-slate-300 px-2.5 text-slate-500 hover:bg-slate-50">+ ใส่เอง</button>
        </div>
        {widths.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {widths.map((w) => (
              <div key={w.key} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[12px]">
                <span className="text-slate-500">หน้า</span>
                <input type="number" min={0} value={w.face || ""} onChange={(e) => setWidths((p) => p.map((x) => x.key === w.key ? { ...x, face: Number(e.target.value) || 0 } : x))} className={`${inputCls} !h-7 !w-16 !px-1`} />
                <span className="text-slate-500">ซม. ราคา</span>
                <input type="number" min={0} value={w.price || ""} onChange={(e) => setWidths((p) => p.map((x) => x.key === w.key ? { ...x, price: Number(e.target.value) || 0 } : x))} className={`${inputCls} !h-7 !w-16 !px-1`} />
                <button type="button" title="เอาออก" onClick={() => setWidths((p) => p.filter((x) => x.key !== w.key))} className="rounded p-0.5 text-slate-400 hover:text-rose-600"><Icon name="delete" /></button>
              </div>
            ))}
          </div>
        )}
        {cmp.length > 0
          ? <MiniTable rows={cmp} columns={cmpCols} rowKey={(r) => `${r.face_width_cm}-${r.price ?? ""}`} hideToolbar dense />
          : <div className="text-[12px] text-slate-400">ยังไม่ได้เพิ่มหน้ากว้างที่จะเทียบ — ค่าตั้งอื่น (ริม เผื่อเสีย ปัดขึ้น) ใช้เหมือนขั้น 2</div>}
      </Card>
      </div>


      {/* ปุ่มย้อน / ถัดไป */}
      <div className="flex items-center justify-between gap-2">
        {step > 1 ? <button type="button" onClick={() => goStep((step - 1) as 1 | 2)} className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-600 hover:bg-slate-50">‹ ย้อน</button> : <span />}
        {step < 2 && <button type="button" onClick={() => goStep(2)} className="h-10 rounded-xl bg-indigo-600 px-5 text-sm font-medium text-white hover:bg-indigo-700">ถัดไป: ชิ้นตัด ›</button>}
      </div>
      </div>

      {/* เส้นแบ่งลากปรับกว้าง (จอกว้างเท่านั้น) */}
      <PaneGrip pane={sumPane} className="hidden lg:flex" label="ลากปรับความกว้างแผงผล · ดับเบิลคลิก = ขนาดเริ่มต้น" />
      {/* สรุปด้านขวา (จอกว้าง / iPad แนวนอน) — เห็นตลอดไม่ว่าอยู่ขั้นไหน */}
      <aside className="hidden min-w-0 lg:block">
        {sumPane.hidden ? (
          <button type="button" onClick={() => sumPane.setHidden(false)} title="แสดงผังการวาง" style={{ top: 12 }} className="sticky flex h-28 w-full flex-col items-center justify-center gap-1 rounded-2xl border border-indigo-200 bg-white text-indigo-600 shadow-sm hover:bg-indigo-50">
            <Icon name="arrow-left" /><span className="text-[11px] [writing-mode:vertical-rl]">ผังการวาง</span>
          </button>
        ) : (
        <div className="sticky rounded-2xl border border-indigo-200 bg-white p-3 shadow-sm" style={{ top: 12 }} data-buy-layout>
          <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-slate-500"><Icon name="layout-grid" /> ผังการวาง
            {res.ok && <span className="font-normal text-slate-400">หน้า {fmt(res.usable_width_cm, 1)} ซม.</span>}
            {nestSwitch}
            {shapeSwitch}
            {res.ok && res.layout && <button type="button" onClick={() => { setFullZoom(1); setLayoutFull(true); }} title="ขยายผังเต็มจอ" className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[11.5px] font-normal text-slate-600 hover:bg-slate-50"><Icon name="maximize" /> เต็มจอ</button>}
            <button type="button" onClick={() => sumPane.setHidden(true)} title="ซ่อนผัง (พื้นที่ทำงานเต็มกว้าง)" className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><Icon name="layout-sidebar-right" /></button>
          </div>
          {!res.ok ? <FixBox compact fix={res.fix} error={res.error} onAction={onFix} />
            : wide && (<>
            {(eff.layout ?? res.layout) && (
              <div>
                <FabricLayoutPreview expected={expected} result={eff.layout ?? res.layout!} faceWidthCm={res.usable_width_cm} sheetLengthCm={layoutSheetLen(input, res)} mode={res.panel ? "sheet" : form} numbers={nums} outlines={outlines} shapeMode={shapeMode} width={Math.max(160, sumPane.width - 44)} maxHeight={layoutMaxH} />
                {nestStatus}
                {shaped && form === "sheet" && <div className="mt-2 text-[12px] text-amber-700">ผ้าผืน: วางตามทรงจริงยังคิดได้เฉพาะผ้าม้วน (ตัดต่อเนื่อง / ตัดเป็นแผ่น) — ตอนนี้ใช้กรอบของชิ้นทรงพิเศษ</div>}
              </div>
            )}
            </>)}
          <div className="mt-2"><CutStatusBadge st={cst} /></div>
        </div>
        )}
      </aside>
      </div>

      {/* มือถือ / iPad แนวตั้ง: ผังการวางอยู่ล่างสุด */}
      {!wide && res.ok && res.layout && (
        <section className="rounded-2xl border border-indigo-200 bg-white p-3 shadow-sm lg:hidden">
          <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-slate-500"><Icon name="layout-grid" /> ผังการวาง <span className="font-normal text-slate-400">หน้า {fmt(res.usable_width_cm, 1)} ซม.</span><span className="ml-auto flex flex-wrap gap-1">{nestSwitch}{shapeSwitch}</span></div>
            {(eff.layout ?? res.layout) && (
              <div className="mt-3">
                <FabricLayoutPreview expected={expected} result={eff.layout ?? res.layout!} faceWidthCm={res.usable_width_cm} sheetLengthCm={layoutSheetLen(input, res)} mode={res.panel ? "sheet" : form} numbers={nums} outlines={outlines} shapeMode={shapeMode} />
                {nestStatus}
                {shaped && form === "sheet" && <div className="mt-2 text-[12px] text-amber-700">ผ้าผืน: วางตามทรงจริงยังคิดได้เฉพาะผ้าม้วน (ตัดต่อเนื่อง / ตัดเป็นแผ่น) — ตอนนี้ใช้กรอบของชิ้นทรงพิเศษ</div>}
              </div>
            )}
        </section>
      )}
      </>}

      {layoutFull && res.ok && res.layout && (
        <ERPModal open onClose={() => setLayoutFull(false)} size="xl" defaultExpanded title="ผังการวาง (เต็มจอ)"
          description={`หน้าผ้า ${fmt(res.usable_width_cm, 1)} ซม.${res.panel ? ` · ตัดเป็นแผ่นยาว ${fmt(res.panel.length_cm, 0)} ซม. × ${fmt(res.panel.sheets, 0)} แผ่น (ขอบบน/ล่างข้างละ ${fmt(res.panel.edge_cm, 1)} ซม. ไม่แสดงในผัง)` : ""} · ปุ่ม − / + ย่อขยาย`}>
          <div className="mb-2 flex items-center gap-1.5 text-[12px] text-slate-600">
            <button type="button" onClick={() => setFullZoom((z) => Math.max(0.4, Math.round((z - 0.2) * 10) / 10))} className="h-8 w-8 rounded-lg border border-slate-200 hover:bg-slate-50" aria-label="ย่อ">−</button>
            <span className="w-12 text-center tabular-nums">{Math.round(fullZoom * 100)}%</span>
            <button type="button" onClick={() => setFullZoom((z) => Math.min(4, Math.round((z + 0.2) * 10) / 10))} className="h-8 w-8 rounded-lg border border-slate-200 hover:bg-slate-50" aria-label="ขยาย">+</button>
            <button type="button" onClick={() => setFullZoom(1)} className="h-8 rounded-lg border border-slate-200 px-2 hover:bg-slate-50">พอดีจอ</button>
            {(nestSwitch || shapeSwitch) && <span className="ml-auto flex flex-wrap gap-1">{nestSwitch}{shapeSwitch}</span>}
          </div>
          <div className="overflow-x-auto">
            <FabricLayoutPreview expected={expected} result={eff.layout ?? res.layout!} faceWidthCm={res.usable_width_cm} sheetLengthCm={layoutSheetLen(input, res)} mode={res.panel ? "sheet" : form} numbers={nums} outlines={outlines} shapeMode={shapeMode}
              width={Math.round(Math.min(1500, Math.max(320, (typeof window !== "undefined" ? window.innerWidth : 1200) - 160)) * fullZoom)} maxHeight={Math.max(400, winH - 230)} />
          </div>
        </ERPModal>
      )}
      <ConfirmDialog open={coConfirm} onClose={() => setCoConfirm(false)} onConfirm={() => void saveCompany()} confirmText="ตั้งเป็นค่าของบริษัท"
        title="ตั้งเป็นค่าเริ่มต้นของบริษัท?" message="ทุกคนที่ยังไม่ได้บันทึกค่าของตัวเองจะได้ค่าตั้งผ้าชุดนี้ตอนเปิดหน้า (กดย้อนกลับได้ในแถบแจ้งผล)" />
      <DesignSheetPickerModal open={dsPick} onClose={() => setDsPick(false)} title="ดึงชิ้นตัดจากใบงานไหน?" confirmText="ใช้ใบนี้" onConfirm={(sh) => void loadSheet(sh)} />
      <QuickFabricCalc onSend={fromQuick} />
      <BomPickModal open={bomPick} onClose={() => setBomPick(false)} onUse={onBomPicked} onUseMo={(no) => { setBomPick(false); void loadMo(no); }} />
      {bomEdit && <BomEditorModal sku={bomEdit} onClose={(changed) => void afterBomEdit(changed)} />}
      {shapeOpen && <ShapeEditor open onClose={closeEditor} onSave={applyShapes} fabricRef={face - trim > 0 ? { width_cm: face - trim } : null} initialEdit={!!rowEdit} title={rowEdit ? "ปรับทรงชิ้นนี้ (ขนาดจริง ซม.)" : "วาดชิ้นทรงพิเศษ (ขนาดจริง ซม.)"}
        initial={shapeInit ?? pieces.filter((p) => p.shape).map((p) => p.shape as EditorPiece)} />}
      {photoOpen && <PhotoModal open traceOnly onClose={() => setPhotoOpen(false)} onPieces={(ps) => fromPhoto(ps)} onDraft={() => { /* ไม่ใช้ทาง AI ในหน้านี้ */ }} />}
      <MeasureModal target={measure} current={pairKey ? checks[pairKey] ?? null : null} onClose={() => setMeasure(null)} onSaved={reloadChecks} />
      <MoMultiPickerModal open={moPick} onClose={() => setMoPick(false)} single scope="history" title="เลือกใบสั่งผลิตเก่าที่จะก๊อปชิ้นตัด" confirmLabel="ใช้ใบนี้"
        onConfirm={(rows) => { setMoPick(false); if (rows[0]) void loadMo(rows[0].mo_no); }} />
    </div>
  );
}

/** วิธีใช้ส่วน "ชิ้นตัด" (เจ้าของขอ 2026-11-13 "ทำเลยมีวิธีใช้ด้วยนะ") */
function HowTo({ onClose }: { onClose: () => void }) {
  const Step = ({ n, t, children }: { n: number; t: string; children: ReactNode }) => (
    <li className="flex gap-2"><span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">{n}</span><div><b className="text-slate-800">{t}</b><div className="text-slate-600">{children}</div></div></li>
  );
  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3 text-[12.5px] leading-relaxed">
      <div className="mb-2 flex items-center gap-2"><Icon name="guide" /><b className="text-slate-800">วิธีใส่ชิ้นตัด</b><button type="button" onClick={onClose} className="ml-auto text-[12px] text-slate-500 hover:underline">ปิด</button></div>
      <ol className="grid gap-2.5 md:grid-cols-2">
        <Step n={1} t="พิมพ์เอง">ใส่ชื่อชิ้น · กว้าง × ยาว (ซม.) · ชิ้นต่อใบ ในตาราง · กด “เพิ่มชิ้น” ได้เรื่อย ๆ · ก๊อปแถวด้วยปุ่มข้างหลัง</Step>
        <Step n={2} t="ดึงจากสูตร BOM">เลือกสินค้า → เลือกผ้าในสูตร → ได้ชิ้นตัดพร้อมเลือกผ้าให้ · ขนาดไม่ตรง กด “แก้สูตร BOM นี้” แก้แล้วบันทึก ระบบดึงใหม่ให้ · ตั้ง “ชื่อชิ้น” ในสูตรได้ (ช่องใหม่) จะโชว์ในผังและใบวิธีตัด</Step>
        <Step n={3} t="ก๊อปจากใบสั่งผลิตเก่า">เลือกใบที่เคยผลิต (รวมใบที่ปิดแล้ว) → เลือกผ้า → ได้ชิ้นต่อใบจากผังที่ระบบเคยวางไว้</Step>
        <Step n={4} t="ปรับทรงรายแถว">กดปุ่ม “ปรับทรง” (รูปเล็กหลังชื่อ) → ตัววาดเปิดพร้อมแก้จุดทันที (ลูกศรขาว A): ลากจุด · ลากกรอบที่ว่างเลือกหลายจุด · Delete ลบจุด · ลูกศรคีย์บอร์ดขยับ · คลิกจุดมุมแล้วลากวงกลม ◉ เข้าด้านใน = มุมโค้ง (บอก R:) · ปุ่ม + เพิ่มจุดบนเส้น · − ลบจุด · Shift+C แปลงมุม↔โค้ง → “ใช้ขนาดนี้” · รูปเล็กหลังชื่อเปลี่ยนตามทรงจริง</Step>
        <Step n={5} t="วาดชิ้นทรงพิเศษ">วาดชิ้นใหม่ทั้งหมด (สี่เหลี่ยม วงกลม ปากกาโค้ง วางจาก Illustrator) · ตั้งชื่อและจำนวนต่อใบในแผงด้านขวาของชิ้น</Step>
        <Step n={6} t="ถ่ายรูปแบบกระดาษ">วางแพทเทิร์นกระดาษบน <b>พื้นสีตัดกัน</b> ถ่าย <b>ตรงจากด้านบน</b> ไม่มีเงาพาด · ใส่ A4 ไว้ในรูป → คลิก 4 มุม A4 แก้รูปเอียง (หรือบอกความกว้างจริงของชิ้นที่กว้างสุด) → ติ๊กชิ้นที่เอา → ระบบเปิดตัววาดให้ <b>ตรวจขนาด/เกลาเส้น/ตั้งเผื่อเย็บ</b> ก่อนใช้ · ลอกในเครื่อง ไม่ใช้ AI ไม่เสียเงิน</Step>
        <Step n={7} t="ห้ามหมุน · ตรงลาย">ผ้าลาย/มีขน ติ๊ก “ห้ามหมุน” รายชิ้น · ผ้าที่ต้องตรงลาย ใส่ “ลายซ้ำ (ซม.)” แล้วติ๊ก “ตรงลาย” ที่ชิ้น</Step>
        <Step n={8} t="วัดจริงแล้ว = พิสูจน์แล้ว">ตัดจริงแล้วกด “บันทึกผลวัดจริง” (ใส่ใบสั่งผลิต · ตัดกี่ใบ · ใช้ผ้าจริงเท่าไร) → ป้ายเปลี่ยนเป็นเขียว และใบวิธีตัดขึ้นตรา “พิสูจน์แล้ว”</Step>
      </ol>
      <p className="mt-2 text-[11.5px] text-slate-500">ชิ้นทรงพิเศษ: ผังด้านล่างวางเป็นกรอบสี่เหลี่ยม · กด “วางตามรูปจริง” ในผลคำนวณ ระบบใช้ตัวเลขรูปจริงเฉพาะตอนที่ประหยัดกว่า</p>
    </div>
  );
}
