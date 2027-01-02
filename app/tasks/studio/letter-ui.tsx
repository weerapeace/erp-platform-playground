"use client";

/**
 * 🔤 Creative Studio รอบ 20 — หน้าจอชุดตัวอักษร (เจ้าของเลือกแบบ A + ข้อเสนอ 1–5 · 2026-12-27)
 *   LetterCheckModal = ตรวจ/แก้ชื่อตัว (ข้อ 1) · WordModal = พิมพ์คำ ระยะห่าง ขนาด กล่อง/เส้น (ข้อ 2 3 5) · LetterLibraryModal = คลัง ลบ/กู้คืน (ข้อ 4)
 *   กติกา = lib/letter-set · วาด = word-render.ts
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { ERPFormField, ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { ChoiceLabel } from "@/components/choice";
import { SaveButton } from "@/components/save-button";
import { RangeInput } from "@/components/range-input";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useCardFonts } from "@/components/card-designer/preview";
import { GAP_DEFAULT, GAP_MAX, GAP_MIN, WORD_LINES, WORD_MAX, cleanWordText, fallbackChars, missingChars, renameGlyph, type LetterSet, type LetterSetRow, type WordSpec } from "@/lib/letter-set";
import { studioWrite } from "./use-studio";
import { ScrollTabs } from "@/components/scroll-tabs";
import { AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import { LETTER_SHEET_KEY, LETTER_SHEET_PROMPT_DEFAULT } from "@/lib/letter-sheet-prompt";
import { useMediaQuery } from "@/lib/use-media-query";
import { readLetterSheet } from "./letter-sheet";
import { drawWord, sheetUrl, storedSet, type DrawnWord } from "./word-render";

const btn = "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const API = "/api/studio/letter-sets";
const atlasVar = (s: LetterSet) => ({ "--sheet": `url("${sheetUrl(s.src)}")` }) as React.CSSProperties;
/** รูปตัวเดียวตัดจากแผ่น (แม่ต้องใส่ atlasVar) */
function Cut({ s, b, size = 40 }: { s: LetterSet; b: readonly number[]; size?: number }) {
  const k = Math.min(size / b[2], size / b[3]);
  return <span aria-hidden className="block" style={{ width: b[2] * k, height: b[3] * k, backgroundImage: "var(--sheet)", backgroundSize: `${s.w * k}px ${s.h * k}px`, backgroundPosition: `${-b[0] * k}px ${-b[1] * k}px`, backgroundRepeat: "no-repeat" }} />;
}
const show = (c: string) => (c ? c : "?");

