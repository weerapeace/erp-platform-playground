"use client";
/**
 * จอวิดีโอ (ผืนภาพ) — วาดด้วย drawVideoFrame ตัวเดียวกับไฟล์ที่ส่งออก
 *   useSceneItems = โหลดรูปสินค้า + ตรวจพื้นใส · PromoStage = เล่นวนบนจอ (ควบคุมเวลาได้)
 *   StageOverlay = ชั้นบนจอ (ไม่ติดไปในไฟล์): พื้นที่ปลอดภัย TikTok/Reels · เส้นช่วยจัดวาง · ลากชิ้นส่วน · ล็อก
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ASPECT_SIZE, SAFE_ZONES, drawVideoFrame, videoDuration, type BoxKey, type ElementBox, type PromoScene, type SafePlatform, type SceneItem } from "@/lib/promo-video/render";
import { loadPromoImage } from "@/lib/promo-video/media";
import { itemImageKey } from "@/lib/promo-video/scenes";
import type { PromoAspect, PromoItem, PromoLayout, PromoLockKey, PromoPoint } from "@/lib/promo-video/types";

export function useStageFont(): string {
  const [f, setF] = useState("sans-serif");
  useEffect(() => { try { setF(getComputedStyle(document.body).fontFamily || "sans-serif"); } catch { /* ใช้ค่าเดิม */ } }, []);
  return f;
}

