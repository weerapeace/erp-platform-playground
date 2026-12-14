"use client";

/**
 * 🎞️ AnimatedLineIcon — ไอคอนเส้นชุดกลางที่ขยับได้ (ของกลาง · ใช้ผ่าน <Icon value="a:..."> เท่านั้น)
 *   ทะเบียน/ท่า: lib/icon-anim.ts · ท่าทั้งหมดเป็น CSS (./icon-anim.css) — ไม่ต้องโหลดไฟล์ เบามาก
 *   play: "hover" (ค่าเริ่ม) = นิ่ง → ชี้/แตะ/โฟกัสที่ไอคอนหรือปุ่มที่ครอบ = เล่น 1 รอบ · "loop" = เล่นวน · "once" = เล่น 1 รอบตอนโผล่
 *   เครื่องที่ตั้ง "ลดการเคลื่อนไหว" = นิ่งเสมอ (CSS @media)
 */
import "./icon-anim.css";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { FULL_ANIMS, effectiveMove, type AnimDeco, type IconMove, type IconPlay } from "@/lib/icon-anim";
import { SCENE_ICONS } from "@/lib/icon-scenes";

const DECO: Record<AnimDeco, { d: string; c: string; o?: string }[]> = {
  rings: [{ d: "M4 5a9 9 0 0 0 -1.5 4", c: "ring", o: "12 8" }, { d: "M20 5a9 9 0 0 1 1.5 4", c: "ring", o: "12 8" }, { d: "M2 3a12 12 0 0 0 -1.6 5", c: "ring2", o: "12 8" }, { d: "M22 3a12 12 0 0 1 1.6 5", c: "ring2", o: "12 8" }],
  waves: [{ d: "M3 6a8 8 0 0 0 0 6", c: "ring", o: "12 9" }, { d: "M21 6a8 8 0 0 1 0 6", c: "ring", o: "12 9" }, { d: "M.5 4.5a11 11 0 0 0 0 9", c: "ring2", o: "12 9" }, { d: "M23.5 4.5a11 11 0 0 1 0 9", c: "ring2", o: "12 9" }],
  wavesR: [{ d: "M17 4a6 6 0 0 1 2 4", c: "ring", o: "12 12" }, { d: "M19 1.5a9 9 0 0 1 3 6.5", c: "ring2", o: "12 12" }],
  speed: [{ d: "M-1 9h3", c: "speed" }, { d: "M-2 12.5h3", c: "speed2" }, { d: "M-1 16h2", c: "speed" }],
  sparkle: [{ d: "M20 3v3m-1.5 -1.5h3", c: "spark" }, { d: "M4 17v2m-1 -1h2", c: "spark2" }, { d: "M21 15v2m-1 -1h2", c: "spark2" }],
  pulse: [],
  dropbox: [{ d: "M10 3h5v4h-5z", c: "drop" }],
  letter: [{ d: "M7 9h10v6h-10z", c: "letter" }],
  dots: [{ d: "M8.5 12h.01", c: "dot1" }, { d: "M12 12h.01", c: "dot2" }, { d: "M15.5 12h.01", c: "dot3" }],
  underline: [{ d: "M4 22.5h10", c: "under" }],
  flash: [{ d: "M12 0v2m8.5 1.5l-1.4 1.4m-14.2 0l-1.4 -1.4M24 12h-2M2 12h-2", c: "flash", o: "12 12" }],
  pen: [{ d: "M4 21.5h15", c: "under2" }, { d: "M19 13l2.5 -2.5", c: "nib" }],
};
/** ท่าที่เป็นการวาดเส้น — ต้องใส่ pathLength ให้เส้นนั้น (ชิ้นส่วน / ของตกแต่ง) */
const DRAWABLE = new Set(["draw", "draw2", "sign"]);
const DECO_DRAWABLE = new Set(["under", "under2"]);

const originStyle = (o?: string): CSSProperties =>
  o ? { transformOrigin: `${o.split(" ")[0]}px ${o.split(" ")[1]}px`, transformBox: "view-box" } : { transformOrigin: "center", transformBox: "fill-box" };

