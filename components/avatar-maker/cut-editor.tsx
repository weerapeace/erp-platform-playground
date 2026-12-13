"use client";
/**
 * ตัวเก็บขอบชิ้นส่วนหลังตัดอัตโนมัติ (ของกลาง avatar-maker)
 *   ยางลบ / คืน (ทาส่วนที่ถูกตัดกลับมาจากรูปเดิม — ต้องมี source) · วงหัวแปรงตามเมาส์ ปรับขนาดด้วยลูกกลิ้ง หรือ [ ]
 *   วาดขอบเขต (ปากกา): คลิกทีละจุด · กดค้างแล้วลาก = ดัดเส้นโค้ง · คลิกจุดแรก / ดับเบิลคลิก / Enter = ปิดกรอบ
 *     ปิดกรอบแล้วระบายได้เฉพาะในกรอบ · ลบ/คืนทั้งกรอบ · กลับด้านกรอบ · Esc = ยกเลิกกรอบ · Backspace = ลบจุดล่าสุด
 *   ล้างคราบขาวที่ขอบ (อัตโนมัติ · ในกรอบถ้ามีกรอบ) · ขยาย 1-4 เท่า (Ctrl+ลูกกลิ้ง) · เลื่อนภาพ: เว้นวรรคค้าง+ลาก / ปุ่มกลางเมาส์ / สองนิ้ว
 *   ย้อนกลับทีละขั้น (ปุ่ม / Ctrl+Z)
 *   โซนสี (ใส่ onZones): โชว์โซนสีบนรูป (ลายทาง) · พู่กันโซน สีหลัก/สีหลักเข้ม/สีผิว/สีที่ 2/คงสีเดิม ใช้วงแปรง/กรอบปากกา/ย้อนกลับเดียวกัน
 *     แบ่งโซนอัตโนมัติ (lib/avatar-zones.autoZones) · ทั้งชิ้นคงสีเดิม · แถบความเข้มของสีหลักเข้ม (onDark) — แถบเครื่องมือ: zone-bar.tsx
 *   เลือกอัตโนมัติ (ไม้กายสิทธิ์): สีใกล้เคียง (ค่าเริ่ม · lib/avatar-cut.floodSimilar · ความคลาดเคลื่อนสี · ต่อเนื่อง) หรือ ตามเส้นขอบ (floodRegion · ความไวขอบ · ปิดรอยรั่วเส้นขาด)
 *     Shift = เพิ่ม · Alt = ลบออก (มือถือ: ปุ่มใหม่/เพิ่ม/ลบออก) · ชี้ค้างบน PC = เห็นเส้นมดเดินของพื้นที่ที่จะเลือก + % ของชิ้น · ผลเป็นกรอบเดียวกับปากกา (ลบ/คืน/ใส่โซนทั้งกรอบ · กลับด้าน · ย้อนกลับ) · กำลังใช้พู่กันโซน = คลิกแล้วใส่โซนทันที
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { shortcutKey } from "@/lib/shortcut-key";
import { cleanFringe, combineMask, floodRegion, floodSimilar, maskPercent, WAND_EDGE_DEFAULT, WAND_TOL_DEFAULT } from "@/lib/avatar-cut";
import { urlToImageData } from "./cut-run";
import { autoZonesFor, keyUnmatched, type ColourMode, type ZoneInfo, type ZoneValue } from "@/lib/avatar-zones";
import { ZONE_RGB, ZoneBar } from "./zone-bar";

type Pt = { x: number; y: number; h?: { x: number; y: number } };
type Tool = "erase" | "restore" | "select" | "zone" | "wand";
type WandHow = "set" | "add" | "sub";
type Drag = { k: "paint"; last: { x: number; y: number } } | { k: "handle"; i: number; sx: number; sy: number } | { k: "pan"; x: number; y: number; sl: number; st: number } | { k: "pan2"; mx: number; my: number } | null;
const ZMAX = 4;

function tracePath(x: CanvasRenderingContext2D, pts: Pt[], close: boolean) {
  if (!pts.length) return;
  const out = (a: Pt) => a.h ?? a;
  const inn = (b: Pt) => (b.h ? { x: 2 * b.x - b.h.x, y: 2 * b.y - b.h.y } : b);
  const seg = (a: Pt, b: Pt) => { const c1 = out(a), c2 = inn(b); x.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y); };
  x.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]);
  if (close && pts.length > 2) { seg(pts[pts.length - 1], pts[0]); x.closePath(); }
}

export function CutEditor({ layer, source, baseSrc, onChange, zones, zoneMode = "cloth", onZones, dark, onDark, zoneInfo, onZoneInfo, colourMode }: {
  layer: ImageData;
  /** รูปเดิมที่วางตรงแล้ว 362×620 — ไม่มี = ใช้ได้แค่ยางลบ */
  source: ImageData | null;
  /** ตัวเปล่าที่วางรองด้านหลัง (ใช้เทียบสีผิวตอนล้างคราบด้วย) */
  baseSrc: string;
  onChange: (d: ImageData) => void;
  /** แผนที่โซนสีตั้งต้น (null = ยังไม่แบ่ง → ระบายอัตโนมัติ) — ใช้คู่กับ onZones */
  zones?: Uint8Array | null;
  /** กติกาแบ่งโซนอัตโนมัติ (ผม = hair · ชุด/หมวก/ตา = cloth) */
  zoneMode?: "cloth" | "hair" | "flat";
  /** ใส่ = เปิดเครื่องมือโซนสี · null = ล้างโซน (กลับไประบายอัตโนมัติ) */
  onZones?: (z: Uint8Array | null) => void;
  /** ความเข้มของโซน "สีหลักเข้ม" (0.3–0.95) */
  dark?: number; onDark?: (v: number) => void;
  /** ชื่อโซน + สีตั้งต้นต่อชิ้น (lib/avatar-zones.ZoneInfo) */
  zoneInfo?: ZoneInfo; onZoneInfo?: (v: ZoneInfo | undefined) => void;
  /** โหมดสีของชิ้น: key = แบ่งโซนจากสีคีย์ + ลายเตือนจุดที่ไม่ตรงสีคีย์ · finished = หาแค่ผิว */
  colourMode?: ColourMode | null;
}) {
  const t = useT();
  const W = layer.width, H = layer.height;
  const cv = useRef<HTMLCanvasElement>(null);
  const ov = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const work = useRef<ImageData>(new ImageData(new Uint8ClampedArray(layer.data), W, H));
  const undo = useRef<Uint8ClampedArray[]>([]);
  const undoZ = useRef<(Uint8Array | null)[]>([]);
  const zw = useRef<Uint8Array | null>(zones ? Uint8Array.from(zones) : null);
  const zc = useRef<HTMLCanvasElement>(null);
  const [showZones, setShowZones] = useState(colourMode === "key");
  const [warnN, setWarnN] = useState(0);
  const [zoneVal, setZoneVal] = useState<ZoneValue>(1);
  const basePx = useRef<Uint8ClampedArray | null>(null);
  const mask = useRef<Uint8Array | null>(null);
  const mouse = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef<Drag>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const space = useRef(false);
  const hot = useRef(false);
  const [tool, setTool] = useState<Tool>("erase");
  const [brushTool, setBrushTool] = useState<"erase" | "restore" | "zone">("erase");
  const [size, setSize] = useState(12);
  const [zoom, setZoom] = useState(1);
  const [showBase, setShowBase] = useState(true);
  const [pts, setPts] = useState<Pt[]>([]);
  const [closed, setClosed] = useState(false);
  const [inv, setInv] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [wandM, setWandM] = useState<Uint8Array | null>(null);
  const wandHist = useRef<(Uint8Array | null)[]>([]);
  const [edge, setEdge] = useState(WAND_EDGE_DEFAULT);
  const [gaps, setGaps] = useState(1);
  const [wandKind, setWandKind] = useState<"similar" | "outline">("similar");
  const [tol, setTol] = useState(WAND_TOL_DEFAULT);
  const [contig, setContig] = useState(true);
  // ตัวอย่างตอนชี้ (PC): ขอบพื้นที่ที่จะเลือก (มดเดิน) + %
  const hoverEdge = useRef<Int32Array | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phase = useRef(0);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const [wandHow, setWandHow] = useState<WandHow>("set");
  const selCv = useRef<HTMLCanvasElement | null>(null);
  const hasSel = (closed && pts.length >= 3) || !!wandM;
  // % ของชิ้นที่ไม้กายสิทธิ์เลือกอยู่
  const selPct = useMemo(() => (wandM ? maskPercent(inv ? wandM.map((v) => (v ? 0 : 1)) : wandM, work.current.data) : null), [wandM, inv]);   // eslint-disable-line react-hooks/exhaustive-deps
  const penTool = tool === "select" || tool === "wand";
  const [, bump] = useState(0);
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);

  // ลายทางโซนสี: น้ำเงิน = สีหลัก · ม่วง = สีหลักเข้ม · ส้ม = สีผิว · เขียว = สีที่ 2 · ชมพู = สีที่ 3 · ไม่มีลาย = คงสีเดิม
  const drawZones = () => {
    const c = zc.current, z = zw.current; if (!c) return;
    const x = c.getContext("2d")!; x.clearRect(0, 0, W, H);
    if (!z || !showZones) { setWarnN(0); return; }
    const im = x.createImageData(W, H), o = im.data, a = work.current.data;
    // โหมดสีคีย์: จุดที่ไม่ตรงสีคีย์ = ลายแดงทแยง (ให้ใช้ เลือกอัตโนมัติ ใส่โซน)
    const warn = colourMode === "key" ? keyUnmatched(a, z) : null; let wn = 0;
    for (let p = 0; p < z.length; p++) {
      const v = z[p]; if (!v || a[p * 4 + 3] < 24) continue;
      const rgb = ZONE_RGB[v]; const px = p % W, py = (p / W) | 0, on = (px + py) % 6 < 2, i = p * 4;
      o[i] = rgb[0]; o[i + 1] = rgb[1]; o[i + 2] = rgb[2]; o[i + 3] = on ? 190 : 45;
    }
    if (warn) for (let p = 0; p < warn.length; p++) {
      if (!warn[p]) continue; wn++;
      const px = p % W, py = (p / W) | 0, i = p * 4, on = (px - py + 600) % 4 < 2;
      o[i] = 220; o[i + 1] = 38; o[i + 2] = 38; o[i + 3] = on ? 230 : 90;
    }
    setWarnN(wn);
    x.putImageData(im, 0, 0);
  };
  const paint = () => { cv.current?.getContext("2d")?.putImageData(work.current, 0, 0); drawZones(); };
  const lastSent = useRef<Uint8Array | null>(null);
  const commit = () => { onChange(work.current); if (onZones && zw.current) { const z = Uint8Array.from(zw.current); lastSent.current = z; onZones(z); } bump((n) => n + 1); };
  const pushUndo = () => {
    undo.current.push(new Uint8ClampedArray(work.current.data)); undoZ.current.push(zw.current ? Uint8Array.from(zw.current) : null);
    if (undo.current.length > 40) { undo.current.shift(); undoZ.current.shift(); }
  };
  const popUndo = () => { const p = undo.current.pop(); const z = undoZ.current.pop(); return p ? { p, z: z ?? null } : null; };
  const ensureZones = () => { if (!zw.current) zw.current = autoZonesFor(work.current.data, zoneMode, colourMode, W); return zw.current; };

  useEffect(() => {
    work.current = new ImageData(new Uint8ClampedArray(layer.data), W, H);
    zw.current = zones ? Uint8Array.from(zones) : null;
    undo.current = []; undoZ.current = []; paint(); bump((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer]);
  // แผนที่โซนเปลี่ยนจากข้างนอก (เช่น เปลี่ยนโหมดสี / แบ่งโซนจากสีคีย์) → ใช้ตามนั้น
  useEffect(() => {
    if (!zones || zones === lastSent.current) return;
    zw.current = Uint8Array.from(zones); paint(); bump((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zones]);
  useEffect(() => { let live = true; urlToImageData(baseSrc).then((d) => { if (live) basePx.current = d.data; }).catch(() => {}); return () => { live = false; }; }, [baseSrc]);

  // กรอบที่เลือก → หน้ากาก (1 = อยู่ในกรอบ)
  useEffect(() => {
    if (wandM) {
      const m = inv ? wandM.map((v) => (v ? 0 : 1)) : wandM; mask.current = m;
      // ภาพแสดงกรอบไม้กายสิทธิ์ (ฟ้าโปร่ง + ขอบ)
      const c = selCv.current ?? (selCv.current = document.createElement("canvas")); c.width = W; c.height = H;
      const x = c.getContext("2d")!, im = x.createImageData(W, H), o = im.data;
      for (let p = 0; p < m.length; p++) {
        if (!m[p]) continue; const px = p % W, i = p * 4;
        const edgeP = (px > 0 && !m[p - 1]) || (px < W - 1 && !m[p + 1]) || (p >= W && !m[p - W]) || (p + W < m.length && !m[p + W]);
        if (edgeP) { o[i] = 37; o[i + 1] = 99; o[i + 2] = 235; o[i + 3] = 255; } else { o[i] = 37; o[i + 1] = 99; o[i + 2] = 235; o[i + 3] = 46; }
      }
      x.putImageData(im, 0, 0); return;
    }
    if (!closed || pts.length < 3) { mask.current = null; return; }
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.beginPath(); if (inv) x.rect(0, 0, W, H); tracePath(x, pts, true); x.fill(inv ? "evenodd" : "nonzero");
    const d = x.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    mask.current = m;
  }, [closed, inv, pts, W, H, wandM]);

  // ชั้นบน: เส้นกรอบ · จุดยึด · วงหัวแปรง
  const drawOverlay = () => {
    const c = ov.current; if (!c) return;
    const k = zoom * dpr;
    const x = c.getContext("2d")!; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(k, 0, 0, k, 0, 0);
    const lw = 1 / zoom;
    if (wandM && selCv.current) { x.imageSmoothingEnabled = false; x.drawImage(selCv.current, 0, 0); }
    const he = hoverEdge.current;
    if (he && tool === "wand") for (let k = 0; k < he.length; k++) {
      const p = he[k], px = p % W, py = (p - px) / W;
      x.fillStyle = ((px + py + phase.current) >> 2) & 1 ? "#111827" : "#ffffff"; x.fillRect(px, py, 1, 1);
    }
    if (pts.length) {
      if (closed) { x.save(); x.beginPath(); if (inv) x.rect(0, 0, W, H); tracePath(x, pts, true); x.fillStyle = "rgba(37,99,235,0.10)"; x.fill(inv ? "evenodd" : "nonzero"); x.restore(); }
      x.beginPath(); tracePath(x, pts, closed);
      if (!closed && mouse.current && tool === "select") x.lineTo(mouse.current.x, mouse.current.y);
      x.lineWidth = 2.5 * lw; x.strokeStyle = "#fff"; x.setLineDash([]); x.stroke();
      x.lineWidth = 1.5 * lw; x.strokeStyle = "#2563eb"; x.setLineDash([5 * lw, 4 * lw]); x.stroke(); x.setLineDash([]);
      if (!closed) for (const [i, p] of pts.entries()) {
        if (p.h) { x.beginPath(); x.moveTo(2 * p.x - p.h.x, 2 * p.y - p.h.y); x.lineTo(p.h.x, p.h.y); x.lineWidth = lw; x.strokeStyle = "#93c5fd"; x.stroke(); x.fillStyle = "#93c5fd"; x.beginPath(); x.arc(p.h.x, p.h.y, 2.5 * lw, 0, 7); x.fill(); }
        const s = (i === 0 ? 7 : 5) * lw; x.fillStyle = i === 0 ? "#fff" : "#2563eb"; x.strokeStyle = "#2563eb"; x.lineWidth = lw;
        x.fillRect(p.x - s / 2, p.y - s / 2, s, s); x.strokeRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    }
    if (mouse.current && !penTool && !space.current) {
      const m = mouse.current, r = size / 2;
      x.beginPath(); x.arc(m.x, m.y, r, 0, 7); x.lineWidth = 2.5 * lw; x.strokeStyle = "#fff"; x.stroke();
      x.lineWidth = 1.2 * lw; x.strokeStyle = brushTool === "erase" ? "#111827" : brushTool === "zone" ? (zoneVal ? `rgb(${ZONE_RGB[zoneVal].join(",")})` : "#64748b") : "#ea580c"; x.stroke();
      x.beginPath(); x.arc(m.x, m.y, 1.2 * lw, 0, 7); x.fillStyle = "#111827"; x.fill();
    }
  };
  useEffect(drawOverlay);
  useEffect(drawZones, [showZones]);   // eslint-disable-line react-hooks/exhaustive-deps

  const toLayer = (e: { clientX: number; clientY: number }) => {
    const r = ov.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const pxPerUnit = () => (ov.current ? ov.current.getBoundingClientRect().width / W : 1);

  const dab = (cx: number, cy: number) => {
    const d = work.current.data, s = source?.data, m = mask.current, rad = size / 2, z = brushTool === "zone" ? ensureZones() : null;
    for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(H, Math.ceil(cy + rad)); y++)
      for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(W, Math.ceil(cx + rad)); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
        const p = y * W + x; if (m && !m[p]) continue;
        const i = p * 4;
        if (z) z[p] = zoneVal;
        else if (brushTool === "erase") d[i + 3] = 0;
        else if (s) { d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = s[i + 3]; }
      }
  };
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1, size / 4)));
    for (let k = 1; k <= n; k++) dab(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
    paint();
  };

  const closeSel = () => { if (pts.length >= 3) { setClosed(true); setTool(brushTool); } };
  const clearSel = () => { setPts([]); setClosed(false); setInv(false); setWandM(null); wandHist.current = []; };
  // ไม้กายสิทธิ์: คลิกที่จุด → เลือกพื้นที่ถึงเส้นขอบ · กำลังใช้พู่กันโซน = ใส่โซนให้พื้นที่นั้นทันที
  /** พื้นที่ที่ไม้กายสิทธิ์จะเลือกที่จุดนี้ (ตามโหมด) */
  const regionAt = (p: { x: number; y: number }) => wandKind === "similar"
    ? floodSimilar(work.current.data, W, H, p.x, p.y, { tol, contiguous: contig })
    : floodRegion(work.current.data, W, H, p.x, p.y, { threshold: edge, closeGaps: gaps });
  const bigMsg = () => (wandKind === "similar"
    ? t("เลือกเกือบทั้งชิ้น ลองลดความคลาดเคลื่อน", "That selects almost the whole part. Try a lower tolerance.")
    : t("เลือกเกือบทั้งชิ้น อาจรั่วผ่านเส้นขาด ลองเปิด \"ปิดรอยรั่วเส้นขาด\" หรือใช้โหมด สีใกล้เคียง", "That selects almost the whole part and may have leaked through a gap. Try \"Close gaps\" or the Similar colour mode."));
  const clearHover = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = null; if (hoverEdge.current) { hoverEdge.current = null; setHoverPct(null); drawOverlay(); } };
  const hoverAt = (p: { x: number; y: number }) => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      const r = regionAt(p), edges: number[] = [];
      for (let q = 0; q < r.length; q++) {
        if (!r[q]) continue; const qx = q % W;
        if (qx === 0 || qx === W - 1 || q < W || q >= r.length - W || !r[q - 1] || !r[q + 1] || !r[q - W] || !r[q + W]) edges.push(q);
      }
      hoverEdge.current = edges.length ? Int32Array.from(edges) : null;
      setHoverPct(edges.length ? maskPercent(r, work.current.data) : null);
      api.current.drawOverlay();
    }, 60);
  };
  const wandAt = (p: { x: number; y: number }, how: WandHow) => {
    const r = regionAt(p);
    let n = 0; for (let i = 0; i < r.length; i++) n += r[i];
    if (!n) { setMsg(t("คลิกโดนช่องว่างหรือเส้นขอบ ลองคลิกในพื้นที่สี", "That spot is empty or an outline. Click inside a coloured area.")); return; }
    if (maskPercent(r, work.current.data) > 60) setMsg(bigMsg());
    else setMsg(null);
    const prev = inv && wandM ? wandM.map((v) => (v ? 0 : 1)) : wandM;
    const next = combineMask(prev, r, how);
    wandHist.current.push(wandM); if (wandHist.current.length > 40) wandHist.current.shift();
    if (pts.length) { setPts([]); setClosed(false); }
    setInv(false); setWandM(next);
    if (brushTool === "zone" && how !== "sub") {
      pushUndo(); const z = ensureZones();
      for (let i = 0; i < r.length; i++) if (r[i]) z[i] = zoneVal;
      setShowZones(true); paint(); commit();
    }
  };
  // อยู่ในโหมดวาดขอบเขต = ย้อนเส้นปากกา (เปิดกรอบที่ปิดแล้ว → ลบจุดล่าสุด) ไม่ใช่ย้อนรูป
  const undoPen = () => {
    if (tool !== "select" || !pts.length) return false;
    if (closed) { setClosed(false); setInv(false); } else setPts((p) => p.slice(0, -1));
    return true;
  };
  const doUndo = () => {
    if (undoPen()) return;
    if (tool === "wand" && brushTool !== "zone" && wandHist.current.length) { setInv(false); setWandM(wandHist.current.pop() ?? null); return; }
    const u = popUndo(); if (!u) return;
    work.current = new ImageData(u.p as Uint8ClampedArray<ArrayBuffer>, W, H); zw.current = u.z; paint(); commit();
    if (!u.z && onZones) onZones(null);
  };
  const fillSel = (how: "erase" | "restore" | "zone") => {
    const m = mask.current; if (!m) return;
    pushUndo();
    const d = work.current.data, s = source?.data, z = how === "zone" ? ensureZones() : null;
    for (let p = 0; p < m.length; p++) {
      if (!m[p]) continue; const i = p * 4;
      if (z) z[p] = zoneVal;
      else if (how === "erase") d[i + 3] = 0;
      else if (s) { d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = s[i + 3]; }
    }
    paint(); commit();
  };
  const clean = () => {
    pushUndo();
    const n = cleanFringe(work.current.data, W, H, { base: basePx.current, mask: mask.current });
    if (!n) popUndo();
    paint(); commit();
    setMsg(n ? t(`ลบคราบที่ขอบไป ${n.toLocaleString()} จุด · ไม่ถูกใจกด "ย้อนกลับ"`, `Removed ${n.toLocaleString()} fringe pixels. Press Undo if it went too far.`) : t("ไม่พบคราบที่ขอบ", "No fringe found"));
  };
  const setZoomKeep = (z: number) => {
    const b = box.current, nz = Math.max(1, Math.min(ZMAX, z));
    if (!b || nz === zoom) { setZoom(nz); return; }
    const cx = (b.scrollLeft + b.clientWidth / 2) / zoom, cy = (b.scrollTop + b.clientHeight / 2) / zoom;
    setZoom(nz);
    requestAnimationFrame(() => { b.scrollLeft = cx * nz - b.clientWidth / 2; b.scrollTop = cy * nz - b.clientHeight / 2; });
  };

  // คีย์ลัด (ทำงานเมื่อเมาส์อยู่บนตัวเก็บขอบ ยกเว้น Ctrl+Z) — อ่านค่าล่าสุดผ่าน ref
  const api = useRef({ doUndo, closeSel, clearSel, pts, closed, tool, drawOverlay, hasSel });
  api.current = { doUndo, closeSel, clearSel, pts, closed, tool, drawOverlay, hasSel };
  // มดเดิน: ขยับลายเส้นตัวอย่างไม้กายสิทธิ์
  useEffect(() => {
    if (tool !== "wand") { hoverEdge.current = null; setHoverPct(null); return; }
    const id = setInterval(() => { if (hoverEdge.current) { phase.current = (phase.current + 1) % 8; api.current.drawOverlay(); } }, 140);
    return () => clearInterval(id);
  }, [tool]);
  useEffect(() => {
    const typing = (e: KeyboardEvent) => { const el = e.target as HTMLElement | null; return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable); };
    const bumpCursor = () => bump((n) => n + 1);
    const down = (e: KeyboardEvent) => {
      const a = api.current;
      if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "z") { e.preventDefault(); a.doUndo(); return; }
      if (!hot.current || typing(e)) return;
      if (e.code === "BracketLeft") { e.preventDefault(); setSize((s) => Math.max(2, s - 2)); }
      else if (e.code === "BracketRight") { e.preventDefault(); setSize((s) => Math.min(80, s + 2)); }
      else if (e.code === "Space") { e.preventDefault(); if (!space.current) { space.current = true; a.drawOverlay(); bumpCursor(); } }
      else if (e.key === "Enter" && a.tool === "select" && !a.closed) { e.preventDefault(); a.closeSel(); }
      else if (e.key === "Escape" && (a.pts.length || a.hasSel)) { e.preventDefault(); a.clearSel(); }
      else if (e.key === "Backspace" && a.tool === "select" && !a.closed && a.pts.length) { e.preventDefault(); setPts((p) => p.slice(0, -1)); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space" && space.current) { space.current = false; bumpCursor(); } };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);
  // ลูกกลิ้ง: Ctrl = ขยาย · พู่กัน = ขนาดหัวแปรง
  useEffect(() => {
    const c = ov.current; if (!c) return;
    const h = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoomKeep(zoom + (e.deltaY < 0 ? 1 : -1)); return; }
      if (penTool) return;
      e.preventDefault(); setSize((s) => Math.max(2, Math.min(80, s + (e.deltaY < 0 ? 2 : -2))));
    };
    c.addEventListener("wheel", h, { passive: false }); return () => c.removeEventListener("wheel", h);
  });

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) {
        if (drag.current?.k === "paint") { const u = popUndo(); if (u) { work.current = new ImageData(u.p as Uint8ClampedArray<ArrayBuffer>, W, H); zw.current = u.z; paint(); } }
        const [a, b] = [...touches.current.values()];
        drag.current = { k: "pan2", mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; return;
      }
    }
    if (e.button === 1 || space.current) { e.preventDefault(); const b = box.current!; drag.current = { k: "pan", x: e.clientX, y: e.clientY, sl: b.scrollLeft, st: b.scrollTop }; return; }
    if (e.button !== 0) return;
    const p = toLayer(e); mouse.current = p;
    if (tool === "wand") { wandAt(p, e.altKey ? "sub" : e.shiftKey ? "add" : wandHow); return; }
    if (tool === "select") {
      if (closed) { setPts([p]); setClosed(false); setInv(false); drag.current = { k: "handle", i: 0, sx: e.clientX, sy: e.clientY }; return; }
      if (pts.length >= 3 && Math.hypot(p.x - pts[0].x, p.y - pts[0].y) * pxPerUnit() < 10) { closeSel(); return; }
      drag.current = { k: "handle", i: pts.length, sx: e.clientX, sy: e.clientY };
      setPts([...pts, p]); return;
    }
    if (brushTool === "restore" && !source) return;
    pushUndo(); drag.current = { k: "paint", last: p }; stroke(p, p);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === "touch") touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = toLayer(e); mouse.current = p;
    if (tool === "wand" && e.pointerType !== "touch" && !drag.current && !space.current) hoverAt(p);
    const d = drag.current, b = box.current;
    if (d?.k === "pan2" && b) {
      const vals = [...touches.current.values()]; if (vals.length < 2) return;
      const mx = (vals[0].x + vals[1].x) / 2, my = (vals[0].y + vals[1].y) / 2;
      b.scrollLeft -= mx - d.mx; b.scrollTop -= my - d.my; drag.current = { k: "pan2", mx, my }; return;
    }
    if (d?.k === "pan" && b) { b.scrollLeft = d.sl - (e.clientX - d.x); b.scrollTop = d.st - (e.clientY - d.y); return; }
    if (d?.k === "handle") { if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4) setPts((ps) => ps.map((q, j) => (j === d.i ? { ...q, h: p } : q))); else drawOverlay(); return; }
    if (d?.k === "paint") { stroke(d.last, p); drag.current = { k: "paint", last: p }; }
    drawOverlay();
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    touches.current.delete(e.pointerId);
    if (drag.current?.k === "paint") commit();
    if (drag.current?.k !== "pan2" || touches.current.size === 0) drag.current = null;
  };

  const btn = (on: boolean) => `inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs disabled:opacity-40 ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;
  const pickBrush = (b: "erase" | "restore") => { setBrushTool(b); setTool(b); };
  const pickZone = (v: ZoneValue) => { ensureZones(); setZoneVal(v); setBrushTool("zone"); setTool(tool === "wand" ? "wand" : "zone"); setShowZones(true); };
  const zonesAll = (how: "auto" | "keep") => {
    pushUndo();
    zw.current = how === "auto" ? autoZonesFor(work.current.data, zoneMode, colourMode, W) : new Uint8Array(W * H);
    setShowZones(true); paint(); commit();
  };
  const cursor = space.current || drag.current?.k === "pan" ? "grab" : penTool ? "crosshair" : "none";

  return (
    <div className="space-y-2" onPointerEnter={() => { hot.current = true; }} onPointerLeave={() => { hot.current = false; }}>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn(tool === "select")} onClick={() => { if (closed || wandM) clearSel(); setTool("select"); }} title={t("คลิกทีละจุดรอบส่วนที่จะแก้ · กดค้างแล้วลาก = เส้นโค้ง", "Click points around the area. Press and drag for a curve.")}><Icon name="vector-bezier" /> {t("วาดขอบเขต", "Select area")}</button>
        <button type="button" className={btn(tool === "wand")} onClick={() => { if (closed) { setPts([]); setClosed(false); setInv(false); } setTool("wand"); }} title={t("คลิกในพื้นที่ → เลือกถึงเส้นขอบเข้ม · Shift = เพิ่ม · Alt = ลบออก", "Click inside an area to select it up to the dark outline. Shift adds, Alt removes.")}><Icon name="wand" /> {t("เลือกอัตโนมัติ", "Auto select")}</button>
        <button type="button" className={btn(tool === "erase")} onClick={() => pickBrush("erase")}><Icon name="eraser" /> {t("ยางลบ", "Eraser")}</button>
        {source && <button type="button" className={btn(tool === "restore")} onClick={() => pickBrush("restore")}><Icon name="brush" /> {t("คืนส่วนที่ลบ", "Restore")}</button>}
        <label className="flex items-center gap-1 text-xs text-slate-600">{t("ขนาด", "Size")}
          <input type="range" min={2} max={80} step={1} value={size} onChange={(e) => setSize(+e.target.value)} className="w-24" />
          <span className="w-6 tabular-nums">{size}</span>
        </label>
        <button type="button" className={btn(false)} onClick={doUndo} disabled={!(tool === "select" && pts.length) && !(tool === "wand" && wandHist.current.length) && !undo.current.length}><Icon name="arrow-back-up" /> {tool === "select" && pts.length ? t("ย้อนเส้นปากกา", "Undo pen point") : t("ย้อนกลับ", "Undo")}</button>
      </div>
      {tool === "wand" && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5">
          <div className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white text-xs">
            {([["set", t("ใหม่", "New"), "wand"], ["add", t("เพิ่ม", "Add"), "plus"], ["sub", t("ลบออก", "Remove"), "minus"]] as const).map(([k, l, ic]) => (
              <button key={k} type="button" onClick={() => setWandHow(k)} className={`inline-flex h-7 items-center gap-1 px-2.5 ${wandHow === k ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}><Icon name={ic} /> {l}</button>
            ))}
          </div>
          <div className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white text-xs">
            {([["similar", t("สีใกล้เคียง", "Similar colour")], ["outline", t("ตามเส้นขอบ", "By outline")]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => { setWandKind(k); clearHover(); }} className={`h-7 px-2.5 ${wandKind === k ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}>{l}</button>
            ))}
          </div>
          {wandKind === "similar" ? <>
            <label className="flex items-center gap-1 text-xs text-slate-600" title={t("ต่ำ = เลือกเฉพาะสีที่เหมือนมาก · สูง = สีต่างได้มากขึ้น", "Low selects only very close colours. High allows more different colours.")}>{t("ความคลาดเคลื่อนสี", "Tolerance")}
              <input type="range" min={0} max={120} step={1} value={tol} onChange={(e) => setTol(+e.target.value)} className="w-24" />
              <span className="w-7 tabular-nums">{tol}</span>
            </label>
            <label className="flex cursor-pointer items-center gap-1 text-xs text-slate-600" title={t("ไม่ติ๊ก = เลือกทุกจุดที่สีใกล้เคียงทั้งชิ้น (เช่น ทองทั้งหมด)", "Off selects every pixel of a similar colour in the whole part (e.g. all the gold).")}>
              <input type="checkbox" checked={contig} onChange={(e) => setContig(e.target.checked)} /> {t("ต่อเนื่อง", "Contiguous")}
            </label>
          </> : <>
            <label className="flex items-center gap-1 text-xs text-slate-600" title={t("สูง = เส้นสีกลาง ๆ ก็นับเป็นขอบ · ต่ำ = นับเฉพาะเส้นดำเข้ม", "Higher counts mid-tone lines as outlines too. Lower counts only very dark lines.")}>{t("ความไวขอบ", "Edge sensitivity")}
              <input type="range" min={20} max={200} step={5} value={edge} onChange={(e) => setEdge(+e.target.value)} className="w-24" />
              <span className="w-7 tabular-nums">{edge}</span>
            </label>
            <span className="text-xs text-slate-600">{t("ปิดรอยรั่วเส้นขาด", "Close gaps")}</span>
            <div className="inline-flex overflow-hidden rounded-full border border-slate-300 bg-white text-xs">
              {([[0, t("ปิด", "Off")], [1, "1 px"], [2, "2 px"]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setGaps(k)} className={`h-7 px-2.5 ${gaps === k ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}>{l}</button>
              ))}
            </div>
          </>}
          {(hoverPct != null || selPct != null) && (
            <span className={`text-xs tabular-nums ${(hoverPct ?? selPct ?? 0) > 60 ? "font-medium text-red-600" : "text-slate-600"}`}>
              {hoverPct != null ? t(`จะเลือก ${hoverPct.toFixed(0)}%`, `Would select ${hoverPct.toFixed(0)}%`) : t(`เลือกอยู่ ${selPct!.toFixed(0)}%`, `Selected ${selPct!.toFixed(0)}%`)}
              {(hoverPct ?? selPct ?? 0) > 60 && <> · {t("เลือกเกือบทั้งชิ้น ลองลดความคลาดเคลื่อน", "Almost the whole part. Try a lower tolerance.")}</>}
            </span>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {tool === "select" && !closed && pts.length > 0 && <>
          <button type="button" className={btn(false)} onClick={closeSel} disabled={pts.length < 3}><Icon name="check" /> {t("ปิดกรอบ", "Close shape")}</button>
        </>}
        {hasSel && <>
          <button type="button" className={btn(false)} onClick={() => fillSel("erase")}><Icon name="trash-x" /> {t("ลบทั้งในกรอบ", "Erase inside")}</button>
          {source && <button type="button" className={btn(false)} onClick={() => fillSel("restore")}><Icon name="brush" /> {t("คืนทั้งในกรอบ", "Restore inside")}</button>}
          <button type="button" className={btn(inv)} onClick={() => setInv((v) => !v)}><Icon name="arrows-exchange" /> {t("กลับด้านกรอบ", "Invert")}</button>
        </>}
        {(pts.length > 0 || !!wandM) && <button type="button" className={btn(false)} onClick={clearSel}><Icon name="x" /> {t("ยกเลิกกรอบ", "Clear selection")}</button>}
        <button type="button" className={btn(false)} onClick={clean} title={t("ลบขอบจาง ๆ สีขาว/สีผิวที่ติดมา (เฉพาะในกรอบถ้ามีกรอบ)", "Remove faint white or skin-coloured edges (inside the selection if there is one)")}><Icon name="sparkles" /> {t("ล้างคราบขาวที่ขอบ", "Clean white edges")}</button>
        <span className="mx-1 h-5 w-px bg-slate-200" />
        <button type="button" className={btn(false)} onClick={() => setZoomKeep(zoom - 1)} disabled={zoom <= 1} aria-label={t("ย่อ", "Zoom out")}><Icon name="zoom-out" /></button>
        <span className="w-8 text-center text-xs tabular-nums text-slate-600">{zoom}×</span>
        <button type="button" className={btn(false)} onClick={() => setZoomKeep(zoom + 1)} disabled={zoom >= ZMAX} aria-label={t("ขยาย", "Zoom in")}><Icon name="zoom-in" /></button>
        <button type="button" className={btn(showBase)} onClick={() => setShowBase((v) => !v)}>{t("โชว์ตัวละคร", "Show body")}</button>
      </div>
      {onZones && (
        <ZoneBar show={showZones} onShow={(v) => { if (v) ensureZones(); setShowZones(v); }} zone={tool === "zone" || (tool === "wand" && brushTool === "zone") ? zoneVal : null} onZone={pickZone}
          canFill={hasSel && (tool === "zone" || (tool === "wand" && brushTool === "zone"))} onFill={() => fillSel("zone")} onAuto={() => zonesAll("auto")} onKeepAll={() => zonesAll("keep")}
          hasMap={!!zw.current} dark={dark} onDark={onDark} info={zoneInfo} onInfo={onZoneInfo} />
      )}
      {onZones && colourMode && showZones && (
        <div className={`text-xs ${warnN ? "text-red-600" : "text-emerald-700"}`}>
          {colourMode === "finished" ? t("ชุดสำเร็จ: ระบบหาผิวให้แล้ว (ลายส้ม) ที่เหลือคงสีเดิม", "Finished colors: skin was found for you (orange stripes); everything else keeps its color.")
            : warnN ? t(`มี ${warnN.toLocaleString()} จุดที่ไม่ตรงสีคีย์ (ลายแดง) · ใช้ เลือกอัตโนมัติ + พู่กันโซน ใส่โซนให้`, `${warnN.toLocaleString()} pixels don't match a key color (red stripes). Use Auto select with a zone brush to set their zone.`)
            : t("ทุกจุดตรงสีคีย์แล้ว", "Every pixel matches a key color.")}
        </div>
      )}
      {msg && <div className="text-xs text-slate-600">{msg}</div>}
      <div ref={box} className="max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
        <div className="relative mx-auto" style={{ width: W * zoom, maxWidth: zoom === 1 ? "100%" : undefined }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {showBase && <img src={baseSrc} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-auto w-full opacity-50" />}
          <canvas ref={cv} width={W} height={H} className="pointer-events-none relative block h-auto w-full" style={{ imageRendering: zoom >= 3 ? "pixelated" : "auto" }} />
          {onZones && <canvas ref={zc} width={W} height={H} className="pointer-events-none absolute inset-0 block h-full w-full" style={{ imageRendering: "pixelated" }} />}
          <canvas ref={ov} width={Math.round(W * zoom * dpr)} height={Math.round(H * zoom * dpr)} className="absolute inset-0 block h-full w-full touch-none" style={{ cursor }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            onPointerLeave={() => { mouse.current = null; clearHover(); drawOverlay(); }}
            onDoubleClick={() => { if (tool === "select" && !closed) closeSel(); }}
            onContextMenu={(e) => e.preventDefault()} />
        </div>
      </div>
      <p className="text-[11px] text-slate-400">{tool === "wand"
        ? (brushTool === "zone"
          ? t("คลิกในพื้นที่ = เลือกและใส่โซนที่เลือกไว้ทันที · Shift+คลิก = เพิ่ม · Alt+คลิก = ลบออกจากกรอบ · Esc = ยกเลิกกรอบ", "Click inside an area to select it and fill it with the chosen zone. Shift+click adds, Alt+click removes from the selection. Esc clears.")
          : t("คลิกในพื้นที่ = เลือกถึงเส้นขอบ · Shift+คลิก = เพิ่ม · Alt+คลิก = ลบออก · แล้วกด \"ลบทั้งในกรอบ\" หรือระบายเฉพาะในกรอบ · Esc = ยกเลิก", "Click inside an area to select it up to the outline. Shift+click adds, Alt+click removes. Then use \"Erase inside\" or paint inside it. Esc clears."))
        : tool === "select"
        ? t("คลิกทีละจุดรอบส่วนที่จะแก้ · กดค้างแล้วลาก = ดัดเส้นโค้ง · คลิกจุดแรก/ดับเบิลคลิก/Enter = ปิดกรอบ · Esc = ยกเลิก", "Click points around the area. Press and drag to bend a curve. Click the first point, double-click or press Enter to close. Esc cancels.")
        : t("ลูกกลิ้ง หรือ [ ] = ขนาดหัวแปรง · Ctrl+ลูกกลิ้ง = ขยาย · เว้นวรรคค้าง+ลาก / สองนิ้ว = เลื่อนภาพ · มีกรอบ = ระบายได้เฉพาะในกรอบ", "Wheel or [ ] changes brush size. Ctrl+wheel zooms. Hold Space and drag, or use two fingers, to pan. With a selection, painting stays inside it.")}</p>
    </div>
  );
}
