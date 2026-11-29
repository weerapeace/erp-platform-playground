"use client";

/**
 * แผงของกรอบโซนบนกระดาน (เลือกกรอบแล้วโผล่ · PC = แผงลอยขวา · มือถือ = แผ่นล่างจอ) — เจ้าของเลือก 2026-11-29
 *   โซนเลือกรายการ (pick): ชิปกดเลือก (เพิ่ม/แก้/ลบตัวเลือกเฉพาะกระดานนี้) · พิมพ์ข้อความ · เลือกโทนสี
 *   โซน Shot list (shots): เลือกจากคลัง Video Shot · วางลิงก์ใหม่แล้วตัดช่วง (เก็บเข้าคลังด้วย = แบบ A) · ติ๊กถ่ายแล้ว · ลากสลับ · ลบ (ย้อนกลับได้) · เล่นเฉพาะช่วง
 *   ค่าเก็บใน customData.zoneValue ของกรอบ (ผู้เรียกบันทึก + วาดสรุปในกรอบ) · ตรรกะ = lib/board-section-templates
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { VideoSegmentPlayer } from "@/components/video-segment";
import { ShotPickerModal } from "@/app/misc/learn/shots/shot-picker";
import { ShotEditor } from "@/app/misc/learn/shots/shot-editor";
import { useShots, useShotWrite, type ShotDraft } from "@/app/misc/learn/shots/use-shots";
import { parseTimeText } from "@/lib/learn";
import { parseShotLink, SHOT_PLATFORMS, sizeLabel, moveLabel, type VideoShot } from "@/lib/video-shot";
import { MAX_TONES, ZONE_SHOTS_MAX, newId, zonePickOptions, zoneShotRange, type SectionKind, type SectionPick, type ZoneShot, type ZoneValue } from "@/lib/board-section-templates";

export type ZonePanelProps = {
  name: string;
  kind: Extract<SectionKind, "pick" | "shots">;
  pick: SectionPick | null;
  value: ZoneValue;
  readOnly?: boolean;
  onChange: (next: ZoneValue) => void;
  onClose: () => void;
};

const chipCls = (on: boolean) => `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] ${on ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

export function ZonePanel(p: ZonePanelProps) {
  const t = useT();
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 max-h-[70vh] overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-3 shadow-2xl sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-24 sm:max-h-[calc(100vh-8rem)] sm:w-[340px] sm:rounded-2xl">
      <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-slate-200 sm:hidden" />
      <div className="mb-2 flex items-center gap-2">
        <Icon value={p.kind === "shots" ? "i:movie" : "i:list-check"} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{p.name}</span>
        <button type="button" onClick={p.onClose} className="h-7 w-7 rounded-lg text-slate-400 hover:bg-slate-100" aria-label={t("ปิด", "Close")}><Icon value="i:x" /></button>
      </div>
      {p.kind === "pick" && p.pick ? <PickBody {...p} pick={p.pick} /> : <ShotsBody {...p} />}
    </div>
  );
}

/** ข้อความพิมพ์ — บันทึกเมื่อหยุดพิมพ์ 0.7 วิ / ออกจากช่อง (ไม่บันทึกทุกตัวอักษร) */
function DebouncedText({ value, onCommit, placeholder, rows = 4, readOnly }: { value: string; onCommit: (v: string) => void; placeholder: string; rows?: number; readOnly?: boolean }) {
  const [v, setV] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => setV(value), [value]);
  const commit = (x: string) => { if (timer.current) clearTimeout(timer.current); if (x !== value) onCommit(x); };
  return (
    <textarea value={v} rows={rows} readOnly={readOnly} placeholder={placeholder}
      onChange={(e) => { const x = e.target.value; setV(x); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => commit(x), 700); }}
      onBlur={() => commit(v)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[13px]" />
  );
}

