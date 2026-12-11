"use client";
/**
 * พู่กันเก็บขอบชิ้นส่วนหลังตัดอัตโนมัติ (ของกลาง avatar-maker)
 *   ยางลบ = ลบส่วนที่เกิน · คืน = ทาส่วนที่ถูกตัดหายกลับมาจากรูป AI (ต้องมี source)
 *   ย้อนกลับได้ทีละขั้น (ปุ่ม / Ctrl+Z) · ขยายดูได้ 2 เท่า
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { shortcutKey } from "@/lib/shortcut-key";

export function CutEditor({ layer, source, baseSrc, onChange }: {
  layer: ImageData;
  /** รูป AI ที่วางตรงแล้ว 362×620 — ไม่มี = ใช้ได้แค่ยางลบ */
  source: ImageData | null;
  /** ตัวเปล่าที่วางรองด้านหลัง */
  baseSrc: string;
  onChange: (d: ImageData) => void;
}) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  const work = useRef<ImageData>(new ImageData(new Uint8ClampedArray(layer.data), layer.width, layer.height));
  const undo = useRef<Uint8ClampedArray[]>([]);
  const [mode, setMode] = useState<"erase" | "restore">("erase");
  const [size, setSize] = useState(12);
  const [zoom, setZoom] = useState(false);
  const [showBase, setShowBase] = useState(true);
  const [, bump] = useState(0);
  const drawing = useRef(false);

  const paint = () => { ref.current?.getContext("2d")?.putImageData(work.current, 0, 0); };
  useEffect(() => {
    work.current = new ImageData(new Uint8ClampedArray(layer.data), layer.width, layer.height);
    undo.current = []; paint(); bump((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer]);

  const doUndo = () => {
    const p = undo.current.pop(); if (!p) return;
    work.current = new ImageData(p as Uint8ClampedArray<ArrayBuffer>, layer.width, layer.height); paint(); onChange(work.current); bump((n) => n + 1);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "z") { e.preventDefault(); doUndo(); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dab = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!; const r = c.getBoundingClientRect();
    const cx = ((e.clientX - r.left) / r.width) * c.width, cy = ((e.clientY - r.top) / r.height) * c.height;
    const d = work.current.data, s = source?.data, w = c.width, h = c.height, rad = size / 2;
    for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(h, Math.ceil(cy + rad)); y++)
      for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(w, Math.ceil(cx + rad)); x++) {
        if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
        const i = (y * w + x) * 4;
        if (mode === "erase") d[i + 3] = 0;
        else if (s) { d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = 255; }
      }
    paint();
  };
  const btn = (on: boolean) => `inline-flex h-8 items-center gap-1 rounded-full border px-3 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn(mode === "erase")} onClick={() => setMode("erase")}><Icon name="eraser" /> {t("ยางลบ", "Eraser")}</button>
        {source && <button type="button" className={btn(mode === "restore")} onClick={() => setMode("restore")}><Icon name="brush" /> {t("คืนส่วนที่ลบ", "Restore")}</button>}
        <label className="flex items-center gap-1 text-xs text-slate-600">{t("ขนาด", "Size")}
          <input type="range" min={4} max={40} step={1} value={size} onChange={(e) => setSize(+e.target.value)} className="w-20" />
        </label>
        <button type="button" className={btn(false)} onClick={doUndo} disabled={!undo.current.length}><Icon name="arrow-back-up" /> {t("ย้อนกลับ", "Undo")}</button>
        <button type="button" className={btn(zoom)} onClick={() => setZoom((z) => !z)}><Icon name="zoom-in" /> {t("ขยาย", "Zoom")}</button>
        <button type="button" className={btn(showBase)} onClick={() => setShowBase((v) => !v)}>{t("โชว์ตัวละคร", "Show body")}</button>
      </div>
      <div className="max-h-[70vh] overflow-auto rounded-xl border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
        <div className="relative mx-auto" style={{ width: zoom ? 724 : 362, maxWidth: zoom ? undefined : "100%" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {showBase && <img src={baseSrc} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-auto w-full opacity-50" />}
          <canvas ref={ref} width={layer.width} height={layer.height} className="relative block h-auto w-full touch-none cursor-crosshair"
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drawing.current = true; undo.current.push(new Uint8ClampedArray(work.current.data)); if (undo.current.length > 30) undo.current.shift(); dab(e); }}
            onPointerMove={(e) => { if (drawing.current) dab(e); }}
            onPointerUp={() => { if (!drawing.current) return; drawing.current = false; onChange(work.current); bump((n) => n + 1); }}
            onPointerCancel={() => { drawing.current = false; }} />
        </div>
      </div>
    </div>
  );
}
