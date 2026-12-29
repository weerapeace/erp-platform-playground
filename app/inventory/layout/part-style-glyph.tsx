"use client";
/**
 * รูปไอคอนโครงอาคารแต่ละแบบ (3D คลัง · เจ้าของเลือก 2026-12-10 "ปุ่มไอคอนกระชับ")
 * ใช้เฉพาะแผงจัดผังคลัง 3D (การ์ดประตู·หน้าต่าง · การ์ดโครงอาคาร · แผงแก้ชิ้น "แบบ…")
 * ไม่ใช่ของกลาง: ไอคอนทั่วไปใช้ <Icon> เสมอ — ที่นี่วาดเองเพราะชุดไอคอนกลางไม่มีรูปประตูม้วน/บานกระทุ้ง/ผนังกระจกครึ่งบน
 */
import type { ReactNode } from "react";

const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
const SHADE = { fill: "currentColor", fillOpacity: 0.22 };

/** กล่องมีช่องประตูด้านบน (หมุนเป็นด้านอื่น) */
const BOX_DOOR = (rot: string): ReactNode => <g transform={rot || undefined}><path d="M8.5 4H4v16h16V4h-4.5" strokeWidth={2.4} /><path d="M8.5 4v7a7 7 0 0 0 7-7z" {...SHADE} /></g>;

/** key = "<ชนิด>:<แบบ>" หรือ ชนิดโครงอาคาร (wall/column/stairs) */
const G: Record<string, ReactNode> = {
  "door:hinged": <><rect x="6" y="3" width="12" height="18" /><circle cx="15" cy="12" r="0.9" fill="currentColor" /></>,
  "door:roller": <><rect x="4" y="3" width="16" height="3" /><path d="M5 6v15M19 6v15M5 9h14M5 12h14M5 15h14M5 18h14" /></>,
  "door:glass": <><rect x="4" y="3" width="16" height="18" /><path d="M12 3v18M7 7l3-3M14 9l4-4" /></>,
  "door:steel_hinged": <><rect x="6" y="3" width="12" height="18" /><rect x="8.5" y="6" width="7" height="5" /><rect x="8.5" y="13" width="7" height="5" /></>,
  "door:steel_sliding": <><path d="M3 4h18" /><rect x="4" y="6" width="9" height="15" /><rect x="11" y="6" width="9" height="15" strokeDasharray="2 2" /><path d="M15 13h3M16.5 11.5l1.5 1.5-1.5 1.5" /></>,
  "door:double": <><rect x="3" y="3" width="18" height="18" /><path d="M12 3v18" /><circle cx="10" cy="12" r="0.9" fill="currentColor" /><circle cx="14" cy="12" r="0.9" fill="currentColor" /></>,
  "door:sliding": <><path d="M3 4h18" /><rect x="4" y="6" width="9" height="15" /><rect x="11" y="6" width="9" height="15" strokeDasharray="2 2" /></>,
  "door:fire": <><rect x="6" y="5" width="12" height="16" /><rect x="8" y="1.5" width="8" height="2.5" {...SHADE} /><path d="M8 13h8" /></>,
  "door:open": <><path d="M5 21V3h14v18" strokeDasharray="2.5 2" /></>,
  "window:fixed": <><rect x="4" y="5" width="16" height="14" /><rect x="6" y="7" width="12" height="10" /></>,
  "wall:smart": <><rect x="3" y="5" width="18" height="14" /><rect x="5" y="12" width="14" height="6" {...SHADE} /><path d="M9 5v7M15 5v7" /></>,
  "wall:half": <><path d="M3 9h18" strokeDasharray="2 2" /><rect x="3" y="13" width="18" height="6" {...SHADE} /></>,
  "wall:fence": <><path d="M4 5v14M10 5v14M16 5v14M20 5v14M4 8h16M4 16h16M4 5l6 6M10 5l6 6M10 11l6 6" /></>,
  "stairs:straight": <path d="M3 20h4v-4h4v-4h4V8h4V4h2" />,
  "stairs:landing": <><path d="M4 20V4h7v16M13 4v16h7V4" /><path d="M4 9h7M4 14h7M13 9h7M13 14h7" /></>,
  "stairs:ramp": <path d="M3 20L21 8v12z" />,
  "stairs:lift": <><rect x="5" y="3" width="14" height="18" /><path d="M12 3v18M8.5 8l1.5-2 1.5 2M15.5 6l-1.5 2-1.5-2" /></>,
  "window:sliding": <><rect x="3" y="6" width="18" height="12" /><path d="M12 6v12M14 12h4M16.5 10.5l1.5 1.5-1.5 1.5" /></>,
  "window:awning": <><rect x="5" y="4" width="14" height="16" /><path d="M5 4l3 9h8l3-9" /></>,
  "window:strip": <><rect x="2" y="9" width="20" height="5" /><path d="M8 9v5M14 9v5" /></>,
  "window:louver": <><rect x="5" y="3" width="14" height="18" /><path d="M7 7l10 1.5M7 11l10 1.5M7 15l10 1.5" /></>,
  "window:picture": <><rect x="2" y="4" width="20" height="16" /><path d="M6 9l3-3M13 15l5-5" /></>,
  "wall:solid": <rect x="3" y="5" width="18" height="14" {...SHADE} />,
  "wall:glass": <><rect x="3" y="5" width="18" height="14" /><path d="M9 5v14M15 5v14M5 9l2-2M11 13l3-3" /></>,
  "wall:half_glass": <><rect x="3" y="5" width="18" height="14" /><rect x="3" y="12" width="18" height="7" {...SHADE} /><path d="M9 5v7M15 5v7" /></>,
  // วาดเป็นเส้น/กล่อง + ประตูของกล่อง (มองจากด้านบน · 2026-12-29)
  "draw:line": <><path d="M4 12h16" strokeWidth={3} /><circle cx="4" cy="12" r="2" fill="currentColor" /><circle cx="20" cy="12" r="2" fill="currentColor" /></>,
  "draw:box": <><rect x="4" y="5" width="16" height="14" strokeWidth={3} strokeLinejoin="miter" /></>,
  "aim:cell": <><path d="M4 9.33h16v5.34H4z" {...SHADE} /><path d="M4 4h16v16H4z M4 9.33h16M4 14.67h16" strokeWidth={0.9} opacity={0.6} /><path d="M6.5 12h11" strokeWidth={2.8} /></>,
  "aim:line": <><path d="M4 4h16v16H4z M4 12h16M12 4v16" strokeWidth={0.9} opacity={0.6} /><path d="M4 12h16" strokeWidth={2.8} /><circle cx="4" cy="12" r="2.4" fill="currentColor" stroke="none" /><circle cx="20" cy="12" r="2.4" fill="currentColor" stroke="none" /></>,
  "boxdoor:none": <rect x="4" y="4" width="16" height="16" strokeWidth={2.4} />,
  "boxdoor:n": BOX_DOOR(""), "boxdoor:s": BOX_DOOR("rotate(180 12 12)"), "boxdoor:w": BOX_DOOR("rotate(-90 12 12)"), "boxdoor:e": BOX_DOOR("rotate(90 12 12)"),
  wall: <><rect x="3" y="5" width="18" height="14" /><path d="M3 9.7h18M3 14.3h18M9 5v4.7M15 5v4.7M6 9.7v4.6M12 9.7v4.6M18 9.7v4.6M9 14.3V19M15 14.3V19" /></>,
  column: <><rect x="8" y="3" width="8" height="18" {...SHADE} /><path d="M6 3h12M6 21h12" /></>,
  stairs: <path d="M3 20h4v-4h4v-4h4V8h4V4h2" />,
};

