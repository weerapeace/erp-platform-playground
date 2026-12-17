"use client";

/**
 * 🖼️ ตัวแต่งรูปกลาง (ImageEditor · ของกลาง)
 * --------------------------------------------------------------------------
 * ตัวเดียวครบ แทน ImageEditModal + ImageFreeCropModal (และขั้นแต่งเพิ่มของ ImageCropPicker)
 * รอบ 1 (2026-12-16 แบบ A + ข้อ 1,3,5) · รอบ 2 (2026-12-16 แบบ A + ข้อ 1-5): แถบเครื่องมือซ้าย + ซูม/เลื่อนดูรูป
 *  แถบเครื่องมือซ้าย (ของกลาง BoardToolbox · ปุ่มลัดแบบ Photoshop) → แผงขวาเปลี่ยนตามเครื่องมือ
 *   - มือ H · ครอป C (สัดส่วน/ซูมกรอบ/ขยับ/จัดกลาง/สีเติม · กรอบครอปขึ้นเฉพาะตอนใช้เครื่องมือนี้) · หมุน/ตั้งตรง R (ลากเส้นบนรูป = ตั้งตรง)
 *   - แปรงยางลบ B · สี่เหลี่ยม M · บ่วงบาศ L · ไม้กายสิทธิ์ W (เลือกบนรูป → Delete = ลบ + เติม) · แต่งสี/แสง (PhotoFxPanel อบลงไฟล์) · ดูดสีเติม I · ซูม Z
 *  ดูรูป: ของกลาง WorkStage — หมุนลูกกลิ้ง = ซูมตรงจุดที่ชี้ · กดลูกกลิ้งค้างลาก / Space ค้าง = เลื่อน · Ctrl+0 พอดีจอ · แผนที่ย่อ · มือถือถ่าง 2 นิ้ว
 *  - กดค้าง "ก่อน/หลัง" ดูรูปตอนเปิด · ย้อน Ctrl+Z ได้ทุกขั้น · เริ่มใหม่ · มีการแก้แล้วปิด = ถามก่อน
 *  - ผลลัพธ์ = Blob (ผู้เรียกบันทึกเอง) + rotation/rect แบบ ImageFreeCropModal (ใช้เลื่อนกรอบอื่นตามได้)
 *  - mode "crop-rotate" = ครอปอิสระ + หมุน 90 เท่านั้น (ที่ต้องเลื่อนกรอบเดิมตามแบบแม่นยำ เช่น แผงผ้า Swatch)
 * คู่มือ docs/image-editor.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { RangeInput } from "@/components/range-input";
import { PhotoFxPanel } from "@/components/photo-fx-panel";
import { MaskEditor } from "@/components/photo-fx-panel/mask-editor";
import { BoardToolbox, type BoardToolGroup } from "@/components/board-kit";
import { WorkStage, useWorkStage } from "@/components/work-stage";
import { Popover } from "@/components/popover";
import { loadImageEl } from "@/components/image-crop-picker";
import { fetchR2Blob } from "@/lib/r2-image";
import { useUserPref } from "@/lib/use-user-pref";
import { runBgJob } from "@/lib/bg-jobs";
import { shortcutKey } from "@/lib/shortcut-key";
import { ASPECTS, contentBox, edgeColor, fromHex, maskBounds, snapCenter, toHex } from "@/lib/image-edit";
import { fxDefsSvg, fxKey, type FxPiece, type PhotoLook } from "@/lib/photo-fx";
import { combineSel, dragRect, invertSel, isEmptySel, selEdges, selFromAlpha, selFromBinary, stepBrush, type Sel, type SelOp } from "@/lib/mask-select";
import { floodSimilar, WAND_TOL_DEFAULT } from "@/lib/avatar-cut";
import {
  ANGLE_MAX, FULL_RECT, GEO0, STRETCH_MAX, STRETCH_MIN, apply, bakeFilterSvg, clampAngle, editorLayout, fillMethods, inv, isGeo0, lineToAngle, mul,
  EXPORT0, EXPORT_PRESETS, encodeUnder, exportSize, isExportCfg, type ExportCfg,
  cloneStamp, isCloneMode, isDataMask, paintMask, refineMask, type CloneMode,
  COPY_ALL, isCopyParts, mergeLook, type CopyParts,
  fillBox, subscribeFillMethods, type EditAspect, type FillProgress, type EditorLayout, type Geo, type Mat, type Rect,
} from "@/lib/image-editor";
import { bakeSvgFilter, canvasToBlob } from "./bake";
import { lamaAvailable, lamaFill } from "@/lib/lama-eraser";
import { onnxAvailable } from "@/lib/onnx-run";
import { maxUpscale, upscaleAvailable, type UpscaleFactor } from "@/lib/ai-upscale";   // ลงทะเบียนวิธีเติม AI LaMa
import { FreeCropBox } from "./free-crop-box";

export type ImageEditorOutType = "image/jpeg" | "image/png" | "image/webp";
export type ImageEditorResult = {
  blob: Blob; w: number; h: number; fileName: string; type: ImageEditorOutType;
  /** หมุนตามเข็มกี่ครั้ง (90°) */
  rotation: number;
  /** กรอบที่ตัด (% ของรูปหลังหมุน) — ครอปแบบสัดส่วน/ไม่ได้ตัด = ทั้งรูป */
  rect: Rect;
};
/** แต่งหลายรูป (ข้อ 3): รูปหนึ่งในชุด · thumb = ลิงก์รูปย่อ (ไม่ส่ง = ใช้ src) */
export type ImageEditorItem = { id: string; src: string; fileName?: string; thumb?: string };
export type ImageEditorProps = {
  open: boolean;
  /** URL รูป r2 (/api/r2-image?key=…) หรือ blob: */
  src: string;
  fileName?: string;
  onClose: () => void;
  /** บันทึกผลลัพธ์ — throw = แจ้งพลาดและไม่ปิดป๊อป */
  onSave?: (r: ImageEditorResult) => Promise<void> | void;
  /** แต่งหลายรูป (ข้อ 3 · 2026-12-17): ส่ง ≥2 รูป + onSaveItem = แถบรูปย่อ · ← → สลับรูป (แต่ละรูปจำค่า/ประวัติย้อนของตัวเอง) · ใช้ค่ากับรูปที่เลือก · ลบพื้นทุกรูป · บันทึกทั้งหมด (งานเบื้องหลัง) */
  items?: ImageEditorItem[];
  startIndex?: number;
  /** บันทึกรูปหนึ่งในชุด — throw = นับเป็นรูปที่บันทึกไม่สำเร็จ */
  onSaveItem?: (item: ImageEditorItem, r: ImageEditorResult) => Promise<void> | void;
  zIndex?: number;
  /** ด้านยาวสุดของไฟล์ผลลัพธ์ */
  maxSide?: number;
  title?: string;
  /** full = ครบทุกเครื่องมือ · crop-rotate = ครอปอิสระ + หมุน 90 เท่านั้น */
  mode?: "full" | "crop-rotate";
  /** บังคับสัดส่วน กว้าง/สูง (เช่น บล็อกรูปหน้าเว็บ) */
  lockAspect?: number;
  /** ชนิดไฟล์ผลลัพธ์ (ไม่ส่ง = .png → png · อื่น ๆ → jpeg) */
  outType?: ImageEditorOutType;
  /** บังคับความกว้างไฟล์ผลลัพธ์ (px) */
  outWidth?: number;
  saveLabel?: string;
};

type Tool = "hand" | "crop" | "rotate" | "brush" | "clone" | "bg" | "rect" | "lasso" | "wand" | "color" | "pick" | "zoom";
type St = { aspect: EditAspect; zoom: number; ox: number; oy: number; rect: Rect; geo: Geo; hide: boolean; look?: PhotoLook };
/** ลบพื้นหลัง (ข้อ 1): รูปก่อนตัด + หน้ากาก (0..255 · แก้ด้วยแปรงได้) + ค่าแก้ขอบ */
type CutBase = { px: Uint8ClampedArray };
type CutState = { raw: Uint8ClampedArray; shrink: number; feather: number };
type Op = { kind: "st"; st: St; key?: string; at: number } | { kind: "px"; x: number; y: number; data: ImageData }
  | { kind: "cut"; base: CutBase; prev: CutState | null; key?: string; at: number };
type CutRef = ({ base: CutBase } & CutState) | null;
/** ค่าที่จำของแต่ละรูปตอนแต่งหลายรูป · ไม่มี work = ยังไม่เคยเปิด (มีแต่ค่าที่วางมาให้) · offN = ตำแหน่งเลื่อนเป็นสัดส่วนกรอบ (รอรู้ขนาดรูป) */
type Sess = { st: St; hist: Op[]; work?: HTMLCanvasElement; orig?: HTMLCanvasElement; thumb?: string; auto?: string; cut: CutRef; offN?: { x: number; y: number }; up: UpscaleFactor };
/** พื้นที่เลือก (พิกัดกรอบรูป × k) */
type SelState = { w: number; h: number; k: number; lk: string; data: Sel };

const ZMIN = 0.3, ZMAX = 4;
const MAX_WORK = 4000;   // ด้านยาวสุดที่แก้ในเครื่อง
const SEL_WORK = 1600;   // ความละเอียดพื้นที่เลือก/เครื่องมือเลือกละเอียด
const MAX_BACK = 4096;   // ขนาด canvas บนจอสูงสุด (ซูมเกินนี้ = ขยายด้วย CSS · กันหน่วยความจำเต็ม)
const HIST_MAX = 50;
const BRUSH_MAX = 400;
const ASPECT_KEYS: EditAspect[] = ["orig", "free", "1:1", "4:5", "3:4"];
const SEL_TOOLS: Tool[] = ["rect", "lasso", "wand"];
const isAspect = (v: unknown): EditAspect | null => (ASPECT_KEYS.includes(v as EditAspect) ? (v as EditAspect) : null);
const isMethodKey = (v: unknown): string | null => (typeof v === "string" && /^[a-z0-9_-]{1,40}$/.test(v) ? v : null);
const isFill = (v: unknown): string | null => (v === "auto" || v === "none" || v === "ai" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) ? v : null);
const S = (k: number): Mat => [k, 0, 0, k, 0, 0];
const setM = (g: CanvasRenderingContext2D, m: Mat) => g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const extOf = (type: ImageEditorOutType) => (type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg");
const outName = (name: string, type: ImageEditorOutType) => `${(name || "photo").replace(/\.[a-z0-9]{2,5}$/i, "")}.${extOf(type)}`;
const sameSt = (a: St, b: St) => JSON.stringify(a) === JSON.stringify(b);
const layKey = (l: EditorLayout) => `${l.frameW}|${l.frameH}|${l.m.map((v) => v.toFixed(4)).join(",")}`;

/** โหลดรูปมาแก้ (ย่อไม่เกิน MAX_WORK) + รูปย่อ + สีขอบ */
async function loadWork(src: string) {
  let url = src, blobUrl: string | null = null;
  try {
    if (!/^(blob|data):/.test(src)) { blobUrl = URL.createObjectURL(await fetchR2Blob(src)); url = blobUrl; }
    const img = await loadImageEl(url);
    const k = Math.min(1, MAX_WORK / Math.max(img.naturalWidth, img.naturalHeight));
    const c = mk(img.naturalWidth * k, img.naturalHeight * k);
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) throw new Error("canvas");
    g.drawImage(img, 0, 0, c.width, c.height);
    const o = mk(c.width, c.height); o.getContext("2d")?.drawImage(c, 0, 0);
    const tk = Math.min(1, 480 / Math.max(c.width, c.height));
    const tc = mk(c.width * tk, c.height * tk); tc.getContext("2d")?.drawImage(c, 0, 0, tc.width, tc.height);
    const thumbBlob = await canvasToBlob(tc, "image/jpeg", 0.85);
    return { work: c, orig: o, thumbBlob, auto: toHex(edgeColor(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)) };
  } finally { if (blobUrl) URL.revokeObjectURL(blobUrl); }
}

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const f = () => setPhone(mq.matches);
    f(); mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, []);
  return phone;
}

/** ภาพย่อในแผนที่ย่อของพื้นที่งาน */
function MiniImage({ work, m, w, h, rev }: { work: HTMLCanvasElement | null; m: Mat; w: number; h: number; rev: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !work) return;
    const k = 160 / Math.max(w, h);
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, c.width, c.height);
    setM(g, mul(S(k), m)); g.drawImage(work, 0, 0);
  }, [work, m, w, h, rev]);
  return <canvas ref={ref} className="h-full w-full" />;
}

