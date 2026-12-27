"use client";
/**
 * AvatarMotion (ของกลาง avatar-maker) — ตัวละครจิบิ 2D ที่ขยับได้ · กรอบเท่า AvatarView ใช้แทนกันได้
 *   <AvatarMotion config extra className="w-20" />                 ขยับตามท่าประจำตัว (config.pose)
 *   mood = อารมณ์วันนี้ (ท่าของอารมณ์ทับท่าประจำตัว) · tap = กดแล้วตอบสนอง · hover = ชี้แล้วตอบสนอง
 *   ภาพนิ่ง (AvatarView) เมื่อ: ยังเตรียมภาพไม่เสร็จ · ท่า "อยู่นิ่ง" · เครื่องตั้งลดการเคลื่อนไหว · ใช้รูป 3D (img3d)
 * ห้ามใช้: หน้าพิมพ์/ส่งออกภาพ (ใช้ AvatarView) · วงกลมหน้าเล็ก (AvatarPartThumb)
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { avatarMoodDef, type AvatarConfig, type AvatarExtraPart } from "@/lib/avatar-parts";
import { AVATAR_POSES, MOOD_ACT, MOTION_PAD, type MotionAct } from "@/lib/avatar-motion";
import type { Pic3d } from "@/lib/avatar3d-pic";
import type { Actor } from "./motion-gl";
import { AvatarView } from "./index";

/** เครื่องตั้ง "ลดการเคลื่อนไหว" ไว้ไหม */
export function useReducedMotion() {
  const [on, setOn] = useState(true);
  useEffect(() => { const q = matchMedia("(prefers-reduced-motion: reduce)"), f = () => setOn(q.matches); f(); q.addEventListener("change", f); return () => q.removeEventListener("change", f); }, []);
  return on;
}
let seeds = 0;
const NO: AvatarExtraPart[] = [];

export function AvatarMotion({ config, extra = NO, mood, className = "", style, title, renderWidth, img3d, tap, hover, loop, act: force }: {
  config: AvatarConfig; extra?: AvatarExtraPart[]; mood?: string | null; className?: string; style?: CSSProperties; title?: string;
  /** ความกว้างจริงบนจอ × ความคมจอ (ตัวเล็กใส่ไว้ประหยัดหน่วยความจำ) */ renderWidth?: number;
  img3d?: Pic3d | null; /** ข้อความปุ่มกด (มี = กดได้) */ tap?: string; hover?: boolean; /** เล่นวนไม่พัก */ loop?: boolean; /** บังคับท่า (ตัวอย่างในแท็บท่าทาง) */ act?: MotionAct;
}) {
  const still = useReducedMotion();
  const md = avatarMoodDef(mood);
  const act: MotionAct | null = force ?? (config.pose === "still" ? null : md ? (md.key === "surprised" ? "shock" : MOOD_ACT[md.anim]) /* ตกใจ: กระโดดเดิมเปลี่ยนเป็นหน้ายิ้ม */ : config.pose);
  const off = still || !!img3d || !act;
  const box = useRef<HTMLSpanElement>(null), cv = useRef<HTMLCanvasElement>(null), actor = useRef<Actor | null>(null);
  const [ready, setReady] = useState(false);
  const rw = Math.min(362, Math.round(renderWidth ?? 362));
  const key = off ? "" : JSON.stringify([{ ...config, pose: "" }, extra.map((e) => [e.id, e.src, e.zones, e.ly])]);
  useEffect(() => {
    if (off || !act) { setReady(false); return; }
    let live = true, leave: (() => void) | null = null, io: IntersectionObserver | null = null;
    const seed = actor.current?.seed ?? seeds++ % 40;
    void import("./motion-gl").then((m) => {
      if (!live || !cv.current || !box.current) return;
      const a: Actor = { out: cv.current, rig: m.rigOf(config, extra, rw), act, seed, from: performance.now() / 1000 + (seed ? (seed % 7) * 0.4 : 0), once: null, seen: false, loop, onReady: () => { if (live) setReady(true); } };
      actor.current = a; leave = m.join(a);
      io = new IntersectionObserver((es) => { a.seen = es.at(-1)!.isIntersecting; if (a.seen) { void m.prepare(a.rig, "idle"); void m.prepare(a.rig, act); m.wake(); } });
      io.observe(box.current);
    }).catch(() => { /* โหลดตัวขยับไม่ได้ = ภาพนิ่ง */ });
    return () => { live = false; leave?.(); io?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, off, act, rw, loop]);
  const react = () => { const a = actor.current; if (a && !off) void import("./motion-gl").then((m) => m.playOnce(a, act && act !== "idle" && AVATAR_POSES.some((p) => p.key === act) ? act : "jump")); };
  const w = 362 + MOTION_PAD * 2, h = 620 + MOTION_PAD * 2;
  const body = (
    <span ref={box} className="relative block w-full" onPointerEnter={hover ? (e) => { if (e.pointerType === "mouse") react(); } : undefined}>
      <AvatarView config={config} extra={extra} img3d={img3d} renderWidth={renderWidth} title={title} className="w-full" style={!off && ready ? { visibility: "hidden" } : undefined} />
      {!off && <canvas ref={cv} width={Math.round((rw * w) / 362)} height={Math.round((rw * h) / 362)} role="img" aria-label={title} aria-hidden={!ready}
        className="pointer-events-none absolute max-w-none" style={{ left: `${(-MOTION_PAD / 362) * 100}%`, top: `${(-MOTION_PAD / 620) * 100}%`, width: `${(w / 362) * 100}%`, visibility: ready ? "visible" : "hidden" }} />}
    </span>
  );
  return tap && !off
    ? <button type="button" onClick={react} aria-label={tap} title={tap} className={`block cursor-pointer ${className}`} style={style}>{body}</button>
    : <span className={`block ${className}`} style={style}>{body}</span>;
}
