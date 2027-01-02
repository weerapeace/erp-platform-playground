"use client";

/** 🎬 แท็บ "ตัวหนังสือขยับ": ตัวหนังสือที่ทำไว้ + รูปแบนเนอร์ + ท่าขยับ + เพลง → คลิป 4 วินาที (ทำในเบราว์เซอร์ ไม่ใช้ AI) */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { MusicRow } from "@/app/marketing/promo-video/panels";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { RangeInput } from "@/components/range-input";
import { EmptyState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { loadMusic, loadPromoImage } from "@/lib/promo-video/media";
import { mixAudio } from "@/lib/promo-video/sfx";
import type { PromoMusic } from "@/lib/promo-video/types";
import { r2ImageUrl } from "@/lib/r2-image";
import { MOVES, MOVE_SEC, MOVE_SIZES, moveSounds, type MoveKey, type MoveSize } from "@/lib/studio-lettering-motion";
import { buildMove, linesOf, moveGif, moveJpg, moveVideo, type MoveSrc } from "./move-render";

const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });
const LetteringPicker = dynamic(() => import("../ps-templates/lettering-section").then((m) => m.LetteringPicker), { ssr: false });
const MotionExport = dynamic(() => import("../motion-export").then((m) => m.MotionExport), { ssr: false }) as typeof import("../motion-export").MotionExport;
const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const SIZES = (Object.keys(MOVE_SIZES) as MoveSize[]).map((key) => ({ key, th: MOVE_SIZES[key].th, en: MOVE_SIZES[key].en }));
const BACKS = ["#a5141b", "#f3eadb", "#171029", "#274690", "#ffd95a", "#f6c9d2", "#1a1412", "#ffffff"];
export type MoveArt = { art: MoveSrc["art"]; name: string; back: string };