function PickBody({ pick, value, onChange, readOnly }: ZonePanelProps & { pick: SectionPick }) {
  const t = useT();
  const toast = useToast();
  const [add, setAdd] = useState(pick.mode === "tone" ? "#8a6a4f" : "");
  const [editing, setEditing] = useState<string | null>(null);

  if (pick.mode === "text") {
    return <DebouncedText value={value.text ?? ""} readOnly={readOnly} rows={6} placeholder={t("พิมพ์ได้เลย เช่น เรื่องย่อ ไอเดีย เพลงที่อยากใช้", "Type here, e.g. story, idea, music")} onCommit={(text) => onChange({ ...value, text })} />;
  }

  if (pick.mode === "tone") {
    const chosen = value.tones ?? [];
    const opts = [...new Set([...zonePickOptions(pick, value), ...chosen])];
    const toggle = (c: string) => {
      if (readOnly) return;
      if (chosen.includes(c)) onChange({ ...value, tones: chosen.filter((x) => x !== c) });
      else if (chosen.length >= MAX_TONES) toast.warning(t(`เลือกได้สูงสุด ${MAX_TONES} โทน`, `Up to ${MAX_TONES} tones`));
      else onChange({ ...value, tones: [...chosen, c] });
    };
    return (
      <div className="space-y-2">
        <p className="text-[11px] text-slate-500">{t(`กดเลือกโทน (สูงสุด ${MAX_TONES}) · เลือกแล้วขึ้นเป็นแถบสีในกรอบ`, `Tap tones (up to ${MAX_TONES}) · chosen tones show as swatches in the zone`)}</p>
        <div className="flex flex-wrap gap-1.5">
          {opts.map((c) => (
            <button key={c} type="button" onClick={() => toggle(c)} title={c} aria-pressed={chosen.includes(c)}
              className={`h-8 w-8 rounded-lg border-2 ${chosen.includes(c) ? "border-violet-600 ring-2 ring-violet-200" : "border-white shadow-[0_0_0_1px_#cbd5e1]"}`} style={{ background: c }} />
          ))}
        </div>
        {!readOnly && (
          <div className="flex items-center gap-1.5">
            <input type="color" value={add} onChange={(e) => setAdd(e.target.value)} className="h-8 w-11 cursor-pointer rounded border border-slate-200" aria-label={t("สีเอง", "Custom colour")} />
            <button type="button" onClick={() => { const c = add.toLowerCase(); if (!opts.includes(c)) onChange({ ...value, extra: [...(value.extra ?? []), c], tones: chosen.length < MAX_TONES ? [...chosen, c] : chosen }); }}
              className="h-8 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">＋ {t("สีเอง", "Custom colour")}</button>
            {chosen.length > 0 && <button type="button" onClick={() => { const prev = value; onChange({ ...value, tones: [] }); toast.undo(t("ล้างโทนที่เลือกแล้ว", "Cleared tones"), () => onChange(prev)); }} className="ml-auto text-[11px] text-slate-500 hover:underline">{t("ล้าง", "Clear")}</button>}
          </div>
        )}
      </div>
    );
  }

  // ชิป
  const opts = zonePickOptions(pick, value);
  const chosen = new Set(value.chosen ?? []);
  const toggle = (o: string) => { if (readOnly) return; const next = new Set(chosen); if (next.has(o)) next.delete(o); else next.add(o); onChange({ ...value, chosen: opts.filter((x) => next.has(x)) }); };
  const addOpt = () => {
    const v = add.trim().slice(0, 40);
    if (!v || opts.includes(v)) return;
    onChange({ ...value, extra: [...(value.extra ?? []), v], hidden: (value.hidden ?? []).filter((x) => x !== v), chosen: [...(value.chosen ?? []), v] });
    setAdd("");
  };
  const removeOpt = (o: string) => {
    const prev = value;
    const fromTpl = pick.options.includes(o);
    onChange({ ...value, chosen: (value.chosen ?? []).filter((x) => x !== o), extra: (value.extra ?? []).filter((x) => x !== o), hidden: fromTpl ? [...(value.hidden ?? []), o] : value.hidden });
    toast.undo(t(`ลบตัวเลือก “${o}” ในกระดานนี้แล้ว`, `Removed option “${o}” on this board`), () => onChange(prev));
  };
  const renameOpt = (o: string, v: string) => {
    v = v.trim().slice(0, 40); setEditing(null);
    if (!v || v === o || opts.includes(v)) return;
    const fromTpl = pick.options.includes(o);
    onChange({
      ...value,
      extra: [...(value.extra ?? []).map((x) => (x === o ? v : x)), ...(fromTpl ? [v] : [])],
      hidden: fromTpl ? [...(value.hidden ?? []), o] : value.hidden,
      chosen: (value.chosen ?? []).map((x) => (x === o ? v : x)),
    });
  };
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-slate-500">{t("กดเลือกได้หลายอัน · ดับเบิลคลิกคำ = แก้ · × = ลบ (เฉพาะกระดานนี้ ย้อนกลับได้)", "Tap to choose (multi) · double-click to rename · × removes (this board only, undoable)")}</p>
      <div className="flex flex-wrap gap-1">
        {opts.map((o) => editing === o ? (
          <input key={o} autoFocus defaultValue={o} className="h-7 w-32 rounded-full border border-violet-300 px-2 text-[12px]"
            onBlur={(e) => renameOpt(o, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(null); }} />
        ) : (
          <span key={o} className={chipCls(chosen.has(o))}>
            <button type="button" onClick={() => toggle(o)} onDoubleClick={() => !readOnly && setEditing(o)} aria-pressed={chosen.has(o)}>{chosen.has(o) && "✓ "}{o}</button>
            {!readOnly && <button type="button" onClick={() => removeOpt(o)} className="text-slate-400 hover:text-rose-600" aria-label={t("ลบตัวเลือก", "Remove option")}>×</button>}
          </span>
        ))}
        {!opts.length && <span className="text-[12px] text-slate-400">{t("ยังไม่มีตัวเลือก — เพิ่มด้านล่าง", "No options yet — add one below")}</span>}
      </div>
      {!readOnly && (
        <div className="flex gap-1.5">
          <input value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addOpt(); }} placeholder={t("เพิ่มตัวเลือก", "Add an option")} className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-[13px]" />
          <button type="button" onClick={addOpt} className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50">＋ {t("เพิ่ม", "Add")}</button>
        </div>
      )}
      <p className="pt-1 text-[11px] text-slate-500">{t("หรือพิมพ์เพิ่มเติม", "Or add a note")}</p>
      <DebouncedText value={value.text ?? ""} readOnly={readOnly} rows={2} placeholder={t("เช่น เงียบ สงบ ลมแรง", "e.g. calm, windy")} onCommit={(text) => onChange({ ...value, text })} />
    </div>
  );
}

