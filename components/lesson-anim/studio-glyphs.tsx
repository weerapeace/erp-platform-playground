"use client";

/**
 * 🎨 รูปไฟ / ตัวปรับแสง / ฉากหลัง ของสตูดิโอจำลอง (เจ้าของขอ 2026-11-29: "ไฟแท่งก็เป็นแท่ง · COB ก็เห็นภาพ · ตัวปรับแสงแสดงแบบ")
 *   LightGlyph = วาดไฟ + ตัวปรับแสงในแกนของมันเอง (+x = ทิศที่ส่องไปหาตัวแบบ) ใช้ทั้งผังบน (view "top" = ความกว้าง) และด้านข้าง (view "side" = ความสูง)
 *   TypePicker / ModPicker = ตัวเลือกเป็นรูป · ตัวที่ใส่ไม่ได้เป็นสีเทา + บอกเหตุผล (lib/studio-light ALLOWED_MODS / MOD_REASON)
 *   BackdropDefs / backdropFill = ลายฉากหลัง (อิฐ/ไม้/ปูน/ไล่เทา) ใช้ร่วมกันทุกจอ
 * กติกา lib/studio-light.ts · คู่มือ docs/studio-sim.md
 */
import { useState, type ReactNode } from "react";
import { tr } from "@/lib/lang";
import { ALLOWED_MODS, BACKDROPS, BACKDROP_SWATCHES, LIGHT_TYPES, MODIFIERS, MOD_REASON, canUseMod, type Backdrop, type LightType, type ModifierKey } from "@/lib/studio-light";

const BODY = "#475569", FABRIC = "#E2E8F0", EDGE = "#64748B";

/** ขนาดจริง (ม.) ของตัวปรับแสง: [กว้าง (มองบน), สูง (มองข้าง), ลึก] */
const DIMS: Partial<Record<ModifierKey, [number, number, number]>> = {
  softbox: [0.6, 0.9, 0.45], strip: [0.3, 1.2, 0.35], octa: [1.2, 1.2, 0.55], grid: [0.6, 0.9, 0.45], umbrella: [1, 1, 0.55], dish: [0.55, 0.55, 0.2],
  snoot: [0.08, 0.08, 0.25], barn: [0.25, 0.25, 0.12], diff: [1.5, 1.5, 0.5], window: [1.6, 1.6, 0.05], bare: [0.15, 0.15, 0.06],
};

