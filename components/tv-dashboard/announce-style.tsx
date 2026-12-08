"use client";
/**
 * 📺 หน้าตาแถบประกาศขึ้นทีวี (สเปกรอบ 2 §3.2 · แท็บ "ประกาศขึ้นทีวี" — แยกจากประกาศด่วน ห้ามรวมฟอร์ม)
 *   · AnnounceStylePicker = เลือกธีมประกาศ (แบบเดิม/ตามจอ/ธีมกลาง 10 แบบ/ธีมแต่งเอง) · แอนิเมชันเข้า 1 แบบ · ตัวหนังสือวิ่ง · ความเร็ว
 *   · TvAnnouncePreview   = ตัวอย่างจริงขนาดทีวี (ย่อให้พอดีกล่อง) — ใช้ในแท็บประกาศ + หน้าแรกตั้งค่าทีวี
 *   วาดด้วยชิ้นเดียวกับทีวีจริง (TvAnnounceBar / Ticker + announceSkin) → หน้าตาตรงกันทุกพิกเซล
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { TV_ANN_ENTER, TV_ANN_SPEED, type TvAnnounceStyle, type TvAnnTheme, type TvLookFlags } from "@/lib/tv-dashboard";
import { TV_THEME_KEYS, TV_THEMES } from "@/lib/tv-themes";
import { announceColors, TV_ANN_KEYFRAMES } from "@/lib/tv-theme-pal";
import { Ticker, TvLookProvider, tvPalette } from "./screen";
import { TvAnnounceBar, announceSkin } from "./overlays";

const chip = (on: boolean) => `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${on ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 bg-white hover:bg-slate-50"}`;

/** สีตัวอย่างเล็ก ๆ ของธีมประกาศ */
function Swatch({ theme, look }: { theme: TvAnnTheme; look: TvLookFlags }) {
  const c = announceColors(theme, look);
  return (
    <span className="inline-flex h-4 w-7 shrink-0 overflow-hidden rounded" style={{ border: "1px solid rgba(15,23,42,.15)" }} aria-hidden="true">
      <span style={{ width: "40%", background: c.badgeBg }} /><span style={{ flex: 1, background: c.bg }} />
    </span>
  );
}

export function AnnounceStylePicker({ value, onChange, look }: { value: TvAnnounceStyle; onChange: (v: TvAnnounceStyle) => void; look: TvLookFlags }) {
  const themes: [TvAnnTheme, string][] = [["original", "ส้มแบบเดิม"], ["follow", "ตามธีมจอ"], ...TV_THEME_KEYS.map((k) => [k, TV_THEMES[k].label] as [TvAnnTheme, string]), ["custom", "ธีมแต่งเองของจอ"]];
  const row = (label: string, body: ReactNode, hint?: string) => (
    <div className="flex flex-wrap items-start gap-1.5">
      <span className="w-28 shrink-0 pt-1 text-xs text-slate-500">{label}{hint && <span className="block text-[11px] text-slate-400">{hint}</span>}</span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">{body}</div>
    </div>
  );
  return (
    <div className="space-y-2.5">
      {row("ธีมประกาศ", themes.map(([k, l]) => (
        <button key={k} type="button" className={chip(value.theme === k)} onClick={() => onChange({ ...value, theme: k })}><Swatch theme={k} look={look} />{l}</button>
      )))}
      {row("ตอนขึ้นจอ", TV_ANN_ENTER.map(([k, l]) => (
        // เลือกได้อย่างเดียว · แตะซ้ำ = ไม่มี
        <button key={k} type="button" className={chip(value.enter === k)} onClick={() => onChange({ ...value, enter: value.enter === k ? "none" : k })}>{value.enter === k ? "✓ " : ""}{l}</button>
      )), "เลือกได้ 1 แบบ")}
      {row("ตัวหนังสือวิ่ง", <>
        <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" checked={value.marquee} onChange={(e) => onChange({ ...value, marquee: e.target.checked })} />วิ่งจากขวาไปซ้าย{value.theme === "original" ? " (แบบเดิม: วิ่งเมื่อข้อความยาวเกิน 60 ตัว)" : ""}</label>
        <select value={value.speed} disabled={!value.marquee} onChange={(e) => onChange({ ...value, speed: e.target.value as TvAnnounceStyle["speed"] })} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm disabled:opacity-50" aria-label="ความเร็วตัวหนังสือวิ่ง">
          {TV_ANN_SPEED.map(([k, l]) => <option key={k} value={k}>ความเร็ว: {l}</option>)}
        </select>
      </>)}
    </div>
  );
}

