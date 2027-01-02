"use client";

/** 🎬 จอของฉากหลายชิ้น: เล่นวน · กดชิ้นบนภาพ = เลือก · ลาก = ย้าย · ลากมุม = ย่อขยาย — ตำแหน่งบันทึกตอนปล่อย ระหว่างลากวาดสดไม่ผ่าน React */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { MusicRow } from "@/app/marketing/promo-video/panels";
import { mixAudio } from "@/lib/promo-video/sfx";
import type { PromoMusic } from "@/lib/promo-video/types";
import { liveArt } from "@/lib/studio-opener";
import { SCENE_SIZES, sceneSounds, sceneStill, type SceneDoc, type ScenePiece, type ScenePos, type SceneSize } from "@/lib/studio-scene";
import type { Sfx } from "./reveal-player";
import { buildScene, loadScene, type BadPiece, type LiveScene, type SceneArt } from "./scene-render";

/** เวลาที่กำลังเล่น ใช้ร่วมกันระหว่างจอ แถบเวลา และแถวเพลง (หน้าแก้ทั้งหน้าไม่ต้องวาดใหม่ทุกเฟรม) */
export type Clock = { t: number; playing: boolean; set: (p: Partial<{ t: number; playing: boolean }>, quiet?: boolean) => void; on: (f: () => void) => () => void; snap: () => string };
export function newClock(): Clock {
  const subs = new Set<() => void>(); let s = "";
  const c: Clock = { t: 0, playing: typeof window === "undefined" || !window.matchMedia("(prefers-reduced-motion: reduce)").matches, snap: () => s, on: (f) => { subs.add(f); return () => { subs.delete(f); }; },
    set: (p, quiet) => { Object.assign(c, p); if (quiet) return; s = `${c.playing}|${c.t.toFixed(2)}`; subs.forEach((f) => f()); } };
  s = `${c.playing}|0.00`; return c;
}
const useClock = (c: Clock) => useSyncExternalStore(c.on, c.snap, c.snap);

export const mixScene = (doc: SceneDoc, music: { buffer: AudioBuffer; offset: number; volume: number } | null, sfx: Sfx) => mixAudio(doc.seconds, sceneSounds(doc), music, sfx);

