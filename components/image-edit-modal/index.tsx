"use client";

/**
 * 🖌️ ตัวแต่งรูป (ของกลาง) — ครอปตามสัดส่วน · ซูมเข้า/ออกเกินขอบรูป (เติมสีพื้น) · ลากขยับรูป + จัดกลาง · ยางลบเชือก/รอย
 * --------------------------------------------------------------------------
 * - โหมด "ครอป / ขยับ": เลือกสัดส่วน (ตามรูปเดิม/1:1/4:5/3:4) · ซูม (สไลเดอร์/ลูกกลิ้ง/สองนิ้ว) · ลากรูปขยับได้ทุกทิศ
 *   ผ่านกึ่งกลางแล้วดูดเข้า + เส้นช่วย · ปุ่ม "จัดกลาง" หาสินค้าจากสีพื้นแล้ววางกลางกรอบ
 * - ส่วนที่เกินรูป = เติมสี: อัตโนมัติ (ดูดสีจากขอบรูป) / ขาว / เลือกเอง
 * - โหมด "ยางลบ": ระบายทับ ปล่อยมือ = เติมจากรอบข้าง (lib/image-edit inpaint · ทำในเครื่อง ไม่เสียเงิน · เหมาะพื้นเรียบ)
 * - ย้อน (Ctrl+Z) ได้ทุกขั้น · "เริ่มใหม่" = กลับรูปตอนเปิด · มีการแก้แล้วปิด = ถามก่อน
 * - ผลลัพธ์ = Blob (ผู้เรียกบันทึกเอง เช่น /api/assets/[id]/replace ที่เก็บต้นฉบับเป็นเวอร์ชันให้)
 * ต่างจาก ImageFreeCropModal: ตัวนั้นตัดได้แค่ในรูป + หมุน · ตัวนี้วางรูปในกรอบ (เกินขอบได้) + ยางลบ
 * คู่มือ docs/image-edit-modal.md
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { loadImageEl } from "@/components/image-crop-picker";
import { fetchR2Blob } from "@/lib/r2-image";
import { useUserPref } from "@/lib/use-user-pref";
import { shortcutKey } from "@/lib/shortcut-key";
import { ASPECTS, aspectValue, contentBox, edgeColor, editedFileName, frameLayout, fromHex, inpaint, snapCenter, toHex, type AspectKey } from "@/lib/image-edit";

export type ImageEditResult = { blob: Blob; w: number; h: number; fileName: string; type: "image/jpeg" | "image/png" };
type View = { aspect: AspectKey; zoom: number; ox: number; oy: number };
type Op = { kind: "view"; v: View } | { kind: "erase"; x: number; y: number; data: ImageData };

const ZMIN = 0.3, ZMAX = 4;
const MAX_WORK = 4000;   // ด้านยาวสุดที่แก้ในเครื่อง (รูป SAMPLE ย่อ 2400 อยู่แล้ว)
const isAspect = (v: unknown): AspectKey | null => (ASPECTS.some((a) => a.key === v) ? (v as AspectKey) : null);
const isFill = (v: unknown): string | null => (v === "auto" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) ? v : null);

export function ImageEditModal({ open, src, fileName, onClose, onSave, zIndex, maxSide = 2400 }: {
  open: boolean;
  /** URL รูป r2 (/api/r2-image?key=…) หรือ blob: */
  src: string;
  fileName: string;
  onClose: () => void;
  /** บันทึกผลลัพธ์ — throw = แจ้งพลาดและไม่ปิดป๊อป */
  onSave: (r: ImageEditResult) => Promise<void>;
  zIndex?: number;
  maxSide?: number;
}) {
  const t = useT();
  const toast = useToast();
  const [aspectPref, setAspectPref] = useUserPref<AspectKey>("image_edit_aspect", "orig", isAspect);
  const [fillPref, setFillPref] = useUserPref<string>("image_edit_fill", "auto", isFill);
  const work = useRef<HTMLCanvasElement | null>(null);
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [rev, setRev] = useState(0);                       // วาดใหม่หลังลบ/ย้อน
  const [autoColor, setAutoColor] = useState("#ffffff");
  const [view, setView] = useState<View>({ aspect: "orig", zoom: 1, ox: 0, oy: 0 });
  const [tool, setTool] = useState<"frame" | "erase">("frame");
  const [brush, setBrush] = useState(24);
  const [hist, setHist] = useState<Op[]>([]);
  const [busy, setBusy] = useState(false);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [guide, setGuide] = useState({ x: false, y: false });
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [wrapEl, setWrapEl] = useState<HTMLDivElement | null>(null);   // ป๊อปวาดเนื้อหาทีหลัง → ใช้ callback ref
  const cvRef = useRef<HTMLCanvasElement | null>(null);
  const ovRef = useRef<HTMLCanvasElement | null>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pts = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);
  const stroke = useRef<{ x: number; y: number }[] | null>(null);
  const fill = fillPref === "auto" ? autoColor : fillPref;

  // ── เปิดรูป → canvas ทำงาน (แก้พิกเซลจริงที่นี่) ──
  useEffect(() => {
    if (!open || !src) return;
    let alive = true, blobUrl: string | null = null;
    setReady(false); setLoadErr(null); setHist([]); setTool("frame");
    setView({ aspect: aspectPref, zoom: 1, ox: 0, oy: 0 });
    (async () => {
      let url = src;
      if (!/^(blob|data):/.test(src)) { blobUrl = URL.createObjectURL(await fetchR2Blob(src)); url = blobUrl; }
      const img = await loadImageEl(url);
      const k = Math.min(1, MAX_WORK / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("canvas");
      ctx.drawImage(img, 0, 0, c.width, c.height);
      if (!alive) return;
      work.current = c;
      setAutoColor(toHex(edgeColor(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)));
      setReady(true); setRev((r) => r + 1);
    })().catch(() => { if (alive) setLoadErr(t("โหลดรูปไม่ได้ ลองปิดแล้วเปิดใหม่", "Couldn't load the image. Close and try again.")); });
    return () => { alive = false; if (blobUrl) URL.revokeObjectURL(blobUrl); };
  }, [open, src]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ค่าสัดส่วนที่จำไว้โหลดมาทีหลัง (ค่าของผู้ใช้จากเซิร์ฟเวอร์) → ใช้ถ้ายังไม่ได้แก้อะไร
  useEffect(() => { if (open && !hist.length) setView((v) => (v.aspect === aspectPref ? v : { ...v, aspect: aspectPref, ox: 0, oy: 0 })); }, [aspectPref]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── ขนาดพื้นที่แสดง ──
  useEffect(() => {
    const el = wrapEl;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [wrapEl]);

  const imgW = work.current?.width ?? 1, imgH = work.current?.height ?? 1;
  const L = useMemo(() => frameLayout({ imgW, imgH, aspect: aspectValue(view.aspect, imgW, imgH), zoom: view.zoom, ox: view.ox, oy: view.oy, maxSide }),
    [imgW, imgH, view, maxSide]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pad = 16;
  const s = box.w && box.h ? Math.min((box.w - pad * 2) / L.frameW, (box.h - pad * 2) / L.frameH) : 0;   // px จอ ต่อ px กรอบ
  const dispW = Math.max(1, Math.round(L.frameW * s)), dispH = Math.max(1, Math.round(L.frameH * s));

  // ── วาดตัวอย่าง ──
  useEffect(() => {
    const cv = cvRef.current, w = work.current;
    if (!cv || !w || !ready || !s) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(dispW * dpr); cv.height = Math.round(dispH * dpr);
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = fill; ctx.fillRect(0, 0, dispW, dispH);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(w, L.drawX * s, L.drawY * s, L.drawW * s, L.drawH * s);
    ctx.strokeStyle = "rgba(37,99,235,.9)"; ctx.setLineDash([5, 4]); ctx.lineWidth = 1;
    if (guide.x) { ctx.beginPath(); ctx.moveTo(dispW / 2, 0); ctx.lineTo(dispW / 2, dispH); ctx.stroke(); }
    if (guide.y) { ctx.beginPath(); ctx.moveTo(0, dispH / 2); ctx.lineTo(dispW, dispH / 2); ctx.stroke(); }
  }, [ready, rev, L, s, dispW, dispH, fill, guide]);

  // ── ชั้นแปรงยางลบ ──
  const drawOverlay = useCallback(() => {
    const ov = ovRef.current;
    if (!ov) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (ov.width !== Math.round(dispW * dpr)) { ov.width = Math.round(dispW * dpr); ov.height = Math.round(dispH * dpr); }
    const ctx = ov.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dispW, dispH);
    const st = stroke.current;
    if (st && st.length) {
      ctx.strokeStyle = "rgba(239,68,68,.45)"; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = brush;
      ctx.beginPath(); ctx.moveTo(st[0].x, st[0].y); st.forEach((p) => ctx.lineTo(p.x, p.y)); if (st.length === 1) ctx.lineTo(st[0].x + 0.1, st[0].y); ctx.stroke();
    }
    if (tool === "erase" && cursor) { ctx.strokeStyle = "rgba(239,68,68,.9)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cursor.x, cursor.y, brush / 2, 0, Math.PI * 2); ctx.stroke(); }
  }, [dispW, dispH, brush, tool, cursor]);
  useEffect(() => { drawOverlay(); }, [drawOverlay]);

  const pushView = useCallback((v: View) => setHist((h) => [...h.slice(-49), { kind: "view", v }]), []);
  const setViewRec = (next: Partial<View>) => { pushView(view); setView((v) => ({ ...v, ...next })); };

  // ── ยางลบ: เส้นที่ระบาย (พิกัดจอ) → mask ในพิกัดรูป → เติมจากรอบข้าง ──
  const applyErase = () => {
    const st = stroke.current, w = work.current;
    stroke.current = null;
    if (!st || !st.length || !w || !s) { drawOverlay(); return; }
    const z = L.drawW / imgW;
    const toImg = (p: { x: number; y: number }) => ({ x: (p.x / s - L.drawX) / z, y: (p.y / s - L.drawY) / z });
    const ip = st.map(toImg), r = brush / 2 / (s * z);
    const m = Math.ceil(r) + 6;
    const x0 = Math.max(0, Math.floor(Math.min(...ip.map((p) => p.x)) - m)), y0 = Math.max(0, Math.floor(Math.min(...ip.map((p) => p.y)) - m));
    const x1 = Math.min(imgW, Math.ceil(Math.max(...ip.map((p) => p.x)) + m)), y1 = Math.min(imgH, Math.ceil(Math.max(...ip.map((p) => p.y)) + m));
    if (x1 <= x0 || y1 <= y0) { drawOverlay(); return; }   // ระบายนอกรูป
    const rw = x1 - x0, rh = y1 - y0;
    const mc = document.createElement("canvas"); mc.width = rw; mc.height = rh;
    const mctx = mc.getContext("2d");
    const wctx = w.getContext("2d", { willReadFrequently: true });
    if (!mctx || !wctx) return;
    mctx.strokeStyle = "#000"; mctx.lineCap = "round"; mctx.lineJoin = "round"; mctx.lineWidth = r * 2;
    mctx.beginPath(); mctx.moveTo(ip[0].x - x0, ip[0].y - y0); ip.forEach((p) => mctx.lineTo(p.x - x0, p.y - y0)); if (ip.length === 1) mctx.lineTo(ip[0].x - x0 + 0.1, ip[0].y - y0); mctx.stroke();
    const md = mctx.getImageData(0, 0, rw, rh).data, mask = new Uint8Array(rw * rh);
    let any = 0;
    for (let i = 0; i < rw * rh; i++) if (md[i * 4 + 3] > 40) { mask[i] = 1; any++; }
    if (!any) { drawOverlay(); return; }
    const before = wctx.getImageData(x0, y0, rw, rh);
    const region = wctx.getImageData(x0, y0, rw, rh);
    inpaint(region.data, rw, rh, mask);
    wctx.putImageData(region, x0, y0);
    setHist((h) => [...h.slice(-29), { kind: "erase", x: x0, y: y0, data: before }]);
    setRev((v) => v + 1);
    drawOverlay();
  };

  const undo = useCallback(() => {
    setHist((h) => {
      const op = h[h.length - 1];
      if (!op) return h;
      if (op.kind === "view") setView(op.v);
      else { work.current?.getContext("2d")?.putImageData(op.data, op.x, op.y); setRev((v) => v + 1); }
      return h.slice(0, -1);
    });
  }, []);
  const resetAll = () => {
    hist.slice().reverse().forEach((op) => { if (op.kind === "erase") work.current?.getContext("2d")?.putImageData(op.data, op.x, op.y); });
    setHist([]); setView({ aspect: view.aspect, zoom: 1, ox: 0, oy: 0 }); setRev((v) => v + 1);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "z" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, undo]);

  // ── จัดกลาง: หาสินค้าจากสีพื้น (รูปย่อ ≤400px พอ) ──
  const centerProduct = () => {
    const w = work.current;
    if (!w) return;
    const k = Math.min(1, 400 / Math.max(imgW, imgH));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(imgW * k)); c.height = Math.max(1, Math.round(imgH * k));
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(w, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const b = contentBox(d, c.width, c.height, fromHex(autoColor), 40);
    if (!b) { toast.info(t("หาสินค้าในรูปไม่เจอ (พื้นกับสินค้าสีใกล้กัน) ลองลากเองได้", "Couldn't find the product. Drag it instead.")); return; }
    const z = L.drawW / imgW;
    const cx = (b.x + b.w / 2) / k, cy = (b.y + b.h / 2) / k;
    setViewRec({ ox: (imgW / 2 - cx) * z, oy: (imgH / 2 - cy) * z });
  };

  // ── เมาส์/นิ้ว ──
  const local = (e: RPointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!ready) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p = local(e);
    pts.current.set(e.pointerId, p);
    if (pts.current.size === 2) {   // สองนิ้ว = ซูม
      const [a, b] = [...pts.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: view.zoom };
      drag.current = null; stroke.current = null; drawOverlay();
      return;
    }
    if (tool === "erase") { stroke.current = [p]; drawOverlay(); return; }
    pushView(view);
    drag.current = { x: p.x, y: p.y, ox: view.ox, oy: view.oy };
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const p = local(e);
    if (tool === "erase") setCursor(p);
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, p);
    if (pinch.current && pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()];
      const z = Math.min(ZMAX, Math.max(ZMIN, pinch.current.zoom * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d)));
      setView((v) => ({ ...v, zoom: z }));
      return;
    }
    if (tool === "erase" && stroke.current) { stroke.current.push(p); drawOverlay(); return; }
    const d = drag.current;
    if (!d || !s) return;
    const tol = 8 / s;
    const ox = snapCenter(d.ox + (p.x - d.x) / s, tol), oy = snapCenter(d.oy + (p.y - d.y) / s, tol);
    setGuide({ x: ox === 0, y: oy === 0 });
    setView((v) => ({ ...v, ox, oy }));
  };
  const onUp = (e: RPointerEvent<HTMLCanvasElement>) => {
    pts.current.delete(e.pointerId);
    if (pinch.current) { if (pts.current.size < 2) pinch.current = null; return; }
    if (tool === "erase") { applyErase(); return; }
    drag.current = null; setGuide({ x: false, y: false });
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!ready) return;
    const z = Math.min(ZMAX, Math.max(ZMIN, view.zoom * Math.exp(-e.deltaY * 0.0015)));
    setView((v) => ({ ...v, zoom: z }));
  };
  const nudge = (dx: number, dy: number) => { const step = Math.max(L.frameW, L.frameH) / 100; setViewRec({ ox: view.ox + dx * step, oy: view.oy + dy * step }); };

  const save = async () => {
    const w = work.current;
    if (!w) return;
    setBusy(true);
    try {
      const c = document.createElement("canvas"); c.width = L.outW; c.height = L.outH;
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("canvas");
      const k = L.outW / L.frameW;
      ctx.fillStyle = fill; ctx.fillRect(0, 0, c.width, c.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(w, L.drawX * k, L.drawY * k, L.drawW * k, L.drawH * k);
      const type: "image/jpeg" | "image/png" = /\.png$/i.test(fileName) ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), type, 0.92));
      await onSave({ blob, w: c.width, h: c.height, fileName: editedFileName(fileName, type), type });
      setHist([]);
      onClose();
    } catch (err) {
      toast.error(t("บันทึกรูปไม่สำเร็จ", "Couldn't save the image") + (err instanceof Error && err.message && err.message !== "toBlob" ? `: ${err.message}` : ""));
    } finally { setBusy(false); }
  };

  const dirty = hist.length > 0;
  const seg = (on: boolean) => `h-8 px-2.5 rounded-lg border text-[12.5px] ${on ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const zoomPct = Math.round(view.zoom * 100);
  const sw = (c: string, on: boolean, label: string, onClick: () => void) => (
    <button type="button" onClick={onClick} title={label} aria-label={label} aria-pressed={on}
      className={`h-7 w-7 rounded-full border border-slate-300 ${on ? "ring-2 ring-violet-500 ring-offset-1" : ""}`} style={{ background: c }} />
  );

  return (
    <ERPModal open={open} onClose={onClose} title={t(`แต่งรูป · ${fileName}`, `Edit image · ${fileName}`)} size="xl" loading={busy} zIndex={zIndex} hasUnsavedChanges={dirty}
      headerActions={<>
        <button type="button" onClick={undo} disabled={!hist.length} title={t("ย้อน (Ctrl+Z)", "Undo (Ctrl+Z)")} className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] text-slate-600 hover:bg-slate-100 disabled:opacity-40"><Icon value="i:arrow-back-up" />{t("ย้อน", "Undo")}</button>
        <button type="button" onClick={resetAll} disabled={!dirty} className="h-8 rounded-lg px-2 text-[12.5px] text-slate-600 hover:bg-slate-100 disabled:opacity-40">{t("เริ่มใหม่", "Start over")}</button>
      </>}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="hidden text-[11.5px] text-slate-400 sm:inline">{t(`ได้รูป ${L.outW}×${L.outH} px · ต้นฉบับเก็บไว้ในประวัติ กู้คืนได้`, `Output ${L.outW}×${L.outH} px · original kept in history`)}</span>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => void save()} disabled={busy || !ready || !dirty} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
          </div>
        </div>
      }>
      <div className="flex flex-col gap-3 sm:flex-row">
        <div ref={setWrapEl} onWheel={onWheel} className="relative flex h-[52vh] min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-lg bg-slate-100 sm:h-[64vh]"
          style={{ backgroundImage: "linear-gradient(45deg,#e2e8f0 25%,transparent 25%,transparent 75%,#e2e8f0 75%),linear-gradient(45deg,#e2e8f0 25%,transparent 25%,transparent 75%,#e2e8f0 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" }}>
          {loadErr ? <p className="px-4 text-center text-sm text-rose-600">{loadErr}</p>
            : !ready ? <p className="text-sm text-slate-500">{t("กำลังเปิดรูป…", "Opening image…")}</p>
            : (
              <div className="relative shadow-sm" style={{ width: dispW, height: dispH }}>
                <canvas ref={cvRef} className="absolute inset-0 h-full w-full" />
                <canvas ref={ovRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={() => setCursor(null)}
                  className={`absolute inset-0 h-full w-full touch-none ${tool === "erase" ? "cursor-none" : drag.current ? "cursor-grabbing" : "cursor-grab"}`} />
              </div>
            )}
        </div>

        <div className="flex shrink-0 flex-col gap-3 text-[13px] sm:w-60">
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setTool("frame")} className={`${seg(tool === "frame")} inline-flex flex-1 items-center justify-center gap-1`}><Icon value="i:crop" />{t("ครอป / ขยับ", "Crop / move")}</button>
            <button type="button" onClick={() => { setTool("erase"); setCursor(null); }} className={`${seg(tool === "erase")} inline-flex flex-1 items-center justify-center gap-1`}><Icon value="i:eraser" />{t("ยางลบ", "Eraser")}</button>
          </div>

          {tool === "frame" ? (<>
            <div>
              <div className="mb-1 text-slate-500">{t("สัดส่วน", "Ratio")}</div>
              <div className="flex flex-wrap gap-1.5">
                {ASPECTS.map((a) => <button key={a.key} type="button" onClick={() => { setViewRec({ aspect: a.key, ox: 0, oy: 0 }); setAspectPref(a.key); }} className={seg(view.aspect === a.key)}>{t(a.th, a.en)}</button>)}
              </div>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-slate-500"><span>{t("ซูม", "Zoom")}</span>
                <button type="button" onClick={() => setViewRec({ zoom: 1 })} className="text-[11.5px] text-violet-600 hover:underline">{zoomPct === 100 ? t("พอดีรูป", "Fit") : `${zoomPct}% · ${t("พอดีรูป", "fit")}`}</button></div>
              <input type="range" min={Math.round(ZMIN * 100)} max={Math.round(ZMAX * 100)} step={1} value={zoomPct}
                onPointerDown={() => pushView(view)} onChange={(e) => setView((v) => ({ ...v, zoom: Number(e.target.value) / 100 }))} className="w-full accent-violet-600" />
              <div className="text-[11.5px] text-slate-400">{zoomPct < 100 ? t("ขอบเกินรูป → เติมสี", "Beyond edges → filled") : zoomPct > 100 ? t("ครอปเข้า", "Cropping in") : t("เห็นทั้งรูป", "Whole image")} · {t("ลากรูปเพื่อขยับ", "drag to move")}</div>
            </div>
            <div>
              <div className="mb-1 text-slate-500">{t("ขยับรูป", "Move")}</div>
              <div className="flex flex-wrap gap-1">
                {([["←", -1, 0, t("ซ้าย", "Left")], ["→", 1, 0, t("ขวา", "Right")], ["↑", 0, -1, t("ขึ้น", "Up")], ["↓", 0, 1, t("ลง", "Down")]] as const).map(([ch, dx, dy, lb]) => (
                  <button key={ch} type="button" onClick={() => nudge(dx, dy)} aria-label={lb} title={lb} className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">{ch}</button>
                ))}
                <button type="button" onClick={centerProduct} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[12.5px] text-slate-600 hover:bg-slate-50"><Icon value="i:target" />{t("จัดกลาง", "Center")}</button>
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-slate-500">{t("สีเติมส่วนที่เกินรูป", "Fill beyond edges")}</div>
              <div className="flex items-center gap-2">
                {sw(autoColor, fillPref === "auto", t("อัตโนมัติ (สีพื้นจากขอบรูป)", "Auto (from image edge)"), () => setFillPref("auto"))}
                {sw("#ffffff", fillPref === "#ffffff", t("ขาว", "White"), () => setFillPref("#ffffff"))}
                <label className={`relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border border-slate-300 ${fillPref !== "auto" && fillPref !== "#ffffff" ? "ring-2 ring-violet-500 ring-offset-1" : ""}`} title={t("เลือกสีเอง", "Pick a color")}
                  style={{ background: fillPref !== "auto" && fillPref !== "#ffffff" ? fillPref : "conic-gradient(#f87171,#facc15,#4ade80,#60a5fa,#c084fc,#f87171)" }}>
                  <input type="color" value={fillPref !== "auto" ? fillPref : autoColor} onChange={(e) => setFillPref(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t("เลือกสีเอง", "Pick a color")} />
                </label>
              </div>
              <div className="mt-1 text-[11.5px] text-slate-400">{t("วงแรก = ดูดสีพื้นจากขอบรูปให้เอง", "First = matched from the image edge")}</div>
            </div>
          </>) : (
            <div>
              <div className="mb-1 flex justify-between text-slate-500"><span>{t("ขนาดแปรง", "Brush size")}</span><span>{brush}px</span></div>
              <input type="range" min={6} max={80} step={1} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="w-full accent-violet-600" />
              <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">{t("ระบายทับเชือก/รอยที่ไม่เอา ปล่อยมือแล้วระบบเติมจากพื้นรอบ ๆ ให้ · ได้ผลดีบนพื้นเรียบ ถ้าเห็นรอยกด ย้อน แล้วระบายให้กว้างขึ้นเล็กน้อย · ซูมด้วยลูกกลิ้ง/สองนิ้ว ได้ระหว่างลบ",
                "Paint over the string or mark. On release it's filled from the surroundings. Works best on plain backgrounds. Undo and paint a little wider if you see a trace.")}</p>
            </div>
          )}
        </div>
      </div>
    </ERPModal>
  );
}