/** วาดไฟหนึ่งดวงในแกนตัวเอง · ต้นกำเนิด = หน้าหัวไฟ · +x = ทิศส่อง · s = พิกเซลต่อเมตร */
export function LightGlyph({ type, mod, color, sel = false, view = "top", s = 20 }: { type: LightType; mod: ModifierKey; color: string; sel?: boolean; view?: "top" | "side"; s?: number }) {
  const m = canUseMod(type, mod) ? mod : ALLOWED_MODS[type][0];
  const stroke = sel ? "#4F46E5" : EDGE, sw = sel ? 1.8 : 1;
  const dim = DIMS[m] ?? [0.2, 0.2, 0.1];
  const half = Math.max(3, ((view === "top" ? dim[0] : dim[1]) * s) / 2), dep = Math.max(3, dim[2] * s);
  const parts: ReactNode[] = [];

  // ── ตัวไฟ (ด้านหลังหน้าแสง)
  if (type === "window") {
    const w = (view === "top" ? 0.12 : 1.6) * s / 2, hh = 1.6 * s / 2;
    parts.push(<rect key="wf" x={-3} y={-hh} width={4} height={hh * 2} fill="#BFDBFE" stroke={stroke} strokeWidth={sw} />);
    if (view === "side") parts.push(<path key="wm" d={`M-1 ${-hh}V${hh}M-3 0H1`} stroke={EDGE} strokeWidth="0.8" />);
    else parts.push(<path key="wm" d={`M-1 ${-hh}V${hh}`} stroke={EDGE} strokeWidth="0.8" />);
    void w;
    if (m === "diff") for (let i = 0; i < 2; i++) parts.push(<path key={`c${i}`} d={`M${4 + i * 3} ${-hh} q2.5 ${hh / 4} 0 ${hh / 2} q2.5 ${hh / 4} 0 ${hh / 2} q2.5 ${hh / 4} 0 ${hh / 2} q2.5 ${hh / 4} 0 ${hh / 2}`} fill="none" stroke="#CBD5E1" strokeWidth="1.6" />);
    return <g>{parts}</g>;
  }
  if (type === "tube") {
    const len = 1.2 * s / 2;
    parts.push(<rect key="tb" x={-3} y={-len} width={6} height={len * 2} rx={3} fill={color} stroke={stroke} strokeWidth={sw} />);
  } else if (type === "panel") {
    const ph = 0.3 * s / 2;
    parts.push(<rect key="pb" x={-4} y={-ph} width={4} height={ph * 2} rx={1} fill={BODY} stroke={stroke} strokeWidth={sw} />);
    parts.push(<rect key="pf" x={-1} y={-ph + 1} width={1.4} height={ph * 2 - 2} fill={color} />);
  } else if (type === "flash") {
    parts.push(<rect key="fb" x={-16} y={-6} width={15} height={12} rx={4} fill={BODY} stroke={stroke} strokeWidth={sw} />);
    parts.push(<circle key="ft" cx={-1} cy={0} r={3} fill="none" stroke={color} strokeWidth="1.6" />);
  } else {
    parts.push(<rect key="cb" x={-15} y={-5} width={13} height={10} rx={2} fill={BODY} stroke={stroke} strokeWidth={sw} />);
    parts.push(<path key="cf" d="M-15 -2 H-19 M-15 2 H-19" stroke={BODY} strokeWidth="1.5" />);
    parts.push(<rect key="cm" x={-2} y={-4} width={2} height={8} fill="#334155" />);
  }

  // ── ตัวปรับแสง (หน้าหัวไฟ ออกไปทาง +x)
  const head = type === "panel" ? 0.3 * s / 2 : 4;
  switch (m) {
    case "softbox": case "grid": case "strip": case "octa": {
      const d = `M0 ${-head} L${dep} ${-half} L${dep} ${half} L0 ${head} Z`;
      parts.push(<path key="sb" d={d} fill={FABRIC} stroke={stroke} strokeWidth={sw} />);
      if (m === "octa") parts.push(<path key="oc" d={`M${dep * 0.55} ${-half * 0.78} L${dep} ${-half * 0.45} M${dep * 0.55} ${half * 0.78} L${dep} ${half * 0.45}`} stroke={EDGE} strokeWidth="0.7" />);
      parts.push(<line key="sf" x1={dep} y1={-half} x2={dep} y2={half} stroke={color} strokeWidth="3" />);
      if (m === "grid") for (let i = -2; i <= 2; i++) parts.push(<line key={`g${i}`} x1={dep} y1={(i * half) / 2.6} x2={dep + 4} y2={(i * half) / 2.6} stroke="#334155" strokeWidth="1" />);
      break;
    }
    case "umbrella":
      parts.push(<line key="us" x1={-4} y1={0} x2={dep + 4} y2={0} stroke={EDGE} strokeWidth="1" />);
      parts.push(<path key="ua" d={`M${dep * 0.25} ${-half} Q${dep * 1.25} 0 ${dep * 0.25} ${half}`} fill={color} fillOpacity="0.55" stroke={stroke} strokeWidth={sw} />);
      break;
    case "dish":
      parts.push(<path key="da" d={`M${dep} ${-half} Q${-dep * 0.4} 0 ${dep} ${half}`} fill="#F1F5F9" stroke={stroke} strokeWidth={sw + 0.6} />);
      parts.push(<circle key="dd" cx={dep * 0.55} cy={0} r={2} fill={BODY} />);
      parts.push(<line key="df" x1={dep} y1={-half} x2={dep} y2={half} stroke={color} strokeWidth="1.2" strokeDasharray="2 2" />);
      break;
    case "snoot":
      parts.push(<path key="sn" d={`M0 -4 L${dep} -2 L${dep} 2 L0 4 Z`} fill={BODY} stroke={stroke} strokeWidth={sw} />);
      parts.push(<circle key="snf" cx={dep} cy={0} r={1.6} fill={color} />);
      break;
    case "barn":
      parts.push(<rect key="bb" x={0} y={-4} width={2.5} height={8} fill={color} />);
      parts.push(<path key="bd" d={`M2.5 -4 L${dep + 3} ${-half - 3} M2.5 4 L${dep + 3} ${half + 3}`} stroke={BODY} strokeWidth="2.2" strokeLinecap="round" />);
      break;
    case "diff": {
      const fx = dep;
      parts.push(<path key="dl" d={`M0 0 L${fx} ${-half} M0 0 L${fx} ${half}`} stroke={color} strokeOpacity="0.5" strokeWidth="0.8" />);
      parts.push(<rect key="dfr" x={fx} y={-half} width={2.5} height={half * 2} fill="#FFFFFF" stroke={stroke} strokeWidth={sw} />);
      if (type !== "tube" && type !== "panel") parts.push(<circle key="dc" cx={1} cy={0} r={2} fill={color} />);
      break;
    }
    default:
      if (type === "cob" || type === "flash") parts.push(<path key="bw" d="M0 -4 L4 -6 L4 6 L0 4 Z" fill="#94A3B8" stroke={stroke} strokeWidth={sw * 0.8} />);
  }
  return <g>{parts}</g>;
}

