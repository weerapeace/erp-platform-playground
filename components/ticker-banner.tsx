"use client";

/**
 * ป้ายเลื่อน (ticker) — ของกลาง · กฎ/ค่าที่ใช้ได้ = lib/announce-ticker
 * ใช้: ป้ายประกาศหน้าแรกแอปพนักงาน (components/staff-app-home/announcements) + ตัวอย่างในฟอร์มลงประกาศ
 * แอนิเมชัน: นิ่ง · เลื่อนขึ้นทีละข้อ · วิ่งซ้าย · วิ่ง+กระพริบ · แสงวิ่งผ่าน · ป้ายกระพริบ · ขอบเต้น · สั่น
 * ชี้เมาส์/แตะค้าง = หยุด · เครื่องที่ตั้ง "ลดการเคลื่อนไหว" (หรือปิดแอนิเมชันในเมนูบัญชี) = นิ่งเอง (useMotionPref)
 * CSS ล้วน ไม่มีไลบรารีแอนิเมชันเสริม
 */
import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useMotionPref } from "@/components/erp-theme/motion-pref";
import type { TickerAnim, TickerColor, TickerLevel, TickerSize } from "@/lib/announce-ticker";

const CSS = `
.tkb-vp{position:relative;overflow:hidden;flex:1;min-width:0;display:flex;align-items:center}
.tkb-scroll{display:inline-block;white-space:nowrap;padding-left:100%;animation:tkb-sc var(--tkb-sp) linear infinite}
.tkb-slide{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;animation:tkb-sl var(--tkb-seg) ease-in-out both}
.tkb-blink{animation:tkb-bl 1s steps(2) infinite}
.tkb-pulse{animation:tkb-pu 1.4s ease-in-out infinite}
.tkb-shake{animation:tkb-sk 2.5s ease-in-out infinite}
.tkb-shimmer::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(255,255,255,.55) 50%,transparent 70%);animation:tkb-sh 2.4s linear infinite;pointer-events:none}
.tkb-paused,.tkb-paused *,.tkb-paused::after{animation-play-state:paused!important}
@keyframes tkb-sc{from{transform:translateX(0)}to{transform:translateX(-100%)}}
@keyframes tkb-sl{0%{transform:translateY(110%);opacity:0}12%,88%{transform:translateY(0);opacity:1}100%{transform:translateY(-110%);opacity:0}}
@keyframes tkb-bl{50%{opacity:.3}}
@keyframes tkb-pu{0%,100%{box-shadow:0 0 0 0 rgba(225,29,72,0)}50%{box-shadow:0 0 0 4px rgba(225,29,72,.25)}}
@keyframes tkb-sk{0%,88%,100%{transform:translateX(0)}90%,94%,98%{transform:translateX(-3px)}92%,96%{transform:translateX(3px)}}
@keyframes tkb-sh{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
@media (prefers-reduced-motion: reduce){.tkb-root,.tkb-root *,.tkb-root::after{animation:none!important}.tkb-scroll{padding-left:0}}
`;

const TONE: Record<TickerLevel, { box: string; chip: string; icon: string }> = {
  info: { box: "border-blue-200 bg-blue-50 text-blue-900", chip: "text-blue-700", icon: "info-circle" },
  warn: { box: "border-amber-200 bg-amber-50 text-amber-900", chip: "text-amber-700", icon: "bell" },
  urgent: { box: "border-rose-200 bg-rose-50 text-rose-900", chip: "text-rose-700", icon: "alert-triangle" },
};
const SIZE: Record<TickerSize, string> = { sm: "text-[13px]", md: "text-[15px]", lg: "text-lg", xl: "text-[22px]" };
const COLOR: Record<TickerColor, string> = { red: "text-red-700", blue: "text-blue-700", green: "text-green-700", purple: "text-violet-800", black: "text-slate-900" };

