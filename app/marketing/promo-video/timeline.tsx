"use client";
/**
 * แถบเวลา — 2 โหมด
 *   ง่าย: ก้อนฉากเรียงต่อกัน · กดเลือก/กระโดดไปฉากนั้น · ลากขอบขวา = ยืด/หดเวลาฉาก · เลื่อนลำดับ/ทำซ้ำ/ลบ · ＋ เพิ่มฉาก
 *   ละเอียด: ฉากที่เลือก แยกแถวทีละชิ้น (หัวข้อ · ข้อความรอง · สินค้าแต่ละชิ้น · ราคา · ปุ่ม) · ลากแถบ = เลื่อนเวลาเข้า · ‹ › ทีละ 0.05 วิ
 *   ค่าที่ลาก ส่งกลับทาง callback (done=false ระหว่างลาก · true ตอนปล่อย = บันทึก)
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ANIM_LEN, itemAnimLen, type FullTiming, type SceneSpan } from "@/lib/promo-video/render";

/** fx = ช่วงเวลาของท่าออก/ท่าวน/ของตกแต่ง (มีเฉพาะท่าที่ฉากใช้ · render.ts fxTimes) → แถวลากเลื่อนได้ในโหมดละเอียด */
export type TimelineScene = { id: string; label: string; engine: string; itemNames: string[]; length: number; minLength: number; timing: FullTiming; hasCustomTiming: boolean;
  fx?: { out: { start: number; len: number } | null; loop: { start: number; len: number } | null; deco: { start: number; len: number } | null } };
export type TimingKey = "title" | "subtitle" | "price" | "cta" | "out" | "loop" | "deco" | `item:${number}`;

const btn = "h-8 shrink-0 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const fmt = (s: number) => s.toFixed(s < 10 ? 2 : 1);

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el); setW(el.clientWidth || 600);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function Timeline({ scenes, spans, time, selected, canEdit, compact, hasTexts, onSeek, onSelect, onResize, onMove, onDuplicate, onDelete, onAddCopy, onAddPerItem, onTiming, onResetTiming, footer }: {
  scenes: TimelineScene[]; spans: SceneSpan[]; time: number; selected: number; canEdit: boolean; compact: boolean;
  /** แถวเสริมใต้แถบเวลา (เช่น แถวเพลง · ลงจังหวะ) */
  footer?: ReactNode;
  hasTexts: { title: boolean; subtitle: boolean; price: boolean; cta: boolean };
  onSeek: (t: number) => void; onSelect: (i: number) => void;
  onResize: (i: number, len: number, done: boolean) => void; onMove: (i: number, dir: -1 | 1) => void;
  onDuplicate: (i: number) => void; onDelete: (i: number) => void; onAddCopy: () => void; onAddPerItem: () => void;
  onTiming: (i: number, key: TimingKey, start: number, done: boolean) => void; onResetTiming: (i: number) => void;
}) {
  const t = useT();
  const [mode, setMode] = useState<"easy" | "detail">("easy");
  const [addOpen, setAddOpen] = useState(false);
  const total = spans.length ? spans[spans.length - 1].end : 0;

  return (
    <div className="rounded-xl border border-[var(--ui-border-soft)] bg-[var(--ui-panel)] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <div className="text-[13px] font-semibold text-[var(--ui-text)]">{t("แถบเวลา", "Timeline")}</div>
        <div className="flex overflow-hidden rounded-md border border-[var(--ui-border)] text-[12px]">
          {(["easy", "detail"] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`px-2.5 py-1 ${mode === m ? "bg-[var(--ui-text)] text-white" : "bg-[var(--ui-panel)] text-[var(--ui-text-2)]"}`}>
              {m === "easy" ? t("ง่าย", "Easy") : t("ละเอียด", "Detailed")}
            </button>
          ))}
        </div>
        <span className="text-[12px] text-[var(--ui-text-3)]">{scenes.length} {t("ฉาก", "scenes")} · {fmt(total)} {t("วิ", "s")}</span>
        <div className="flex-1" />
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
      {mode === "easy"
        ? <EasyTrack scenes={scenes} spans={spans} total={total} time={time} selected={selected} canEdit={canEdit} compact={compact}
            onSeek={onSeek} onSelect={onSelect} onResize={onResize} onMove={onMove} onDuplicate={onDuplicate} onDelete={onDelete} />
        : scenes[selected] && <DetailTrack scene={scenes[selected]} index={selected} span={spans[selected]} time={time} canEdit={canEdit} hasTexts={hasTexts}
            onSeek={onSeek} onTiming={onTiming} onResetTiming={onResetTiming} onResize={onResize} />}
      {footer}
    </div>
  );
}

