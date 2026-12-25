"use client";
/** ไทม์ไลน์ 1 แถวต่อข้อต่อ — แตะแถบเวลา = ไปเวลานั้น · แตะ/ลากเพชร = เลือก/ย้ายจังหวะ */
import { useRef, useState, type PointerEvent as RPE } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { FACES, type PuppetDoc } from "@/lib/puppet2d/types";
import { useClockPlaying, useClockTime, type Clock } from "./clock";
import { btnLine } from "./ui";

export type KeySel = { row: string; t: number } | null;
const LABEL_W = 92;

export function Timeline({ doc, clock, sel, selBone, canEdit, onSel, onSelBone, onAdd, onDelete, onMove }: {
  doc: PuppetDoc; clock: Clock; sel: KeySel; selBone: string | null; canEdit: boolean;
  onSel: (s: KeySel) => void; onSelBone: (id: string) => void; onAdd: () => void; onDelete: () => void; onMove: (row: string, from: number, to: number) => void;
}) {
  const t = useT(), [all, setAll] = useState(false);
  const playing = useClockPlaying(clock);
  const areaRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; row: string | null; from: number; x: number; moved: boolean } | null>(null);
  const timeAt = (x: number) => { const r = areaRef.current!.getBoundingClientRect(); return Math.max(0, Math.min(doc.dur, ((x - r.left - LABEL_W) / (r.width - LABEL_W)) * doc.dur)); };
  const snap = (v: number) => Math.round(v * 20) / 20;

  const rows: { id: string; label: string; times: { t: number; hint?: string }[] }[] = [
    { id: "@face", label: t("สีหน้า", "Face"), times: doc.faces.map((f) => { const d = FACES.find((x) => x.key === f.face)!; return { t: f.t, hint: t(d.th, d.en) }; }) },
    { id: "@", label: t("เลื่อนทั้งตัว", "Whole figure"), times: [...new Set([...(doc.tracks["@x"] ?? []), ...(doc.tracks["@y"] ?? [])].map((x) => x.t))].map((x) => ({ t: x })) },
    ...doc.bones.map((b) => ({ id: b.id, label: t(b.name, b.name_en || b.name), times: (doc.tracks[b.id] ?? []).map((x) => ({ t: x.t, hint: `${Math.round(x.v)}°` })) })),
  ].filter((r) => all || r.times.length || selBone === r.id || r.id.startsWith("@"));

  const down = (e: RPE, row: string | null, from: number) => {
    if (e.button !== 0) return;
    e.stopPropagation(); clock.stop();
    try { areaRef.current!.setPointerCapture(e.pointerId); } catch { /* สคริปต์ */ }
    drag.current = { id: e.pointerId, row, from, x: e.clientX, moved: false };
    if (row) { onSel({ row, t: from }); clock.seek(from); } else { onSel(null); clock.seek(timeAt(e.clientX)); }
  };
  const move = (e: RPE) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return;
    if (!d.row) { clock.seek(timeAt(e.clientX)); return; }
    if (!d.moved && Math.abs(e.clientX - d.x) < 4) return;
    d.moved = true; clock.seek(snap(timeAt(e.clientX)));
  };
  const up = (e: RPE) => {
    const d = drag.current; if (!d || d.id !== e.pointerId) return; drag.current = null;
    if (d.row && d.moved && canEdit && e.type !== "pointercancel") { const to = Math.min(snap(timeAt(e.clientX)), Math.round((doc.dur - 0.01) * 100) / 100); if (to !== d.from) { onMove(d.row, d.from, to); onSel({ row: d.row, t: to }); } }
  };
  const marks = Array.from({ length: Math.floor(doc.dur / (doc.dur > 4 ? 1 : 0.5)) + 1 }, (_, i) => i * (doc.dur > 4 ? 1 : 0.5));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 p-2">
        <button type="button" className={btnLine} onClick={() => (playing ? clock.stop() : clock.play())} aria-pressed={playing}><Icon name={playing ? "player-pause" : "player-play"} /> {playing ? t("หยุด", "Pause") : t("เล่น", "Play")}</button>
        <TimeText clock={clock} dur={doc.dur} />
        <span className="flex-1" />
        <button type="button" className={btnLine} aria-pressed={all} onClick={() => setAll((v) => !v)}>{all ? t("เฉพาะที่ขยับ", "Moving only") : t("ทุกข้อ", "All joints")}</button>
        <button type="button" className={btnLine} disabled={!canEdit} onClick={onAdd} title={t("จำท่าของข้อต่อที่เลือก ณ เวลานี้ (ไม่เลือก = ทุกข้อที่มีจังหวะแล้ว)", "Store the selected joint's pose here (none selected = every joint that has keys)")}><Icon name="plus" /> {t("จังหวะ", "Key")}</button>
        <button type="button" className={btnLine} disabled={!canEdit || !sel} onClick={onDelete} aria-label={t("ลบจังหวะที่เลือก", "Delete key")}><Icon name="trash" /> <span className="hidden sm:inline">{t("ลบจังหวะที่เลือก", "Delete key")}</span></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-[var(--ui-border-soft)] px-2 pb-2">
        <div ref={areaRef} className="relative touch-pan-y select-none pr-3" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className="sticky top-0 z-20 flex h-7 cursor-pointer bg-[var(--ui-panel)]" style={{ touchAction: "none" }} onPointerDown={(e) => down(e, null, 0)}>
            <div style={{ width: LABEL_W }} className="shrink-0" />
            <div className="relative flex-1">{marks.map((m) => <span key={m} className="absolute top-1 -translate-x-1/2 text-[11px] tabular-nums text-[var(--ui-text-3)]" style={{ left: `${(m / doc.dur) * 100}%` }}>{m}</span>)}</div>
          </div>
          {rows.map((r) => (
            <div key={r.id} className={`flex h-8 items-center border-t border-[var(--ui-border-soft)] ${selBone === r.id ? "bg-[var(--ui-accent-soft)]" : ""}`}>
              <button type="button" style={{ width: LABEL_W }} className="h-full shrink-0 truncate pr-2 text-left text-[12px] text-[var(--ui-text)]" onClick={() => onSelBone(r.id)} title={r.label}>{r.label}</button>
              <div className="relative h-full flex-1 cursor-pointer" onPointerDown={(e) => { onSelBone(r.id); down(e, null, 0); }}>
                <div className="absolute inset-x-0 top-1/2 h-px bg-[var(--ui-border)]" />
                {r.times.map((x) => { const on = sel?.row === r.id && Math.abs(sel.t - x.t) < 0.02; return (
                  <button key={x.t} type="button" aria-label={`${r.label} ${x.t} ${t("วินาที", "s")}${x.hint ? ` · ${x.hint}` : ""}`} aria-pressed={on} title={`${x.t} ${t("วิ", "s")}${x.hint ? ` · ${x.hint}` : ""}`}
                    className="absolute top-1/2 z-10 grid h-8 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center" style={{ left: `${(x.t / doc.dur) * 100}%`, touchAction: "none" }}
                    onPointerDown={(e) => { onSelBone(r.id); down(e, r.id, x.t); }}>
                    <span className={`rotate-45 rounded-[2px] border border-white ${on ? "h-3.5 w-3.5 bg-blue-600" : "h-3 w-3 bg-orange-600"}`} /></button>); })}
              </div>
            </div>
          ))}
          <Playhead clock={clock} dur={doc.dur} />
        </div>
      </div>
    </div>
  );
}
function TimeText({ clock, dur }: { clock: Clock; dur: number }) {
  const t = useT(), v = useClockTime(clock);
  return <span className="text-[12px] tabular-nums text-[var(--ui-text-2)]">{v.toFixed(2)} / {dur} {t("วิ", "s")}</span>;
}
function Playhead({ clock, dur }: { clock: Clock; dur: number }) {
  const v = useClockTime(clock);
  return <div className="pointer-events-none absolute bottom-0 top-0 z-30" style={{ left: LABEL_W, right: 12 }}><div className="absolute bottom-0 top-0 w-0.5 -translate-x-1/2 bg-blue-600" style={{ left: `${(v / dur) * 100}%` }} /></div>;
}
