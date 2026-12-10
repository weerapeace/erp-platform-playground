"use client";
/**
 * วาดตัวอักษรจากเส้นที่เก็บไว้ (หน่วยฟอนต์ · y ขึ้น) — ช่องในตาราง · กล่องใหญ่พร้อมเส้นอ้างอิง · แถบทดสอบพิมพ์
 */
import { useMemo } from "react";
import { METRICS, isMark } from "@/lib/font-creator/glyphs";
import { layoutText, thaiShifts } from "@/lib/font-creator/thai-layout";
import { contoursToPathD, parsePathD, type Contour } from "@/lib/vector-editor/trace";
import type { FontGlyph } from "@/lib/font-creator/types";

const TOP = 960, BOTTOM = -330, H = TOP - BOTTOM;

/** ช่องเล็กในตาราง: ตัวกลางกล่อง เส้นฐานคงที่ */
export function GlyphMini({ g, ch, size = 56, faint }: { g: FontGlyph | undefined; ch: string; size?: number; faint?: boolean }) {
  if (!g?.path) return <span style={{ fontSize: size * 0.7, lineHeight: 1, color: "#D3D2CC" }}>{ch}</span>;
  const mark = isMark(ch);
  const adv = g.advance || 560;
  const x0 = mark ? -560 : 0, w = mark ? 560 : Math.max(adv, 300);
  return (
    <svg viewBox={`${x0 - 40} ${-TOP} ${w + 80} ${H}`} style={{ height: size, width: "auto", maxWidth: "100%" }} aria-hidden>
      <path d={g.path} transform="scale(1,-1)" fill={faint ? "#8A7A60" : "#1C1C1B"} />
    </svg>
  );
}

/** กล่องใหญ่: เส้นบนสุด · ความสูงตัวอักษร · เส้นฐาน · สระล่าง · ระยะซ้าย/ขวา · เครื่องหมาย = มีตัวพื้นจาง ๆ ให้เห็นตำแหน่ง */
export function GlyphBox({ ch, path, advance, base, faint }: { ch: string; path: string | null; advance: number; base?: FontGlyph; faint?: boolean }) {
  const mark = isMark(ch);
  const baseAdv = base?.advance ?? 560;
  const left = mark ? -baseAdv - 60 : -160, right = mark ? 160 : Math.max(advance, 400) + 160;
  const W = right - left;
  const line = (y: number, color: string, label: string, dashed = true) => (
    <g key={label}>
      <line x1={left} x2={right} y1={-y} y2={-y} stroke={color} strokeWidth={y === 0 ? 5 : 3} strokeDasharray={dashed ? "14 10" : undefined} vectorEffect="non-scaling-stroke" />
      <text x={right - 16} y={-y - 14} textAnchor="end" fontSize={34} fill={color === "#3F72D8" ? "#3F72D8" : "#A8A7A1"}>{label}</text>
    </g>
  );
  return (
    <svg viewBox={`${left} ${-TOP} ${W} ${H}`} className="h-full w-full" preserveAspectRatio="xMidYMid meet" aria-label={`ตัว ${ch}`}>
      {line(METRICS.top, "#D9D8D3", "เส้นบนสุด (สระบน/วรรณยุกต์)")}
      {line(METRICS.xHeight, "#D9D8D3", "ความสูงตัวอักษร")}
      {line(0, "#3F72D8", "เส้นฐาน", false)}
      {line(METRICS.bottom + 40, "#D9D8D3", "สระล่าง")}
      {mark && base?.path && <path d={base.path} transform={`translate(${-baseAdv},0) scale(1,-1)`} fill="#ECEBE7" />}
      {!mark && <>
        <line x1={0} x2={0} y1={-TOP + 60} y2={-BOTTOM - 40} stroke="#E0A526" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <line x1={advance} x2={advance} y1={-TOP + 60} y2={-BOTTOM - 40} stroke="#E0A526" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </>}
      {path
        ? <path d={path} transform="scale(1,-1)" fill={faint ? "#8A7A60" : "#1C1C1B"} />
        : <text x={mark ? -baseAdv / 2 : 250} y={-60} textAnchor="middle" fontSize={560} fill="#E2E1DC">{ch}</text>}
    </svg>
  );
}

/** แถบทดสอบพิมพ์: วางตัวต่อกันตามความกว้าง · สระ/วรรณยุกต์ไทยจัดตำแหน่งด้วยกฎเดียวกับไฟล์ฟอนต์ (thai-layout · C4) · ตัวที่ยังไม่มี = กรอบประ */
export function TestLine({ text, glyphs, height = 40 }: { text: string; glyphs: Map<string, FontGlyph>; height?: number }) {
  const laid = useMemo(() => {
    const cache = new Map<string, { contours: Contour[]; advance: number } | null>();
    const get = (ch: string) => {
      if (!cache.has(ch)) { const g = glyphs.get(ch); cache.set(ch, g?.path && g.status > 0 ? { contours: parsePathD(g.path), advance: g.advance ?? 0 } : null); }
      return cache.get(ch)!;
    };
    const all = [...glyphs.values()].filter((g) => g.path && g.status > 0).map((g) => ({ ch: g.ch, contours: get(g.ch)!.contours, advance: g.advance ?? 0 }));
    return layoutText(text, get, { space: METRICS.spaceAdvance, missingAdvance: 480, shifts: thaiShifts(all) });
  }, [text, glyphs]);
  const parts = laid.pieces.map((p, i) => {
    const g = glyphs.get(p.ch);
    if (p.contours) return <path key={i} d={contoursToPathD(p.contours)} transform={`translate(${p.x},0) scale(1,-1)`} fill={g?.status === 1 ? "#5E5240" : "#1C1C1B"} />;
    if (p.mark) return <rect key={i} x={p.x - 300} y={-860} width={200} height={200} rx={20} fill="none" stroke="#CFCEC8" strokeWidth={14} strokeDasharray="40 28" />;
    return <rect key={i} x={p.x + 50} y={-640} width={380} height={640} rx={30} fill="none" stroke="#CFCEC8" strokeWidth={16} strokeDasharray="44 30" />;
  });
  const w = Math.max(laid.width, 400);
  return (
    <svg viewBox={`-40 ${-TOP} ${w + 80} ${H}`} style={{ height, width: (height * (w + 80)) / H, maxWidth: "none" }} aria-label={text}>
      {parts}
    </svg>
  );
}
