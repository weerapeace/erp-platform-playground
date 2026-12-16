"use client";
/**
 * แถบเวลา — 2 โหมด (ชื่อใหม่ เจ้าของเลือก 2026-12-16)
 *   ทุกฉาก: ก้อนฉากเรียงต่อกัน · กด = เลือก/กระโดด · ดับเบิลคลิก = เข้าไปแต่งในฉาก · ลากก้อน = สลับ/ย้ายลำดับ
 *           ลากขอบขวา = ยืด/หดเวลาฉาก · คลิกขวา (มือถือกดค้าง) = เมนูฉาก (useContextMenu กลาง)
 *   ชิ้นในฉาก: ฉากที่เลือก แยกแถวทีละชิ้น (หัวข้อ · ข้อความรอง · สินค้าแต่ละชิ้น + ท่าออกรายชิ้น · ราคา · ปุ่ม · ท่าออก/วน/ตกแต่ง · ชิ้นอิสระ)
 *           ลากแถบ = เลื่อนเวลา · ดูดติดเส้นแดง/ขอบชิ้นอื่น/ครึ่งวินาที (กด Alt ค้าง = ไม่ดูด) · ดับเบิลคลิกแถวสินค้า = เปิดแผงสินค้า
 *   ไม้บรรทัดด้านบน = ลากเส้นแดงไปมา (scrub) · ซูม = แถบเลื่อน / Ctrl+ลูกกลิ้ง
 *   ค่าที่ลาก ส่งกลับทาง callback (done=false ระหว่างลาก · true ตอนปล่อย = บันทึก) · ปุ่มลัดอยู่ใน editor (keyRef ตัวเดียว)
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { ANIM_LEN, itemAnimLen, type FullTiming, type SceneSpan } from "@/lib/promo-video/render";
import { snapTime } from "@/lib/promo-video/timeline-math";

type Span2 = { start: number; len: number };
/** fx = ช่วงเวลาของท่าออก/ท่าวน/ของตกแต่ง (มีเฉพาะท่าที่ฉากใช้ · render.ts fxTimes) · itemOut = ท่าออกรายชิ้น · elements = ชิ้นอิสระ */
export type TimelineScene = { id: string; label: string; engine: string; itemNames: string[]; itemIds: string[]; length: number; minLength: number; timing: FullTiming; hasCustomTiming: boolean;
  fx?: { out: Span2 | null; loop: Span2 | null; deco: Span2 | null };
  itemOut?: (Span2 | null)[];
  elements?: { id: string; label: string; start: number; len: number; timed: boolean }[] };
export type TimingKey = "title" | "subtitle" | "price" | "cta" | "out" | "loop" | "deco" | `item:${number}` | `itemout:${number}` | `el:${string}`;
export type TimelineMode = "scenes" | "pieces";
type MenuBind = ReturnType<ReturnType<typeof useContextMenu>["bind"]>;

const btn = "h-8 shrink-0 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const fmt = (s: number) => s.toFixed(s < 10 ? 2 : 1);
const LABEL_W = 92;
const ZOOM_MAX = 6;

/** กล่องเลื่อนแนวนอน + ซูม (Ctrl+ลูกกลิ้ง) · วัดความกว้าง · เลื่อนให้เส้นแดงอยู่ในจอเสมอ */
function useZoomScroller(zoom: number, setZoom: (z: number) => void, playX: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el); setW(el.clientWidth || 600);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom(Math.max(1, Math.min(ZOOM_MAX, Math.round(zoom * (e.deltaY < 0 ? 1.25 : 0.8) * 100) / 100)));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoom, setZoom]);
  useEffect(() => {
    const el = ref.current; if (!el || zoom <= 1) return;
    if (playX < el.scrollLeft + 20 || playX > el.scrollLeft + el.clientWidth - 20) el.scrollLeft = Math.max(0, playX - el.clientWidth / 3);
  }, [playX, zoom]);
  return [ref, w] as const;
}

