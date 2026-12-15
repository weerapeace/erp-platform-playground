"use client";
/**
 * 🕐 หน้าปัดกล่องนาฬิกาทีวี (ของกลางของจอทีวี · screen.tsx case "clock"/"countdown" + top-bar.tsx) — เจ้าของเลือก 2026-12-15
 *   ดิจิทัล · เข็ม · เข็ม+ดิจิทัล · นาฬิกาทราย · นาฬิกาหรู 3 หน้าปัด (ออกแบบเอง ไม่เลียนแบบยี่ห้อจริง) × 4 สี
 *   วาดเป็น SVG ตามขนาดกล่อง (เบา) · ค่าตั้ง = TvWidget.clk (lib/tv-clock) · ไม่มี clk = screen.tsx วาดแบบเดิม
 *   ⚠️ กล่องทีวี Android 9 รุ่นเก่า: ไม่ใช้ flex gap (ใช้ margin) · ขยับด้วย transform/opacity เท่านั้น
 *     เข็มวินาทีเดินลื่น = div HTML หมุนด้วย CSS (ไม่หมุน SVG ตรง ๆ เพราะ transform-origin ของ SVG เพี้ยนในเบราว์เซอร์เก่า) · ปิดได้ (clk.sweep=false)
 */
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { r2ImageUrl } from "@/lib/r2-image";
import { tr } from "@/lib/lang";
import {
  DEFAULT_TV_SHIFT, autoBottomText, clockDateText, clockParts, clockSeconds, countdownFrac, fmtLeft, handAngles, hgIsRed, hourglassState, pickLang, zoneLabel, zoned,
  type TvClock, type TvClockFormat, type TvClockZone, type TvShift, type TvWatchDial, type TvWatchTone,
} from "@/lib/tv-clock";

const MONO = "'Roboto Mono', 'DejaVu Sans Mono', 'Droid Sans Mono', ui-monospace, monospace";

/** ข้อมูลรอบจอที่นาฬิกาใช้: เวลางาน (นาฬิกาทราย/ข้อความล่าง) + โลโก้บริษัท (R2 key · หน้าปัดนาฬิกาหรู) — kiosk.tsx / editor.tsx ส่งให้ */
export type TvClockEnv = { shift: TvShift; logo: string | null };
const EnvCtx = createContext<TvClockEnv>({ shift: DEFAULT_TV_SHIFT, logo: null });
export const TvClockEnvProvider = EnvCtx.Provider;
export const useClockEnv = () => useContext(EnvCtx);

/** สีที่นาฬิกาต้องรู้จากธีม (ส่งมาจาก screen.tsx — ไฟล์นี้ไม่ import screen กันวนกัน) */
export type ClockPal = { text: string; sub: string; mono: boolean; blue: string };

const CSS = `@keyframes tvSweep{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
@keyframes tvHgFall{from{transform:translateY(0)}to{transform:translateY(12px)}}
@keyframes tvHgFlip{from{transform:rotate(-180deg)}to{transform:rotate(0deg)}}`;
const svgId = (raw: string) => raw.replace(/[^a-zA-Z0-9]/g, "");

/** เวลาเป็นตัวเลข (ตัวคั่นกะพริบเมื่อมีวินาที + เปิดแอนิเมชัน) */
export function TimeText({ now, format, zone = "th", blink }: { now: Date; format: TvClockFormat; zone?: TvClockZone; blink: boolean }) {
  const c = clockParts(now, format, zone);
  const out: ReactNode[] = [];
  c.parts.forEach((p, k) => {
    if (k) out.push(<span key={`c${k}`} style={blink && c.parts.length === 3 ? { animation: "tvBlink 1s steps(1) infinite" } : undefined}>{c.sep}</span>);
    out.push(<span key={k}>{p}</span>);
  });
  if (c.suffix) out.push(<span key="sfx" style={{ fontSize: "0.42em", marginLeft: "0.25em", fontWeight: 600 }}>{c.suffix}</span>);
  return <>{out}</>;
}

