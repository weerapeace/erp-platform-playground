"use client";
/**
 * 📺 หน้าตาแถบประกาศขึ้นทีวี (ดีไซน์ artifact 61452100… หน้า "ประกาศ" · แท็บ "ประกาศขึ้นทีวี" — แยกจากประกาศด่วน ห้ามรวมฟอร์ม)
 *   · ANN_THEME_CHIPS / annThemeName = ปุ่มธีม 10 แบบตามดีไซน์ (ตามธีมจอ + 9 ธีม) + ชื่อธีมที่ใช้จริง
 *   · TvAnnouncePreview = ตัวอย่างจริงขนาดทีวี (ย่อให้พอดีกล่อง) — ใช้ในหน้าประกาศ + หน้าแรกตั้งค่าทีวี
 *   · announceStyleLabel = สรุปหน้าตาสั้น ๆ
 *   วาดด้วยชิ้นเดียวกับทีวีจริง (TvAnnounceBar / Ticker + announceSkin) → หน้าตาตรงกันทุกพิกเซล
 *   ตัวเลือกธีม/แอนิเมชัน อยู่ที่ components/tv-dashboard/announce-page.tsx (AnnStyleSection)
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { TV_ANN_ENTER, TV_ANN_LOOP, TV_ANN_SPEED, type TvAnnounceStyle, type TvAnnTheme, type TvLookFlags } from "@/lib/tv-dashboard";
import { TV_THEMES } from "@/lib/tv-themes";
import { TV_ANN_KEYFRAMES } from "@/lib/tv-theme-pal";
import { Ticker, TvLookProvider, tvPalette } from "./screen";
import { TvAnnounceBar, announceSkin } from "./overlays";

/** ปุ่มธีมตามดีไซน์ (TH): ตามธีมจอ · คลีน · มินิมอล · มืด · แฟนตาซี · นีออน · หนัง · วินเทจ · พิกซี่ · แร็กนาร็อก
 *  (ธีม "อวกาศ" / "ธีมแต่งเอง" / "ส้มแบบเดิม" ไม่มีปุ่มในดีไซน์ — ค่าที่บันทึกไว้ยังแสดงผลได้ตามเดิม) */
export const ANN_THEME_CHIPS: [Exclude<TvAnnTheme, "original">, string][] = [
  ["follow", "ตามธีมจอ"], ["classic", "คลีน"], ["minimal", "มินิมอล"], ["digital", "มืด"], ["fantasy", "แฟนตาซี"],
  ["neon", "นีออน"], ["leather", "หนัง"], ["vintage", "วินเทจ"], ["pixie", "พิกซี่"], ["ragnarok", "แร็กนาร็อก"],
];
const SHORT: Partial<Record<string, string>> = Object.fromEntries(ANN_THEME_CHIPS);
/** ชื่อธีมที่ขึ้นจริง ("ตามธีมจอ" = ชื่อธีมของจอ) — ใช้ในหัวตัวอย่าง "ตัวอย่างบนทีวี · ธีม …" */
export function annThemeName(theme: TvAnnTheme | undefined, look: Pick<TvLookFlags, "theme">, original = "ส้มแบบเดิม"): string {
  if (!theme || theme === "original") return original;
  const k: string = theme === "follow" ? look.theme : theme;
  if (k === "custom") return "ธีมแต่งเอง";
  return SHORT[k] ?? (TV_THEMES as Record<string, { label: string } | undefined>)[k]?.label ?? k;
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

/** ตัวอย่างแถบประกาศตามที่จะขึ้นบนทีวี — at = บนหัวจอกลาง / แถบล่างจอ (ตามที่ตั้งในหน้าตาจอ)
 *  replayKey = เปลี่ยนค่าเพื่อเล่นซ้ำจากข้างนอก (ปุ่ม "▶ เล่นซ้ำ" ที่หัวการ์ด) · showReplay=false = ซ่อนปุ่มในกล่อง */
export function TvAnnouncePreview({ text, style, look, at, replayKey = 0, showReplay = true }: { text: string; style: TvAnnounceStyle; look: TvLookFlags; at: "top" | "bottom"; replayKey?: number; showReplay?: boolean }) {
  const [round, setRound] = useState(0);
  const P = tvPalette(look);
  const key = `${round}|${replayKey}|${JSON.stringify(style)}`;
  const replay = showReplay ? () => setRound((r) => r + 1) : undefined;
  if (at === "bottom") {
    return (
      <Scaled h={150} onReplay={replay}>
        <div style={{ position: "absolute", inset: 0, background: P.page }}>
          <TvAnnounceBar key={key} text={text} look={look} style={style} id={`${round}.${replayKey}`} />
        </div>
      </Scaled>
    );
  }
  const k = announceSkin(text, look, style, "top");
  return (
    <Scaled h={84} onReplay={replay}>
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

/** ข้อความสั้นสรุปหน้าตาประกาศ เช่น "นีออน · ซูมเข้า · ข้อความวิ่งปานกลาง" */
export function announceStyleLabel(st: TvAnnounceStyle): string {
  const th = st.theme === "original" ? "ส้มแบบเดิม" : st.theme === "follow" ? "ตามธีมจอ" : st.theme === "custom" ? "ธีมแต่งเอง" : SHORT[st.theme] ?? TV_THEMES[st.theme].label;
  const en = st.enter === "none" ? "ไม่มีท่าขึ้น" : TV_ANN_ENTER.find(([k]) => k === st.enter)?.[1] ?? "";
  const lp = st.loop === "marquee" ? `ข้อความวิ่ง${TV_ANN_SPEED.find(([k]) => k === st.speed)?.[1] ?? ""}` : st.loop === "none" ? "ไม่ขยับระหว่างค้าง" : TV_ANN_LOOP.find(([k]) => k === st.loop)?.[1] ?? "";
  return [th, en, lp].join(" · ");
}