function EasyTrack({ scenes, spans, total, time, selected, canEdit, compact, onSeek, onSelect, onResize, onMove, onDuplicate, onDelete }: {
  scenes: TimelineScene[]; spans: SceneSpan[]; total: number; time: number; selected: number; canEdit: boolean; compact: boolean;
  onSeek: (t: number) => void; onSelect: (i: number) => void; onResize: (i: number, len: number, done: boolean) => void;
  onMove: (i: number, dir: -1 | 1) => void; onDuplicate: (i: number) => void; onDelete: (i: number) => void;
}) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>();
  const pps = total > 0 ? width / total : 40;
  const drag = useRef<{ i: number; sx: number; len: number } | null>(null);
  const down = (e: RPointerEvent, i: number) => {
    if (!canEdit) return;
    e.stopPropagation(); (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { i, sx: e.clientX, len: scenes[i].length };
  };
  const calc = (e: RPointerEvent) => { const d = drag.current!; return Math.max(scenes[d.i].minLength, Math.round((d.len + (e.clientX - d.sx) / pps) * 10) / 10); };
  const move = (e: RPointerEvent) => { if (drag.current) onResize(drag.current.i, calc(e), false); };
  const up = (e: RPointerEvent) => { if (drag.current) { const len = calc(e); const i = drag.current.i; drag.current = null; onResize(i, len, true); } };
  const sc = scenes[selected];

  return (
    <div>
      <div ref={ref} className="relative h-16 cursor-pointer overflow-visible rounded-lg bg-[var(--ui-page)]"
        onClick={(e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); onSeek(Math.max(0, Math.min(total, (e.clientX - r.left) / pps))); }}>
        {scenes.map((s, i) => {
          const sp = spans[i]; const on = i === selected;
          return (
            <div key={s.id} onClick={(e) => { e.stopPropagation(); onSelect(i); onSeek(sp.start + 0.01); }}
              className={`absolute top-1 bottom-1 overflow-hidden rounded-md border px-1.5 py-1 ${on ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] hover:border-[var(--ui-border-strong)]"}`}
              style={{ left: sp.start * pps + 1, width: Math.max(18, (sp.end - sp.start) * pps - 2) }}>
              <div className={`truncate text-[11.5px] ${on ? "font-semibold text-[var(--ui-accent-strong)]" : "text-[var(--ui-text)]"}`}>{i + 1}. {s.label}</div>
              {!compact && <div className="truncate text-[10.5px] text-[var(--ui-muted)]">{s.itemNames.length} {t("ชิ้น", "items")} · {fmt(s.length)} {t("วิ", "s")}</div>}
              {canEdit && (
                <div onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={(e) => e.stopPropagation()}
                  className="absolute inset-y-0 right-0 w-2.5 cursor-ew-resize bg-[var(--ui-accent)]/0 hover:bg-[var(--ui-accent)]/40" style={{ touchAction: "none" }} title={t("ลากเพื่อยืด/หดเวลาฉาก", "Drag to change scene length")} />
              )}
            </div>
          );
        })}
        <div className="pointer-events-none absolute -top-1 -bottom-1 w-0.5 bg-[var(--ui-danger-text)]" style={{ left: Math.min(width - 1, time * pps) }} />
      </div>
      {sc && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">
          <span className="font-semibold text-[var(--ui-text)]">{t("ฉาก", "Scene")} {selected + 1}</span>
          <span>{fmt(sc.length)} {t("วิ", "s")}</span>
          {canEdit && <>
            <button className={btn} onClick={() => onResize(selected, Math.max(sc.minLength, Math.round((sc.length - 0.5) * 10) / 10), true)} aria-label={t("สั้นลง", "Shorter")}>−0.5</button>
            <button className={btn} onClick={() => onResize(selected, Math.round((sc.length + 0.5) * 10) / 10, true)} aria-label={t("ยาวขึ้น", "Longer")}>+0.5</button>
            <span className="mx-1 h-4 w-px bg-[var(--ui-border-soft)]" />
            <button className={btn} onClick={() => onMove(selected, -1)} disabled={selected === 0} aria-label={t("เลื่อนไปก่อน", "Move earlier")}><Icon name="chevron-right" className="rotate-180" /></button>
            <button className={btn} onClick={() => onMove(selected, 1)} disabled={selected === scenes.length - 1} aria-label={t("เลื่อนไปหลัง", "Move later")}><Icon name="chevron-right" /></button>
            <button className={btn} onClick={() => onDuplicate(selected)} disabled={scenes.length >= 12}><Icon name="copy" /> {t("ทำซ้ำ", "Duplicate")}</button>
            <button className={btn} onClick={() => onDelete(selected)} disabled={scenes.length <= 1}><Icon name="trash" /> {t("ลบฉาก", "Delete")}</button>
          </>}
        </div>
      )}
    </div>
  );
}