// ── ข้อ 1: ตรวจตัวอักษรก่อนใช้ ──
export function LetterCheckModal({ set, onSave, onClose }: { set: LetterSet; onSave: (next: LetterSet) => void | Promise<void>; onClose: () => void }) {
  const t = useT();
  const [g, setG] = useState(set.g), [parts, setParts] = useState(set.parts), [at, setAt] = useState<number | null>(null);
  const [past, setPast] = useState<{ g: LetterSet["g"]; parts: LetterSet["parts"] }[]>([]);
  const change = (next: { g?: LetterSet["g"]; parts?: LetterSet["parts"] }) => { setPast((p) => [...p.slice(-30), { g, parts }]); if (next.g) setG(next.g); if (next.parts) setParts(next.parts); };
  const undo = () => { const b = past[past.length - 1]; if (!b) return; setPast(past.slice(0, -1)); setG(b.g); setParts(b.parts); setAt(null); };
  const miss = missingChars({ g }), unknown = g.filter((x) => !x[0]).length;
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, [at]);
  return (
    <ERPModal open size="lg" title={t("ตรวจตัวอักษร", "Check the letters")} onClose={onClose} hasUnsavedChanges={past.length > 0}
      footer={<div className="flex items-center justify-end gap-2"><button type="button" className={`${btn} mr-auto`} disabled={!past.length} onClick={undo}><Icon name="undo" /> {t("ย้อนกลับ", "Undo")}</button>
        <button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button><SaveButton disabled={!g.length} onSave={async () => { await onSave({ ...set, g, parts }); }} label={t("ใช้ชุดนี้", "Use this set")} /></div>}>
      <div className="space-y-3" style={atlasVar(set)}>
        <p className="text-[13px] text-slate-600"><b className="font-semibold text-slate-800">{t(`อ่านได้ ${g.filter((x) => x[0]).length} ตัว`, `${g.filter((x) => x[0]).length} letters read`)}</b> · {t("แตะตัวที่ชื่อไม่ตรงกับรูป แล้วพิมพ์ตัวที่ถูก ถ้าตัวนั้นมีอยู่แล้ว ระบบสลับชื่อให้", "Tap a letter whose name is wrong and type the right one. If it's already used, the two swap")}</p>
        {(miss || unknown > 0) && <p className="rounded-lg bg-amber-50 p-2 text-[13px] text-amber-800">{[miss && t(`ยังไม่มี: ${[...miss].join(" ")}`, `Missing: ${[...miss].join(" ")}`), unknown > 0 && t(`ไม่รู้ว่าเป็นตัวอะไร ${unknown} ตัว`, `${unknown} unknown`)].filter(Boolean).join(" · ")}</p>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(60px,1fr))] gap-1.5">
          {g.map((x, i) => at === i ? (
            <div key={i} className="space-y-1 rounded-lg border-2 border-violet-500 p-1">
              <div className="flex h-11 items-center justify-center rounded bg-slate-200"><Cut s={set} b={x.slice(1) as number[]} size={36} /></div>
              <input ref={input} value={x[0]} aria-label={t("ตัวนี้คือ", "This letter is")} onChange={(e) => { change({ g: renameGlyph(g, i, e.target.value) }); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setAt(i + 1 < g.length ? i + 1 : null); } }} className="h-8 w-full rounded border border-slate-300 text-center text-sm" />
              <button type="button" className="flex w-full items-center justify-center gap-1 text-[12px] text-rose-600" onClick={() => { change({ g: g.filter((_, k) => k !== i) }); setAt(null); }}><Icon name="trash" /> {t("ลบ", "Delete")}</button>
            </div>
          ) : (
            <button key={i} type="button" onClick={() => setAt(i)} aria-label={t(`แก้ตัว ${show(x[0])}`, `Edit ${show(x[0])}`)} className={`rounded-lg border p-1 hover:border-violet-400 ${x[0] ? "border-slate-200" : "border-amber-400"}`}>
              <span className="flex h-11 items-center justify-center rounded bg-slate-200"><Cut s={set} b={x.slice(1) as number[]} size={36} /></span>
              <span className="mt-0.5 block text-center text-[13px] text-slate-700">{show(x[0])}</span>
            </button>
          ))}
        </div>
        {parts.length > 0 && <div className="space-y-1.5"><ChoiceLabel>{t("กล่องและเส้น", "Boxes and lines")}</ChoiceLabel>
          <div className="flex flex-wrap gap-2">{parts.map((p, i) => (
            <div key={i} className="w-32 space-y-1 rounded-lg border border-slate-200 p-1.5"><div className="flex h-14 items-center justify-center rounded bg-slate-200"><Cut s={set} b={p.b} size={p.b[2] > p.b[3] ? 100 : 48} /></div>
              <div className="flex items-center gap-1"><ERPSelect value={p.k} aria-label={t("ใช้เป็น", "Use as")} className="h-8 text-[12px]" options={[{ value: "box", label: t("กล่อง", "Box") }, { value: "line", label: t("เส้นใต้", "Underline") }]} onChange={(e) => change({ parts: parts.map((q, k) => (k === i ? { ...q, k: e.target.value as "box" | "line" } : q)) })} />
                <button type="button" aria-label={t("ลบชิ้นนี้", "Delete this")} className="p-1 text-slate-400 hover:text-rose-600" onClick={() => change({ parts: parts.filter((_, k) => k !== i) })}><Icon name="trash" /></button></div></div>
          ))}</div></div>}
      </div>
    </ERPModal>
  );
}

