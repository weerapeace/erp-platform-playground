"use client";

/**
 * 🎞 หน้าเลือกแบบภาพขยับ (เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-02)
 *   การ์ดแบบ: ชี้เมาส์ (มือถือ: แตะค้าง) = ขยับให้ดู · กด = เปิดหน้าแก้ · คลิกขวาหรือ ⋯ = ใส่ในเทศกาล
 *   ใต้การ์ด = งานที่บันทึกไว้ (reveal-works.tsx) · เพิ่มแบบใหม่ที่ lib/studio-motion.ts
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Choice } from "@/components/choice";
import { useContextMenu } from "@/components/context-menu";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EmptyState } from "@/components/state-views";
import { loadPromoImage } from "@/lib/promo-video/media";
import type { PromoProject } from "@/lib/promo-video/types";
import { MOTION_GROUPS, MOTION_TEMPLATES, motionCode, type MotionGroup, type MotionTemplate } from "@/lib/studio-motion";
import { REVEAL_DEFAULT, itemKey, revealDuration, revealStill } from "@/lib/studio-reveal";
import { FestBar, FestTags, MoreButton } from "./fest-bar";
import { buildReveal, loadRevealFonts, type Reveal, type RevealWords } from "./reveal-render";
import { RevealWorks } from "./reveal-works";
import { FEST_ALL, type Festivals } from "./use-festivals";

const WORDS: RevealWords = { w1: "we", w2: "love", big: "THIS", brand: "LOUIS MONTINI" };
const SET = { ...REVEAL_DEFAULT, n: 5 };
/** รูปตัวอย่างบนการ์ด = รูปของงานล่าสุดที่ใช้แบบนั้น (ยังไม่มีงาน = กรอบเลขช่อง) */
const sampleOf = (rows: PromoProject[], key: string) => rows.filter((r) => r.template_key === key).map((r) => r.items.map(itemKey).filter((k): k is string => !!k)).find((l) => l.length >= SET.n)?.slice(0, SET.n) ?? [];