export function AnimatedLineIcon({ iconKey, d, move, play = "hover", intro = false, size, strokeWidth = 1.75, className, style, title }: {
  iconKey: string; d: string[]; move: IconMove | null; play?: IconPlay;
  /** เล่น 1 รอบตอนโผล่ครั้งแรก (แล้วกลับไปตาม play) — แถบเมนูลัดใช้ตอนเปิดหน้า */
  intro?: boolean;
  size?: number | string; strokeWidth?: number; className?: string; style?: CSSProperties; title?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);   // กรอบนิ่ง (svg ข้างในเปลี่ยนตัวทุกครั้งที่เล่นใหม่)
  const [run, setRun] = useState(0);   // เพิ่ม = เล่นใหม่ 1 รอบ
  const eff = effectiveMove(iconKey, move);
  const full = eff === "full" ? FULL_ANIMS[iconKey] : null;
  const restart = useCallback(() => setRun((n) => n + 1), []);
  const scene = SCENE_ICONS[iconKey] ?? null;   // ไอคอนฉาก a:sc-* (วาดเส้นชุดใหม่ ขยับชิ้นย่อย)
  const [hovering, setHovering] = useState(false);
  // วนตลอดที่ชี้ค้าง (hoverloop) — เอาเมาส์ออก = หยุด
  useEffect(() => {
    if (play !== "hoverloop") return;
    const el = ref.current; if (!el) return;
    const host = (el.closest("button, a, [role=button], [data-anim-hover]") as HTMLElement | null) ?? el;
    const on = () => setHovering(true), off = () => { setHovering(false); setRun(0); };
    host.addEventListener("pointerenter", on); host.addEventListener("pointerleave", off);
    host.addEventListener("focus", on, true); host.addEventListener("blur", off, true);
    return () => { host.removeEventListener("pointerenter", on); host.removeEventListener("pointerleave", off); host.removeEventListener("focus", on, true); host.removeEventListener("blur", off, true); };
  }, [play]);
  useEffect(() => { if (intro) restart(); }, [intro, restart]);

  // ชี้/แตะ/โฟกัส ที่ไอคอน หรือปุ่ม/ลิงก์ที่ครอบอยู่ = เล่น 1 รอบ
  useEffect(() => {
    if (play !== "hover") return;
    const el = ref.current; if (!el) return;
    const host = (el.closest("button, a, [role=button], [data-anim-hover]") as HTMLElement | null) ?? el;
    host.addEventListener("pointerenter", restart);
    host.addEventListener("focus", restart, true);
    return () => { host.removeEventListener("pointerenter", restart); host.removeEventListener("focus", restart, true); };
  }, [play, restart]);
  useEffect(() => { if (play === "once") restart(); }, [play, iconKey, move, restart]);

  const stateCls = play === "loop" || hovering ? "ia-loop" : run > 0 ? "ia-go" : "";
  const a11y = title ? { role: "img" as const, "aria-label": title } : { "aria-hidden": true as const };
  const draw = eff === "draw";
  const body = scene
    ? scene.parts.map((p, i) => <path key={i} d={p.d} className={p.c ? `ia-anim ia-sc-${p.c}` : undefined} style={p.c ? originStyle(p.o) : undefined} />)
    : full
    ? d.map((p, i) => {
        const part = full.parts[i];
        const isDraw = !!part && DRAWABLE.has(part.c);
        return <path key={i} d={p} {...(isDraw ? { pathLength: 100 } : {})} className={part ? `ia-anim ia-${part.c}${isDraw ? " ia-drawable" : ""}` : undefined} style={part ? originStyle(part.o) : undefined} />;
      })
    : d.map((p, i) => <path key={i} d={p} {...(draw ? { pathLength: 100, className: `ia-anim ia-drawable ${i ? "ia-draw2" : "ia-draw"}` } : {})} />);
  const deco = full?.deco;
  return (
    // key = run → svg ใหม่ทุกครั้งที่สั่งเล่น (CSS animation เริ่มใหม่แน่นอน)
    <span ref={ref} className="inline-flex shrink-0" style={{ width: size, height: size, verticalAlign: "-0.125em" }}>
    <svg key={run} data-icon="" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"
      className={`ia ${stateCls} ${className ?? ""}`} style={{ width: "100%", height: "100%", display: "block", overflow: "visible", ...(scene ? { ["--ia-dur" as string]: "1.6s" } : null), ...style }} {...a11y}>
      {title && <title>{title}</title>}
      {!scene && deco === "pulse" && d.map((p, i) => <path key={`p${i}`} d={p} className="ia-d ia-d-pulse" style={originStyle("12 12")} />)}
      {!scene && deco && DECO[deco].map((x, i) => <path key={`d${i}`} d={x.d} className={`ia-d ia-d-${x.c}`} style={originStyle(x.o)} {...(DECO_DRAWABLE.has(x.c) ? { pathLength: 100, strokeDasharray: 100 } : {})} />)}
      {scene || full || draw ? body : <g className={`ia-anim ia-m-${eff}`} style={originStyle(eff === "shake" ? "12 4" : "12 12")}>{body}</g>}
    </svg>
    </span>
  );
}
