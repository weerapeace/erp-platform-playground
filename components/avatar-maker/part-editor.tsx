"use client";
/**
 * ตัวแต่งชิ้นเต็มจอ (ของกลาง avatar-maker) — ผืนเดียว รวม "วางตำแหน่ง" + "เก็บขอบ" เดิม (ไม่ต้องสลับแท็บ)
 *   เครื่องมือ (แถบลอยแนวตั้ง ลากที่จับย้ายได้ จำตำแหน่งในเครื่อง · มือถือ: ติดล่างจอแนวนอน):
 *     ย้าย/แปลงร่าง V (กรอบ 8 จุด + หมุน · place-part.TransformFrame) · ยางลบ E · คืน R · ปากกาเลือก P · ไม้กายสิทธิ์ W · พู่กันโซน Z · มือ H · ซูม
 *   แถบตัวเลือกด้านบนเปลี่ยนตามเครื่องมือ (มือถือ: แผ่นล่าง) · เว้นวรรคค้าง = มือชั่วคราว · [ ] = ขนาดแปรง · Ctrl+Z / Ctrl+Shift+Z
 *     ลูกกลิ้ง = เลื่อนภาพขึ้น/ลง · Shift = ซ้าย/ขวา · Ctrl/Cmd (หรือจีบนิ้วบนแทร็กแพด) = ซูมภาพ (ไม่ย่อ/ขยายชิ้น · ชิ้นย่อ/ขยายด้วยมุมกรอบเท่านั้น) · ขนาดแปรง = [ ] · สองนิ้ว = ซูม/เลื่อน
 *   แก้แบบไม่ทำลาย: รูปชิ้น/รอยลบ/โซนสี อยู่ในพิกัดของชิ้นเอง (iw×ih) + ตำแหน่ง {cx, top, w, h, rot, flip}
 *     จุดบนจอ → จุดในชิ้น ด้วย lib/avatar-place.stageToLocal · ย้าย/ยืด/หมุนกี่ครั้งรอยลบก็ไม่หาย · วางลงตัวละครตอนดูตัวอย่าง/ส่ง (part-queue.compose)
 *   หัวจอ: กลับ · ชื่อ + ลำดับในคิว (← →) · โชว์ตัวละคร · ย้อน/ทำซ้ำ · เสร็จ · Esc/กลับ ตอนมีของแก้ = ถามก่อนทิ้ง
 *   ไม้กายสิทธิ์: สีใกล้เคียง (lib/avatar-cut.floodSimilar · ความคลาดเคลื่อน · ต่อเนื่อง) / ตามเส้นขอบ (floodRegion) · Shift เพิ่ม · Alt ลบ · ชี้ค้างเห็นมดเดิน + %
 *   โซนสี: ลายทางบนชิ้น · ตัวเลือกโซน/แบ่งอัตโนมัติ/ทั้งชิ้นคงสีเดิม/ความเข้ม/ชื่อโซน อยู่ในแถบตัวเลือก (zone-bar.tsx)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { useEscLayer } from "@/components/modal/esc-layer";
import { shortcutKey } from "@/lib/shortcut-key";
import { AVATAR_H, AVATAR_W, type AvatarGender, type AvatarLayerCat, type AvatarPartLayer } from "@/lib/avatar-parts";
import { cleanFringe, combineMask, floodRegion, floodSimilar, maskPercent, WAND_EDGE_DEFAULT, WAND_TOL_DEFAULT } from "@/lib/avatar-cut";
import { ZONE_BACK, ZONE_VALUE_MASK, autoZonesFor, keepBack, keyUnmatched, withZone, type ColourMode, type ZoneInfo, type ZoneValue } from "@/lib/avatar-zones";
import { localRadii, localToStage, normDeg, placeTransform, resolvePlace, setSize, stageToLocal, type PartPlace, type PlaceFull, type Pt2 } from "@/lib/avatar-place";
import { urlToImageData } from "./cut-run";
import { TransformFrame } from "./place-part";
import { BaseViewToggle } from "./gender-pick";
import { FullBodyToggle, LayerPick } from "./layer-pick";
import { ZONE_RGB, ZoneBar } from "./zone-bar";

export type EditorTool = "move" | "erase" | "restore" | "select" | "wand" | "zone" | "back" | "hand" | "zoom";
type Paint = "erase" | "restore" | "zone" | "back";
export type PartEditorResult = { local: ImageData; lz: Uint8Array | null; place: PartPlace; changed: { px: boolean; z: boolean; place: boolean } };
type Pt = { x: number; y: number; h?: Pt2 };
type WandHow = "set" | "add" | "sub";
type Snap = { px?: Uint8ClampedArray; z?: Uint8Array | null; pl?: PlaceFull };
type Drag =
  | { k: "paint"; last: Pt2 } | { k: "handle"; i: number; sx: number; sy: number }
  | { k: "pan"; x: number; y: number; ox: number; oy: number } | { k: "pinch"; d: number; mx: number; my: number; s: number; ox: number; oy: number }
  | { k: "move"; x: number; y: number; from: PlaceFull } | null;
type View = { s: number; ox: number; oy: number };
const TB_KEY = "avatar-part-editor-toolbar";
const PV_KEY = "avatar-part-editor-preview";
/** สถานะล่าสุดของชิ้น (ส่งให้หน้าต่างตัวอย่างลอย) */
export type PartEditorState = { local: ImageData; lz: Uint8Array | null; place: PartPlace };
/** จุดสีโซนแบบย่อ (ใส่โซนในกรอบทันที) — สีเดียวกับลายทาง zone-bar.ZONE_RGB */
const ZONE_DOTS: [ZoneValue, string, string][] = [[1, "สีหลัก", "Main colour"], [2, "สีหลักเข้ม", "Main dark"], [3, "สีผิว", "Skin"], [4, "สีที่ 2", "Colour 2"], [5, "สีที่ 3", "Colour 3"], [0, "คงสีเดิม", "Keep colour"]];
const ZMIN = 0.5, ZMAX = 12;

function tracePath(x: CanvasRenderingContext2D, pts: Pt[], close: boolean) {
  if (!pts.length) return;
  const out = (a: Pt) => a.h ?? a;
  const inn = (b: Pt) => (b.h ? { x: 2 * b.x - b.h.x, y: 2 * b.y - b.h.y } : b);
  const seg = (a: Pt, b: Pt) => { const c1 = out(a), c2 = inn(b); x.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y); };
  x.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]);
  if (close && pts.length > 2) { seg(pts[pts.length - 1], pts[0]); x.closePath(); }
}