export type TickerBannerProps = {
  level: TickerLevel;
  /** ป้ายสั้นหน้าแถบ เช่น "ด่วน" */
  label: string;
  /** ข้อความบรรทัดเดียว (แบบวิ่ง/นิ่ง) */
  line: string;
  /** ข้อทีละข้อ (แบบเลื่อนขึ้น) — ไม่ส่ง = ใช้ line ข้อเดียว */
  segments?: string[];
  anim: TickerAnim;
  /** วินาทีต่อรอบ (แบบวิ่ง) */
  speed: number;
  size?: TickerSize; color?: TickerColor;
  bold?: boolean; italic?: boolean; underline?: boolean; highlight?: boolean;
  /** ไอคอนหน้าข้อความ เช่น ปักหมุด */
  lead?: ReactNode;
  /** ปุ่มท้ายแถบ (แก้/ลบ) — กดแล้วไม่เปิดป๊อป */
  actions?: ReactNode;
  /** แตะแถบ = ทำอะไร (เช่น เปิดอ่านเต็ม) */
  onOpen?: () => void;
  dim?: boolean;
  className?: string;
};

export function TickerBanner(p: TickerBannerProps) {
  const motion = useMotionPref();
  const anim: TickerAnim = motion === "on" ? p.anim : "none";
  const [paused, setPaused] = useState(false);
  const segs = p.segments?.length ? p.segments : [p.line];
  const [idx, setIdx] = useState(0);
  const segSec = Math.min(7, Math.max(2.5, p.speed / 4));

  useEffect(() => {
    if (anim !== "slide" || segs.length < 2 || paused) return;
    const t = window.setInterval(() => setIdx((i) => (i + 1) % segs.length), segSec * 1000);
    return () => window.clearInterval(t);
  }, [anim, segs.length, paused, segSec]);

  const tone = TONE[p.level];
  const scroll = anim === "scroll" || anim === "scroll_blink";
  const text = [
    SIZE[p.size ?? "md"], p.color ? COLOR[p.color] : "",
    p.bold ? "font-semibold" : "", p.italic ? "italic" : "", p.underline ? "underline" : "",
    p.highlight ? "rounded bg-amber-200/70 px-1" : "",
  ].join(" ");
  const boxAnim = anim === "pulse" ? "tkb-pulse" : anim === "shake" ? "tkb-shake" : anim === "shimmer" ? "tkb-shimmer" : "";
  const chipAnim = anim === "blink" || anim === "scroll_blink" ? "tkb-blink" : "";

  return (
    <div
      role={p.onOpen ? "button" : undefined}
      tabIndex={p.onOpen ? 0 : undefined}
      onClick={p.onOpen}
      onKeyDown={(e) => { if (p.onOpen && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); p.onOpen(); } }}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerCancel={() => setPaused(false)}
      title={p.line}
      className={`tkb-root relative flex min-h-[44px] items-center gap-2 overflow-hidden rounded-xl border px-2.5 py-1.5 ${tone.box} ${boxAnim} ${paused ? "tkb-paused" : ""} ${p.onOpen ? "cursor-pointer" : ""} ${p.dim ? "opacity-60" : ""} ${p.className ?? ""}`}
      style={{ ["--tkb-sp" as string]: `${p.speed}s`, ["--tkb-seg" as string]: `${segSec}s` }}
    >
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <span className={`relative z-[1] inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-semibold ${tone.chip} ${chipAnim}`}>
        <Icon name={tone.icon} /> {p.label}
      </span>
      {p.lead && <span className="relative z-[1] shrink-0">{p.lead}</span>}
      <div className="tkb-vp" style={{ minHeight: "1.9em" }}>
        {scroll ? (
          <span className={`tkb-scroll ${text}`}>{p.line}</span>
        ) : anim === "slide" ? (
          <span key={`${idx}-${segs[idx % segs.length]}`} className={`tkb-slide ${text}`} style={segs.length < 2 ? { animationIterationCount: "infinite", animationDuration: `${segSec + 1}s` } : undefined}>{segs[idx % segs.length]}</span>
        ) : (
          <span className={`block truncate ${text}`}>{p.line}</span>
        )}
      </div>
      {p.actions && <div className="relative z-[1] flex shrink-0 gap-0.5" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>{p.actions}</div>}
    </div>
  );
}