const fromLibrary = (s: VideoShot): ZoneShot => ({ id: newId(), url: s.url, title: s.title, start: s.start_sec, end: s.end_sec, size: s.shot_size, move: s.camera_move, shotId: s.id });

function ShotsBody({ value, onChange, readOnly }: ZonePanelProps) {
  const t = useT();
  const toast = useToast();
  const shots = value.shots ?? [];
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);   // ลิงก์ที่จะเพิ่ม ("" = ว่าง)
  const [link, setLink] = useState("");
  const [playId, setPlayId] = useState<string | null>(null);
  const lib = useShots(false);
  const write = useShotWrite(lib.reload);
  const set = (next: ZoneShot[]) => onChange({ ...value, shots: next });
  const dnd = useDragReorder((from, to) => set(moveItem(shots, from, to)));
  const full = shots.length >= ZONE_SHOTS_MAX;

  const addShot = (s: ZoneShot) => { if (full) { toast.warning(t(`ใส่ได้สูงสุด ${ZONE_SHOTS_MAX} ช็อต`, `Up to ${ZONE_SHOTS_MAX} shots`)); return; } set([...shots, s]); };
  const remove = (i: number) => { const prev = shots; set(shots.filter((_, j) => j !== i)); toast.undo(t(`เอาช็อต “${prev[i].title}” ออกแล้ว`, `Removed shot “${prev[i].title}”`), () => set(prev)); };
  // วางลิงก์ใหม่ → ป๊อปเพิ่มช็อตของคลัง (ตัดช่วง/ดูตัวอย่าง) → เก็บเข้าคลังด้วย (แบบ A) แล้วใส่ในโซน · ไม่มีสิทธิ์เขียนคลัง = ใส่แค่ในกระดานนี้
  const onSaveNew = async (d: ShotDraft): Promise<boolean> => {
    const saved = await write.create(d);
    if (saved) { addShot(fromLibrary(saved)); return true; }
    const url = (d.url ?? "").trim();
    if (!parseShotLink(url)) return false;
    addShot({ id: newId(), url, title: (d.title ?? "").trim() || t("ช็อต", "Shot"), start: parseTimeText(d.start_sec), end: parseTimeText(d.end_sec), size: d.shot_size ?? null, move: d.camera_move ?? null });
    toast.info(t("เก็บเข้าคลังไม่ได้ — ใส่ไว้ในกระดานนี้แทน", "Couldn't save to the library — added to this board only"));
    return true;
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-[12px] text-slate-500">
        <span>{t(`${shots.filter((s) => s.done).length}/${shots.length} ถ่ายแล้ว`, `${shots.filter((s) => s.done).length}/${shots.length} filmed`)}</span>
      </div>
      <div className="space-y-1.5">
        {shots.map((s, i) => {
          const pl = parseShotLink(s.url);
          const meta = pl ? SHOT_PLATFORMS[pl.platform] : null;
          const range = zoneShotRange(s);
          return (
            <div key={s.id} {...dnd.rowProps(i)} className={`rounded-lg border border-slate-200 bg-white p-1.5 ${dnd.rowCls(i)}`}>
              <div className="flex items-start gap-1.5">
                {!readOnly && <DragHandle {...dnd.handleProps(i)} title={t("ลากเพื่อสลับลำดับ", "Drag to reorder")} />}
                <input type="checkbox" checked={!!s.done} disabled={readOnly} className="mt-1 accent-violet-600" aria-label={t("ถ่ายแล้ว", "Filmed")}
                  onChange={(e) => set(shots.map((x, j) => (j === i ? { ...x, done: e.target.checked || undefined } : x)))} />
                <button type="button" onClick={() => setPlayId(playId === s.id ? null : s.id)} className="min-w-0 flex-1 text-left">
                  <span className={`block truncate text-[12.5px] font-medium ${s.done ? "text-slate-400 line-through" : "text-slate-800"}`}>{i + 1}. {s.title}</span>
                  <span className="mt-0.5 flex flex-wrap gap-1 text-[10.5px]">
                    {meta && <span className="rounded-full bg-slate-800 px-1.5 text-white">{meta.label}</span>}
                    {range && <span className="rounded-full bg-amber-50 px-1.5 text-amber-800">{meta?.segment === "none" ? t(`ดู ${range}`, `Watch ${range}`) : range}</span>}
                    {sizeLabel(s.size) && <span className="rounded-full bg-slate-100 px-1.5 text-slate-600">{sizeLabel(s.size)}</span>}
                    {moveLabel(s.move) && <span className="rounded-full bg-slate-100 px-1.5 text-slate-600">{moveLabel(s.move)}</span>}
                  </span>
                </button>
                <button type="button" onClick={() => setPlayId(playId === s.id ? null : s.id)} className="h-7 w-7 rounded-lg text-slate-500 hover:bg-slate-100" title={t("เล่นเฉพาะช่วง", "Play the trimmed range")}><Icon value={playId === s.id ? "i:player-pause" : "i:player-play"} /></button>
                {!readOnly && <button type="button" onClick={() => remove(i)} className="h-7 w-7 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600" title={t("เอาออก (ย้อนกลับได้)", "Remove (undoable)")}><Icon value="i:trash" /></button>}
              </div>
              {playId === s.id && (
                <div className="mt-1.5">
                  <VideoSegmentPlayer url={s.url} start={s.start} end={s.end} title={s.title} autoLoad />
                  {meta && meta.segment !== "full" && <p className="mt-1 text-[10.5px] text-slate-500">{meta.note}</p>}
                </div>
              )}
            </div>
          );
        })}
        {!shots.length && <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-[12px] text-slate-400">{t("ยังไม่มีช็อต — เลือกจากคลัง หรือวางลิงก์คลิป", "No shots yet — pick from the library or paste a clip link")}</p>}
      </div>
      {!readOnly && (
        <div className="space-y-1.5 border-t border-slate-100 pt-2">
          <button type="button" onClick={() => setPicking(true)} disabled={full} className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            <Icon value="i:books" />{t("เลือกจากคลัง Video Shot", "Pick from the Video Shot library")}
          </button>
          <div className="flex gap-1.5">
            <input value={link} onChange={(e) => setLink(e.target.value)} placeholder={t("วางลิงก์ IG / TikTok / Pinterest / YouTube", "Paste an IG / TikTok / Pinterest / YouTube link")}
              onKeyDown={(e) => { if (e.key === "Enter" && link.trim()) { setAdding(link.trim()); setLink(""); } }}
              className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-[12.5px]" />
            <button type="button" disabled={full} onClick={() => { setAdding(link.trim()); setLink(""); }} className="h-9 rounded-lg bg-violet-600 px-3 text-[12.5px] font-medium text-white hover:bg-violet-700 disabled:opacity-40">{t("ตัดช่วง", "Trim")}</button>
          </div>
          <p className="text-[10.5px] text-slate-400">{t("ช็อตใหม่เก็บเข้าคลัง Video Shot ด้วย (ใช้ซ้ำงานหน้าได้) · YouTube/TikTok เล่นเฉพาะช่วง · IG/Pinterest เล่นทั้งคลิป + ป้ายบอกช่วง", "New shots are saved to the library too · YouTube/TikTok play only the range · IG/Pinterest play the whole clip with a range label")}</p>
        </div>
      )}
      {picking && <ShotPickerModal onClose={() => setPicking(false)} onPick={(s) => { addShot(fromLibrary(s)); setPicking(false); }} />}
      {adding !== null && <ShotEditor shot={null} lists={lib.lists} initialUrl={adding} onClose={() => setAdding(null)} onSave={onSaveNew} />}
    </div>
  );
}