/** ทิศเปิดประตูมองจากด้านบน · key = "swing:<h|v><+|-><1|2>[d]" (แนวผนัง · เปิดไปทางพิกัดมาก/น้อย · บานพับต้น/ปลาย · d = บานคู่) หรือ "swing:<h|v>*" = กันทั้งสองฝั่ง */
function SwingGlyph({ k }: { k: string }) {
  const v = k[0] === "v", neg = k[1] === "-", end = k[2] === "2";
  const wall = <path d={k[1] === "*" ? "M1 12h5M18 12h5" : "M1 7h5M18 7h5"} strokeWidth={3} />;
  const body = k[1] === "*" ? <><rect x="6" y="4" width="12" height="16" strokeDasharray="2 2" {...SHADE} /></>
    : k.endsWith("d") ? <><path d="M6 7v6a6 6 0 0 0 6-6M18 7v6a6 6 0 0 1-6-6" {...SHADE} /></>
    : <path d="M6 7v12A12 12 0 0 0 18 7z" {...SHADE} />;
  const m = [v ? "matrix(0 1 1 0 0 0)" : "", neg ? "matrix(1 0 0 -1 0 24)" : "", end ? "matrix(-1 0 0 1 24 0)" : ""].join(" ").trim();
  return <g transform={m || undefined}>{wall}{body}</g>;
}
export function PartGlyph({ k, size = 22 }: { k: string; size?: number }) {
  if (k.startsWith("swing:")) return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden {...P}><SwingGlyph k={k.slice(6)} /></svg>;
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden {...P}>{G[k] ?? G.wall}</svg>;
}

const tileBase = "flex select-none flex-col items-center gap-1 rounded-lg border px-1 py-1.5 text-center text-[11px] leading-tight";
const tileIdle = "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50";
const tileOn = "border-blue-400 bg-blue-50 text-blue-700 ring-2 ring-blue-200";

/** ปุ่มช่องไอคอน + ชื่อสั้น (หน้าตาเดียวกับช่องในการ์ด "ไฟ"/"คลังวัตถุ") */
export function GlyphTile({ glyph, label, on, title, onClick, extra }: {
  glyph: string; label: string; on?: boolean; title?: string; onClick: () => void;
  /** props เพิ่ม เช่น กดค้างลาก (dragHold) */
  extra?: Record<string, unknown>;
}) {
  return (
    <button type="button" onClick={onClick} {...extra} aria-pressed={!!on} title={title} className={`${tileBase} ${on ? tileOn : tileIdle}`}>
      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100"><PartGlyph k={glyph} size={20} /></span>
      <span>{label}</span>
    </button>
  );
}
