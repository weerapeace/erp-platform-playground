"use client";
/**
 * 🎬 แท็บ "ขั้นตอนทำ": เครื่องเล่น (ทั้งใบ + ซูมท่ามือ) และรายการขั้นที่ช่างแก้ได้
 *   useStepPlay = นาฬิกากลางของสองจอ · StepStage = จอซูม + ปุ่มเล่น · StepList = ลำดับ ชื่อ ท่า โน้ต เวลา ซ่อน เพิ่ม พิมพ์ วิดีโอ
 *   สูตรขั้น lib/bag-reverse-steps · ฉากซูม ./step-scene · พิมพ์/วิดีโอ ./step-output
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { DragHandle, useDragReorder } from "@/components/sortable-list";
import { useToast } from "@/components/toast";
import { loadThree } from "@/lib/three-loader";
import type { ReverseState } from "@/lib/bag-reverse";
import type { PocketModel } from "@/lib/bag-reverse-pockets";
import { MAX_OPS, MAX_OWN, OPS, OP_KEYS, addStep, buildAt, editStep, hideStep, moveStep, removeStep, stepsFor, stepsTouched, type BagStep, type Op } from "@/lib/bag-reverse-steps";
import type { BagScene } from "./scene";
import { createStepScene, type StepScene, type StepSpec } from "./step-scene";
import { durOf, printSteps, recordSteps, specFor, videoMime } from "./step-output";
import type { Change } from "./panels";

const BTN = "inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border px-2.5 py-1 text-xs disabled:opacity-40", idle = "border-slate-200 bg-white text-slate-700 hover:bg-slate-50", picked = "border-blue-300 bg-blue-50 font-medium text-blue-800";
const SPEEDS = [0.5, 1, 2] as const;

export type StepPlay = ReturnType<typeof useStepPlay>;
export function useStepPlay({ m, S, active, bag }: { m: PocketModel; S: ReverseState; active: boolean; bag: RefObject<BagScene | null> }) {
  const steps = useMemo(() => { void S; return stepsFor(m); }, [m, S]), [key, setKey] = useState("cut"), [op, setOp] = useState(0), [playing, setPlaying] = useState(false), [speed, setSpeed] = useState<number>(1), [loop, setLoop] = useState(false), [busy, setBusy] = useState(false);
  const found = steps.findIndex((s) => s.key === key), i = Math.max(0, found), step = steps[i], canvas = useRef<HTMLCanvasElement>(null), close = useRef<StepScene | null>(null), bar = useRef<HTMLInputElement>(null), t = useRef(0);
  const live = useRef({ steps, i, op, speed, loop, S, m }); live.current = { steps, i, op: Math.min(op, (step?.ops.length ?? 1) - 1), speed, loop, S, m };
  const total = useCallback((s: BagStep) => s.ops.reduce((a, o) => a + durOf(o), 0), []);
  const paint = useCallback((slow = false) => {
    const q = live.current, s = q.steps[q.i]; if (!s) return; close.current?.show(specFor(q.m, q.S, s), q.op, t.current); if (!slow) bag.current?.build(buildAt(q.m, q.steps, q.i, q.op, t.current));
    if (bar.current) { const done = s.ops.slice(0, q.op).reduce((a, o) => a + durOf(o), 0) + durOf(s.ops[q.op]) * t.current; bar.current.value = String(Math.round((done / total(s)) * 1000)); }
  }, [bag, total]);
  const go = useCallback((n: number, o = 0, at = 0) => { const q = live.current, k = Math.min(q.steps.length - 1, Math.max(0, n)), s = q.steps[k]; if (!s) return; t.current = at; q.i = k; q.op = Math.min(o, s.ops.length - 1); setKey(s.key); setOp(q.op); paint(); }, [paint]);
  /** เลื่อนแถบเวลาในขั้นนี้ 0–1 */
  const seek = useCallback((f: number) => { const q = live.current, s = q.steps[q.i]; if (!s) return; let left = f * total(s), o = 0; while (o < s.ops.length - 1 && left > durOf(s.ops[o])) left -= durOf(s.ops[o++]); go(q.i, o, Math.min(1, left / durOf(s.ops[o]))); }, [go, total]);
  useEffect(() => { if (!active) { setPlaying(false); bag.current?.build(null); } }, [active, bag]);
  useEffect(() => { if (active && !busy) paint(); }, [active, busy, paint, S, i, op]);
  useEffect(() => {
    if (!active || !playing || busy) return; let raf = 0, before = performance.now(), n = 0, rest = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - before) / 1000), q = live.current, s = q.steps[q.i]; before = now; raf = requestAnimationFrame(tick); if (!s) return;
      if (rest > 0) { rest -= dt; if (rest > 0) return; if (q.loop) go(q.i); else if (q.i < q.steps.length - 1) go(q.i + 1); else setPlaying(false); return; }
      t.current += (dt * q.speed) / durOf(s.ops[q.op]); if (t.current >= 1) { if (q.op < s.ops.length - 1) go(q.i, q.op + 1); else { t.current = 1; paint(); rest = 0.6; } return; } paint(n++ % 2 > 0);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [active, playing, busy, go, paint]);
  const toggle = useCallback(() => { const q = live.current; if (!playing && q.i === q.steps.length - 1 && t.current >= 1) go(0); setPlaying((v) => !v); }, [go, playing]);
  return { steps, step, i, op: live.current.op, playing, setPlaying, toggle, speed, setSpeed, loop, setLoop, go, seek, paint, canvas, close, bar, busy, setBusy, bag };
}

