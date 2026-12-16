"use client";

/**
 * 🖼️ ตัวแต่งรูปกลาง (ImageEditor · ของกลาง · เจ้าของเลือกแบบ A + ข้อเสนอ 1, 3, 5 · 2026-12-16)
 * --------------------------------------------------------------------------
 * ตัวเดียวครบ แทน ImageEditModal + ImageFreeCropModal (และขั้นแต่งเพิ่มของ ImageCropPicker)
 *  แท็บ 1 "ครอป / แปลงรูป" (ปุ่มสลับในแท็บ)
 *   - ครอป: สัดส่วน ตามรูป/อิสระ/1:1/4:5/3:4 · ซูมเกินขอบ = เติมสี (อัตโนมัติ/ขาว/เลือกเอง/ใส) · ลากขยับ + ดูดกลาง · จัดกลางสินค้า · กรอบอิสระลากมุม/ขอบ
 *   - แปลงรูป: หมุนองศาอิสระ (มีเส้นตาราง) · ตั้งตรงด้วยการลากเส้นตามขอบ · หมุน 90 · กลับซ้าย-ขวา/บน-ล่าง · ยืดกว้าง/สูง · ซ่อนมุมที่หมุน
 *  แท็บ 2 "แต่งสี / แสง" = PhotoFxPanel (ของกลาง) → ตอนบันทึก "อบลงไฟล์" ด้วยฟิลเตอร์ SVG ชุดเดียวกับจอ (lib/image-editor bakeFilterSvg)
 *  แท็บ 3 "ยางลบ": แปรงลบเร็วบนจอ · เครื่องมือเลือกละเอียด = MaskEditor (สี่เหลี่ยม/บ่วงบาศ/ปากกา/ไม้กายสิทธิ์) · วิธีเติมเลือกได้ (lib/image-editor FILL_METHODS · registerFillMethod)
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
import { ScrollTabs } from "@/components/scroll-tabs";
import { Choice } from "@/components/choice";
import { RangeInput } from "@/components/range-input";
import { PhotoFxPanel } from "@/components/photo-fx-panel";
import { MaskEditor } from "@/components/photo-fx-panel/mask-editor";
import { loadImageEl } from "@/components/image-crop-picker";
import { fetchR2Blob } from "@/lib/r2-image";
import { useUserPref } from "@/lib/use-user-pref";
import { shortcutKey } from "@/lib/shortcut-key";
import { ASPECTS, contentBox, edgeColor, fromHex, maskBounds, snapCenter, toHex } from "@/lib/image-edit";
import { fxDefsSvg, fxKey, type PhotoLook } from "@/lib/photo-fx";
import {
  ANGLE_MAX, FULL_RECT, GEO0, STRETCH_MAX, STRETCH_MIN, apply, bakeFilterSvg, clampAngle, editorLayout, fillMethods, inv, isGeo0, lineToAngle, mul,
  subscribeFillMethods, type EditAspect, type EditorLayout, type Geo, type Mat, type Rect,
} from "@/lib/image-editor";
import { bakeSvgFilter, canvasToBlob } from "./bake";
import { FreeCropBox } from "./free-crop-box";

export type ImageEditorOutType = "image/jpeg" | "image/png" | "image/webp";
export type ImageEditorResult = {
  blob: Blob; w: number; h: number; fileName: string; type: ImageEditorOutType;
  /** หมุนตามเข็มกี่ครั้ง (90°) */
  rotation: number;
  /** กรอบที่ตัด (% ของรูปหลังหมุน) — ครอปแบบสัดส่วน/ไม่ได้ตัด = ทั้งรูป */
  rect: Rect;
};
export type ImageEditorProps = {
  open: boolean;
  /** URL รูป r2 (/api/r2-image?key=…) หรือ blob: */
  src: string;
  fileName?: string;
  onClose: () => void;
  /** บันทึกผลลัพธ์ — throw = แจ้งพลาดและไม่ปิดป๊อป */
  onSave: (r: ImageEditorResult) => Promise<void> | void;
  zIndex?: number;
  /** ด้านยาวสุดของไฟล์ผลลัพธ์ */
  maxSide?: number;
  title?: string;
  /** full = ครบทุกแท็บ · crop-rotate = ครอปอิสระ + หมุน 90 เท่านั้น */
  mode?: "full" | "crop-rotate";
  /** บังคับสัดส่วน กว้าง/สูง (เช่น บล็อกรูปหน้าเว็บ) */
  lockAspect?: number;
  /** ชนิดไฟล์ผลลัพธ์ (ไม่ส่ง = .png → png · อื่น ๆ → jpeg) */
  outType?: ImageEditorOutType;
  /** บังคับความกว้างไฟล์ผลลัพธ์ (px) */
  outWidth?: number;
  saveLabel?: string;
};

