"use client";
/**
 * จอวิดีโอ (ผืนภาพ) — วาดด้วย drawPromoFrame ตัวเดียวกับไฟล์ที่ส่งออก
 *   useSceneItems = โหลดรูปสินค้า + ตรวจพื้นใส · PromoStage = เล่นวนบนจอ (ควบคุมเวลาได้)
 */
import { useEffect, useRef, useState } from "react";
import { ASPECT_SIZE, drawPromoFrame, promoDuration, type PromoScene, type SceneItem } from "@/lib/promo-video/render";
import { loadPromoImage } from "@/lib/promo-video/media";
import type { PromoAspect, PromoItem } from "@/lib/promo-video/types";

export function useStageFont(): string {
  const [f, setF] = useState("sans-serif");
  useEffect(() => { try { setF(getComputedStyle(document.body).fontFamily || "sans-serif"); } catch { /* ใช้ค่าเดิม */ } }, []);
  return f;
}

/** โหลดรูปสินค้าทุกชิ้น (จำในหน่วยความจำ — เปลี่ยนเทมเพลตไม่ต้องโหลดใหม่) */
export function useSceneItems(items: PromoItem[]): { items: SceneItem[]; loading: boolean } {
  const [loaded, setLoaded] = useState<Record<string, { img: HTMLImageElement | null; transparent: boolean | null }>>({});
  const keys = items.map((i) => i.image_key ?? "").join("|");
  useEffect(() => {
    let alive = true;
    for (const it of items) {
      const k = it.image_key ?? "";
      if (!k || loaded[k]) continue;
      void loadPromoImage(k).then((r) => { if (alive) setLoaded((m) => ({ ...m, [k]: r })); });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);
  const out = items.map((it) => {
    const r = it.image_key ? loaded[it.image_key] : undefined;
    return { name: it.name, code: it.code, img: r?.img ?? null, transparent: r ? r.transparent : null };
  });
  const loading = items.some((it) => it.image_key && !loaded[it.image_key]);
  return { items: out, loading };
}

/**
 * เล่นวนบนจอ · width = กว้างบนจอ (px) · quality = สัดส่วนความละเอียดเทียบไฟล์จริง (พรีวิวเล็กใช้ 0.3)
 * time/onTime = ควบคุมเวลาจากข้างนอก (แถบเลื่อน) · playing=false = หยุดค้างที่ time
 */
export function PromoStage({ scene, aspect, width, quality = 0.6, playing = true, time, onTime, className = "" }: {
  scene: PromoScene; aspect: PromoAspect; width: number; quality?: number; playing?: boolean;
  time?: number; onTime?: (t: number) => void; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef(scene); sceneRef.current = scene;
  const timeRef = useRef(time ?? 0);
  const onTimeRef = useRef(onTime); onTimeRef.current = onTime;
  const [W, H] = ASPECT_SIZE[aspect];
  const k = Math.min(1, Math.max(0.15, (width * (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1)) / W, quality));

  useEffect(() => { if (!playing && time != null) timeRef.current = time; }, [time, playing]);

  useEffect(() => {
    const c = ref.current; if (!c) return;
    c.width = Math.round(W * k); c.height = Math.round(H * k);
    const ctx = c.getContext("2d"); if (!ctx) return;
    let raf = 0; let last = performance.now(); let lastReport = 0;
    const frame = (now: number) => {
      const sc = sceneRef.current;
      const dur = promoDuration(sc.engine, sc.items.length);
      if (playing) {
        timeRef.current += (now - last) / 1000;
        if (timeRef.current > dur) timeRef.current = 0;
      }
      last = now;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      drawPromoFrame(ctx, W, H, Math.min(timeRef.current, dur), sc);
      if (playing && onTimeRef.current && now - lastReport > 100) { lastReport = now; onTimeRef.current(timeRef.current); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [W, H, k, playing]);

  return <canvas ref={ref} className={className} style={{ width, height: (width * H) / W, display: "block" }} />;
}