export function SceneStage({ doc, size, sel, onSel, onMove, canEdit, active, clock, onBad }: {
  doc: SceneDoc; size: SceneSize; sel: string | null; onSel: (id: string | null) => void; onMove: (id: string, p: ScenePos) => void; canEdit: boolean; active: boolean; clock: Clock; /** ชิ้นที่โหลดรูปไม่ได้ */ onBad: (l: BadPiece[]) => void;
}) {
  const t = useT(), S = SCENE_SIZES[size];
  const view = useRef<HTMLCanvasElement>(null), frame = useRef<HTMLSpanElement>(null), scene = useRef<LiveScene | null>(null), art = useRef<SceneArt>(new Map());
  const live = useRef<{ id: string; at: ScenePos } | null>(null), drag = useRef<{ p: ScenePiece; from: ScenePos; x: number; y: number; c: { x: number; y: number } | null; moved: boolean } | null>(null);
  const now = useRef({ doc, sel, size, canEdit }); now.current = { doc, sel, size, canEdit };
  const [ready, setReady] = useState(false);

  const paint = useCallback(() => {
    const g = view.current?.getContext("2d"), s = scene.current; if (!g || !s) return;
    const { doc: d, sel: id, size: z } = now.current; s.draw(g, clock.t, d, live.current);
    const box = frame.current, p = d.pieces.find((x) => x.id === id); if (!box) return;
    const q = p && !p.hide ? s.where(p, live.current?.id === p.id ? live.current.at : p.at[z], clock.t, d.seconds) : null;
    if (!q || q.alpha <= 0) { box.style.display = "none"; return; }
    // จุดแขวน (โคม) อยู่เหนือชิ้น → กลางชิ้นเหวี่ยงตามการแกว่ง
    const pv = q.pivot ?? 0, cx = q.x + Math.sin(q.rot) * pv, cy = q.y + pv - Math.cos(q.rot) * pv, { w, h } = SCENE_SIZES[z];
    Object.assign(box.style, { display: "block", left: `${(cx / w) * 100}%`, top: `${(cy / h) * 100}%`, width: `${(q.w / w) * 100}%`, height: `${(q.h / h) * 100}%`, transform: `translate(-50%,-50%) rotate(${q.rot}rad)` });
  }, [clock]);

  // รูป/ฟอนต์ใหม่เท่านั้นที่ต้องเตรียมฉากใหม่ · ย้าย ย่อ เปลี่ยนท่า = วาดจากของเดิม
  const need = [...(doc.clouds ? liveArt(doc.opener) : []), ...doc.pieces].map((p) => ("kind" in p && p.kind === "text" ? (p.text?.trim() ? `${p.font}:${p.text}` : "") : p.key)).join("\n");
  useEffect(() => {
    let on = true;
    const go = async () => {
      const r = await loadScene(now.current.doc, 900, art.current); if (!on) return;
      art.current = r.art; onBad(r.bad); scene.current = buildScene(size, 2 / 3, r.art);
      const c = view.current; if (c && (c.width !== scene.current.W || c.height !== scene.current.H)) { c.width = scene.current.W; c.height = scene.current.H; }
      setReady(true); paint();
    };
    const tm = setTimeout(() => void go(), art.current.size ? 150 : 0);
    return () => { on = false; clearTimeout(tm); };
  }, [need, size]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(paint, [doc, sel, paint]);
  useEffect(() => clock.on(paint), [clock, paint]);
  useEffect(() => {
    if (!active) return;
    let id = 0, last = performance.now(), told = 0;
    const tick = (n: number) => {
      if (clock.playing && !drag.current) { clock.set({ t: (clock.t + Math.min(0.1, (n - last) / 1000)) % now.current.doc.seconds }, true); if (n - told > 90) { told = n; clock.set({}); } else paint(); }
      last = n; id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active, clock, paint]);

  const at = (e: React.PointerEvent) => { const b = view.current!.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * S.w, y: ((e.clientY - b.top) / b.height) * S.h }; };
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = scene.current; if (!s || e.button > 0) return;
    const m = at(e), corner = (e.target as HTMLElement).dataset.corner !== undefined; let hit: ScenePiece | undefined;
    if (corner) hit = doc.pieces.find((p) => p.id === sel);
    else for (let i = doc.pieces.length - 1; i >= 0 && !hit; i--) {
      const p = doc.pieces[i]; if (p.hide) continue;
      const q = s.where(p, p.at[size], clock.t, doc.seconds); if (!q || q.alpha <= 0) continue;
      // นิ้วกดชิ้นเล็กได้: กรอบอย่างน้อย 60 หน่วย
      const pv = q.pivot ?? 0, dx = m.x - (q.x + Math.sin(q.rot) * pv), dy = m.y - (q.y + pv - Math.cos(q.rot) * pv), c = Math.cos(-q.rot), n = Math.sin(-q.rot);
      if (Math.abs(dx * c - dy * n) < Math.max(30, q.w * 0.46) && Math.abs(dx * n + dy * c) < Math.max(30, q.h * 0.46)) hit = p;
    }
    onSel(hit?.id ?? null); if (!hit || !canEdit) return;
    const q = s.where(hit, hit.at[size], clock.t, doc.seconds), pv = q?.pivot ?? 0;
    drag.current = { p: hit, from: hit.at[size], x: m.x, y: m.y, c: corner && q ? { x: q.x + Math.sin(q.rot) * pv, y: q.y + pv - Math.cos(q.rot) * pv } : null, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return; const m = at(e);
    if (!d.moved && Math.hypot(m.x - d.x, m.y - d.y) < 6) return; d.moved = true;
    live.current = { id: d.p.id, at: d.c ? { ...d.from, w: Math.max(30, Math.min(2200, (d.from.w * Math.hypot(m.x - d.c.x, m.y - d.c.y)) / Math.max(1, Math.hypot(d.x - d.c.x, d.y - d.c.y)))) } : { ...d.from, x: d.from.x + m.x - d.x, y: d.from.y + m.y - d.y } };
    paint();
  };
  const up = () => { const l = live.current; drag.current = null; live.current = null; if (l) onMove(l.id, l.at); };
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-slate-100 p-2" style={{ containerType: "size" }}>
      <div className="relative select-none overflow-hidden rounded-lg" style={{ width: `min(100cqw, calc(100cqh * ${S.w / S.h}))`, aspectRatio: `${S.w} / ${S.h}`, touchAction: "none", cursor: canEdit ? "grab" : "default" }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; live.current = null; paint(); }}>
        <canvas ref={view} role="img" aria-label={t(`ตัวอย่าง ${S.th}`, `${S.en} preview`)} className="block h-full w-full bg-[#7c0d12]" />
        <span ref={frame} className="pointer-events-none absolute border-2 border-violet-500 shadow-[0_0_0_1px_#fff]" style={{ display: "none" }}>
          {canEdit && <span data-corner aria-hidden className="pointer-events-auto absolute -bottom-2.5 -right-2.5 h-5 w-5 cursor-nwse-resize rounded-full border-2 border-violet-600 bg-white" />}
        </span>
        {!ready && <span className="absolute inset-0 flex items-center justify-center text-[13px] text-white/90">{t("กำลังเตรียมฉาก…", "Preparing the scene…")}</span>}
      </div>
    </div>
  );
}