function DetailTrack({ scene, index, span, time, canEdit, hasTexts, onSeek, onTiming, onResetTiming, onResize }: {
  scene: TimelineScene; index: number; span: SceneSpan; time: number; canEdit: boolean;
  hasTexts: { title: boolean; subtitle: boolean; price: boolean; cta: boolean };
  onSeek: (t: number) => void; onTiming: (i: number, key: TimingKey, start: number, done: boolean) => void; onResetTiming: (i: number) => void;
  onResize: (i: number, len: number, done: boolean) => void;
}) {
  const t = useT();
  const [ref, width] = useWidth<HTMLDivElement>();
  const LABEL_W = 92;
  const trackW = Math.max(120, width - LABEL_W);
  const pps = trackW / Math.max(0.5, scene.length);
  const [sel, setSel] = useState<TimingKey | null>(null);
  const drag = useRef<{ key: TimingKey; sx: number; s0: number; len: number } | null>(null);

  const rows: { key: TimingKey; label: string; start: number; len: number }[] = [];
  if (hasTexts.title) rows.push({ key: "title", label: t("หัวข้อ", "Headline"), start: scene.timing.title, len: ANIM_LEN.title });
  if (hasTexts.subtitle) rows.push({ key: "subtitle", label: t("ข้อความรอง", "Subheading"), start: scene.timing.subtitle, len: ANIM_LEN.subtitle });
  scene.itemNames.forEach((n, i) => rows.push({ key: `item:${i}`, label: n, start: scene.timing.items[i], len: itemAnimLen(scene.engine) }));
  if (hasTexts.price) rows.push({ key: "price", label: t("ราคา", "Price"), start: scene.timing.price, len: ANIM_LEN.price });
  if (hasTexts.cta) rows.push({ key: "cta", label: t("ปุ่มชวนซื้อ", "Call to action"), start: scene.timing.cta, len: ANIM_LEN.cta });
  if (scene.fx?.loop) rows.push({ key: "loop", label: t("ท่าวน", "Loop"), start: scene.fx.loop.start, len: Math.min(scene.fx.loop.len, Math.max(0.3, scene.length - scene.fx.loop.start)) });
  if (scene.fx?.deco) rows.push({ key: "deco", label: t("ของตกแต่ง", "Decorations"), start: scene.fx.deco.start, len: scene.fx.deco.len });
  if (scene.fx?.out) rows.push({ key: "out", label: t("ท่าออก", "Exit"), start: scene.fx.out.start, len: scene.fx.out.len });

  const clampStart = (s: number, len: number) => Math.max(0, Math.min(Math.round(s * 20) / 20, Math.max(0, 60 - len)));
  const down = (e: RPointerEvent, r: (typeof rows)[number]) => {
    setSel(r.key); onSeek(span.start + r.start + r.len);
    if (!canEdit) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { key: r.key, sx: e.clientX, s0: r.start, len: r.len };
  };
  const move = (e: RPointerEvent) => { const d = drag.current; if (d) onTiming(index, d.key, clampStart(d.s0 + (e.clientX - d.sx) / pps, d.len), false); };
  const up = (e: RPointerEvent) => { const d = drag.current; drag.current = null; if (d && Math.abs(e.clientX - d.sx) > 2) onTiming(index, d.key, clampStart(d.s0 + (e.clientX - d.sx) / pps, d.len), true); };
  const selRow = rows.find((r) => r.key === sel);
  const local = time - span.start;
  const ticks = Array.from({ length: Math.floor(scene.length) + 1 }, (_, i) => i);

  return (
    <div ref={ref}>
      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">
        <span className="font-semibold text-[var(--ui-text)]">{t("ฉาก", "Scene")} {index + 1} · {scene.label}</span>
        <span>{fmt(scene.length)} {t("วิ", "s")}</span>
        <div className="flex-1" />
        {canEdit && scene.hasCustomTiming && <button className={btn} onClick={() => onResetTiming(index)}><Icon name="arrow-back-up" /> {t("คืนจังหวะตามเทมเพลต", "Reset timing")}</button>}
      </div>
      <div className="relative" style={{ paddingLeft: LABEL_W }}>
        <div className="relative h-5 border-b border-[var(--ui-border-soft)]">
          {ticks.map((s) => <span key={s} className="absolute -translate-x-1/2 text-[10px] text-[var(--ui-muted)]" style={{ left: s * pps }}>{s}</span>)}
        </div>
        {rows.map((r) => (
          <div key={r.key} className="relative h-7 border-b border-[var(--ui-hover)]">
            <div className="absolute top-0 flex h-7 items-center truncate pr-2 text-[11.5px] text-[var(--ui-text-2)]" style={{ left: -LABEL_W, width: LABEL_W }} title={r.label}>{r.label}</div>
            <div className="absolute top-3 h-px bg-[var(--ui-border-soft)]" style={{ left: (r.start + r.len) * pps, right: 0 }} />
            <div onPointerDown={(e) => down(e, r)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              className={`absolute top-1 h-5 rounded ${sel === r.key ? "bg-[var(--ui-accent)]" : "bg-[#F5A46E]"} ${canEdit ? "cursor-ew-resize" : ""}`}
              style={{ left: r.start * pps, width: Math.max(10, r.len * pps), touchAction: "none" }} title={`${fmt(r.start)} ${t("วิ", "s")}`} />
          </div>
        ))}
        {local >= 0 && local <= scene.length && <div className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[var(--ui-danger-text)]" style={{ left: LABEL_W + local * pps }} />}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">
        {selRow ? <>
          <span className="font-semibold text-[var(--ui-text)]">{selRow.label}</span>
          <span>{t("เริ่มที่", "Starts at")}</span>
          {canEdit ? <>
            <button className={btn} onClick={() => onTiming(index, selRow.key, clampStart(selRow.start - 0.05, selRow.len), true)} aria-label="-0.05"><Icon name="chevron-right" className="rotate-180" /></button>
            <input type="number" step={0.05} min={0} value={Number(selRow.start.toFixed(2))} onChange={(e) => onTiming(index, selRow.key, clampStart(Number(e.target.value) || 0, selRow.len), true)}
              className="h-8 w-20 rounded-md border border-[var(--ui-border)] px-2 text-[12.5px]" />
            <button className={btn} onClick={() => onTiming(index, selRow.key, clampStart(selRow.start + 0.05, selRow.len), true)} aria-label="+0.05"><Icon name="chevron-right" /></button>
          </> : <span>{fmt(selRow.start)}</span>}
          <span>{t("วิ (ปรับทีละ 0.05)", "s (0.05 steps)")}</span>
        </> : <span className="text-[var(--ui-muted)]">{t("กดแถบสีส้มเพื่อเลือกชิ้น แล้วลากหรือกด ‹ › เลื่อนเวลา", "Tap an orange bar to pick a piece, then drag or use ‹ › to shift it")}</span>}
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
