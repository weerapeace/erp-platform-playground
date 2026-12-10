"use client";
/**
 * Vector Editor — แผงคุณสมบัติ แบ่งหมวดแบบ Illustrator (อ่านหมวดจากทะเบียนกลาง lib/vector-editor/registry PROP_SECTIONS)
 *   แบบ B (2026-12-10): หมวดคั่นด้วยเส้นบาง · พับได้ (จำต่อผู้ใช้) · คำอธิบายวิธีใช้อยู่ใน ⓘ ข้างหัวหมวด (InfoHint กลาง)
 *   โชว์เฉพาะหมวดที่ใช้กับสิ่งที่เลือก: ไม่เลือก = เอกสาร + สีเริ่มต้น · ตัวอักษร = เฉพาะข้อความ · แก้เส้น = โหมดแก้จุด
 *   "ตำแหน่ง · ขนาด · จัดชิด" รวม X|Y · ก|ส 🔗 · หมุน · จัดชิด ไว้หมวดเดียว · ท้ายแผง = คำสั่งด่วน
 *   ตำแหน่งและขนาด · จัดชิด · ลักษณะ · ตัวอักษร/ย่อหน้า · Pathfinder · ชุดสี/spot · วัดงาน
 *   หมวดที่ยังไม่ถึงเซสชัน = พับไว้ + ป้าย "มาในเซสชัน X" · หมวดที่ใช้ได้ตอนนี้ (เซสชัน 2) = ดูค่าอย่างเดียว
 *   เซสชันถัดไป: สลับ enabled ในทะเบียน แล้วเติมเนื้อหาในหมวดนั้นที่ไฟล์นี้ (ช่องพิมพ์มม. ใช้ MoneyInput/ช่องตัวเลขกลาง + CommandHistory)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx (แผงคุณสมบัติ PC · แท็บข้อมูลบนมือถือ)
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DrawLook } from "@/lib/vector-editor/draw-look";
import { StepInput } from "@/components/step-input";
import { docMatrixOf, rotationOf, type AlignMode } from "@/lib/vector-editor/scene-edit";
import type { useEditActions } from "./use-edit-actions";
import type { useStyleActions } from "./use-style-actions";
import type { usePathActions } from "./use-path-actions";
import type { useCanvasTools } from "./use-canvas-tools";
import { FACTORY_TOOL_ACTIONS } from "@/lib/vector-editor/leather";
import type { PathEdit } from "./vector-canvas";
import { apply } from "@/lib/vector-editor/geometry";
import { measureScene, type MeasureResult } from "@/lib/vector-editor/measure";
import { ColorChip, ColorInput, swatchBackground } from "@/components/color-picker";
import { STROKE_ALIGNS } from "@/lib/vector-editor/stroke-align";
import { useBrandSwatches } from "@/lib/brand-swatches";
import { docColors } from "@/lib/vector-editor/scene-style";
import { Icon } from "@/components/icon";
import { InfoHint } from "@/components/info-hint";
import { Popover } from "@/components/popover";
import { useUserPref } from "@/lib/use-user-pref";
import { boxEmpty, type Box } from "@/lib/vector-editor/geometry";
import { PROP_SECTIONS, soonLabel, type PropSectionId } from "@/lib/vector-editor/registry";
import type { SceneItem, SceneNode, VectorScene } from "@/lib/vector-editor/scene";
import { NODE_TYPE_TH, SpotChip } from "./structure-tree";
import { useT } from "@/components/i18n";
import { DOC_UNITS, UNIT_STEP, fromUnit, parseUnitInput, toUnit, unitInputError, unitLabel, unitName, type DocUnit } from "@/lib/vector-editor/units";

type Edit = ReturnType<typeof useEditActions>;
type Sty = ReturnType<typeof useStyleActions>;
type Props = {
  scene: VectorScene | null; selection: string[]; missingFonts: Set<string>; rev?: number; edit?: Edit | null;
  /** เซสชัน 3b: สี/ลักษณะ/ข้อความ (null = ดูอย่างเดียว) */
  style?: Sty | null;
  onEditText?: (vid: string) => void;
  onFindReplace?: () => void;
  /** เซสชัน 6a: แก้เส้น */
  paths?: ReturnType<typeof usePathActions> | null;
  /** เครื่องมือโรงงาน + แปลงรูปในที่ */
  tools?: ReturnType<typeof useCanvasTools> | null;
  /** แปลงข้อความที่เลือกเป็นเส้น */
  onOutline?: () => void;
  /** เปิดแผงแปลงรูปเป็นเส้น (รูปที่เลือก) */
  onTraceImage?: () => void;
  /** สีสำหรับชิ้นที่จะวาดต่อ (โชว์/แก้ในหมวดสีตอนไม่ได้เลือกอะไร) */
  drawLook?: DrawLook;
  onDrawLook?: (l: DrawLook) => void;
  /** เนื้อหมวดตัวอักษร (ฟอนต์/ขนาด/ระยะ — editor-view ประกอบให้ เพราะต้องรู้ว่ากำลังพิมพ์อยู่ไหม) */
  characterBody?: React.ReactNode;
  /** อาร์ตบอร์ด (ไม่ได้เลือกชิ้น / เครื่องมืออาร์ตบอร์ด): ขนาดหน้า มม. + พอดีกับงาน/ที่เลือก */
  artboard?: { wMm: number; hMm: number; onSize: (wMm: number, hMm: number) => void; onFitArt: () => void; onFitSel?: () => void } | null;
  /** คำอธิบายหมวดตัวอักษร (ⓘ) — editor-view บอกว่ากำลังพิมพ์ / ใช้กับที่เลือก / ค่าข้อความใหม่ */
  characterHint?: string;
  /** โชว์หมวดตัวอักษรแม้ไม่ได้เลือกข้อความ (กำลังพิมพ์ / ถือเครื่องมือข้อความ) */
  textActive?: boolean;
  /** ปุ่ม "แก้จุด (A)" ในคำสั่งด่วน */
  onDirect?: () => void;
  pathEdit?: PathEdit | null;
  nodeSel?: string[];
  onNodeSel?: (keys: string[]) => void;
  /** หน่วยตำแหน่ง/ขนาดของไฟล์ (lib/vector-editor/units) · ไม่ส่ง = มม. */
  unit?: DocUnit;
  /** เปลี่ยนหน่วย (ไม่ลง Ctrl+Z — ไม่ใช่การแก้งาน) */
  onUnit?: (u: DocUnit) => void;
  /** หน่วยเริ่มต้นของไฟล์ใหม่ (ค่าตั้งต่อคน) */
  defaultUnit?: DocUnit;
  onDefaultUnit?: (u: DocUnit) => void;
};

/** ปุ่ม R / S บนแถบเครื่องมือ → โฟกัสช่องหมุน / ช่องกว้าง ในแผงนี้ */
export const focusPropField = (field: "rotate" | "w") => window.dispatchEvent(new CustomEvent("ve-focus-field", { detail: field }));

const colorOf = (p: SceneItem["fill"]) => (p && p.kind === "color" ? p.v : p ? "ไล่สี" : null);

