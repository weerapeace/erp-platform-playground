"use client";
/**
 * 🧽 ยางลบของแผงแต่งรูป — ระบายลบบางส่วนของรูป (หรือคืนส่วนที่ลบ) แบบไม่ทำลายต้นฉบับ
 *   ผู้เรียกเก็บ: รูปต้นฉบับ (คืนได้ทุกเมื่อ) + หน้ากาก (ขาว = เก็บ · ใส = ลบ) ไว้เปิดแก้ต่อ + รูปผลลัพธ์ (ใช้วาด/พิมพ์)
 *   แปรง: ลบ / คืน · ขนาด · ขอบนุ่ม · ย้อน (Ctrl+Z) · คืนทั้งหมด · มีการแก้แล้วปิด = ถามก่อน
 * ใช้คู่ PhotoFxPanel (prop erase) · ตัวอย่าง: components/card-designer
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { RangeInput } from "@/components/range-input";
import { fetchR2Blob } from "@/lib/r2-image";
import { shortcutKey } from "@/lib/shortcut-key";

const WORK_MAX = 1600;
const HIST_MAX = 20;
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

export function EraseModal({ imageUrl, maskUrl, onSave, onClose }: {
  /** รูปต้นฉบับ (ลิงก์ที่โหลดได้) */
  imageUrl: string;
  /** หน้ากากเดิม (เปิดแก้ต่อ) */
  maskUrl?: string | null;
  onSave: (r: { image: Blob; mask: Blob }) => Promise<void> | void;
  onClose: () => void;
}) {
  const t = useT();
  const viewRef = useRef<HTMLCanvasElement>(null);
  const img = useRef<HTMLCanvasElement | null>(null);
  const mask = useRef<HTMLCanvasElement | null>(null);
  const hist = useRef<ImageData[]>([]);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<"erase" | "restore">("erase");
  const [brush, setBrush] = useState(40);
  const [soft, setSoft] = useState(true);
  const [dirty, setDirty] = useState(false);
  const [steps, setSteps] = useState(0);
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  const redraw = useCallback(() => {
    const c = viewRef.current, m = mask.current, b = img.current;
    if (!c || !m || !b) return;
    const g = c.getContext("2d")!;
    g.globalCompositeOperation = "source-over";
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(b, 0, 0, c.width, c.height);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(m, 0, 0);
    g.globalCompositeOperation = "source-over";
  }, []);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { im: src, vector } = await loadImage(imageUrl);
        const sw = src.naturalWidth || 800, sh = src.naturalHeight || 800;
        // ไฟล์เวกเตอร์ (SVG) ไม่มีขนาดจริง → วาดใหญ่ 1200 px ให้ลบได้คม
        const k = vector ? 1200 / Math.max(sw, sh) : Math.min(1, WORK_MAX / Math.max(sw, sh));
        const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
        const bmp = document.createElement("canvas"); bmp.width = w; bmp.height = h;
        bmp.getContext("2d")!.drawImage(src, 0, 0, w, h);
        const m = document.createElement("canvas"); m.width = w; m.height = h;
        const mg = m.getContext("2d", { willReadFrequently: true })!;
        if (maskUrl) {
          try { mg.drawImage((await loadImage(maskUrl)).im, 0, 0, w, h); }
          catch { mg.fillStyle = "#fff"; mg.fillRect(0, 0, w, h); }
        } else { mg.fillStyle = "#fff"; mg.fillRect(0, 0, w, h); }
        if (off) return;
        img.current = bmp; mask.current = m;
        setBrush(Math.max(6, Math.round(Math.max(w, h) * 0.04)));
        setSize({ w, h });
      } catch { if (!off) setErr(t("โหลดรูปไม่ได้ ลองใหม่อีกครั้ง", "Couldn't load the image. Please try again.")); }
    })();
    return () => { off = true; };
  }, [imageUrl, maskUrl, t]);
  useEffect(() => { if (size.w) redraw(); }, [size, redraw]);

  const snap = () => {
    const m = mask.current; if (!m) return;
    hist.current = [...hist.current.slice(-(HIST_MAX - 1)), m.getContext("2d")!.getImageData(0, 0, m.width, m.height)];
    setSteps(hist.current.length);
  };
  const undo = useCallback(() => {
    const m = mask.current, d = hist.current.pop();
    if (!m || !d) return;
    m.getContext("2d")!.putImageData(d, 0, 0);
    setSteps(hist.current.length); redraw();
  }, [redraw]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || shortcutKey(e) !== "z") return;
      e.preventDefault(); e.stopPropagation(); undo();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [undo]);

  const dab = (x: number, y: number) => {
    const g = mask.current!.getContext("2d")!;
    const r = brush / 2;
    g.globalCompositeOperation = mode === "erase" ? "destination-out" : "source-over";
    if (soft) {
      const grad = g.createRadialGradient(x, y, r * 0.35, x, y, r);
      grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
    } else g.fillStyle = "#fff";
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.globalCompositeOperation = "source-over";
  };
  const toImg = (e: RPointerEvent) => {
    const r = viewRef.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * size.w, y: ((e.clientY - r.top) / r.height) * size.h };
  };
  const stroke = (p: { x: number; y: number }) => {
    const a = last.current ?? p;
    const d = Math.hypot(p.x - a.x, p.y - a.y), stepLen = Math.max(1, brush * 0.2);
    for (let s = stepLen; s <= d; s += stepLen) dab(a.x + ((p.x - a.x) * s) / d, a.y + ((p.y - a.y) * s) / d);
    dab(p.x, p.y);
    last.current = p; redraw();
  };
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!mask.current || busy) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ไม่มีตัวชี้ */ }
    snap(); last.current = null; stroke(toImg(e)); setDirty(true);
  };
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setCursor({ x: e.clientX - r.left, y: e.clientY - r.top });
    if (last.current && e.buttons) stroke(toImg(e));
  };
  const up = () => { last.current = null; };
  const restoreAll = () => {
    const m = mask.current; if (!m) return;
    snap();
    const g = m.getContext("2d")!; g.globalCompositeOperation = "source-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, m.width, m.height);
    setDirty(true); redraw();
  };
  const save = async () => {
    const c = viewRef.current, m = mask.current;
    if (!c || !m || busy) return;
    setBusy(true);
    try { await onSave({ image: await toBlob(c), mask: await toBlob(m) }); }
    catch (e) { setErr((e as Error).message || t("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save. Please try again.")); setBusy(false); }
  };

  const shownW = viewRef.current?.getBoundingClientRect().width || 1;
  const ring = (brush / Math.max(1, size.w)) * shownW;
  const btn = (on: boolean) => `inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-[13px] ${on ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;
  return (
    <ERPModal open onClose={busy ? () => undefined : onClose} size="lg" hasUnsavedChanges={dirty && !busy} closeOnBackdrop={false}
      title={t("ยางลบ", "Eraser")}
      description={t("ระบายส่วนที่ไม่อยากได้ · สลับเป็น \"คืน\" เพื่อระบายกลับ · รูปต้นฉบับเก็บไว้เสมอ", "Paint over parts you don't want · switch to \"Restore\" to paint them back · the original is always kept")}
      footer={<div className="flex w-full flex-wrap items-center gap-2">
        {err && <span className="text-[12px] text-rose-600">{err}</span>}
        <span className="flex-1" />
        <button type="button" onClick={onClose} disabled={busy} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={busy || !size.w || !dirty} className="inline-flex h-8 items-center gap-1 rounded-md bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-40"><Icon value="i:check" /> {busy ? t("กำลังบันทึก…", "Saving…") : t("ใช้ผลนี้", "Apply")}</button>
      </div>}>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={btn(mode === "erase")} onClick={() => setMode("erase")}><Icon value="i:eraser" /> {t("ลบ", "Erase")}</button>
          <button type="button" className={btn(mode === "restore")} onClick={() => setMode("restore")}><Icon value="i:brush" /> {t("คืน", "Restore")}</button>
          <label className="flex items-center gap-1 text-[12px] text-slate-600"><input type="checkbox" checked={soft} onChange={(e) => setSoft(e.target.checked)} className="accent-violet-600" /> {t("ขอบนุ่ม", "Soft edge")}</label>
          <span className="flex-1" />
          <button type="button" className={btn(false)} disabled={!steps} onClick={undo} title={t("ย้อน (Ctrl+Z)", "Undo (Ctrl+Z)")}><Icon value="i:arrow-back-up" /> {t("ย้อน", "Undo")}</button>
          <button type="button" className={btn(false)} onClick={restoreAll}><Icon value="i:refresh" /> {t("คืนทั้งหมด", "Restore all")}</button>
        </div>
        <RangeInput label={t("ขนาดแปรง", "Brush size")} unit="px" value={brush} min={2} max={Math.max(40, Math.round(Math.max(size.w, size.h) * 0.25))} onChange={setBrush} />
        {!size.w && !err && <p className="py-10 text-center text-[13px] text-slate-500">{t("กำลังโหลดรูป…", "Loading image…")}</p>}
        <div className="relative mx-auto max-w-full" style={{ display: size.w ? "block" : "none", aspectRatio: size.w ? `${size.w} / ${size.h}` : undefined, maxHeight: "60vh", width: size.w && size.h ? `min(100%, calc(60vh * ${size.w / size.h}))` : undefined, background: "repeating-conic-gradient(#e2e8f0 0 25%, #fff 0 50%) 0 0 / 16px 16px" }}>
          <canvas ref={viewRef} width={size.w || 1} height={size.h || 1} className="absolute inset-0 h-full w-full touch-none" style={{ cursor: "none" }}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { setCursor(null); }} />
          {cursor && <span className="pointer-events-none absolute rounded-full border-2 border-violet-600/80" style={{ left: cursor.x - ring / 2, top: cursor.y - ring / 2, width: ring, height: ring, boxShadow: "0 0 0 1px #fff" }} />}
        </div>
      </div>
    </ERPModal>
  );
}
