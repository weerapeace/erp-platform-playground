"use client";
/**
 * 🎭 ตัวแก้หน้ากากกลาง (MaskEditor) — เครื่องมือ + คีย์ลัดแบบ Photoshop (แผงแต่งรูปรอบ 4 · เจ้าของเลือกแบบ widget + ข้อ 1,2,3,5 · 2026-12-14)
 *   หน้ากาก = รูป PNG ขาว (ทึบ = โชว์ · ใส = ซ่อน) ขนาดเท่ารูปทำงาน · ต้นฉบับไม่ถูกแก้
 *   เครื่องมือ: แปรง B · สี่เหลี่ยม M · บ่วงบาศ L (ลาก = วาดมือ / คลิกทีละจุด = หลายเหลี่ยม) · ปากกา P (เส้นโค้ง แก้จุดได้หลังปิดเส้น) · ไม้กายสิทธิ์ W
 *   พื้นที่เลือก: ขอบมดเดิน · Shift เพิ่ม / Alt ลบออก · ขยาย/หด/ขอบนุ่ม · กลับด้าน · Delete ซ่อน / Alt+Delete โชว์ · แปรงระบายเฉพาะในพื้นที่เลือก
 *   คีย์ลัด/รายการเครื่องมือ = lib/mask-select (MASK_TOOLS · maskHotkey) — เพิ่มเครื่องมือใหม่ (เช่น AI เลือกวัตถุ) ที่ลิสต์นั้น
 *   พื้นที่งาน = WorkStage (ซูม Ctrl+ลูกกลิ้ง · Space ค้างเลื่อน · มือถือ 2 นิ้ว) · ย้อน Ctrl+Z 20 ขั้น · มีการแก้แล้วปิด = ถามก่อน
 *   mode "erase" = ยางลบ (โชว์รูปที่ลบแล้วบนตาราง) · "mask" = หน้ากากชิ้นปรับ (โชว์ส่วนที่ซ่อนเป็นสีแดงทับ)
 * ใช้ผ่าน EraseModal (ยางลบ) · คู่มือ docs/photo-fx.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { RangeInput } from "@/components/range-input";
import { WorkStage, useWorkStage } from "@/components/work-stage";
import { fetchR2Blob } from "@/lib/r2-image";
import { shortcutKey } from "@/lib/shortcut-key";
import { floodSimilar, WAND_TOL_DEFAULT } from "@/lib/avatar-cut";
import { node, serializePath, type PNode } from "@/lib/vector-editor/path-model";
import {
  MASK_SHORTCUTS, MASK_TOOLS, combineSel, dragRect, featherSel, growSel, invertSel, isEmptySel, maskHotkey, selEdges, selFromAlpha, selFromBinary,
  shrinkSel, stepBrush, type MaskAction, type MaskTool, type Sel, type SelOp,
} from "@/lib/mask-select";

const WORK_MAX = 1600;
const HIST_MAX = 20;
type Pt = { x: number; y: number };

/** โหลดรูปทุกชนิด (PNG/JPG/WebP/SVG) — createImageBitmap ไม่รับ SVG จึงใช้ <img> */
async function loadImage(url: string): Promise<{ im: HTMLImageElement; vector: boolean }> {
  const blob = await fetchR2Blob(url);
  const obj = URL.createObjectURL(blob);
  try {
    const im = new Image();
    im.src = obj;
    await im.decode();
    return { im, vector: /svg/i.test(blob.type) || /\.svg(\?|$)/i.test(url) };
  } finally { setTimeout(() => URL.revokeObjectURL(obj), 0); }
}
const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
const mkCanvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const ctx = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;
const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  if (el.tagName === "TEXTAREA" || el.isContentEditable) return true;
  return el.tagName === "INPUT" && !["range", "checkbox", "radio", "button"].includes((el as HTMLInputElement).type);
};

type PenPath = { nodes: PNode[]; closed: boolean };
type Drag =
  | { k: "brush" }
  | { k: "rect"; a: Pt; b: Pt; op: SelOp; square: boolean; center: boolean }
  | { k: "lasso"; moved: boolean; poly: boolean }
  | { k: "penNew"; i: number }
  | { k: "penNode"; i: number; last: Pt }
  | { k: "penHandle"; i: number; side: "i" | "o"; free: boolean };

export type MaskEditorProps = {
  /** รูปต้นฉบับ (ลิงก์ที่โหลดได้) */
  imageUrl: string;
  /** หน้ากากเดิม (เปิดแก้ต่อ) */
  maskUrl?: string | null;
  /** กรอบชิ้นบนแผ่นงาน (สัดส่วน w:h + การวางรูป) — ส่ง = พื้นที่ทำงานเท่ากรอบ รูปวางตาม fit → หน้ากากตรงกรอบชิ้นพอดี (มาสก์ชิ้นปรับ) */
  frame?: { w: number; h: number; fit?: "contain" | "cover" };
  mode?: "erase" | "mask";
  title?: string;
  /** image = รูปที่ตัดตามหน้ากากแล้ว (ยางลบใช้) · mask = หน้ากาก PNG */
  onSave: (r: { image: Blob; mask: Blob }) => Promise<void> | void;
  onClose: () => void;
  /** ชั้นป๊อป (เปิดซ้อนบนป๊อปที่ตั้ง zIndex สูง เช่น ตัวแต่งรูปกลาง) */
  zIndex?: number;
};