/** เข็มวินาที: เดินลื่น (div หมุนวนด้วย CSS · คำนวณจุดเริ่มใหม่ทุกชั่วโมงกันเพี้ยน) หรือ เดินทีละวินาที */
function SecondHand({ size, angle, smooth, children }: { size: number; angle: number; smooth: boolean; children: ReactNode }) {
  const hourKey = Math.floor(Date.now() / 3600_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const delay = useMemo(() => -((Date.now() / 1000) % 60), [hourKey, smooth]);
  const style: CSSProperties = smooth
    ? { animation: "tvSweep 60s linear infinite", animationDelay: `${delay}s` }
    : { transform: `rotate(${angle}deg)` };
  return (
    <div key={smooth ? `s${hourKey}` : "t"} className="pointer-events-none" style={{ position: "absolute", left: 0, top: 0, width: size, height: size, ...style }}>
      <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">{children}</svg>
    </div>
  );
}

/** นาฬิกาเข็มเรียบ ๆ (แบบ "เข็ม") — สีตามตัวเลข */
export function AnalogDial({ now, zone, size, color, seconds, smooth }: { now: Date; zone: TvClockZone; size: number; color: string; seconds: boolean; smooth: boolean }) {
  const a = handAngles(now, zone);
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }}>
      <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
        <circle cx={100} cy={100} r={94} fill="none" stroke={color} strokeWidth={5} opacity={0.9} />
        {Array.from({ length: 60 }, (_, i) => {
          const big = i % 5 === 0;
          return <line key={i} x1={100} y1={big ? 14 : 12} x2={100} y2={big ? 30 : 20} stroke={color} strokeWidth={big ? 5 : 1.6} strokeLinecap="round" opacity={big ? 1 : 0.55} transform={`rotate(${i * 6} 100 100)`} />;
        })}
        <line x1={100} y1={108} x2={100} y2={52} stroke={color} strokeWidth={9} strokeLinecap="round" transform={`rotate(${a.h} 100 100)`} />
        <line x1={100} y1={112} x2={100} y2={28} stroke={color} strokeWidth={6} strokeLinecap="round" transform={`rotate(${a.m} 100 100)`} />
        <circle cx={100} cy={100} r={7} fill={color} />
      </svg>
      {seconds && (
        <SecondHand size={size} angle={a.s} smooth={smooth}>
          <line x1={100} y1={122} x2={100} y2={22} stroke="#ef4444" strokeWidth={2.6} strokeLinecap="round" />
          <circle cx={100} cy={100} r={4} fill="#ef4444" />
        </SecondHand>
      )}
    </div>
  );
}

// ── นาฬิกาหรู 3 หน้าปัด (ออกแบบเอง) ────────────────────────────
type Tone = { caseA: string; caseB: string; dial: string; dialB: string; ink: string; hand: string; accent: string; sec: string };
const TONES: Record<TvWatchTone | "navy", Tone> = {
  gold:   { caseA: "#f7e2a1", caseB: "#a97b22", dial: "#f6eed9", dialB: "#e3d2a6", ink: "#3d2f14", hand: "#7a5a12", accent: "#b8862b", sec: "#9a6f1c" },
  silver: { caseA: "#f8fafc", caseB: "#8a97a8", dial: "#f1f4f7", dialB: "#c9d1db", ink: "#1f2937", hand: "#334155", accent: "#64748b", sec: "#dc2626" },
  rose:   { caseA: "#f9d5c7", caseB: "#a65f48", dial: "#f7e4dc", dialB: "#e3b9aa", ink: "#4a2418", hand: "#8f4a35", accent: "#b76e57", sec: "#8f4a35" },
  black:  { caseA: "#6b7280", caseB: "#0f1115", dial: "#1a1c21", dialB: "#0a0b0d", ink: "#e5e7eb", hand: "#d4af37", accent: "#d4af37", sec: "#d4af37" },
  navy:   { caseA: "#eef1f4", caseB: "#6b7280", dial: "#173058", dialB: "#0b1730", ink: "#e2e8f0", hand: "#f8fafc", accent: "#f59e0b", sec: "#f59e0b" },
};
const NATURAL: Record<TvWatchDial, TvWatchTone | "navy"> = { classic: "gold", sport: "navy", minimal: "silver" };
const ROMAN = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];

