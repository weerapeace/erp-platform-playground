"use client";

/** 🎬 จอตัวอย่างภาพขยับ: 3:4 กับ 9:16 เล่นพร้อมกัน · แตะกระเป๋า = เลือกช่อง · แถวเพลง/เสียงประกอบใช้ของสตูดิโอวิดีโอ */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { MusicRow } from "@/app/marketing/promo-video/panels";
import { loadPromoImage } from "@/lib/promo-video/media";
import { mixAudio } from "@/lib/promo-video/sfx";
import type { PromoMusic } from "@/lib/promo-video/types";
import { REVEAL_SIZES, revealDuration, revealSounds, revealStill, slotsFor, type RevealSet, type RevealSize } from "@/lib/studio-reveal";
import { buildReveal, loadRevealFonts, type Reveal, type RevealWords } from "./reveal-render";

const SIZES = Object.keys(REVEAL_SIZES) as RevealSize[];
export type Sfx = { on: boolean; volume: number };
/** เสียงของทั้งคลิป — จอตัวอย่างกับไฟล์ที่ส่งออกใช้ตัวเดียวกัน */
export const mixReveal = (set: RevealSet, music: { buffer: AudioBuffer; offset: number; volume: number } | null, sfx: Sfx) => mixAudio(revealDuration(set.hold), revealSounds(set.n), music, sfx);

export function RevealPlayer({ keys, words, set, selected, onSelect, music, sfx, onMusic, onSfx, canEdit, active }: {
  keys: (string | null)[]; words: RevealWords; set: RevealSet; selected: number | null; onSelect: (i: number) => void;
  music: PromoMusic | null; sfx: Sfx; onMusic: (m: PromoMusic | null) => void; onSfx: (v: Sfx) => void; canEdit: boolean; active: boolean;
}) {
  const t = useT();
  const refs = useRef<Partial<Record<RevealSize, HTMLCanvasElement | null>>>({});
  const scenes = useRef<Partial<Record<RevealSize, Reveal>>>({});
  const dur = revealDuration(set.hold);
  // ตั้งค่าเครื่อง "ลดการเคลื่อนไหว" = เปิดมาเป็นภาพนิ่ง กดเล่นเองได้
  const [playing, setPlaying] = useState(() => typeof window === "undefined" || !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [time, setTime] = useState(0);
  const clock = useRef(0);
  const [bad, setBad] = useState(0);

  const paint = useCallback((at: number) => {
    for (const s of SIZES) { const r = scenes.current[s], g = refs.current[s]?.getContext("2d"); if (r && g) r.draw(g, at); }
  }, []);
  const keyStr = keys.slice(0, set.n).join("|");
  useEffect(() => {
    let on = true;
    const tm = setTimeout(async () => {
      const list = keyStr.split("|"), loaded = await Promise.all(list.map((k) => loadPromoImage(k || null, 900)));
      await loadRevealFonts(words);
      if (!on) return;
      setBad(loaded.filter((x, i) => list[i] && !x.img).length);
      for (const s of SIZES) {
        const c = refs.current[s]; if (!c) continue;
        const r = buildReveal(s, 0.5, loaded.map((x) => x.img), words, set);
        if (c.width !== r.W || c.height !== r.H) { c.width = r.W; c.height = r.H; }
        scenes.current[s] = r;
      }
      paint(clock.current);
    }, 120);
    return () => { on = false; clearTimeout(tm); };
  }, [keyStr, words, set, paint]);

  const run = playing && active;
  useEffect(() => {
    if (!run) { paint(clock.current); return; }
    let id = 0, last = performance.now(), shown = 0;
    const tick = (now: number) => {
      clock.current = (clock.current + Math.min(0.1, (now - last) / 1000)) % dur; last = now;
      paint(clock.current);
      if (now - shown > 90) { shown = now; setTime(clock.current); }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [run, dur, paint]);
  const seek = (v: number) => { clock.current = v; setTime(v); paint(v); };
  const mix = useCallback((m: { buffer: AudioBuffer; offset: number; volume: number } | null) => mixReveal(set, m, sfx), [set, sfx]);

  const tap = (s: RevealSize, e: React.MouseEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * 1080, y = ((e.clientY - b.top) / b.height) * REVEAL_SIZES[s].h;
    const i = slotsFor(s, set.n).findIndex(([cx, cy, m]) => Math.abs(x - cx) < m / 2 && Math.abs(y - cy) < m / 2);
    if (i >= 0) onSelect(i);
  };
  const sel = selected !== null && selected < set.n ? selected : null;

  return (
    <div>
      <div className="grid grid-cols-[4fr_3fr] items-start gap-3">
        {SIZES.map((s) => {
          const S = REVEAL_SIZES[s], z = sel === null ? null : slotsFor(s, set.n)[sel];
          return (
            <figure key={s} className="min-w-0">
              <div className="relative">
                <canvas ref={(c) => { refs.current[s] = c; }} onClick={(e) => tap(s, e)} role="img" aria-label={t(`ตัวอย่าง ${S.th}`, `${S.en} preview`)} className="block w-full rounded-lg border border-slate-200 bg-slate-50" style={{ aspectRatio: `${S.w} / ${S.h}` }} />
                {z && !run && <span aria-hidden className="pointer-events-none absolute rounded-lg border-2 border-violet-500" style={{ left: `${((z[0] - z[2] / 2) / S.w) * 100}%`, top: `${((z[1] - z[2] / 2) / S.h) * 100}%`, width: `${(z[2] / S.w) * 100}%`, height: `${(z[2] / S.h) * 100}%` }} />}
              </div>
              <figcaption className="pt-1 text-center text-[12px] text-slate-500">{t(S.th, S.en)} {s.replace("x", ":")}</figcaption>
            </figure>
          );
        })}
      </div>
      {bad > 0 && <p className="mt-1 text-[12px] text-rose-600">{t(`โหลดรูปไม่ได้ ${bad} รูป ลองเปลี่ยนรูปใหม่`, `${bad} photo(s) couldn't load. Try replacing them`)}</p>}
      <div className="mt-2 flex items-center gap-2">
        <button type="button" onClick={() => setPlaying((v) => !v)} aria-label={playing ? t("หยุด", "Pause") : t("เล่น", "Play")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"><Icon name={playing ? "player-pause" : "player-play"} /></button>
        <input type="range" min={0} max={dur} step={0.05} value={Math.min(time, dur)} aria-label={t("ตำแหน่งเวลา", "Time")} onChange={(e) => { setPlaying(false); seek(Number(e.target.value)); }} className="min-w-0 flex-1 accent-violet-600" />
        <span className="w-16 shrink-0 text-right text-[12px] tabular-nums text-slate-500">{time.toFixed(1)} / {dur.toFixed(1)}</span>
        <button type="button" onClick={() => { setPlaying(false); seek(revealStill(set.hold)); }} className="h-9 shrink-0 rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-700 hover:bg-slate-50">{t("ดูภาพเฉลย", "Show the reveal")}</button>
      </div>
      <MusicRow music={music} duration={dur} canEdit={canEdit} onChange={onMusic} playing={run} time={time} sfx={sfx} onSfx={onSfx} mix={mix} sfxHint={t("ติ๊งตอนกระเป๋าแต่ละใบชัดขึ้น", "A ding as each bag comes into focus")} />
    </div>
  );
}