/** ไม้บรรทัด: กด/ลาก = ย้ายเส้นแดง */
function Ruler({ length, pps, onSeek, offset = 0 }: { length: number; pps: number; onSeek: (t: number) => void; offset?: number }) {
  const t = useT();
  const step = pps < 18 ? 5 : pps < 36 ? 1 : 0.5;
  const ticks: number[] = []; for (let s = 0; s <= length + 0.001; s += step) ticks.push(Math.round(s * 10) / 10);
  const seekAt = (e: RPointerEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onSeek(offset + Math.max(0, Math.min(length, (e.clientX - r.left) / pps))); };
  return (
    <div className="relative h-5 cursor-ew-resize select-none border-b border-[var(--ui-border-soft)]" style={{ touchAction: "none" }} title={t("ลากเพื่อเลื่อนดู", "Drag to scrub")}
      onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); seekAt(e); }}
      onPointerMove={(e) => { if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) seekAt(e); }}>
      {ticks.map((s) => <span key={s} className={`absolute top-0.5 -translate-x-1/2 text-[10px] ${Number.isInteger(s) ? "text-[var(--ui-text-3)]" : "text-[var(--ui-muted)]"}`} style={{ left: s * pps }}>{Number.isInteger(s) ? s : "·"}</span>)}
    </div>
  );
}

function Playhead({ x }: { x: number }) {
  return (
    <div className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-[var(--ui-danger-text)]" style={{ left: x }}>
      <div className="absolute -left-[5px] top-0 h-2.5 w-3 rounded-sm bg-[var(--ui-danger-text)]" />
    </div>
  );
}