export function WatchDial({ now, zone, size, dial, tone, seconds, smooth, dateWindow, logo }: {
  now: Date; zone: TvClockZone; size: number; dial: TvWatchDial; tone?: TvWatchTone; seconds: boolean; smooth: boolean; dateWindow: boolean; logo: string | null;
}) {
  const id = svgId(useId());
  const [badLogo, setBadLogo] = useState(false);
  const T = TONES[tone ?? NATURAL[dial]];
  const a = handAngles(now, zone);
  const b = zoned(now, zone);
  const day = b.getUTCDate();
  const logoSrc = logo && !badLogo ? r2ImageUrl(logo, 240) : null;
  const dateAt = dial === "sport" ? { x: 140, y: 140 } : { x: 146, y: 92 };
  const sub = (cx: number, cy: number, ang: number, ticks: number, key: string) => (
    <g key={key}>
      <circle cx={cx} cy={cy} r={19} fill={T.dialB} stroke={T.ink} strokeOpacity={0.5} strokeWidth={1} />
      {Array.from({ length: ticks }, (_, i) => <line key={i} x1={cx} y1={cy - 17} x2={cx} y2={cy - 13} stroke={T.ink} strokeWidth={1} opacity={0.8} transform={`rotate(${(i * 360) / ticks} ${cx} ${cy})`} />)}
      <line x1={cx} y1={cy + 3} x2={cx} y2={cy - 14} stroke={T.accent} strokeWidth={1.8} strokeLinecap="round" transform={`rotate(${ang} ${cx} ${cy})`} />
      <circle cx={cx} cy={cy} r={2} fill={T.accent} />
    </g>
  );
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }}>
      <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <linearGradient id={`c${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={T.caseA} /><stop offset=".55" stopColor={T.caseB} /><stop offset="1" stopColor={T.caseA} /></linearGradient>
          <radialGradient id={`d${id}`} cx=".45" cy=".4" r=".7"><stop offset="0" stopColor={T.dial} /><stop offset="1" stopColor={T.dialB} /></radialGradient>
        </defs>
        <circle cx={100} cy={100} r={99} fill={`url(#c${id})`} />
        <circle cx={100} cy={100} r={91} fill={`url(#d${id})`} stroke={T.caseB} strokeWidth={1.5} />
        {dial === "classic" && <>
          <circle cx={100} cy={100} r={86} fill="none" stroke={T.ink} strokeWidth={0.8} opacity={0.7} />
          <circle cx={100} cy={100} r={80} fill="none" stroke={T.ink} strokeWidth={0.8} opacity={0.7} />
          {Array.from({ length: 60 }, (_, i) => <line key={i} x1={100} y1={14} x2={100} y2={i % 5 === 0 ? 21 : 18} stroke={T.ink} strokeWidth={i % 5 === 0 ? 1.8 : 0.8} transform={`rotate(${i * 6} 100 100)`} />)}
          {ROMAN.map((r, i) => {
            if (dateWindow && i === 3) return null;
            const ang = (i * 30 * Math.PI) / 180;
            return <text key={r} x={100 + Math.sin(ang) * 64} y={100 - Math.cos(ang) * 64 + 5.5} textAnchor="middle" fontSize={i % 3 === 0 ? 17 : 13} fontFamily="Georgia, 'Times New Roman', serif" fill={T.ink} fontWeight={600}>{r}</text>;
          })}
        </>}
        {dial === "sport" && <>
          {Array.from({ length: 60 }, (_, i) => <line key={i} x1={100} y1={12} x2={100} y2={i % 5 === 0 ? 16 : 15} stroke={T.ink} strokeWidth={0.8} opacity={0.6} transform={`rotate(${i * 6} 100 100)`} />)}
          {Array.from({ length: 12 }, (_, i) => (i === 3 || i === 6 || i === 9) ? null : i === 0
            ? <g key={i}><rect x={92} y={18} width={6} height={20} rx={1.5} fill={T.hand} stroke={T.ink} strokeWidth={0.6} /><rect x={102} y={18} width={6} height={20} rx={1.5} fill={T.hand} stroke={T.ink} strokeWidth={0.6} /></g>
            : <rect key={i} x={96.5} y={18} width={7} height={18} rx={1.5} fill={T.hand} stroke={T.ink} strokeWidth={0.6} transform={`rotate(${i * 30} 100 100)`} />)}
          {sub(62, 100, b.getUTCSeconds() * 6, 12, "s9")}
          {sub(138, 100, b.getUTCHours() * 15 + b.getUTCMinutes() * 0.25, 24, "s3")}
          {sub(100, 140, (b.getUTCDay() * 360) / 7, 7, "s6")}
        </>}
        {dial === "minimal" && <>
          {Array.from({ length: 12 }, (_, i) => (dateWindow && i === 3) ? null : i === 0
            ? <g key={i}><rect x={96} y={16} width={3} height={18} fill={T.hand} /><rect x={101} y={16} width={3} height={18} fill={T.hand} /></g>
            : <rect key={i} x={98.5} y={16} width={3} height={14} fill={T.hand} transform={`rotate(${i * 30} 100 100)`} />)}
          <text x={100} y={138} textAnchor="middle" fontSize={7.5} letterSpacing={2.2} fill={T.ink} opacity={0.75} fontFamily="Helvetica, Arial, sans-serif">AUTOMATIC</text>
        </>}
        {logoSrc && (
          // eslint-disable-next-line jsx-a11y/alt-text
          <image href={logoSrc} x={74} y={dial === "sport" ? 44 : 44} width={52} height={dial === "classic" ? 18 : 20} preserveAspectRatio="xMidYMid meet" onError={() => setBadLogo(true)} />
        )}
        {dateWindow && (
          <g>
            <rect x={dateAt.x - 12} y={dateAt.y - 9} width={24} height={17} rx={2} fill="#fdfdfb" stroke={T.caseB} strokeWidth={1.2} />
            <text x={dateAt.x} y={dateAt.y + 4.5} textAnchor="middle" fontSize={12} fontWeight={700} fill="#111827" fontFamily="Helvetica, Arial, sans-serif">{day}</text>
          </g>
        )}
        {/* เข็มชั่วโมง / นาที */}
        {dial === "classic"
          ? <>
              <polygon points="100,46 105,100 100,112 95,100" fill={T.hand} transform={`rotate(${a.h} 100 100)`} />
              <polygon points="100,22 104,100 100,114 96,100" fill={T.hand} transform={`rotate(${a.m} 100 100)`} />
            </>
          : dial === "sport"
            ? <>
                <rect x={95} y={52} width={10} height={56} rx={3} fill={T.hand} stroke={T.ink} strokeWidth={0.8} transform={`rotate(${a.h} 100 100)`} />
                <rect x={96.5} y={26} width={7} height={82} rx={2.5} fill={T.hand} stroke={T.ink} strokeWidth={0.8} transform={`rotate(${a.m} 100 100)`} />
              </>
            : <>
                <rect x={97.5} y={50} width={5} height={56} rx={2} fill={T.hand} transform={`rotate(${a.h} 100 100)`} />
                <rect x={98.5} y={24} width={3} height={82} rx={1.5} fill={T.hand} transform={`rotate(${a.m} 100 100)`} />
              </>}
        <circle cx={100} cy={100} r={5} fill={T.hand} />
      </svg>
      {seconds && (
        <SecondHand size={size} angle={a.s} smooth={smooth}>
          <line x1={100} y1={124} x2={100} y2={18} stroke={T.sec} strokeWidth={dial === "classic" ? 1.4 : 1.8} strokeLinecap="round" />
          {dial === "sport" && <circle cx={100} cy={36} r={3.5} fill="none" stroke={T.sec} strokeWidth={1.6} />}
          <circle cx={100} cy={100} r={3} fill={T.sec} />
        </SecondHand>
      )}
    </div>
  );
}