// ── คลังชุดตัวอักษร (ข้อ 4) ──
export function useLetterLibrary(on: boolean, trash = false) {
  const [rows, setRows] = useState<LetterSetRow[] | null>(null), [edit, setEdit] = useState(false), [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const me = ++turn.current;   // สลับคลัง ↔ ถังขยะเร็ว ๆ = ใช้ผลล่าสุดเท่านั้น
    setError(null);
    try {
      const res = await apiFetch(`${API}${trash ? "?trash=1" : ""}`), j = await res.json() as { data: LetterSetRow[] | null; can?: { edit: boolean }; error: string | null };
      if (!res.ok || j.error) throw new Error(j.error || tr("เปิดคลังชุดตัวอักษรไม่ได้ กรุณาลองใหม่", "Couldn't open the letter sets. Please try again"));
      if (me === turn.current) { setRows(j.data ?? []); setEdit(!!j.can?.edit); }
    } catch (e) { if (me === turn.current) setError((e as Error).message || "—"); }
  }, [trash]);
  useEffect(() => { if (on) { setRows(null); void load(); } }, [on, load]);
  return { rows, edit, error, load };
}
export async function saveLetterSet(set: LetterSet, name: string, brandId: string | null): Promise<LetterSetRow> {
  const s = await storedSet(set);
  return (await studioWrite<{ data: LetterSetRow }>(API, "POST", { name, brand_id: brandId, data: { src: s.src, w: s.w, h: s.h, cap: s.cap, ink: s.ink, g: s.g, parts: s.parts } })).data;
}
export const dropLetterSet = (id: string) => studioWrite(`${API}/${id}`, "DELETE");

export function LetterSaveModal({ set, brandId, defaultName, onClose, onSaved }: { set: LetterSet; brandId: string | null; defaultName: string; onClose: () => void; onSaved?: (r: LetterSetRow) => void }) {
  const t = useT(), toast = useToast();
  const [name, setName] = useState(defaultName);
  return (
    <ERPModal open size="sm" title={t("เก็บชุดตัวอักษรเข้าคลัง", "Save the letter set")} onClose={onClose} hasUnsavedChanges={name !== defaultName}
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button><SaveButton disabled={!name.trim()} onSave={async () => {
        try { const row = await saveLetterSet(set, name.trim(), brandId); onSaved?.(row); onClose(); toast.undo(t(`เก็บ "${row.name}" แล้ว`, `Saved "${row.name}"`), async () => { await dropLetterSet(row.id); }); }
        catch (e) { toast.error((e as Error).message); }
      }} /></div>}>
      <ERPFormField label={t("ชื่อชุด", "Name")}><ERPInput value={name} maxLength={80} onChange={(e) => setName(e.target.value)} error={!name.trim()} /></ERPFormField>
    </ERPModal>
  );
}