/* ── ภาพตัวอย่างของแต่ละท่า (ถ่ายครั้งเดียวต่อการเปิดหน้า) ── */
const thumbs = new Map<Op, string>();
function shootThumbs(sc: StepScene, m: PocketModel, S: ReverseState, tell: () => void) {
  if (thumbs.size) return () => undefined; let dead = false;
  const base = m.seams()[0], seam = (type: NonNullable<StepSpec["seam"]>["type"], colors: NonNullable<StepSpec["seam"]>["colors"], key = "x", alt?: string) => ({ ...base, type, colors, key, alt }), out = m.piece("F").cut, col = { out: "#a8643a", lin: "#e7cf9d", zip: "#50607a", hard: "#2b2a28", tape: "#b42335" }, skin = { tex: "" as const, gloss: 20, grain: 100 };
  const sets: { ops: Op[]; seam?: StepSpec["seam"] }[] = [{ ops: ["mark"] }, { ops: ["cut"] }, { ops: ["skive"], seam: seam("turn", ["out"]) }, { ops: ["lay", "clip", "sew", "notch"], seam: seam("turn", ["out", "out"]) }, { ops: ["lay", "sew", "open"], seam: seam("top", ["out", "zip"]) }, { ops: ["glue", "fold", "press", "iron", "edge"], seam: seam("hem", ["out"]) }, { ops: ["foam", "half"], seam: seam("fold", ["out"], "handle") }, { ops: ["lay", "sew", "trim", "paint"], seam: seam("paint", ["out", "out"]) }, { ops: ["lay", "sew", "bind"], seam: seam("bind", ["out", "out"]) }, { ops: ["slit", "back", "under", "frame"], seam: seam("win", ["out", "zip"]) }, { ops: ["punch", "set"], seam: seam("set", ["hard", "out"]) }, { ops: ["turn"] }, { ops: ["check"] },
    { ops: ["lay", "sew", "spread"], seam: seam("top", ["out", "out"]) }, { ops: ["lay", "zig"], seam: seam("lap", ["out", "out"], "x", "butt") }, { ops: ["pipe"], seam: seam("turn", ["out", "out"]) }, { ops: ["lay", "hand"], seam: seam("paint", ["out", "out"]) }, { ops: ["burn", "thread", "cross"], seam: seam("lap", ["out"], "handle", "bought") }, { ops: ["roll"], seam: seam("paint", ["out"], "handle", "roll") }, { ops: ["hook", "stuff"], seam: seam("turn", ["out"], "handle", "turnfoam") }, { ops: ["rub"], seam: seam("paint", ["out"], "handle", "raw") }];
  const jobs = sets.flatMap((s, n) => s.ops.map((o, i) => ({ s, n, o, i }))), run = () => { if (dead) return; for (let k = 0; k < 3 && jobs.length; k++) { const j = jobs.shift()!; if (thumbs.has(j.o)) { k--; continue; } thumbs.set(j.o, sc.shot({ key: `thumb${j.n}`, ops: j.s.ops, seam: j.s.seam, outline: out, col, skin, leather: true }, j.i, j.o === "check" ? 0.5 : 0.62, 168, 116)); } tell(); if (jobs.length) setTimeout(run, 30); };
  void S; setTimeout(run, 60); return () => { dead = true; if (jobs.length) thumbs.clear(); };
}