// ── นาฬิกาทราย ──────────────────────────────────────────────
/** frac = ทรายบนที่เหลือ 0–1 · red = 5 นาทีสุดท้าย · flipKey เปลี่ยนระหว่างโชว์ = พลิกหัว 1 ครั้ง (เริ่มช่วงใหม่) */
export function HourglassFace({ frac, height, red, frame, motion, flipKey, flip = true }: { frac: number; height: number; red: boolean; frame: string; motion: boolean; flipKey?: string; flip?: boolean }) {
  const id = svgId(useId());
  const prev = useRef(flipKey);
  const [flips, setFlips] = useState(0);
  useEffect(() => {
    if (prev.current !== flipKey) { prev.current = flipKey; if (flip && motion) setFlips((n) => n + 1); }
  }, [flipKey, flip, motion]);
  const f = Math.max(0, Math.min(1, frac));
  const sand = red ? "#dc2626" : "#f59e0b";
  const w = Math.round((height * 100) / 160);
  const topH = 60 * f, botH = 58 * (1 - f);
  const flowing = f > 0.001 && f < 0.999;
  return (
    <div key={flips} style={{ width: w, height, flex: "none", ...(flips > 0 ? { animation: "tvHgFlip .9s ease-in-out" } : {}) }}>
      <svg width={w} height={height} viewBox="0 0 100 160" aria-hidden="true">
        <defs>
          <clipPath id={`t${id}`}><path d="M24 18 C24 58 46 70 48.6 80 L51.4 80 C54 70 76 58 76 18 Z" /></clipPath>
          <clipPath id={`b${id}`}><path d="M24 142 C24 102 46 90 48.6 80 L51.4 80 C54 90 76 102 76 142 Z" /></clipPath>
        </defs>
        <path d="M22 16 C22 60 46 70 47 80 C46 90 22 100 22 144 L78 144 C78 100 54 90 53 80 C54 70 78 60 78 16 Z" fill="rgba(255,255,255,0.08)" stroke={frame} strokeOpacity={0.55} strokeWidth={2} />
        <rect x={20} y={80 - topH} width={60} height={topH} fill={sand} clipPath={`url(#t${id})`} />
        <rect x={20} y={142 - botH} width={60} height={botH} fill={sand} clipPath={`url(#b${id})`} />
        {flowing && (
          <g clipPath={`url(#b${id})`}>
            <g style={motion ? { animation: "tvHgFall .5s linear infinite" } : undefined}>
              {[68, 80, 92, 104, 116, 128, 140].map((y) => <circle key={y} cx={50} cy={y} r={1.6} fill={sand} />)}
            </g>
          </g>
        )}
        <rect x={8} y={4} width={84} height={11} rx={3} fill={frame} />
        <rect x={8} y={145} width={84} height={11} rx={3} fill={frame} />
        <rect x={11} y={15} width={5} height={130} fill={frame} opacity={0.8} />
        <rect x={84} y={15} width={5} height={130} fill={frame} opacity={0.8} />
      </svg>
    </div>
  );
}