export function MoveTab({ value, onValue, active, canEdit, onType }: { value: MoveArt | null; onValue: (v: MoveArt) => void; active: boolean; canEdit: boolean; onType: () => void }) {
  const t = useT(), toast = useToast();
  const [move, setMove] = useState<MoveKey>("write"), [size, setSize] = useState<MoveSize>("4x5"), [back, setBack] = useState<string | null>(null);
  const [bg, setBg] = useState<{ img: HTMLImageElement; key: string } | null>(null), [pct, setPct] = useState(100), [y, setY] = useState(0);
  const [music, setMusic] = useState<PromoMusic | null>(null), [sfx, setSfx] = useState({ on: true, volume: 0.5 });
  const [pop, setPop] = useState<"lib" | "art" | "export" | null>(null), [album, setAlbum] = useState<string | null>(null);
  const [playing, setPlaying] = useState(() => typeof window === "undefined" || !window.matchMedia("(prefers-reduced-motion: reduce)").matches), [time, setTime] = useState(0);
  const main = useRef<HTMLCanvasElement>(null), thumbs = useRef<Partial<Record<MoveKey, HTMLCanvasElement | null>>>({}), clock = useRef(0);
  const paint = useRef<(at: number) => void>(() => undefined);
  const src = value && { art: value.art, bg: bg?.img ?? null, back: back ?? value.back, pct, y }, art = value?.art ?? null, color = src?.back;

  // เตรียมตัววาดใหม่เมื่อค่าเปลี่ยน · จอใหญ่ครึ่งขนาด รูปย่อ 4 ท่าเล่นไปพร้อมกัน
  useEffect(() => {
    if (!art || !color) { paint.current = () => undefined; return; }
    const base = { art, bg: bg?.img ?? null, back: color, pct, y }, big = buildMove({ ...base, size, move }, 0.5), small = MOVES.map((m) => ({ key: m.key, r: buildMove({ ...base, size: "1x1", move: m.key, pct: 100, y: 0 }, 0.2) }));
    if (main.current) { main.current.width = big.W; main.current.height = big.H; }
    for (const s of small) { const c = thumbs.current[s.key]; if (c) { c.width = s.r.W; c.height = s.r.H; } }
    paint.current = (at) => { const g = main.current?.getContext("2d"); if (g) big.draw(g, at); for (const s of small) { const k = thumbs.current[s.key]?.getContext("2d"); if (k) s.r.draw(k, at); } };
    paint.current(clock.current);
  }, [art, bg, color, pct, y, size, move]);

  const run = playing && active && !!art && pop !== "export";
  useEffect(() => {
    if (!run) { paint.current(clock.current); return; }
    let id = 0, last = performance.now(), shown = 0;
    const tick = (now: number) => {
      clock.current = (clock.current + Math.min(0.1, (now - last) / 1000)) % MOVE_SEC; last = now; paint.current(clock.current);
      if (now - shown > 90) { shown = now; setTime(clock.current); }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [run]);
  const seek = (v: number) => { clock.current = v; setTime(v); paint.current(v); };
  const mix = useCallback((m: { buffer: AudioBuffer; offset: number; volume: number } | null) => mixAudio(MOVE_SEC, moveSounds(move, art ? linesOf(art).length : 1), m, sfx), [move, art, sfx]);

  const pickArt = async (key: string, name: string) => { const { img } = await loadPromoImage(key, 1600); if (!img) { toast.error(t("โหลดตัวหนังสือไม่สำเร็จ ลองใหม่", "Couldn't load the lettering. Try again")); return; } onValue({ art: img, name, back: value?.back ?? "#a5141b" }); };
  const pickBg = async (key: string) => { const { img } = await loadPromoImage(key, 1600), was = bg; if (!img) { toast.error(t("โหลดรูปไม่สำเร็จ ลองรูปอื่น", "Couldn't load the picture. Try another one")); return; } setBg({ img, key }); if (was) toast.undo(t("เปลี่ยนรูปแล้ว", "Picture changed"), () => setBg(was)); };
  const artPicker = pop === "art" && <LetteringPicker active={null} onClose={() => setPop(null)} onPick={(x) => { setPop(null); void pickArt(x.key, x.label); }} />;

  if (!value || !src) return <>
    <EmptyState icon={<Icon name="movie" />} title={t("เลือกตัวหนังสือที่จะขยับ", "Choose the lettering to animate")} hint={t("ใช้ชุดที่เก็บไว้ หรือพิมพ์คำใหม่แล้วกด \"ทำให้ขยับ\"", "Use a saved set, or type new words and press \"Animate\"")}
      action={{ label: t("เลือกชุดที่เก็บไว้", "Pick a saved set"), onClick: () => setPop("art") }} actions={[{ label: t("พิมพ์คำใหม่", "Type new words"), onClick: onType }]} />
    {artPicker}
  </>;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <div className="order-2 space-y-4 lg:order-1">
        <div className="flex flex-wrap items-center gap-2 text-sm"><span className="min-w-0 truncate font-medium text-slate-800">{value.name}</span><button type="button" className={BTN} onClick={() => setPop("art")}><Icon name="typography" /> {t("เปลี่ยนตัวหนังสือ", "Change lettering")}</button></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={t("ท่าขยับ", "Motion")}>
          {MOVES.map((m) => (
            <button key={m.key} type="button" aria-pressed={move === m.key} onClick={() => { setMove(m.key); seek(0); }} className={`overflow-hidden rounded-xl border text-left ${move === m.key ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200 hover:border-violet-300"}`}>
              <canvas ref={(c) => { thumbs.current[m.key] = c; }} width={216} height={216} className="block w-full" aria-hidden /><span className="block px-2 py-1.5 text-[13px] text-slate-700">{t(m.th, m.en)}</span>
            </button>
          ))}
        </div>
        <div className="space-y-2">
          <h3 className="text-[13px] font-medium text-slate-700">{t("พื้นหลัง", "Background")}</h3>
          <div className="flex flex-wrap items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {bg && <img src={r2ImageUrl(bg.key, 160) ?? ""} alt="" className="h-10 w-10 rounded border border-slate-200 object-cover" />}
            <button type="button" className={BTN} onClick={() => setPop("lib")}><Icon name="library" /> {bg ? t("เปลี่ยนรูป", "Change picture") : t("ใช้รูปแบนเนอร์", "Use a banner picture")}</button>
            {bg && <button type="button" className={BTN} onClick={() => { setBg(null); toast.undo(t("เอารูปออกแล้ว", "Picture removed"), () => setBg(bg)); }}>{t("ใช้สีพื้น", "Use a plain colour")}</button>}
            {!bg && [...new Set([value.back, ...BACKS])].map((c) => <button key={c} type="button" aria-pressed={src.back === c} aria-label={t(`สีพื้น ${c}`, `Background ${c}`)} onClick={() => setBack(c)} className={`h-8 w-8 rounded-full border ${src.back === c ? "border-violet-500 ring-2 ring-violet-500 ring-offset-1" : "border-slate-300"}`} style={{ background: c }} />)}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <RangeInput label={t("ขนาดตัวหนังสือ", "Lettering size")} unit="%" min={40} max={130} defaultValue={100} value={pct} onChange={setPct} />
          <RangeInput label={t("ขึ้น – ลง", "Up – down")} unit="%" min={-45} max={45} defaultValue={0} value={y} onChange={setY} />
        </div>
        <MusicRow music={music} duration={MOVE_SEC} canEdit={canEdit} onChange={setMusic} playing={run} time={time} sfx={sfx} onSfx={setSfx} mix={mix} sfxHint={t("เสียงตามท่าขยับ", "Sounds that match the motion")} />
      </div>
      <div className="order-1 space-y-2 lg:sticky lg:top-3 lg:order-2 lg:self-start">
        <div className="flex justify-center"><Choice use="one" value={size} onChange={setSize} options={SIZES.map((s) => ({ key: s.key, label: `${s.th} ${s.key.replace("x", ":")}`, label_en: `${s.en} ${s.key.replace("x", ":")}` }))} /></div>
        <canvas ref={main} role="img" aria-label={t("ตัวอย่างคลิป", "Clip preview")} className="mx-auto block max-h-[46vh] max-w-full rounded-xl lg:max-h-[66vh]" />
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPlaying((v) => !v)} aria-label={playing ? t("หยุด", "Pause") : t("เล่น", "Play")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"><Icon name={playing ? "player-pause" : "player-play"} /></button>
          <input type="range" min={0} max={MOVE_SEC} step={0.05} value={time} aria-label={t("ตำแหน่งเวลา", "Time")} onChange={(e) => { setPlaying(false); seek(Number(e.target.value)); }} className="min-w-0 flex-1 accent-violet-600" />
          <span className="w-14 text-right text-[12px] tabular-nums text-slate-500">{time.toFixed(1)} / {MOVE_SEC}</span>
        </div>
        <div className="flex justify-center"><button type="button" onClick={() => setPop("export")} className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-violet-700"><Icon name="movie" /> {t("ทำคลิป", "Make the clip")}</button></div>
      </div>
      {artPicker}
      {pop === "lib" && <AssetPicker open typeFilter="image" title={t("เลือกรูปแบนเนอร์", "Pick a banner picture")} favoriteKey="studio-lettering-bg" onClose={() => setPop(null)} onSelect={(a) => { setPop(null); if (a[0]?.r2_key) void pickBg(a[0].r2_key); }} />}
      {pop === "export" && <MotionExport name={value.name} sizes={SIZES} seconds={MOVE_SEC} stillLabel={t("ภาพนิ่ง", "Still picture")} albumId={album} onAlbum={setAlbum} onClose={() => setPop(null)}
        prepare={async (kinds) => {
          let audio: AudioBuffer | null = null;
          if (kinds.includes("video")) {
            const buffer = music ? await loadMusic(music.key).catch(() => { throw new Error(t("โหลดเพลงไม่สำเร็จ ลองใหม่ หรือเอาเพลงออก", "Couldn't load the music. Try again or remove it")); }) : null;
            audio = await mix(buffer && music ? { buffer, offset: music.offset, volume: music.volume } : null);
          }
          return async (s, kind, o) => { const one: MoveSrc = { ...src, size: s, move }; return kind === "video" ? moveVideo(one, audio, o) : kind === "gif" ? { blob: await moveGif(one, o), ext: "gif" } : { blob: await moveJpg(one), ext: "jpg" }; };
        }} />}
    </div>
  );
}