export function ImageEditor({ open, src: srcProp, fileName: fileNameProp = "photo.jpg", onClose, onSave, zIndex, maxSide = 2400, title, mode = "full", lockAspect, outType, outWidth, saveLabel, items, startIndex = 0, onSaveItem }: ImageEditorProps) {
  const t = useT();
  const toast = useToast();
  const phone = useIsPhone();
  const simple = mode === "crop-rotate";
  // ── แต่งหลายรูป (ข้อ 3) ──
  const multi = !!items && items.length > 1 && !!onSaveItem;
  const [idx, setIdx] = useState(startIndex);
  const curItem = multi ? items![Math.max(0, Math.min(idx, items!.length - 1))] : null;
  const src = curItem?.src ?? srcProp;
  const fileName = curItem?.fileName ?? fileNameProp;
  const usePref = !simple && !lockAspect;
  const [aspectPref, setAspectPref] = useUserPref<EditAspect>("image_edit_aspect", "orig", isAspect);
  const [fillPref, setFillPref] = useUserPref<string>("image_edit_fill", "auto", isFill);
  // ตั้งไฟล์ตอนบันทึก (ข้อ 2) — ผู้เรียกล็อก outType/outWidth = ใช้ค่านั้น ไม่ให้แก้
  const [exp, setExp] = useUserPref<ExportCfg>("image_edit_export", EXPORT0, isExportCfg);
  const srcType: ImageEditorOutType = /\.png$/i.test(fileName) ? "image/png" : "image/jpeg";
  const type: ImageEditorOutType = outType ?? (exp.type !== "auto" ? exp.type : srcType);
  const exportOn = (!outWidth && (exp.width > 0 || exp.maxMB > 0)) || (!outType && exp.type !== "auto" && exp.type !== srcType);
  /** ขนาดไฟล์ผลลัพธ์ (ก่อนย่อเพิ่มเพื่อให้ไม่เกิน MB) */
  const outSize = (w: number, h: number) => (outWidth ? { w: Math.round(outWidth), h: Math.max(1, Math.round((outWidth * h) / w)) } : exportSize(w, h, exp.width));
  const canClear = type !== "image/jpeg";
  const st0 = useCallback((): St => ({ aspect: simple ? "free" : lockAspect ? "orig" : aspectPref, zoom: 1, ox: 0, oy: 0, rect: FULL_RECT, geo: GEO0, hide: true }), [simple, lockAspect, aspectPref]);


  const work = useRef<HTMLCanvasElement | null>(null);
  const orig = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [rev, setRev] = useState(0);
  const [autoColor, setAutoColor] = useState("#ffffff");
  const [st, setSt] = useState<St>(st0);
  const [hist, setHist] = useState<Op[]>([]);
  const [toolState, setToolState] = useState<Tool>("crop");
  const [brush, setBrush] = useState(40);   // px ของรูป (วงแปรงบนจอโตตามซูม)
  const [fillKeyPref, setFillKey] = useUserPref<string>("image_edit_fill_method", "", isMethodKey);
  const [fillMsg, setFillMsg] = useState<FillProgress | null>(null);
  const [wandTol, setWandTol] = useState(WAND_TOL_DEFAULT);
  const [wandAll, setWandAll] = useState(false);
  const [sel, setSel] = useState<SelState | null>(null);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [guide, setGuide] = useState({ x: false, y: false });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [maskJob, setMaskJob] = useState<{ url: string; L: EditorLayout; k: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const ovRef = useRef<HTMLCanvasElement | null>(null);
  const selCvRef = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pts = useRef<Map<number, { x: number; y: number }>>(new Map());
  const stroke = useRef<{ x: number; y: number }[] | null>(null);
  // แปรงโคลน (ข้อ 6): จุดต้นแบบ (พิกัดรูป) · ระยะห่างคงที่ตั้งแต่เส้นแรกหลังเลือกจุด (แบบ aligned)
  const [cloneSrc, setCloneSrc] = useState<{ x: number; y: number } | null>(null);
  const cloneOff = useRef<{ dx: number; dy: number } | null>(null);
  const [cloneArm, setCloneArm] = useState(false);   // มือถือ: แตะถัดไป = ตั้งจุดต้นแบบ
  const [cloneMode, setCloneMode] = useUserPref<CloneMode>("image_edit_clone_mode", "blend", isCloneMode);
  // ลบพื้นหลัง (ข้อ 1): งานตัดที่กำลังแก้ · แปรงแก้ เก็บไว้/ลบออก
  const cut = useRef<({ base: CutBase } & CutState) | null>(null);
  const [cutBrush, setCutBrush] = useState<"keep" | "erase">("erase");
  const [, setCutRev] = useState(0);
  const line = useRef<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const box = useRef<{ a: { x: number; y: number }; b: { x: number; y: number }; op: SelOp } | null>(null);
  const lasso = useRef<{ pts: { x: number; y: number }[]; op: SelOp } | null>(null);
  const framePx = useRef<{ key: string; w: number; h: number; data: Uint8ClampedArray } | null>(null);
  const methods = useSyncExternalStore(subscribeFillMethods, fillMethods, fillMethods);
  // วิธีเติม: ที่เลือกไว้ล่าสุด (ต่อคน) · ยังไม่เคยเลือก = AI LaMa ถ้าเครื่องไหว ไม่งั้นเกลี่ย
  const okMethod = (k: string) => { const m = methods.find((x) => x.key === k); return !!m && (m.available ? m.available() : true); };
  const fillKey = fillKeyPref && okMethod(fillKeyPref) ? fillKeyPref : lamaAvailable() && okMethod("lama") ? "lama" : "smooth";
  const fill = fillPref === "none" ? (canClear ? null : "#ffffff") : fillPref === "auto" || fillPref === "ai" ? autoColor : fillPref;   // ใส แต่ไฟล์ JPG (ใสไม่ได้) = ขาว
  // ข้อ 5: "AI ต่อพื้น" — ส่วนที่เกินรูปเติมด้วย LaMa (ทำครั้งเดียวต่อรูป/การแปลง แล้วจำไว้)
  const aiOn = fillPref === "ai" && lamaAvailable();
  const aiFill = useRef<{ key: string; c: HTMLCanvasElement } | null>(null);
  const [aiRev, setAiRev] = useState(0);

  // แต่งหลายรูป (ข้อ 3): ค่าที่จำต่อรูป · รูปที่ติ๊ก · ส่วนที่คัดลอก (จำต่อคน) · ค่าที่คัดลอกไว้ (Ctrl+Shift+C)
  const sessions = useRef(new Map<string, Sess>());
  const kept = useRef(new Set<string>());
  const [, setSessRev] = useState(0);
  const [loadRev, setLoadRev] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [parts, setParts] = useUserPref<CopyParts>("image_edit_copy_parts", COPY_ALL, isCopyParts);
  const clip = useRef<{ st: St; fw: number; fh: number } | null>(null);
  useEffect(() => { if (!open) { sessions.current.clear(); setPicked(new Set()); } }, [open]);
  useEffect(() => () => { kept.current.forEach((u) => URL.revokeObjectURL(u)); }, []);
  /** ค่าที่วางมาให้รูปที่ยังไม่เคยเปิด: ตำแหน่งเลื่อนเป็นสัดส่วน → พิกเซลกรอบของรูปนี้ */
  const resolveOff = (x: Sess, w: number, h: number): St => {
    if (!x.offN) return x.st;
    const l = editorLayout({ imgW: w, imgH: h, geo: x.st.geo, hide: x.st.hide, aspect: x.st.aspect, lockAspect, zoom: x.st.zoom, ox: 0, oy: 0, rect: x.st.rect, maxSide });
    return { ...x.st, ox: x.offN.x * l.frameW, oy: x.offN.y * l.frameH };
  };

  // ── เปิดรูป ──
  useEffect(() => {
    if (!open || !src) return;
    let alive = true, thumbUrl: string | null = null;
    const ss = multi && curItem ? sessions.current.get(curItem.id) : undefined;
    setReady(false); setLoadErr(null); setHist([]); setSel(null); setSt(st0()); cut.current = null; setCloneSrc(null); cloneOff.current = null;
    if (!multi) setToolState("crop");
    const finish = (c: HTMLCanvasElement) => { setBrush(Math.max(8, Math.round(Math.max(c.width, c.height) / 40))); setReady(true); setRev((r) => r + 1); };
    if (ss?.work) {   // รูปที่เคยแก้ในชุด → คืนค่าเดิมทั้งหมด (รวมประวัติย้อน)
      work.current = ss.work; orig.current = ss.orig ?? ss.work;
      setThumb(ss.thumb ?? null); setAutoColor(ss.auto ?? "#ffffff");
      setSt(ss.st); setHist(ss.hist); cut.current = ss.cut; setUp(ss.up);
      finish(ss.work);
      return () => { alive = false; };
    }
    (async () => {
      const r = await loadWork(src);
      if (!alive) return;
      thumbUrl = URL.createObjectURL(r.thumbBlob);
      work.current = r.work; orig.current = r.orig;
      setThumb(thumbUrl); setAutoColor(r.auto);
      if (ss) { setSt(resolveOff(ss, r.work.width, r.work.height)); setHist(ss.hist); setUp(ss.up); } else setUp(1);
      finish(r.work);
    })().catch(() => { if (alive) setLoadErr(t("โหลดรูปไม่ได้ ลองปิดแล้วเปิดใหม่", "Couldn't load the image. Close and try again.")); });
    return () => { alive = false; if (thumbUrl && !kept.current.has(thumbUrl)) URL.revokeObjectURL(thumbUrl); };
  }, [open, src, loadRev]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ค่าสัดส่วนที่จำไว้โหลดมาทีหลัง → ใช้ถ้ายังไม่ได้แก้อะไร
  useEffect(() => { if (open && usePref && !hist.length) setSt((s) => (s.aspect === aspectPref ? s : { ...s, aspect: aspectPref, ox: 0, oy: 0 })); }, [aspectPref]);   // eslint-disable-line react-hooks/exhaustive-deps

  const imgW = work.current?.width ?? 1, imgH = work.current?.height ?? 1;
  const freeEdit = st.aspect === "free" && !lockAspect && toolState === "crop";   // มือ (ชั่วคราว) ยังเห็นรูปเต็มเหมือนตอนครอป ไม่กระโดด
  const lay = (s: St, rect?: Rect) => editorLayout({ imgW, imgH, geo: s.geo, hide: s.hide, aspect: s.aspect, lockAspect, zoom: s.zoom, ox: s.ox, oy: s.oy, rect: rect ?? s.rect, maxSide });
  const L = useMemo(() => lay(st), [imgW, imgH, st, lockAspect, maxSide]);   // eslint-disable-line react-hooks/exhaustive-deps
  const DL = useMemo(() => (freeEdit ? lay(st, FULL_RECT) : L), [freeEdit, L, st]);   // eslint-disable-line react-hooks/exhaustive-deps
  const lk = useMemo(() => layKey(L), [L]);

  // ── พื้นที่ดูรูป (ของกลาง WorkStage) — หมุนลูกกลิ้ง = ซูม · กดลูกกลิ้ง/Space ค้าง = เลื่อน ──
  const ws = useWorkStage({ content: { w: DL.frameW, h: DL.frameH }, pad: 16, scopeRef: rootRef, wheel: "zoom" });
  const sc = ws.scale > 0 && Number.isFinite(ws.scale) ? ws.scale : 0;
  const dispW = Math.max(1, Math.round(DL.frameW * sc)), dispH = Math.max(1, Math.round(DL.frameH * sc));
  const toScreen = useMemo(() => mul(S(sc), DL.m), [sc, DL]);
  const fx = useMemo(() => bakeFilterSvg(st.look, `ied_${fxKey(st.look ?? {})}_${dispW}x${dispH}`, dispW, { w: dispW, h: dispH }), [st.look, dispW, dispH]);
  const bk = () => Math.min(Math.min(2, window.devicePixelRatio || 1), MAX_BACK / Math.max(dispW, dispH));

  // เครื่องมือมือ = มือจับของพื้นที่งาน (ปุ่มมือในแถบซูมก็ตัวเดียวกัน) · ที่เหลือเก็บใน state
  const tool: Tool = ws.hand ? "hand" : toolState;
  const setTool = useCallback((x: Tool) => {
    ws.setHand(x === "hand");
    if (x !== "hand") setToolState(x);
    setCursor(null); stroke.current = null; line.current = null; box.current = null; lasso.current = null;
  }, [ws]);
  useEffect(() => { if (open) ws.setHand(!simple); }, [open, src]);
  // ขยายด้วย AI (ข้อ 8) — ไม่จำข้ามรูป (กันลืมเปิดไว้แล้วบันทึกช้าทุกครั้ง)
  const [up, setUp] = useState<UpscaleFactor>(1);   // ตั้งตอนเปิดรูป (หลายรูป = จำต่อรูป)   // eslint-disable-line react-hooks/exhaustive-deps

  // พื้นที่เลือกผูกกับรูปที่แปลงแล้ว → แปลง/ครอปใหม่ = ล้างที่เลือก
  useEffect(() => { setSel((s) => (s && s.lk !== lk ? null : s)); }, [lk]);

  // ── วาดตัวอย่าง (รูปอย่างเดียว · สีเติมเป็นพื้นหลังกล่อง · แต่งสีเป็น CSS ฟิลเตอร์ SVG ชุดเดียวกับตอนอบ) ──
  useEffect(() => {
    const cv = cvRef.current, w = work.current;
    if (!cv || !w || !ready || !sc) return;
    const b = bk();
    cv.width = Math.round(dispW * b); cv.height = Math.round(dispH * b);
    const g = cv.getContext("2d");
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    g.imageSmoothingQuality = "high";
    if (compare && orig.current) {
      const o = orig.current, k = Math.min(cv.width / o.width, cv.height / o.height);
      g.drawImage(o, (cv.width - o.width * k) / 2, (cv.height - o.height * k) / 2, o.width * k, o.height * k);
      return;
    }
    const ai = aiFill.current;
    if (aiOn && !freeEdit && ai && ai.key === `${lk}#${rev}`) { g.drawImage(ai.c, 0, 0, cv.width, cv.height); return; }
    setM(g, mul(S(b), toScreen));
    g.drawImage(w, 0, 0);
  }, [ready, rev, toScreen, dispW, dispH, sc, compare, aiOn, aiRev, lk, freeEdit]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── พื้นที่เลือก: สีม่วงทับ + ขอบ ──
  useEffect(() => {
    const c = selCvRef.current;
    if (!c) return;
    if (!sel) { c.width = 1; c.height = 1; c.getContext("2d")?.clearRect(0, 0, 1, 1); return; }
    c.width = sel.w; c.height = sel.h;
    const g = c.getContext("2d");
    if (!g) return;
    const im = g.createImageData(sel.w, sel.h), d = im.data;
    for (let i = 0; i < sel.data.length; i++) { const a = sel.data[i]; if (a) { d[i * 4] = 124; d[i * 4 + 1] = 58; d[i * 4 + 2] = 237; d[i * 4 + 3] = Math.round(a * 0.35); } }
    const e = selEdges(sel.data, sel.w, sel.h);
    for (let j = 0; j < e.length; j++) { const p = e[j] * 4; d[p] = 91; d[p + 1] = 33; d[p + 2] = 182; d[p + 3] = 255; }
    g.putImageData(im, 0, 0);
  }, [sel]);

  // ── ชั้นบน: เส้นช่วยกลาง · ตารางตอนหมุน · แปรง · เส้นตั้งตรง · กรอบ/บ่วงบาศที่กำลังลาก ──
  const drawOverlay = useCallback(() => {
    const ov = ovRef.current;
    if (!ov) return;
    const b = bk();
    if (ov.width !== Math.round(dispW * b) || ov.height !== Math.round(dispH * b)) { ov.width = Math.round(dispW * b); ov.height = Math.round(dispH * b); }
    const g = ov.getContext("2d");
    if (!g) return;
    g.setTransform(b, 0, 0, b, 0, 0);
    g.clearRect(0, 0, dispW, dispH);
    if (compare) return;
    const px = 1 / b;   // เส้นบาง 1 จุดจอ
    g.lineWidth = px;
    if (tool === "rotate") {
      g.strokeStyle = "rgba(255,255,255,.55)";
      const n = 6;
      for (let i = 1; i < n; i++) {
        g.beginPath(); g.moveTo((dispW * i) / n, 0); g.lineTo((dispW * i) / n, dispH); g.stroke();
        g.beginPath(); g.moveTo(0, (dispH * i) / n); g.lineTo(dispW, (dispH * i) / n); g.stroke();
      }
      g.strokeStyle = "rgba(15,23,42,.25)";
      for (let i = 1; i < 3; i++) {
        g.beginPath(); g.moveTo((dispW * i) / 3, 0); g.lineTo((dispW * i) / 3, dispH); g.stroke();
        g.beginPath(); g.moveTo(0, (dispH * i) / 3); g.lineTo(dispW, (dispH * i) / 3); g.stroke();
      }
    }
    g.strokeStyle = "rgba(37,99,235,.9)"; g.setLineDash([5, 4]);
    if (guide.x) { g.beginPath(); g.moveTo(dispW / 2, 0); g.lineTo(dispW / 2, dispH); g.stroke(); }
    if (guide.y) { g.beginPath(); g.moveTo(0, dispH / 2); g.lineTo(dispW, dispH / 2); g.stroke(); }
    const bx = box.current;
    if (bx) { const r = dragRect(bx.a, bx.b); g.strokeStyle = "#7c3aed"; g.lineWidth = 1.5 * px; g.strokeRect(r.x, r.y, r.w, r.h); }
    g.setLineDash([]);
    const ls = lasso.current;
    if (ls && ls.pts.length > 1) {
      g.strokeStyle = "#7c3aed"; g.fillStyle = "rgba(124,58,237,.1)"; g.lineWidth = 1.5 * px;
      g.beginPath(); g.moveTo(ls.pts[0].x, ls.pts[0].y); ls.pts.forEach((p) => g.lineTo(p.x, p.y)); g.closePath(); g.fill(); g.stroke();
    }
    const ln = line.current;
    if (ln) { g.strokeStyle = "#f59e0b"; g.lineWidth = 2 * px; g.beginPath(); g.moveTo(ln.a.x, ln.a.y); g.lineTo(ln.b.x, ln.b.y); g.stroke(); }
    const bw = brush * sc;
    const s = stroke.current;
    if (s && s.length) {
      g.strokeStyle = tool === "clone" ? "rgba(219,39,119,.3)" : tool === "bg" && cutBrush === "keep" ? "rgba(22,163,74,.45)" : "rgba(239,68,68,.45)"; g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = bw;
      g.beginPath(); g.moveTo(s[0].x, s[0].y); s.forEach((p) => g.lineTo(p.x, p.y)); if (s.length === 1) g.lineTo(s[0].x + 0.1, s[0].y); g.stroke();
    }
    if (tool === "clone") {
      // วงชมพู = จุดที่กำลังคัดลอกมา (ตามเคอร์เซอร์เมื่อเริ่มระบายแล้ว · ก่อนนั้น = จุดที่ตั้งไว้)
      const off = cloneOff.current;
      let at: { x: number; y: number } | null = null;
      if (off && cursor) { const q = apply(inv(toScreen), cursor); at = apply(toScreen, { x: q.x + off.dx, y: q.y + off.dy }); }
      else if (cloneSrc) at = apply(toScreen, cloneSrc);
      if (at) {
        g.lineWidth = 1.5 * px; g.strokeStyle = "rgba(219,39,119,.95)";
        g.beginPath(); g.arc(at.x, at.y, bw / 2, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(at.x - 7 * px, at.y); g.lineTo(at.x + 7 * px, at.y); g.moveTo(at.x, at.y - 7 * px); g.lineTo(at.x, at.y + 7 * px); g.stroke();
      }
    }
    if ((tool === "brush" || tool === "clone" || tool === "bg") && cursor) {
      g.lineWidth = px;
      g.strokeStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(cursor.x, cursor.y, bw / 2 + px, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = "rgba(15,23,42,.85)"; g.beginPath(); g.arc(cursor.x, cursor.y, bw / 2, 0, Math.PI * 2); g.stroke();
    }
  }, [dispW, dispH, brush, sc, tool, cursor, guide, compare, cloneSrc, toScreen, cutBrush]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { drawOverlay(); }, [drawOverlay, rev, toScreen]);

  // ── ประวัติ ──
  /** จำสถานะก่อนแก้ · key เดียวกันติด ๆ กัน (ลากแถบ) = ขั้นย้อนเดียว */
  const rec = useCallback((key?: string) => {
    setHist((h) => {
      const last = h[h.length - 1], now = Date.now();
      if (key && last && last.kind === "st" && last.key === key && now - last.at < 1200) return [...h.slice(0, -1), { ...last, at: now }];
      return [...h.slice(1 - HIST_MAX), { kind: "st", st, key, at: now }];
    });
  }, [st]);
  const change = (next: Partial<St>, key?: string) => { rec(key); setSt((s) => ({ ...s, ...next })); };
  const changeGeo = (next: Partial<Geo>, key?: string, extra?: Partial<St>) => { rec(key); setSt((s) => ({ ...s, ...extra, geo: { ...s.geo, ...next } })); };

  const undo = useCallback(() => {
    setHist((h) => {
      const op = h[h.length - 1];
      if (!op) return h;
      if (op.kind === "st") setSt(op.st);
      else if (op.kind === "cut") undoCut(op);
      else { work.current?.getContext("2d")?.putImageData(op.data, op.x, op.y); setRev((v) => v + 1); }
      return h.slice(0, -1);
    });
  }, []);
  const resetAll = () => {
    hist.slice().reverse().forEach((op) => {
      if (op.kind === "px") work.current?.getContext("2d")?.putImageData(op.data, op.x, op.y);
      else if (op.kind === "cut" && !op.prev && work.current) work.current.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(op.base.px), work.current.width, work.current.height), 0, 0);
    });
    cut.current = null; setCutRev((v) => v + 1);
    setHist([]); setSt(st0()); setSel(null); setRev((v) => v + 1);
  };

  // ── ลบพื้นหลัง (ข้อ 1) ──
  /** วางรูปก่อนตัด × หน้ากากที่แก้ขอบแล้ว ลงรูปที่กำลังแต่ง */
  const drawCut = (base: CutBase, c: CutState) => {
    const w0 = work.current, g = w0?.getContext("2d");
    if (!g || !w0) return;
    const W = w0.width, H = w0.height;   // ขนาดจากรูปจริง (undo จำฟังก์ชันรอบแรกไว้ ค่า imgW ตอนนั้นยังไม่ใช่)
    const m = refineMask(c.raw, W, H, c.shrink, c.feather), px = new Uint8ClampedArray(base.px);
    for (let i = 0; i < m.length; i++) px[i * 4 + 3] = (px[i * 4 + 3] * m[i]) / 255;
    g.putImageData(new ImageData(px, W, H), 0, 0);
    setRev((v) => v + 1);
  };
  /** ตั้งงานตัดใหม่ (ย้อนได้) · key เดียวกันติด ๆ กัน (ลากแถบ) = ขั้นย้อนเดียว */
  const setCut = (base: CutBase, next: CutState, key?: string) => {
    const prev = cut.current && cut.current.base === base ? { raw: cut.current.raw, shrink: cut.current.shrink, feather: cut.current.feather } : null;
    setHist((h) => {
      const last = h[h.length - 1], now = Date.now();
      if (key && last && last.kind === "cut" && last.key === key && last.base === base && now - last.at < 1200) return [...h.slice(0, -1), { ...last, at: now }];
      return [...h.slice(1 - HIST_MAX), { kind: "cut", base, prev, key, at: now }];
    });
    cut.current = { base, ...next }; setCutRev((v) => v + 1);
    drawCut(base, next);
  };
  const undoCut = (op: Extract<Op, { kind: "cut" }>) => {
    if (op.prev) { cut.current = { base: op.base, ...op.prev }; drawCut(op.base, op.prev); }
    else { const w0 = work.current; cut.current = null; if (w0) w0.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(op.base.px), w0.width, w0.height), 0, 0); setRev((v) => v + 1); }
    setCutRev((v) => v + 1);
  };
  /** งานตัดที่ใช้อยู่ หรือเริ่มใหม่จากรูปตอนนี้ (หน้ากาก = ความทึบเดิมของรูป) */
  const cutBaseNow = (): { base: CutBase; raw: Uint8ClampedArray } | null => {
    if (cut.current) return { base: cut.current.base, raw: cut.current.raw };
    const g = work.current?.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    const px = g.getImageData(0, 0, imgW, imgH).data, raw = new Uint8ClampedArray(imgW * imgH);
    for (let i = 0; i < raw.length; i++) raw[i] = px[i * 4 + 3];
    const base = new Uint8ClampedArray(px);
    for (let i = 0; i < raw.length; i++) base[i * 4 + 3] = 255;   // ส่วนที่ใสอยู่แล้วคืนได้ด้วยแปรง "เก็บไว้" (ถ้ายังมีสีเดิม)
    return { base: { px: base }, raw };
  };
  const runCut = async () => {
    const w = work.current;
    if (!w || busy) return;
    const now = cutBaseNow();
    if (!now) return;
    setBusy(true);
    try {
      const src = mk(imgW, imgH), sg = src.getContext("2d");
      if (!sg) return;
      sg.putImageData(new ImageData(new Uint8ClampedArray(now.base.px), imgW, imgH), 0, 0);
      const { productMask } = await import("@/lib/remove-bg");
      const raw = await productMask(src, imgW, imgH, (p) => setFillMsg(p.stage === "download"
        ? { th: `กำลังโหลด AI ลบพื้น (ครั้งแรก 179MB)`, en: "Downloading the AI (first time, 179MB)", pct: p.pct }
        : p.stage === "prepare" ? { th: "กำลังเตรียม AI…", en: "Preparing AI…" } : { th: "AI กำลังหาตัวสินค้า…", en: "AI is finding the product…" }));
      setCut(now.base, { raw, shrink: cut.current?.shrink ?? 2, feather: cut.current?.feather ?? 1 });
      if (fillPref === "auto" || fillPref === "ai") setFillPref(canClear ? "none" : "#ffffff");   // สีพื้นเดิม (ดูดจากขอบ)/AI ต่อพื้น ไม่ใช่สิ่งที่อยากได้หลังลบพื้น
    } catch {
      toast.error(t("AI ลบพื้นไม่สำเร็จ ลองใหม่ หรือใช้แปรง \"ลบออก\" ระบายเอง", "AI background removal failed. Try again or paint with the Erase brush."));
    } finally { setBusy(false); setFillMsg(null); }
  };
  const applyCutBrush = () => {
    const s = stroke.current;
    stroke.current = null;
    drawOverlay();
    if (!s || !s.length || !sc) return;
    const sm = strokeToSrc(s), now = cutBaseNow();
    if (!sm || !now) return;
    const a = new Uint8ClampedArray(sm.rw * sm.rh);
    for (let i = 0; i < a.length; i++) a[i] = sm.md[i * 4 + 3];
    const raw = paintMask(now.raw, imgW, a, sm.rw, sm.rh, sm.x0, sm.y0, cutBrush);
    setCut(now.base, { raw, shrink: cut.current?.shrink ?? 0, feather: cut.current?.feather ?? 0 });
  };
  const cutRefine = (next: Partial<Pick<CutState, "shrink" | "feather">>) => {
    const c = cut.current;
    if (c) setCut(c.base, { raw: c.raw, shrink: next.shrink ?? c.shrink, feather: next.feather ?? c.feather }, "cut-refine");
  };

  // ── ยางลบ: mask (พิกัดรูปต้นฉบับ) → เติมด้วยวิธีที่เลือก ──
  const runFill = async (srcMask: Uint8Array, mw: number, mh: number) => {
    cut.current = null;   // แก้พิกเซลแล้ว = ปิดงานตัด (ย้อนยังได้ตามลำดับ)
    const w = work.current;
    const g = w?.getContext("2d", { willReadFrequently: true });
    if (!w || !g) return;
    const mb = maskBounds(srcMask, mw, mh, 0);
    if (!mb) return;
    const method = methods.find((x) => x.key === fillKey) ?? methods[0];
    const b = fillBox(mb, mw, mh, method.context ?? 0, 6);
    const m = new Uint8Array(b.w * b.h);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) m[y * b.w + x] = srcMask[(y + b.y) * mw + x + b.x];
    const before = g.getImageData(b.x, b.y, b.w, b.h);
    const region = g.getImageData(b.x, b.y, b.w, b.h);
    setBusy(true);
    try {
      await method.run(region.data, b.w, b.h, m, setFillMsg);
      g.putImageData(region, b.x, b.y);
      setHist((h) => [...h.slice(1 - HIST_MAX), { kind: "px", x: b.x, y: b.y, data: before }]);
      setRev((v) => v + 1);
    } catch {
      toast.error(t("เติมส่วนที่ลบไม่สำเร็จ ลองวิธีเติมอื่น", "Couldn't fill the erased area. Try another fill method."));
    } finally { setBusy(false); setFillMsg(null); }
  };

  /** รูปในกรอบ (กว้าง frame × k) → mask พิกัดรูปต้นฉบับ (ทึบ = ลบ) */
  const frameToSrcMask = (c: HTMLCanvasElement, lay2: EditorLayout, k: number): Uint8Array | null => {
    const sm = mk(imgW, imgH), sg = sm.getContext("2d", { willReadFrequently: true });
    if (!sg) return null;
    setM(sg, inv(mul(S(k), lay2.m))); sg.drawImage(c, 0, 0);
    const d = sg.getImageData(0, 0, imgW, imgH).data;
    const mask = new Uint8Array(imgW * imgH);
    let any = 0;
    for (let i = 0; i < mask.length; i++) if (d[i * 4 + 3] > 127) { mask[i] = 1; any++; }
    return any ? mask : null;
  };

  /** เส้นแปรง (พิกัดจอ) → ช่องพิกัดรูป + ความทึบของเส้น (0..255) · รัศมีแปรงเป็น px ของรูป */
  const strokeToSrc = (s: { x: number; y: number }[]) => {
    const toSrc = inv(toScreen);
    const ip = s.map((p) => apply(toSrc, p));
    const r = brush / 2 * Math.max(st.geo.sx, st.geo.sy, 1 / Math.min(st.geo.sx, st.geo.sy)) / Math.max(1e-6, Math.sqrt(Math.abs(DL.m[0] * DL.m[3] - DL.m[1] * DL.m[2])));
    const m = Math.ceil(r) + 4;
    const x0 = Math.max(0, Math.floor(Math.min(...ip.map((p) => p.x)) - m)), y0 = Math.max(0, Math.floor(Math.min(...ip.map((p) => p.y)) - m));
    const x1 = Math.min(imgW, Math.ceil(Math.max(...ip.map((p) => p.x)) + m)), y1 = Math.min(imgH, Math.ceil(Math.max(...ip.map((p) => p.y)) + m));
    if (x1 <= x0 || y1 <= y0) return;   // ระบายนอกรูป
    const rw = x1 - x0, rh = y1 - y0;
    const mc = mk(rw, rh), mg = mc.getContext("2d", { willReadFrequently: true });
    if (!mg) return;
    setM(mg, mul([1, 0, 0, 1, -x0, -y0], toSrc));
    mg.strokeStyle = "#000"; mg.lineCap = "round"; mg.lineJoin = "round"; mg.lineWidth = brush * sc;
    mg.beginPath(); mg.moveTo(s[0].x, s[0].y); s.forEach((p) => mg.lineTo(p.x, p.y)); if (s.length === 1) mg.lineTo(s[0].x + 0.1, s[0].y); mg.stroke();
    return { x0, y0, rw, rh, r, md: mg.getImageData(0, 0, rw, rh).data };
  };
  /** เส้นแปรง (พิกัดจอ) → mask พิกัดรูป → เติม */
  const applyBrush = async () => {
    const s = stroke.current, w = work.current;
    stroke.current = null;
    drawOverlay();
    if (!s || !s.length || !w || !sc) return;
    const sm = strokeToSrc(s);
    if (!sm) return;
    const { x0, y0, rw, rh, md } = sm;
    const full = new Uint8Array(imgW * imgH);
    let any = 0;
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) if (md[(y * rw + x) * 4 + 3] > 40) { full[(y + y0) * imgW + x + x0] = 1; any++; }
    if (any) await runFill(full, imgW, imgH);
  };

  /** แปรงโคลน: คัดลอกจากจุดต้นแบบมาวางตามเส้นที่ระบาย (ย้อนได้ Ctrl+Z) */
  const applyClone = () => {
    cut.current = null;
    const s = stroke.current, w = work.current, off = cloneOff.current;
    stroke.current = null;
    drawOverlay();
    const g = w?.getContext("2d", { willReadFrequently: true });
    if (!s || !s.length || !w || !g || !sc || !off) return;
    const sm = strokeToSrc(s);
    if (!sm) return;
    const pad = Math.ceil(sm.r) * 2 + 6, dx = Math.round(off.dx), dy = Math.round(off.dy);
    // ช่องที่ต้องใช้ = เส้น ∪ เส้นที่เลื่อนไปจุดต้นแบบ + ขอบไว้ดูสีรอบ ๆ
    const bx0 = Math.max(0, Math.min(sm.x0, sm.x0 + dx) - pad), by0 = Math.max(0, Math.min(sm.y0, sm.y0 + dy) - pad);
    const bx1 = Math.min(imgW, Math.max(sm.x0, sm.x0 + dx) + sm.rw + pad), by1 = Math.min(imgH, Math.max(sm.y0, sm.y0 + dy) + sm.rh + pad);
    const bw = bx1 - bx0, bh = by1 - by0;
    if (bw <= 0 || bh <= 0) return;
    const mask = new Float32Array(bw * bh);
    let any = 0;
    for (let y = 0; y < sm.rh; y++) for (let x = 0; x < sm.rw; x++) {
      const a = sm.md[(y * sm.rw + x) * 4 + 3] / 255, X = x + sm.x0 - bx0, Y = y + sm.y0 - by0;
      if (a > 0 && X >= 0 && Y >= 0 && X < bw && Y < bh) { mask[Y * bw + X] = a; any++; }
    }
    if (!any) return;
    const before = g.getImageData(bx0, by0, bw, bh), region = g.getImageData(bx0, by0, bw, bh);
    cloneStamp(region.data, bw, bh, mask, dx, dy, cloneMode, Math.max(3, Math.round(sm.r)));
    g.putImageData(region, bx0, by0);
    setHist((h) => [...h.slice(1 - HIST_MAX), { kind: "px", x: bx0, y: by0, data: before }]);
    setRev((v) => v + 1);
  };

  // ── เลือกบนรูป (สี่เหลี่ยม · บ่วงบาศ · ไม้กายสิทธิ์) — พิกัดกรอบรูป × k ──
  const selK = () => Math.min(1, SEL_WORK / Math.max(L.frameW, L.frameH));
  const selDims = () => { const k = selK(); return { k, w: Math.max(1, Math.round(L.frameW * k)), h: Math.max(1, Math.round(L.frameH * k)) }; };
  /** จุดบนจอ → พิกัดพื้นที่เลือก */
  const toSel = (p: { x: number; y: number }) => { const k = selK(); return { x: (p.x / Math.max(1e-6, sc)) * k, y: (p.y / Math.max(1e-6, sc)) * k }; };
  const putSel = (next: Sel, op: SelOp) => {
    const { k, w, h } = selDims();
    const prev = sel && sel.lk === lk && sel.w === w && sel.h === h ? sel.data : null;
    const data = combineSel(prev, next, op);
    setSel(isEmptySel(data) ? null : { w, h, k, lk, data });
  };
  const opOf = (e: { shiftKey: boolean; altKey: boolean }): SelOp => (e.shiftKey ? "add" : e.altKey ? "sub" : "set");
  const selFromPath = (draw: (g: CanvasRenderingContext2D) => void): Sel | null => {
    const { w, h } = selDims();
    const c = mk(w, h), g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.fillStyle = "#000"; draw(g);
    return selFromAlpha(g.getImageData(0, 0, w, h).data);
  };
  /** สีของรูปในกรอบ (ให้ไม้กายสิทธิ์) — จำไว้จนรูป/การแปลงเปลี่ยน */
  const framePixels = () => {
    const { k, w, h } = selDims();
    const key = `${lk}#${rev}`;
    if (framePx.current?.key === key) return framePx.current;
    const c = mk(w, h), g = c.getContext("2d", { willReadFrequently: true });
    if (!g || !work.current) return null;
    setM(g, mul(S(k), L.m)); g.drawImage(work.current, 0, 0);
    framePx.current = { key, w, h, data: g.getImageData(0, 0, w, h).data };
    return framePx.current;
  };
  const eraseSel = async () => {
    const s = sel;
    if (!s || busy) return;
    const c = mk(s.w, s.h), g = c.getContext("2d");
    if (!g) return;
    const im = g.createImageData(s.w, s.h);
    for (let i = 0; i < s.data.length; i++) im.data[i * 4 + 3] = s.data[i];
    g.putImageData(im, 0, 0);
    const mask = frameToSrcMask(c, L, s.k);
    setSel(null);
    if (mask) await runFill(mask, imgW, imgH);
  };

  /** เปิดเครื่องมือเลือกละเอียด (MaskEditor · ปากกา/ขอบนุ่ม) บนรูปที่แปลงแล้ว */
  const openMaskTool = async () => {
    const w = work.current;
    if (!w) return;
    const k = selK();
    const c = mk(L.frameW * k, L.frameH * k), g = c.getContext("2d");
    if (!g) return;
    setM(g, mul(S(k), L.m)); g.drawImage(w, 0, 0);
    const url = URL.createObjectURL(await canvasToBlob(c, "image/png"));
    setMaskJob({ url, L, k });
  };
  // ── มาสก์ชิ้นปรับ (ข้อ 9): ปรับแสง/สีเฉพาะส่วน → อบลงไฟล์ · มาสก์ตรงกรอบรูปที่ได้ · เก็บเป็น data URL ในค่าแต่ง (ย้อนได้ตามประวัติ) ──
  const [fxMaskJob, setFxMaskJob] = useState<{ url: string; piece: string; mask?: string } | null>(null);
  const openFxMask = async (pc: FxPiece) => {
    const w = work.current;
    if (!w) return;
    const k = selK();
    const c = mk(L.frameW * k, L.frameH * k), g = c.getContext("2d");
    if (!g) return;
    setM(g, mul(S(k), L.m)); g.drawImage(w, 0, 0);
    setFxMaskJob({ url: URL.createObjectURL(await canvasToBlob(c, "image/png")), piece: pc.id, mask: isDataMask(pc.mask?.src) ? pc.mask?.src : undefined });
  };
  const closeFxMask = () => { if (fxMaskJob) URL.revokeObjectURL(fxMaskJob.url); setFxMaskJob(null); };
  const saveFxMask = async (blob: Blob) => {
    const job = fxMaskJob;
    if (!job) return;
    // ย่อเหลือด้านยาว ≤1024 (มาสก์ขอบนุ่มอยู่แล้ว · ค่าแต่งไม่บวม)
    const bmp = await createImageBitmap(blob), k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
    const c = mk(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    const src = c.toDataURL("image/png"), look = st.look;
    closeFxMask();
    if (!look?.pieces) return;
    change({ look: { ...look, pieces: look.pieces.map((pc) => (pc.id === job.piece ? { ...pc, mask: { ...pc.mask, src } } : pc)) } });
    toast.success(t("ใส่มาสก์แล้ว — ชิ้นปรับนี้ทำงานเฉพาะส่วนสีขาว", "Mask saved — this layer now only affects the white areas"));
  };
  const closeMaskTool = () => { if (maskJob) URL.revokeObjectURL(maskJob.url); setMaskJob(null); };
  const applyMask = async (maskBlob: Blob) => {
    const job = maskJob;
    if (!job || !work.current) return;
    const bmp = await createImageBitmap(maskBlob);
    const fw = Math.round(job.L.frameW * job.k), fh = Math.round(job.L.frameH * job.k);
    // ส่วนที่ลบ (หน้ากากใส) → ทึบ · แล้วแปลงกลับเป็นพิกัดรูปต้นฉบับ
    const er = mk(fw, fh), eg = er.getContext("2d")!;
    eg.fillStyle = "#000"; eg.fillRect(0, 0, fw, fh);
    eg.globalCompositeOperation = "destination-out"; eg.drawImage(bmp, 0, 0, fw, fh);
    const mask = frameToSrcMask(er, job.L, job.k);
    closeMaskTool();
    if (mask) await runFill(mask, imgW, imgH);
  };

  // ── จัดกลาง: หาสินค้าจากสีพื้น ──
  const centerProduct = () => {
    const w = work.current;
    if (!w) return;
    const k = Math.min(1, 400 / Math.max(imgW, imgH));
    const c = mk(imgW * k, imgH * k), g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return;
    g.drawImage(w, 0, 0, c.width, c.height);
    const b = contentBox(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, fromHex(autoColor), 40);
    if (!b) { toast.info(t("หาสินค้าในรูปไม่เจอ (พื้นกับสินค้าสีใกล้กัน) ลองลากเองได้", "Couldn't find the product. Drag it instead.")); return; }
    const p = apply(L.m, { x: (b.x + b.w / 2) / k, y: (b.y + b.h / 2) / k });
    change({ ox: st.ox + L.frameW / 2 - p.x, oy: st.oy + L.frameH / 2 - p.y });
  };

  /** ดูดสีจากรูป → สีเติมขอบ */
  const pickColor = (p: { x: number; y: number }) => {
    const w = work.current, g = w?.getContext("2d", { willReadFrequently: true });
    if (!w || !g) return;
    const q = apply(inv(toScreen), p);
    const x = Math.round(q.x), y = Math.round(q.y);
    if (x < 0 || y < 0 || x >= imgW || y >= imgH) return;
    const d = g.getImageData(x, y, 1, 1).data;
    const hex = toHex([d[0], d[1], d[2]]);
    setFillPref(hex);
    toast.success(t(`ตั้งสีเติมเป็น ${hex}`, `Fill colour set to ${hex}`));
  };

  // ── เมาส์/นิ้ว บนรูป ──
  const canPan = tool === "crop" && !compare && (st.aspect !== "free" || !!lockAspect);
  const local = (e: RPointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const cancelGesture = () => { drag.current = null; stroke.current = null; line.current = null; box.current = null; lasso.current = null; drawOverlay(); };
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!ready || compare || busy || e.button !== 0) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = local(e);
    pts.current.set(e.pointerId, p);
    if (pts.current.size >= 2) { cancelGesture(); return; }   // 2 นิ้ว = ซูม/เลื่อนของพื้นที่งาน
    switch (tool) {
      case "brush": case "bg": stroke.current = [p]; drawOverlay(); return;
      case "clone": {
        const q = apply(inv(toScreen), p);
        if (e.altKey || cloneArm) {
          setCloneSrc(q); cloneOff.current = null; setCloneArm(false);
          return;
        }
        if (!cloneSrc) { toast.info(t("กด Alt ค้างแล้วคลิกจุดต้นแบบก่อน (มือถือ: กด \"ตั้งจุดต้นแบบ\")", "Alt+click a source point first (phone: tap \"Set source\")")); return; }
        if (!cloneOff.current) cloneOff.current = { dx: cloneSrc.x - q.x, dy: cloneSrc.y - q.y };
        stroke.current = [p]; drawOverlay(); return;
      }
      case "rotate": if (!simple) { line.current = { a: p, b: p }; drawOverlay(); } return;
      case "rect": box.current = { a: p, b: p, op: opOf(e) }; return;
      case "lasso": lasso.current = { pts: [p], op: opOf(e) }; return;
      case "wand": {
        const f = framePixels(), q = toSel(p);
        if (!f) return;
        const m = floodSimilar(f.data, f.w, f.h, q.x, q.y, { tol: wandTol, contiguous: !wandAll, outline: -1 });
        putSel(selFromBinary(m), opOf(e));
        return;
      }
      case "pick": pickColor(p); return;
      case "zoom": {
        const vp = ws.viewportRef.current?.getBoundingClientRect();
        if (vp) ws.zoomTo(ws.zoom * (e.altKey ? 1 / 1.5 : 1.5), e.clientX - vp.left, e.clientY - vp.top);
        return;
      }
      case "crop":
        if (!canPan) return;
        rec();
        drag.current = { x: p.x, y: p.y, ox: st.ox, oy: st.oy };
        return;
      default:
    }
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const p = local(e);
    if (tool === "brush" || tool === "clone" || tool === "bg") setCursor(p);
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, p);
    if (pts.current.size >= 2) return;
    if (stroke.current) { stroke.current.push(p); drawOverlay(); return; }
    if (line.current) { line.current.b = p; drawOverlay(); return; }
    if (box.current) { box.current.b = p; drawOverlay(); return; }
    if (lasso.current) { const ls = lasso.current.pts, lp = ls[ls.length - 1]; if (Math.hypot(p.x - lp.x, p.y - lp.y) > 2) { ls.push(p); drawOverlay(); } return; }
    const d = drag.current;
    if (!d || !sc) return;
    const tol = 8 / sc;
    const ox = snapCenter(d.ox + (p.x - d.x) / sc, tol), oy = snapCenter(d.oy + (p.y - d.y) / sc, tol);
    setGuide({ x: ox === 0, y: oy === 0 });
    setSt((s) => ({ ...s, ox, oy }));
  };
  const onUp = (e: RPointerEvent<HTMLCanvasElement>) => {
    const had = pts.current.has(e.pointerId);
    pts.current.delete(e.pointerId);
    if (!had) return;
    if (stroke.current) { if (tool === "clone") applyClone(); else if (tool === "bg") applyCutBrush(); else void applyBrush(); return; }
    const bx = box.current;
    if (bx) {
      box.current = null; drawOverlay();
      const r = dragRect(toSel(bx.a), toSel(bx.b));
      if (r.w < 2 || r.h < 2) { if (bx.op === "set") setSel(null); return; }
      const s = selFromPath((g) => g.fillRect(r.x, r.y, r.w, r.h));
      if (s) putSel(s, bx.op);
      return;
    }
    const ls = lasso.current;
    if (ls) {
      lasso.current = null; drawOverlay();
      if (ls.pts.length < 3) { if (ls.op === "set") setSel(null); return; }
      const q = ls.pts.map(toSel);
      const s = selFromPath((g) => { g.beginPath(); g.moveTo(q[0].x, q[0].y); q.forEach((v) => g.lineTo(v.x, v.y)); g.closePath(); g.fill(); });
      if (s) putSel(s, ls.op);
      return;
    }
    const ln = line.current;
    if (ln) {
      line.current = null; drawOverlay();
      if (Math.hypot(ln.b.x - ln.a.x, ln.b.y - ln.a.y) < 12) return;
      const d = lineToAngle(ln.a, ln.b);
      changeGeo({ angle: clampAngle(st.geo.angle + d) });
      if (Math.abs(st.geo.angle + d) > ANGLE_MAX) toast.info(t(`หมุนได้สูงสุด ${ANGLE_MAX}° — ใช้ปุ่มหมุน 90° ร่วมด้วย`, `Max ${ANGLE_MAX}° — combine with the 90° buttons`));
      return;
    }
    drag.current = null; setGuide({ x: false, y: false });
  };
  const nudge = (dx: number, dy: number) => { const step = Math.max(L.frameW, L.frameH) / 100; change({ ox: st.ox + dx * step, oy: st.oy + dy * step }); };
  const turn = (d: 1 | -1) => changeGeo({ turns: (((st.geo.turns + d) % 4) + 4) % 4 }, undefined, { rect: FULL_RECT, ox: 0, oy: 0 });

  // ── ปุ่มลัดของตัวแต่ง (เครื่องมือ H/C/R/B/M/L/W/I/Z ผูกโดยแถบเครื่องมือกลาง) ──
  useEffect(() => {
    if (!open || maskJob) return;
    const onKey = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement | null;
      if (tg && (/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable)) return;
      const k = shortcutKey(e), ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && k === "z" && !e.shiftKey) { e.preventDefault(); if (!busy) undo(); return; }
      if (multi && ctrl && e.shiftKey && k === "c") { e.preventDefault(); copyNow(); return; }
      if (multi && ctrl && e.shiftKey && k === "v") { e.preventDefault(); pasteClip(); return; }
      if (multi && !ctrl && !e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); go(idx + (e.key === "ArrowLeft" ? -1 : 1)); return; }
      if (simple) return;
      if (ctrl && k === "d") { e.preventDefault(); setSel(null); return; }
      if (ctrl && k === "a" && SEL_TOOLS.includes(tool)) { e.preventDefault(); const { w, h } = selDims(); putSel(new Uint8Array(w * h).fill(255), "set"); return; }
      if (ctrl && e.shiftKey && k === "i") { e.preventDefault(); if (sel) setSel({ ...sel, data: invertSel(sel.data) }); return; }
      if (ctrl) return;
      if ((k === "delete" || k === "backspace") && sel) { e.preventDefault(); void eraseSel(); return; }
      if ((tool === "brush" || tool === "clone" || tool === "bg") && (k === "[" || k === "]")) { e.preventDefault(); setBrush((b) => stepBrush(b, k === "]" ? 1 : -1, BRUSH_MAX)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** ข้อ 5: รูปในกรอบ (ขนาดไฟล์ที่ได้) + ส่วนที่เกินรูปเติมด้วย AI LaMa · จำไว้จนรูป/การแปลงเปลี่ยน */
  const aiFillOf = async (w: HTMLCanvasElement, Lx: EditorLayout, msg: (m: FillProgress | null) => void): Promise<HTMLCanvasElement | null> => {
    const c = mk(Lx.outW, Lx.outH), g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return null;
    g.imageSmoothingQuality = "high";
    setM(g, mul(S(Lx.outW / Lx.frameW), Lx.m)); g.drawImage(w, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0);
    const id = g.getImageData(0, 0, c.width, c.height), n = c.width * c.height, mask = new Uint8Array(n);
    let any = 0;
    for (let i = 0; i < n; i++) if (id.data[i * 4 + 3] < 250) { mask[i] = 1; any++; }
    if (any) { await lamaFill(id.data, c.width, c.height, mask, msg); g.putImageData(id, 0, 0); }
    return c;
  };
  const makeAiFill = async (): Promise<HTMLCanvasElement | null> => {
    const key = `${lk}#${rev}`, w = work.current;
    if (aiFill.current?.key === key) return aiFill.current.c;
    if (!w) return null;
    const c = await aiFillOf(w, L, setFillMsg);
    if (c) { aiFill.current = { key, c }; setAiRev((v) => v + 1); }
    return c;
  };
  const previewAiFill = async () => {
    setBusy(true);
    try { await makeAiFill(); }
    catch { toast.error(t("AI ต่อพื้นไม่สำเร็จ ลองใหม่ หรือเลือกสีเติมแทน", "AI extend failed. Try again or pick a fill colour.")); }
    finally { setBusy(false); setFillMsg(null); }
  };

  // ── บันทึก (อบทุกอย่างลงไฟล์) ──
  const typeOf = (name: string): ImageEditorOutType => outType ?? (exp.type !== "auto" ? exp.type : /\.png$/i.test(name) ? "image/png" : "image/jpeg");
  const fillOf = (auto: string, ty: ImageEditorOutType) => (fillPref === "none" ? (ty !== "image/jpeg" ? null : "#ffffff") : fillPref === "auto" || fillPref === "ai" ? auto : fillPref);
  /** อบรูปหนึ่งเป็นไฟล์ — ใช้ทั้ง "บันทึก" และ "บันทึกทั้งหมด" (ai: canvas ที่ต่อพื้นแล้ว · "make" = ทำใหม่ · null = ไม่ใช้) */
  const renderFile = async (w: HTMLCanvasElement, s: St, auto: string, upWant: UpscaleFactor, ai: HTMLCanvasElement | null | "make", msg: (m: FillProgress | null) => void, warn: boolean, name: string): Promise<ImageEditorResult> => {
    const Lx = editorLayout({ imgW: w.width, imgH: w.height, geo: s.geo, hide: s.hide, aspect: s.aspect, lockAspect, zoom: s.zoom, ox: s.ox, oy: s.oy, rect: s.rect, maxSide });
    const ty = typeOf(name), fillX = fillOf(auto, ty);
    const k = Lx.outW / Lx.frameW;
    let img = mk(Lx.outW, Lx.outH);
    const g = img.getContext("2d");
    if (!g) throw new Error("canvas");
    g.imageSmoothingQuality = "high";
    const aiC = ai === "make" ? await aiFillOf(w, Lx, msg) : ai;
    if (aiC) g.drawImage(aiC, 0, 0, img.width, img.height);
    else { setM(g, mul(S(k), Lx.m)); g.drawImage(w, 0, 0); }
    const f = bakeFilterSvg(s.look, "ied_bake", Lx.outW, { w: Lx.outW, h: Lx.outH });
    if (f) {
      try { img = await bakeSvgFilter(img, f.defs, f.filter); }
      catch { throw new Error(t("เบราว์เซอร์นี้อบสีลงไฟล์ไม่ได้ ลองใช้ Chrome", "This browser can't bake colors into the file. Try Chrome.")); }
    }
    // ขยายด้วย AI (ข้อ 8): เติมสีพื้นก่อน (ขอบไม่มืด) แล้วขยายทีละชิ้น
    const upNow = Math.min(upWant, maxUpscale(img.width, img.height)) as UpscaleFactor;
    if (upNow > 1) {
      let s0 = img;
      if (fillX) { s0 = mk(img.width, img.height); const fg = s0.getContext("2d"); if (fg) { fg.fillStyle = fillX; fg.fillRect(0, 0, s0.width, s0.height); fg.drawImage(img, 0, 0); } }
      const { aiUpscale } = await import("@/lib/ai-upscale");
      img = await aiUpscale(s0, upNow as 2 | 4, (p) => msg(p.downloading != null
        ? { th: "กำลังโหลด AI ขยายรูป (2.5MB)", en: "Downloading the upscaler (2.5MB)", pct: p.downloading }
        : { th: `AI กำลังขยาย ${upNow}× · ชิ้น ${p.done}/${p.total}${p.etaSec != null && p.done < p.total ? ` · เหลือราว ${p.etaSec} วิ` : ""}`, en: `AI upscaling ${upNow}× · tile ${p.done}/${p.total}${p.etaSec != null && p.done < p.total ? ` · ~${p.etaSec}s left` : ""}`, pct: Math.round((p.done / p.total) * 100) }));
      msg(null);
    }
    const base = outSize(img.width, img.height);
    const srcC = img;
    let ow = base.w, oh = base.h;
    const encode = async (q: number, scale: number) => {
      ow = Math.max(1, Math.round(base.w * scale)); oh = Math.max(1, Math.round(base.h * scale));
      const out = mk(ow, oh), og = out.getContext("2d");
      if (!og) throw new Error("canvas");
      if (fillX) { og.fillStyle = fillX; og.fillRect(0, 0, ow, oh); }
      og.imageSmoothingQuality = "high";
      og.drawImage(srcC, 0, 0, ow, oh);
      return canvasToBlob(out, ty, q);
    };
    const q0 = outType || outWidth ? (ty === "image/webp" ? 0.9 : 0.92) : exp.quality;
    const r = await encodeUnder(encode, { quality: q0, maxBytes: !outWidth && exp.maxMB > 0 ? exp.maxMB * 1048576 : 0, lossy: ty !== "image/png" });
    if (!r.fit && warn) toast.warning(t(`ย่อไฟล์ให้ไม่เกิน ${exp.maxMB} MB ไม่ได้ · เล็กสุด ${(r.blob.size / 1048576).toFixed(1)} MB`, `Could not get under ${exp.maxMB} MB · smallest ${(r.blob.size / 1048576).toFixed(1)} MB`));
    return { blob: r.blob, w: ow, h: oh, fileName: outName(name, ty), type: ty, rotation: s.geo.turns, rect: s.aspect === "free" && !lockAspect ? s.rect : FULL_RECT };
  };
  const saveErr = (err: unknown) => toast.error(t("บันทึกรูปไม่สำเร็จ", "Couldn't save the image") + (err instanceof Error && err.message && err.message !== "toBlob" && err.message !== "canvas" ? `: ${err.message}` : ""));
  const save = async () => {
    const w = work.current;
    if (!w) return;
    setBusy(true);
    try {
      const r = await renderFile(w, st, autoColor, up, aiOn ? await makeAiFill() : null, setFillMsg, true, fileName);
      if (multi && curItem) {   // หลายรูป: บันทึกรูปนี้แล้วแต่งรูปอื่นต่อ
        await onSaveItem!(curItem, r);
        sessions.current.delete(curItem.id);
        setHist([]); setSessRev((v) => v + 1);
        toast.success(t("บันทึกรูปนี้แล้ว", "Saved this photo"));
      } else {
        await onSave?.(r);
        setHist([]);
        onClose();
      }
    } catch (err) { saveErr(err); }
    finally { setBusy(false); }
  };

  // ── แต่งหลายรูป (ข้อ 3) ──
  /** เก็บค่าของรูปที่เปิดอยู่ก่อนสลับ (รูปที่ไม่ได้แก้ = ไม่เก็บพิกเซล ประหยัดหน่วยความจำ) */
  const snapshot = () => {
    if (!multi || !curItem || !ready || !work.current) return;
    const ed = hist.length > 0 && !(sameSt(st, st0()) && !hist.some((h) => h.kind !== "st"));
    if (ed || up > 1) {
      sessions.current.set(curItem.id, { st, hist, work: work.current, orig: orig.current ?? undefined, thumb: thumb ?? undefined, auto: autoColor, cut: cut.current, up });
      if (thumb) kept.current.add(thumb);
    } else sessions.current.delete(curItem.id);
  };
  const go = (i: number) => {
    if (!multi || busy || i < 0 || i >= items!.length || i === idx) return;
    snapshot(); setIdx(i);
  };
  const togglePick = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  /** เอาค่าของต้นทางใส่รูปปลายทางตามที่ติ๊ก · ตำแหน่งเลื่อนแปลงเป็นสัดส่วนกรอบ (รูปขนาดต่างกันก็อยู่ที่เดิม) */
  const applyParts = (dst: St, from: { st: St; fw: number; fh: number }, dims: { w: number; h: number } | null): { st: St; offN?: { x: number; y: number } } => {
    let next: St = { ...dst };
    let offN: { x: number; y: number } | undefined;
    if (parts.crop) {
      const f = from.st;
      next = { ...next, aspect: f.aspect, zoom: f.zoom, rect: f.rect, geo: f.geo, hide: f.hide, ox: 0, oy: 0 };
      const n = { x: f.ox / from.fw, y: f.oy / from.fh };
      if (dims) {
        const l = editorLayout({ imgW: dims.w, imgH: dims.h, geo: next.geo, hide: next.hide, aspect: next.aspect, lockAspect, zoom: next.zoom, ox: 0, oy: 0, rect: next.rect, maxSide });
        next.ox = n.x * l.frameW; next.oy = n.y * l.frameH;
      } else offN = n;
    }
    if (parts.light || parts.color) next.look = mergeLook(dst.look, from.st.look, parts);
    return { st: next, offN };
  };
  const pasteTo = (ids: string[], from: { st: St; fw: number; fh: number }) => {
    if (!multi || !ids.length || busy) return;
    if (!parts.crop && !parts.light && !parts.color) { toast.info(t("ติ๊กอย่างน้อย 1 อย่างที่จะใช้", "Tick at least one part to apply")); return; }
    snapshot();
    const before = new Map<string, Sess | undefined>();
    let curSt: St | null = null;
    for (const id of ids) {
      if (id === curItem?.id) { curSt = applyParts(st, from, { w: imgW, h: imgH }).st; continue; }
      const prev = sessions.current.get(id);
      before.set(id, prev);
      const base: Sess = prev ?? { st: st0(), hist: [], cut: null, up: 1 };
      const r = applyParts(base.st, from, base.work ? { w: base.work.width, h: base.work.height } : null);
      sessions.current.set(id, { ...base, st: r.st, offN: parts.crop ? r.offN : base.offN, hist: [...base.hist.slice(1 - HIST_MAX), { kind: "st", st: base.st, at: Date.now() }] });
    }
    if (curSt) change(curSt);
    setSessRev((v) => v + 1);
    const n = ids.length;
    toast.undo(t(`ใช้ค่ากับ ${n} รูปแล้ว · แต่ละรูปกด Ctrl+Z ย้อนได้`, `Applied to ${n} photos · Ctrl+Z on each photo undoes it`), () => {
      before.forEach((x, id) => { if (x) sessions.current.set(id, x); else sessions.current.delete(id); });
      if (curSt) undo();
      setSessRev((v) => v + 1);
    }, { label: t("ย้อนกลับ", "Undo") });
  };
  const copyNow = () => {
    clip.current = { st, fw: L.frameW, fh: L.frameH };
    toast.success(t("คัดลอกค่าแต่งแล้ว · Ctrl+Shift+V วางให้รูปที่เลือก", "Settings copied · Ctrl+Shift+V pastes to selected photos"));
  };
  const pasteClip = () => {
    if (!clip.current) { toast.info(t("ยังไม่ได้คัดลอกค่า (Ctrl+Shift+C ที่รูปต้นแบบก่อน)", "Nothing copied yet (press Ctrl+Shift+C on the source photo first)")); return; }
    pasteTo(picked.size ? [...picked] : curItem ? [curItem.id] : [], clip.current);
  };
  /** ข้อเสนอ 5: ลบพื้นทุกรูปที่ติ๊กด้วย AI (ทีละรูป · ย้อนได้ทีละรูป) */
  const cutAll = async () => {
    if (!multi || busy) return;
    const list = items!.filter((it) => picked.has(it.id));
    if (!list.length) return;
    snapshot(); setBusy(true);
    let ok = 0;
    try {
      const { productMask } = await import("@/lib/remove-bg");
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        let x: Sess = sessions.current.get(it.id) ?? { st: st0(), hist: [], cut: null, up: 1 };
        if (!x.work) {
          const r = await loadWork(it.src);
          const tu = URL.createObjectURL(r.thumbBlob);
          kept.current.add(tu);
          x = { ...x, work: r.work, orig: r.orig, thumb: tu, auto: r.auto, st: resolveOff(x, r.work.width, r.work.height), offN: undefined };
        }
        const w = x.work!, W = w.width, H = w.height, g = w.getContext("2d", { willReadFrequently: true });
        if (!g) continue;
        const base: CutBase = x.cut?.base ?? { px: new Uint8ClampedArray(g.getImageData(0, 0, W, H).data) };
        const sc0 = mk(W, H);
        sc0.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(base.px), W, H), 0, 0);
        const raw = await productMask(sc0, W, H, (p) => setFillMsg({
          th: `AI ลบพื้น รูป ${i + 1}/${list.length}${p.stage === "download" ? " · กำลังโหลด AI (ครั้งแรก 179MB)" : ""}`,
          en: `Removing background ${i + 1}/${list.length}${p.stage === "download" ? " · downloading AI (first time, 179MB)" : ""}`,
          pct: p.stage === "download" ? p.pct : Math.round((i / list.length) * 100),
        }));
        const next: CutState = { raw, shrink: x.cut?.shrink ?? 2, feather: x.cut?.feather ?? 1 };
        const m = refineMask(raw, W, H, next.shrink, next.feather), px = new Uint8ClampedArray(base.px);
        for (let j = 0; j < m.length; j++) px[j * 4 + 3] = (px[j * 4 + 3] * m[j]) / 255;
        g.putImageData(new ImageData(px, W, H), 0, 0);
        const prev = x.cut && x.cut.base === base ? { raw: x.cut.raw, shrink: x.cut.shrink, feather: x.cut.feather } : null;
        sessions.current.set(it.id, { ...x, cut: { base, ...next }, hist: [...x.hist.slice(1 - HIST_MAX), { kind: "cut", base, prev, at: Date.now() }] });
        ok++;
      }
      if (fillPref === "auto" || fillPref === "ai") setFillPref(canClear ? "none" : "#ffffff");
      toast.success(t(`ลบพื้นแล้ว ${ok} รูป · แต่ละรูปกด Ctrl+Z ย้อนได้`, `Background removed on ${ok} photos · Ctrl+Z on each photo undoes it`));
    } catch {
      toast.error(t(`AI ลบพื้นไม่สำเร็จ (ทำได้ ${ok} รูป) ลองใหม่`, `Background removal failed (${ok} done). Try again.`));
    } finally { setBusy(false); setFillMsg(null); setSessRev((v) => v + 1); setLoadRev((v) => v + 1); }
  };
  /** ข้อเสนอ 2: บันทึกทุกรูปที่แก้ เป็นงานเบื้องหลัง (ปิดหน้าต่างได้) · ผู้เรียกเก็บต้นฉบับเป็นเวอร์ชัน = ย้อนได้ทีละรูป */
  const saveAll = () => {
    if (!multi || busy) return;
    snapshot();
    const list = items!.flatMap((it) => { const x = sessions.current.get(it.id); return x && sessDirty(x) ? [{ it, x }] : []; });
    if (!list.length) return;
    const n = list.length, useAi = aiOn;
    void runBgJob(t(`บันทึกรูปที่แต่ง ${n} รูป`, `Saving ${n} edited photos`), async () => {
      const fails: string[] = [];
      for (const { it, x } of list) {
        try {
          let w = x.work, stX = x.st, auto = x.auto ?? "#ffffff";
          if (!w) { const r = await loadWork(it.src); w = r.work; auto = r.auto; stX = resolveOff(x, w.width, w.height); }
          const r = await renderFile(w, stX, auto, x.up, useAi ? "make" : null, () => undefined, false, it.fileName ?? "photo.jpg");
          await onSaveItem!(it, r);
        } catch { fails.push(it.fileName ?? it.id); }
      }
      if (fails.length) throw new Error(fails.join(", "));
      return n;
    }, {
      hint: t("ปิดหน้าต่างได้ ระบบบันทึกต่อเอง", "You can close this — saving continues"),
      onDone: () => ({ detail: t(`บันทึกครบ ${n} รูป`, `Saved ${n} photos`) }),
      onError: (e) => toast.error(t(`บางรูปบันทึกไม่สำเร็จ: ${e.message}`, `Some photos didn't save: ${e.message}`)),
    });
    sessions.current.clear(); setHist([]);
    onClose();
  };

  const dirty = hist.length > 0 && !(sameSt(st, st0()) && !hist.some((h) => h.kind !== "st"));   // ลบพื้น/ยางลบ/โคลน = แก้แล้วเสมอ
  const sessDirty = (x: Sess) => x.hist.length > 0 && !(sameSt(x.st, st0()) && !x.hist.some((h) => h.kind !== "st"));
  const isDirtyId = (id: string) => (id === curItem?.id ? dirty : !!sessions.current.get(id) && sessDirty(sessions.current.get(id)!));
  const pendingN = multi ? items!.filter((it) => isDirtyId(it.id)).length : 0;
  const nOther = [...picked].filter((id) => id !== curItem?.id).length;
  const upF = Math.min(up, maxUpscale(L.outW, L.outH)) as UpscaleFactor;
  const canSave = dirty || exportOn || upF > 1;
  const zoomPct = Math.round(st.zoom * 100);
  const seg = (on: boolean) => `h-8 px-2.5 rounded-lg border text-[12.5px] ${on ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const btn = "inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-600 hover:bg-slate-50 disabled:opacity-40";
  const hint = "text-[11.5px] leading-relaxed text-slate-500";
  const sw = (c: string, on: boolean, label: string, onClick: () => void, bg?: string) => (
    <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={on}
      className={`h-7 w-7 rounded-full border border-slate-300 ${on ? "ring-2 ring-violet-500 ring-offset-1" : ""}`} style={{ background: bg ?? c }} />
  );
  const checker = { backgroundImage: "linear-gradient(45deg,#e2e8f0 25%,transparent 25%,transparent 75%,#e2e8f0 75%),linear-gradient(45deg,#e2e8f0 25%,transparent 25%,transparent 75%,#e2e8f0 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" };
  const aspects = ASPECT_KEYS.map((k) => {
    if (k === "free") return { key: k, th: "อิสระ", en: "Free" };
    const a = ASPECTS.find((x) => x.key === k)!;
    return { key: k, th: a.th, en: a.en };
  });

  // ── แถบเครื่องมือซ้าย (ของกลาง BoardToolbox) ──
  const T = (key: Tool, icon: string, th: string, en: string, hotkey?: string) => ({ key, icon, label: t(th, en), hotkey, active: tool === key, onClick: () => setTool(key) });
  const groups: BoardToolGroup[] = simple ? [
    { key: "frame", label: t("ครอป / หมุน", "Crop / rotate"), tools: [T("crop", "i:crop", "ครอป", "Crop", "C"), T("rotate", "i:ve-rotate-right", "หมุน", "Rotate", "R")] },
    { key: "view", label: t("ดูรูป", "View"), tools: [T("hand", "i:hand-stop", "มือ เลื่อนรูป", "Hand", "H"), T("zoom", "i:zoom-in", "ซูม", "Zoom", "Z")] },
  ] : [
    { key: "view", label: t("ดูรูป", "View"), tools: [T("hand", "i:hand-stop", "มือ เลื่อนรูป", "Hand", "H"), T("zoom", "i:zoom-in", "ซูม", "Zoom", "Z")] },
    { key: "frame", label: t("ครอป / แปลงรูป", "Crop / transform"), tools: [T("crop", "i:crop", "ครอป", "Crop", "C"), T("rotate", "i:ve-rotate-right", "หมุน / ตั้งตรง", "Rotate / straighten", "R")] },
    { key: "bg", label: t("พื้นหลัง", "Background"), tools: [T("bg", "i:scissors", "ลบพื้นหลัง", "Remove background")] },
    { key: "erase", label: t("ยางลบ", "Eraser"), tools: [
      T("brush", "i:eraser", "แปรงยางลบ", "Eraser brush", "B"),
      T("clone", "i:copy", "แปรงโคลน (Alt+คลิก = จุดต้นแบบ)", "Clone brush (Alt+click = source)", "S"),
      T("rect", "i:marquee-2", "เลือกสี่เหลี่ยม", "Rectangle select", "M"),
      T("lasso", "i:lasso", "บ่วงบาศ", "Lasso", "L"),
      T("wand", "i:wand", "ไม้กายสิทธิ์", "Magic wand", "W"),
    ] },
    { key: "color", label: t("สี", "Colour"), tools: [T("color", "i:adjustments", "แต่งสี / แสง", "Colour / light"), T("pick", "i:color-picker", "ดูดสีเติมขอบ", "Pick fill colour", "I")] },
  ];
  const shortcuts = [
    { keys: t("หมุนลูกกลิ้ง", "Mouse wheel"), label: t("ซูมตรงจุดที่ชี้", "Zoom at the pointer") },
    { keys: t("กดลูกกลิ้งค้าง / Space ค้าง + ลาก", "Middle-drag / hold Space + drag"), label: t("เลื่อนรูป", "Pan") },
    { keys: "Ctrl+0", label: t("พอดีจอ", "Fit to screen") },
    { keys: "Ctrl+Z", label: t("ย้อน", "Undo") },
    ...(simple ? [] : [
      { keys: "[  ]", label: t("ย่อ / ขยายแปรง", "Smaller / larger brush") },
      { keys: t("Shift / Alt + ลาก", "Shift / Alt + drag"), label: t("เพิ่ม / ลบออกจากที่เลือก", "Add to / subtract from selection") },
      { keys: "Delete", label: t("ลบที่เลือก + เติม", "Erase selection + fill") },
      { keys: "Ctrl+D · Ctrl+Shift+I", label: t("ยกเลิกเลือก · กลับด้านที่เลือก", "Deselect · invert selection") },
      ...(multi ? [{ keys: "← →", label: t("สลับรูปในชุด", "Switch photos in the set") }, { keys: "Ctrl+Shift+C · V", label: t("คัดลอกค่า · วางให้รูปที่เลือก", "Copy settings · paste to selected") }] : []),
    ]),
  ];

  // ── แผงขวา (ตามเครื่องมือ) ──
  const fillPicker = !simple && (
    <div>
      <div className="mb-1.5 text-slate-500">{t("สีเติมส่วนที่เกินรูป", "Fill beyond edges")}</div>
      <div className="flex items-center gap-2">
        {sw(autoColor, fillPref === "auto" || (fillPref === "none" && !canClear), t("อัตโนมัติ (สีพื้นจากขอบรูป)", "Auto (from image edge)"), () => setFillPref("auto"))}
        {sw("#ffffff", fillPref === "#ffffff", t("ขาว", "White"), () => setFillPref("#ffffff"))}
        <label className={`relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border border-slate-300 ${/^#/.test(fillPref) && fillPref !== "#ffffff" ? "ring-2 ring-violet-500 ring-offset-1" : ""}`} title={t("เลือกสีเอง", "Pick a color")}
          style={{ background: /^#/.test(fillPref) && fillPref !== "#ffffff" ? fillPref : "conic-gradient(#f87171,#facc15,#4ade80,#60a5fa,#c084fc,#f87171)" }}>
          <input type="color" value={/^#/.test(fillPref) ? fillPref : autoColor} onChange={(e) => setFillPref(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t("เลือกสีเอง", "Pick a color")} />
        </label>
        {lamaAvailable() && !lockAspect && (
          <button type="button" onClick={() => setFillPref("ai")} title={t("AI ต่อพื้น (LaMa ในเครื่อง · ฟรี)", "AI extend (LaMa on this device · free)")} aria-label={t("AI ต่อพื้น", "AI extend")} aria-pressed={fillPref === "ai"}
            className={`inline-flex h-7 items-center gap-0.5 rounded-full border border-slate-300 px-2 text-[11px] ${fillPref === "ai" ? "bg-violet-600 text-white ring-2 ring-violet-500 ring-offset-1" : "bg-white text-violet-700"}`}><Icon value="i:sparkles" />AI</button>
        )}
        {canClear && sw("", fillPref === "none", t("ใส (ไม่เติม)", "Transparent"), () => setFillPref("none"), "repeating-conic-gradient(#cbd5e1 0 25%,#fff 0 50%) 0 0/10px 10px")}
        <button type="button" onClick={() => setTool("pick")} className={`${btn} h-7 w-7 px-0`} title={t("ดูดสีจากรูป (I)", "Pick from image (I)")} aria-label={t("ดูดสีจากรูป", "Pick from image")}><Icon value="i:color-picker" /></button>
      </div>
      <div className="mt-1 text-[11.5px] text-slate-400">{t("วงแรก = ดูดสีพื้นจากขอบรูปให้เอง", "First = matched from the image edge")}</div>
      {aiOn && (
        <div className="mt-2 rounded-lg bg-violet-50 p-2 text-[11.5px] leading-relaxed text-violet-800">
          {t("AI วาดพื้นต่อในส่วนที่เกินรูป (ทำในเครื่อง ~10-15 วิ) · ไม่กดดูก่อน = ทำตอนบันทึก", "AI paints the background beyond the edges (on this device, ~10-15 s) · if you don't preview, it runs on save")}
          {aiFill.current?.key !== `${lk}#${rev}` && <button type="button" onClick={() => void previewAiFill()} disabled={busy} className={`${btn} mt-1.5 w-full`}><Icon value="i:sparkles" />{t("ดูผล AI ต่อพื้น", "Preview AI extend")}</button>}
        </div>
      )}
    </div>
  );

  const cropPanel = (
    <>
      {!lockAspect && !simple && (
        <div>
          <div className="mb-1 text-slate-500">{t("สัดส่วน", "Ratio")}</div>
          <div className="flex flex-wrap gap-1.5">
            {aspects.map((a) => <button key={a.key} type="button" onClick={() => { change({ aspect: a.key, ox: 0, oy: 0, rect: FULL_RECT }); if (usePref) setAspectPref(a.key); }} className={seg(st.aspect === a.key)}>{t(a.th, a.en)}</button>)}
          </div>
        </div>
      )}
      {st.aspect === "free" && !lockAspect ? (
        <div>
          <p className={hint}>{t("ลากในกรอบ = ย้าย · ลากมุม/ขอบ = ย่อขยาย · ลากที่ว่าง = วาดกรอบใหม่ · ส่วนมืดจะถูกตัดทิ้ง", "Drag inside = move · corners/edges = resize · empty area = new frame · dark parts are cut")}</p>
          <button type="button" onClick={() => change({ rect: FULL_RECT })} className={`${btn} mt-2`}><Icon value="i:maximize" />{t("ทั้งรูป", "Whole image")}</button>
        </div>
      ) : (<>
        <div>
          <div className="mb-1 flex items-center justify-between text-slate-500"><span>{t("ซูมกรอบครอป", "Crop zoom")}</span>
            <button type="button" onClick={() => change({ zoom: 1 })} className="text-[11.5px] text-violet-600 hover:underline">{zoomPct === 100 ? t("พอดีรูป", "Fit") : `${zoomPct}% · ${t("พอดีรูป", "fit")}`}</button></div>
          <RangeInput min={Math.round(ZMIN * 100)} max={Math.round(ZMAX * 100)} value={zoomPct} unit="%" ariaLabel={t("ซูมกรอบครอป", "Crop zoom")} onChange={(v) => change({ zoom: v / 100 }, "zoom")} />
          <div className="text-[11.5px] text-slate-400">{zoomPct < 100 ? t("ขอบเกินรูป → เติมสี", "Beyond edges → filled") : zoomPct > 100 ? t("ครอปเข้า", "Cropping in") : t("เห็นทั้งรูป", "Whole image")} · {t("ลากรูปเพื่อขยับ", "drag to move")}</div>
        </div>
        <div>
          <div className="mb-1 text-slate-500">{t("ขยับรูป", "Move")}</div>
          <div className="flex flex-wrap gap-1">
            {([["←", -1, 0, t("ซ้าย", "Left")], ["→", 1, 0, t("ขวา", "Right")], ["↑", 0, -1, t("ขึ้น", "Up")], ["↓", 0, 1, t("ลง", "Down")]] as const).map(([ch, dx, dy, lb]) => (
              <button key={ch} type="button" onClick={() => nudge(dx, dy)} aria-label={lb} title={lb} className={`${btn} w-8 px-0`}>{ch}</button>
            ))}
            <button type="button" onClick={centerProduct} className={btn}><Icon value="i:target" />{t("จัดกลาง", "Center")}</button>
          </div>
        </div>
      </>)}
      {fillPicker}
    </>
  );

  const rotatePanel = (
    <>
      {!simple && (<>
        <div>
          <div className="mb-1 text-slate-500">{t("หมุนองศา", "Rotate")}</div>
          <RangeInput min={-ANGLE_MAX} max={ANGLE_MAX} step={0.1} value={st.geo.angle} unit="°" defaultValue={0} ariaLabel={t("หมุนองศา", "Rotate")} onChange={(v) => changeGeo({ angle: clampAngle(v) }, "angle")} />
        </div>
        <p className={`${hint} rounded-lg bg-amber-50 px-2 py-1.5 text-amber-800`}><Icon value="i:line" /> {t("ตั้งตรง: ลากเส้นบนรูปตามขอบที่ควรตรง ระบบหมุนให้เอง", "Straighten: drag a line along an edge that should be straight")}</p>
      </>)}
      <div>
        <div className="mb-1 text-slate-500">{simple ? t("หมุน", "Rotate") : t("หมุน / กลับด้าน", "Rotate / flip")}</div>
        <div className="flex flex-wrap gap-1">
          <button type="button" onClick={() => turn(-1)} className={btn} title={t("หมุนซ้าย 90°", "Rotate left 90°")}><Icon value="i:ve-rotate-left" />90°</button>
          <button type="button" onClick={() => turn(1)} className={btn} title={t("หมุนขวา 90°", "Rotate right 90°")}><Icon value="i:ve-rotate-right" />90°</button>
          {!simple && <>
            <button type="button" onClick={() => changeGeo({ flipX: !st.geo.flipX })} className={`${btn} ${st.geo.flipX ? "border-violet-400 text-violet-700" : ""}`}><Icon value="i:arrows-horizontal" />{t("ซ้าย-ขวา", "Horizontal")}</button>
            <button type="button" onClick={() => changeGeo({ flipY: !st.geo.flipY })} className={`${btn} ${st.geo.flipY ? "border-violet-400 text-violet-700" : ""}`}><Icon value="i:arrows-vertical" />{t("บน-ล่าง", "Vertical")}</button>
          </>}
        </div>
      </div>
      {!simple && (<>
        <div>
          <div className="mb-1 text-slate-500">{t("ยืดกว้าง", "Stretch width")}</div>
          <RangeInput min={STRETCH_MIN * 100} max={STRETCH_MAX * 100} value={Math.round(st.geo.sx * 100)} unit="%" defaultValue={100} ariaLabel={t("ยืดกว้าง", "Stretch width")} onChange={(v) => changeGeo({ sx: v / 100 }, "sx")} />
        </div>
        <div>
          <div className="mb-1 text-slate-500">{t("ยืดสูง", "Stretch height")}</div>
          <RangeInput min={STRETCH_MIN * 100} max={STRETCH_MAX * 100} value={Math.round(st.geo.sy * 100)} unit="%" defaultValue={100} ariaLabel={t("ยืดสูง", "Stretch height")} onChange={(v) => changeGeo({ sy: v / 100 }, "sy")} />
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-slate-600">
          <input type="checkbox" checked={st.hide} onChange={(e) => change({ hide: e.target.checked })} className="accent-violet-600" />
          {t("ครอปมุมที่หมุนออก (ไม่เห็นขอบเอียง)", "Crop rotated corners")}
        </label>
        <button type="button" onClick={() => changeGeo(GEO0)} disabled={isGeo0(st.geo)} className={btn}><Icon value="i:refresh" />{t("คืนค่าแปลงรูป", "Reset transform")}</button>
      </>)}
    </>
  );

  const fillMethodsPanel = (
    <div>
      <div className="mb-1 text-slate-500">{t("วิธีเติม", "Fill method")}</div>
      <div className="flex flex-col gap-1.5">
        {methods.map((m) => {
          const ok = m.available ? m.available() : true;
          return (
            <label key={m.key} className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 ${fillKey === m.key ? "border-violet-400 bg-violet-50" : "border-slate-200"} ${ok ? "cursor-pointer" : "opacity-50"}`}>
              <input type="radio" name="ied-fill" checked={fillKey === m.key} disabled={!ok} onChange={() => setFillKey(m.key)} className="mt-0.5 accent-violet-600" />
              <span><span className="block text-[12.5px] text-slate-700">{t(m.th, m.en)}</span><span className="block text-[11px] text-slate-400">{t(m.hintTh, m.hintEn)}</span></span>
            </label>
          );
        })}
      </div>
    </div>
  );

  const brushPanel = (
    <>
      <div>
        <div className="mb-1 text-slate-500">{t("ขนาดแปรง (px ของรูป) · [ ]", "Brush size (image px) · [ ]")}</div>
        <RangeInput min={2} max={BRUSH_MAX} value={brush} unit="px" ariaLabel={t("ขนาดแปรง", "Brush size")} onChange={(v) => setBrush(v)} />
        <p className={`mt-1 ${hint}`}>{t("ระบายทับเชือก/รอยที่ไม่เอา ปล่อยมือแล้วระบบเติมให้ · ซูมเข้าเพื่อลบละเอียด (วงแปรงโตตามซูม)", "Paint over what you don't want. It's filled on release · zoom in for detail (the ring follows the zoom)")}</p>
      </div>
      {fillMethodsPanel}
    </>
  );

  const cutOn = !!cut.current;
  const bgPanel = (
    <>
      {onnxAvailable() ? (
        <div>
          <button type="button" onClick={() => void runCut()} disabled={busy} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-50">
            <Icon value="i:sparkles" />{cutOn ? t("ให้ AI ลบพื้นใหม่", "Run AI again") : t("ลบพื้นอัตโนมัติ (AI)", "Remove background (AI)")}
          </button>
          <p className={`mt-1 ${hint}`}>{t("ฟรี · ทำในเครื่อง รูปไม่ออกไปไหน · ครั้งแรกโหลด AI 179MB · ราว 5-15 วิ", "Free · runs on this device, the photo stays here · first time downloads 179MB · about 5-15 s")}</p>
        </div>
      ) : <p className={hint}>{t("เครื่องนี้ใช้ AI ลบพื้นไม่ได้ (หน่วยความจำน้อย) — ใช้แปรง \"ลบออก\" ด้านล่าง หรือไม้กายสิทธิ์แทน", "This device can't run the AI (low memory) — use the Erase brush below or the magic wand")}</p>}
      <div>
        <div className="mb-1 text-slate-500">{t("พื้นหลัง", "Background")}</div>
        <div className="flex flex-wrap items-center gap-1.5">
          {canClear && <button type="button" onClick={() => setFillPref("none")} className={seg(fillPref === "none")}>{t("ใส", "Transparent")}</button>}
          {!canClear && !outType && <button type="button" onClick={() => { setExp({ ...exp, preset: "custom", type: "image/png" }); setFillPref("none"); }} className={seg(false)} title={t("เปลี่ยนไฟล์เป็น PNG เพื่อให้พื้นใสได้", "Switch the file to PNG so it can be transparent")}>{t("ใส (PNG)", "Transparent (PNG)")}</button>}
          <button type="button" onClick={() => setFillPref("#ffffff")} className={seg(fillPref === "#ffffff")}>{t("ขาว", "White")}</button>
          <label className={`${seg(fillPref.startsWith("#") && fillPref !== "#ffffff")} inline-flex cursor-pointer items-center gap-1.5`}>
            <span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: fillPref.startsWith("#") ? fillPref : "#e2e8f0" }} />{t("สีอื่น", "Colour")}
            <input type="color" className="sr-only" value={fillPref.startsWith("#") ? fillPref : "#ffffff"} onChange={(e) => setFillPref(e.target.value)} aria-label={t("สีพื้นหลัง", "Background colour")} />
          </label>
        </div>
      </div>
      {cutOn && (
        <div className="space-y-2">
          <RangeInput label={t("ตัดขอบที่จาง (ลบเงา/ขอบพื้นติด)", "Tighten edge (remove halo)")} min={0} max={10} value={cut.current?.shrink ?? 0} onChange={(v) => cutRefine({ shrink: v })} />
          <RangeInput label={t("ขอบนุ่ม", "Soft edge")} min={0} max={10} unit="px" value={cut.current?.feather ?? 0} onChange={(v) => cutRefine({ feather: v })} />
        </div>
      )}
      <div>
        <div className="mb-1 text-slate-500">{t("แปรงแก้ · [ ]", "Fix brush · [ ]")}</div>
        <div className="mb-1.5 flex gap-1.5">
          <button type="button" onClick={() => setCutBrush("keep")} className={seg(cutBrush === "keep")}>{t("เก็บไว้", "Keep")}</button>
          <button type="button" onClick={() => setCutBrush("erase")} className={seg(cutBrush === "erase")}>{t("ลบออก", "Erase")}</button>
        </div>
        <RangeInput min={2} max={BRUSH_MAX} value={brush} unit="px" ariaLabel={t("ขนาดแปรง", "Brush size")} onChange={(v) => setBrush(v)} />
        <p className={`mt-1 ${hint}`}>{t("ระบายตรงที่ AI ตัดพลาด: \"เก็บไว้\" = เอากลับมา · \"ลบออก\" = ทำให้ใส · ย้อนได้ Ctrl+Z", "Paint where the AI got it wrong: Keep = bring back · Erase = make clear · Ctrl+Z to undo")}</p>
      </div>
    </>
  );

  const clonePanel = (
    <>
      <div>
        <div className="mb-1 text-slate-500">{t("ขนาดแปรง (px ของรูป) · [ ]", "Brush size (image px) · [ ]")}</div>
        <RangeInput min={2} max={BRUSH_MAX} value={brush} unit="px" ariaLabel={t("ขนาดแปรง", "Brush size")} onChange={(v) => setBrush(v)} />
      </div>
      <div>
        <div className="mb-1 text-slate-500">{t("แบบ", "Mode")}</div>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setCloneMode("blend")} className={seg(cloneMode === "blend")}>{t("กลมกลืน", "Blend")}</button>
          <button type="button" onClick={() => setCloneMode("copy")} className={seg(cloneMode === "copy")}>{t("คัดลอกตรง", "Copy")}</button>
        </div>
        <p className={`mt-1 ${hint}`}>{cloneMode === "blend" ? t("เอาลายจากจุดต้นแบบ แต่ปรับสี/แสงให้เข้ากับรอบ ๆ — เหมาะลบรอย/ฝุ่น", "Takes texture from the source but matches the surrounding colour — good for spots and dust") : t("คัดลอกจากจุดต้นแบบตรง ๆ — เหมาะทำซ้ำลาย/ของ", "Copies the source as is — good for repeating a pattern or object")}</p>
      </div>
      <div className="rounded-lg bg-pink-50 p-2 text-[11.5px] leading-relaxed text-pink-800">
        {cloneSrc ? t("ตั้งจุดต้นแบบแล้ว (วงสีชมพู) · ระบายที่จะแก้ · Alt+คลิกใหม่ = เปลี่ยนจุด", "Source set (pink ring) · paint where to fix · Alt+click again to change") : t("1) กด Alt ค้าง แล้วคลิกจุดที่จะคัดลอก  2) ระบายตรงที่จะแก้", "1) Hold Alt and click where to copy from  2) Paint over what to fix")}
      </div>
      <button type="button" onClick={() => setCloneArm((v) => !v)} className={`${btn} ${cloneArm ? "border-pink-400 bg-pink-50 text-pink-700" : ""}`}><Icon value="i:target" />{cloneArm ? t("แตะรูปเพื่อตั้งจุด…", "Tap the image…") : t("ตั้งจุดต้นแบบ", "Set source")}</button>
    </>
  );

  const selPanel = (
    <>
      <p className={hint}>
        {tool === "rect" ? t("ลากกรอบบนรูป", "Drag a box on the image") : tool === "lasso" ? t("ลากวาดรอบส่วนที่จะลบ", "Draw around what to erase") : t("คลิกสีที่จะเลือก", "Click a colour to select it")}
        {" · "}{t("Shift = เพิ่ม · Alt = ลบออก", "Shift = add · Alt = subtract")}
      </p>
      {tool === "wand" && <>
        <RangeInput label={t("ความใกล้ของสี", "Tolerance")} value={wandTol} min={0} max={128} onChange={setWandTol} />
        <label className="flex items-center gap-1.5 text-[12.5px] text-slate-600"><input type="checkbox" className="accent-violet-600" checked={wandAll} onChange={(e) => setWandAll(e.target.checked)} /> {t("ทั้งรูป (ไม่ต้องติดกัน)", "Whole image (not just touching)")}</label>
      </>}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={() => void eraseSel()} disabled={!sel || busy} className="inline-flex h-8 items-center justify-center gap-1 rounded-lg bg-violet-600 px-2.5 text-[12.5px] font-medium text-white hover:bg-violet-700 disabled:opacity-40"><Icon value="i:eraser" />{t("ลบที่เลือก + เติม", "Erase + fill")} <span className="opacity-70">Del</span></button>
        <button type="button" onClick={() => setSel(null)} disabled={!sel} className={btn}>{t("ยกเลิกเลือก", "Deselect")}</button>
        <button type="button" onClick={() => sel && setSel({ ...sel, data: invertSel(sel.data) })} disabled={!sel} className={btn}>{t("กลับด้าน", "Invert")}</button>
      </div>
      {fillMethodsPanel}
      <button type="button" onClick={() => void openMaskTool()} disabled={busy} className={`${btn} w-full`}><Icon value="i:vector-bezier" />{t("ปากกา / ขอบนุ่ม (เครื่องมือละเอียด)…", "Pen / soft edges (advanced)…")}</button>
    </>
  );

  const toolInfo: Record<Tool, { th: string; en: string }> = {
    hand: { th: "มือ · ลากเพื่อเลื่อนรูป", en: "Hand · drag to pan" },
    zoom: { th: "ซูม · คลิก = เข้า · Alt+คลิก = ออก", en: "Zoom · click = in · Alt+click = out" },
    crop: { th: "ครอป", en: "Crop" },
    rotate: { th: simple ? "หมุน" : "หมุน / ตั้งตรง", en: simple ? "Rotate" : "Rotate / straighten" },
    brush: { th: "แปรงยางลบ", en: "Eraser brush" },
    clone: { th: "แปรงโคลน · Alt+คลิก = จุดต้นแบบ", en: "Clone brush · Alt+click = source" },
    bg: { th: "ลบพื้นหลัง", en: "Remove background" },
    rect: { th: "เลือกสี่เหลี่ยม", en: "Rectangle select" },
    lasso: { th: "บ่วงบาศ", en: "Lasso" },
    wand: { th: "ไม้กายสิทธิ์", en: "Magic wand" },
    color: { th: "แต่งสี / แสง", en: "Colour / light" },
    pick: { th: "ดูดสีเติมขอบ · คลิกบนรูป", en: "Pick fill colour · click the image" },
  };
  const viewPanel = (
    <ul className={`${hint} list-disc space-y-1 pl-4`}>
      <li>{t("หมุนลูกกลิ้ง = ซูมตรงจุดที่ชี้", "Mouse wheel = zoom at the pointer")}</li>
      <li>{t("กดลูกกลิ้งค้างแล้วลาก หรือ Space ค้าง = เลื่อนรูป (ใช้ได้ทุกเครื่องมือ)", "Middle-drag or hold Space = pan (works with any tool)")}</li>
      <li>{t("มือถือ: ถ่าง 2 นิ้ว = ซูม · ลาก 2 นิ้ว = เลื่อน", "Phone: pinch = zoom · 2-finger drag = pan")}</li>
      <li>{t("เลือกเครื่องมือทางซ้าย (กด ? ดูปุ่มลัด)", "Pick a tool on the left (press ? for shortcuts)")}</li>
    </ul>
  );
  const panel = tool === "crop" ? cropPanel
    : tool === "rotate" ? rotatePanel
    : tool === "brush" ? brushPanel
    : tool === "clone" ? clonePanel
    : tool === "bg" ? bgPanel
    : SEL_TOOLS.includes(tool) ? selPanel
    : tool === "color" ? (
      <PhotoFxPanel value={st.look} prefScope="image-editor" targetId={src}
        preview={{ src: thumb, wMm: 100, hMm: (100 * imgH) / imgW }}
        onChange={(look, key) => change({ look }, key ? `look:${key}` : undefined)}
        onUndo={undo} canUndo={hist.length > 0} onCompare={setCompare}
        pieceMask={{ thumb: (s) => (isDataMask(s) ? s : null), onEdit: (pc) => { void openFxMask(pc); } }} />
    )
    : tool === "pick" ? <>{fillPicker}</>
    : viewPanel;

  // ── แผง "ใช้ค่ากับที่เลือก" (แต่งหลายรูป) ──
  const copyPanel = multi ? (
    <div className="w-72 space-y-2 p-1 text-[12.5px]">
      <div className="font-medium text-slate-700">{t(`ใช้ค่ารูปนี้กับรูปที่เลือก (${nOther})`, `Apply this photo's settings to selected (${nOther})`)}</div>
      {(["crop", "light", "color"] as const).map((k) => (
        <label key={k} className="flex items-center gap-2">
          <input type="checkbox" checked={parts[k]} onChange={(e) => setParts({ ...parts, [k]: e.target.checked })} />
          {k === "crop" ? t("ครอป / สัดส่วน / หมุน", "Crop / aspect / rotate") : k === "light" ? t("แสง (สว่าง · คอนทราสต์ · เส้นโค้ง)", "Light (brightness · contrast · curves)") : t("สี / ฟิลเตอร์ / ชิ้นปรับ", "Colour / filters / adjustment layers")}
        </label>
      ))}
      <p className={hint}>{t("ยางลบ · โคลน · ลบพื้น ไม่คัดลอก (เป็นของแต่ละรูป)", "Eraser, clone and background removal aren't copied (they belong to each photo)")}</p>
      <button type="button" disabled={!nOther || busy} onClick={() => pasteTo([...picked].filter((id) => id !== curItem?.id), { st, fw: L.frameW, fh: L.frameH })}
        className="h-8 w-full rounded-lg bg-violet-600 text-[12.5px] font-medium text-white hover:bg-violet-700 disabled:opacity-40">{t(`วางค่าให้ ${nOther} รูป`, `Apply to ${nOther} photos`)}</button>
      <div className="flex gap-1.5">
        <button type="button" onClick={() => setPicked(new Set(items!.map((it) => it.id)))} className={btn}>{t("เลือกทั้งหมด", "Select all")}</button>
        <button type="button" onClick={() => setPicked(new Set())} disabled={!picked.size} className={btn}>{t("ล้างที่เลือก", "Clear")}</button>
      </div>
      {onnxAvailable() && <>
        <button type="button" disabled={!picked.size || busy} onClick={() => void cutAll()} className={`${btn} w-full`}><Icon value="i:scissors" /> {t(`ลบพื้นทุกรูปที่เลือก (${picked.size}) ด้วย AI`, `Remove background on ${picked.size} selected (AI)`)}</button>
        <p className={hint}>{t("ฟรี ทำในเครื่อง ราว 5-10 วิ/รูป · ย้อนได้ทีละรูป", "Free, runs on this device, ~5-10 s per photo · undo per photo")}</p>
      </>}
      <p className={hint}>{t("คีย์ลัด: Ctrl+Shift+C คัดลอกค่ารูปนี้ · Ctrl+Shift+V วางให้รูปที่เลือก (ไม่ได้เลือก = รูปนี้)", "Shortcuts: Ctrl+Shift+C copies this photo's settings · Ctrl+Shift+V pastes to selected (none selected = this photo)")}</p>
    </div>
  ) : null;
  const cursorCls = tool === "brush" || tool === "clone" || tool === "bg" ? "cursor-none" : tool === "rotate" && !simple ? "cursor-crosshair" : SEL_TOOLS.includes(tool) || tool === "pick" ? "cursor-crosshair" : tool === "zoom" ? "cursor-zoom-in" : canPan ? "cursor-grab" : "";
  // ── ไฟล์ที่ได้ (ข้อ 2): ชุดสำเร็จรูป · ด้านยาว · ชนิดไฟล์ · คุณภาพ · ไม่เกิน MB ──
  const outPx = outSize(L.outW * upF, L.outH * upF);
  const typeLabel = type === "image/png" ? "PNG" : type === "image/webp" ? "WebP" : "JPG";
  const pickPreset = (k: ExportCfg["preset"]) => {
    const p = EXPORT_PRESETS.find((x) => x.key === k);
    if (!p) { setExp({ ...exp, preset: "custom" }); return; }
    setExp({ preset: p.key, width: p.long, type: p.type, quality: p.quality, maxMB: p.maxMB });
    if (p.square && !lockAspect && !simple && st.aspect !== "1:1") change({ aspect: "1:1", ox: 0, oy: 0, rect: FULL_RECT });
  };
  const exportPanel = (
    <div className="flex w-72 flex-col gap-3 p-3 text-[12.5px] text-slate-600">
      {outWidth ? (
        <p className={hint}>{t(`หน้านี้กำหนดขนาดไว้ ${outPx.w}×${outPx.h} px`, `This page sets the size: ${outPx.w}×${outPx.h} px`)}</p>
      ) : (<>
        <div>
          <div className="mb-1 text-slate-500">{t("ใช้กับ", "For")}</div>
          <div className="flex flex-wrap gap-1.5">
            {EXPORT_PRESETS.map((p) => <button key={p.key} type="button" onClick={() => pickPreset(p.key)} className={seg(exp.preset === p.key)}>{t(p.th, p.en)}</button>)}
            <button type="button" onClick={() => pickPreset("custom")} className={seg(exp.preset === "custom")}>{t("กำหนดเอง", "Custom")}</button>
          </div>
        </div>
        <label className="flex items-center justify-between gap-2">
          <span className="text-slate-500">{t("ด้านยาวสุด (px · 0 = ตามรูป)", "Longest side (px · 0 = as is)")}</span>
          <input type="number" min={0} max={8000} step={10} value={exp.width || 0} onChange={(e) => setExp({ ...exp, preset: "custom", width: Math.max(0, Math.min(8000, Math.round(Number(e.target.value) || 0))) })}
            className="h-8 w-24 rounded-lg border border-slate-200 px-2 text-right tabular-nums" aria-label={t("ด้านยาวสุด", "Longest side")} />
        </label>
        <label className="flex items-center justify-between gap-2">
          <span className="text-slate-500">{t("ไม่เกิน (MB · 0 = ไม่จำกัด)", "Max size (MB · 0 = no limit)")}</span>
          <input type="number" min={0} max={50} step={0.1} value={exp.maxMB || 0} onChange={(e) => setExp({ ...exp, preset: "custom", maxMB: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })}
            className="h-8 w-24 rounded-lg border border-slate-200 px-2 text-right tabular-nums" aria-label={t("ไม่เกินกี่ MB", "Max MB")} />
        </label>
      </>)}
      {outType ? <p className={hint}>{t(`ชนิดไฟล์: ${typeLabel} (หน้านี้กำหนด)`, `File type: ${typeLabel} (set by this page)`)}</p> : (
        <div>
          <div className="mb-1 text-slate-500">{t("ชนิดไฟล์", "File type")}</div>
          <div className="flex flex-wrap gap-1.5">
            {([["auto", t("ตามเดิม", "Same")], ["image/jpeg", "JPG"], ["image/png", "PNG"], ["image/webp", "WebP"]] as const).map(([k, lb]) => (
              <button key={k} type="button" onClick={() => setExp({ ...exp, preset: "custom", type: k })} className={seg(exp.type === k)}>{lb}</button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">{t("PNG = พื้นใสได้ ไฟล์ใหญ่ · WebP = เล็กสุด เหมาะเว็บ", "PNG = transparency, big file · WebP = smallest, good for web")}</p>
        </div>
      )}
      {!outType && !outWidth && type !== "image/png" && (
        <RangeInput label={t("คุณภาพ", "Quality")} min={40} max={100} unit="%" value={Math.round(exp.quality * 100)} onChange={(v) => setExp({ ...exp, preset: "custom", quality: v / 100 })} />
      )}
      {upscaleAvailable() && (
        <div>
          <div className="mb-1 text-slate-500">{t("ขยายด้วย AI (คมกว่ายืดธรรมดา)", "AI upscale (sharper than plain resize)")}</div>
          <div className="flex gap-1.5">
            {([1, 2, 4] as const).map((k) => (
              <button key={k} type="button" disabled={k > maxUpscale(L.outW, L.outH)} onClick={() => setUp(k)} className={`${seg(up === k)} disabled:opacity-40`}>{k === 1 ? t("ปิด", "Off") : `${k}×`}</button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">{t("ฟรี · ทำในเครื่องตอนกดบันทึก · รูปใหญ่ใช้เวลาหลายวินาที (บอกเวลาที่เหลือ) · ไม่จำข้ามรูป", "Free · runs on this device when you save · big photos take a while (shows time left) · not remembered")}</p>
        </div>
      )}
      {!outType && !outWidth && <button type="button" onClick={() => setExp(EXPORT0)} className="self-start text-[11.5px] text-violet-600 hover:underline">{t("กลับค่าเริ่ม", "Reset")}</button>}
    </div>
  );

  const toolbox = <BoardToolbox prefKey={simple ? "image_editor_simple_toolbox" : "image_editor_toolbox"} groups={groups} layout={phone ? "bar" : "rail"} extraShortcuts={shortcuts} />;

  return (
    <ERPModal open={open} onClose={onClose} size="xl" zIndex={zIndex} hasUnsavedChanges={dirty || pendingN > 0}
      title={multi ? t(`แต่งรูป ${idx + 1}/${items!.length} · ${fileName}`, `Edit image ${idx + 1}/${items!.length} · ${fileName}`) : title ?? t(`แต่งรูป · ${fileName}`, `Edit image · ${fileName}`)}
      headerActions={<>
        <button type="button" onClick={undo} disabled={!hist.length || busy} title={t("ย้อน (Ctrl+Z)", "Undo (Ctrl+Z)")} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] text-slate-600 hover:bg-slate-100 disabled:opacity-40"><Icon value="i:arrow-back-up" /><span className="hidden sm:inline">{t("ย้อน", "Undo")}</span></button>
        <button type="button" onClick={resetAll} disabled={!dirty || busy} className="h-8 rounded-lg px-2 text-[12.5px] text-slate-600 hover:bg-slate-100 disabled:opacity-40">{t("เริ่มใหม่", "Start over")}</button>
        <button type="button" disabled={!ready} onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)} onPointerCancel={() => setCompare(false)}
          title={t("กดค้างเพื่อดูรูปก่อนแต่ง", "Hold to see the original")} className={`inline-flex h-8 select-none items-center gap-1 rounded-lg px-2 text-[12.5px] ${compare ? "bg-violet-100 text-violet-700" : "text-slate-600 hover:bg-slate-100"} disabled:opacity-40`}><Icon value="i:eye" /><span className="hidden sm:inline">{t("ก่อน/หลัง", "Before/after")}</span></button>
      </>}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <Popover zIndex={(zIndex ?? 70) + 10} trigger={(toggle, on) => (
            <button type="button" onClick={toggle} aria-expanded={on} title={t("ตั้งขนาด/ชนิด/คุณภาพไฟล์", "File size / type / quality")}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[11.5px] tabular-nums ${on || exportOn || upF > 1 ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
              <Icon value="i:file" />{`${outPx.w}×${outPx.h} · ${typeLabel}`}{upF > 1 ? ` · AI ${upF}×` : ""}{!outWidth && exp.maxMB > 0 ? ` · ≤${exp.maxMB}MB` : ""}<Icon value="i:chevron-down" />
            </button>
          )}>{() => exportPanel}</Popover>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">{t("ยกเลิก", "Cancel")}</button>
            {multi ? <>
              <button type="button" onClick={() => void save()} disabled={busy || !ready || !canSave} className="h-9 whitespace-nowrap rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40">{phone ? t("รูปนี้", "This") : t("บันทึกรูปนี้", "Save this photo")}</button>
              <button type="button" onClick={saveAll} disabled={busy || !pendingN} className="h-9 whitespace-nowrap rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40 sm:px-4">{phone ? t(`ทั้งหมด (${pendingN})`, `All (${pendingN})`) : t(`บันทึกทั้งหมด (${pendingN})`, `Save all (${pendingN})`)}</button>
            </> : (
              <button type="button" onClick={() => void save()} disabled={busy || !ready || !canSave} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">{busy ? t("กำลังบันทึก…", "Saving…") : (saveLabel ?? t("บันทึก", "Save"))}</button>
            )}
          </div>
        </div>
      }>
      <div ref={rootRef} className="flex flex-col gap-3 md:flex-row">
        {!phone && <div className="relative w-[3.25rem] shrink-0">{toolbox}</div>}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {loadErr ? <div className="flex h-[46vh] items-center justify-center rounded-lg bg-slate-100 px-4 text-center text-sm text-rose-600">{loadErr}</div>
            : !ready ? <div className="flex h-[46vh] items-center justify-center rounded-lg bg-slate-100 text-sm text-slate-500 md:h-[62vh]">{t("กำลังเปิดรูป…", "Opening image…")}</div>
            : (
              <WorkStage ws={ws} className="h-[46vh] min-h-[240px] rounded-lg md:h-[62vh]" viewportClassName="bg-slate-100"
                minimap={<MiniImage work={work.current} m={DL.m} w={DL.frameW} h={DL.frameH} rev={rev} />}>
                <div className="relative shadow-sm" style={{ width: dispW, height: dispH, background: fill && !compare ? fill : undefined, ...(fill && !compare ? {} : checker) }}>
                  {fx?.defs && !compare && <div aria-hidden className="absolute h-0 w-0 overflow-hidden" dangerouslySetInnerHTML={{ __html: fxDefsSvg(fx.defs) }} />}
                  <canvas ref={cvRef} className="absolute inset-0 h-full w-full" style={{ filter: fx && !compare ? fx.filter : undefined }} />
                  <canvas ref={selCvRef} aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full ${sel && !compare ? "" : "hidden"}`} />
                  <canvas ref={ovRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setCursor(null)}
                    className={`absolute inset-0 h-full w-full touch-none ${cursorCls}`} />
                  {freeEdit && !compare && <FreeCropBox rect={st.rect} label={t("กรอบครอป", "Crop frame")} onStart={() => rec()} onChange={(r) => setSt((s) => ({ ...s, rect: r }))} />}
                </div>
                {fillMsg && <div role="status" className="pointer-events-none absolute left-1/2 top-2 z-20 -translate-x-1/2 rounded-full bg-slate-900/85 px-3 py-1 text-[12px] text-white shadow">{t(fillMsg.th, fillMsg.en)}</div>}
              </WorkStage>
            )}
          {multi && (
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-1" role="listbox" aria-label={t("รูปในชุด", "Photos in this set")}>
                {items!.map((it, i) => {
                  const on = picked.has(it.id);
                  return (
                    <div key={it.id} className="relative shrink-0">
                      <button type="button" onClick={() => go(i)} onContextMenu={(e) => { e.preventDefault(); togglePick(it.id); }} disabled={busy}
                        title={`${it.fileName ?? ""} · ${t("คลิกขวา/กดค้าง = เลือก", "Right-click / long-press = select")}`} aria-current={i === idx}
                        className={`block h-14 w-14 overflow-hidden rounded-md border bg-slate-100 ${i === idx ? "border-violet-500 ring-2 ring-violet-400" : "border-slate-200 hover:border-slate-400"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={it.thumb ?? it.src} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                      </button>
                      <button type="button" onClick={() => togglePick(it.id)} aria-pressed={on} aria-label={t("เลือกรูปนี้", "Select this photo")}
                        className={`absolute left-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded bg-white/90 text-[14px] ${on ? "text-violet-600" : "text-slate-400 hover:text-slate-600"}`}>
                        <Icon value={on ? "i:square-check" : "i:square"} />
                      </button>
                      {isDirtyId(it.id) && <span className="pointer-events-none absolute bottom-1 right-1 h-2 w-2 rounded-full bg-amber-500 ring-1 ring-white" title={t("แก้แล้ว ยังไม่บันทึก", "Edited, not saved")} />}
                    </div>
                  );
                })}
              </div>
              <Popover zIndex={(zIndex ?? 70) + 10} trigger={(toggle, on) => (
                <button type="button" onClick={toggle} aria-expanded={on} title={t("ใช้ค่ารูปนี้กับรูปที่เลือก", "Apply this photo's settings to selected photos")}
                  className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[12.5px] ${on || picked.size ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  <Icon value="i:copy" /><span className="hidden sm:inline">{t("ใช้ค่ากับที่เลือก", "Apply to selected")}</span> ({picked.size})
                </button>
              )}>{() => copyPanel}</Popover>
            </div>
          )}
          {multi && <p className={hint}>{phone ? t("แตะรูปย่อ = เปิด · ติ๊กมุม/กดค้าง = เลือก · จุดส้ม = ยังไม่บันทึก", "Tap = open · tick / long-press = select · orange dot = not saved") : t("คลิกรูปย่อ = เปิดรูปนั้น · ติ๊กมุม = เลือก · จุดส้ม = แก้แล้วยังไม่บันทึก · ← → สลับรูป", "Click a thumbnail to open it · tick the corner to select · orange dot = edited, not saved · ← → switch photos")}</p>}
          {phone && toolbox}
        </div>

        <div className="flex shrink-0 flex-col gap-3 text-[13px] md:max-h-[62vh] md:w-72 md:overflow-y-auto md:pr-1">
          <div className="flex items-center gap-1.5 font-medium text-slate-700">{t(toolInfo[tool].th, toolInfo[tool].en)}</div>
          {panel}
        </div>
      </div>
      {maskJob && (
        <MaskEditor mode="erase" imageUrl={maskJob.url} zIndex={zIndex ? zIndex + 1 : undefined} title={t("เลือกส่วนที่จะลบ (แล้วเติมให้)", "Select what to erase (then fill)")}
          onSave={async (r) => { await applyMask(r.mask); }} onClose={closeMaskTool} />
      )}
      {fxMaskJob && (
        <MaskEditor mode="mask" imageUrl={fxMaskJob.url} maskUrl={fxMaskJob.mask ?? null} zIndex={zIndex ? zIndex + 1 : undefined}
          title={t("ปรับเฉพาะส่วน — ระบายส่วนที่จะโดนปรับ", "Adjust only part — paint the area to adjust")}
          onSave={async (r) => { await saveFxMask(r.mask); }} onClose={closeFxMask} />
      )}
    </ERPModal>
  );
}