/** โหลดรูปสินค้าทุกชิ้น (จำในหน่วยความจำ — เปลี่ยนเทมเพลตไม่ต้องโหลดใหม่) · คืนตาม sku_id */
export function useSceneItems(items: PromoItem[]): { byId: Record<string, SceneItem>; list: SceneItem[]; loading: boolean } {
  const [loaded, setLoaded] = useState<Record<string, { img: HTMLImageElement | null; transparent: boolean | null }>>({});
  const keys = items.map((i) => itemImageKey(i) ?? "").join("|");
  useEffect(() => {
    let alive = true;
    for (const it of items) {
      const k = itemImageKey(it) ?? "";
      if (!k || loaded[k]) continue;
      void loadPromoImage(k).then((r) => { if (alive) setLoaded((m) => ({ ...m, [k]: r })); });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  const byId: Record<string, SceneItem> = {};
  const list = items.map((it) => {
    const key = itemImageKey(it);
    const r = key ? loaded[key] : undefined;
    const s = { name: it.name, code: it.code, img: r?.img ?? null, transparent: r ? (it.cutout_key ? true : r.transparent) : null };
    byId[it.sku_id] = s;
    return s;
  });
  const loading = items.some((it) => { const k = itemImageKey(it); return !!k && !loaded[k]; });
  return { byId, list, loading };
}

/**
 * เล่นวนบนจอ · scenes = ฉากที่ต่อกัน · width = กว้างบนจอ (px) · quality = ความละเอียดเทียบไฟล์จริง (พรีวิวเล็กใช้ 0.2)
 * time/onTime = ควบคุมเวลาจากข้างนอก (แถบเวลา) · playing=false = หยุดค้างที่ time · onBoxes = กรอบชิ้นส่วนของเฟรมล่าสุด (สัดส่วน 0-1)
 */
export function PromoStage({ scenes, aspect, width, quality = 0.6, playing = true, time, onTime, onBoxes, className = "" }: {
  scenes: PromoScene[]; aspect: PromoAspect; width: number; quality?: number; playing?: boolean;
  time?: number; onTime?: (t: number) => void; onBoxes?: (b: ElementBox[]) => void; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scenesRef = useRef(scenes); scenesRef.current = scenes;
  const timeRef = useRef(time ?? 0);
  const onTimeRef = useRef(onTime); onTimeRef.current = onTime;
  const onBoxesRef = useRef(onBoxes); onBoxesRef.current = onBoxes;
  const [W, H] = ASPECT_SIZE[aspect];
  const k = Math.min(1, Math.max(0.15, (width * (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1)) / W, quality));

  useEffect(() => { if (!playing && time != null) timeRef.current = time; }, [time, playing]);

  useEffect(() => {
    const c = ref.current; if (!c) return;
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    const ctx = c.getContext("2d"); if (!ctx) return;
    let raf = 0; let last = performance.now(); let lastReport = 0; let lastBoxKey = "";
    const frame = (now: number) => {
      const scs = scenesRef.current;
      const dur = videoDuration(scs);
      if (playing) {
        timeRef.current += (now - last) / 1000;
        if (timeRef.current > dur) timeRef.current = 0;
      }
      last = now;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const boxes: ElementBox[] = [];
      drawVideoFrame(ctx, W, H, Math.min(timeRef.current, dur), scs, onBoxesRef.current ? boxes : undefined);
      if (onBoxesRef.current) {
        const norm = boxes.map((b) => ({ key: b.key, x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H }));
        const key = norm.map((b) => `${b.key}${b.x.toFixed(3)}${b.y.toFixed(3)}${b.w.toFixed(3)}`).join("|");
        if (key !== lastBoxKey) { lastBoxKey = key; onBoxesRef.current(norm); }
      }
      if (playing && onTimeRef.current && now - lastReport > 100) { lastReport = now; onTimeRef.current(timeRef.current); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [W, H, k, playing]);

  return <canvas ref={ref} className={className} style={{ width, height: (width * H) / W, display: "block" }} />;
}

const LABEL: Record<BoxKey, [string, string]> = {
  title: ["หัวข้อ", "Headline"], subtitle: ["ข้อความรอง", "Subheading"], price: ["ราคา", "Price"], cta: ["ปุ่มชวนซื้อ", "Call to action"], items: ["กลุ่มสินค้า", "Products"],
};
const SNAP = 0.015;

/**
 * ชั้นบนจอ — วางทับ PromoStage ขนาดเท่ากัน
 *   arrange = โหมดจัดวาง: เห็นกรอบชิ้นส่วน ลากย้ายได้ (ดูดเข้าเส้นกลาง/ขอบพื้นที่ปลอดภัย) · กดแม่กุญแจ = ล็อกไม่ให้ลาก
 *   safe = แสดงแถบแดงลายทางตรงที่ปุ่ม/แคปชันของแอปบัง (ใช้กับ 9:16)
 */
export function StageOverlay({ width, height, boxes, safe, guides, arrange, layout, locks, unsafeKeys, canEdit, onMove, onToggleLock, onScale }: {
  width: number; height: number; boxes: ElementBox[]; safe: SafePlatform | null; guides: boolean; arrange: boolean;
  layout: Required<Pick<PromoLayout, "title" | "price" | "cta">> & { items: PromoPoint & { s: number } };
  locks: PromoLockKey[]; unsafeKeys: Set<BoxKey>; canEdit: boolean;
  onMove: (key: PromoLockKey, p: PromoPoint, done: boolean) => void; onToggleLock: (key: PromoLockKey) => void; onScale: (s: number) => void;
}) {
  const t = useT();
  const last = useRef<{ x: number; y: number } | null>(null);   // จุดล่าสุด (ดูดเส้นแล้ว) — ปล่อยเมาส์ = บันทึกจุดนี้
  const drag = useRef<{ key: PromoLockKey; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const [snapX, setSnapX] = useState<number | null>(null);
  const [snapY, setSnapY] = useState<number | null>(null);
  const z = safe ? SAFE_ZONES[safe] : null;
  const lineX = [0.5, ...(z ? [1 - z.right] : [])];
  const lineY = [0.5, ...(z ? [z.top, 1 - z.bottom] : [])];

  const down = (e: RPointerEvent, key: PromoLockKey) => {
    if (!canEdit || locks.includes(key)) return;
    e.preventDefault(); e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const p = layout[key];
    drag.current = { key, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    let x = d.ox + (e.clientX - d.sx) / width, y = d.oy + (e.clientY - d.sy) / height;
    const sx = lineX.find((l) => Math.abs(l - x) < SNAP) ?? null; if (sx != null) x = sx;
    const sy = lineY.find((l) => Math.abs(l - y) < SNAP) ?? null; if (sy != null) y = sy;
    setSnapX(sx); setSnapY(sy);
    d.moved = true;
    last.current = { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
    onMove(d.key, last.current, false);
  };
  const up = (e: RPointerEvent) => {
    const d = drag.current; drag.current = null; setSnapX(null); setSnapY(null);
    if (d?.moved) onMove(d.key, last.current ?? { x: Math.round((d.ox + (e.clientX - d.sx) / width) * 1000) / 1000, y: Math.round((d.oy + (e.clientY - d.sy) / height) * 1000) / 1000 }, true);
    last.current = null;
  };

  return (
    <div className="pointer-events-none absolute inset-0 select-none" style={{ width, height }}>
      {z && <>
        <div className="absolute inset-x-0 top-0" style={{ height: `${z.top * 100}%`, background: "repeating-linear-gradient(45deg,rgba(220,38,38,.22) 0 6px,rgba(220,38,38,.08) 6px 12px)" }} />
        <div className="absolute inset-x-0 bottom-0" style={{ height: `${z.bottom * 100}%`, background: "repeating-linear-gradient(45deg,rgba(220,38,38,.22) 0 6px,rgba(220,38,38,.08) 6px 12px)" }} />
        <div className="absolute right-0" style={{ top: `${z.rightFrom * 100}%`, bottom: `${z.bottom * 100}%`, width: `${z.right * 100}%`, background: "repeating-linear-gradient(45deg,rgba(220,38,38,.22) 0 6px,rgba(220,38,38,.08) 6px 12px)" }} />
        <div className="absolute bottom-1 left-1 rounded bg-[var(--ui-danger-text)] px-1.5 py-0.5 text-[10px] text-white">{t("ส่วนที่โดนบัง", "Covered by app")} · {safe === "tiktok" ? "TikTok" : "Reels"}</div>
      </>}
      {(guides || arrange) && <>
        <div className="absolute inset-y-0 border-l border-dashed border-[var(--ui-info-text)]/40" style={{ left: "50%" }} />
        <div className="absolute inset-x-0 border-t border-dashed border-[var(--ui-info-text)]/40" style={{ top: "50%" }} />
        {guides && [1 / 3, 2 / 3].map((f) => <div key={`v${f}`} className="absolute inset-y-0 border-l border-dotted border-[var(--ui-info-text)]/25" style={{ left: `${f * 100}%` }} />)}
        {guides && [1 / 3, 2 / 3].map((f) => <div key={`h${f}`} className="absolute inset-x-0 border-t border-dotted border-[var(--ui-info-text)]/25" style={{ top: `${f * 100}%` }} />)}
      </>}
      {snapX != null && <div className="absolute inset-y-0 border-l-2 border-[var(--ui-accent)]" style={{ left: `${snapX * 100}%` }} />}
      {snapY != null && <div className="absolute inset-x-0 border-t-2 border-[var(--ui-accent)]" style={{ top: `${snapY * 100}%` }} />}
      {arrange && boxes.filter((b) => b.key !== "subtitle").map((b) => {
        const key = b.key as PromoLockKey;
        const locked = locks.includes(key);
        const bad = unsafeKeys.has(b.key);
        return (
          <div key={b.key} onPointerDown={(e) => down(e, key)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            className={`pointer-events-auto absolute rounded-md border-2 ${locked ? "cursor-not-allowed border-[var(--ui-muted)]" : bad ? "cursor-move border-[var(--ui-danger-text)]" : "cursor-move border-[var(--ui-info-text)]"} bg-white/5`}
            style={{ left: b.x * width, top: b.y * height, width: Math.max(24, b.w * width), height: Math.max(18, b.h * height), touchAction: "none" }}>
            <div className={`absolute -top-5 left-0 flex items-center gap-1 whitespace-nowrap rounded px-1 text-[10px] text-white ${locked ? "bg-[var(--ui-muted)]" : bad ? "bg-[var(--ui-danger-text)]" : "bg-[var(--ui-info-text)]"}`}>
              {t(...LABEL[b.key])}
              {canEdit && <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onToggleLock(key); }} aria-label={locked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")} title={locked ? t("ปลดล็อก", "Unlock") : t("ล็อกไม่ให้ลาก", "Lock in place")}>
                <Icon name={locked ? "lock" : "lock-open"} size={11} />
              </button>}
              {canEdit && key === "items" && !locked && <>
                <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onScale(Math.max(0.5, layout.items.s - 0.1)); }} aria-label={t("ย่อ", "Smaller")}>−</button>
                <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onScale(Math.min(1.6, layout.items.s + 0.1)); }} aria-label={t("ขยาย", "Bigger")}>+</button>
              </>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