export function LetterLibraryModal({ brandId, onPick, onClose }: { brandId: string | null; onPick: (r: LetterSetRow) => void; onClose: () => void }) {
  const t = useT(), toast = useToast();
  const [trash, setTrash] = useState(false), [checking, setChecking] = useState<LetterSetRow | null>(null), [naming, setNaming] = useState<{ id: string; v: string } | null>(null);
  const lib = useLetterLibrary(true, trash), reload = () => lib.load();
  const run = async (job: () => Promise<unknown>) => { try { await job(); await reload(); return true; } catch (e) { toast.error((e as Error).message); return false; } };
  const patch = (id: string, body: unknown) => studioWrite(`${API}/${id}`, "PATCH", body);
  const rename = async (r: LetterSetRow) => { const v = naming?.v.trim(); setNaming(null); if (v && v !== r.name && await run(() => patch(r.id, { name: v }))) toast.undo(t("เปลี่ยนชื่อแล้ว", "Renamed"), () => void run(() => patch(r.id, { name: r.name }))); };
  const remove = async (r: LetterSetRow) => { if (await run(() => dropLetterSet(r.id))) toast.undo(t(`ย้าย "${r.name}" ไปถังขยะแล้ว คำที่วางไว้แล้วไม่หาย`, `Moved "${r.name}" to trash. Words already placed stay`), () => void run(() => patch(r.id, { restore: true }))); };
  const rows = [...(lib.rows ?? [])].sort((a, b) => Number(b.brand_id === brandId) - Number(a.brand_id === brandId));
  return (
    <ERPModal open size="lg" title={trash ? t("ถังขยะชุดตัวอักษร", "Letter set trash") : t("คลังชุดตัวอักษร", "Letter sets")} onClose={onClose}
      footer={<button type="button" className={btn} onClick={() => setTrash((v) => !v)}>{trash ? <><Icon name="arrow-left" /> {t("กลับไปคลัง", "Back to library")}</> : <><Icon name="trash" /> {t("ถังขยะ", "Trash")}</>}</button>}>
      {lib.error ? <ErrorState title={t("เปิดคลังไม่ได้", "Couldn't open the library")} hint={lib.error} onRetry={() => void reload()} /> : !lib.rows ? <LoadingState variant="cards" rows={2} />
        : !rows.length ? <EmptyState icon={<Icon name="library" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีชุดตัวอักษร", "No letter sets yet")} hint={trash ? undefined : t("กดแท็บ เพิ่มชุดจากรูป เพื่อทำชุดแรก", "Use the Add from a picture tab to make the first one")} />
        : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{rows.map((r) => (
          <div key={r.id} className="space-y-2 rounded-xl border border-slate-200 p-2.5" style={atlasVar(r.data)}>
            <button type="button" disabled={trash} onClick={() => onPick(r)} aria-label={t(`ใช้ชุด ${r.name}`, `Use ${r.name}`)} className="flex h-20 w-full items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-slate-200 hover:bg-slate-300">{["A", "B", "a", "b", "1", "2"].map((c) => { const x = r.data.g.find((q) => q[0] === c); return x ? <Cut key={c} s={r.data} b={x.slice(1) as number[]} size={38} /> : null; })}</button>
            {naming?.id === r.id ? <input autoFocus value={naming.v} maxLength={80} aria-label={t("ชื่อชุด", "Name")} onChange={(e) => setNaming({ id: r.id, v: e.target.value })} onBlur={() => void rename(r)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.stopPropagation(); setNaming(null); } }} className="h-8 w-full rounded border border-slate-300 px-2 text-sm" />
              : <p className="truncate text-sm font-medium text-slate-800">{r.name}</p>}
            <div className="flex flex-wrap gap-1.5">{trash ? (lib.edit && <button type="button" className={btn} onClick={() => void run(() => patch(r.id, { restore: true }))}><Icon name="undo" /> {t("กู้คืน", "Restore")}</button>) : <>
              <button type="button" className={btn} onClick={() => onPick(r)}>{t("ใช้ชุดนี้", "Use")}</button>
              {lib.edit && <><button type="button" className={btn} onClick={() => setNaming({ id: r.id, v: r.name })}><Icon name="edit" /> {t("ชื่อ", "Name")}</button>
                <button type="button" className={btn} onClick={() => setChecking(r)}>{t("ตรวจตัว", "Check")}</button>
                <button type="button" className={btn} onClick={() => void remove(r)} aria-label={t(`ลบ ${r.name}`, `Delete ${r.name}`)}><Icon name="trash" /></button></>}</>}</div>
          </div>))}</div>}
      {checking && <LetterCheckModal set={checking.data} onClose={() => setChecking(null)} onSave={async (next) => { const r = checking; if (await run(() => patch(r.id, { data: next }))) { setChecking(null); toast.undo(t("แก้ชุดตัวอักษรแล้ว", "Letter set updated"), () => void run(() => patch(r.id, { data: r.data }))); } }} />}
    </ERPModal>
  );
}