type Tab = "frame" | "color" | "erase";
type Sub = "crop" | "tf";
type St = { aspect: EditAspect; zoom: number; ox: number; oy: number; rect: Rect; geo: Geo; hide: boolean; look?: PhotoLook };
type Op = { kind: "st"; st: St; key?: string; at: number } | { kind: "px"; x: number; y: number; data: ImageData };

const ZMIN = 0.3, ZMAX = 4;
const MAX_WORK = 4000;   // ด้านยาวสุดที่แก้ในเครื่อง
const MASK_WORK = 1600;  // รูปที่ส่งให้เครื่องมือเลือกละเอียด
const HIST_MAX = 50;
const ASPECT_KEYS: EditAspect[] = ["orig", "free", "1:1", "4:5", "3:4"];
const isAspect = (v: unknown): EditAspect | null => (ASPECT_KEYS.includes(v as EditAspect) ? (v as EditAspect) : null);
const isFill = (v: unknown): string | null => (v === "auto" || v === "none" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) ? v : null);
const S = (k: number): Mat => [k, 0, 0, k, 0, 0];
const matScale = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
const setM = (g: CanvasRenderingContext2D, m: Mat) => g.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const extOf = (type: ImageEditorOutType) => (type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg");
const outName = (name: string, type: ImageEditorOutType) => `${(name || "photo").replace(/\.[a-z0-9]{2,5}$/i, "")}.${extOf(type)}`;
const sameSt = (a: St, b: St) => JSON.stringify(a) === JSON.stringify(b);

export function ImageEditor({ open, src, fileName = "photo.jpg", onClose, onSave, zIndex, maxSide = 2400, title, mode = "full", lockAspect, outType, outWidth, saveLabel }: ImageEditorProps) {
  const t = useT();
  const toast = useToast();
  const simple = mode === "crop-rotate";
  const usePref = !simple && !lockAspect;
  const [aspectPref, setAspectPref] = useUserPref<EditAspect>("image_edit_aspect", "orig", isAspect);
  const [fillPref, setFillPref] = useUserPref<string>("image_edit_fill", "auto", isFill);
  const type: ImageEditorOutType = outType ?? (/\.png$/i.test(fileName) ? "image/png" : "image/jpeg");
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
  const [tab, setTab] = useState<Tab>("frame");
  const [sub, setSub] = useState<Sub>("crop");
  const [brush, setBrush] = useState(24);
  const [fillKey, setFillKey] = useState("smooth");
  const [lineMode, setLineMode] = useState(false);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [guide, setGuide] = useState({ x: false, y: false });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [maskJob, setMaskJob] = useState<{ url: string; L: EditorLayout; k: number } | null>(null);
  const [wrapEl, setWrapEl] = useState<HTMLDivElement | null>(null);
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const ovRef = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pts = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);
  const stroke = useRef<{ x: number; y: number }[] | null>(null);
  const line = useRef<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const methods = useSyncExternalStore(subscribeFillMethods, fillMethods, fillMethods);
  const fill = fillPref === "none" && canClear ? null : fillPref === "auto" || fillPref === "none" ? autoColor : fillPref;

  // ── เปิดรูป ──
  useEffect(() => {
    if (!open || !src) return;
    let alive = true, blobUrl: string | null = null, thumbUrl: string | null = null;
    setReady(false); setLoadErr(null); setHist([]); setTab("frame"); setSub("crop"); setLineMode(false); setSt(st0());
    (async () => {
      let url = src;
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
      const tb = await canvasToBlob(tc, "image/jpeg", 0.85);
      if (!alive) return;
      thumbUrl = URL.createObjectURL(tb);
      work.current = c; orig.current = o;
      setThumb(thumbUrl);
      setAutoColor(toHex(edgeColor(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)));
      setReady(true); setRev((r) => r + 1);
    })().catch(() => { if (alive) setLoadErr(t("โหลดรูปไม่ได้ ลองปิดแล้วเปิดใหม่", "Couldn't load the image. Close and try again.")); });
    return () => { alive = false; if (blobUrl) URL.revokeObjectURL(blobUrl); if (thumbUrl) URL.revokeObjectURL(thumbUrl); };
  }, [open, src]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ค่าสัดส่วนที่จำไว้โหลดมาทีหลัง → ใช้ถ้ายังไม่ได้แก้อะไร
  useEffect(() => { if (open && usePref && !hist.length) setSt((s) => (s.aspect === aspectPref ? s : { ...s, aspect: aspectPref, ox: 0, oy: 0 })); }, [aspectPref]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = wrapEl;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [wrapEl]);

  const imgW = work.current?.width ?? 1, imgH = work.current?.height ?? 1;
  const freeEdit = st.aspect === "free" && !lockAspect && tab === "frame" && sub === "crop";
  const lay = (s: St, rect?: Rect) => editorLayout({ imgW, imgH, geo: s.geo, hide: s.hide, aspect: s.aspect, lockAspect, zoom: s.zoom, ox: s.ox, oy: s.oy, rect: rect ?? s.rect, maxSide });
  const L = useMemo(() => lay(st), [imgW, imgH, st, lockAspect, maxSide]);   // eslint-disable-line react-hooks/exhaustive-deps
  const DL = useMemo(() => (freeEdit ? lay(st, FULL_RECT) : L), [freeEdit, L, st]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pad = 16;
  const sc = box.w && box.h ? Math.min((box.w - pad * 2) / DL.frameW, (box.h - pad * 2) / DL.frameH) : 0;
  const dispW = Math.max(1, Math.round(DL.frameW * sc)), dispH = Math.max(1, Math.round(DL.frameH * sc));
  const toScreen = useMemo(() => mul(S(sc), DL.m), [sc, DL]);
  const fx = useMemo(() => bakeFilterSvg(st.look, `ied_${fxKey(st.look ?? {})}`, dispW), [st.look, dispW]);

  // ── วาดตัวอย่าง (รูปอย่างเดียว · สีเติมเป็นพื้นหลังกล่อง · แต่งสีเป็น CSS ฟิลเตอร์ SVG ชุดเดียวกับตอนอบ) ──
  useEffect(() => {
    const cv = cvRef.current, w = work.current;
    if (!cv || !w || !ready || !sc) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(dispW * dpr); cv.height = Math.round(dispH * dpr);
    const g = cv.getContext("2d");
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    g.imageSmoothingQuality = "high";
    if (compare && orig.current) {
      const o = orig.current, k = Math.min(cv.width / o.width, cv.height / o.height);
      g.drawImage(o, (cv.width - o.width * k) / 2, (cv.height - o.height * k) / 2, o.width * k, o.height * k);
      return;
    }
    setM(g, mul(S(dpr), toScreen));
    g.drawImage(w, 0, 0);
  }, [ready, rev, toScreen, dispW, dispH, sc, compare]);

  // ── ชั้นบน: เส้นช่วยกลาง · ตารางตอนหมุน · แปรง · เส้นตั้งตรง ──
  const drawOverlay = useCallback(() => {
    const ov = ovRef.current;
    if (!ov) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (ov.width !== Math.round(dispW * dpr) || ov.height !== Math.round(dispH * dpr)) { ov.width = Math.round(dispW * dpr); ov.height = Math.round(dispH * dpr); }
    const g = ov.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, dispW, dispH);
    if (compare) return;
    g.lineWidth = 1;
    if (tab === "frame" && sub === "tf") {
      g.strokeStyle = "rgba(255,255,255,.55)";
      const n = 6;
      for (let i = 1; i < n; i++) {
        g.beginPath(); g.moveTo((dispW * i) / n, 0); g.lineTo((dispW * i) / n, dispH); g.stroke();
        g.beginPath(); g.moveTo(0, (dispH * i) / n); g.lineTo(dispW, (dispH * i) / n); g.stroke();
      }
      g.strokeStyle = "rgba(15,23,42,.25)";
      for (let i = 1; i < 3; i++) {
        g.beginPath(); g.moveTo((dispW * i) / 3 + 0.5, 0); g.lineTo((dispW * i) / 3 + 0.5, dispH); g.stroke();
        g.beginPath(); g.moveTo(0, (dispH * i) / 3 + 0.5); g.lineTo(dispW, (dispH * i) / 3 + 0.5); g.stroke();
      }
    }
    g.strokeStyle = "rgba(37,99,235,.9)"; g.setLineDash([5, 4]);
    if (guide.x) { g.beginPath(); g.moveTo(dispW / 2, 0); g.lineTo(dispW / 2, dispH); g.stroke(); }
    if (guide.y) { g.beginPath(); g.moveTo(0, dispH / 2); g.lineTo(dispW, dispH / 2); g.stroke(); }
    g.setLineDash([]);
    const ln = line.current;
    if (ln) { g.strokeStyle = "#f59e0b"; g.lineWidth = 2; g.beginPath(); g.moveTo(ln.a.x, ln.a.y); g.lineTo(ln.b.x, ln.b.y); g.stroke(); }
    const s = stroke.current;
    if (s && s.length) {
      g.strokeStyle = "rgba(239,68,68,.45)"; g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = brush;
      g.beginPath(); g.moveTo(s[0].x, s[0].y); s.forEach((p) => g.lineTo(p.x, p.y)); if (s.length === 1) g.lineTo(s[0].x + 0.1, s[0].y); g.stroke();
    }
    if (tab === "erase" && cursor) { g.strokeStyle = "rgba(239,68,68,.9)"; g.lineWidth = 1; g.beginPath(); g.arc(cursor.x, cursor.y, brush / 2, 0, Math.PI * 2); g.stroke(); }
  }, [dispW, dispH, brush, tab, sub, cursor, guide, compare]);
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
      else { work.current?.getContext("2d")?.putImageData(op.data, op.x, op.y); setRev((v) => v + 1); }
      return h.slice(0, -1);
    });
  }, []);
  const resetAll = () => {
    hist.slice().reverse().forEach((op) => { if (op.kind === "px") work.current?.getContext("2d")?.putImageData(op.data, op.x, op.y); });
    setHist([]); setSt(st0()); setRev((v) => v + 1);
  };
  useEffect(() => {
    if (!open || maskJob) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "z" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, undo, maskJob]);

  // ── ยางลบ: mask (พิกัดรูปต้นฉบับ) → เติมด้วยวิธีที่เลือก ──
  const runFill = async (srcMask: Uint8Array, mw: number, mh: number) => {
    const w = work.current;
    const g = w?.getContext("2d", { willReadFrequently: true });
    if (!w || !g) return;
    const b = maskBounds(srcMask, mw, mh, 6);
    if (!b) return;
    const m = new Uint8Array(b.w * b.h);
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) m[y * b.w + x] = srcMask[(y + b.y) * mw + x + b.x];
    const method = methods.find((x) => x.key === fillKey) ?? methods[0];
    const before = g.getImageData(b.x, b.y, b.w, b.h);
    const region = g.getImageData(b.x, b.y, b.w, b.h);
    setBusy(true);
    try {
      await method.run(region.data, b.w, b.h, m);
      g.putImageData(region, b.x, b.y);
      setHist((h) => [...h.slice(1 - HIST_MAX), { kind: "px", x: b.x, y: b.y, data: before }]);
      setRev((v) => v + 1);
    } catch {
      toast.error(t("เติมส่วนที่ลบไม่สำเร็จ ลองวิธีเติมอื่น", "Couldn't fill the erased area. Try another fill method."));
    } finally { setBusy(false); }
  };

  /** เส้นแปรง (พิกัดจอ) → mask พิกัดรูป → เติม */
  const applyBrush = async () => {
    const s = stroke.current, w = work.current;
    stroke.current = null;
    drawOverlay();
    if (!s || !s.length || !w || !sc) return;
    const toSrc = inv(toScreen);
    const ip = s.map((p) => apply(toSrc, p));
    const r = brush / 2 / matScale(toScreen) * Math.max(st.geo.sx, st.geo.sy, 1 / Math.min(st.geo.sx, st.geo.sy));
    const m = Math.ceil(r) + 4;
    const x0 = Math.max(0, Math.floor(Math.min(...ip.map((p) => p.x)) - m)), y0 = Math.max(0, Math.floor(Math.min(...ip.map((p) => p.y)) - m));
    const x1 = Math.min(imgW, Math.ceil(Math.max(...ip.map((p) => p.x)) + m)), y1 = Math.min(imgH, Math.ceil(Math.max(...ip.map((p) => p.y)) + m));
    if (x1 <= x0 || y1 <= y0) return;   // ระบายนอกรูป
    const rw = x1 - x0, rh = y1 - y0;
    const mc = mk(rw, rh), mg = mc.getContext("2d", { willReadFrequently: true });
    if (!mg) return;
    setM(mg, mul([1, 0, 0, 1, -x0, -y0], toSrc));
    mg.strokeStyle = "#000"; mg.lineCap = "round"; mg.lineJoin = "round"; mg.lineWidth = brush;
    mg.beginPath(); mg.moveTo(s[0].x, s[0].y); s.forEach((p) => mg.lineTo(p.x, p.y)); if (s.length === 1) mg.lineTo(s[0].x + 0.1, s[0].y); mg.stroke();
    const md = mg.getImageData(0, 0, rw, rh).data;
    const full = new Uint8Array(imgW * imgH);
    let any = 0;
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) if (md[(y * rw + x) * 4 + 3] > 40) { full[(y + y0) * imgW + x + x0] = 1; any++; }
    if (any) await runFill(full, imgW, imgH);
  };

  /** เปิดเครื่องมือเลือกละเอียด (MaskEditor) บนรูปที่แปลงแล้ว */
  const openMaskTool = async () => {
    const w = work.current;
    if (!w) return;
    const k = Math.min(1, MASK_WORK / Math.max(L.frameW, L.frameH));
    const c = mk(L.frameW * k, L.frameH * k), g = c.getContext("2d");
    if (!g) return;
    setM(g, mul(S(k), L.m)); g.drawImage(w, 0, 0);
    const url = URL.createObjectURL(await canvasToBlob(c, "image/png"));
    setMaskJob({ url, L, k });
  };
  const closeMaskTool = () => { if (maskJob) URL.revokeObjectURL(maskJob.url); setMaskJob(null); };
  const applyMask = async (maskBlob: Blob) => {
    const job = maskJob, w = work.current;
    if (!job || !w) return;
    const bmp = await createImageBitmap(maskBlob);
    const fw = Math.round(job.L.frameW * job.k), fh = Math.round(job.L.frameH * job.k);
    // ส่วนที่ลบ (หน้ากากใส) → ทึบ · แล้วแปลงกลับเป็นพิกัดรูปต้นฉบับ
    const er = mk(fw, fh), eg = er.getContext("2d")!;
    eg.fillStyle = "#000"; eg.fillRect(0, 0, fw, fh);
    eg.globalCompositeOperation = "destination-out"; eg.drawImage(bmp, 0, 0, fw, fh);
    const sm = mk(imgW, imgH), sg = sm.getContext("2d", { willReadFrequently: true })!;
    setM(sg, inv(mul(S(job.k), job.L.m))); sg.drawImage(er, 0, 0);
    const d = sg.getImageData(0, 0, imgW, imgH).data;
    const mask = new Uint8Array(imgW * imgH);
    let any = 0;
    for (let i = 0; i < mask.length; i++) if (d[i * 4 + 3] > 127) { mask[i] = 1; any++; }
    closeMaskTool();
    if (any) await runFill(mask, imgW, imgH);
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

  // ── เมาส์/นิ้ว ──
  const canPan = !compare && (st.aspect !== "free" || !!lockAspect);
  const local = (e: RPointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!ready || compare) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = local(e);
    pts.current.set(e.pointerId, p);
    if (pts.current.size === 2 && canPan) {
      const [a, b] = [...pts.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: st.zoom };
      drag.current = null; stroke.current = null; line.current = null; drawOverlay();
      rec("pinch");
      return;
    }
    if (tab === "erase") { stroke.current = [p]; drawOverlay(); return; }
    if (lineMode) { line.current = { a: p, b: p }; drawOverlay(); return; }
    if (!canPan) return;
    rec();
    drag.current = { x: p.x, y: p.y, ox: st.ox, oy: st.oy };
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const p = local(e);
    if (tab === "erase") setCursor(p);
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, p);
    if (pinch.current && pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()];
      const z = Math.min(ZMAX, Math.max(ZMIN, pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d)));
      setSt((s) => ({ ...s, zoom: z }));
      return;
    }
    if (tab === "erase" && stroke.current) { stroke.current.push(p); drawOverlay(); return; }
    if (line.current) { line.current.b = p; drawOverlay(); return; }
    const d = drag.current;
    if (!d || !sc) return;
    const tol = 8 / sc;
    const ox = snapCenter(d.ox + (p.x - d.x) / sc, tol), oy = snapCenter(d.oy + (p.y - d.y) / sc, tol);
    setGuide({ x: ox === 0, y: oy === 0 });
    setSt((s) => ({ ...s, ox, oy }));
  };
  const onUp = (e: RPointerEvent<HTMLCanvasElement>) => {
    pts.current.delete(e.pointerId);
    if (pinch.current) { if (pts.current.size < 2) pinch.current = null; return; }
    if (tab === "erase") { void applyBrush(); return; }
    const ln = line.current;
    if (ln) {
      line.current = null; setLineMode(false); drawOverlay();
      if (Math.hypot(ln.b.x - ln.a.x, ln.b.y - ln.a.y) < 12) return;
      const d = lineToAngle(ln.a, ln.b);
      changeGeo({ angle: clampAngle(st.geo.angle + d) });
      if (Math.abs(st.geo.angle + d) > ANGLE_MAX) toast.info(t(`หมุนได้สูงสุด ${ANGLE_MAX}° — ใช้ปุ่มหมุน 90° ร่วมด้วย`, `Max ${ANGLE_MAX}° — combine with the 90° buttons`));
      return;
    }
    drag.current = null; setGuide({ x: false, y: false });
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!ready || !canPan) return;
    rec("wheel");
    const z = Math.min(ZMAX, Math.max(ZMIN, st.zoom * Math.exp(-e.deltaY * 0.0015)));
    setSt((s) => ({ ...s, zoom: z }));
  };
  const nudge = (dx: number, dy: number) => { const step = Math.max(L.frameW, L.frameH) / 100; change({ ox: st.ox + dx * step, oy: st.oy + dy * step }); };
  const turn = (d: 1 | -1) => changeGeo({ turns: (((st.geo.turns + d) % 4) + 4) % 4 }, undefined, { rect: FULL_RECT, ox: 0, oy: 0 });

  // ── บันทึก (อบทุกอย่างลงไฟล์) ──
  const save = async () => {
    const w = work.current;
    if (!w) return;
    setBusy(true);
    try {
      const k = L.outW / L.frameW;
      let img = mk(L.outW, L.outH);
      const g = img.getContext("2d");
      if (!g) throw new Error("canvas");
      g.imageSmoothingQuality = "high";
      setM(g, mul(S(k), L.m)); g.drawImage(w, 0, 0);
      const f = bakeFilterSvg(st.look, "ied_bake", L.outW);
      if (f) {
        try { img = await bakeSvgFilter(img, f.defs, f.filter); }
        catch { throw new Error(t("เบราว์เซอร์นี้อบสีลงไฟล์ไม่ได้ ลองใช้ Chrome", "This browser can't bake colors into the file. Try Chrome.")); }
      }
      const ow = outWidth ? Math.round(outWidth) : img.width, oh = outWidth ? Math.max(1, Math.round((outWidth * img.height) / img.width)) : img.height;
      const out = mk(ow, oh), og = out.getContext("2d");
      if (!og) throw new Error("canvas");
      if (fill) { og.fillStyle = fill; og.fillRect(0, 0, ow, oh); }
      og.imageSmoothingQuality = "high";
      og.drawImage(img, 0, 0, ow, oh);
      const blob = await canvasToBlob(out, type, type === "image/webp" ? 0.9 : 0.92);
      await onSave({ blob, w: ow, h: oh, fileName: outName(fileName, type), type, rotation: st.geo.turns, rect: st.aspect === "free" && !lockAspect ? st.rect : FULL_RECT });
      setHist([]);
      onClose();
    } catch (err) {
      toast.error(t("บันทึกรูปไม่สำเร็จ", "Couldn't save the image") + (err instanceof Error && err.message && err.message !== "toBlob" && err.message !== "canvas" ? `: ${err.message}` : ""));
    } finally { setBusy(false); }
  };

  const dirty = hist.length > 0 && !(sameSt(st, st0()) && !hist.some((h) => h.kind === "px"));
  const zoomPct = Math.round(st.zoom * 100);
  const seg = (on: boolean) => `h-8 px-2.5 rounded-lg border text-[12.5px] ${on ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const btn = "inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-600 hover:bg-slate-50 disabled:opacity-40";
  const sw = (c: string, on: boolean, label: string, onClick: () => void, bg?: string) => (
    <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={on}
      className={`h-7 w-7 rounded-full border border-slate-300 ${on ? "ring-2 ring-violet-500 ring-offset-1" : ""}`} style={{ background: bg ?? c }} />
  );
  const checker = { backgroundImage: "linear-gradient(45deg,#e2e8f0 25%,transparent 25%,transparent 75%,#e2e8f0 75%),linear-gradient(45deg,#e2e8f0 25%,transparent 25%,transparent 75%,#e2e8f0 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" };
  const tabs = simple ? [] : [
    { key: "frame", label: t("ครอป / แปลงรูป", "Crop / transform"), icon: "i:crop" },
    { key: "color", label: t("แต่งสี / แสง", "Color / light"), icon: "i:adjustments" },
    { key: "erase", label: t("ยางลบ", "Eraser"), icon: "i:eraser" },
  ];
  const aspects = ASPECT_KEYS.map((k) => {
    if (k === "free") return { key: k, th: "อิสระ", en: "Free" };
    const a = ASPECTS.find((x) => x.key === k)!;
    return { key: k, th: a.th, en: a.en };
  });

  // ── แผงควบคุม ──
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
          <p className="text-[11.5px] leading-relaxed text-slate-500">{t("ลากในกรอบ = ย้าย · ลากมุม/ขอบ = ย่อขยาย · ลากที่ว่าง = วาดกรอบใหม่ · ส่วนมืดจะถูกตัดทิ้ง", "Drag inside = move · corners/edges = resize · empty area = new frame · dark parts are cut")}</p>
          <button type="button" onClick={() => change({ rect: FULL_RECT })} className={`${btn} mt-2`}><Icon value="i:maximize" />{t("ทั้งรูป", "Whole image")}</button>
        </div>
      ) : (<>
        <div>
          <div className="mb-1 flex items-center justify-between text-slate-500"><span>{t("ซูม", "Zoom")}</span>
            <button type="button" onClick={() => change({ zoom: 1 })} className="text-[11.5px] text-violet-600 hover:underline">{zoomPct === 100 ? t("พอดีรูป", "Fit") : `${zoomPct}% · ${t("พอดีรูป", "fit")}`}</button></div>
          <RangeInput min={Math.round(ZMIN * 100)} max={Math.round(ZMAX * 100)} value={zoomPct} unit="%" ariaLabel={t("ซูม", "Zoom")} onChange={(v) => change({ zoom: v / 100 }, "zoom")} />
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
      {!simple && (
        <div>
          <div className="mb-1.5 text-slate-500">{t("สีเติมส่วนที่เกินรูป", "Fill beyond edges")}</div>
          <div className="flex items-center gap-2">
            {sw(autoColor, fillPref === "auto" || (fillPref === "none" && !canClear), t("อัตโนมัติ (สีพื้นจากขอบรูป)", "Auto (from image edge)"), () => setFillPref("auto"))}
            {sw("#ffffff", fillPref === "#ffffff", t("ขาว", "White"), () => setFillPref("#ffffff"))}
            <label className={`relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border border-slate-300 ${/^#/.test(fillPref) && fillPref !== "#ffffff" ? "ring-2 ring-violet-500 ring-offset-1" : ""}`} title={t("เลือกสีเอง", "Pick a color")}
              style={{ background: /^#/.test(fillPref) && fillPref !== "#ffffff" ? fillPref : "conic-gradient(#f87171,#facc15,#4ade80,#60a5fa,#c084fc,#f87171)" }}>
              <input type="color" value={/^#/.test(fillPref) ? fillPref : autoColor} onChange={(e) => setFillPref(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t("เลือกสีเอง", "Pick a color")} />
            </label>
            {canClear && sw("", fillPref === "none", t("ใส (ไม่เติม)", "Transparent"), () => setFillPref("none"), "repeating-conic-gradient(#cbd5e1 0 25%,#fff 0 50%) 0 0/10px 10px")}
          </div>
          <div className="mt-1 text-[11.5px] text-slate-400">{t("วงแรก = ดูดสีพื้นจากขอบรูปให้เอง", "First = matched from the image edge")}</div>
        </div>
      )}
    </>
  );

  const tfPanel = (
    <>
      {!simple && (<>
        <div>
          <div className="mb-1 text-slate-500">{t("หมุนองศา", "Rotate")}</div>
          <RangeInput min={-ANGLE_MAX} max={ANGLE_MAX} step={0.1} value={st.geo.angle} unit="°" defaultValue={0} ariaLabel={t("หมุนองศา", "Rotate")} onChange={(v) => changeGeo({ angle: clampAngle(v) }, "angle")} />
        </div>
        <button type="button" onClick={() => setLineMode((v) => !v)} className={`${seg(lineMode)} inline-flex w-full items-center justify-center gap-1`}><Icon value="i:line" />{lineMode ? t("ลากเส้นบนรูปได้เลย…", "Draw a line on the image…") : t("ตั้งตรง: ลากเส้นตามขอบ", "Straighten: draw along an edge")}</button>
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

  const erasePanel = (
    <>
      <div>
        <div className="mb-1 text-slate-500">{t("ขนาดแปรง", "Brush size")}</div>
        <RangeInput min={6} max={120} value={brush} unit="px" ariaLabel={t("ขนาดแปรง", "Brush size")} onChange={(v) => setBrush(v)} />
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">{t("ระบายทับเชือก/รอยที่ไม่เอา ปล่อยมือแล้วระบบเติมให้", "Paint over what you don't want. It's filled on release.")}</p>
      </div>
      <button type="button" onClick={() => void openMaskTool()} disabled={busy} className={`${btn} w-full`}><Icon value="i:lasso" />{t("เครื่องมือเลือกละเอียด…", "Selection tools…")}</button>
      <p className="-mt-1 text-[11.5px] text-slate-400">{t("สี่เหลี่ยม · บ่วงบาศ · ปากกา · ไม้กายสิทธิ์ → เลือกแล้วกดบันทึก = ลบ + เติม", "Rectangle · lasso · pen · magic wand → save = erase + fill")}</p>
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
    </>
  );

  const showFrame = simple || tab === "frame";
  return (
    <ERPModal open={open} onClose={onClose} title={title ?? t(`แต่งรูป · ${fileName}`, `Edit image · ${fileName}`)} size="xl" loading={busy} zIndex={zIndex} hasUnsavedChanges={dirty}
      headerActions={<>
        <button type="button" onClick={undo} disabled={!hist.length} title={t("ย้อน (Ctrl+Z)", "Undo (Ctrl+Z)")} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] text-slate-600 hover:bg-slate-100 disabled:opacity-40"><Icon value="i:arrow-back-up" /><span className="hidden sm:inline">{t("ย้อน", "Undo")}</span></button>
        <button type="button" onClick={resetAll} disabled={!dirty} className="h-8 rounded-lg px-2 text-[12.5px] text-slate-600 hover:bg-slate-100 disabled:opacity-40">{t("เริ่มใหม่", "Start over")}</button>
        <button type="button" disabled={!ready} onPointerDown={() => setCompare(true)} onPointerUp={() => setCompare(false)} onPointerLeave={() => setCompare(false)} onPointerCancel={() => setCompare(false)}
          title={t("กดค้างเพื่อดูรูปก่อนแต่ง", "Hold to see the original")} className={`inline-flex h-8 select-none items-center gap-1 rounded-lg px-2 text-[12.5px] ${compare ? "bg-violet-100 text-violet-700" : "text-slate-600 hover:bg-slate-100"} disabled:opacity-40`}><Icon value="i:eye" /><span className="hidden sm:inline">{t("ก่อน/หลัง", "Before/after")}</span></button>
      </>}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="hidden text-[11.5px] text-slate-400 sm:inline">{t(`ได้รูป ${outWidth ?? L.outW}×${outWidth ? Math.round((outWidth * L.outH) / L.outW) : L.outH} px`, `Output ${outWidth ?? L.outW}×${outWidth ? Math.round((outWidth * L.outH) / L.outW) : L.outH} px`)}</span>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => void save()} disabled={busy || !ready || !dirty} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">{busy ? t("กำลังบันทึก…", "Saving…") : (saveLabel ?? t("บันทึก", "Save"))}</button>
          </div>
        </div>
      }>
      {!simple && <ScrollTabs items={tabs} activeKey={tab} onChange={(k) => { setTab(k as Tab); setLineMode(false); setCursor(null); }} fill className="mb-3" />}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div ref={setWrapEl} onWheel={onWheel} className="relative flex h-[46vh] min-h-[240px] flex-1 items-center justify-center overflow-hidden rounded-lg bg-slate-100 sm:h-[62vh]" style={checker}>
          {loadErr ? <p className="px-4 text-center text-sm text-rose-600">{loadErr}</p>
            : !ready ? <p className="text-sm text-slate-500">{t("กำลังเปิดรูป…", "Opening image…")}</p>
            : (
              <div className="relative shadow-sm" style={{ width: dispW, height: dispH, background: fill && !compare ? fill : undefined }}>
                {fx?.defs && !compare && <div aria-hidden className="absolute h-0 w-0 overflow-hidden" dangerouslySetInnerHTML={{ __html: fxDefsSvg(fx.defs) }} />}
                <canvas ref={cvRef} className="absolute inset-0 h-full w-full" style={{ filter: fx && !compare ? fx.filter : undefined }} />
                <canvas ref={ovRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setCursor(null)}
                  className={`absolute inset-0 h-full w-full touch-none ${tab === "erase" ? "cursor-none" : lineMode ? "cursor-crosshair" : canPan ? "cursor-grab" : ""}`} />
                {freeEdit && !compare && <FreeCropBox rect={st.rect} label={t("กรอบครอป", "Crop frame")} onStart={() => rec()} onChange={(r) => setSt((s) => ({ ...s, rect: r }))} />}
              </div>
            )}
        </div>

        <div className="flex shrink-0 flex-col gap-3 text-[13px] sm:max-h-[62vh] sm:w-72 sm:overflow-y-auto sm:pr-1">
          {showFrame && !simple && (
            <Choice use="one" fill value={sub} onChange={(k) => { setSub(k); setLineMode(false); }}
              options={[{ key: "crop", label: "ครอป", label_en: "Crop", icon: "i:crop" }, { key: "tf", label: "แปลงรูป", label_en: "Transform", icon: "i:ve-rotate-right" }]} />
          )}
          {simple ? <>{cropPanel}{tfPanel}</>
            : tab === "frame" ? (sub === "crop" ? cropPanel : tfPanel)
            : tab === "color" ? (
              <PhotoFxPanel value={st.look} prefScope="image-editor" targetId={src}
                preview={{ src: thumb, wMm: 100, hMm: (100 * imgH) / imgW }}
                onChange={(look, key) => change({ look }, key ? `look:${key}` : undefined)}
                onUndo={undo} canUndo={hist.length > 0} onCompare={setCompare} />
            ) : erasePanel}
        </div>
      </div>
      {maskJob && (
        <MaskEditor mode="erase" imageUrl={maskJob.url} zIndex={zIndex ? zIndex + 1 : undefined} title={t("เลือกส่วนที่จะลบ (แล้วเติมให้)", "Select what to erase (then fill)")}
          onSave={async (r) => { await applyMask(r.mask); }} onClose={closeMaskTool} />
      )}
    </ERPModal>
  );
}