export function Timeline({ scenes, spans, time, selected, canEdit, compact, hasTexts, onSeek, onSelect, onResize, onMove, onReorder, onDuplicate, onDelete, onAddCopy, onAddPerItem,
  onTiming, onResetTiming, onMotionAll, onOpenItem, footer }: {
  scenes: TimelineScene[]; spans: SceneSpan[]; time: number; selected: number; canEdit: boolean; compact: boolean;
  /** แถวเสริมใต้แถบเวลา (เช่น แถวเพลง · ลงจังหวะ) */
  footer?: ReactNode;
  hasTexts: { title: boolean; subtitle: boolean; price: boolean; cta: boolean };
  onSeek: (t: number) => void; onSelect: (i: number) => void;
  onResize: (i: number, len: number, done: boolean) => void; onMove: (i: number, dir: -1 | 1) => void;
  /** ลากก้อนฉากไปวางที่ใหม่ */
  onReorder: (from: number, to: number) => void;
  onDuplicate: (i: number) => void; onDelete: (i: number) => void; onAddCopy: () => void; onAddPerItem: () => void;
  onTiming: (i: number, key: TimingKey, start: number, done: boolean) => void; onResetTiming: (i: number) => void;
  /** ใช้ท่าเคลื่อนไหวของฉากนี้กับทุกฉาก */
  onMotionAll?: (i: number) => void;
  /** ดับเบิลคลิกแถวสินค้า = เปิดแผงสินค้า */
  onOpenItem?: (skuId: string) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<TimelineMode>("scenes");
  const [addOpen, setAddOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const total = spans.length ? spans[spans.length - 1].end : 0;
  const ctx = useContextMenu();
  const enter = (i: number) => { onSelect(i); setMode("pieces"); };
  const sceneMenu = (i: number): ContextMenuItem[] => {
    const d = !canEdit;
    return [
      { key: "enter", label: t("เข้าไปแต่งในฉาก", "Edit inside the scene"), icon: "zoom-in", shortcut: t("ดับเบิลคลิก", "Double-click"), onSelect: () => enter(i) },
      { key: "dup", label: t("ทำซ้ำฉาก", "Duplicate scene"), icon: "copy", shortcut: "Ctrl+D", disabled: d || scenes.length >= 12, onSelect: () => onDuplicate(i) },
      { key: "prev", label: t("ย้ายไปก่อน", "Move earlier"), icon: "arrow-left", disabled: d || i === 0, onSelect: () => onMove(i, -1) },
      { key: "next", label: t("ย้ายไปหลัง", "Move later"), icon: "chevron-right", disabled: d || i === scenes.length - 1, onSelect: () => onMove(i, 1) },
      { type: "divider", key: "d1" },
      ...(onMotionAll && scenes.length > 1 ? [{ key: "all", label: t("ใช้ท่าของฉากนี้ทุกฉาก", "Use this scene's motion everywhere"), icon: "stack", disabled: d, onSelect: () => onMotionAll(i) } as ContextMenuItem] : []),
      { key: "reset", label: t("คืนจังหวะตามเทมเพลต", "Reset timing"), icon: "arrow-back-up", disabled: d || !scenes[i]?.hasCustomTiming, onSelect: () => onResetTiming(i) },
      { key: "del", label: t("ลบฉาก", "Delete scene"), icon: "trash", danger: true, shortcut: "Delete", disabled: d || scenes.length <= 1, onSelect: () => onDelete(i) },
    ];
  };

  return (
    <div className="rounded-xl border border-[var(--ui-border-soft)] bg-[var(--ui-panel)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {mode === "pieces" && scenes[selected]
          ? <div className="flex min-w-0 items-center gap-1 text-[13px]">
              <button className="font-semibold text-[var(--ui-accent-strong)] hover:underline" onClick={() => setMode("scenes")}>‹ {t("ทุกฉาก", "All scenes")}</button>
              <span className="truncate text-[var(--ui-text)]">/ {t("ฉาก", "Scene")} {selected + 1} · {scenes[selected].label}</span>
            </div>
          : <div className="text-[13px] font-semibold text-[var(--ui-text)]">{t("แถบเวลา", "Timeline")}</div>}
        <div className="flex overflow-hidden rounded-md border border-[var(--ui-border)] text-[12px]">
          {(["scenes", "pieces"] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`px-2.5 py-1 ${mode === m ? "bg-[var(--ui-text)] text-white" : "bg-[var(--ui-panel)] text-[var(--ui-text-2)]"}`}>
              {m === "scenes" ? t("ทุกฉาก", "All scenes") : t("ชิ้นในฉาก", "Pieces in scene")}
            </button>
          ))}
        </div>
        <span className="text-[12px] text-[var(--ui-text-3)]">{scenes.length} {t("ฉาก", "scenes")} · {fmt(total)} {t("วิ", "s")}</span>
        <div className="flex-1" />
        {!compact && (
          <label className="flex items-center gap-1 text-[11.5px] text-[var(--ui-text-3)]" title={t("ซูมแถบเวลา (Ctrl+ลูกกลิ้ง)", "Zoom the timeline (Ctrl+wheel)")}>
            <Icon name="zoom-in" />
            <input type="range" min={1} max={ZOOM_MAX} step={0.25} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-20" aria-label={t("ซูม", "Zoom")} />
            {zoom > 1 && <button className="underline" onClick={() => setZoom(1)}>{t("พอดี", "Fit")}</button>}
          </label>
        )}
        {canEdit && (
          <div className="relative">
            <button className={btn} onClick={() => setAddOpen((v) => !v)} disabled={scenes.length >= 12}><Icon name="plus" /> {t("เพิ่มฉาก", "Add scene")}</button>
            {addOpen && (
              <div className="absolute right-0 top-9 z-30 w-60 rounded-lg border border-[var(--ui-border-soft)] bg-[var(--ui-panel)] p-1 shadow-lg">
                <button className="block w-full rounded px-2 py-1.5 text-left text-[12.5px] hover:bg-[var(--ui-page)]" onClick={() => { setAddOpen(false); onAddCopy(); }}>
                  {t("ฉากใหม่ (คัดลอกฉากที่เลือก)", "New scene (copy of selected)")}
                </button>
                <button className="block w-full rounded px-2 py-1.5 text-left text-[12.5px] hover:bg-[var(--ui-page)]" onClick={() => { setAddOpen(false); onAddPerItem(); }}>
                  {t("ทำฉากละ 1 สินค้า (ทุกชิ้น)", "One scene per product (all)")}
                  <div className="text-[11px] text-[var(--ui-muted)]">{t("แทนที่ฉากที่เลือก ด้วยฉากตามจำนวนสินค้า", "Replaces the selected scene with one per product")}</div>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {mode === "scenes"
        ? <ScenesTrack scenes={scenes} spans={spans} total={total} time={time} selected={selected} canEdit={canEdit} compact={compact} zoom={zoom} setZoom={setZoom}
            bindMenu={(i) => ctx.bind(() => sceneMenu(i), { title: `${t("ฉาก", "Scene")} ${i + 1}` })}
            onSeek={onSeek} onSelect={onSelect} onEnter={enter} onResize={onResize} onMove={onMove} onReorder={onReorder} onDuplicate={onDuplicate} onDelete={onDelete} />
        : scenes[selected] && <PiecesTrack scene={scenes[selected]} index={selected} span={spans[selected]} time={time} canEdit={canEdit} hasTexts={hasTexts} zoom={zoom} setZoom={setZoom}
            onSeek={onSeek} onTiming={onTiming} onResetTiming={onResetTiming} onResize={onResize} onOpenItem={onOpenItem} />}
      {ctx.element}
      {footer}
    </div>
  );
}

function ScenesTrack({ scenes, spans, total, time, selected, canEdit, compact, zoom, setZoom, bindMenu, onSeek, onSelect, onEnter, onResize, onMove, onReorder, onDuplicate, onDelete }: {
  scenes: TimelineScene[]; spans: SceneSpan[]; total: number; time: number; selected: number; canEdit: boolean; compact: boolean;
  zoom: number; setZoom: (z: number) => void; bindMenu: (i: number) => MenuBind;
  onSeek: (t: number) => void; onSelect: (i: number) => void; onEnter: (i: number) => void; onResize: (i: number, len: number, done: boolean) => void;
  onMove: (i: number, dir: -1 | 1) => void; onReorder: (from: number, to: number) => void; onDuplicate: (i: number) => void; onDelete: (i: number) => void;
}) {
  const t = useT();
  const [viewW, setViewW] = useState(600);
  const pps = (total > 0 ? viewW / total : 40) * zoom;
  const [ref, width] = useZoomScroller(zoom, setZoom, time * pps);
  useEffect(() => setViewW(width), [width]);
  const contentW = Math.max(width, total * pps);
  // ยืดเวลาฉาก (ขอบขวา)
  // ใช้สเกลตอนเริ่มลาก (ฉากยาวขึ้นแล้วสเกลหด → ถ้าใช้สเกลใหม่ ขอบจะวิ่งเกินเมาส์)
  const rs = useRef<{ i: number; sx: number; len: number; pps: number } | null>(null);
  const rsCalc = (e: RPointerEvent) => { const d = rs.current!; return Math.max(scenes[d.i].minLength, Math.round((d.len + (e.clientX - d.sx) / d.pps) * 10) / 10); };
  // ลากก้อนฉาก = ย้ายลำดับ (เกิน 6px ถึงนับว่าลาก ไม่งั้น = กดเลือก)
  const mv = useRef<{ i: number; sx: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const [ghost, setGhost] = useState<{ i: number; dx: number; to: number } | null>(null);
  const targetOf = (i: number, dx: number) => {
    const c = (spans[i].start + spans[i].end) / 2 + dx / pps;
    const j = spans.findIndex((s) => c < s.end);
    return j < 0 ? spans.length - 1 : j;
  };
  const sc = scenes[selected];

  return (
    <div>
      <div ref={ref} className="overflow-x-auto overscroll-x-contain rounded-lg bg-[var(--ui-page)]">
        <div className="relative" style={{ width: contentW }}>
          <Ruler length={total} pps={pps} onSeek={onSeek} />
          <div className="relative h-14 cursor-pointer"
            onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onSeek(Math.max(0, Math.min(total, (e.clientX - r.left) / pps))); }}>
            {scenes.map((s, i) => {
              const sp = spans[i]; const on = i === selected; const g = ghost?.i === i ? ghost : null;
              const m = bindMenu(i);
              return (
                <div key={s.id}
                  onContextMenu={(e) => { onSelect(i); m.onContextMenu(e); }} onClickCapture={m.onClickCapture}
                  onPointerDown={(e) => {
                    m.onPointerDown(e);
                    if (e.button !== 0 || !canEdit) return;
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    mv.current = { i, sx: e.clientX, moved: false };
                  }}
                  onPointerMove={(e) => {
                    m.onPointerMove(e);
                    const d = mv.current; if (!d) return;
                    const dx = e.clientX - d.sx;
                    if (!d.moved && Math.abs(dx) < 6) return;
                    d.moved = true; setGhost({ i: d.i, dx, to: targetOf(d.i, dx) });
                  }}
                  onPointerUp={(e) => {
                    m.onPointerUp();
                    const d = mv.current; mv.current = null;
                    if (d?.moved) { justDragged.current = true; const to = targetOf(d.i, e.clientX - d.sx); setGhost(null); if (to !== d.i) onReorder(d.i, to); }
                  }}
                  onPointerCancel={() => { m.onPointerCancel(); mv.current = null; setGhost(null); }}
                  onClick={(e) => { e.stopPropagation(); if (justDragged.current) { justDragged.current = false; return; } onSelect(i); onSeek(sp.start + 0.01); }}
                  onDoubleClick={(e) => { e.stopPropagation(); onEnter(i); }}
                  className={`absolute top-1 bottom-1 select-none overflow-hidden rounded-md border px-1.5 py-1 ${canEdit ? "cursor-grab active:cursor-grabbing" : ""} ${on ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] hover:border-[var(--ui-border-strong)]"} ${g ? "z-20 opacity-80 shadow-lg" : ""}`}
                  style={{ left: sp.start * pps + 1 + (g?.dx ?? 0), width: Math.max(18, (sp.end - sp.start) * pps - 2), touchAction: canEdit ? "none" : undefined }}
                  title={t("ดับเบิลคลิก = เข้าไปแต่ง · ลาก = ย้ายลำดับ · คลิกขวา = เมนู", "Double-click to edit inside · drag to reorder · right-click for menu")}>
                  <div className={`truncate text-[11.5px] ${on ? "font-semibold text-[var(--ui-accent-strong)]" : "text-[var(--ui-text)]"}`}>{i + 1}. {s.label}</div>
                  {!compact && <div className="truncate text-[10.5px] text-[var(--ui-muted)]">{s.itemNames.length} {t("ชิ้น", "items")} · {fmt(s.length)} {t("วิ", "s")}</div>}
                  {canEdit && (
                    <div onPointerDown={(e) => { e.stopPropagation(); (e.target as HTMLElement).setPointerCapture(e.pointerId); rs.current = { i, sx: e.clientX, len: s.length, pps }; }}
                      onPointerMove={(e) => { e.stopPropagation(); if (rs.current) onResize(rs.current.i, rsCalc(e), false); }}
                      onPointerUp={(e) => { e.stopPropagation(); if (rs.current) { const len = rsCalc(e); const k = rs.current.i; rs.current = null; onResize(k, len, true); } }}
                      onPointerCancel={() => { rs.current = null; }} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
                      className="absolute inset-y-0 right-0 w-2.5 cursor-ew-resize bg-[var(--ui-accent)]/0 hover:bg-[var(--ui-accent)]/40" style={{ touchAction: "none" }} title={t("ลากเพื่อยืด/หดเวลาฉาก", "Drag to change scene length")} />
                  )}
                </div>
              );
            })}
            {ghost && ghost.to !== ghost.i && (
              <div className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-1 rounded bg-[var(--ui-accent)]"
                style={{ left: (ghost.to > ghost.i ? spans[ghost.to].end : spans[ghost.to].start) * pps - 2 }} />
            )}
          </div>
          <Playhead x={Math.min(contentW - 1, time * pps)} />
        </div>
      </div>
      {sc && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">
          <span className="font-semibold text-[var(--ui-text)]">{t("ฉาก", "Scene")} {selected + 1}</span>
          <span>{fmt(sc.length)} {t("วิ", "s")}</span>
          <button className={btn} onClick={() => onEnter(selected)}><Icon name="zoom-in" /> {t("แต่งในฉาก", "Edit inside")}</button>
          {canEdit && <>
            <button className={btn} onClick={() => onResize(selected, Math.max(sc.minLength, Math.round((sc.length - 0.5) * 10) / 10), true)} aria-label={t("สั้นลง", "Shorter")}>−0.5</button>
            <button className={btn} onClick={() => onResize(selected, Math.round((sc.length + 0.5) * 10) / 10, true)} aria-label={t("ยาวขึ้น", "Longer")}>+0.5</button>
            <span className="mx-1 h-4 w-px bg-[var(--ui-border-soft)]" />
            <button className={btn} onClick={() => onMove(selected, -1)} disabled={selected === 0} aria-label={t("เลื่อนไปก่อน", "Move earlier")}><Icon name="chevron-right" className="rotate-180" /></button>
            <button className={btn} onClick={() => onMove(selected, 1)} disabled={selected === scenes.length - 1} aria-label={t("เลื่อนไปหลัง", "Move later")}><Icon name="chevron-right" /></button>
            <button className={btn} onClick={() => onDuplicate(selected)} disabled={scenes.length >= 12} title="Ctrl+D"><Icon name="copy" /> {t("ทำซ้ำ", "Duplicate")}</button>
            <button className={btn} onClick={() => onDelete(selected)} disabled={scenes.length <= 1} title="Delete"><Icon name="trash" /> {t("ลบฉาก", "Delete")}</button>
          </>}
        </div>
      )}
      {!compact && <div className="mt-1 text-[11px] text-[var(--ui-muted)]">{t("ปุ่มลัด: Space เล่น/หยุด · ←/→ ทีละ 0.1 วิ (Shift = 1 วิ) · Home/End · Delete ลบฉาก · Ctrl+D ทำซ้ำฉาก · Ctrl+Z ย้อน · Ctrl+Y ทำซ้ำคำสั่ง",
        "Shortcuts: Space play/pause · ←/→ 0.1s (Shift = 1s) · Home/End · Delete scene · Ctrl+D duplicate · Ctrl+Z undo · Ctrl+Y redo")}</div>}
    </div>
  );
}

type Row = { key: TimingKey; label: string; start: number; len: number; kind: "in" | "out" | "fx" | "el"; drag: boolean; skuId?: string; out?: { key: TimingKey; start: number; len: number } };

function PiecesTrack({ scene, index, span, time, canEdit, hasTexts, zoom, setZoom, onSeek, onTiming, onResetTiming, onResize, onOpenItem }: {
  scene: TimelineScene; index: number; span: SceneSpan; time: number; canEdit: boolean;
  hasTexts: { title: boolean; subtitle: boolean; price: boolean; cta: boolean };
  zoom: number; setZoom: (z: number) => void;
  onSeek: (t: number) => void; onTiming: (i: number, key: TimingKey, start: number, done: boolean) => void; onResetTiming: (i: number) => void;
  onResize: (i: number, len: number, done: boolean) => void; onOpenItem?: (skuId: string) => void;
}) {
  const t = useT();
  const local = time - span.start;
  const [viewW, setViewW] = useState(500);
  const pps = (Math.max(120, viewW) / Math.max(0.5, scene.length)) * zoom;
  const [ref, width] = useZoomScroller(zoom, setZoom, Math.max(0, local) * pps);
  useEffect(() => setViewW(width), [width]);
  const contentW = Math.max(width, scene.length * pps);
  const [sel, setSel] = useState<TimingKey | null>(null);
  const [guide, setGuide] = useState<number | null>(null);
  const drag = useRef<{ key: TimingKey; sx: number; s0: number; len: number; moved: boolean } | null>(null);

  const rows: Row[] = [];
  if (hasTexts.title) rows.push({ key: "title", label: t("หัวข้อ", "Headline"), start: scene.timing.title, len: ANIM_LEN.title, kind: "in", drag: true });
  if (hasTexts.subtitle) rows.push({ key: "subtitle", label: t("ข้อความรอง", "Subheading"), start: scene.timing.subtitle, len: ANIM_LEN.subtitle, kind: "in", drag: true });
  scene.itemNames.forEach((n, i) => {
    const o = scene.itemOut?.[i];
    rows.push({ key: `item:${i}`, label: n, start: scene.timing.items[i], len: itemAnimLen(scene.engine), kind: "in", drag: true, skuId: scene.itemIds[i],
      out: o ? { key: `itemout:${i}`, start: o.start, len: o.len } : undefined });
  });
  if (hasTexts.price) rows.push({ key: "price", label: t("ราคา", "Price"), start: scene.timing.price, len: ANIM_LEN.price, kind: "in", drag: true });
  if (hasTexts.cta) rows.push({ key: "cta", label: t("ปุ่มชวนซื้อ", "Call to action"), start: scene.timing.cta, len: ANIM_LEN.cta, kind: "in", drag: true });
  if (scene.fx?.loop) rows.push({ key: "loop", label: t("ท่าวน", "Loop"), start: scene.fx.loop.start, len: Math.min(scene.fx.loop.len, Math.max(0.3, scene.length - scene.fx.loop.start)), kind: "fx", drag: true });
  if (scene.fx?.deco) rows.push({ key: "deco", label: t("ของตกแต่ง", "Decorations"), start: scene.fx.deco.start, len: scene.fx.deco.len, kind: "fx", drag: true });
  if (scene.fx?.out) rows.push({ key: "out", label: t("ท่าออก", "Exit"), start: scene.fx.out.start, len: scene.fx.out.len, kind: "out", drag: true });
  for (const el of scene.elements ?? []) rows.push({ key: `el:${el.id}`, label: el.label, start: el.timed ? el.start : 0, len: el.timed ? el.len : scene.length, kind: "el", drag: el.timed });

  /** จุดที่ดูดติดได้: เส้นแดง · 0 · จบฉาก · ขอบเริ่ม/จบของชิ้นอื่น */
  const snapPoints = (except: TimingKey) => {
    const pts = [0, scene.length];
    if (local >= 0 && local <= scene.length) pts.push(local);
    for (const r of rows) {
      if (r.key !== except && r.drag) pts.push(r.start, r.start + r.len);
      if (r.out && r.out.key !== except) pts.push(r.out.start, r.out.start + r.out.len);
    }
    return pts;
  };
  const clampStart = (s: number, len: number) => Math.max(0, Math.min(Math.round(s * 100) / 100, Math.max(0, 60 - len)));
  /** d ส่งเข้ามาตรง ๆ (ตอนปล่อยเมาส์ drag.current ถูกล้างแล้ว — เคยพังตรงนี้) */
  const calc = (e: RPointerEvent, d: NonNullable<typeof drag.current>) => {
    const raw = d.s0 + (e.clientX - d.sx) / pps;
    if (e.altKey) { setGuide(null); return clampStart(raw, d.len); }
    const r = snapTime(raw, d.len, snapPoints(d.key), 7 / pps);
    setGuide(r.at);
    return clampStart(r.start, d.len);
  };
  const down = (e: RPointerEvent, key: TimingKey, start: number, len: number, draggable: boolean) => {
    e.stopPropagation();
    setSel(key); onSeek(span.start + Math.min(scene.length - 0.01, start + len));
    if (!canEdit || !draggable) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { key, sx: e.clientX, s0: start, len, moved: false };
  };
  const move = (e: RPointerEvent) => { const d = drag.current; if (!d) return; if (!d.moved && Math.abs(e.clientX - d.sx) < 3) return; d.moved = true; onTiming(index, d.key, calc(e, d), false); };
  const up = (e: RPointerEvent) => { const d = drag.current; drag.current = null; if (d?.moved) onTiming(index, d.key, calc(e, d), true); setGuide(null); };

  const allBars = rows.flatMap((r) => [{ key: r.key, label: r.label, start: r.start, len: r.len, drag: r.drag }, ...(r.out ? [{ key: r.out.key, label: `${r.label} · ${t("ออก", "exit")}`, start: r.out.start, len: r.out.len, drag: true }] : [])]);
  const selBar = allBars.find((b) => b.key === sel);
  const barColor = (kind: Row["kind"], on: boolean) => (on ? "bg-[var(--ui-accent)]" : kind === "out" ? "bg-[#AFA9EC]" : kind === "fx" ? "bg-[#9FD8C4]" : kind === "el" ? "bg-[#F4C0D1]" : "bg-[#F5A46E]");

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">
        <span>{fmt(scene.length)} {t("วิ", "s")}</span>
        <span className="text-[11px] text-[var(--ui-muted)]">{t("ลากแถบ = เลื่อนเวลา (ดูดติดเส้นแดง/ขอบชิ้นอื่น · Alt = ไม่ดูด) · ดับเบิลคลิกแถวสินค้า = แผงสินค้า", "Drag bars to shift (snaps to the playhead and other edges · hold Alt to skip) · double-click a product row for its panel")}</span>
        <div className="flex-1" />
        {canEdit && scene.hasCustomTiming && <button className={btn} onClick={() => onResetTiming(index)}><Icon name="arrow-back-up" /> {t("คืนจังหวะตามเทมเพลต", "Reset timing")}</button>}
      </div>
      <div className="flex">
        <div className="shrink-0" style={{ width: LABEL_W }}>
          <div className="h-5 border-b border-[var(--ui-border-soft)]" />
          {rows.map((r) => (
            <div key={r.key} className={`flex h-7 select-none items-center gap-1 truncate border-b border-[var(--ui-hover)] pr-2 text-[11.5px] ${r.skuId ? "cursor-pointer text-[var(--ui-text)] hover:text-[var(--ui-accent-strong)]" : "text-[var(--ui-text-2)]"}`}
              title={r.skuId ? t("ดับเบิลคลิก = เปิดแผงสินค้า", "Double-click to open the product panel") : r.label}
              onDoubleClick={() => r.skuId && onOpenItem?.(r.skuId)}>
              {r.kind === "el" && <Icon name="shape" size={11} />}{r.skuId && <Icon name="package" size={11} />}<span className="truncate">{r.label}</span>
            </div>
          ))}
        </div>
        <div ref={ref} className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain">
          <div className="relative" style={{ width: contentW }}>
            <Ruler length={scene.length} pps={pps} offset={span.start} onSeek={onSeek} />
            {rows.map((r) => (
              <div key={r.key} className="relative h-7 border-b border-[var(--ui-hover)]" onDoubleClick={() => r.skuId && onOpenItem?.(r.skuId)}>
                <div className="absolute top-3 h-px bg-[var(--ui-border-soft)]" style={r.out ? { left: (r.start + r.len) * pps, width: Math.max(0, (r.out.start - r.start - r.len) * pps) } : { left: (r.start + r.len) * pps, right: 0 }} />
                <div onPointerDown={(e) => down(e, r.key, r.start, r.len, r.drag)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
                  className={`absolute top-1 h-5 rounded ${barColor(r.kind, sel === r.key)} ${canEdit && r.drag ? "cursor-ew-resize" : ""} ${r.kind === "el" && !r.drag ? "opacity-50" : ""}`}
                  style={{ left: r.start * pps, width: Math.max(10, r.len * pps), touchAction: "none" }} title={`${r.label} · ${fmt(r.start)} ${t("วิ", "s")}`} />
                {r.out && (
                  <div onPointerDown={(e) => down(e, r.out!.key, r.out!.start, r.out!.len, true)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
                    className={`absolute top-1 h-5 rounded ${barColor("out", sel === r.out.key)} ${canEdit ? "cursor-ew-resize" : ""}`}
                    style={{ left: r.out.start * pps, width: Math.max(10, r.out.len * pps), touchAction: "none" }} title={`${t("ออก", "Exit")} · ${fmt(r.out.start)} ${t("วิ", "s")}`} />
                )}
              </div>
            ))}
            {guide != null && <div className="pointer-events-none absolute top-5 bottom-0 w-px border-l border-dashed border-[var(--ui-accent)]" style={{ left: guide * pps }} />}
            {local >= 0 && local <= scene.length && <Playhead x={local * pps} />}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">
        {selBar ? <>
          <span className="font-semibold text-[var(--ui-text)]">{selBar.label}</span>
          <span>{t("เริ่มที่", "Starts at")}</span>
          {canEdit && selBar.drag ? <>
            <button className={btn} onClick={() => onTiming(index, selBar.key, clampStart(selBar.start - 0.05, selBar.len), true)} aria-label="-0.05"><Icon name="chevron-right" className="rotate-180" /></button>
            <input type="number" step={0.05} min={0} value={Number(selBar.start.toFixed(2))} onChange={(e) => onTiming(index, selBar.key, clampStart(Number(e.target.value) || 0, selBar.len), true)}
              className="h-8 w-20 rounded-md border border-[var(--ui-border)] px-2 text-[12.5px]" />
            <button className={btn} onClick={() => onTiming(index, selBar.key, clampStart(selBar.start + 0.05, selBar.len), true)} aria-label="+0.05"><Icon name="chevron-right" /></button>
          </> : <span>{fmt(selBar.start)}</span>}
          <span>{t("วิ (ปรับทีละ 0.05)", "s (0.05 steps)")}</span>
        </> : <span className="text-[var(--ui-muted)]">{t("กดแถบสีเพื่อเลือกชิ้น แล้วลากหรือกด ‹ › เลื่อนเวลา", "Tap a bar to pick a piece, then drag or use ‹ › to shift it")}</span>}
        {canEdit && <>
          <div className="flex-1" />
          <span>{t("ความยาวฉาก", "Scene length")}</span>
          <input type="number" step={0.1} min={scene.minLength} value={Number(scene.length.toFixed(1))} onChange={(e) => onResize(index, Math.max(scene.minLength, Number(e.target.value) || scene.minLength), true)}
            className="h-8 w-20 rounded-md border border-[var(--ui-border)] px-2 text-[12.5px]" />
        </>}
      </div>
    </div>
  );
}