/** ย่อกล่องขนาดจอ (กว้าง 1920) ให้พอดีความกว้าง */
function Scaled({ h, children, onReplay }: { h: number; children: ReactNode; onReplay?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el); setW(el.clientWidth || 600);
    return () => ro.disconnect();
  }, []);
  const s = w / 1920;
  return (
    <div ref={ref} className="relative w-full overflow-hidden rounded-lg" style={{ height: Math.max(28, h * s) }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: 1920, height: h, transform: `scale(${s})`, transformOrigin: "0 0" }}>{children}</div>
      {onReplay && <button type="button" onClick={onReplay} className="absolute bottom-1 right-1 z-10 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white hover:bg-black/80"><Icon value="i:player-play" size={11} />เล่นอีกครั้ง</button>}
    </div>
  );
}

/** ตัวอย่างแถบประกาศตามที่จะขึ้นบนทีวี — at = บนหัวจอกลาง / แถบล่างจอ (ตามที่ตั้งในหน้าตาจอ) */
export function TvAnnouncePreview({ text, style, look, at }: { text: string; style: TvAnnounceStyle; look: TvLookFlags; at: "top" | "bottom" }) {
  const [round, setRound] = useState(0);
  const P = tvPalette(look);
  const key = `${round}|${JSON.stringify(style)}`;
  if (at === "bottom") {
    return (
      <Scaled h={150} onReplay={() => setRound((r) => r + 1)}>
        <div style={{ position: "absolute", inset: 0, background: P.page }}>
          <TvAnnounceBar key={key} text={text} look={look} style={style} id={String(round)} />
        </div>
      </Scaled>
    );
  }
  const k = announceSkin(text, look, style, "top");
  return (
    <Scaled h={84} onReplay={() => setRound((r) => r + 1)}>
      <TvLookProvider look={look}>
        <div className="flex items-center" style={{ position: "absolute", inset: 0, background: P.head, padding: "0 28px" }}>
          <Ticker key={key} text={text} label="ประกาศ" icon="i:speakerphone" bg={k.colors.bg} height={58} fontSize={30}
            skin={{ fg: k.colors.fg, badgeBg: k.colors.badgeBg, badgeFg: k.colors.badgeFg, border: k.colors.border, font: k.colors.font, run: k.run, dur: k.dur, anim: k.anim }} />
        </div>
      </TvLookProvider>
      <style>{`@keyframes tvMarquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}${TV_ANN_KEYFRAMES}`}</style>
    </Scaled>
  );
}

/** ข้อความสั้นสรุปหน้าตาประกาศ เช่น "ธีมนีออน · ซูมเข้า · วิ่งปานกลาง" */
export function announceStyleLabel(st: TvAnnounceStyle): string {
  const th = st.theme === "original" ? "ส้มแบบเดิม" : st.theme === "follow" ? "ตามธีมจอ" : st.theme === "custom" ? "ธีมแต่งเอง" : TV_THEMES[st.theme].label;
  const en = TV_ANN_ENTER.find(([k]) => k === st.enter)?.[1] ?? "";
  return [th, st.enter === "none" ? "ไม่มีแอนิเมชันเข้า" : en, st.marquee ? `วิ่ง${TV_ANN_SPEED.find(([k]) => k === st.speed)?.[1] ?? ""}` : "ไม่วิ่ง"].join(" · ");
}