export function PartEditor({ title, nav, local, raw, zones, place, placeInit, baseSrc, bodyView, overlay, preview, previewKey, backOn = false, layer, fullBody, zonesOn = false, zoneMode = "cloth", dark, onDark, zoneInfo, onZoneInfo, colourMode, initialTool = "move", onCommit, onClose }: {
  /** ชื่อชิ้น (หัวจอ) */ title: string;
  /** ลำดับในคิว + ไปก่อนหน้า/ถัดไป (บันทึกก่อนไป) */ nav?: { label: string; onPrev: () => void; onNext: () => void };
  /** รูปชิ้นในพิกัดของตัวเอง (รอยลบ/คืน) · รูปเดิมขนาดเดียวกัน (null = คืนไม่ได้) · โซนในพิกัดเดียวกัน */
  local: ImageData; raw: ImageData | null; zones: Uint8Array | null;
  /** ตำแหน่งบนตัวละคร · ตำแหน่งเริ่ม (ปุ่ม กลับตำแหน่งเริ่ม) */ place: PartPlace; placeInit: PartPlace;
  /** ตัวเปล่าที่ใช้ตัด (ล้างพิกเซลตัว) */ baseSrc: string;
  /** ชิ้นทั้งสองเพศ → ปุ่มสลับดูบนตัวผู้หญิง/ผู้ชาย (ดูอย่างเดียว) */ bodyView?: { g: AvatarGender; onChange: (g: AvatarGender) => void };
  /** ตัวละครของฉันจาง ๆ ทับด้านบน */ overlay?: React.ReactNode;
  /** หน้าต่างตัวอย่างลอย: วาดตัวละครที่ใส่ชิ้นตามสถานะล่าสุด (อัปเดตเมื่อหยุดลาก ~0.3 วิ) */ preview?: (s: PartEditorState) => React.ReactNode;
  /** ค่าอื่นที่มีผลกับตัวอย่าง (ลำดับชั้น/ทับตัวทั้งหมด) — เปลี่ยน = วาดตัวอย่างใหม่ทันที */ previewKey?: string;
  /** พู่กันชั้นหลัง (จุดที่วาดหลังตัว/ผม · เก็บเป็นบิตในแผนที่โซน) */ backOn?: boolean;
  /** ลำดับชั้นของชิ้น (ตัวเลือกของเครื่องมือย้าย) */ layer?: { cat: AvatarLayerCat; value: AvatarPartLayer | undefined; onChange: (v: AvatarPartLayer | undefined) => void };
  /** ชุดทับตัวทั้งหมด (meta.full_body) */ fullBody?: { value: boolean; onChange: (v: boolean) => void };
  /** เปิดเครื่องมือโซนสี */ zonesOn?: boolean; zoneMode?: "cloth" | "hair" | "flat";
  dark?: number; onDark?: (v: number) => void; zoneInfo?: ZoneInfo; onZoneInfo?: (v: ZoneInfo | undefined) => void; colourMode?: ColourMode | null;
  initialTool?: EditorTool;
  /** ผลการแก้ (ตอน เสร็จ / ก่อนไปรายการอื่น · เฉพาะเมื่อมีของแก้) */ onCommit: (r: PartEditorResult) => void;
  onClose: () => void;
}) {
  const t = useT();
  const iw = local.width, ih = local.height, aspect = ih / iw;
  // ── ข้อมูลที่แก้ (ในพิกัดของชิ้น) ───────────────────────────────────────────────
  const work = useRef<ImageData>(new ImageData(new Uint8ClampedArray(local.data), iw, ih));
  const zw = useRef<Uint8Array | null>(zones ? Uint8Array.from(zones) : null);
  const [pl, setPl] = useState<PlaceFull>(() => resolvePlace(place, aspect));
  const plRef = useRef(pl); plRef.current = pl;
  const undoS = useRef<Snap[]>([]), redoS = useRef<Snap[]>([]);
  const changed = useRef({ px: false, z: false, place: false });
  const [rev, bump] = useState(0);
  // ── จอ ─────────────────────────────────────────────────────────────────────────
  const vp = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), zc = useRef<HTMLCanvasElement>(null), ov = useRef<HTMLCanvasElement>(null);
  const [vsz, setVsz] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ s: 1, ox: 0, oy: 0 });
  const viewRef = useRef(view); viewRef.current = view;
  const fitted = useRef(false);
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const [tool, setToolS] = useState<EditorTool>(initialTool);
  const [spaceHand, setSpaceHand] = useState(false);
  const eff: EditorTool = spaceHand ? "hand" : tool;
  const [size, setSizeB] = useState(16);
  const [lock, setLock] = useState(true);
  const [showChar, setShowChar] = useState(true);
  const [showZones, setShowZones] = useState(colourMode === "key");
  const [zoneVal, setZoneVal] = useState<ZoneValue>(1);
  /** พู่กันโซน: ระบาย · หรือ เลือกพื้นที่ (คลิกสีใกล้เคียง) แล้วกดสีโซน */
  const [zonePick, setZonePick] = useState(false);
  /** พู่กันชั้นหลัง: ใส่ / ลบ */
  const [backAdd, setBackAdd] = useState(true);
  const [warnN, setWarnN] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [askLeave, setAskLeave] = useState(false);
  // ── กรอบเลือก (พิกัดของชิ้น) ───────────────────────────────────────────────────
  const [pts, setPts] = useState<Pt[]>([]);
  const [closed, setClosed] = useState(false);
  const [inv, setInv] = useState(false);
  const [wandM, setWandM] = useState<Uint8Array | null>(null);
  const wandHist = useRef<(Uint8Array | null)[]>([]);
  const [wandHow, setWandHow] = useState<WandHow>("set");
  const [wandKind, setWandKind] = useState<"similar" | "outline">("similar");
  const [tol, setTol] = useState(WAND_TOL_DEFAULT);
  const [contig, setContig] = useState(true);
  const [edge, setEdge] = useState(WAND_EDGE_DEFAULT);
  const [gaps, setGaps] = useState(1);
  const hoverEdge = useRef<Int32Array | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phase = useRef(0);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const mask = useRef<Uint8Array | null>(null);
  const selCv = useRef<HTMLCanvasElement | null>(null);
  const hasSel = (closed && pts.length >= 3) || !!wandM;
  const selPct = useMemo(() => (wandM ? maskPercent(inv ? wandM.map((v) => (v ? 0 : 1)) : wandM, work.current.data) : null), [wandM, inv]);   // eslint-disable-line react-hooks/exhaustive-deps
  const mouse = useRef<Pt2 | null>(null);   // พิกัดตัวละคร
  const drag = useRef<Drag>(null);
  const touches = useRef(new Map<number, Pt2>());
  const baseCv = useRef<HTMLCanvasElement | null>(null);
  const dirty = () => changed.current.px || changed.current.z || changed.current.place;

  // ── วาด ───────────────────────────────────────────────────────────────────────
  const drawZones = () => {
    const c = zc.current, z = zw.current; if (!c) return;
    const x = c.getContext("2d")!; x.clearRect(0, 0, iw, ih);
    const showBack = eff === "back";
    if (!z || ((!showZones || !zonesOn) && !showBack)) { setWarnN(0); return; }
    const im = x.createImageData(iw, ih), o = im.data, a = work.current.data;
    if (showBack) {   // ชั้นหลัง = ลายทแยงเทาเข้ม · ส่วนหน้า = ไม่มีลาย
      for (let p = 0; p < z.length; p++) {
        if (!(z[p] & ZONE_BACK) || a[p * 4 + 3] < 24) continue;
        const px = p % iw, py = (p / iw) | 0, i = p * 4, on = (px + py) % 5 < 2;
        o[i] = 30; o[i + 1] = 41; o[i + 2] = 59; o[i + 3] = on ? 200 : 70;
      }
      setWarnN(0); x.putImageData(im, 0, 0); return;
    }
    const warn = colourMode === "key" ? keyUnmatched(a, z) : null; let wn = 0;
    for (let p = 0; p < z.length; p++) {
      const v = z[p] & ZONE_VALUE_MASK; if (!v || a[p * 4 + 3] < 24) continue;
      const rgb = ZONE_RGB[v]; const px = p % iw, py = (p / iw) | 0, on = (px + py) % 6 < 2, i = p * 4;
      o[i] = rgb[0]; o[i + 1] = rgb[1]; o[i + 2] = rgb[2]; o[i + 3] = on ? 190 : 45;
    }
    if (warn) for (let p = 0; p < warn.length; p++) {
      if (!warn[p]) continue; wn++;
      const px = p % iw, py = (p / iw) | 0, i = p * 4, on = (px - py + 600) % 4 < 2;
      o[i] = 220; o[i + 1] = 38; o[i + 2] = 38; o[i + 3] = on ? 230 : 90;
    }
    setWarnN(wn); x.putImageData(im, 0, 0);
  };
  const paint = () => { cv.current?.getContext("2d")?.putImageData(work.current, 0, 0); drawZones(); };
  useEffect(() => { paint(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(drawZones, [showZones, eff]);   // eslint-disable-line react-hooks/exhaustive-deps

  // กรอบที่เลือก → หน้ากาก (1 = อยู่ในกรอบ) + ภาพกรอบไม้กายสิทธิ์
  useEffect(() => {
    if (wandM) {
      const m = inv ? wandM.map((v) => (v ? 0 : 1)) : wandM; mask.current = m;
      const c = selCv.current ?? (selCv.current = document.createElement("canvas")); c.width = iw; c.height = ih;
      const x = c.getContext("2d")!, im = x.createImageData(iw, ih), o = im.data;
      for (let p = 0; p < m.length; p++) {
        if (!m[p]) continue; const px = p % iw, i = p * 4;
        const e = (px > 0 && !m[p - 1]) || (px < iw - 1 && !m[p + 1]) || (p >= iw && !m[p - iw]) || (p + iw < m.length && !m[p + iw]);
        o[i] = 37; o[i + 1] = 99; o[i + 2] = 235; o[i + 3] = e ? 255 : 46;
      }
      x.putImageData(im, 0, 0); return;
    }
    if (!closed || pts.length < 3) { mask.current = null; return; }
    const c = document.createElement("canvas"); c.width = iw; c.height = ih;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.beginPath(); if (inv) x.rect(0, 0, iw, ih); tracePath(x, pts, true); x.fill(inv ? "evenodd" : "nonzero");
    const d = x.getImageData(0, 0, iw, ih).data, m = new Uint8Array(iw * ih);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    mask.current = m;
  }, [closed, inv, pts, iw, ih, wandM]);

  /** ชั้นบนสุด (ขนาดจอ): กรอบเลือก · เส้นปากกา · มดเดิน · วงแปรง */
  const drawOverlay = () => {
    const c = ov.current; if (!c) return;
    const { s, ox, oy } = viewRef.current, P = plRef.current;
    const x = c.getContext("2d")!; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
    x.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);   // พิกัดตัวละคร
    const lw = 1 / s;
    const tr = placeTransform(P, iw, ih);
    const inLocal = (fn: () => void) => { x.save(); x.translate(tr.tx, tr.ty); x.rotate(tr.rad); x.scale(tr.sx, tr.sy); x.translate(-iw / 2, -ih / 2); x.imageSmoothingEnabled = false; fn(); x.restore(); };
    if (wandM && selCv.current) inLocal(() => x.drawImage(selCv.current!, 0, 0));
    const he = hoverEdge.current;
    if (he && (eff === "wand" || (eff === "zone" && zonePick))) inLocal(() => { for (let k = 0; k < he.length; k++) { const p = he[k], px = p % iw, py = (p - px) / iw; x.fillStyle = ((px + py + phase.current) >> 2) & 1 ? "#111827" : "#ffffff"; x.fillRect(px, py, 1, 1); } });
    if (pts.length) {
      const S = (q: Pt2) => localToStage(q, P, iw, ih);
      const sp: Pt[] = pts.map((q) => ({ ...S(q), ...(q.h ? { h: S(q.h) } : {}) }));
      if (closed) { x.save(); x.beginPath(); if (inv) x.rect(-4000, -4000, 8000, 8000); tracePath(x, sp, true); x.fillStyle = "rgba(37,99,235,0.10)"; x.fill(inv ? "evenodd" : "nonzero"); x.restore(); }
      x.beginPath(); tracePath(x, sp, closed);
      if (!closed && mouse.current && eff === "select") x.lineTo(mouse.current.x, mouse.current.y);
      x.lineWidth = 2.5 * lw; x.strokeStyle = "#fff"; x.setLineDash([]); x.stroke();
      x.lineWidth = 1.5 * lw; x.strokeStyle = "#2563eb"; x.setLineDash([5 * lw, 4 * lw]); x.stroke(); x.setLineDash([]);
      if (!closed) for (const [i, p] of sp.entries()) {
        if (p.h) { x.beginPath(); x.moveTo(2 * p.x - p.h.x, 2 * p.y - p.h.y); x.lineTo(p.h.x, p.h.y); x.lineWidth = lw; x.strokeStyle = "#93c5fd"; x.stroke(); x.fillStyle = "#93c5fd"; x.beginPath(); x.arc(p.h.x, p.h.y, 3 * lw, 0, 7); x.fill(); }
        const q = (i === 0 ? 8 : 6) * lw; x.fillStyle = i === 0 ? "#fff" : "#2563eb"; x.strokeStyle = "#2563eb"; x.lineWidth = lw;
        x.fillRect(p.x - q / 2, p.y - q / 2, q, q); x.strokeRect(p.x - q / 2, p.y - q / 2, q, q);
      }
    }
    if (mouse.current && (eff === "erase" || eff === "restore" || eff === "zone" || eff === "back")) {
      const m = mouse.current, r = size / 2;
      x.beginPath(); x.arc(m.x, m.y, r, 0, 7); x.lineWidth = 2.5 * lw; x.strokeStyle = "#fff"; x.stroke();
      x.lineWidth = 1.2 * lw; x.strokeStyle = eff === "erase" ? "#111827" : eff === "zone" ? (zoneVal ? `rgb(${ZONE_RGB[zoneVal].join(",")})` : "#64748b") : "#ea580c"; x.stroke();
      x.beginPath(); x.arc(m.x, m.y, 1.4 * lw, 0, 7); x.fillStyle = "#111827"; x.fill();
    }
  };
  useEffect(drawOverlay);

  // ขนาดจอ → พอดีจอครั้งแรก
  /** พอดีจอ (เว้นด้านบนให้แถบตัวเลือกบนจอใหญ่) */
  const fit = (w = vsz.w, h = vsz.h) => { if (!w || !h) return; const top = 0, pad = 20, s = Math.min((w - pad * 2) / AVATAR_W, (h - top - pad * 2) / AVATAR_H); setView({ s, ox: (w - AVATAR_W * s) / 2, oy: top + pad + (h - top - pad * 2 - AVATAR_H * s) / 2 }); };
  useEffect(() => {
    const el = vp.current; if (!el) return;
    const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; setVsz({ w, h }); if (!fitted.current && w && h) { fitted.current = true; fit(w, h); } });
    ro.observe(el); return () => ro.disconnect();
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // แถบตัวเลือกเปลี่ยนความสูง (เปลี่ยนเครื่องมือ) → ผืนแต่งเลื่อน → ชดเชยให้ชิ้นอยู่ที่เดิมบนจอ
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panelRef.current; if (!el) return;
    let prev = el.offsetHeight;
    const ro = new ResizeObserver(() => {
      const h = el.offsetHeight, d = h - prev; prev = h;
      if (!d || getComputedStyle(el).position !== "static") return;
      // ชิ้นอยู่ที่เดิมบนจอ · แต่ถ้าจะถูกแถบตัวเลือกบัง (ขอบบนชิ้นหลุดขึ้นไป) → เลื่อนลงให้เห็นทั้งชิ้น
      const p = plRef.current, top = Math.min(...[[0, 0], [iw, 0], [0, ih], [iw, ih]].map(([x, y]) => localToStage({ x, y }, p, iw, ih).y));
      setView((v) => ({ ...v, oy: Math.max(v.oy - d, 12 - top * v.s) }));
    });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const fitS = vsz.w ? Math.min((vsz.w - 48) / AVATAR_W, (vsz.h - 48) / AVATAR_H) : 1;
  /** ซูมโดยคงจุด (sx, sy บนจอ) ไว้ที่เดิม */
  const zoomAt = (ns: number, sx: number, sy: number) => {
    const v = viewRef.current, s = Math.max(fitS * ZMIN, Math.min(fitS * ZMAX, ns));
    const X = (sx - v.ox) / v.s, Y = (sy - v.oy) / v.s;
    setView({ s, ox: sx - X * s, oy: sy - Y * s });
  };
  const zoomBy = (k: number) => zoomAt(viewRef.current.s * k, vsz.w / 2, vsz.h / 2);
  useEffect(() => { let live = true; urlToImageData(baseSrc).then((d) => { if (!live) return; const c = document.createElement("canvas"); c.width = AVATAR_W; c.height = AVATAR_H; c.getContext("2d")!.putImageData(d, 0, 0); baseCv.current = c; }).catch(() => {}); return () => { live = false; }; }, [baseSrc]);

  // ── พิกัด ─────────────────────────────────────────────────────────────────────
  const toStage = (cx: number, cy: number): Pt2 => { const r = vp.current!.getBoundingClientRect(), v = viewRef.current; return { x: (cx - r.left - v.ox) / v.s, y: (cy - r.top - v.oy) / v.s }; };
  const toLocal = (q: Pt2) => stageToLocal(q, plRef.current, iw, ih);

  // ── ย้อน/ทำซ้ำ ───────────────────────────────────────────────────────────────
  const snap = (f: { px?: boolean; z?: boolean; pl?: boolean }): Snap => ({
    ...(f.px ? { px: new Uint8ClampedArray(work.current.data) } : {}), ...(f.z ? { z: zw.current ? Uint8Array.from(zw.current) : null } : {}), ...(f.pl ? { pl: plRef.current } : {}),
  });
  const pushUndo = (f: { px?: boolean; z?: boolean; pl?: boolean }) => {
    undoS.current.push(snap(f)); if (undoS.current.length > 30) undoS.current.shift(); redoS.current = [];
    if (f.px) changed.current.px = true; if (f.z) changed.current.z = true; if (f.pl) changed.current.place = true;
    bump((n) => n + 1);
  };
  const apply = (e: Snap) => {
    if (e.px) work.current = new ImageData(e.px as Uint8ClampedArray<ArrayBuffer>, iw, ih);
    if (e.z !== undefined) zw.current = e.z;
    if (e.pl) setPl(e.pl);
    paint(); bump((n) => n + 1);
  };
  const swap = (from: React.MutableRefObject<Snap[]>, to: React.MutableRefObject<Snap[]>) => {
    const e = from.current.pop(); if (!e) return;
    to.current.push(snap({ px: !!e.px, z: e.z !== undefined, pl: !!e.pl })); apply(e);
  };
  const undo = () => {
    if (eff === "select" && pts.length) { if (closed) { setClosed(false); setInv(false); } else setPts((p) => p.slice(0, -1)); return; }
    if (eff === "wand" && wandHist.current.length) { setInv(false); setWandM(wandHist.current.pop() ?? null); return; }
    swap(undoS, redoS);
  };
  const redo = () => swap(redoS, undoS);
  const commitPlace = (n: PlaceFull, from: PlaceFull) => {
    const r = (v: number) => Math.round(v * 10) / 10;
    const rn = { ...n, cx: r(n.cx), top: r(n.top), w: r(n.w), h: r(n.h), rot: r(n.rot) };
    if (JSON.stringify(rn) === JSON.stringify(from)) { setPl(from); return; }
    undoS.current.push({ pl: from }); if (undoS.current.length > 30) undoS.current.shift(); redoS.current = []; changed.current.place = true;
    setPl(rn); bump((k) => k + 1);
  };

  // ── พู่กัน (หัวแปรงกลมบนจอ = วงรีในพิกัดของชิ้น) ─────────────────────────────
  const ensureZones = () => { if (!zw.current) zw.current = autoZonesFor(work.current.data, zoneMode, colourMode, iw); return zw.current; };
  const dab = (c: Pt2, how: Paint) => {
    const d = work.current.data, s = raw?.data, m = mask.current, { rx, ry } = localRadii(size / 2, plRef.current, iw, ih), z = how === "zone" || how === "back" ? ensureZones() : null;
    for (let y = Math.max(0, Math.floor(c.y - ry)); y < Math.min(ih, Math.ceil(c.y + ry)); y++)
      for (let x = Math.max(0, Math.floor(c.x - rx)); x < Math.min(iw, Math.ceil(c.x + rx)); x++) {
        if (((x + 0.5 - c.x) / rx) ** 2 + ((y + 0.5 - c.y) / ry) ** 2 > 1) continue;
        const p = y * iw + x; if (m && !m[p]) continue;
        const i = p * 4;
        if (z) z[p] = how === "back" ? (backAdd ? z[p] | ZONE_BACK : z[p] & ZONE_VALUE_MASK) : withZone(z[p], zoneVal);
        else if (how === "erase") d[i + 3] = 0;
        else if (s) { d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = s[i + 3]; }
      }
  };
  const stroke = (a: Pt2, b: Pt2, how: Paint) => {
    const { rx, ry } = localRadii(size / 2, plRef.current, iw, ih);
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.5, Math.min(rx, ry) / 2)));
    for (let k = 1; k <= n; k++) dab({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }, how);
    paint();
  };
  const fillZoneWith = (v: ZoneValue) => { const m = mask.current; if (!m) return; pushUndo({ z: true }); const z = ensureZones(); for (let p = 0; p < m.length; p++) if (m[p]) z[p] = withZone(z[p], v); setShowZones(true); paint(); };
  /** ใส่/ลบ ชั้นหลังในกรอบ */
  const fillBack = (add: boolean) => { const m = mask.current; if (!m) return; pushUndo({ z: true }); const z = ensureZones(); for (let p = 0; p < m.length; p++) if (m[p]) z[p] = add ? z[p] | ZONE_BACK : z[p] & ZONE_VALUE_MASK; paint(); };
  const fillSel = (how: Paint) => {
    const m = mask.current; if (!m) return;
    pushUndo(how === "zone" ? { z: true } : { px: true });
    const d = work.current.data, s = raw?.data, z = how === "zone" ? ensureZones() : null;
    for (let p = 0; p < m.length; p++) {
      if (!m[p]) continue; const i = p * 4;
      if (z) z[p] = withZone(z[p], zoneVal); else if (how === "erase") d[i + 3] = 0; else if (s) { d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = s[i + 3]; }
    }
    if (how === "zone") setShowZones(true);
    paint();
  };
  /** ตัวเปล่าใต้ชิ้น ในพิกัดของชิ้น (เทียบสีผิวตอนล้างคราบ) */
  const baseLocal = () => {
    const b = baseCv.current; if (!b) return null;
    const c = document.createElement("canvas"); c.width = iw; c.height = ih;
    const x = c.getContext("2d", { willReadFrequently: true })!, tr = placeTransform(plRef.current, iw, ih);
    x.translate(iw / 2, ih / 2); x.scale(1 / tr.sx, 1 / tr.sy); x.rotate(-tr.rad); x.translate(-tr.tx, -tr.ty); x.drawImage(b, 0, 0);
    return x.getImageData(0, 0, iw, ih).data;
  };
  const clean = () => {
    pushUndo({ px: true });
    const n = cleanFringe(work.current.data, iw, ih, { base: baseLocal(), mask: mask.current });
    if (!n) { const e = undoS.current.pop(); if (e) apply(e); }
    paint();
    setMsg(n ? t(`ลบคราบที่ขอบไป ${n.toLocaleString()} จุด · ไม่ถูกใจกด ย้อนกลับ`, `Removed ${n.toLocaleString()} fringe pixels. Press Undo if it went too far.`) : t("ไม่พบคราบที่ขอบ", "No fringe found"));
  };
  const zonesAll = (how: "auto" | "keep") => { pushUndo({ z: true }); zw.current = keepBack(how === "auto" ? autoZonesFor(work.current.data, zoneMode, colourMode, iw) : new Uint8Array(iw * ih), zw.current); setShowZones(true); paint(); };

  // ── ไม้กายสิทธิ์ ─────────────────────────────────────────────────────────────
  const regionAt = (p: Pt2) => wandKind === "similar" || eff === "zone"
    ? floodSimilar(work.current.data, iw, ih, p.x, p.y, { tol, contiguous: contig })
    : floodRegion(work.current.data, iw, ih, p.x, p.y, { threshold: edge, closeGaps: gaps });
  const clearHover = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = null; if (hoverEdge.current) { hoverEdge.current = null; setHoverPct(null); } };
  const hoverAt = (p: Pt2) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      if (p.x < 0 || p.y < 0 || p.x >= iw || p.y >= ih) { clearHover(); api.current.drawOverlay(); return; }
      const r = regionAt(p), edges: number[] = [];
      for (let q = 0; q < r.length; q++) {
        if (!r[q]) continue; const qx = q % iw;
        if (qx === 0 || qx === iw - 1 || q < iw || q >= r.length - iw || !r[q - 1] || !r[q + 1] || !r[q - iw] || !r[q + iw]) edges.push(q);
      }
      hoverEdge.current = edges.length ? Int32Array.from(edges) : null;
      setHoverPct(edges.length ? maskPercent(r, work.current.data) : null);
      api.current.drawOverlay();
    }, 60);
  };
  const wandAt = (p: Pt2, how: WandHow) => {
    const r = regionAt(p);
    let n = 0; for (let i = 0; i < r.length; i++) n += r[i];
    if (!n) { setMsg(t("คลิกโดนช่องว่างหรือเส้นขอบ ลองคลิกในพื้นที่สี", "That spot is empty or an outline. Click inside a coloured area.")); return; }
    setMsg(maskPercent(r, work.current.data) > 60 ? (wandKind === "similar" ? t("เลือกเกือบทั้งชิ้น ลองลดความคลาดเคลื่อน", "That selects almost the whole part. Try a lower tolerance.")
      : t("เลือกเกือบทั้งชิ้น อาจรั่วผ่านเส้นขาด ลองเปิด ปิดรอยรั่วเส้นขาด หรือใช้โหมด สีใกล้เคียง", "That selects almost the whole part and may have leaked through a gap. Try Close gaps or the Similar colour mode.")) : null);
    const prev = inv && wandM ? wandM.map((v) => (v ? 0 : 1)) : wandM;
    wandHist.current.push(wandM); if (wandHist.current.length > 40) wandHist.current.shift();
    if (pts.length) { setPts([]); setClosed(false); }
    setInv(false); setWandM(combineMask(prev, r, how));
  };
  const closeSel = () => { if (pts.length >= 3) setClosed(true); };
  const clearSel = () => { setPts([]); setClosed(false); setInv(false); setWandM(null); wandHist.current = []; };

  // ── ผลลัพธ์ · ออก ─────────────────────────────────────────────────────────────
  const result = (): PartEditorResult => ({ local: new ImageData(new Uint8ClampedArray(work.current.data), iw, ih), lz: zw.current ? Uint8Array.from(zw.current) : null, place: plRef.current, changed: { ...changed.current } });
  const done = () => { if (dirty()) onCommit(result()); onClose(); };
  const leave = () => { if (dirty()) setAskLeave(true); else onClose(); };
  const go = (fn: () => void) => { if (dirty()) onCommit(result()); fn(); };
  const setTool = (k: EditorTool) => { if (k !== "select" && !closed && pts.length) setPts([]); setToolS(k); setMsg(null); if (k !== "wand") clearHover(); };

  // ── คีย์ลัด (อ่านค่าล่าสุดผ่าน ref) ─────────────────────────────────────────────
  const api = useRef({ undo, redo, closeSel, clearSel, leave, setTool, drawOverlay, go, eff, pts, closed, hasSel, zonesOn, nav, pl, commitPlace });
  api.current = { undo, redo, closeSel, clearSel, leave, setTool, drawOverlay, go, eff, pts, closed, hasSel, zonesOn, nav, pl, commitPlace };
  const isTop = useEscLayer(true);
  useEffect(() => {
    const typing = (e: KeyboardEvent) => { const el = e.target as HTMLElement | null; return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable); };
    const down = (e: KeyboardEvent) => {
      if (!isTop()) return;
      const a = api.current, k = shortcutKey(e);
      if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y")) { e.preventDefault(); if (k === "y" || e.shiftKey) a.redo(); else a.undo(); return; }
      if (e.key === "Escape") { e.preventDefault(); if (a.pts.length || a.hasSel) a.clearSel(); else a.leave(); return; }
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Space") { e.preventDefault(); setSpaceHand(true); return; }
      if (e.code === "BracketLeft") { e.preventDefault(); setSizeB((s) => Math.max(2, s - 2)); return; }
      if (e.code === "BracketRight") { e.preventDefault(); setSizeB((s) => Math.min(120, s + 2)); return; }
      if (e.key === "Enter" && a.eff === "select" && !a.closed) { e.preventDefault(); a.closeSel(); return; }
      if (e.key === "Backspace" && a.eff === "select" && !a.closed && a.pts.length) { e.preventDefault(); setPts((p) => p.slice(0, -1)); return; }
      if (e.key.startsWith("Arrow")) {
        if (a.eff === "move") {
          const s = e.shiftKey ? 5 : 1, d = e.key === "ArrowLeft" ? [-s, 0] : e.key === "ArrowRight" ? [s, 0] : e.key === "ArrowUp" ? [0, -s] : [0, s];
          e.preventDefault(); a.commitPlace({ ...a.pl, cx: a.pl.cx + d[0], top: a.pl.top + d[1] }, a.pl); return;
        }
        if (a.nav && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); const n = a.nav; a.go(e.key === "ArrowLeft" ? n.onPrev : n.onNext); }
        return;
      }
      const map: Record<string, EditorTool> = { v: "move", e: "erase", r: "restore", p: "select", w: "wand", z: "zone", b: "back", h: "hand" };
      const tk = map[k ?? ""]; if (tk && (tk !== "zone" || a.zonesOn) && (tk !== "back" || backOn) && (tk !== "restore" || raw)) { e.preventDefault(); a.setTool(tk); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") setSpaceHand(false); };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [isTop, raw]);
  // มดเดิน
  useEffect(() => {
    if (tool !== "wand") { hoverEdge.current = null; setHoverPct(null); return; }
    const id = setInterval(() => { if (hoverEdge.current) { phase.current = (phase.current + 1) % 8; api.current.drawOverlay(); } }, 140);
    return () => clearInterval(id);
  }, [tool]);
  // ลูกกลิ้ง
  useEffect(() => {
    const el = vp.current; if (!el) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect(), a = api.current;
      // Ctrl/Cmd + ลูกกลิ้ง (จีบนิ้วบนแทร็กแพดส่ง ctrlKey มาเอง) = ซูมภาพ · ไม่เคยย่อ/ขยายชิ้น
      if (e.ctrlKey || e.metaKey) { zoomAt(viewRef.current.s * Math.exp(-e.deltaY * 0.0025), e.clientX - r.left, e.clientY - r.top); return; }
      // ลูกกลิ้ง = เลื่อนขึ้น/ลง · Shift = ซ้าย/ขวา (เมาส์ทั่วไปส่งแค่ deltaY ตอนกด Shift)
      const k = e.deltaMode === 1 ? 16 : 1;
      const dx = (e.shiftKey ? e.deltaX || e.deltaY : e.deltaX) * k, dy = (e.shiftKey ? 0 : e.deltaY) * k;
      setView((v) => ({ ...v, ox: v.ox - dx, oy: v.oy - dy }));
    };
    el.addEventListener("wheel", h, { passive: false }); return () => el.removeEventListener("wheel", h);
  });   // eslint-disable-line react-hooks/exhaustive-deps

  // ── ตัวชี้ ────────────────────────────────────────────────────────────────────
  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = vp.current!.getBoundingClientRect();
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) {
        if (drag.current?.k === "paint") { const u = undoS.current.pop(); if (u) apply(u); }
        if (drag.current?.k === "move") setPl(drag.current.from);
        const [a, b] = [...touches.current.values()], v = viewRef.current;
        drag.current = { k: "pinch", d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top, s: v.s, ox: v.ox, oy: v.oy }; return;
      }
    }
    const v = viewRef.current;
    if (e.button === 1 || eff === "hand") { e.preventDefault(); drag.current = { k: "pan", x: e.clientX, y: e.clientY, ox: v.ox, oy: v.oy }; return; }
    if (e.button !== 0) return;
    const sp = toStage(e.clientX, e.clientY); mouse.current = sp;
    const p = toLocal(sp);
    if (eff === "zoom") { zoomAt(v.s * (e.altKey ? 0.5 : 2), e.clientX - r.left, e.clientY - r.top); return; }
    if (eff === "move") { drag.current = { k: "move", x: e.clientX, y: e.clientY, from: plRef.current }; return; }
    if (eff === "wand") { wandAt(p, e.altKey ? "sub" : e.shiftKey ? "add" : wandHow); return; }
    if (eff === "zone" && zonePick) { wandAt(p, e.altKey ? "sub" : e.shiftKey ? "add" : "set"); return; }
    if (eff === "select") {
      if (closed) { setPts([p]); setClosed(false); setInv(false); drag.current = { k: "handle", i: 0, sx: e.clientX, sy: e.clientY }; return; }
      if (pts.length >= 3) { const f = localToStage(pts[0], plRef.current, iw, ih); if (Math.hypot(sp.x - f.x, sp.y - f.y) * v.s < 12) { closeSel(); return; } }
      drag.current = { k: "handle", i: pts.length, sx: e.clientX, sy: e.clientY };
      setPts([...pts, p]); return;
    }
    if (eff === "restore" && !raw) return;
    if (eff === "zone") { ensureZones(); setShowZones(true); }
    if (eff === "back") ensureZones();
    pushUndo(eff === "zone" || eff === "back" ? { z: true } : { px: true });
    drag.current = { k: "paint", last: p }; stroke(p, p, eff as Paint);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const sp = toStage(e.clientX, e.clientY); mouse.current = sp;
    const d = drag.current;
    if ((eff === "wand" || (eff === "zone" && zonePick)) && e.pointerType !== "touch" && !d) hoverAt(toLocal(sp));
    if (d?.k === "pinch") {
      const vals = [...touches.current.values()]; if (vals.length < 2) return;
      const r = vp.current!.getBoundingClientRect(), dist = Math.hypot(vals[0].x - vals[1].x, vals[0].y - vals[1].y);
      const mx = (vals[0].x + vals[1].x) / 2 - r.left, my = (vals[0].y + vals[1].y) / 2 - r.top;
      const s = Math.max(fitS * ZMIN, Math.min(fitS * ZMAX, d.s * (dist / Math.max(1, d.d))));
      const X = (d.mx - d.ox) / d.s, Y = (d.my - d.oy) / d.s;
      setView({ s, ox: mx - X * s, oy: my - Y * s }); return;
    }
    if (d?.k === "pan") { setView((v) => ({ ...v, ox: d.ox + (e.clientX - d.x), oy: d.oy + (e.clientY - d.y) })); return; }
    if (d?.k === "move") { const v = viewRef.current; setPl({ ...d.from, cx: d.from.cx + (e.clientX - d.x) / v.s, top: d.from.top + (e.clientY - d.y) / v.s }); return; }
    if (d?.k === "handle") { if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) { const p = toLocal(sp); setPts((ps) => ps.map((q, j) => (j === d.i ? { ...q, h: p } : q))); } else drawOverlay(); return; }
    if (d?.k === "paint") { const p = toLocal(sp); stroke(d.last, p, eff as Paint); drag.current = { k: "paint", last: p }; }
    drawOverlay();
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    touches.current.delete(e.pointerId);
    const d = drag.current;
    if (d?.k === "move") commitPlace(plRef.current, d.from);
    if (d?.k !== "pinch" || touches.current.size === 0) drag.current = null;
    bump((n) => n + 1);
  };

  // ── แถบเครื่องมือลอย (ลากที่จับ · จำตำแหน่ง) ───────────────────────────────────
  const [tbPos, setTbPos] = useState<Pt2>(() => { try { const v = JSON.parse(localStorage.getItem(TB_KEY) ?? "null"); if (v && typeof v.x === "number" && typeof v.y === "number") return v; } catch { /* ใช้ค่าเริ่ม */ } return { x: 12, y: 12 }; });
  const tbDrag = useRef<{ x: number; y: number; from: Pt2 } | null>(null);

  // ── หน้าต่างตัวอย่างลอย (ลากที่หัว · จำตำแหน่ง/เปิดปิด) ─────────────────────────
  const [pvOpen, setPvOpen] = useState(() => { try { return localStorage.getItem(PV_KEY + "-open") !== "0"; } catch { return true; } });
  const [pvPos, setPvPos] = useState<Pt2 | null>(() => { try { const v = JSON.parse(localStorage.getItem(PV_KEY) ?? "null"); if (v && typeof v.x === "number" && typeof v.y === "number") return v; } catch { /* ค่าเริ่ม */ } return null; });
  const pvDrag = useRef<{ x: number; y: number; from: Pt2 } | null>(null);
  const [pv, setPv] = useState<PartEditorState | null>(null);
  useEffect(() => {
    if (!preview || !pvOpen) return;
    const h = setTimeout(() => setPv({ local: new ImageData(new Uint8ClampedArray(work.current.data), iw, ih), lz: zw.current ? Uint8Array.from(zw.current) : null, place: plRef.current }), 300);
    return () => clearTimeout(h);
  }, [rev, pl, preview, pvOpen, iw, ih]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pvNode = useMemo(() => (pv && preview ? preview(pv) : null), [pv, dark, zoneInfo, bodyView?.g, previewKey]);
  const pvSetOpen = (v: boolean) => { setPvOpen(v); try { localStorage.setItem(PV_KEY + "-open", v ? "1" : "0"); } catch { /* ไม่เป็นไร */ } };
  const pvClamp = (p: Pt2): Pt2 => { const r = vp.current?.getBoundingClientRect(); return r ? { x: Math.max(0, Math.min(r.width - 120, p.x)), y: Math.max(0, Math.min(r.height - 60, p.y)) } : p; };
  const pvAt: Pt2 = pvPos ?? { x: Math.max(0, vsz.w - 236), y: 12 };
  const tbClamp = (q: Pt2) => ({ x: Math.max(4, Math.min(Math.max(4, vsz.w - 64), q.x)), y: Math.max(4, Math.min(Math.max(4, vsz.h - 120), q.y)) });

  const TOOLS: { k: EditorTool; ic: string; th: string; en: string; key?: string; hide?: boolean }[] = [
    { k: "move", ic: "pointer", th: "ย้าย/แปลงร่าง", en: "Move / transform", key: "V" },
    { k: "erase", ic: "eraser", th: "ยางลบ", en: "Eraser", key: "E" },
    { k: "restore", ic: "brush", th: "คืนส่วนที่ลบ", en: "Restore", key: "R", hide: !raw },
    { k: "select", ic: "vector-bezier", th: "ปากกาเลือก", en: "Pen selection", key: "P" },
    { k: "wand", ic: "wand", th: "ไม้กายสิทธิ์", en: "Magic wand", key: "W" },
    { k: "zone", ic: "palette", th: "พู่กันโซนสี", en: "Zone brush", key: "Z", hide: !zonesOn },
    { k: "back", ic: "stack-2", th: "ชั้นหลัง (ส่วนที่อยู่หลังตัว/ผม)", en: "Back layer (parts behind body/hair)", key: "B", hide: !backOn },
    { k: "hand", ic: "hand-stop", th: "มือ (เลื่อนภาพ) · เว้นวรรคค้าง", en: "Hand (pan) · hold Space", key: "H" },
    { k: "zoom", ic: "zoom-in", th: "ซูม · คลิก = ขยาย · Alt+คลิก = ย่อ · Ctrl+ลูกกลิ้ง", en: "Zoom · click zooms in · Alt+click zooms out · Ctrl+wheel" },
  ];
  const toolBtn = (x: (typeof TOOLS)[number]) => (
    <button key={x.k} type="button" onClick={() => setTool(x.k)} aria-pressed={tool === x.k} title={`${t(x.th, x.en)}${x.key ? ` (${x.key})` : ""}`} aria-label={t(x.th, x.en)}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-lg ${tool === x.k ? "bg-blue-600 text-white" : "text-slate-200 hover:bg-white/10"}`}><Icon name={x.ic} /></button>
  );

  // ── แถบตัวเลือก ──────────────────────────────────────────────────────────────
  const chip = (on: boolean) => `inline-flex h-9 items-center gap-1 rounded-full border px-3 text-xs disabled:opacity-40 ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;
  const seg = (on: boolean) => `h-9 px-3 ${on ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-50"}`;
  const numCls = "h-9 w-16 rounded-md border border-slate-300 px-1.5 text-xs tabular-nums";
  const sizeUi = (
    <label className="flex items-center gap-1 text-xs text-slate-600">{t("ขนาดแปรง", "Brush size")}
      <input type="range" min={2} max={120} step={1} value={size} onChange={(e) => setSizeB(+e.target.value)} className="w-28" />
      <span className="w-7 tabular-nums">{size}</span>
    </label>
  );
  const selUi = hasSel && <>
    <button type="button" className={chip(false)} onClick={() => fillSel("erase")}><Icon name="trash-x" /> {t("ลบทั้งในกรอบ", "Erase inside")}</button>
    {raw && <button type="button" className={chip(false)} onClick={() => fillSel("restore")}><Icon name="brush" /> {t("คืนทั้งในกรอบ", "Restore inside")}</button>}
    {zonesOn && eff !== "zone" && (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white py-0.5 pl-2.5 pr-1 text-xs text-slate-600">{t("ใส่โซนในกรอบ", "Fill zone inside")}
        {ZONE_DOTS.map(([v, th, en]) => (
          <button key={v} type="button" onClick={() => { setZoneVal(v); fillZoneWith(v); }} title={t(th, en)} aria-label={`${t("ใส่โซนในกรอบ", "Fill zone inside")}: ${t(th, en)}`}
            className={`flex h-8 w-8 items-center justify-center rounded-full hover:bg-slate-100 ${zoneVal === v ? "ring-2 ring-blue-500" : ""}`}>
            <span className="h-4 w-4 rounded-full border border-white shadow ring-1 ring-slate-300" style={{ background: v ? `rgb(${ZONE_RGB[v].join(",")})` : "repeating-linear-gradient(45deg,#fff 0 3px,#cbd5e1 3px 5px)" }} />
          </button>
        ))}
      </span>
    )}
    <button type="button" className={chip(inv)} onClick={() => setInv((v) => !v)}><Icon name="arrows-exchange" /> {t("กลับด้านกรอบ", "Invert")}</button>
    <button type="button" className={chip(false)} onClick={clearSel}><Icon name="x" /> {t("ยกเลิกกรอบ", "Clear selection")}</button>
  </>;
  const zoneBar = zonesOn && (
    <ZoneBar show={showZones} onShow={(v) => { if (v) ensureZones(); setShowZones(v); }} zone={tool === "zone" ? zoneVal : null}
      onZone={(v) => { ensureZones(); setZoneVal(v); setShowZones(true); if (hasSel) { fillZoneWith(v); return; } if (tool !== "zone" && tool !== "wand" && tool !== "select") setToolS("zone"); }}
      canFill={hasSel} onFill={() => fillSel("zone")} onAuto={() => zonesAll("auto")} onKeepAll={() => zonesAll("keep")}
      hasMap={!!zw.current} dark={dark} onDark={onDark} info={zoneInfo} onInfo={onZoneInfo} />
  );
  const options = (() => {
    if (eff === "move") return (<>
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <label className="flex items-center gap-1">{t("กว้าง", "Width")}<input type="number" min={8} max={2000} value={Math.round(pl.w)} onChange={(e) => { const v = +e.target.value; if (v > 0) commitPlace(setSize(pl, "w", v, lock), pl); }} className={numCls} /></label>
        <label className="flex items-center gap-1">{t("สูง", "Height")}<input type="number" min={8} max={2000} value={Math.round(pl.h)} onChange={(e) => { const v = +e.target.value; if (v > 0) commitPlace(setSize(pl, "h", v, lock), pl); }} className={numCls} /></label>
        <label className="flex items-center gap-1">{t("องศา", "Angle")}<input type="number" min={-180} max={180} value={Math.round(pl.rot)} onChange={(e) => { const v = +e.target.value; if (Number.isFinite(v)) commitPlace({ ...pl, rot: normDeg(v) }, pl); }} className={numCls} /></label>
        <label className="flex cursor-pointer items-center gap-1"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> {t("ล็อกสัดส่วน", "Lock ratio")}</label>
        <button type="button" className={chip(pl.flip)} onClick={() => commitPlace({ ...pl, flip: !pl.flip }, pl)} aria-pressed={pl.flip}><Icon name="arrows-exchange" /> {t("กลับซ้าย-ขวา", "Flip horizontal")}</button>
        <button type="button" className={chip(false)} onClick={() => commitPlace(resolvePlace(placeInit, aspect), pl)}><Icon name="refresh" /> {t("กลับตำแหน่งเริ่ม", "Reset position")}</button>
      </div>
      {(layer || fullBody) && (
        <div className="mt-2 flex flex-wrap items-start gap-3 border-t border-slate-100 pt-2">
          {layer && <div><div className="mb-1 text-[11px] font-semibold text-slate-600">{t("ลำดับชั้น", "Layer order")}</div><LayerPick cat={layer.cat} value={layer.value} onChange={layer.onChange} /></div>}
          {fullBody && <div className="max-w-sm"><FullBodyToggle value={fullBody.value} onChange={fullBody.onChange} hint={false} /></div>}
        </div>
      )}
    </>);
    if (eff === "erase" || eff === "restore") return (
      <div className="flex flex-wrap items-center gap-1.5">{sizeUi}
        <button type="button" className={chip(false)} onClick={clean} title={t("ลบขอบจาง ๆ สีขาว/สีผิวที่ติดมา (เฉพาะในกรอบถ้ามีกรอบ)", "Remove faint white or skin-coloured edges (inside the selection if there is one)")}><Icon name="sparkles" /> {t("ล้างคราบขาวที่ขอบ", "Clean white edges")}</button>
        {selUi}
      </div>
    );
    if (eff === "select") return (
      <div className="flex flex-wrap items-center gap-1.5">
        {!closed && pts.length > 0 && <button type="button" className={chip(false)} onClick={closeSel} disabled={pts.length < 3}><Icon name="check" /> {t("ปิดกรอบ", "Close shape")}</button>}
        {selUi}
      </div>
    );
    if (eff === "wand") return (
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white text-xs">
          {([["set", t("ใหม่", "New"), "wand"], ["add", t("เพิ่ม", "Add"), "plus"], ["sub", t("ลบออก", "Remove"), "minus"]] as const).map(([k, l, ic]) => (
            <button key={k} type="button" onClick={() => setWandHow(k)} className={`inline-flex items-center gap-1 ${seg(wandHow === k)}`}><Icon name={ic} /> {l}</button>
          ))}
        </div>
        <div className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white text-xs">
          {([["similar", t("สีใกล้เคียง", "Similar colour")], ["outline", t("ตามเส้นขอบ", "By outline")]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setWandKind(k); clearHover(); }} className={seg(wandKind === k)}>{l}</button>
          ))}
        </div>
        {wandKind === "similar" ? <>
          <label className="flex items-center gap-1 text-xs text-slate-600">{t("ความคลาดเคลื่อนสี", "Tolerance")}<input type="range" min={0} max={120} value={tol} onChange={(e) => setTol(+e.target.value)} className="w-24" /><span className="w-7 tabular-nums">{tol}</span></label>
          <label className="flex cursor-pointer items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={contig} onChange={(e) => setContig(e.target.checked)} /> {t("ต่อเนื่อง", "Contiguous")}</label>
        </> : <>
          <label className="flex items-center gap-1 text-xs text-slate-600">{t("ความไวขอบ", "Edge sensitivity")}<input type="range" min={20} max={200} step={5} value={edge} onChange={(e) => setEdge(+e.target.value)} className="w-24" /><span className="w-7 tabular-nums">{edge}</span></label>
          <span className="text-xs text-slate-600">{t("ปิดรอยรั่วเส้นขาด", "Close gaps")}</span>
          <div className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white text-xs">
            {([[0, t("ปิด", "Off")], [1, "1 px"], [2, "2 px"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setGaps(k)} className={seg(gaps === k)}>{l}</button>)}
          </div>
        </>}
        {(hoverPct != null || selPct != null) && (
          <span className={`text-xs tabular-nums ${(hoverPct ?? selPct ?? 0) > 60 ? "font-medium text-red-600" : "text-slate-600"}`}>
            {hoverPct != null ? t(`จะเลือก ${hoverPct.toFixed(0)}%`, `Would select ${hoverPct.toFixed(0)}%`) : t(`เลือกอยู่ ${selPct!.toFixed(0)}%`, `Selected ${selPct!.toFixed(0)}%`)}
            {(hoverPct ?? selPct ?? 0) > 60 && <> · {t("เลือกเกือบทั้งชิ้น ลองลดความคลาดเคลื่อน", "Almost the whole part. Try a lower tolerance.")}</>}
          </span>
        )}
        {selUi}
      </div>
    );
    if (eff === "back") return (
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white text-xs">
          <button type="button" onClick={() => setBackAdd(true)} className={`inline-flex items-center gap-1 ${seg(backAdd)}`}><Icon name="brush" /> {t("ระบายชั้นหลัง", "Paint back layer")}</button>
          <button type="button" onClick={() => setBackAdd(false)} className={`inline-flex items-center gap-1 ${seg(!backAdd)}`}><Icon name="eraser" /> {t("เอาออก", "Remove")}</button>
        </div>
        {sizeUi}
        {hasSel && <>
          <button type="button" className={chip(false)} onClick={() => fillBack(true)}><Icon name="stack-2" /> {t("ทั้งกรอบเป็นชั้นหลัง", "Selection to back layer")}</button>
          <button type="button" className={chip(false)} onClick={() => fillBack(false)}><Icon name="x" /> {t("เอาชั้นหลังออกในกรอบ", "Remove back layer in selection")}</button>
          <button type="button" className={chip(false)} onClick={clearSel}><Icon name="x" /> {t("ยกเลิกกรอบ", "Clear selection")}</button>
        </>}
        <span className="text-xs text-slate-500">{t("ลายเทาเข้ม = วาดหลังตัว/ผม (เช่น ผ้าคลุมด้านหลัง) · ที่เหลือวาดตามลำดับชั้นปกติ", "Dark stripes draw behind the body and hair (like the back of a veil). The rest follows the normal layer order.")}</span>
      </div>
    );
    if (eff === "zone") return (
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white text-xs">
          <button type="button" onClick={() => { setZonePick(false); clearHover(); }} className={`inline-flex items-center gap-1 ${seg(!zonePick)}`}><Icon name="brush" /> {t("ระบาย", "Paint")}</button>
          <button type="button" onClick={() => setZonePick(true)} className={`inline-flex items-center gap-1 ${seg(zonePick)}`}><Icon name="wand" /> {t("เลือกพื้นที่", "Select area")}</button>
        </div>
        {zonePick ? <>
          <label className="flex items-center gap-1 text-xs text-slate-600">{t("ความคลาดเคลื่อนสี", "Tolerance")}<input type="range" min={0} max={120} value={tol} onChange={(e) => setTol(+e.target.value)} className="w-24" /><span className="w-6 tabular-nums">{tol}</span></label>
          <label className="flex cursor-pointer items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={contig} onChange={(e) => setContig(e.target.checked)} /> {t("ต่อเนื่อง", "Contiguous")}</label>
          {!hasSel && <span className="text-xs text-slate-500">{t("คลิกพื้นที่บนชิ้น แล้วกดสีโซนด้านล่าง", "Click an area on the part, then pick a zone colour below.")}</span>}
          {hasSel && <span className="text-xs font-medium text-blue-700">{t("กดสีโซนด้านล่าง = ใส่ให้พื้นที่ที่เลือก", "Pick a zone colour below to apply it to the selection.")}</span>}
        </> : sizeUi}
        {selUi}
      </div>
    );
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={chip(false)} onClick={() => zoomBy(1 / 1.5)} aria-label={t("ย่อ", "Zoom out")}><Icon name="zoom-out" /></button>
        <span className="w-12 text-center text-xs tabular-nums text-slate-600">{Math.round((view.s / fitS) * 100)}%</span>
        <button type="button" className={chip(false)} onClick={() => zoomBy(1.5)} aria-label={t("ขยาย", "Zoom in")}><Icon name="zoom-in" /></button>
        <button type="button" className={chip(false)} onClick={() => fit()}><Icon name="maximize" /> {t("พอดีจอ", "Fit")}</button>
      </div>
    );
  })();
  // บรรทัดช่วยเหลือ (ล่างซ้ายของผืนแต่ง)
  const hint = eff === "move" ? t("ลากที่ไหนก็ได้ = ย้าย · Shift ที่มุม = คงสัดส่วน · Shift ตอนหมุน = ทีละ 15° · ลูกศร = ขยับ · ย่อ/ขยาย = ลากมุมกรอบ · ลูกกลิ้ง = เลื่อนภาพ · Ctrl+ลูกกลิ้ง = ซูม", "Drag anywhere to move. Shift on a corner keeps the ratio. Shift while rotating snaps to 15°. Arrows nudge. Resize with the frame handles. Wheel pans, Ctrl+wheel zooms.")
    : eff === "select" ? t("คลิกทีละจุด · กดค้างแล้วลาก = เส้นโค้ง · คลิกจุดแรก/ดับเบิลคลิก/Enter = ปิดกรอบ · Esc = ยกเลิก", "Click points. Press and drag for a curve. Click the first point, double-click or Enter to close. Esc cancels.")
    : eff === "wand" ? t("คลิก = เลือก · Shift+คลิก = เพิ่ม · Alt+คลิก = ลบออก · Esc = ยกเลิกกรอบ", "Click selects. Shift+click adds, Alt+click removes. Esc clears.")
    : eff === "zone" && zonePick ? t("คลิก = เลือกพื้นที่สีใกล้เคียง · Shift+คลิก = เพิ่ม · Alt+คลิก = ลบออก · แล้วกดสีโซน", "Click selects a similar-colour area. Shift+click adds, Alt+click removes. Then pick a zone colour.")
    : eff === "back" ? t("ระบายส่วนที่อยู่หลังตัว/ผม · [ ] = ขนาดแปรง · มีกรอบ = ระบายเฉพาะในกรอบ", "Paint the parts that sit behind the body and hair. [ ] changes brush size. With a selection, painting stays inside it.")
    : eff === "erase" || eff === "restore" || eff === "zone" ? t("[ ] = ขนาดแปรง · มีกรอบ = ระบายเฉพาะในกรอบ · ลูกกลิ้ง/เว้นวรรคค้าง = เลื่อนภาพ · Ctrl+ลูกกลิ้ง = ซูม", "[ ] changes brush size. With a selection, painting stays inside it. Wheel or hold Space to pan. Ctrl+wheel zooms.")
    : eff === "zoom" ? t("คลิก = ขยาย · Alt+คลิก = ย่อ · Ctrl+ลูกกลิ้ง = ซูม", "Click zooms in. Alt+click zooms out. Ctrl+wheel zooms.") : t("ลากเพื่อเลื่อนภาพ · ลูกกลิ้ง = ขึ้น/ลง · Shift+ลูกกลิ้ง = ซ้าย/ขวา · Ctrl+ลูกกลิ้ง = ซูม · สองนิ้ว = ซูม/เลื่อน", "Drag to pan. Wheel scrolls up and down, Shift+wheel left and right, Ctrl+wheel zooms. Two fingers zoom and pan.");
  const showZoneBar = zonesOn && eff === "zone";
  const zoneNote = zonesOn && colourMode && showZones && (
    <div className={`text-xs ${warnN ? "text-red-600" : "text-emerald-700"}`}>
      {colourMode === "finished" ? t("ชุดสำเร็จ: ระบบหาผิวให้แล้ว (ลายส้ม) ที่เหลือคงสีเดิม", "Finished colours: skin was found for you (orange stripes); everything else keeps its colour.")
        : warnN ? t(`มี ${warnN.toLocaleString()} จุดที่ไม่ตรงสีคีย์ (ลายแดง) · ใช้ไม้กายสิทธิ์ + ใส่โซนในกรอบ`, `${warnN.toLocaleString()} pixels don't match a key colour (red stripes). Use the wand, then Fill zone inside.`)
        : t("ทุกจุดตรงสีคีย์แล้ว", "Every pixel matches a key colour.")}
    </div>
  );

  const tr = placeTransform(pl, iw, ih);
  const cursor = eff === "hand" ? (drag.current?.k === "pan" ? "grabbing" : "grab") : eff === "move" ? "move" : eff === "zoom" ? "zoom-in" : eff === "select" || eff === "wand" || (eff === "zone" && zonePick) ? "crosshair" : "none";
  const ib = "inline-flex h-10 min-w-9 shrink-0 items-center justify-center gap-1 rounded-lg px-1.5 text-sm sm:min-w-10 sm:px-2 text-slate-700 hover:bg-slate-100 disabled:opacity-40";
  if (typeof document === "undefined") return null;
  return createPortal(
    <div data-erp-modal className="fixed inset-0 z-50 flex flex-col bg-slate-100" role="dialog" aria-modal="true" aria-label={t("ตัวแต่งชิ้นส่วน", "Part editor")}>
      {/* หัวจอ */}
      <div className="flex shrink-0 items-center gap-1 border-b border-slate-200 bg-white px-2 py-1.5">
        <button type="button" className={ib} onClick={leave} aria-label={t("กลับ", "Back")}><Icon name="arrow-left" /><span className="hidden sm:inline">{t("กลับ", "Back")}</span></button>
        <div className="min-w-[64px] flex-1 px-1">
          <div className="truncate text-sm font-semibold text-slate-800">{title || t("ชิ้นส่วนใหม่", "New part")}</div>
          {nav && <div className="truncate text-[11px] text-slate-500">{nav.label}</div>}
        </div>
        {nav && <>
          <button type="button" className={ib} onClick={() => go(nav.onPrev)} aria-label={t("รายการก่อนหน้า", "Previous item")} title={t("รายการก่อนหน้า (←)", "Previous item (←)")}><Icon name="arrow-left" /></button>
          <button type="button" className={ib} onClick={() => go(nav.onNext)} aria-label={t("รายการถัดไป", "Next item")} title={t("รายการถัดไป (→)", "Next item (→)")}><Icon name="chevron-right" /></button>
        </>}
        {bodyView && <span className="hidden sm:inline-flex"><BaseViewToggle value={bodyView.g} onChange={(g) => { bodyView.onChange(g); setShowChar(true); }} /></span>}
        {preview && <button type="button" className={`${ib} ${pvOpen ? "text-blue-700" : ""}`} onClick={() => pvSetOpen(!pvOpen)} aria-pressed={pvOpen} title={t("หน้าต่างตัวอย่างบนตัวละคร", "Preview window")}><Icon name="user" /><span className="hidden md:inline">{t("ตัวอย่าง", "Preview")}</span></button>}
        <button type="button" className={`${ib} ${showChar ? "text-blue-700" : ""}`} onClick={() => setShowChar((v) => !v)} aria-pressed={showChar} title={t("โชว์ตัวละคร", "Show character")}><Icon name={showChar ? "eye" : "eye-off"} /><span className="hidden md:inline">{t("โชว์ตัวละคร", "Show character")}</span></button>
        <button type="button" className={ib} onClick={undo} disabled={!undoS.current.length && !(eff === "select" && pts.length) && !(eff === "wand" && wandHist.current.length)} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อนกลับ", "Undo")}><Icon name="arrow-back-up" /></button>
        <button type="button" className={`${ib} hidden sm:inline-flex`} onClick={redo} disabled={!redoS.current.length} title={t("ทำซ้ำ (Ctrl+Shift+Z)", "Redo (Ctrl+Shift+Z)")} aria-label={t("ทำซ้ำ", "Redo")}><Icon name="arrow-forward-up" /></button>
        <button type="button" onClick={done} className="ml-1 inline-flex h-10 shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-semibold sm:px-4 text-white hover:bg-blue-700"><Icon name="check" /> {t("เสร็จ", "Done")}</button>
      </div>
      {/* แถบตัวเลือก (จอใหญ่: ใต้หัวจอ) / แผ่นล่าง (มือถือ: เหนือแถบเครื่องมือ) */}
      <div ref={panelRef} className={`${sheet ? "flex" : "hidden"} fixed inset-x-0 bottom-[60px] z-20 max-h-[45vh] flex-col gap-2 overflow-y-auto rounded-t-2xl border-t border-slate-200 bg-white p-3 shadow-2xl md:static md:z-auto md:flex md:max-h-[40vh] md:rounded-none md:border-b md:border-t-0 md:px-3 md:py-2 md:shadow-none`}>
        <div className="flex items-center justify-between md:hidden"><span className="text-xs font-semibold text-slate-700">{t("ตัวเลือกเครื่องมือ", "Tool options")}</span>
          <button type="button" className={ib} onClick={() => setSheet(false)} aria-label={t("ปิด", "Close")}><Icon name="x" /></button></div>
        {bodyView && <div className="sm:hidden"><BaseViewToggle value={bodyView.g} onChange={(g) => { bodyView.onChange(g); setShowChar(true); }} /></div>}
        {options}
        {showZoneBar && zoneBar}
        {zoneNote}
        {msg && <div className="text-xs text-slate-600">{msg}</div>}
      </div>
      {/* ผืนแต่ง · แถบตัวเลือกสูงขึ้น/ลดลง = เลื่อนภาพชดเชย (ชิ้นอยู่ที่เดิมบนจอ) */}
      <div ref={vp} className="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-[repeating-conic-gradient(#e2e8f0_0_25%,#f8fafc_0_50%)] bg-[length:20px_20px]" style={{ cursor }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onPointerLeave={() => { mouse.current = null; clearHover(); drawOverlay(); }}
        onDoubleClick={() => { if (eff === "select" && !closed) closeSel(); }} onContextMenu={(e) => e.preventDefault()}>
        <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: AVATAR_W, height: AVATAR_H, transform: `translate(${view.ox}px, ${view.oy}px) scale(${view.s})` }}>
          <div className="absolute inset-0 bg-white/40 ring-1 ring-slate-300" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {showChar && <img src={bodyView ? `/avatar/base_${bodyView.g}.png` : baseSrc} alt="" draggable={false} className="absolute inset-0 h-full w-full opacity-60" />}
          <div className="absolute left-0 top-0 origin-top-left" style={{ width: iw, height: ih, transform: `translate(${tr.tx}px, ${tr.ty}px) rotate(${tr.rad}rad) scale(${tr.sx}, ${tr.sy}) translate(${-iw / 2}px, ${-ih / 2}px)` }}>
            <canvas ref={cv} width={iw} height={ih} className="absolute inset-0 block h-full w-full" style={{ imageRendering: view.s * Math.abs(tr.sx) >= 3 ? "pixelated" : "auto" }} />
            {(zonesOn || backOn) && <canvas ref={zc} width={iw} height={ih} className="absolute inset-0 block h-full w-full" style={{ imageRendering: "pixelated" }} />}
          </div>
          {showChar && overlay && <div className="absolute inset-0 opacity-30">{overlay}</div>}
          {tool === "move" && !spaceHand && <TransformFrame pl={pl} scale={view.s} toStage={toStage} lock={lock} onLive={setPl} onCommit={commitPlace} />}
        </div>
        <canvas ref={ov} width={Math.max(1, Math.round(vsz.w * dpr))} height={Math.max(1, Math.round(vsz.h * dpr))} className="pointer-events-none absolute inset-0 block h-full w-full" />
        {/* หน้าต่างตัวอย่างลอย */}
        {preview && pvOpen && (
          <div className="absolute z-10 w-[150px] overflow-hidden rounded-xl bg-white shadow-xl ring-1 ring-slate-200 sm:w-[224px]" style={{ left: pvAt.x, top: pvAt.y }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
            <div className="flex h-9 cursor-grab touch-none items-center gap-1 border-b border-slate-100 pl-2 text-xs font-semibold text-slate-700"
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pvDrag.current = { x: e.clientX, y: e.clientY, from: pvAt }; }}
              onPointerMove={(e) => { const d = pvDrag.current; if (d) setPvPos(pvClamp({ x: d.from.x + e.clientX - d.x, y: d.from.y + e.clientY - d.y })); }}
              onPointerUp={() => { if (pvDrag.current) { pvDrag.current = null; try { localStorage.setItem(PV_KEY, JSON.stringify(pvPos)); } catch { /* ไม่เป็นไร */ } } }}>
              <Icon name="grip-vertical" /><span className="flex-1 truncate">{t("ตัวอย่างบนตัวละคร", "Preview")}</span>
              <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => pvSetOpen(false)} className="flex h-9 w-9 items-center justify-center text-slate-500 hover:text-slate-800" aria-label={t("ปิดตัวอย่าง", "Close preview")}><Icon name="x" /></button>
            </div>
            <div className="flex justify-center [&_canvas]:!h-auto [&_canvas]:max-h-[45vh] [&_canvas]:max-w-full [&_canvas]:object-contain">{pvNode ?? <div className="py-16 text-[11px] text-slate-400">{t("กำลังเตรียมตัวอย่าง…", "Preparing preview…")}</div>}</div>
          </div>
        )}
        {/* แถบเครื่องมือลอย (จอใหญ่) */}
        <div className="absolute z-10 hidden flex-col items-center gap-0.5 rounded-xl bg-slate-800/95 p-1 shadow-xl md:flex" style={{ left: tbPos.x, top: tbPos.y }} onPointerDown={(e) => e.stopPropagation()}>
          <div className="flex h-6 w-11 cursor-grab touch-none items-center justify-center text-slate-400" title={t("ลากเพื่อย้ายแถบเครื่องมือ", "Drag to move the toolbar")}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); tbDrag.current = { x: e.clientX, y: e.clientY, from: tbPos }; }}
            onPointerMove={(e) => { const d = tbDrag.current; if (d) setTbPos(tbClamp({ x: d.from.x + e.clientX - d.x, y: d.from.y + e.clientY - d.y })); }}
            onPointerUp={() => { if (tbDrag.current) { tbDrag.current = null; try { localStorage.setItem(TB_KEY, JSON.stringify(tbPos)); } catch { /* ไม่เป็นไร */ } } }}>
            <Icon name="grip-vertical" />
          </div>
          {TOOLS.filter((x) => !x.hide).map(toolBtn)}
        </div>
        <div className="pointer-events-none absolute bottom-2 left-3 right-16 hidden truncate text-[11px] text-slate-500 md:block"><span className="rounded bg-white/80 px-2 py-0.5">{hint}</span></div>
        <div className="pointer-events-none absolute bottom-2 right-3 hidden rounded bg-white/80 px-2 py-0.5 text-[11px] tabular-nums text-slate-500 md:block">{Math.round((view.s / fitS) * 100)}%</div>
      </div>
      {/* แถบเครื่องมือติดล่าง (มือถือ) */}
      <div className="flex h-[60px] shrink-0 items-center gap-1 border-t border-slate-700 bg-slate-800 px-1.5 md:hidden">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">{TOOLS.filter((x) => !x.hide).map(toolBtn)}</div>
        <button type="button" onClick={() => setSheet((v) => !v)} aria-pressed={sheet} aria-label={t("ตัวเลือกเครื่องมือ", "Tool options")}
          className={`flex h-11 w-11 shrink-0 border-l border-slate-600 items-center justify-center rounded-lg text-lg ${sheet ? "bg-white text-slate-800" : "text-slate-200"}`}><Icon name="adjustments-horizontal" /></button>
      </div>
      <ConfirmDialog open={askLeave} onClose={() => setAskLeave(false)} onConfirm={() => { setAskLeave(false); onClose(); }} variant="danger"
        title={t("ทิ้งการแก้ไขในตัวแต่งชิ้น?", "Discard your edits?")} message={t("ยังไม่ได้กด เสร็จ · ออกตอนนี้ การแก้ในรอบนี้จะหายทั้งหมด", "You haven't pressed Done. Leaving now discards the edits from this session.")}
        confirmText={t("ทิ้งการแก้ไข", "Discard")} cancelText={t("แต่งต่อ", "Keep editing")} />
    </div>,
    document.body,
  );
}