export function MaskEditor(props: MaskEditorProps) {
  const t = useT();
  const erase = (props.mode ?? "erase") === "erase";
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <ERPModal open onClose={busy ? () => undefined : props.onClose} size="xl" hasUnsavedChanges={dirty && !busy} closeOnBackdrop={false} storageKey="mask-editor" zIndex={props.zIndex}
      title={props.title ?? (erase ? t("ยางลบ", "Eraser") : t("แก้หน้ากาก", "Edit mask"))}
      description={erase
        ? t("ระบาย/เลือกส่วนที่ไม่อยากได้แล้วลบ · สีขาว = คืน · รูปต้นฉบับเก็บไว้เสมอ · กด ? ดูคีย์ลัด", "Paint or select parts to erase · white = restore · the original is always kept · press ? for shortcuts")
        : t("ดำ = ไม่โดนปรับ · ขาว = โดนปรับ · กด ? ดูคีย์ลัด", "Black = not adjusted · white = adjusted · press ? for shortcuts")}>
      {/* เนื้อหาแยกเป็นชิ้นข้างใน: ป๊อปสร้างเนื้อหาทีหลัง → พื้นที่งาน (WorkStage) ต้องเริ่มนับตอนเนื้อหาขึ้นจอจริง ไม่งั้นวัดขนาดไม่ได้ */}
      <MaskEditorBody {...props} onDirty={setDirty} onBusy={setBusy} />
    </ERPModal>
  );
}