export function PropSections({ scene, selection, missingFonts, rev, edit, style, onEditText, onFindReplace, paths, pathEdit, nodeSel = [], onNodeSel, onOutline, onTraceImage, drawLook, onDrawLook, characterBody, tools, artboard, characterHint, textActive, onDirect, unit = "mm", onUnit, defaultUnit, onDefaultUnit }: Props) {
  const t = useT();
  const U = unit, UL = unitLabel(U);
  /** ช่องระยะตามหน่วยของไฟล์ — พิมพ์หน่วย ("3cm" "10มม.") / คิดเลข ("30+5") ได้ · ค่าที่ส่งออก = มม. */
  const lenInput = (mmV: number, onMm: (mm: number) => void, o: { label: string; cls?: string; min?: number; unitText?: string }) => (
    <StepInput compact value={toUnit(mmV, U)} step={UNIT_STEP[U]} unit={o.unitText ?? UL} className={o.cls ?? "h-7 min-w-0 flex-1 text-[12px]"} ariaLabel={`${o.label} (${UL})`}
      parse={(txt) => parseUnitInput(txt, U)} parseError={unitInputError()}
      onChange={(n) => { if (n == null) return; const mmN = fromUnit(n, U); if (o.min != null && mmN < o.min) return; onMm(mmN); }} />
  );
  /** ความหนาเส้น = pt เสมอ (แบบ Illustrator) · เก็บเป็นมม.เหมือนเดิม */
  const strokeInput = (mmV: number, onMm: (mm: number) => void, label: string) => (
    <StepInput compact value={toUnit(mmV, "pt")} step={0.25} min={0} unit="pt" className="h-7 min-w-0 flex-1 text-[12px]" ariaLabel={`${label} (pt)`}
      parse={(txt) => parseUnitInput(txt, "pt")} parseError={unitInputError()}
      onChange={(n) => n != null && n >= 0 && onMm(fromUnit(n, "pt"))} />
  );
  const brandSwatches = useBrandSwatches(!!style);
  const [pick, setPick] = useState<string | null>(null);
  const [replTo, setReplTo] = useState("#1C1C1B");
  const [swatchMode, setSwatchMode] = useState<"fill" | "stroke">("fill");
  // วัดความยาว/พื้นที่: คำนวณเมื่อกด (ไฟล์ใหญ่หลายพันเส้นใช้เวลา) · เปลี่ยนชิ้นที่เลือก/แก้ฉาก = ล้างผล
  const [measured, setMeasured] = useState<{ key: string; r: MeasureResult } | null>(null);
  const measureKey = `${selection.join(",")}|${rev ?? 0}`;
  // หมวดที่พับไว้ จำต่อผู้ใช้ (ค่าเริ่ม = เปิดทุกหมวด)
  const [open, setOpenPref] = useUserPref<Record<string, boolean>>("vector_editor_prop_open", {}, (r) => (r && typeof r === "object" && !Array.isArray(r) ? (r as Record<string, boolean>) : {}));
  const openRef = useRef(open); openRef.current = open;
  const setOpen = (f: (o: Record<string, boolean>) => Record<string, boolean>) => setOpenPref(f(openRef.current));
  const factoryId = tools?.factory?.id ?? null;
  useEffect(() => { if (factoryId) setOpen((o) => ({ ...o, factory: true })); }, [factoryId]);
  const [lock, setLock] = useState(true);
  const [toPage, setToPage] = useState(false);
  const [arr, setArr] = useState({ n: 3, dx: 20, dy: 0 });
  const selKey = selection.join(",");
  // ช่องหมุน/ย่อ: เก็บค่าที่พิมพ์ล่าสุด แล้วหมุน/ย่อเพิ่มเท่าส่วนต่าง (เลือกชิ้นใหม่ = รีเซ็ต)
  const [rot, setRot] = useState(0);
  const [pct, setPct] = useState(100);
  useEffect(() => {
    const m = scene && selection.length === 1 ? docMatrixOf(scene, selection[0]) : null;
    setRot(m ? Math.round(rotationOf(m) * 100) / 100 : 0); setPct(100);
  }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = (e: Event) => {
      const f = (e as CustomEvent<string>).detail;
      setOpen((o) => ({ ...o, transform: true }));
      requestAnimationFrame(() => (document.querySelector(`[data-ve-field="${f}"] input`) as HTMLInputElement | null)?.focus());
    };
    window.addEventListener("ve-focus-field", h);
    return () => window.removeEventListener("ve-focus-field", h);
  }, []);
  if (!scene) return <p className="px-3 py-1 text-[12px] text-[#8A8984]">รอเปิดไฟล์…</p>;
  const box: Box | null = selection.length ? scene.boxOfMany(selection) : null;
  const hasSel = !!box && !boxEmpty(box);
  const node: SceneNode | null = selection.length === 1 ? scene.node(selection[0]) : null;
  const mm = scene.mmPerUnit;

  // นับชิ้น/จุดของที่เลือก (ไม่ได้เลือก = ทั้งหน้า)
  const stats = (() => {
    const ranges = (selection.length ? selection : [scene.root.vid]).map((v) => scene.node(v)).filter((n): n is SceneNode => !!n);
    let items = 0, points = 0;
    const spots = new Set<string>(), colors = new Set<string>();
    for (const n of ranges) for (let i = n.start; i < n.end; i++) {
      const it = scene.items[i]; items++; points += it.nodes;
      const f = colorOf(it.fill), s = colorOf(it.stroke);
      if (f && f !== "ไล่สี") colors.add(f.toLowerCase()); if (s && s !== "ไล่สี") colors.add(s.toLowerCase());
    }
    const walk = (n: SceneNode) => { if (n.spot) spots.add(n.spot); n.children.forEach(walk); };
    ranges.forEach(walk);
    return { items, points, spots: [...spots], colors: colors.size };
  })();

  // ปุ่มเส้นที่ใช้ได้กับสิ่งที่เลือก (คำสั่งด่วน › เส้น)
  const pathAvail = (() => {
    const ps = paths ? selection.map((v) => paths.pathOf(v)).filter((p): p is NonNullable<typeof p> => !!p) : [];
    const openCount = ps.filter((p) => p.subs.some((x) => !x.closed)).length;
    return {
      join: ps.length === 1 && openCount === 1 ? 1 : ps.length === 2 && openCount === 2 ? 2 : 0,
      release: selection.length === 1 && ps.length === 1 && ps[0].subs.length > 1,
      clipped: selection.some((v) => { const el = scene.node(v)?.el; return !!el && (el.hasAttribute("clip-path") || /clip-path/.test(el.getAttribute("style") ?? "")); }),
    };
  })();
  const textSel = selection.some((v) => scene.node(v)?.type === "text");
  const allText = selection.length > 0 && selection.every((v) => scene.node(v)?.type === "text");

  const body: Record<PropSectionId, ReactNode> = {
    artboard: !artboard ? null : (
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <label className="flex min-w-0 flex-1 items-center gap-1"><span className="w-4 shrink-0 text-[11px] text-[#8A8984]">ก</span>{lenInput(artboard.wMm, (v) => v > 0 && artboard.onSize(v, artboard.hMm), { label: t("ความกว้างอาร์ตบอร์ด", "Artboard width"), min: 0.1 })}</label>
          <label className="flex min-w-0 flex-1 items-center gap-1"><span className="w-4 shrink-0 text-[11px] text-[#8A8984]">ส</span>{lenInput(artboard.hMm, (v) => v > 0 && artboard.onSize(artboard.wMm, v), { label: t("ความสูงอาร์ตบอร์ด", "Artboard height"), min: 0.1 })}</label>
        </div>
        <div className="flex flex-wrap gap-1">
          <Act icon="maximize" label="พอดีกับงานทั้งหมด" onClick={artboard.onFitArt} />
          {artboard.onFitSel && <Act icon="crop" label="พอดีกับที่เลือก" onClick={artboard.onFitSel} />}
        </div>
      </div>
    ),
    transform: !hasSel ? null : (
      <>
        <div className="mb-2 flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-medium text-[#1C1C1B]">{node ? node.name : `เลือก ${selection.length.toLocaleString()} ชิ้น`}</span>
          {node && <span className="shrink-0 text-[#8A8984]">{NODE_TYPE_TH[node.type]}</span>}
        </div>
        {edit ? (() => {
          const fld = (f: "x" | "y" | "w" | "h", k: string, name: string, v: number) => (
            <label key={f} className="flex min-w-0 items-center gap-1" data-ve-field={f} title={`${name} (${UL}) · ${t("พิมพ์หน่วยหรือคิดเลขได้ เช่น 3cm, 30+5", "type a unit or a sum, e.g. 3cm, 30+5")}`}>
              <span className="w-3.5 shrink-0 text-[11px] text-[#8A8984]">{k}</span>
              {lenInput(v, (mmN) => edit.setBoxMm(f, mmN, lock, `box:${f}:${selKey}`), { label: name })}
            </label>
          );
          return (
            <div className="space-y-1.5">
              <div className="grid grid-cols-[1fr_1fr_28px] items-center gap-1.5">
                {fld("x", "X", t("ตำแหน่ง X", "Position X"), (box![0] - scene.page[0]) * mm)}
                {fld("y", "Y", t("ตำแหน่ง Y", "Position Y"), (box![1] - scene.page[1]) * mm)}
                <span />
                {fld("w", t("ก", "W"), t("กว้าง", "Width"), (box![2] - box![0]) * mm)}
                {fld("h", t("ส", "H"), t("สูง", "Height"), (box![3] - box![1]) * mm)}
                <button type="button" onClick={() => setLock((l) => !l)} aria-pressed={lock} title={lock ? "คงสัดส่วน (เปิดอยู่)" : "ไม่คงสัดส่วน"} aria-label="คงสัดส่วน กว้าง-สูง"
                  className={`flex h-7 w-7 items-center justify-center rounded-md border text-[14px] ${lock ? "border-[#1C1C1B] bg-[#1C1C1B] text-white" : "border-[#E6E5E1] text-[#8A8984] hover:bg-[#F6F6F4]"}`}><Icon name="link" /></button>
              </div>
              <div className="grid grid-cols-[1fr_1fr_28px] items-center gap-1.5">
                <label className="flex min-w-0 items-center gap-1" data-ve-field="rotate" title="หมุน (องศา)">
                  <span className="w-3.5 shrink-0 text-[12px] text-[#8A8984]"><Icon name="ve-rotate-right" /></span>
                  <StepInput compact value={rot} step={1} unit="°" className="h-7 min-w-0 flex-1 text-[12px]" ariaLabel="หมุน องศา"
                    onChange={(n) => { if (n == null) return; edit.rotate(n - rot, `rot:${selKey}`); setRot(n); }} />
                </label>
                <label className="flex min-w-0 items-center gap-1" data-ve-field="pct" title="ย่อขยาย (%)">
                  <span className="w-3.5 shrink-0 text-[12px] text-[#8A8984]"><Icon name="maximize" /></span>
                  <StepInput compact value={pct} step={5} min={1} unit="%" className="h-7 min-w-0 flex-1 text-[12px]" ariaLabel="ย่อขยาย เปอร์เซ็นต์"
                    onChange={(n) => { if (n == null || n <= 0) return; edit.scalePct((n / pct) * 100, (n / pct) * 100, `pct:${selKey}`); setPct(n); }} />
                </label>
                <span />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <IconBtn icon="ve-rotate-left" title="หมุนซ้าย 90°" onClick={() => edit.rotate(90)} />
                <IconBtn icon="ve-rotate-right" title="หมุนขวา 90°" onClick={() => edit.rotate(-90)} />
                <IconBtn icon="arrows-exchange" title="พลิกซ้าย-ขวา" onClick={() => edit.flip("h")} />
                <IconBtn icon="arrows-sort" title="พลิกบน-ล่าง" onClick={() => edit.flip("v")} />
              </div>
            </div>
          );
        })() : (
          <div className="grid grid-cols-2 gap-1.5">
            {([["X", (box![0] - scene.page[0]) * mm], ["Y", (box![1] - scene.page[1]) * mm], ["W", (box![2] - box![0]) * mm], ["H", (box![3] - box![1]) * mm]] as const).map(([k, v]) => (
              <Field key={k} k={k} v={String(toUnit(v, U))} unit={UL} />
            ))}
          </div>
        )}
      </>
    ),
    align: !edit || !hasSel ? null : (
      <div className="space-y-1.5 border-t border-[#F1F0EC] pt-2">
        <div className="flex flex-wrap items-center gap-1">
          {(([["left", "ve-align-left", "ชิดซ้าย"], ["hcenter", "ve-align-hcenter", "กึ่งกลางแนวนอน"], ["right", "ve-align-right", "ชิดขวา"], ["top", "ve-align-top", "ชิดบน"], ["vcenter", "ve-align-vcenter", "กึ่งกลางแนวตั้ง"], ["bottom", "ve-align-bottom", "ชิดล่าง"]]) as [AlignMode, string, string][]).map(([m, ic, t]) => (
            <IconBtn key={m} icon={ic} title={t} onClick={() => edit.align(m, toPage)} />
          ))}
        </div>
        <More label="กระจาย · ทำซ้ำ · เลือกที่เหมือนกัน">
          <div className="flex flex-wrap items-center gap-1">
            {selection.length >= 3 && <>
              <IconBtn icon="ve-distribute-h" title="กระจายระยะห่างแนวนอนให้เท่ากัน" onClick={() => edit.distribute("h")} />
              <IconBtn icon="ve-distribute-v" title="กระจายระยะห่างแนวตั้งให้เท่ากัน" onClick={() => edit.distribute("v")} />
            </>}
            <Chip on={toPage || selection.length === 1} onClick={() => setToPage((t) => !t)} icon="file" label={selection.length === 1 ? "ชิดกับหน้า (ชิ้นเดียว)" : "ชิดกับหน้า"} />
          </div>
          <div className="rounded-md border border-[#EEEDE9] p-2">
            <div className="mb-1.5 text-[11px] font-medium text-[#6B6B66]">ทำซ้ำเป็นแถว (Array)</div>
            <div className="grid grid-cols-3 gap-1">
              <StepInput compact value={arr.n} step={1} min={1} max={500} integer unit="ชุด" className="h-7 text-[12px]" ariaLabel="จำนวนชุด" onChange={(n) => setArr((a) => ({ ...a, n: n ?? 1 }))} />
              {lenInput(arr.dx, (v) => setArr((a) => ({ ...a, dx: v })), { label: t("ระยะแนวนอน", "Horizontal spacing"), cls: "h-7 text-[12px]", unitText: `→${UL}` })}
              {lenInput(arr.dy, (v) => setArr((a) => ({ ...a, dy: v })), { label: t("ระยะแนวตั้ง", "Vertical spacing"), cls: "h-7 text-[12px]", unitText: `↓${UL}` })}
            </div>
            <button type="button" onClick={() => edit.duplicate(arr.dx, arr.dy, arr.n)} className="mt-1.5 h-7 w-full rounded-md bg-[#1C1C1B] text-[12px] font-medium text-white hover:bg-black">ทำซ้ำ {arr.n} ชุด</button>
          </div>
          {selection.length === 1 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] text-[#8A8984]">เลือกชิ้นที่เหมือนกัน:</span>
              <Act label="สีพื้น" onClick={() => edit.selectSame("fill")} />
              <Act label="สีเส้น" onClick={() => edit.selectSame("stroke")} />
              <Act label="ความหนาเส้น" onClick={() => edit.selectSame("strokeWidth")} />
              <Act label="ขนาด" onClick={() => edit.selectSame("size")} />
            </div>
          )}
        </More>
      </div>
    ),
    appearance: !hasSel ? (drawLook && onDrawLook ? (
      <div className="space-y-1.5">
        {(["fill", "stroke"] as const).map((k) => (
          <div key={k} className="flex items-center gap-1.5">
            <span className="w-9 shrink-0 text-[11px] text-[#8A8984]">{k === "fill" ? "พื้น" : "เส้น"}</span>
            <div className="min-w-0 flex-1"><ColorInput value={drawLook[k] ?? ""} swatches={brandSwatches} onChange={(v) => v && onDrawLook({ ...drawLook, [k]: v })} onNone={() => onDrawLook({ ...drawLook, [k]: null })} /></div>
            <button type="button" onClick={() => onDrawLook({ ...drawLook, [k]: null })} title={k === "fill" ? "ไม่มีพื้น" : "ไม่มีเส้น"} aria-label={k === "fill" ? "ไม่มีพื้น" : "ไม่มีเส้น"}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-[13px] ${drawLook[k] ? "border-[#E6E5E1] text-[#8A8984] hover:bg-[#F6F6F4]" : "border-[#1C1C1B] text-[#1C1C1B]"}`}><Icon name="ban" /></button>
          </div>
        ))}
        <label className="flex items-center gap-1"><span className="w-9 shrink-0 text-[11px] text-[#8A8984]">เหลี่ยม</span><StepInput compact value={drawLook.sides ?? 6} step={1} min={3} max={100} className="h-7 min-w-0 flex-1 text-[12px]" ariaLabel="จำนวนเหลี่ยม (เครื่องมือรูปหลายเหลี่ยม)" onChange={(n) => n != null && n >= 3 && onDrawLook({ ...drawLook, sides: Math.min(100, Math.round(n)) })} /></label>
        <label className="flex items-center gap-1"><span className="w-9 shrink-0 text-[11px] text-[#8A8984]">หนา</span>{strokeInput(drawLook.strokeMm, (v) => onDrawLook({ ...drawLook, strokeMm: v }), t("ความหนาเส้นชิ้นถัดไป", "Next stroke weight"))}</label>
      </div>
    ) : null) : style ? (() => {
      const look = style.currentLook();
      if (!look) return <p className="text-[#8A8984]">ชิ้นนี้ไม่มีเส้นหรือพื้นให้แก้</p>;
      const colorRow = (k: "fill" | "stroke", label: string) => (
        <div className="flex items-center gap-1.5">
          <span className="w-9 shrink-0 text-[11px] text-[#8A8984]">{label}</span>
          <div className="min-w-0 flex-1"><ColorInput value={look[k] && look[k] !== "ไล่สี" ? look[k]! : ""} swatches={brandSwatches} onChange={(v) => v && style.setLook({ [k]: v })} onNone={() => style.setLook({ [k]: null })} /></div>
          {look[k] && <StepInput compact value={Math.round((k === "fill" ? look.fillOpacity : look.strokeOpacity) * 100)} step={5} min={0} max={100} unit="%" className="h-7 w-[72px] shrink-0 text-[12px]" ariaLabel={`ความทึบ${label} %`}
            onChange={(n) => n != null && style.setLook(k === "fill" ? { fillOpacity: Math.min(100, Math.max(0, n)) / 100 } : { strokeOpacity: Math.min(100, Math.max(0, n)) / 100 })} />}
          <button type="button" onClick={() => style.setLook({ [k]: null })} title={`ไม่มี${label}`} aria-label={`ไม่มี${label}`}
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-[13px] ${look[k] ? "border-[#E6E5E1] text-[#8A8984] hover:bg-[#F6F6F4]" : "border-[#1C1C1B] text-[#1C1C1B]"}`}><Icon name="ban" /></button>
        </div>
      );
      return (
        <div className="space-y-1.5">
          {colorRow("fill", "พื้น")}
          {colorRow("stroke", "เส้น")}
          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1"><span className="w-9 shrink-0 text-[11px] text-[#8A8984]">หนา</span>{strokeInput(look.strokeMm, (v) => style.setLook({ strokeMm: v }), t("ความหนาเส้น", "Stroke weight"))}</label>
            <label className="flex items-center gap-1"><span className="w-9 shrink-0 text-[11px] text-[#8A8984]" title="ความทึบทั้งชิ้น">ทั้งชิ้น</span><StepInput compact value={Math.round(look.opacity * 100)} step={5} min={0} max={100} unit="%" className="h-7 min-w-0 flex-1 text-[12px]" ariaLabel="ความทึบ %" onChange={(n) => n != null && style.setLook({ opacity: Math.min(100, Math.max(0, n)) / 100 })} /></label>
          </div>
          <div className="flex flex-wrap gap-1">
            <Chip on={look.dashed} onClick={() => style.setLook({ dashed: !look.dashed })} icon="line-dashed" label="เส้นประ" />
            {(() => {
              const ss = style.strokeShape();
              if (!ss || !look.stroke) return <Chip on={look.round} onClick={() => style.setLook({ round: !look.round })} icon="circle-dot" label="ปลาย/มุมมน" />;
              const Seg = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => <button type="button" onClick={onClick} aria-pressed={on} className={`h-9 rounded px-2 text-[11px] sm:h-6 sm:px-1.5 ${on ? "bg-[#1C1C1B] text-white" : "text-[#4A4A46] hover:bg-[#F6F6F4]"}`}>{label}</button>;
              const alignHint = ss.align === "mixed" ? "หลายค่า — ชิ้นที่เลือกตั้งตำแหน่งเส้นไว้ไม่เหมือนกัน" : STROKE_ALIGNS.find((a) => a.key === ss.align)?.hint;
              return (
                <span className="flex w-full flex-col gap-1">
                  <span className="flex items-center gap-1.5" data-ve-field="stroke-align">
                    <span className="w-9 shrink-0 text-[11px] text-[#8A8984]">ตำแหน่ง</span>
                    <span className="inline-flex items-center gap-0.5 rounded-md border border-[#E6E5E1] p-0.5" role="group" aria-label="ตำแหน่งเส้น">
                      {STROKE_ALIGNS.map((a) => {
                        const on = ss.align === a.key;
                        const blocked = a.key !== "center" && ss.closedCount === 0;
                        return (
                          <button key={a.key} type="button" aria-pressed={on} aria-label={`เส้น${a.label}`} onClick={() => style.setStrokeAlign(a.key)}
                            title={blocked ? `เส้น${a.label} — ใช้กับเส้นปลายเปิดไม่ได้ (ปิดเส้นก่อน)` : `เส้น${a.label} — ${a.hint}`}
                            className={`flex h-9 w-10 items-center justify-center rounded sm:h-6 sm:w-8 ${on ? "bg-[#1C1C1B] text-white" : blocked ? "text-[#B8B7B1] hover:bg-[#F6F6F4]" : "text-[#4A4A46] hover:bg-[#F6F6F4]"}`}>
                            <Icon name={a.icon} />
                          </button>
                        );
                      })}
                    </span>
                  </span>
                  {alignHint && <span className="pl-[42px] text-[10.5px] leading-snug text-[#8A8984]">{alignHint}{ss.open && ss.align !== "center" ? " · เส้นปลายเปิดในที่เลือกใช้กึ่งกลาง" : ""}</span>}
                <span className="flex w-full flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="inline-flex items-center gap-0.5 rounded-md border border-[#E6E5E1] p-0.5"><span className="px-1 text-[10px] text-[#8A8984]">ปลาย</span>
                    <Seg on={ss.cap === "butt"} label="ตัด" onClick={() => style.setStrokeShape({ cap: "butt" })} /><Seg on={ss.cap === "round"} label="มน" onClick={() => style.setStrokeShape({ cap: "round" })} /><Seg on={ss.cap === "square"} label="เหลี่ยม" onClick={() => style.setStrokeShape({ cap: "square" })} /></span>
                  <span className="inline-flex items-center gap-0.5 rounded-md border border-[#E6E5E1] p-0.5"><span className="px-1 text-[10px] text-[#8A8984]">มุม</span>
                    <Seg on={ss.join === "miter"} label="แหลม" onClick={() => style.setStrokeShape({ join: "miter" })} /><Seg on={ss.join === "round"} label="มน" onClick={() => style.setStrokeShape({ join: "round" })} /><Seg on={ss.join === "bevel"} label="ตัดมุม" onClick={() => style.setStrokeShape({ join: "bevel" })} /></span>
                </span>
                </span>
              );
            })()}
          </div>
          {(() => {
            const cm = edit && selection.length ? edit.cornerMm(selection[0]) : null;
            return cm == null || !edit ? null : (
              <label className="flex items-center gap-1" data-ve-field="corner" title="มุมมน (ลากจุดกลมในกรอบบนผ้าใบได้ด้วย)">
                <span className="w-9 shrink-0 text-[11px] text-[#8A8984]">มุมมน</span>
                {lenInput(cm, (v) => edit.setCornerMm(selection, v, `corner:${selKey}`), { label: t("มุมมน", "Corner radius"), min: 0 })}
              </label>
            );
          })()}
          {node?.font && <div className="text-[#6B6B66]">ฟอนต์ {node.font}{missingFonts.has(node.font) ? " (หาย)" : ""}</div>}
        </div>
      );
    })() : !node ? (hasSel ? <p className="text-[#8A8984]">เลือกชิ้นเดียวเพื่อดูสี</p> : null) : (() => {
      const it = node.end > node.start ? scene.items[node.start] : null;
      const fill = it ? colorOf(it.fill) : null, stroke = it ? colorOf(it.stroke) : null;
      return (
        <div className="grid grid-cols-2 gap-1.5">
          {([["พื้น", fill], ["เส้น", stroke]] as const).map(([k, c]) => (
            <div key={k} className="flex h-7 items-center gap-1.5 rounded-md border border-[#E6E5E1] px-2">
              <ColorChip color={c && c !== "ไล่สี" ? c : null} css={c === "ไล่สี" ? "linear-gradient(90deg,#999,#eee)" : undefined} />
              <span className="text-[#8A8984]">{k}</span><span className="ml-auto truncate text-[11px]">{c ?? "ไม่มี"}</span>
            </div>
          ))}
          {it && it.sw > 0 && stroke && <Field k="หนา" v={String(toUnit(it.sw * mm, "pt"))} unit="pt" />}
          {it && <Field k="ทึบ" v={`${Math.round(it.alpha * 100)}`} unit="%" />}
          {node.font && <div className="col-span-2 text-[#6B6B66]">ฟอนต์ {node.font}{missingFonts.has(node.font) ? " (หาย)" : ""}</div>}
        </div>
      );
    })(),
    path: !paths ? null : (() => {
      const mm = scene?.mmPerUnit ?? 1;
      const one = nodeSel.length === 1 && pathEdit ? (() => { const [si, ni] = nodeSel[0].split(":").map(Number); const n = pathEdit.subs[si]?.nodes[ni]; return n ? apply(pathEdit.m, n.x, n.y) : null; })() : null;
      const nodesTotal = pathEdit ? pathEdit.subs.reduce((a, p) => a + p.nodes.length, 0) : 0;
      return (
        <div className="space-y-2">
          {pathEdit ? (
            <>
              <div className="text-[11px] text-[#6B6B66]">{nodesTotal.toLocaleString()} จุด · {pathEdit.subs.length} ท่อน{pathEdit.subs.some((p) => !p.closed) ? " · มีเส้นเปิด" : ""} · เลือกแล้ว {nodeSel.length} จุด</div>
              {one && pathEdit && (
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex items-center gap-1"><span className="w-4 text-[11px] text-[#8A8984]">X</span>{lenInput(one[0] * mm, (v) => paths.setNodeDoc(pathEdit.vid, nodeSel[0], v / mm, one[1]), { label: t("ตำแหน่งจุด X", "Point X") })}</label>
                  <label className="flex items-center gap-1"><span className="w-4 text-[11px] text-[#8A8984]">Y</span>{lenInput(one[1] * mm, (v) => paths.setNodeDoc(pathEdit.vid, nodeSel[0], one[0], v / mm), { label: t("ตำแหน่งจุด Y", "Point Y") })}</label>
                </div>
              )}
              <div className="flex flex-wrap gap-1">
                <Act icon="checks" label="เลือกทุกจุด" onClick={() => onNodeSel?.(pathEdit.subs.flatMap((p, si) => p.nodes.map((_, ni) => `${si}:${ni}`)))} />
                {nodeSel.length > 0 && <Act icon="vector-bezier" label="มุม ↔ โค้ง" onClick={() => paths.toggleNodeSmooth(pathEdit.vid, nodeSel)} />}
                {nodeSel.length > 0 && <Act icon="trash" label="ลบจุด" onClick={() => { if (paths.deleteNodes(pathEdit.vid, nodeSel)) onNodeSel?.([]); }} />}
              </div>
            </>
          ) : null}
        </div>
      );
    })(),
    pathfinder: !paths || selection.length < 2 ? null : (
      <div className="space-y-1.5">
        {selection.length >= 2 ? (
          <>
            <div className="text-[10px] font-medium text-[#8A8984]">รูปทรง</div>
            <div className="flex flex-wrap gap-1">
              <Act icon="square-plus" label="รวม" onClick={() => void paths.pathfinder("unite")} />
              <Act icon="minus" label="ลบด้วยชิ้นบน" onClick={() => void paths.pathfinder("subtract")} />
              <Act icon="square-rounded" label="เหลือส่วนทับ" onClick={() => void paths.pathfinder("intersect")} />
              <Act icon="circle-dashed" label="ตัดส่วนทับออก" onClick={() => void paths.pathfinder("exclude")} />
            </div>
            <div className="text-[10px] font-medium text-[#8A8984]">แบ่ง/ตัดแต่ง</div>
            <div className="flex flex-wrap gap-1">
              <Act icon="arrows-split-2" label="แบ่งตามรอยทับ" onClick={() => void paths.pathfinder("divide")} />
              <Act icon="scissors" label="ตัดส่วนที่ถูกบัง (Trim)" onClick={() => void paths.pathfinder("trim")} />
              <Act icon="square-plus" label="ตัด + รวมสีเดียวกัน (Merge)" onClick={() => void paths.pathfinder("merge")} />
              <Act icon="layers-subtract" label="ลบด้วยชิ้นล่าง" onClick={() => void paths.pathfinder("minusBack")} />
            </div>
          </>
        ) : null}
        <Act icon="vector-bezier" label="แปลงเส้นขอบเป็นรูปทรง (Outline Stroke)" onClick={() => void paths.outlineStroke()} />
      </div>
    ),
    factory: !tools ? null : (
      <div className="space-y-2">
        {tools.selImage && (
          <div className="space-y-1.5 rounded-md bg-[#FAFAF8] p-2">
            <div className="text-[11px] font-medium text-[#4A4A46]">แปลงรูปนี้เป็นเส้น (ดูผลบนผ้าใบก่อนกดใช้ · รูปเดิมซ่อนไว้)</div>
            {onTraceImage && <Act icon="wand" label="เปิดแผงแปลงรูป…" onClick={onTraceImage} />}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          {FACTORY_TOOL_ACTIONS.map((a) => <button key={a.id} type="button" onClick={() => tools.setFactory(tools.factory?.id === a.id ? null : a.id)}
            className={`h-7 rounded-md border px-2 text-[11px] ${tools.factory?.id === a.id ? "border-[#2B55C8] bg-[#EEF3FF] text-[#2B55C8]" : "border-[#E6E5E1] text-[#4A4A46] hover:bg-[#F6F6F4]"}`}>{a.label.replace(/s*(.*)$/, "")}</button>)}
        </div>
        {tools.action && tools.factory ? (
          <div className="space-y-1.5">
            {tools.action.params.map((p) => {
              const v = tools.factory!.values[p.key];
              return (
                <label key={p.key} className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 text-[11px] text-[#6B6B66]">{p.label}</span>
                  {p.options ? (
                    <span className="flex gap-0.5">{p.options.map((o) => <button key={o.key} type="button" onClick={() => tools.setValue(p.key, o.key)} className={`h-6 rounded border px-1.5 text-[11px] ${v === o.key ? "border-[#2B55C8] bg-[#EEF3FF] text-[#2B55C8]" : "border-[#E6E5E1] text-[#6B6B66]"}`}>{o.label}</button>)}</span>
                  ) : typeof p.default === "boolean" ? (
                    <input type="checkbox" checked={v === true} onChange={(e) => tools.setValue(p.key, e.target.checked)} />
                  ) : typeof p.default === "string" ? (
                    <input value={String(v ?? "")} onChange={(e) => tools.setValue(p.key, e.target.value)} className="h-7 w-28 rounded-md border border-[#E6E5E1] px-1.5 text-[12px]" />
                  ) : (
                    p.unit === "mm" ? lenInput(typeof v === "number" ? v : Number(p.default), (mmN) => { if ((p.min != null && mmN < p.min) || (p.max != null && mmN > p.max)) return; tools.setValue(p.key, mmN); }, { label: p.label, cls: "h-7 w-[92px] text-[12px]" })
                    : <StepInput compact value={typeof v === "number" ? v : Number(p.default)} step={p.step ?? 1} min={p.min} max={p.max} className="h-7 w-[92px] text-[12px]" ariaLabel={p.label}
                      onChange={(n) => n != null && tools.setValue(p.key, n)} />
                  )}
                </label>
              );
            })}
            <div className="text-[11px] text-[#8A8984]">{tools.sources ? `พรีวิวจางบนผ้าใบ ${tools.shapesCount} ชิ้น จากเส้นขอบ ${tools.sources} ชิ้น` : "เลือกเส้นขอบชิ้นงาน (รูปทรง/เส้น) บนผ้าใบ"}</div>
            <div className="flex gap-1">
              <Act icon="check" label="ใช้" onClick={tools.applyFactory} />
              <Act icon="x" label="ปิด" onClick={() => tools.setFactory(null)} />
            </div>
          </div>
        ) : null}
      </div>
    ),
    character: !style ? null : (
      <div className="space-y-2">
        {characterBody}
        {node?.type === "text" && (
          <>
            {node.font && missingFonts.has(node.font) && <div className="text-[11px] text-[#B26B00]">ฟอนต์ {node.font} ไม่มีในคลัง</div>}
            <Act icon="pencil" label="พิมพ์แก้ข้อความบนผ้าใบ (ดับเบิลคลิก)" onClick={() => onEditText?.(node.vid)} />
            {onOutline && <More><Act icon="vector-bezier" label="แปลงเป็นเส้น (Ctrl+Shift+O)" onClick={onOutline} /></More>}
          </>
        )}
        <Act icon="search" label="ค้นหา-แทนที่ข้อความทั้งไฟล์" onClick={() => onFindReplace?.()} />
      </div>
    ),
    swatches: !style ? null : (() => {
      const cols = docColors(scene).slice(0, 40);
      return (
        <div className="space-y-2">
          <div className="flex items-center gap-1">
            <Chip on={swatchMode === "fill"} onClick={() => setSwatchMode("fill")} icon="paint" label="พื้น" />
            <Chip on={swatchMode === "stroke"} onClick={() => setSwatchMode("stroke")} icon="line" label="เส้น" />
          </div>
          <div>
            <div className="mb-1 text-[11px] font-medium text-[#6B6B66]">สีในไฟล์ ({cols.length})</div>
            <div className="flex flex-wrap gap-1">
              {cols.map((c) => (
                <button key={c.color} type="button" title={`${c.color} · ${c.count} ชิ้น`}
                  onClick={() => (hasSel ? style.setLook({ [swatchMode]: c.color }) : setPick(c.color))}
                  onContextMenu={(e) => { e.preventDefault(); setPick(c.color); }}
                  className={`h-6 w-6 rounded border ${pick === c.color ? "ring-2 ring-[#2B55C8] ring-offset-1" : "border-[#CFCEC8]"}`} style={{ background: swatchBackground(c.color) }} />
              ))}
            </div>
          </div>
          {pick && (
            <div className="rounded-md border border-[#EEEDE9] p-2">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-[#6B6B66]">แทนสี <ColorChip color={pick} />{pick} ด้วย</div>
              <ColorInput value={replTo} onChange={setReplTo} swatches={brandSwatches} />
              <div className="mt-1.5 flex gap-1">
                <button type="button" onClick={() => { style.replaceColor(pick, replTo); setPick(null); }} className="h-7 flex-1 rounded-md bg-[#1C1C1B] text-[12px] font-medium text-white hover:bg-black">แทนทั้งไฟล์</button>
                {hasSel && <button type="button" onClick={() => { style.replaceColor(pick, replTo, true); setPick(null); }} className="h-7 flex-1 rounded-md border border-[#E6E5E1] text-[12px] hover:bg-[#F6F6F4]">เฉพาะที่เลือก</button>}
                <button type="button" onClick={() => setPick(null)} className="h-7 rounded-md px-2 text-[12px] text-[#6B6B66] hover:bg-[#F6F6F4]">ยกเลิก</button>
              </div>
            </div>
          )}
          {brandSwatches.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-medium text-[#6B6B66]">สีของบริษัท</div>
              <div className="flex flex-wrap gap-1">
                {brandSwatches.slice(0, 48).map((c) => (
                  <button key={c.color + c.label} type="button" title={c.label} disabled={!hasSel} onClick={() => style.setLook({ [swatchMode]: c.color })}
                    className="h-6 w-6 rounded border border-[#CFCEC8] disabled:opacity-50" style={{ background: swatchBackground(c.color) }} />
                ))}
              </div>
            </div>
          )}
        </div>
      );
    })(),
    measure: (
      <div className="space-y-1">
        <Row k={selection.length ? "ชิ้นที่เลือก" : "ทั้งหน้า"} v={`${stats.items.toLocaleString()} ชิ้น · ${stats.points.toLocaleString()} จุด`} />
        <Row k="สีที่ใช้" v={`${stats.colors} สี`} />
        {stats.spots.length > 0 && <div className="flex flex-wrap items-center gap-1"><span className="w-20 text-[#8A8984]">สี spot</span>{stats.spots.map((s) => <SpotChip key={s} name={s} />)}</div>}
        {measured?.key === measureKey ? (
          <>
            <Row k="ความยาวเส้นรวม" v={`${fmtNum(measured.r.lengthMm, 1)} มม. (${fmtNum(measured.r.lengthMm / 1000, 2)} ม.)`} />
            <Row k="พื้นที่ระบาย" v={`${fmtNum(measured.r.areaMm2 / 100, 2)} ตร.ซม.`} />
            <p className="text-[11px] text-[#8A8984]">วัดจาก {measured.r.shapes.toLocaleString()} เส้น/รูปทรง{measured.r.texts ? ` · ข้อความ ${measured.r.texts} ชิ้นยังไม่นับ (แปลงเป็นเส้นก่อน)` : ""} · ความยาวนับทุกขอบ (ใช้คิดเวลาเลเซอร์/ตัด)</p>
          </>
        ) : scene && <Act icon="ruler-measure" label="วัดความยาวเส้น + พื้นที่" onClick={() => setMeasured({ key: measureKey, r: measureScene(scene, selection) })} />}
      </div>
    ),
    quick: !edit || !hasSel ? null : (
      <div className="flex flex-wrap items-center gap-1">
        {selection.length >= 2 && <Act icon="folders" label="จัดกลุ่ม" onClick={edit.group} />}
        {selection.some((v) => (scene?.node(v)?.children.length ?? 0) > 0) && <Act icon="arrows-split-2" label="ยกเลิกกลุ่ม" onClick={edit.ungroup} />}
        <Menu icon="stack-2" label="เรียงชั้น" items={[["stack-2", "หน้าสุด", () => edit.arrange("front")], ["chevron-up", "ขึ้น 1 ชั้น", () => edit.arrange("forward")], ["chevron-down", "ลง 1 ชั้น", () => edit.arrange("backward")], ["stack", "หลังสุด", () => edit.arrange("back")]]} />
        {allText ? (onOutline && <Act icon="vector-bezier" label="แปลงเป็นเส้น" onClick={onOutline} />) : paths && (
          <Menu icon="layers-subtract" label="Pathfinder" items={[
            ...(selection.length >= 2 ? ([["square-plus", "รวม", () => void paths.pathfinder("unite")], ["minus", "ลบด้วยชิ้นบน", () => void paths.pathfinder("subtract")], ["square-rounded", "เหลือส่วนทับ", () => void paths.pathfinder("intersect")], ["circle-dashed", "ตัดส่วนทับออก", () => void paths.pathfinder("exclude")], ["arrows-split-2", "แบ่งตามรอยทับ", () => void paths.pathfinder("divide")]] as MenuItem[]) : []),
            ["vector-bezier", "แปลงเส้นขอบเป็นรูปทรง", () => void paths.outlineStroke()],
          ]} />
        )}
        {onDirect && !allText && <Act icon="direct-select" label="แก้จุด (A)" onClick={onDirect} />}
        <Act icon="copy" label="ทำสำเนา" onClick={() => edit.duplicate()} />
        <Act icon="trash" label="ลบ" onClick={() => edit.remove()} />
        {paths && <Menu icon="dots-vertical" label="เส้น" items={[
          ...(paths.canConvert() ? [["vector-bezier", "แปลงเป็นเส้น (แก้จุดได้)", () => paths.convertToPath()]] as MenuItem[] : []),
          ...(pathAvail.join ? [["link", pathAvail.join === 1 ? "ปิดเส้น" : "ต่อ 2 เส้น", () => paths.join()]] as MenuItem[] : []),
          ...(selection.length >= 2 ? [["layers-subtract", "รวมเป็น Compound", () => paths.makeCompound()], ["crop", "ตัดกรอบ (Clip)", () => paths.makeClip()]] as MenuItem[] : []),
          ...(pathAvail.release ? [["circle-dashed", "แยก Compound", () => paths.releaseCompound()]] as MenuItem[] : []),
          ...(pathAvail.clipped ? [["circle-x", "เลิกตัดกรอบ", () => paths.releaseClip()]] as MenuItem[] : []),
          ["droplet", "เจาะช่อง even-odd", () => paths.setFillRule("evenodd")],
          ["circle", "เจาะช่อง nonzero", () => paths.setFillRule("nonzero")],
        ]} />}
      </div>
    ),
  };

  // โชว์เฉพาะหมวดที่ใช้กับสิ่งที่เลือก (แบบ B)
  const visible: Record<PropSectionId, boolean> = {
    artboard: !!artboard,
    transform: hasSel,
    align: false, // รวมอยู่ในหมวดตำแหน่ง · ขนาด · จัดชิด
    appearance: hasSel || !!(drawLook && onDrawLook),
    character: !!style && (textSel || !!textActive),
    path: !!pathEdit,
    pathfinder: !!paths && selection.length >= 2,
    swatches: !!style && hasSel,
    factory: !!tools && (hasSel || !!tools.factory),
    measure: hasSel,
    quick: !!edit && hasSel,
  };
  const titleOf = (s: (typeof PROP_SECTIONS)[number]) => (s.id === "appearance" && !hasSel ? "สีเริ่มต้น" : s.title);
  const hintOf = (s: (typeof PROP_SECTIONS)[number]) =>
    s.id === "appearance" && !hasSel ? "ใช้กับชิ้นที่จะวาดต่อไป · หลอดดูดสีคลิกชิ้นไหน = เก็บสีชิ้นนั้นมาไว้ตรงนี้"
      : s.id === "character" && characterHint ? characterHint : s.hint;

  return (
    <div className="text-[12px]">
      {PROP_SECTIONS.map((s) => {
        if (!visible[s.id]) return null;
        const isOpen = (open[s.id] ?? true) && s.enabled;
        const hint = hintOf(s);
        return (
          <section key={s.id} data-prop-section={s.id} className="border-t border-[#F1F0EC] first:border-t-0">
            <div className="flex h-8 items-center gap-1.5 pr-3">
              <button type="button" disabled={!s.enabled} onClick={() => setOpen((o) => ({ ...o, [s.id]: !(o[s.id] ?? true) }))} aria-expanded={isOpen}
                className={`flex h-8 min-w-0 flex-1 items-center gap-1.5 pl-3 text-left ${s.enabled ? "text-[#1C1C1B] hover:bg-[#FAFAF8]" : "cursor-default text-[#B5B4AE]"}`}>
                <span className="text-[10px] text-[#A8A7A1]"><Icon name={isOpen ? "chevron-down" : "chevron-right"} /></span>
                <span className="truncate font-medium">{titleOf(s)}</span>
              </button>
              {hint && <InfoHint side="right" label={`วิธีใช้ ${titleOf(s)}`}>{hint}</InfoHint>}
              {onUnit && (s.id === "transform" || (s.id === "artboard" && !visible.transform)) && s.enabled && <UnitMenu unit={U} onUnit={onUnit} defaultUnit={defaultUnit} onDefaultUnit={onDefaultUnit} />}
              {!s.enabled ? <span className="rounded bg-[#F1F0EC] px-1.5 py-0.5 text-[10px] text-[#8A8984]">{soonLabel(s.session)}</span>
                : s.readOnly ? <span className="text-[10px] text-[#A8A7A1]">ดูอย่างเดียว</span> : null}
            </div>
            {isOpen && <div className="px-3 pb-2.5">{body[s.id]}{s.id === "transform" && body.align}</div>}
          </section>
        );
      })}
    </div>
  );
}

/** ปุ่มหน่วยที่หัวหมวด (แบบ A) — มม. · ซม. · นิ้ว · pt · px · ตั้งเป็นค่าเริ่มต้นของไฟล์ใหม่ */
function UnitMenu({ unit, onUnit, defaultUnit, onDefaultUnit }: { unit: DocUnit; onUnit: (u: DocUnit) => void; defaultUnit?: DocUnit; onDefaultUnit?: (u: DocUnit) => void }) {
  const t = useT();
  return (
    <Popover align="right" panelClassName="w-52 py-1" trigger={(toggle, isOpen) => (
      <button type="button" onClick={toggle} aria-expanded={isOpen} aria-haspopup="menu" title={t("หน่วยตำแหน่ง/ขนาดของไฟล์นี้", "Position/size unit for this file")}
        className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md border border-[#E6E5E1] px-1.5 text-[11px] text-[#4A4A46] hover:bg-[#F6F6F4]">{unitLabel(unit)}<span className="text-[9px] text-[#8A8984]"><Icon name="chevron-down" /></span></button>
    )}>
      {(close) => (
        <div role="menu" aria-label={t("หน่วย", "Units")} className="text-[12px]">
          {DOC_UNITS.map((u) => (
            <button key={u} type="button" role="menuitemradio" aria-checked={u === unit} onClick={() => { onUnit(u); close(); }}
              className="flex min-h-8 w-full items-center gap-2 px-3 py-1 text-left hover:bg-[#F6F6F4]">
              <span className="w-3 text-[#2B55C8]">{u === unit ? "✓" : ""}</span><span className="flex-1">{unitName(u)}</span><span className="text-[11px] text-[#A8A7A1]">{unitLabel(u)}</span>
            </button>
          ))}
          {onDefaultUnit && (
            <button type="button" role="menuitem" disabled={defaultUnit === unit} onClick={() => { onDefaultUnit(unit); close(); }}
              className="mt-1 flex min-h-8 w-full items-center gap-2 border-t border-[#F1F0EC] px-3 py-1 text-left text-[11px] text-[#4A4A46] hover:bg-[#F6F6F4] disabled:text-[#A8A7A1]">
              {defaultUnit === unit ? t(`${unitLabel(unit)} = ค่าเริ่มต้นของไฟล์ใหม่`, `${unitLabel(unit)} is the default for new files`) : t(`ใช้ ${unitLabel(unit)} กับไฟล์ใหม่ของฉัน`, `Use ${unitLabel(unit)} for my new files`)}
            </button>
          )}
          <p className="px-3 pb-1 pt-0.5 text-[10px] leading-snug text-[#8A8984]">{t("ความหนาเส้นใช้ pt เสมอ · พิมพ์หน่วยในช่องได้ เช่น 3cm", "Stroke weight is always pt · you can type a unit, e.g. 3cm")}</p>
        </div>
      )}
    </Popover>
  );
}
function IconBtn({ icon, title, onClick }: { icon: string; title: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} title={title} aria-label={title} className="flex h-7 w-7 items-center justify-center rounded-md border border-[#E6E5E1] text-[15px] text-[#4A4A46] hover:bg-[#F6F6F4]"><Icon name={icon} /></button>;
}
function Act({ icon, label, onClick }: { icon?: string; label: string; onClick: () => void }) {
  return <button type="button" onClick={onClick} className="inline-flex h-7 items-center gap-1 rounded-md border border-[#E6E5E1] px-2 text-[11px] text-[#4A4A46] hover:bg-[#F6F6F4]">{icon && <Icon name={icon} />}{label}</button>;
}
function Chip({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: string; label: string }) {
  return <button type="button" onClick={onClick} aria-pressed={on} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] ${on ? "border-[#1C1C1B] bg-[#1C1C1B] text-white" : "border-[#E6E5E1] text-[#4A4A46] hover:bg-[#F6F6F4]"}`}><Icon name={icon} />{label}</button>;
}
const fmtNum = (v: number, dp: number) => v.toLocaleString("th-TH", { minimumFractionDigits: dp, maximumFractionDigits: dp });
/** ปุ่มที่ใช้ไม่บ่อย เก็บไว้ใน "เพิ่มเติม…" (E1) */
function More({ children, label = "เพิ่มเติม…" }: { children: ReactNode; label?: string }) {
  return (
    <details className="group w-full">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-[#6B6B66] hover:bg-[#F6F6F4]"><span className="inline-flex transition-transform group-open:rotate-90"><Icon name="chevron-right" /></span>{label}</summary>
      <div className="mt-1 space-y-2">{children}</div>
    </details>
  );
}
type MenuItem = [icon: string, label: string, run: () => void];
/** ปุ่ม ▾ เปิดเมนูสั้น (คำสั่งด่วน) — ใช้ Popover กลาง */
function Menu({ icon, label, items }: { icon: string; label: string; items: MenuItem[] }) {
  if (!items.length) return null;
  return (
    <Popover align="left" panelClassName="w-56 py-1" trigger={(toggle, isOpen) => (
      <button type="button" onClick={toggle} aria-expanded={isOpen} aria-haspopup="menu" className="inline-flex h-7 items-center gap-1 rounded-md border border-[#E6E5E1] px-2 text-[11px] text-[#4A4A46] hover:bg-[#F6F6F4]"><Icon name={icon} />{label}<span className="text-[9px] text-[#8A8984]"><Icon name="chevron-down" /></span></button>
    )}>
      {(close) => (
        <div role="menu" aria-label={label} className="text-[12px]">
          {items.map(([ic, l, run]) => (
            <button key={l} type="button" role="menuitem" onClick={() => { run(); close(); }} className="flex min-h-8 w-full items-center gap-2 px-3 py-1 text-left hover:bg-[#F6F6F4]"><span className="text-[14px] text-[#6B6B66]"><Icon name={ic} /></span>{l}</button>
          ))}
        </div>
      )}
    </Popover>
  );
}
function Field({ k, v, unit, soon }: { k: string; v: string; unit: string; soon?: string }) {
  return (
    <div className={`flex h-7 items-center gap-1.5 rounded-md border border-[#E6E5E1] px-2 ${soon ? "bg-[#F6F6F4] text-[#B5B4AE]" : "bg-[#FAFAF8]"}`} title={soon ? `แก้ได้ในเซสชัน ${soon}` : undefined}>
      <span className="w-6 text-[#8A8984]">{k}</span><span className="flex-1 text-right tabular-nums">{v}</span><span className="text-[#A8A7A1]">{unit}</span>
    </div>
  );
}
function Row({ k, v, muted }: { k: string; v: string; muted?: boolean }) {
  return <div className="flex items-center gap-2"><span className="w-24 shrink-0 text-[#8A8984]">{k}</span><span className={`tabular-nums ${muted ? "text-[#B5B4AE]" : ""}`}>{v}</span></div>;
}