// ── เพิ่มชุดจากรูป: คัดลอกพร้อมป์ → วาดในบัญชี ChatGPT / Gemini ของเราเอง → วางแผ่นกลับ ──
function AddFromPicture({ refImages, onRead }: { /** รูปตัวอย่างของโปรเจกต์ (เลือกแนบได้ 1 รูป) */ refImages: string[]; onRead: (s: LetterSet) => void }) {
  const t = useT(), toast = useToast(), phone = !useMediaQuery("(min-width: 768px)"), ai = useAiPrompt(LETTER_SHEET_KEY);
  const [busy, setBusy] = useState(false), [pick, setPick] = useState(refImages[0] ?? "");
  const read = async (files: File[]) => {
    if (!files[0]) return;
    setBusy(true);
    try {
      const s = await readLetterSheet(files[0]);
      if (s) onRead(s); else toast.warning(t("อ่านตัวอักษรในรูปนี้ไม่ออก พื้นต้องใสหรือเป็นสีเดียว และตัวอักษรไม่ติดกัน", "Couldn't read letters in this image. It needs a clear or plain background and separated letters"));
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-slate-600">{t("คัดลอกพร้อมป์ไปวางใน ChatGPT หรือ Gemini ของคุณเอง แนบรูปที่ชอบสไตล์ตัวหนังสือ แล้วเอาแผ่น A–Z ที่ได้มาวางกลับที่นี่ ไม่เสียค่า AI ของบริษัท", "Copy the prompt into your own ChatGPT or Gemini, attach a picture whose lettering you like, then bring the A–Z sheet back here. No company AI cost")}</p>
      {refImages.length > 1 && <div className="space-y-1"><ChoiceLabel>{t("แนบรูปตัวอย่างไหน", "Attach which picture")}</ChoiceLabel><div className="flex flex-wrap gap-1.5">{refImages.map((u, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <button key={u} type="button" aria-pressed={pick === u} aria-label={t(`รูปตัวอย่าง ${i + 1}`, `Picture ${i + 1}`)} onClick={() => setPick(u)} className={`h-14 w-14 overflow-hidden rounded-lg border-2 ${pick === u ? "border-violet-500" : "border-slate-200"}`}><img src={u} alt="" className="h-full w-full object-cover" /></button>))}</div></div>}
      <AiPromptPanel ai={ai} prompt={ai.template?.trim() || LETTER_SHEET_PROMPT_DEFAULT} images={pick ? [pick] : []} result="image" phone={phone} busy={busy} onFiles={(f) => read(f)} />
      {busy && <LoadingState label={t("กำลังอ่านตัวอักษร…", "Reading the letters…")} />}
    </div>
  );
}

// ── พิมพ์คำ (แบบ A · ข้อ 2 3 5) ──
export type NamedSet = { key: string; name: string; set: LetterSet };
export function WordModal({ sets, initial, brandId, refImages = [], sizable = false, saveLabel, onSave, onClose }: {
  /** ป้ายปุ่มบันทึก (ค่าเริ่ม = วางคำนี้) */ saveLabel?: string;
  /** รูปตัวอย่างให้แนบตอนขอแผ่น A–Z */ refImages?: string[];
  /** ชุดที่มีอยู่แล้ว (ของโปรเจกต์/ในแบบร่าง) — คลังหยิบเพิ่มได้ในป๊อป */ sets: NamedSet[]; initial?: Partial<WordSpec> & { src?: string }; brandId: string | null;
  /** ปรับขนาดได้ (บนผืนผ้าใบ) */ sizable?: boolean;
  onSave: (spec: WordSpec, drawn: DrawnWord, scale: number) => Promise<void>; onClose: () => void;
}) {
  const t = useT(), toast = useToast();
  useCardFonts();
  const [more, setMore] = useState<NamedSet[]>([]), all = useMemo(() => [...sets, ...more.filter((m) => !sets.some((s) => s.key === m.key))], [sets, more]);
  const [key, setKey] = useState(() => (sets.find((s) => s.set.src === initial?.src) ?? sets[0])?.key ?? "");
  const [text, setText] = useState(initial?.text ?? ""), [gap, setGap] = useState(initial?.gap ?? GAP_DEFAULT), [part, setPart] = useState(initial?.part ?? -1), [scale, setScale] = useState(100);
  const [library, setLibrary] = useState(false), [touched, setTouched] = useState(false);
  const [tab, setTab] = useState<"word" | "add">("word"), [reading, setReading] = useState<LetterSet | null>(null), [saving, setSaving] = useState<NamedSet | null>(null);
  const use = (n: NamedSet) => { setMore((m) => [...m.filter((x) => x.key !== n.key), n]); setKey(n.key); setPart(-1); };
  const pickRow = (r: LetterSetRow) => use({ key: `lib:${r.id}`, name: r.name, set: r.data });
  // ยังไม่มีชุดในแบบร่างนี้ → หยิบชุดล่าสุดของแบรนด์จากคลังให้เลย · คลังว่าง = เปิดแท็บเพิ่มชุด
  const lib = useLetterLibrary(!sets.length), started = useRef(false);
  useEffect(() => {
    if (started.current || sets.length || !lib.rows) return;
    started.current = true;
    const r = lib.rows.find((x) => x.brand_id === brandId) ?? lib.rows[0];
    if (r) { const n = { key: `lib:${r.id}`, name: r.name, set: r.data }; setMore((m) => [...m, n]); setKey((k) => k || n.key); } else setTab("add");
  }, [lib.rows, sets.length, brandId]);
  const cur = all.find((s) => s.key === key) ?? null;
  const base = cur?.set ?? null;   // หน้าแม่วาดใหม่ได้เรื่อย ๆ ผูกกับชุด ไม่ผูกกับก้อนที่ห่อ
  const spec: WordSpec | null = useMemo(() => (base ? { ...base, text, gap, part: base.parts[part] ? part : -1 } : null), [base, text, gap, part]);
  const [drawn, setDrawn] = useState<(DrawnWord & { url: string; of: WordSpec }) | null>(null), [fail, setFail] = useState("");
  useEffect(() => {
    if (!spec) return;
    let gone = false;
    const id = setTimeout(() => { drawWord(spec).then((d) => { if (!gone) { setFail(""); setDrawn(d ? { ...d, url: d.canvas.toDataURL(), of: spec } : null); } }, (e) => { if (!gone) { setDrawn(null); setFail((e as Error).message); } }); }, 120);
    return () => { gone = true; clearTimeout(id); };
  }, [spec]);
  const font = spec ? fallbackChars(spec, text) : "", put = <T,>(f: (v: T) => void) => (v: T) => { setTouched(true); f(v); };
  const pickPart = put(setPart);
  return (
    <ERPModal open size="lg" title={initial?.src ? t("แก้คำ", "Edit the word") : t("พิมพ์คำจากชุดตัวอักษร", "Type with your letter set")} onClose={onClose} hasUnsavedChanges={touched}
      footer={<div className="flex justify-end gap-2"><button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <SaveButton disabled={tab !== "word" || !spec || !drawn || drawn.of !== spec} label={saveLabel ?? (initial?.src ? t("ใช้คำนี้", "Update") : t("วางคำนี้", "Place"))} onSave={async () => { if (!spec || !drawn) return; try { await onSave(spec, drawn, scale / 100); } catch (e) { toast.error((e as Error).message); } }} /></div>}>
      <div className="space-y-3" style={cur ? atlasVar(cur.set) : undefined}>
        <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "word" | "add")} ariaLabel={t("ชุดตัวอักษร", "Letter set")} forceMobile={false}
          items={[{ key: "word", label: t("พิมพ์คำ", "Type a word"), icon: "typography" }, { key: "add", label: t("เพิ่มชุดจากรูป", "Add from a picture"), icon: "image" }]} />
        {tab === "add" ? <AddFromPicture refImages={refImages} onRead={setReading} /> : <>
        <div className="flex flex-wrap items-center gap-2">
          {all.length > 0 && <div className="min-w-0 flex-1"><ERPSelect value={key} aria-label={t("ชุดตัวอักษร", "Letter set")} onChange={(e) => { setTouched(true); setKey(e.target.value); setPart(-1); }} options={all.map((s) => ({ value: s.key, label: s.name }))} /></div>}
          <button type="button" className={btn} onClick={() => setLibrary(true)}><Icon name="library" /> {t("จากคลัง", "From library")}</button>
        </div>
        {cur ? <>
          <div className="flex h-44 items-center justify-center overflow-hidden rounded-lg bg-slate-300 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {drawn ? <img src={drawn.url} alt={text} className="max-h-full max-w-full object-contain" /> : <span className="text-[13px] text-slate-600" role="status">{fail || t("พิมพ์คำด้านล่าง", "Type a word below")}</span>}
          </div>
          <label className="block space-y-1"><ChoiceLabel note={t(`กด Enter ขึ้นบรรทัดใหม่ได้ ${WORD_LINES} บรรทัด`, `Press Enter for up to ${WORD_LINES} lines`)}>{t("คำที่อยากได้", "Your word")}</ChoiceLabel>
            <ERPTextarea rows={2} autoFocus={!library} maxLength={WORD_MAX} value={text} onChange={(e) => { setTouched(true); setText(cleanWordText(e.target.value)); }} /></label>
          <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">{cur.set.g.filter((x) => x[0]).map((x, i) => <button key={i} type="button" title={x[0]} aria-label={t(`เพิ่มตัว ${x[0]}`, `Add ${x[0]}`)} onClick={() => { setTouched(true); setText((v) => cleanWordText(v + x[0])); }} className="flex h-9 w-9 items-center justify-center rounded border border-slate-200 bg-slate-200 hover:border-violet-500"><Cut s={cur.set} b={x.slice(1) as number[]} size={24} /></button>)}</div>
          {font && <p className="rounded-lg bg-amber-50 p-2 text-[13px] text-amber-800">{t(`ไม่มีในชุด ใช้ฟอนต์ใกล้เคียงแทน: ${[...font].join(" ")}`, `Not in this set, using a similar font: ${[...font].join(" ")}`)}</p>}
          <div className={`grid gap-3 ${sizable ? "sm:grid-cols-2" : ""}`}>
            <RangeInput label={t("ระยะห่างตัวอักษร", "Letter spacing")} min={GAP_MIN * 100} max={GAP_MAX * 100} step={1} unit="%" value={Math.round(gap * 100)} defaultValue={GAP_DEFAULT * 100} onChange={(v) => { setTouched(true); setGap(v / 100); }} />
            {sizable && <RangeInput label={t("ขนาดทั้งคำ", "Word size")} min={25} max={300} step={1} unit="%" value={scale} defaultValue={100} onChange={(v) => { setTouched(true); setScale(v); }} />}
          </div>
          {cur.set.parts.length > 0 && <div className="space-y-1"><ChoiceLabel>{t("กล่องและเส้น", "Boxes and lines")}</ChoiceLabel><div className="flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={part < 0} onClick={() => pickPart(-1)} className={`h-12 rounded-lg border-2 px-3 text-[13px] ${part < 0 ? "border-violet-500" : "border-slate-200"}`}>{t("ไม่ใส่", "None")}</button>
            {cur.set.parts.map((p, i) => <button key={i} type="button" aria-pressed={part === i} aria-label={p.k === "box" ? t(`กล่อง ${i + 1}`, `Box ${i + 1}`) : t(`เส้น ${i + 1}`, `Line ${i + 1}`)} onClick={() => pickPart(i)} className={`flex h-12 w-24 items-center justify-center overflow-hidden rounded-lg border-2 bg-slate-200 ${part === i ? "border-violet-500" : "border-slate-200"}`}><Cut s={cur.set} b={p.b} size={p.b[2] > p.b[3] * 2 ? 80 : 36} /></button>)}
          </div></div>}
        </> : lib.error ? <ErrorState title={t("เปิดคลังไม่ได้", "Couldn't open the library")} hint={lib.error} onRetry={() => void lib.load()} />
          : !sets.length && !lib.rows ? <LoadingState variant="cards" rows={1} />
          : <EmptyState icon={<Icon name="library" />} title={t("เลือกชุดตัวอักษรก่อน", "Pick a letter set first")} />}
        </>}
      </div>
      {reading && <LetterCheckModal set={reading} onClose={() => setReading(null)} onSave={(next) => {
        const n: NamedSet = { key: `new:${Date.now()}`, name: t("ชุดใหม่ (ยังไม่เก็บ)", "New set (not saved)"), set: next };
        setReading(null); use(n); setTouched(true); setTab("word"); setSaving(n);
      }} />}
      {saving && <LetterSaveModal set={saving.set} brandId={brandId} defaultName="" onClose={() => setSaving(null)} onSaved={(r) => { setMore((m) => m.filter((x) => x.key !== saving.key)); pickRow(r); }} />}
      {library && <LetterLibraryModal brandId={brandId} onClose={() => setLibrary(false)} onPick={(r) => { pickRow(r); setLibrary(false); }} />}
    </ERPModal>
  );
}