export function StepStage({ p, m, S, className = "" }: { p: StepPlay; m: PocketModel; S: ReverseState; className?: string }) {
  const t = useT(), [err, setErr] = useState(false), [ready, setReady] = useState(false), [boot, setBoot] = useState(0), box = useRef<HTMLDivElement>(null), now = useRef({ p, m, S }); now.current = { p, m, S }; const [, bump] = useState(0);
  useEffect(() => {
    let off = false, sc: StepScene | null = null, stop: () => void = () => undefined; const ro = new ResizeObserver(() => { if (!now.current.p.busy) now.current.p.paint(true); }); setErr(false); setReady(false);
    loadThree().then((T) => { const c = now.current.p.canvas.current; if (off || !c || !box.current) return; sc = createStepScene(T, c, () => now.current.p.paint(true)); now.current.p.close.current = sc; ro.observe(box.current); now.current.p.paint(); setReady(true); stop = shootThumbs(sc, now.current.m, now.current.S, () => { bump((n) => n + 1); now.current.p.paint(true); heardThumbs.forEach((f) => f()); }); }).catch(() => { if (!off) setErr(true); });
    return () => { off = true; stop(); ro.disconnect(); now.current.p.close.current = null; sc?.dispose(); };
  }, [boot]);
  const s = p.step, o = s ? OPS[s.ops[p.op]] : null; if (!s || !o) return null;
  return (
    <div data-step-stage className={`flex min-h-0 flex-col ${className}`}>
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden bg-slate-100">
        <canvas key={boot} ref={p.canvas} className="absolute inset-0 h-full w-full" aria-label={t(`ภาพซูมท่า ${o.name[0]}`, `Close-up: ${o.name[1]}`)} />
        {err ? <div className="absolute inset-0 grid place-items-center"><button type="button" onClick={() => setBoot((n) => n + 1)} className={`${BTN} ${idle}`}>{t("เปิดภาพไม่สำเร็จ ลองใหม่", "Could not open. Try again")}</button></div> : !ready && <p className="absolute inset-0 grid place-items-center text-sm text-slate-500">{t("กำลังเตรียมภาพท่ามือ…", "Preparing the close-up…")}</p>}
      </div>
      <div className="space-y-2 border-t border-slate-100 p-3">
        <div className="flex items-start gap-2"><span className="grid h-6 min-w-6 place-items-center rounded-full bg-[#b42335] px-1 text-xs font-medium text-white">{p.i + 1}</span><div className="min-w-0 flex-1"><h2 data-step-title className="text-sm font-semibold leading-6 text-slate-800">{t(...s.title)}</h2><p aria-live="polite" className="text-xs text-slate-600"><b className="font-medium text-slate-800">{t(...o.name)}</b> {t(...o.how)}</p><p className="text-xs text-slate-500">{t("ใช้", "Use")} {t(...o.tool)}</p></div></div>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t("ท่าในขั้นนี้", "Actions in this step")}>{s.ops.map((k, i) => <button key={`${k}${i}`} type="button" aria-pressed={i === p.op} onClick={() => { p.go(p.i, i); p.setPlaying(true); }} className={`h-7 rounded-md border px-2 text-xs ${i === p.op ? picked : idle}`}>{i + 1}. {t(...OPS[k].name)}</button>)}</div>
        <input ref={p.bar} type="range" min={0} max={1000} defaultValue={0} aria-label={t("เลื่อนดูในขั้นนี้", "Scrub this step")} onPointerDown={() => p.setPlaying(false)} onChange={(e) => p.seek(Number(e.target.value) / 1000)} className="w-full accent-blue-600" />
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => p.go(p.i - 1)} disabled={!p.i} className={`${BTN} ${idle}`}><Icon value="i:chevron-left" />{t("ก่อนหน้า", "Back")}</button>
          <button type="button" data-step-play onClick={p.toggle} className={`${BTN} min-w-20 border-blue-600 bg-blue-600 text-white hover:bg-blue-700`}><Icon value={p.playing ? "i:player-pause" : "i:player-play"} />{p.playing ? t("หยุด", "Pause") : t("เล่น", "Play")}</button>
          <button type="button" onClick={() => p.go(p.i + 1)} disabled={p.i >= p.steps.length - 1} className={`${BTN} ${idle}`}>{t("ถัดไป", "Next")}<Icon value="i:chevron-right" /></button>
          <button type="button" aria-pressed={p.loop} onClick={() => p.setLoop(!p.loop)} className={`${BTN} ${p.loop ? picked : idle}`}><Icon value="i:repeat" />{t("วนขั้นนี้", "Loop step")}</button>
          <div className="ml-auto inline-flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label={t("ความเร็ว", "Speed")}>{SPEEDS.map((v) => <button key={v} type="button" aria-pressed={p.speed === v} onClick={() => p.setSpeed(v)} className={`h-7 rounded-md px-2 text-xs tabular-nums ${p.speed === v ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{v}×</button>)}</div>
        </div>
      </div>
    </div>
  );
}
/** ท่าที่เป็นตัวแทนของขั้น */
const mainOp = (a: Op[]): Op => (["paint", "bind", "open", "frame", "set", "cut", "turn", "edge", "sew"] as Op[]).find((o) => a.includes(o)) ?? a[a.length - 1];
const heardThumbs = new Set<() => void>();
function OpPic({ op, className = "h-9 w-13" }: { op: Op; className?: string }) {
  const src = thumbs.get(op);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className={`${className} shrink-0 rounded border border-slate-200 object-cover`} /> : <span className={`${className} shrink-0 rounded bg-slate-100`} />;
}