/** ไอคอนเล็กสำหรับปุ่ม (ไฟชี้ขวา) */
function GlyphIcon({ type, mod, color = "#FDE68A", w = 46 }: { type: LightType; mod: ModifierKey; color?: string; w?: number }) {
  return (
    <svg viewBox="-22 -18 52 36" width={w} height={(w * 36) / 52} aria-hidden="true">
      <LightGlyph type={type} mod={mod} color={color} view="side" s={type === "window" ? 18 : 22} />
    </svg>
  );
}

const pickCls = (on: boolean, dis = false) =>
  `flex flex-col items-center gap-0.5 rounded-lg border px-1 py-1 text-center text-[11px] leading-tight ${on ? "border-indigo-400 bg-indigo-50 font-medium text-indigo-700" : dis ? "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-300" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

const TYPE_SHORT: Record<LightType, string> = { cob: "COB", panel: "LED panel", get tube() { return tr("ไฟแท่ง", "Tube"); }, get flash() { return tr("แฟลช", "Flash"); }, get window() { return tr("หน้าต่าง", "Window"); } };
const MOD_SHORT: Partial<Record<ModifierKey, string>> = { get bare() { return tr("ไฟเปล่า", "Bare"); }, softbox: "Softbox", strip: "Strip", octa: "Octa", get umbrella() { return tr("ร่ม", "Umbrella"); }, dish: "Beauty dish", grid: "Grid", snoot: "Snoot", barn: "Barn doors", get diff() { return tr("ผ้า Diffuser", "Diffuser"); }, get window() { return tr("เปิดโล่ง", "Open") ; } };

export function TypePicker({ value, mod, onPick }: { value: LightType; mod: ModifierKey; onPick: (t: LightType) => void }) {
  return (
    <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label={tr("ชนิดไฟ", "Light type")}>
      {(Object.keys(LIGHT_TYPES) as LightType[]).map((t) => (
        <button key={t} type="button" role="radio" aria-checked={t === value} onClick={() => onPick(t)} className={pickCls(t === value)} title={LIGHT_TYPES[t].note}>
          <GlyphIcon type={t} mod={t === value && canUseMod(t, mod) ? mod : t === "window" ? "window" : "bare"} w={40} />
          {TYPE_SHORT[t]}
        </button>
      ))}
    </div>
  );
}

/** ตัวปรับแสงเป็นรูป — ตัวที่ใส่กับไฟชนิดนี้ไม่ได้ = สีเทา แตะแล้วบอกเหตุผล */
export function ModPicker({ type, value, onPick }: { type: LightType; value: ModifierKey; onPick: (m: ModifierKey) => void }) {
  const [why, setWhy] = useState<string | null>(null);
  const list: ModifierKey[] = type === "window" ? ["window", "diff"] : (Object.keys(MODIFIERS) as ModifierKey[]).filter((k) => k !== "window");
  return (
    <div>
      <div className="grid grid-cols-4 gap-1 sm:grid-cols-5" role="radiogroup" aria-label={tr("ตัวปรับแสง", "Modifier")}>
        {list.map((k) => {
          const ok = canUseMod(type, k);
          const label = type === "window" && k === "diff" ? tr("ผ้าม่าน", "Curtain") : MOD_SHORT[k] ?? MODIFIERS[k].label;
          return (
            <button key={k} type="button" role="radio" aria-checked={k === value} aria-disabled={!ok}
              onClick={() => { if (ok) { setWhy(null); onPick(k); } else setWhy(`${label}: ${MOD_REASON[type]}`); }}
              title={ok ? MODIFIERS[k].note : MOD_REASON[type]} className={pickCls(k === value, !ok)}>
              <span className={ok ? "" : "opacity-40 grayscale"}><GlyphIcon type={type} mod={ok ? k : ALLOWED_MODS[type][0]} w={38} /></span>
              {label}
            </button>
          );
        })}
      </div>
      {why && <p className="mt-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-800">{why}</p>}
    </div>
  );
}

// ───────── ฉากหลัง ─────────

/** ลายฉาก (ใส่ใน <defs> ของ svg ที่จะใช้) · id ขึ้นต้นด้วย prefix กันชนกันหลายจอ */
export function BackdropDefs({ prefix }: { prefix: string }) {
  return (
    <>
      <pattern id={`${prefix}brick`} width="24" height="12" patternUnits="userSpaceOnUse"><rect width="24" height="12" fill="#96503c" /><path d="M0 0.5H24M0 6.5H24M12 0V6M0 6V12M24 6V12" stroke="#d8cbbb" strokeWidth="1" /></pattern>
      <pattern id={`${prefix}wood`} width="14" height="60" patternUnits="userSpaceOnUse"><rect width="14" height="60" fill="#88593a" /><path d="M0.5 0V60" stroke="#5a3a22" /><path d="M6 0 Q9 30 5 60" stroke="#6e472b" strokeWidth="0.6" fill="none" /></pattern>
      <pattern id={`${prefix}concrete`} width="30" height="30" patternUnits="userSpaceOnUse"><rect width="30" height="30" fill="#98948e" /><circle cx="6" cy="8" r="2.2" fill="#000" opacity="0.08" /><circle cx="21" cy="19" r="3" fill="#fff" opacity="0.1" /><circle cx="14" cy="26" r="1.6" fill="#000" opacity="0.1" /></pattern>
      <radialGradient id={`${prefix}grad`} cx="0.5" cy="0.55" r="0.75"><stop offset="0" stopColor="#b4b4b4" /><stop offset="1" stopColor="#3a3a3a" /></radialGradient>
    </>
  );
}
export const backdropFill = (b: Backdrop, prefix: string, rgbCss: string) => (BACKDROPS[b].pattern ? `url(#${prefix}${BACKDROPS[b].pattern})` : rgbCss);

/** ฉากหลัง: แบบสำเร็จ + สีเอง (สีสำเร็จ / เลือกสีได้ทุกสี) — เจ้าของเลือก 2026-11-30 */
export function BackdropPicker({ value, color, onPick }: { value: Backdrop; color: string; onPick: (b: Backdrop, color?: string) => void }) {
  const ring = (on: boolean) => `h-6 w-6 rounded-full border-2 ${on ? "border-indigo-500" : "border-white ring-1 ring-slate-200"}`;
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label={tr("ฉากหลัง", "Backdrop")}>
        {(Object.keys(BACKDROPS) as Backdrop[]).filter((b) => b !== "custom").map((b) => (
          <button key={b} type="button" role="radio" aria-checked={b === value} onClick={() => onPick(b)} className={pickCls(b === value)}>
            <svg viewBox="0 0 40 26" className="h-auto w-full rounded" aria-hidden="true">
              <defs><BackdropDefs prefix={`bp${b}`} /></defs>
              <rect width="40" height="26" fill={backdropFill(b, `bp${b}`, `rgb(${BACKDROPS[b].rgb.join(",")})`)} />
              <path d="M0 20 Q0 26 6 26 H0Z M40 20 Q40 26 34 26 H40Z" fill="#000" opacity="0.15" />
            </svg>
            {BACKDROPS[b].label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-slate-500">{tr("สีเอง", "Custom")}</span>
        {BACKDROP_SWATCHES.map((c) => (
          <button key={c} type="button" onClick={() => onPick("custom", c)} aria-label={tr(`ฉากสี ${c}`, `Backdrop ${c}`)} className={ring(value === "custom" && color === c)} style={{ background: c }} />
        ))}
        <label className={`relative overflow-hidden ${ring(value === "custom" && !BACKDROP_SWATCHES.includes(color))}`} title={tr("เลือกสีเอง", "Pick any color")}
          style={{ background: value === "custom" && !BACKDROP_SWATCHES.includes(color) ? color : "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}>
          <input type="color" value={color} onChange={(e) => onPick("custom", e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label={tr("เลือกสีฉากเอง", "Pick a backdrop color")} />
        </label>
      </div>
    </div>
  );
}
