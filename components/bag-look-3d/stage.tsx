"use client";
/**
 * 👜 BagLookStage — ภาพ 3D พรีเมียมของกล่องซิปรอบ (ลากหมุน · ปุ่มซูม · ปุ่มมุม · เปิด/ปิดกระเป๋า · กับหุ่น)
 *   ใช้ที่: BagLookModal (แต่งกระเป๋า) · ตัวสร้างจากแม่แบบทรง (ดูทรงตามขนาดสด) · คู่มือ docs/bag-look-3d.md
 *   โหลด three.js เฉพาะตอนเปิด (lib/three-loader) · ปิดแล้วคืนหน่วยความจำการ์ดจอ
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Choice } from "@/components/choice";
import type { KitParams } from "@/lib/bag-kits";
import type { BagLook } from "@/lib/bag-look";
import { r2ImageUrl } from "@/lib/r2-image";
import { loadThree } from "@/lib/three-loader";
import { useSurfaceVersion } from "@/components/fabric-lay/surface-tex";
import { moodBg } from "./mood";
import { createBagEngine, type BagDims, type BagEngine, type BagView, type PickPart } from "./engine";

export const kitDims = (p: KitParams): BagDims => ({ W: p.W, H: p.H, D: p.D, r: p.r, handLen: p.Lh, handW: p.wh });
export type BagStageApi = { shot: (v: BagView, size: number, open?: number) => HTMLCanvasElement };

export function BagLookStage({ dims, look, up, onUp, onPick, onApi, height = "h-[330px] md:h-[440px]" }: {
  dims: BagDims; look: BagLook;
  /** ฝาหน้าเปิดขึ้น (true) / พับหน้าลง (false) */ up: boolean;
  /** ให้สลับท่าเปิดในภาพได้ */ onUp?: (up: boolean) => void;
  onPick?: (p: PickPart) => void; onApi?: (a: BagStageApi | null) => void; height?: string;
}) {
  const t = useT();
  const cv = useRef<HTMLCanvasElement>(null), eng = useRef<BagEngine | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [open, setOpen] = useState(0);
  const [person, setPerson] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const live = useRef({ dims, look, up, open }); live.current = { dims, look, up, open };
  const raf = useRef(0), anim = useRef(0);
  const paint = useCallback(() => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => { raf.current = 0; const L = live.current; eng.current?.set(L.dims, L.look, L.open, L.up); });
  }, []);
  const apiRef = useRef(onApi); apiRef.current = onApi;

  useEffect(() => {
    let dead = false; const images = new Map<string, HTMLImageElement | null>();
    const image = (key: string) => {
      if (images.has(key)) return images.get(key)!;
      images.set(key, null);
      const im = new Image(); im.crossOrigin = "anonymous";
      im.onload = () => { if (dead) return; images.set(key, im); setImgErr(false); paint(); };
      im.onerror = () => { if (!dead) setImgErr(true); };
      im.src = r2ImageUrl(key, 1200) ?? "";
      return null;
    };
    let ro: ResizeObserver | null = null;
    loadThree().then((T) => {
      if (dead || !cv.current) return;
      const e = createBagEngine(T, cv.current, image); eng.current = e;
      const L = live.current; e.set(L.dims, L.look, L.open, L.up); setState("ready");
      ro = new ResizeObserver(() => e.resize()); ro.observe(cv.current);
      apiRef.current?.({ shot: (v, size, o) => { const n = live.current; if (o != null) e.set(n.dims, n.look, o, n.up); const c = e.shot(v, size); if (o != null) e.set(n.dims, n.look, n.open, n.up); return c; } });
    }).catch(() => { if (!dead) setState("failed"); });
    return () => { dead = true; ro?.disconnect(); cancelAnimationFrame(raf.current); cancelAnimationFrame(anim.current); raf.current = 0; apiRef.current?.(null); eng.current?.dispose(); eng.current = null; };
  }, [paint]);
  const skins = useSurfaceVersion();
  useEffect(() => { paint(); }, [dims, look, up, open, skins, paint]);

  const play = () => {
    cancelAnimationFrame(anim.current);
    const from = live.current.open, to = from > 0.5 ? 0 : 1, t0 = performance.now();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setOpen(to); return; }
    const step = (now: number) => { const k = Math.min(1, (now - t0) / 1700); setOpen(from + (to - from) * k); if (k < 1) anim.current = requestAnimationFrame(step); };
    anim.current = requestAnimationFrame(step);
  };
  // หมุนด้วยการลาก · แตะเฉย ๆ = เลือกชิ้น
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  const btn = "inline-flex h-8 items-center justify-center rounded-lg border px-2.5 text-xs", off = "border-slate-200 bg-white text-slate-700 hover:bg-slate-50";
  const views: [BagView, string, string][] = [["iso", "เฉียง", "Angle"], ["front", "หน้า", "Front"], ["back", "หลัง", "Back"], ["top", "บน", "Top"]];
  return (
    <div className="min-w-0 space-y-2" data-bag-stage={state}>
      <div className={`relative overflow-hidden rounded-xl border border-slate-200 ${height}`} style={{ background: moodBg(look.light.mood) }}>
        <canvas ref={cv} role="img" aria-label={t("ภาพ 3 มิติของกระเป๋า ลากเพื่อหมุน", "3D bag view, drag to rotate")} className="block h-full w-full cursor-grab touch-pan-y active:cursor-grabbing"
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, moved: 0 }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const d = drag.current; if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; d.moved += Math.abs(dx) + Math.abs(dy); d.x = e.clientX; d.y = e.clientY; eng.current?.orbit(dx, dy); }}
          onPointerCancel={() => { drag.current = null; }}
          onPointerUp={(e) => { const d = drag.current; drag.current = null; if (!d || d.moved > 5 || !onPick) return; const r = e.currentTarget.getBoundingClientRect(), p = eng.current?.pick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); if (p) onPick(p); }} />
        {state !== "ready" && <div className="absolute inset-0 flex items-center justify-center bg-white/70 px-4 text-center text-sm text-slate-600">{state === "loading" ? t("กำลังเปิดภาพ 3D…", "Loading 3D view…") : t("เครื่องนี้เปิดภาพ 3D ไม่ได้ ลองปิดแล้วเปิดใหม่ หรือใช้เบราว์เซอร์อื่น", "The 3D view can't open on this device. Reopen it or try another browser.")}</div>}
        {imgErr && <div className="absolute inset-x-2 bottom-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">{t("โหลดรูปลาย/โลโก้ไม่ได้ ลองเลือกรูปใหม่", "Couldn't load the print/logo image. Pick it again.")}</div>}
        <div className="absolute right-2 top-2 grid gap-1">
          <button type="button" className={`${btn} ${off}`} onClick={() => eng.current?.zoom(0.85)} aria-label={t("ซูมเข้า", "Zoom in")}><Icon value="i:plus" /></button>
          <button type="button" className={`${btn} ${off}`} onClick={() => eng.current?.zoom(1.18)} aria-label={t("ซูมออก", "Zoom out")}><Icon value="i:minus" /></button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {views.map(([k, th, en]) => <button key={k} type="button" data-bag-view={k} className={`${btn} ${off}`} onClick={() => eng.current?.view(k)}>{t(th, en)}</button>)}
        <button type="button" data-bag-person aria-pressed={person} className={`${btn} ${person ? "border-blue-600 bg-blue-50 text-blue-700" : off}`} onClick={() => { setPerson(!person); eng.current?.person(!person); }}><Icon value="i:user" className="mr-1" />{t("กับหุ่น", "On a model")}</button>
      </div>
      <div className="flex items-center gap-2">
        <button type="button" data-bag-play className={`${btn} ${off} shrink-0`} onClick={play}><Icon value="i:player-play" className="mr-1" />{t("เปิด/ปิด", "Open/close")}</button>
        <input type="range" min={0} max={100} value={Math.round(open * 100)} onChange={(e) => { cancelAnimationFrame(anim.current); setOpen(Number(e.target.value) / 100); }} aria-label={t("เปิดกระเป๋า", "Open the bag")} className="min-w-0 flex-1 accent-blue-600" />
        <span className="w-10 text-right text-xs tabular-nums text-slate-500">{Math.round(open * 100)}%</span>
      </div>
      {onUp && <Choice use="one" fill options={[{ key: "up", label: "ฝาหน้าเปิดขึ้น", label_en: "Front lifts up" }, { key: "down", label: "รูดซิป พับหน้าลง", label_en: "Unzip, front folds down" }]} value={up ? "up" : "down"} onChange={(k) => onUp(k === "up")} />}
    </div>
  );
}