// ── ตัวกล่องนาฬิกา (มีค่าตั้ง clk) ─────────────────────────────

const charsOf = (s: string) => Math.max(4, s.length);
/** ขนาดตัวเลขให้พอดีความกว้าง (ตัวเลข mono กว้าง ~0.62em) */
const fitFont = (text: string, width: number, height: number) => Math.max(14, Math.min(height, width / (charsOf(text) * 0.62)));

export function ClockBody({ c, now, width, height, k, kn, pal: P, fg, globalSeconds, motion }: {
  c: TvClock; now: Date; width: number; height: number; k: number; kn: number; pal: ClockPal;
  /** สีตัวหนังสือที่ผู้ใช้ตั้งไว้ทั้งกล่อง (TvWidget.fg) */
  fg?: string; globalSeconds: boolean; motion: boolean;
}) {
  const env = useClockEnv();
  const seconds = clockSeconds(c.format, globalSeconds);
  const format: TvClockFormat = c.format ?? (globalSeconds ? "hms" : "hm");
  const numColor = c.numColor ?? fg ?? (P.mono ? P.blue : P.text);
  const dateColor = c.dateColor ?? P.sub;
  const bottomColor = c.bottomColor ?? P.sub;
  const smooth = motion && c.sweep !== false;
  const font = P.mono ? MONO : undefined;

  const top = pickLang(c.top, c.topEn);
  const date = clockDateText(now, c.date, c.zones[0]);
  const bottom = (c.bottomAuto ? autoBottomText(env.shift, now.getTime()) : null) ?? pickLang(c.bottom, c.bottomEn);
  const sm = Math.round(Math.max(16, Math.min(34, height * 0.13)) * k);
  const rows = (top ? 1 : 0) + (date ? 1 : 0) + (bottom ? 1 : 0);
  const mainH = Math.max(30, height - rows * Math.round(sm * 1.3));
  const small = (text: string, color: string, key: string) => (
    <div key={key} className="truncate" style={{ fontSize: sm, lineHeight: 1.3, color, maxWidth: "100%" }}>{text}</div>
  );

  let main: ReactNode;
  if (c.style === "hourglass") {
    const hg = hourglassState(c, env.shift, now.getTime());
    const show = c.hgShow ?? "left";
    const red = !!hg && c.hgRed !== false && hgIsRed(hg.left);
    const glassH = Math.min(mainH, width * 0.45 * 1.6);
    const textW = width - (glassH * 100) / 160 - 20;
    const value = !hg ? "" : show === "left" ? fmtLeft(hg.left) : show === "now" ? clockText2(now, format, c.zones[0]) : "";
    main = (
      <div className="flex items-center justify-center" style={{ height: mainH }}>
        <HourglassFace frac={hg?.frac ?? 0} height={glassH} red={red} frame={c.numColor ?? fg ?? P.sub} motion={motion} flipKey={hg?.key} flip={c.hgFlip !== false} />
        <div className="min-w-0" style={{ marginLeft: 20, maxWidth: textW }}>
          <div className="truncate" style={{ fontSize: Math.round(Math.min(mainH * 0.2, 40) * k), lineHeight: 1.25, color: dateColor, fontWeight: 600 }}>{hg ? hg.label : tr("ตั้งเวลางาน / เวลาเป้าในแผงตั้งค่า", "Set work times / target time in the panel")}</div>
          {value && <div className="tabular-nums" style={{ fontSize: fitFont(value, textW, mainH * 0.5) * kn, fontWeight: 700, lineHeight: 1.05, fontFamily: font, color: red ? "#dc2626" : numColor }}>{value}</div>}
        </div>
      </div>
    );
  } else {
    const zones = c.zones.length ? c.zones : (["th"] as TvClockZone[]);
    const multi = zones.length > 1;
    const unitW = (width - (zones.length - 1) * 24) / zones.length;
    const labelH = multi ? Math.round(sm * 1.25) : 0;
    const unitH = mainH - labelH;
    const withDigital = c.style === "digital" || c.style === "both" || (c.style === "watch" && !c.hideDigital);
    const withDial = c.style !== "digital";
    main = (
      <div className="flex items-center justify-center" style={{ height: mainH }}>
        {zones.map((z, i) => {
          const sample = clockText2(now, format, z);
          const dialFace = (size: number) => c.style === "watch"
            ? <WatchDial now={now} zone={z} size={size} dial={c.dial ?? "classic"} tone={c.tone} seconds={seconds} smooth={smooth} dateWindow={c.dateWindow !== false} logo={c.logo ? env.logo : null} />
            : <AnalogDial now={now} zone={z} size={size} color={numColor} seconds={seconds} smooth={smooth} />;
          const digits = (fs: number) => <div className="whitespace-nowrap tabular-nums" style={{ fontSize: fs, fontWeight: 700, lineHeight: 1, fontFamily: font, color: numColor }}><TimeText now={now} format={format} zone={z} blink={motion} /></div>;
          let body: ReactNode;
          if (!withDial) body = digits(fitFont(sample, unitW, unitH * 0.9) * kn);
          else if (!withDigital) body = dialFace(Math.max(40, Math.min(unitW, unitH)));
          else if (unitW >= unitH * 1.6) {
            const dial = Math.max(40, Math.min(unitH, unitW * 0.5));
            body = <div className="flex items-center">{dialFace(dial)}<div style={{ marginLeft: 18 }}>{digits(fitFont(sample, unitW - dial - 18, unitH * 0.45) * kn)}</div></div>;
          } else {
            const dial = Math.max(40, Math.min(unitW, unitH * 0.72));
            body = <div className="flex flex-col items-center">{dialFace(dial)}<div style={{ marginTop: 6 }}>{digits(fitFont(sample, unitW, unitH - dial - 6) * kn)}</div></div>;
          }
          return (
            <div key={z} className="flex min-w-0 flex-col items-center" style={{ width: unitW, marginLeft: i ? 24 : 0 }}>
              {multi && <div className="truncate" style={{ fontSize: sm, lineHeight: 1.25, color: dateColor, fontWeight: 600 }}>{zoneLabel(z)}</div>}
              {body}
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <style>{CSS}</style>
      {top && small(top, dateColor, "top")}
      {main}
      {date && small(date, dateColor, "date")}
      {bottom && small(bottom, bottomColor, "bottom")}
    </div>
  );
}
const clockText2 = (d: Date, f: TvClockFormat, z: TvClockZone) => { const c = clockParts(d, f, z); return c.parts.join(c.sep) + (c.suffix ? ` ${c.suffix}` : ""); };

/** กล่องนับถอยหลังแบบนาฬิกาทราย (cdLook = hourglass) */
export function CountdownHourglass({ leftMs, text, width, height, color, kn, motion, mono }: { leftMs: number; text: string; width: number; height: number; color: string; kn: number; motion: boolean; mono: boolean }) {
  const red = hgIsRed(leftMs);
  const glassH = Math.min(height, width * 0.4 * 1.6);
  const textW = width - (glassH * 100) / 160 - 20;
  return (
    <div className="flex h-full items-center justify-center">
      <style>{CSS}</style>
      <HourglassFace frac={countdownFrac(leftMs)} height={glassH} red={red} frame={color} motion={motion} flipKey={leftMs <= 0 ? "done" : "run"} />
      <div className="whitespace-nowrap tabular-nums" style={{ marginLeft: 20, maxWidth: textW, overflow: "hidden", fontSize: Math.min(height * 0.3, textW / (Math.max(5, text.length) * 0.62), 110) * kn, fontWeight: 700, lineHeight: 1.15, color: red ? "#dc2626" : color, fontFamily: mono ? MONO : undefined }}>{text}</div>
    </div>
  );
}