function MaskEditorBody({ imageUrl, maskUrl, frame, mode = "erase", onSave, onClose, onDirty, onBusy }: MaskEditorProps & { onDirty: (v: boolean) => void; onBusy: (v: boolean) => void }) {
  const t = useT();
  const erase = mode === "erase";
  const rootRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLCanvasElement>(null);
  const antsRef = useRef<HTMLCanvasElement>(null);
  const cv = useRef<{ img: HTMLCanvasElement; mask: HTMLCanvasElement; base: HTMLCanvasElement; stroke: HTMLCanvasElement; sel: HTMLCanvasElement; tmp: HTMLCanvasElement } | null>(null);
  const pixels = useRef<ImageData | null>(null);
  const selRef = useRef<Sel | null>(null);
  const edges = useRef<Int32Array>(new Int32Array(0));
  const hist = useRef<{ mask: ImageData; sel: Sel | null }[]>([]);
  const last = useRef<Pt | null>(null);
  const drag = useRef<Drag | null>(null);
  const touches = useRef(new Set<number>());

  const [size, setSize] = useState({ w: 0, h: 0 });
  const [err, setErr] = useState<string | null>(null);
  const [tool, setTool] = useState<MaskTool>("brush");
  const [paint, setPaint] = useState<"hide" | "show">("hide");
  const [brush, setBrush] = useState(40);
  const [soft, setSoft] = useState(50);
  const [opacity, setOpacity] = useState(100);
  const [overlay, setOverlay] = useState(!erase);
  const [help, setHelp] = useState(false);
  const [wandTol, setWandTol] = useState(WAND_TOL_DEFAULT);
  const [wandAll, setWandAll] = useState(false);
  const [modPx, setModPx] = useState(4);
  const [hasSel, setHasSel] = useState(false);
  const [lasso, setLasso] = useState<Pt[] | null>(null);
  const [pen, setPen] = useState<PenPath | null>(null);
  const [rectPrev, setRectPrev] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [hover, setHover] = useState<Pt | null>(null);
  const [dirty, setDirty] = useState(false);
  const [steps, setSteps] = useState(0);
  const [busy, setBusy] = useState(false);
  const opRef = useRef<SelOp>("set");
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => { onBusy(busy); }, [busy, onBusy]);

  const ws = useWorkStage({ content: { w: size.w || 1, h: size.h || 1 }, pad: 12, scopeRef: rootRef });
  const scale = ws.scale || 1;
  const maxBrush = Math.max(40, Math.round(Math.max(size.w, size.h) * 0.25));

  // ─── วาดจอ ───
  const redraw = useCallback(() => {
    const c = viewRef.current, k = cv.current;
    if (!c || !k) return;
    const g = c.getContext("2d")!;
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(k.img, 0, 0);
    if (overlay) {
      const tg = ctx(k.tmp);
      tg.globalCompositeOperation = "source-over"; tg.clearRect(0, 0, k.tmp.width, k.tmp.height);
      tg.fillStyle = "#ef4444"; tg.fillRect(0, 0, k.tmp.width, k.tmp.height);
      tg.globalCompositeOperation = "destination-out"; tg.drawImage(k.mask, 0, 0); tg.globalCompositeOperation = "source-over";
      g.globalAlpha = 0.5; g.drawImage(k.tmp, 0, 0); g.globalAlpha = 1;
    } else {
      g.globalCompositeOperation = "destination-in"; g.drawImage(k.mask, 0, 0); g.globalCompositeOperation = "source-over";
    }
  }, [overlay]);
  useEffect(() => { if (size.w) redraw(); }, [size, redraw]);

  // ─── โหลด ───
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { im: src, vector } = await loadImage(imageUrl);
        const sw = src.naturalWidth || 800, sh = src.naturalHeight || 800;
        // ไฟล์เวกเตอร์ (SVG) ไม่มีขนาดจริง → วาดใหญ่ 1200 px ให้แก้ได้คม
        const k = vector ? 1200 / Math.max(sw, sh) : Math.min(1, WORK_MAX / Math.max(sw, sh));
        const iw = sw * k, ih = sh * k;
        let w = Math.max(1, Math.round(iw)), h = Math.max(1, Math.round(ih));
        const fa = frame && frame.w > 0 && frame.h > 0 ? frame.w / frame.h : 0;
        if (fa) { const L = Math.max(w, h); if (fa >= 1) { w = L; h = Math.max(1, Math.round(L / fa)); } else { h = L; w = Math.max(1, Math.round(L * fa)); } }
        const img = mkCanvas(w, h);
        if (fa) {
          // วางรูปในกรอบแบบเดียวกับแผ่นงาน (contain = พอดีไม่ตัด · cover = เต็มกรอบ)
          const sc = (frame!.fit === "cover" ? Math.max : Math.min)(w / iw, h / ih);
          const dw = iw * sc, dh = ih * sc;
          ctx(img).drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
        } else ctx(img).drawImage(src, 0, 0, w, h);
        const mask = mkCanvas(w, h); const mg = ctx(mask);
        mg.fillStyle = "#fff"; mg.fillRect(0, 0, w, h);
        if (maskUrl) {
          try { const m = (await loadImage(maskUrl)).im; mg.clearRect(0, 0, w, h); mg.drawImage(m, 0, 0, w, h); }
          catch { /* หน้ากากเดิมเสีย → เริ่มโชว์ทั้งหมด */ }
        }
        if (off) return;
        cv.current = { img, mask, base: mkCanvas(w, h), stroke: mkCanvas(w, h), sel: mkCanvas(w, h), tmp: mkCanvas(w, h) };
        setBrush(Math.max(6, Math.round(Math.max(w, h) * 0.04)));
        setModPx(Math.max(2, Math.round(Math.max(w, h) * 0.005)));
        setSize({ w, h });
      } catch { if (!off) setErr(t("โหลดรูปไม่ได้ ลองใหม่อีกครั้ง", "Couldn't load the image. Please try again.")); }
    })();
    return () => { off = true; };
  }, [imageUrl, maskUrl, frame?.w, frame?.h, frame?.fit, t]);

  // ─── พื้นที่เลือก ───
  const setSelection = useCallback((s: Sel | null) => {
    const k = cv.current; if (!k) return;
    const empty = isEmptySel(s);
    selRef.current = empty ? null : s;
    const sg = ctx(k.sel);
    sg.clearRect(0, 0, k.sel.width, k.sel.height);
    if (!empty && s) {
      const d = sg.createImageData(k.sel.width, k.sel.height);
      for (let i = 0; i < s.length; i++) { const j = i * 4; d.data[j] = d.data[j + 1] = d.data[j + 2] = 255; d.data[j + 3] = s[i]; }
      sg.putImageData(d, 0, 0);
      edges.current = selEdges(s, k.sel.width, k.sel.height);
    } else edges.current = new Int32Array(0);
    setHasSel(!empty);
  }, []);

  /** วาดรูปทรงลง canvas ชั่วคราวแล้วอ่านเป็นพื้นที่เลือก */
  const rasterize = useCallback((draw: (g: CanvasRenderingContext2D) => void): Sel => {
    const k = cv.current!; const g = ctx(k.tmp);
    g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, k.tmp.width, k.tmp.height);
    g.fillStyle = "#fff"; draw(g);
    return selFromAlpha(g.getImageData(0, 0, k.tmp.width, k.tmp.height).data);
  }, []);
  const applySel = useCallback((next: Sel, op: SelOp) => { setSelection(combineSel(selRef.current, next, op)); }, [setSelection]);

  // ขอบมดเดิน (ข้อเสนอ 1)
  useEffect(() => {
    const c = antsRef.current;
    if (!c || !size.w) return;
    const g = c.getContext("2d")!;
    let phase = 0;
    const th = Math.max(1, Math.ceil(1.2 / scale));
    const tick = () => {
      g.clearRect(0, 0, c.width, c.height);
      const e = edges.current; if (!e.length) return;
      const w = size.w;
      for (let n = 0; n < e.length; n++) {
        const p = e[n], x = p % w, y = (p - x) / w;
        g.fillStyle = ((x + y + phase) >> 2) & 1 ? "#000" : "#fff";
        g.fillRect(x, y, th, th);
      }
      phase = (phase + 1) % 8;
    };
    tick();
    const id = setInterval(tick, 140);
    return () => clearInterval(id);
  }, [size, scale, hasSel]);

  // ─── ประวัติ ───
  const snap = useCallback(() => {
    const k = cv.current; if (!k) return;
    hist.current = [...hist.current.slice(-(HIST_MAX - 1)), { mask: ctx(k.mask).getImageData(0, 0, k.mask.width, k.mask.height), sel: selRef.current }];
    setSteps(hist.current.length);
  }, []);
  const undo = useCallback(() => {
    const k = cv.current, d = hist.current.pop();
    if (!k || !d) return;
    ctx(k.mask).putImageData(d.mask, 0, 0);
    setSelection(d.sel);
    setSteps(hist.current.length); redraw();
  }, [redraw, setSelection]);
  /** แก้พื้นที่เลือกแบบย้อนได้ */
  const editSel = useCallback((f: (s: Sel | null) => Sel | null) => { snap(); setSelection(f(selRef.current)); }, [snap, setSelection]);

  // ─── ระบาย ───
  const fillSel = useCallback((how: "hide" | "show") => {
    const k = cv.current; if (!k) return;
    snap();
    const g = ctx(k.mask);
    g.globalCompositeOperation = how === "hide" ? "destination-out" : "source-over";
    if (selRef.current) g.drawImage(k.sel, 0, 0);
    else { g.fillStyle = "#fff"; g.fillRect(0, 0, k.mask.width, k.mask.height); }
    g.globalCompositeOperation = "source-over";
    setDirty(true); redraw();
  }, [snap, redraw]);
  const invertMask = useCallback(() => {
    const k = cv.current; if (!k) return;
    snap();
    const g = ctx(k.mask), d = g.getImageData(0, 0, k.mask.width, k.mask.height);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; d.data[i + 3] = 255 - d.data[i + 3]; }
    g.putImageData(d, 0, 0);
    setDirty(true); redraw();
  }, [snap, redraw]);

  const dab = (p: Pt) => {
    const g = ctx(cv.current!.stroke), r = brush / 2;
    const inner = r * Math.max(0, 1 - soft / 100);
    if (inner < r - 0.5) {
      const grad = g.createRadialGradient(p.x, p.y, inner, p.x, p.y, r);
      grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
    } else g.fillStyle = "#fff";
    g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill();
  };
  /** หน้ากาก = ก่อนลาก + รอยแปรง (ตัดตามพื้นที่เลือก · ความทึบสูงสุด = opacity เหมือน Photoshop) */
  const composeStroke = () => {
    const k = cv.current!, mg = ctx(k.mask), tg = ctx(k.tmp);
    tg.globalCompositeOperation = "source-over"; tg.clearRect(0, 0, k.tmp.width, k.tmp.height);
    tg.drawImage(k.stroke, 0, 0);
    if (selRef.current) { tg.globalCompositeOperation = "destination-in"; tg.drawImage(k.sel, 0, 0); tg.globalCompositeOperation = "source-over"; }
    mg.globalCompositeOperation = "source-over"; mg.globalAlpha = 1;
    mg.clearRect(0, 0, k.mask.width, k.mask.height); mg.drawImage(k.base, 0, 0);
    mg.globalAlpha = opacity / 100;
    mg.globalCompositeOperation = paint === "hide" ? "destination-out" : "source-over";
    mg.drawImage(k.tmp, 0, 0);
    mg.globalCompositeOperation = "source-over"; mg.globalAlpha = 1;
  };
  const strokeTo = (p: Pt) => {
    const a = last.current ?? p;
    const d = Math.hypot(p.x - a.x, p.y - a.y), stepLen = Math.max(1, brush * 0.15);
    for (let s = stepLen; s <= d; s += stepLen) dab({ x: a.x + ((p.x - a.x) * s) / d, y: a.y + ((p.y - a.y) * s) / d });
    dab(p);
    last.current = p; composeStroke(); redraw();
  };

  // ─── ปากกา / บ่วงบาศ ───
  const commitPath = useCallback(() => {
    if (pen && pen.nodes.length >= 3) {
      const d = serializePath([{ nodes: pen.nodes, closed: true }]);
      snap(); applySel(rasterize((g) => g.fill(new Path2D(d))), opRef.current);
      setPen(null); return true;
    }
    if (lasso && lasso.length >= 3) {
      const pts = lasso;
      snap(); applySel(rasterize((g) => { g.beginPath(); g.moveTo(pts[0].x, pts[0].y); for (const q of pts.slice(1)) g.lineTo(q.x, q.y); g.closePath(); g.fill(); }), opRef.current);
      setLasso(null); return true;
    }
    return false;
  }, [pen, lasso, snap, applySel, rasterize]);
  const cancelPath = useCallback(() => {
    if (pen || lasso) { setPen(null); setLasso(null); return true; }
    return false;
  }, [pen, lasso]);

  // ─── คำสั่งจากคีย์ลัด/ปุ่ม ───
  const run = useCallback((act: MaskAction): boolean => {
    switch (act.a) {
      case "tool": if (act.tool !== tool) { commitPath(); setTool(act.tool); } return true;
      case "swap": setPaint((p) => (p === "hide" ? "show" : "hide")); return true;
      case "defaults": setPaint("hide"); return true;
      case "size": setBrush((b) => stepBrush(b, act.dir, maxBrush)); return true;
      case "soft": setSoft((s) => Math.max(0, Math.min(100, s - act.dir * 25))); return true;
      case "opacity": setOpacity(act.v); return true;
      case "invertMask": invertMask(); return true;
      case "deselect": if (selRef.current) editSel(() => null); return true;
      case "selectAll": editSel(() => new Uint8Array(size.w * size.h).fill(255)); return true;
      case "invertSel": editSel((s) => (s ? invertSel(s) : new Uint8Array(size.w * size.h).fill(255))); return true;
      case "overlay": setOverlay((v) => !v); return true;
      case "undo": undo(); return true;
      case "help": setHelp((v) => !v); return true;
      case "commit": return commitPath();
      case "cancel": {
        if (cancelPath()) return true;
        if (help) { setHelp(false); return true; }
        return false;
      }
      case "fillHide": case "fillShow": {
        if (pen && !pen.closed && act.a === "fillHide") { setPen({ ...pen, nodes: pen.nodes.slice(0, -1) }); return true; }   // Backspace = ลบจุดล่าสุด
        if (lasso && act.a === "fillHide") { setLasso(lasso.length > 1 ? lasso.slice(0, -1) : null); return true; }
        fillSel(act.a === "fillHide" ? "hide" : "show"); return true;
      }
    }
  }, [tool, commitPath, cancelPath, maxBrush, invertMask, editSel, size, undo, help, pen, lasso, fillSel]);

  useEffect(() => {
    if (!size.w) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || busy) return;
      const act = maskHotkey(shortcutKey(e), { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey });
      if (!act) return;
      if (run(act)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [size, busy, run]);

  // ─── ตัวชี้ ───
  const toImg = (e: { clientX: number; clientY: number }): Pt => {
    const r = layerRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * size.w, y: ((e.clientY - r.top) / r.height) * size.h };
  };
  const hitR = 9 / scale;
  const opFrom = (e: { shiftKey: boolean; altKey: boolean }): SelOp => (e.altKey ? "sub" : e.shiftKey ? "add" : "set");

  const cancelActive = () => {
    const d = drag.current; drag.current = null; last.current = null; setRectPrev(null);
    if (d?.k === "brush") undo();
    if (d?.k === "lasso" && !d.poly) setLasso(null);
  };

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (!cv.current || busy || e.button !== 0) return;
    if (e.pointerType === "touch") { touches.current.add(e.pointerId); if (touches.current.size > 1) { cancelActive(); return; } }
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ไม่มีตัวชี้ */ }
    const p = toImg(e);
    if (tool === "brush") {
      snap();
      const k = cv.current; const bg = ctx(k.base); bg.clearRect(0, 0, k.base.width, k.base.height); bg.drawImage(k.mask, 0, 0);
      ctx(k.stroke).clearRect(0, 0, k.stroke.width, k.stroke.height);
      drag.current = { k: "brush" }; last.current = null; strokeTo(p); setDirty(true);
      return;
    }
    if (tool === "rect") {
      const has = !!selRef.current;
      drag.current = { k: "rect", a: p, b: p, op: has ? opFrom(e) : "set", square: e.shiftKey && !has, center: e.altKey && !has };
      return;
    }
    if (tool === "wand") {
      const k = cv.current;
      pixels.current ??= ctx(k.img).getImageData(0, 0, size.w, size.h);
      const m = floodSimilar(pixels.current.data, size.w, size.h, p.x, p.y, { tol: wandTol, contiguous: !wandAll, outline: -1 });
      snap(); applySel(selFromBinary(m), opFrom(e));
      return;
    }
    if (tool === "lasso") {
      if (lasso) {   // โหมดหลายเหลี่ยม: คลิกเพิ่มจุด · คลิกใกล้จุดแรก = ปิด
        if (lasso.length >= 3 && Math.hypot(p.x - lasso[0].x, p.y - lasso[0].y) < hitR) { commitPath(); return; }
        setLasso([...lasso, p]); drag.current = { k: "lasso", moved: false, poly: true };
        return;
      }
      opRef.current = opFrom(e);
      setLasso([p]); drag.current = { k: "lasso", moved: false, poly: false };
      return;
    }
    if (tool === "pen") {
      if (pen?.closed) {   // แก้เส้นที่ปิดแล้ว (ข้อเสนอ 3): ลากจุด / มือจับ
        for (let i = 0; i < pen.nodes.length; i++) {
          const n = pen.nodes[i];
          if (Math.hypot(p.x - n.ox, p.y - n.oy) < hitR && (n.ox !== n.x || n.oy !== n.y)) { drag.current = { k: "penHandle", i, side: "o", free: e.altKey }; return; }
          if (Math.hypot(p.x - n.ix, p.y - n.iy) < hitR && (n.ix !== n.x || n.iy !== n.y)) { drag.current = { k: "penHandle", i, side: "i", free: e.altKey }; return; }
        }
        for (let i = 0; i < pen.nodes.length; i++) { const n = pen.nodes[i]; if (Math.hypot(p.x - n.x, p.y - n.y) < hitR) { drag.current = { k: "penNode", i, last: p }; return; } }
        return;
      }
      if (!pen) { opRef.current = opFrom(e); setPen({ nodes: [node(p.x, p.y)], closed: false }); drag.current = { k: "penNew", i: 0 }; return; }
      const first = pen.nodes[0];
      if (pen.nodes.length >= 2 && Math.hypot(p.x - first.x, p.y - first.y) < hitR) { setPen({ ...pen, closed: true }); drag.current = { k: "penHandle", i: 0, side: "o", free: false }; return; }
      setPen({ ...pen, nodes: [...pen.nodes, node(p.x, p.y)] }); drag.current = { k: "penNew", i: pen.nodes.length };
    }
  };

  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const p = toImg(e);
    setHover(p);
    const d = drag.current; if (!d) return;
    if (e.pointerType === "touch" && touches.current.size > 1) return;
    if (d.k === "brush") { if (e.buttons) strokeTo(p); return; }
    if (d.k === "rect") { d.b = p; setRectPrev(dragRect(d.a, p, { square: d.square || (e.shiftKey && d.op === "set"), fromCenter: d.center || (e.altKey && d.op === "set") })); return; }
    if (d.k === "lasso") {
      if (!e.buttons || !lasso) return;
      const lp = lasso[lasso.length - 1];
      if (Math.hypot(p.x - lp.x, p.y - lp.y) > 2 / scale) { d.moved = true; setLasso([...lasso, p]); }
      return;
    }
    if (!pen) return;
    const nodes = pen.nodes.map((n) => ({ ...n }));
    if (d.k === "penNew" || (d.k === "penHandle" && !d.free)) {
      const n = nodes[d.i];
      if (d.k === "penHandle" && d.side === "i") { n.ix = p.x; n.iy = p.y; n.ox = 2 * n.x - p.x; n.oy = 2 * n.y - p.y; }
      else { n.ox = p.x; n.oy = p.y; n.ix = 2 * n.x - p.x; n.iy = 2 * n.y - p.y; }
    } else if (d.k === "penHandle") {
      const n = nodes[d.i];
      if (d.side === "i") { n.ix = p.x; n.iy = p.y; } else { n.ox = p.x; n.oy = p.y; }
    } else if (d.k === "penNode") {
      const n = nodes[d.i], dx = p.x - d.last.x, dy = p.y - d.last.y;
      n.x += dx; n.y += dy; n.ix += dx; n.iy += dy; n.ox += dx; n.oy += dy; d.last = p;
    }
    setPen({ ...pen, nodes });
  };

  const up = (e: RPointerEvent<HTMLDivElement>) => {
    touches.current.delete(e.pointerId);
    const d = drag.current; drag.current = null; last.current = null;
    if (!d) return;
    if (d.k === "rect") {
      setRectPrev(null);
      const r = dragRect(d.a, d.b, { square: d.square || (e.shiftKey && d.op === "set"), fromCenter: d.center || (e.altKey && d.op === "set") });
      if (r.w < 2 / scale || r.h < 2 / scale) { if (d.op === "set" && selRef.current) editSel(() => null); return; }   // คลิกเฉย ๆ = ยกเลิกเลือก
      snap(); applySel(rasterize((g) => g.fillRect(r.x, r.y, r.w, r.h)), d.op);
      return;
    }
    // บ่วงบาศ: ลากวาดมือ = ปิดทันทีตอนปล่อย · คลิกทีละจุด (หลายเหลี่ยม) = รอจุดต่อไป
    if (d.k === "lasso" && lasso && !d.poly && d.moved && lasso.length >= 3) commitPath();
  };

  // ─── ปุ่มล่าง ───
  const save = async () => {
    const k = cv.current;
    if (!k || busy) return;
    setBusy(true);
    try {
      const out = mkCanvas(size.w, size.h), g = ctx(out);
      g.drawImage(k.img, 0, 0); g.globalCompositeOperation = "destination-in"; g.drawImage(k.mask, 0, 0);
      await onSave({ image: await toBlob(out), mask: await toBlob(k.mask) });
    } catch (e) { setErr((e as Error).message || t("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save. Please try again.")); setBusy(false); }
  };

  // ─── หน้าตา ───
  const toolInfo = MASK_TOOLS.find((x) => x.key === tool)!;
  const hideLabel = erase ? t("ลบ", "Erase") : t("ซ่อน", "Hide");
  const showLabel = erase ? t("คืน", "Restore") : t("โชว์", "Show");
  const btn = (on = false) => `inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12px] ${on ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"} disabled:opacity-40`;
  const penD = useMemo(() => (pen ? serializePath([{ nodes: pen.nodes, closed: pen.closed }]) : ""), [pen]);
  const sw = 1.5 / scale;
  const cursor = tool === "brush" ? "none" : "crosshair";

  const toolButtons = (vertical: boolean) => MASK_TOOLS.map((x) => (
    <button key={x.key} type="button" onClick={() => run({ a: "tool", tool: x.key })}
      title={`${t(x.th, x.en)} (${x.hot.toUpperCase()}) — ${t(x.hintTh, x.hintEn)}`} aria-label={t(x.th, x.en)} aria-pressed={tool === x.key}
      className={vertical
        ? `relative flex h-9 w-9 items-center justify-center rounded-md border text-[17px] ${tool === x.key ? "border-violet-400 bg-violet-50 text-violet-800" : "border-transparent text-slate-600 hover:bg-slate-100"}`
        : `flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-md py-1 text-[10px] ${tool === x.key ? "bg-violet-50 text-violet-800" : "text-slate-600"}`}>
      <Icon value={x.icon} className={vertical ? undefined : "text-[18px]"} />
      {vertical ? <span className="absolute bottom-0 right-0.5 text-[9px] text-slate-400">{x.hot.toUpperCase()}</span> : <span className="truncate">{t(x.th, x.en)}</span>}
    </button>
  ));

  const swatch = (on: boolean, white: boolean) => `h-6 w-6 rounded border ${white ? "bg-white border-slate-300" : "bg-slate-900 border-slate-900"} ${on ? "ring-2 ring-violet-500 ring-offset-1" : ""}`;
  const settings = (
    <div className="space-y-2.5 text-[12px]">
      <p className="rounded-md bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600"><b className="font-medium text-slate-800">{t(toolInfo.th, toolInfo.en)}</b> · {t(toolInfo.hintTh, toolInfo.hintEn)}</p>
      <div className="flex items-center gap-1.5">
        <span className="text-slate-500">{t("ระบาย", "Paint")}</span>
        <button type="button" className={swatch(paint === "hide", false)} onClick={() => setPaint("hide")} title={`${hideLabel} (D)`} aria-label={hideLabel} />
        <button type="button" className={swatch(paint === "show", true)} onClick={() => setPaint("show")} title={showLabel} aria-label={showLabel} />
        <button type="button" className={btn()} onClick={() => run({ a: "swap" })} title={t("สลับ (X)", "Swap (X)")}><Icon value="i:arrows-exchange" /> X</button>
        <span className="text-[11px] text-slate-500">{paint === "hide" ? hideLabel : showLabel}</span>
      </div>
      {tool === "brush" && <>
        <RangeInput label={t("ขนาดแปรง  [ ]", "Brush size  [ ]")} unit="px" value={brush} min={1} max={maxBrush} onChange={setBrush} />
        <RangeInput label={t("ขอบนุ่ม  Shift+[ ]", "Softness  Shift+[ ]")} unit="%" value={soft} min={0} max={100} onChange={setSoft} />
        <RangeInput label={t("ความทึบ  0-9", "Opacity  0-9")} unit="%" value={opacity} min={1} max={100} onChange={setOpacity} />
      </>}
      {tool === "wand" && <>
        <RangeInput label={t("ความใกล้ของสี", "Tolerance")} value={wandTol} min={0} max={128} onChange={setWandTol} />
        <label className="flex items-center gap-1.5 text-slate-600"><input type="checkbox" className="accent-violet-600" checked={wandAll} onChange={(e) => setWandAll(e.target.checked)} /> {t("ทั้งรูป (ไม่ต้องติดกัน)", "Whole image (not just touching)")}</label>
      </>}
      {(tool === "pen" || tool === "lasso") && (pen || lasso) && (
        <div className="flex flex-wrap gap-1">
          <button type="button" className={btn(true)} onClick={() => commitPath()} disabled={(pen?.nodes.length ?? lasso?.length ?? 0) < 3}><Icon value="i:check" /> {t("ทำเป็นพื้นที่เลือก (Enter)", "Make selection (Enter)")}</button>
          <button type="button" className={btn()} onClick={() => cancelPath()}><Icon value="i:x" /> {t("ยกเลิกเส้น (Esc)", "Cancel path (Esc)")}</button>
        </div>
      )}
      <div className="space-y-1.5 border-t border-slate-100 pt-2">
        <p className="font-medium text-slate-700">{t("พื้นที่เลือก", "Selection")} {!hasSel && <span className="font-normal text-slate-400">· {t("ยังไม่ได้เลือก (ระบายได้ทั้งรูป)", "none (paint anywhere)")}</span>}</p>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={btn()} onClick={() => run({ a: "selectAll" })} title="Ctrl+A">{t("ทั้งหมด", "All")}</button>
          <button type="button" className={btn()} disabled={!hasSel} onClick={() => run({ a: "deselect" })} title="Ctrl+D">{t("ยกเลิกเลือก", "Deselect")}</button>
          <button type="button" className={btn()} onClick={() => run({ a: "invertSel" })} title="Ctrl+Shift+I">{t("กลับด้าน", "Invert")}</button>
        </div>
        {hasSel && <>
          <div className="flex flex-wrap gap-1">
            <button type="button" className={btn()} onClick={() => fillSel("hide")} title="Delete"><span className="h-3 w-3 rounded-sm bg-slate-900" /> {hideLabel} {t("ในที่เลือก", "inside")}</button>
            <button type="button" className={btn()} onClick={() => fillSel("show")} title="Alt+Delete"><span className="h-3 w-3 rounded-sm border border-slate-300 bg-white" /> {showLabel} {t("ในที่เลือก", "inside")}</button>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <input type="number" min={1} max={200} value={modPx} onChange={(e) => setModPx(Math.max(1, Math.min(200, Math.round(Number(e.target.value) || 1))))} className="h-7 w-14 rounded-md border border-slate-200 px-1.5 text-[12px]" aria-label={t("ระยะ (px)", "Amount (px)")} />
            <span className="text-slate-500">px</span>
            <button type="button" className={btn()} onClick={() => editSel((s) => (s ? growSel(s, size.w, size.h, modPx) : s))}>{t("ขยาย", "Expand")}</button>
            <button type="button" className={btn()} onClick={() => editSel((s) => (s ? shrinkSel(s, size.w, size.h, modPx) : s))}>{t("หด", "Contract")}</button>
            <button type="button" className={btn()} onClick={() => editSel((s) => (s ? featherSel(s, size.w, size.h, modPx) : s))}>{t("ขอบนุ่ม", "Feather")}</button>
          </div>
        </>}
      </div>
      <div className="space-y-1.5 border-t border-slate-100 pt-2">
        <p className="font-medium text-slate-700">{t("หน้ากาก", "Mask")}</p>
        <div className="flex flex-wrap gap-1">
          <button type="button" className={btn()} onClick={invertMask} title="Ctrl+I"><Icon value="i:arrows-exchange" /> {t("กลับด้าน", "Invert")}</button>
          <button type="button" className={btn(overlay)} onClick={() => setOverlay((v) => !v)} title="\"><span className="h-3 w-3 rounded-sm bg-red-500/60" /> {t("สีแดงทับ", "Red overlay")}</button>
          <button type="button" className={btn()} onClick={() => { snap(); const k = cv.current!; const g = ctx(k.mask); g.globalCompositeOperation = "source-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, size.w, size.h); setDirty(true); redraw(); }}><Icon value="i:refresh" /> {erase ? t("คืนทั้งหมด", "Restore all") : t("โชว์ทั้งหมด", "Show all")}</button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      <div ref={rootRef} tabIndex={-1} className="relative flex h-[min(68vh,820px)] min-h-[360px] flex-col gap-2 outline-none sm:flex-row">
        {/* แถบเครื่องมือ PC */}
        <div className="hidden flex-none flex-col items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 sm:flex">
          {toolButtons(true)}
          <span className="my-1 h-px w-6 bg-slate-200" />
          <button type="button" className="flex h-9 w-9 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 disabled:opacity-30" disabled={!steps} onClick={undo} title={t("ย้อน (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อน", "Undo")}><Icon value="i:arrow-back-up" /></button>
          <button type="button" className={`flex h-9 w-9 items-center justify-center rounded-md hover:bg-slate-100 ${help ? "bg-violet-50 text-violet-800" : "text-slate-600"}`} onClick={() => setHelp((v) => !v)} title={t("คีย์ลัด (?)", "Shortcuts (?)")} aria-label={t("คีย์ลัด", "Shortcuts")}><Icon value="i:keyboard" /></button>
        </div>

        {/* พื้นที่งาน */}
        <div className="relative min-h-[220px] min-w-0 flex-1">
          {/* WorkStage ต้องอยู่ตั้งแต่แรก (วัดขนาดกล่องตอนเปิด) — รูปยังไม่มา = ข้อความรอทับ */}
          {!size.w && !err && <p className="absolute inset-x-0 top-10 z-10 text-center text-[13px] text-slate-500">{t("กำลังโหลดรูป…", "Loading image…")}</p>}
          {(
            <WorkStage ws={ws} className="h-full rounded-lg">
              <div ref={layerRef} className="relative touch-none" style={{ width: size.w * scale, height: size.h * scale, visibility: size.w ? undefined : "hidden", cursor, background: "repeating-conic-gradient(#e2e8f0 0 25%, #fff 0 50%) 0 0 / 16px 16px" }}
                onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { touches.current.delete(e.pointerId); cancelActive(); }}
                onPointerLeave={() => setHover(null)} onDoubleClick={() => { if (tool === "lasso" || tool === "pen") commitPath(); }}>
                <canvas ref={viewRef} width={size.w} height={size.h} className="absolute inset-0 h-full w-full" />
                <canvas ref={antsRef} width={size.w} height={size.h} className="pointer-events-none absolute inset-0 h-full w-full" style={{ imageRendering: "pixelated" }} />
                <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="none">
                  {rectPrev && <rect x={rectPrev.x} y={rectPrev.y} width={rectPrev.w} height={rectPrev.h} fill="rgba(124,58,237,0.08)" stroke="#111" strokeWidth={sw} strokeDasharray={`${4 / scale} ${4 / scale}`} />}
                  {lasso && <polyline points={[...lasso, ...(hover && lasso.length ? [hover] : [])].map((q) => `${q.x},${q.y}`).join(" ")} fill="rgba(124,58,237,0.08)" stroke="#7c3aed" strokeWidth={sw} />}
                  {pen && <>
                    <path d={penD} fill={pen.closed ? "rgba(124,58,237,0.10)" : "none"} stroke="#7c3aed" strokeWidth={sw} />
                    {!pen.closed && hover && pen.nodes.length > 0 && <line x1={pen.nodes[pen.nodes.length - 1].x} y1={pen.nodes[pen.nodes.length - 1].y} x2={hover.x} y2={hover.y} stroke="#7c3aed" strokeWidth={sw} strokeDasharray={`${3 / scale} ${3 / scale}`} />}
                    {pen.nodes.map((n, i) => {
                      const showH = pen.closed || i === pen.nodes.length - 1;
                      const hs = 3.5 / scale, ns = 4 / scale;
                      return <g key={i}>
                        {showH && (n.ix !== n.x || n.iy !== n.y) && <><line x1={n.x} y1={n.y} x2={n.ix} y2={n.iy} stroke="#a78bfa" strokeWidth={sw * 0.8} /><circle cx={n.ix} cy={n.iy} r={hs} fill="#fff" stroke="#7c3aed" strokeWidth={sw} /></>}
                        {showH && (n.ox !== n.x || n.oy !== n.y) && <><line x1={n.x} y1={n.y} x2={n.ox} y2={n.oy} stroke="#a78bfa" strokeWidth={sw * 0.8} /><circle cx={n.ox} cy={n.oy} r={hs} fill="#fff" stroke="#7c3aed" strokeWidth={sw} /></>}
                        <rect x={n.x - ns} y={n.y - ns} width={ns * 2} height={ns * 2} fill={i === 0 && !pen.closed ? "#7c3aed" : "#fff"} stroke="#7c3aed" strokeWidth={sw} />
                      </g>;
                    })}
                  </>}
                </svg>
                {tool === "brush" && hover && <span className="pointer-events-none absolute rounded-full border-2 border-violet-600/80" style={{ left: hover.x * scale - (brush * scale) / 2, top: hover.y * scale - (brush * scale) / 2, width: brush * scale, height: brush * scale, boxShadow: "0 0 0 1px #fff" }} />}
              </div>
            </WorkStage>
          )}
          {help && (
            <div className="absolute inset-2 z-30 overflow-auto rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
              <div className="mb-2 flex items-center"><b className="text-[13px] font-medium text-slate-800">{t("คีย์ลัด (เหมือน Photoshop)", "Shortcuts (like Photoshop)")}</b><span className="flex-1" /><button type="button" className={btn()} onClick={() => setHelp(false)}><Icon value="i:x" /> {t("ปิด", "Close")}</button></div>
              <table className="w-full text-[12px]"><tbody>
                {MASK_SHORTCUTS.map(([k, th, en]) => <tr key={k} className="border-t border-slate-100"><td className="whitespace-nowrap py-1 pr-3 font-mono text-slate-800">{k}</td><td className="py-1 text-slate-600">{t(th, en)}</td></tr>)}
              </tbody></table>
              <p className="mt-2 text-[11px] text-slate-500">{t("มือถือ: นิ้วเดียวระบาย/เลือก · สองนิ้วเลื่อน/ซูม", "Phone: one finger paints/selects · two fingers pan/zoom")}</p>
            </div>
          )}
        </div>

        {/* ตั้งค่า: PC = แผงขวา · มือถือ = ใต้ภาพ */}
        <div className="max-h-44 flex-none overflow-auto rounded-lg border border-slate-200 bg-white p-2 sm:max-h-none sm:w-60">
          <div className="mb-2 flex items-center gap-1 sm:hidden">
            <button type="button" className={btn()} disabled={!steps} onClick={undo}><Icon value="i:arrow-back-up" /> {t("ย้อน", "Undo")}</button>
            <button type="button" className={btn(help)} onClick={() => setHelp((v) => !v)}><Icon value="i:keyboard" /> ?</button>
          </div>
          {settings}
        </div>

        {/* แถบเครื่องมือมือถือ */}
        <div className="flex flex-none items-stretch gap-0.5 rounded-lg border border-slate-200 bg-white p-1 sm:hidden">{toolButtons(false)}</div>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2">
        {err && <span className="text-[12px] text-rose-600">{err}</span>}
        <span className="flex-1" />
        <button type="button" onClick={onClose} disabled={busy} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={busy || !size.w || !dirty} className="inline-flex h-8 items-center gap-1 rounded-md bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-40"><Icon value="i:check" /> {busy ? t("กำลังบันทึก…", "Saving…") : t("ใช้ผลนี้", "Apply")}</button>
      </div>
    </div>
  );
}