export function StepList({ p, m, S, canEdit, change, undo, onSeam, name }: { p: StepPlay; m: PocketModel; S: ReverseState; canEdit: boolean; change: Change; undo: () => void; onSeam: (k: string) => void; name: string }) {
  const t = useT(), { lang } = useLang(), toast = useToast(), all = useMemo(() => { void S; return stepsFor(m, true); }, [m, S]), [edit, setEdit] = useState<string | null>(null), [adding, setAdding] = useState(false), [every, setEvery] = useState(true), [rec, setRec] = useState<number | null>(null), [printing, setPrinting] = useState(false), stop = useRef<AbortController | null>(null), [, bump] = useState(0);
  useEffect(() => { const f = () => bump((n) => n + 1); heardThumbs.add(f); return () => { heardThumbs.delete(f); stop.current?.abort(); }; }, []);
  const { rowProps, handleProps, rowCls } = useDragReorder((a, b) => change((x) => moveStep(x, m, a, b))), total = p.steps.reduce((a, s) => a + (s.min ?? 0), 0), pick = (l: readonly [string, string]) => (lang === "th" ? l[0] : l[1]);
  const open = (k: string) => { const i = p.steps.findIndex((s) => s.key === k); if (i >= 0) { p.go(i); p.setPlaying(true); } };
  const fresh = useRef<string | null>(null); useEffect(() => { if (fresh.current && p.steps.some((s) => s.key === fresh.current)) { open(fresh.current); fresh.current = null; } });
  const pack = () => (p.bag.current && p.close.current && p.canvas.current ? { m, S, steps: p.steps, bag: p.bag.current, close: p.close.current, pick, en: lang !== "th" } : null);
  const print = async () => { const k = pack(); if (!k) return; p.setPlaying(false); p.setBusy(true); setPrinting(true); try { if (!(await printSteps({ ...k, title: `${t("ขั้นตอนการทำ", "How to make")} ${name}`.trim(), every }))) toast.error(t("เบราว์เซอร์กันหน้าต่างพิมพ์ไว้ อนุญาตป๊อปอัปแล้วลองใหม่", "The browser blocked the print window. Allow pop-ups and try again")); } catch (e) { toast.error(t("เตรียมใบขั้นตอนไม่สำเร็จ", "Could not prepare the sheet"), { details: e }); } finally { setPrinting(false); p.setBusy(false); } };
  const video = async () => {
    const k = pack(), c = p.canvas.current; if (!k || !c) return; if (!videoMime()) { toast.error(t("เบราว์เซอร์นี้อัดวิดีโอไม่ได้ ลองใช้ Chrome", "This browser cannot record video. Try Chrome")); return; }
    p.setPlaying(false); p.setBusy(true); setRec(0); stop.current = new AbortController();
    try { const b = await recordSteps({ ...k, canvas: c, speed: 1.6, stop: stop.current.signal, onProgress: setRec }); if (b) { const a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = `${name || "bag"}-steps.${b.type.includes("mp4") ? "mp4" : "webm"}`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 20000); toast.success(t("บันทึกวิดีโอลงเครื่องแล้ว", "Video saved to this device")); } }
    catch (e) { toast.error(t("อัดวิดีโอไม่สำเร็จ", "Could not record the video"), { details: e }); } finally { setRec(null); p.setBusy(false); stop.current = null; }
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-600">{t(`${p.steps.length} ขั้น เรียงให้จากแบบที่ตั้งไว้ กดขั้นไหนก็เล่นขั้นนั้น`, `${p.steps.length} steps built from your bag. Click one to play it`)}{total > 0 && ` · ${t(`รวม ${Math.round(total * 10) / 10} นาที`, `${Math.round(total * 10) / 10} min in all`)}`}</p>
      <ol className="space-y-1">{all.map((s, i) => { const on = p.step?.key === s.key && !s.hidden, no = p.steps.findIndex((q) => q.key === s.key) + 1; return (
        <li key={s.key} {...(canEdit ? rowProps(i) : {})} className={canEdit ? rowCls(i) : ""}>
          <div className={`flex items-center gap-1.5 rounded-lg border p-1 ${on ? picked : "border-slate-200 bg-white"} ${s.hidden ? "opacity-55" : ""}`}>
            {canEdit && <DragHandle {...handleProps(i)} />}
            <button type="button" data-step={s.key} aria-pressed={on} disabled={s.hidden} onClick={() => { open(s.key); if (window.innerWidth < 700) document.querySelector("[data-bag-reverse]")?.scrollIntoView({ block: "start" }); }} className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-left text-xs text-slate-800"><OpPic op={mainOp(s.ops)} className="h-9 w-12" /><span className="w-4 text-center tabular-nums text-slate-500">{s.hidden ? "–" : no}</span><span className="min-w-0 flex-1">{t(...s.title)}{s.note && <span className="block truncate text-amber-700">{s.note}</span>}</span>{s.min != null && <span className="tabular-nums text-slate-500">{s.min} {t("น.", "m")}</span>}</button>
            {canEdit && (s.hidden ? <button type="button" onClick={() => change((x) => hideStep(x, s.key, false))} className={`${BTN} ${idle}`}>{t("เอากลับ", "Restore")}</button> : <button type="button" aria-expanded={edit === s.key} onClick={() => { setEdit(edit === s.key ? null : s.key); open(s.key); p.setPlaying(false); }} aria-label={t(`แก้ขั้น ${s.title[0]}`, `Edit ${s.title[1]}`)} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><Icon value="i:pencil" /></button>)}
          </div>
          {edit === s.key && canEdit && !s.hidden && <StepEditor key={s.key} s={s} p={p} change={change} onSeam={onSeam} onHide={() => { setEdit(null); change((x) => (s.kind === "own" ? removeStep(x, s.key) : hideStep(x, s.key, true))); toast.undo(s.kind === "own" ? t("ลบขั้นแล้ว", "Step deleted") : t("ซ่อนขั้นแล้ว", "Step hidden"), undo); }} />}
        </li>); })}</ol>
      {canEdit && <div className="flex flex-wrap gap-1.5">
        <button type="button" data-add-step disabled={S.st.c.length >= MAX_OWN} aria-expanded={adding} onClick={() => setAdding(!adding)} className={`${BTN} ${adding ? picked : idle}`}><Icon value="i:plus" />{t("เพิ่มขั้นเอง", "Add a step")}</button>
        {stepsTouched(S) && <button type="button" onClick={() => { change((x) => { x.st = { o: [], x: [], e: {}, c: [] }; }); toast.undo(t("กลับเป็นขั้นที่ระบบเรียงให้แล้ว", "Back to the suggested steps"), undo); }} className={`${BTN} ${idle}`}>{t("ใช้ที่ระบบเรียงให้", "Use suggested steps")}</button>}
      </div>}
      {adding && canEdit && <div className="space-y-2 rounded-lg border border-slate-200 p-2.5"><p className="text-xs text-slate-600">{t("เลือกท่าหลัก ขั้นใหม่จะต่อจากขั้นที่กำลังดู", "Pick the main action. It goes after the step you are viewing")}</p><OpGrid onPick={(o) => { let k: string | null = null; change((x) => { k = addStep(x, m, OPS[o].name[lang === "th" ? 0 : 1], [o], p.step?.key ?? null); }); setAdding(false); if (k) { setEdit(k); fresh.current = k; } }} /></div>}
      <div className="space-y-2 border-t border-slate-200 pt-3">
        <h3 className="text-xs font-semibold text-slate-800">{t("เอาไปให้ช่างดู", "Share with the workshop")}</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" data-print-steps disabled={printing || rec != null} onClick={() => void print()} className={`${BTN} ${idle}`}><Icon value="i:printer" />{printing ? t("กำลังเตรียม…", "Preparing…") : t("พิมพ์ใบขั้นตอน", "Print steps")}</button>
          {rec == null ? <button type="button" data-video-steps disabled={printing} onClick={() => void video()} className={`${BTN} ${idle}`}><Icon value="i:movie" />{t("บันทึกวิดีโอ", "Save video")}</button> : <button type="button" onClick={() => stop.current?.abort()} className={`${BTN} border-red-300 bg-red-50 text-red-700`}>{t("ยกเลิก", "Cancel")} {Math.round(rec * 100)}%</button>}
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} className="h-4 w-4 accent-blue-600" />{t("ใบพิมพ์มีภาพทุกท่า", "Print every action")}</label>
        </div>
        {rec != null && <p role="status" className="text-xs text-slate-600">{t("กำลังอัด เปิดหน้านี้ค้างไว้จนเสร็จ", "Recording. Keep this page in front until it finishes")}</p>}
      </div>
    </div>
  );
}
function OpGrid({ onPick }: { onPick: (o: Op) => void }) {
  const t = useT(); return <div className="grid grid-cols-3 gap-1.5">{OP_KEYS.map((o) => <button key={o} type="button" data-op={o} onClick={() => onPick(o)} className="space-y-1 rounded-lg border border-slate-200 bg-white p-1 text-center text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50"><OpPic op={o} className="block aspect-[1.45] w-full" /><span className="block leading-tight">{t(...OPS[o].name)}</span></button>)}</div>;
}
function StepEditor({ s, p, change, onHide, onSeam }: { s: BagStep; p: StepPlay; change: Change; onHide: () => void; onSeam: (k: string) => void }) {
  const t = useT(), [title, setTitle] = useState(s.title[0]), [note, setNote] = useState(s.note), [min, setMin] = useState(s.min == null ? "" : String(s.min)), [more, setMore] = useState(false), ops = (a: Op[]) => change((x) => editStep(x, s.key, { ops: a }));
  useEffect(() => { setTitle(t(...s.title)); setNote(s.note); setMin(s.min == null ? "" : String(s.min)); }, [s.title, s.note, s.min, t]);
  return (
    <div className="mt-1 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
      <label className="block space-y-1">{t("ชื่อขั้น", "Step name")}<input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} onBlur={() => { const v = title.trim(); if (v !== t(...s.title)) change((x) => editStep(x, s.key, { t: v })); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2" /></label>
      <div className="space-y-1.5"><p>{t("ท่าในขั้นนี้ ตามลำดับ", "Actions, in order")}</p>
        <ul className="space-y-1">{s.ops.map((o, i) => <li key={`${o}${i}`} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white p-1"><OpPic op={o} className="h-8 w-11" /><button type="button" onClick={() => { p.go(p.i, i); p.setPlaying(true); }} className="min-w-0 flex-1 text-left">{t(...OPS[o].name)}</button>
          <button type="button" disabled={!i} aria-label={t("เลื่อนขึ้น", "Move up")} onClick={() => { const a = [...s.ops]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; ops(a); }} className="grid h-8 w-8 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon value="i:arrow-up" /></button>
          <button type="button" disabled={s.ops.length < 2} aria-label={t("เอาท่านี้ออก", "Remove action")} onClick={() => ops(s.ops.filter((_, k) => k !== i))} className="grid h-8 w-8 place-items-center rounded text-slate-500 hover:bg-slate-100 disabled:opacity-30"><Icon value="i:x" /></button></li>)}</ul>
        <button type="button" disabled={s.ops.length >= MAX_OPS} aria-expanded={more} onClick={() => setMore(!more)} className={`${BTN} ${more ? picked : idle}`}><Icon value="i:plus" />{t("เพิ่มท่า", "Add action")}</button>{more && <OpGrid onPick={(o) => { setMore(false); ops([...s.ops, o]); }} />}
      </div>
      <label className="block space-y-1">{t("โน้ตถึงช่าง", "Note for the workshop")}<textarea value={note} rows={2} maxLength={400} onChange={(e) => setNote(e.target.value)} onBlur={() => { if (note.trim() !== s.note) change((x) => editStep(x, s.key, { n: note.trim() })); }} className="w-full rounded-md border border-slate-200 bg-white p-2" /></label>
      <label className="flex items-center gap-2">{t("เวลาต่อใบ", "Time per bag")}<input inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} onBlur={() => { const v = min.trim() ? Number(min) : null; if (v == null || (Number.isFinite(v) && v >= 0)) { if (v !== s.min) change((x) => editStep(x, s.key, { m: v ?? undefined })); } else setMin(s.min == null ? "" : String(s.min)); }} className="h-9 w-16 rounded-md border border-slate-200 bg-white px-2 text-right" />{t("นาที", "min")}</label>
      <div className="flex flex-wrap gap-1.5">{s.kind === "seam" && <button type="button" onClick={() => onSeam(s.key)} className={`${BTN} ${idle}`}>{t("ดูข้อมูลตะเข็บ", "Seam details")}</button>}{s.kind !== "own" && s.edited && <button type="button" onClick={() => change((x) => editStep(x, s.key, { t: "", n: "", m: undefined, ops: [] }))} className={`${BTN} ${idle}`}>{t("คืนค่าเดิมขั้นนี้", "Reset this step")}</button>}<button type="button" onClick={onHide} className={`${BTN} border-slate-200 bg-white text-red-700 hover:bg-red-50`}>{s.kind === "own" ? t("ลบขั้นนี้", "Delete step") : t("ซ่อนขั้นนี้", "Hide step")}</button></div>
    </div>
  );
}