function Thumb({ keys, play }: { keys: string[]; play: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), [scene, setScene] = useState<Reveal | null>(null), str = keys.join("|");
  useEffect(() => {
    let on = true;
    void (async () => {
      const list = str ? str.split("|") : [], imgs = await Promise.all(list.map((k) => loadPromoImage(k, 900)));
      await loadRevealFonts(WORDS);
      if (on) setScene(buildReveal("3x4", 0.4, Array.from({ length: SET.n }, (_, i) => imgs[i]?.img ?? null), WORDS, SET));
    })();
    return () => { on = false; };
  }, [str]);
  useEffect(() => {
    const c = ref.current, g = c?.getContext("2d");
    if (!c || !g || !scene) return;
    if (c.width !== scene.W || c.height !== scene.H) { c.width = scene.W; c.height = scene.H; }
    if (!play || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { scene.draw(g, revealStill(SET.hold)); return; }
    const t0 = performance.now(), dur = revealDuration(SET.hold); let id = 0;
    const tick = (now: number) => { scene.draw(g, (Math.max(0, now - t0) / 1000) % dur); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [scene, play]);
  return <canvas ref={ref} aria-hidden className="block aspect-[3/4] w-full bg-slate-100" />;
}

/** การ์ดที่มีภาพปก: โหลดฉากจริงเฉพาะตอนชี้เมาส์/แตะค้าง หน้าเลือกแบบจึงเปิดเร็วเท่าเดิม */
function CoverThumb({ src, play }: { src: string; play: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), [on, setOn] = useState(false);
  useEffect(() => {
    if (!play || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setOn(false); return; }
    let live = true, id = 0;
    void (async () => {
      const [{ buildScene, loadScene }, { freshScene }] = await Promise.all([import("./scene-render"), import("@/lib/studio-scene")]), doc = freshScene(), { art } = await loadScene(doc, 600), c = ref.current, g = c?.getContext("2d");
      if (!live || !c || !g) return;
      const s = buildScene("3x4", 0.4, art), t0 = performance.now(); c.width = s.W; c.height = s.H; setOn(true);
      const tick = (n: number) => { s.draw(g, (Math.max(0, n - t0) / 1000) % doc.seconds, doc); id = requestAnimationFrame(tick); }; id = requestAnimationFrame(tick);
    })().catch(() => undefined);
    return () => { live = false; cancelAnimationFrame(id); };
  }, [play]);
  return <span className="relative block aspect-[3/4] w-full bg-slate-100">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
    <canvas ref={ref} aria-hidden className={`absolute inset-0 h-full w-full ${on ? "" : "opacity-0"}`} />
  </span>;
}
/** งานที่ทำค้างอยู่ 1 งาน */
export type OpenWork = { key: string; title: string; dirty: boolean; /** ข้อความต่อท้าย */ hint?: string; onContinue: () => void; onFresh: () => void };

export function MotionGallery({ canEdit, active, fest, works, currentId, onPick, onOpen, onRemoved }: {
  canEdit: boolean; active: boolean; fest: Festivals; /** งานที่ทำค้างอยู่ */ works: OpenWork[]; currentId: string | null;
  onPick: (key: string) => void; onOpen: (p: PromoProject) => void; onRemoved: (id: string) => void;
}) {
  const t = useT(), menu = useContextMenu();
  const [q, setQ] = useState(""), [group, setGroup] = useState<"all" | MotionGroup>("all"), [pick, setPick] = useState(FEST_ALL), [play, setPlay] = useState<string | null>(null);
  const [rows, setRows] = useState<PromoProject[]>([]);
  const samples = useMemo(() => Object.fromEntries(MOTION_TEMPLATES.map((m) => [m.key, sampleOf(rows, m.key)])), [rows]);
  // แตะค้าง = ขยับให้ดู · ปล่อยแล้วไม่ถือว่ากดเปิด
  const hold = useRef<{ timer: ReturnType<typeof setTimeout> | null; held: boolean }>({ timer: null, held: false });
  const release = () => { if (hold.current.timer) clearTimeout(hold.current.timer); hold.current.timer = null; };
  useEffect(() => release, []);
  const shown = MOTION_TEMPLATES.filter((m) => (group === "all" || m.group === group) && fest.fits(motionCode(m.key), pick) && `${m.th} ${m.en}`.toLowerCase().includes(q.trim().toLowerCase()));
  const items = (m: MotionTemplate) => [{ key: "open", icon: "movie", label: t("เปิด", "Open"), onSelect: () => onPick(m.key) }, ...fest.menu(motionCode(m.key), menu.close)];
  return (
    <div className="space-y-4">
      {works.map((work) => <div key={work.key} className="flex flex-wrap items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-[13px] text-violet-800">
        <span className="min-w-0 flex-1">{t(`กำลังทำ "${work.title}" อยู่`, `You're working on "${work.title}"`)}{work.hint && ` ${work.hint}`}{work.dirty && ` (${t("ยังไม่บันทึก", "not saved")})`}</span>
        <button type="button" className="rounded-lg bg-violet-600 px-3 py-1.5 font-medium text-white hover:bg-violet-700" onClick={work.onContinue}>{t("ทำต่อ", "Continue")}</button>
        {canEdit && <button type="button" className="underline" onClick={work.onFresh}>{t("เริ่มงานใหม่", "Start a new one")}</button>}
      </div>)}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาแบบ", "Search designs")} className="min-w-40 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
          <Choice use="one" value={group} onChange={setGroup} options={[{ key: "all", label: "ทั้งหมด", label_en: "All", count: MOTION_TEMPLATES.length }, ...MOTION_GROUPS.map((g) => ({ key: g.key, label: g.th, label_en: g.en, count: MOTION_TEMPLATES.filter((m) => m.group === g.key).length }))]} />
        </div>
        <FestBar fest={fest} codes={MOTION_TEMPLATES.map((m) => motionCode(m.key))} value={pick} onChange={setPick} />
      </div>
      {!shown.length ? <EmptyState icon={<Icon name="movie" />} title={t("ไม่พบแบบ ลองคำอื่นหรือกดทั้งหมด", "No designs found. Try another word or show all")} /> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">{shown.map((m) => { const name = t(m.th, m.en); return (
          <li key={m.key} className="relative overflow-hidden rounded-xl border border-slate-200 bg-white hover:border-violet-300" {...menu.bind(() => items(m), { title: name, longPress: false })}>
            <button type="button" className="block w-full select-none text-left" style={{ WebkitTouchCallout: "none" }}
              onPointerEnter={(e) => { if (e.pointerType === "mouse") setPlay(m.key); }} onPointerLeave={() => { release(); setPlay(null); }} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) setPlay(m.key); }} onBlur={() => setPlay(null)}
              onPointerDown={(e) => { hold.current.held = false; if (e.pointerType !== "mouse") hold.current.timer = setTimeout(() => { hold.current.held = true; setPlay(m.key); }, 300); }}
              onPointerUp={release} onPointerCancel={() => { release(); setPlay(null); }} onContextMenu={(e) => { if (hold.current.held) { e.preventDefault(); e.stopPropagation(); } }}
              onClick={() => { if (hold.current.held) { hold.current.held = false; return; } onPick(m.key); }}>
              {m.cover ? <CoverThumb src={m.cover} play={active && play === m.key} /> : <Thumb keys={samples[m.key]} play={active && play === m.key} />}
              <span className="block p-2">
                <span className="block text-sm font-medium text-slate-800">{name}</span>
                <span className="block text-[12px] text-slate-500">{m.photos[0] ? t(`ใช้ ${m.photos[0]}–${m.photos[1]} รูป`, `${m.photos[0]} to ${m.photos[1]} photos`) : t(`ใส่รูปได้ ${m.photos[1]} รูป`, `Up to ${m.photos[1]} photos`)} · {m.sizes.join(" ")}</span>
                <FestTags fest={fest} code={motionCode(m.key)} />
              </span>
            </button>
            <MoreButton label={name} onOpen={(e) => menu.open(e, items(m), { title: name })} />
          </li>); })}</ul>)}
      <RevealWorks canEdit={canEdit} currentId={currentId} onOpen={onOpen} onRemoved={onRemoved} onLoaded={setRows} />
      {menu.element}
    </div>
  );
}