export function PlayBar({ clock, doc }: { clock: Clock; doc: SceneDoc }) {
  const t = useT(); useClock(clock);
  return (
    <div className="flex items-center gap-2 border-t border-slate-200 bg-white px-3 py-2">
      <button type="button" onClick={() => clock.set({ playing: !clock.playing })} aria-label={clock.playing ? t("หยุด", "Pause") : t("เล่น", "Play")} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"><Icon name={clock.playing ? "player-pause" : "player-play"} /></button>
      <input type="range" min={0} max={doc.seconds} step={0.05} value={Math.min(clock.t, doc.seconds)} aria-label={t("ตำแหน่งเวลา", "Time")} onChange={(e) => clock.set({ playing: false, t: Number(e.target.value) })} className="min-w-0 flex-1 accent-violet-600" />
      <span className="w-16 shrink-0 text-right text-[12px] tabular-nums text-slate-500">{clock.t.toFixed(1)} / {doc.seconds.toFixed(1)}</span>
      <button type="button" onClick={() => clock.set({ playing: false, t: sceneStill(doc) })} className="h-9 shrink-0 rounded-lg border border-slate-300 bg-white px-2 text-[13px] text-slate-700 hover:bg-slate-50">{t("ดูตอนครบทุกชิ้น", "Show the full scene")}</button>
    </div>
  );
}

export function SoundRow({ clock, doc, music, sfx, onMusic, onSfx, canEdit, active }: { clock: Clock; doc: SceneDoc; music: PromoMusic | null; sfx: Sfx; onMusic: (m: PromoMusic | null) => void; onSfx: (v: Sfx) => void; canEdit: boolean; active: boolean }) {
  const t = useT(); useClock(clock);
  const mix = useCallback((m: { buffer: AudioBuffer; offset: number; volume: number } | null) => mixScene(doc, m, sfx), [doc, sfx]);
  return <MusicRow music={music} duration={doc.seconds} canEdit={canEdit} onChange={onMusic} playing={clock.playing && active} time={clock.t} sfx={sfx} onSfx={onSfx} mix={mix} sfxHint={t("เปิดฉาก แพะขึ้น ปีเด้ง", "The opener, the goat rising, the year popping in")} />;
}
