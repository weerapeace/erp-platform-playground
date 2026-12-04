"use client";

/**
 * 🎨 Creative Studio รอบ 5 — แท็บ "ตัวหนังสือ" (แบบ A · เจ้าของเลือก 2026-12-04)
 *   ซ้าย: คำที่จะทำ · ① ฟอนต์ใกล้เคียง (จากที่ AI อ่านรูปตัวอย่าง · ฟรี แก้คำได้) · ③ ทะเบียนฟอนต์ + สิทธิ์
 *   ขวา:  ② ตัวหนังสือศิลป์ (เป็นรูป แก้คำไม่ได้) — มีงบ = AI สร้าง 4 แบบ · ไม่มีงบ/เลือกเอง = โหมด prompt (ของกลาง components/ai-prompt-mode)
 *         ④ เพดานต่อโปรเจกต์ + ยอดใช้ · ⑤ ดาว = เก็บเข้าคลังรูป "Studio type"
 *   "ใส่แบบร่าง" = ส่งชิ้นไปแท็บแบบร่าง (ใส่ในแบบร่างที่เปิดอยู่ · ย้อนได้ · ยังไม่บันทึกจนกดบันทึก)
 *   มือถือ: คอลัมน์เดียว · แตะรูป = แผ่นล่าง (ใส่แบบร่าง · ดาว · แก้คำ · ลบ)
 */
import { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { BottomSheet, ConfirmDialog, ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ERPFormField, ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { useFileDrop } from "@/components/file-drop";
import { useCardFonts } from "@/components/card-designer/preview";
import { AiModeSwitch, AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import { effectiveMode, type PromptMode } from "@/lib/ai-prompt-mode";
import { fontStack } from "@/lib/gift-card-design";
import type { StudioListRow } from "@/lib/creative-studio";
import {
  FONT_LICENSES, STUDIO_TYPE_KEY, TYPE_PER_RUN, TYPE_STYLES, capLeft, fontMatches, licenseInfo, typePrompt, typeStyle,
  type BrandFont, type DraftInsert, type TypeItem, type TypeShape,
} from "@/lib/creative-studio-type";
import { studioWrite } from "./use-studio";
import { useReferences } from "./use-references";
import { uploadedOf, useBrandFonts, useTypeItems } from "./use-type";

const img = (key: string, w = 600) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const card = "rounded-xl border border-slate-200 bg-white p-3";
const checker = { background: "repeating-conic-gradient(#f1f5f9 0 25%, #fff 0 50%) 0 0 / 14px 14px" };
const ratioOf = (url: string) => new Promise<number>((res) => { const im = new Image(); im.onload = () => res(im.naturalWidth / Math.max(1, im.naturalHeight)); im.onerror = () => res(1.5); im.src = url; });
const sizeOfFile = (f: File) => new Promise<{ w: number; h: number } | null>((res) => {
  const u = URL.createObjectURL(f); const im = new Image();
  im.onload = () => { res({ w: im.naturalWidth, h: im.naturalHeight }); URL.revokeObjectURL(u); };
  im.onerror = () => { res(null); URL.revokeObjectURL(u); }; im.src = u;
});

async function sendForm(path: string, form: FormData) {
  const res = await apiFetch(path, { method: "POST", body: form });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "อัปโหลดไม่สำเร็จ กรุณาลองใหม่");
  return j;
}

export function TypeBoard({ project, phone, onInsert }: { project: StudioListRow; phone: boolean; onInsert: (x: DraftInsert) => void }) {
  const toast = useToast();
  const refsApi = useReferences(project.id);
  const fontsApi = useBrandFonts();
  const [trash, setTrash] = useState(false);
  const typeApi = useTypeItems(project.id, trash);
  const ai = useAiPrompt(STUDIO_TYPE_KEY);
  useCardFonts(useMemo(() => uploadedOf(fontsApi.fonts), [fontsApi.fonts]));

  const [words, setWords] = useState(project.name.slice(0, 60));
  const [styleKey, setStyleKey] = useState<string>(TYPE_STYLES[0].key);
  const [shape, setShape] = useState<TypeShape["key"]>("wide");
  const [pick, setPick] = useState<PromptMode | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<TypeItem | null>(null);
  const [editing, setEditing] = useState<TypeItem | null>(null);
  const [hardItem, setHardItem] = useState<TypeItem | null>(null);
  const [capOpen, setCapOpen] = useState(false);

  // ผลอ่านรูปตัวอย่าง (รอบ 2) — ฟอนต์ · สี · อารมณ์ ของรูปที่อ่านแล้วทุกรูป
  const read = useMemo(() => {
    const rs = refsApi.refs.filter((r) => r.ai_result);
    return {
      fonts: [...new Set(rs.flatMap((r) => r.ai_result!.fonts.map((f) => f.name)))],
      colors: [...new Set(rs.flatMap((r) => r.ai_result!.palette.map((c) => c.hex)))].slice(0, 4),
      mood: rs.map((r) => r.ai_result!.mood).filter(Boolean)[0] ?? "",
      refKeys: rs.map((r) => r.r2_key).filter((k): k is string => !!k).slice(0, 3),
    };
  }, [refsApi.refs]);
  const matches = useMemo(() => fontMatches(read.fonts, read.mood, fontsApi.fonts.filter((f) => !f.deleted_at)), [read, fontsApi.fonts]);
  const prompt = useMemo(() => typePrompt({ words, styleKey, colors: read.colors, mood: read.mood, shape }, ai.template), [words, styleKey, read, shape, ai.template]);
  const mode = effectiveMode(ai.status.available, pick);
  const left = capLeft(typeApi.usage.used, typeApi.usage.cap);
  const shapeInfo = typeApi.ai.shapes.find((s) => s.key === shape);
  const runN = Math.min(TYPE_PER_RUN, left);
  const canEdit = typeApi.can.edit;

  // ── ② AI สร้าง ──
  const generate = async () => {
    if (!words.trim()) { toast.error("พิมพ์คำที่จะทำก่อน"); return; }
    setBusy("gen");
    try {
      const j = await studioWrite<{ data: TypeItem[]; usage: { used: number; cap: number } }>(`/api/studio/${project.id}/type`, "POST",
        { words, style_key: styleKey, shape, n: runN, colors: read.colors, mood: read.mood });
      typeApi.addMany(j.data); typeApi.setUsage(j.usage);
      toast.success(`ได้ตัวหนังสือ ${j.data.length} แบบ — เป็นรูป แก้คำไม่ได้ ถ้าคำผิดให้สร้างใหม่`);
    } catch (e) {
      const msg = (e as Error).message;
      toast.error(msg); void ai.reload(); setPick("prompt");
    } finally { setBusy(null); }
  };
  // ── โหมด prompt: วางรูปผลลัพธ์ ──
  const pasteFiles = async (files: File[], usedPrompt: string) => {
    if (!canEdit) { toast.error("คุณไม่มีสิทธิ์เพิ่มตัวหนังสือในโปรเจกต์นี้"); return; }
    setBusy("paste");
    try {
      const fd = new FormData();
      for (const f of files.slice(0, 4)) fd.append("file", f);
      fd.append("words", words); fd.append("style_key", styleKey); fd.append("prompt", usedPrompt);
      if (files.length === 1) { const s = await sizeOfFile(files[0]); if (s) { fd.append("width", String(s.w)); fd.append("height", String(s.h)); } }
      const j = await sendForm(`/api/studio/${project.id}/type`, fd);
      const added = j.data as TypeItem[];
      typeApi.addMany(added);
      toast.undo(`เพิ่มตัวหนังสือ ${added.length} รูปแล้ว`, async () => {
        for (const it of added) { try { await studioWrite(`/api/studio/type/${it.id}`, "DELETE"); typeApi.drop(it.id); } catch { /* ลบไม่ได้ข้าม */ } }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  // ── รายการ: ใส่แบบร่าง · ดาว · แก้คำ · ลบ ──
  const insertItem = async (it: TypeItem) => {
    const ratio = it.width && it.height ? it.width / it.height : await ratioOf(img(it.r2_key, 400));
    onInsert({ kind: "image", r2Key: it.r2_key, ratio, label: it.words || "ตัวหนังสือศิลป์" });
  };
  const act = async (it: TypeItem, action: "star" | "unstar" | "restore") => {
    setBusy(it.id);
    try {
      const j = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${it.id}`, "PATCH", { action });
      if (action === "restore") { typeApi.drop(it.id); toast.success("กู้คืนแล้ว"); }
      else {
        typeApi.upsert(j.data);
        const back = action === "star" ? "unstar" : "star";
        toast.undo(action === "star" ? "เก็บเข้าคลังรูปแล้ว (แท็ก Studio type)" : "เอาออกจากคลังรูปแล้ว", async () => {
          try { const r = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${it.id}`, "PATCH", { action: back }); typeApi.upsert(r.data); }
          catch (e) { toast.error((e as Error).message); }
        });
      }
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const remove = async (it: TypeItem, hard = false) => {
    setBusy(it.id);
    try {
      await studioWrite(`/api/studio/type/${it.id}${hard ? "?hard=1" : ""}`, "DELETE");
      typeApi.drop(it.id); setSheet(null);
      if (hard) toast.success("ลบถาวรแล้ว");
      else toast.undo("ย้ายเข้าถังขยะแล้ว", async () => {
        try { const r = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${it.id}`, "PATCH", { action: "restore" }); typeApi.upsert(r.data); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  if (typeApi.loading && !typeApi.items.length) return <LoadingState variant="cards" rows={3} />;
  if (typeApi.error) return <ErrorState title="โหลดตัวหนังสือไม่ได้" hint={typeApi.error} onRetry={() => void typeApi.reload()} />;

  // ── ซ้าย ──
  const leftCol = (
    <div className="space-y-3">
      <div className={card}>
        <label className="mb-1 block text-[12px] text-slate-500" htmlFor="type-words">คำที่จะทำ</label>
        <ERPInput id="type-words" value={words} maxLength={120} onChange={(e) => setWords(e.target.value)} placeholder="เช่น Louis Montini 12.12" />
        <div className="mt-2 flex flex-wrap gap-1">
          {read.fonts.length || read.mood
            ? <><span className="text-[11px] text-slate-500">AI อ่านจากรูปตัวอย่าง:</span>{read.fonts.map((f) => <ToneChip key={f} tone="neutral">{f}</ToneChip>)}{read.mood && <ToneChip tone="info">{read.mood.slice(0, 40)}</ToneChip>}</>
            : <span className="text-[11px] text-slate-500">ยังไม่มีรูปตัวอย่างที่ AI อ่านแล้ว — แนะนำฟอนต์ทั่วไปไปก่อน (อ่านรูปที่แท็บรูปตัวอย่าง)</span>}
        </div>
      </div>
      <div className={card}>
        <div className="mb-2 flex items-center gap-2"><span className="text-[13px] font-medium text-slate-700">ฟอนต์ใกล้เคียง</span><span className="text-[11px] text-slate-500">ฟรี · แก้คำได้</span></div>
        <ul className="space-y-1.5">
          {matches.map((m) => {
            const lic = licenseInfo(m.license);
            return (
              <li key={m.font} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[18px] leading-7 text-slate-800" style={{ fontFamily: fontStack(m.font) }}>{words || "ตัวอย่าง Aa"}</div>
                  <div className="truncate text-[11px] text-slate-500">{m.label} · {m.reason}</div>
                </div>
                <ToneChip tone={lic.tone}>{lic.th}</ToneChip>
                {canEdit && <button type="button" className={btn} onClick={() => onInsert({ kind: "text", text: words || "พิมพ์ข้อความ", font: m.font })} title="ใส่เป็นข้อความในแบบร่าง (แก้คำได้)">
                  <Icon name="plus" />{phone ? "" : " ใส่แบบร่าง"}</button>}
              </li>
            );
          })}
        </ul>
      </div>
      <FontRegistry api={fontsApi} phone={phone} />
    </div>
  );

  // ── ขวา ──
  const items = typeApi.items;
  const rightCol = (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium text-slate-700">ตัวหนังสือศิลป์</span>
          <ToneChip tone="warning">เป็นรูป แก้คำไม่ได้</ToneChip>
          <span className="ml-auto"><AiModeSwitch ai={ai} mode={mode} onChange={setPick} apiLabel={`ให้ AI ทำ${shapeInfo ? ` ≈ ฿${Math.round(shapeInfo.thb * runN)}` : ""}`} /></span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {TYPE_STYLES.map((s) => (
            <button key={s.key} type="button" onClick={() => setStyleKey(s.key)} aria-pressed={styleKey === s.key}
              className={`h-7 rounded-full border px-2.5 text-[12px] ${styleKey === s.key ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{s.th}</button>
          ))}
          <span className="mx-1 w-px self-stretch bg-slate-200" />
          {(["wide", "square"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setShape(k)} aria-pressed={shape === k}
              className={`h-7 rounded-full border px-2.5 text-[12px] ${shape === k ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{k === "wide" ? "แนวนอน" : "จัตุรัส"}</button>
          ))}
        </div>
        <div className="mt-3">
          {mode === "api" ? (
            <div className="space-y-1.5">
              <button type="button" disabled={!canEdit || busy === "gen" || runN <= 0 || !words.trim()} onClick={() => void generate()}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-40">
                <Icon name="sparkles" /> {busy === "gen" ? "AI กำลังสร้าง… (ราว 30–60 วินาที)" : runN > 0 ? `สร้าง ${runN} แบบ${shapeInfo ? ` · ≈ ฿${Math.round(shapeInfo.thb * runN * 10) / 10}` : ""}` : "ครบเพดานโปรเจกต์แล้ว"}
              </button>
              {runN <= 0 && <p className="text-[12px] text-amber-700">ใช้โหมด prompt ได้ฟรี หรือให้หัวหน้าเพิ่มเพดาน</p>}
            </div>
          ) : (
            <AiPromptPanel ai={ai} prompt={prompt} images={read.refKeys.map((k) => img(k, 1200))} result="image" phone={phone} busy={busy === "paste"} onFiles={pasteFiles} />
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-slate-500">
          <span>รูป AI ของโปรเจกต์นี้ {typeApi.usage.used} / {typeApi.usage.cap}{left <= 4 && left > 0 ? " (ใกล้เต็ม)" : ""}</span>
          {typeApi.can.approve && <button type="button" className="text-violet-600 hover:underline" onClick={() => setCapOpen(true)}>ตั้งเพดาน</button>}
          <span>พื้นใส วางบนแบบร่างได้เลย</span>
        </div>
      </div>

      <div className={card}>
        <div className="mb-2 flex items-center gap-2">
          <span className="text-[13px] font-medium text-slate-700">{trash ? "ถังขยะ" : `ที่ทำไว้ (${items.length})`}</span>
          <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-slate-800" onClick={() => setTrash((v) => !v)}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? "กลับ" : "ถังขยะ"}</button>
        </div>
        {!items.length ? (
          <EmptyState icon={<Icon name="typography" />} title={trash ? "ถังขยะว่าง" : "ยังไม่มีตัวหนังสือศิลป์"} hint={trash ? "" : "เลือกสไตล์แล้วกดสร้าง หรือใช้โหมด prompt แล้ววางรูปที่ได้กลับมา"} />
        ) : (
          <div className={`grid gap-2 ${phone ? "grid-cols-2" : "grid-cols-2 xl:grid-cols-3"}`}>
            {items.map((it) => (
              <div key={it.id} className="overflow-hidden rounded-lg border border-slate-200">
                <button type="button" className="block w-full" style={checker} onClick={() => (phone ? setSheet(it) : trash ? undefined : void insertItem(it))} title={phone ? "แตะเพื่อดูคำสั่ง" : trash ? "" : "กด = ใส่แบบร่าง"}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img(it.r2_key, 500)} alt={it.words} loading="lazy" className="mx-auto h-24 w-full object-contain p-1" />
                </button>
                <div className="flex items-center gap-1 border-t border-slate-100 px-1.5 py-1 text-[11px] text-slate-500">
                  <span className="min-w-0 flex-1 truncate" title={it.words}>{typeStyle(it.style_key)?.th ?? (it.source === "manual" ? "โหมด prompt" : "AI")} · {it.words || "—"}</span>
                  {!phone && !trash && canEdit && <>
                    <button type="button" disabled={busy === it.id} onClick={() => void act(it, it.starred_at ? "unstar" : "star")} className={`rounded p-1 ${it.starred_at ? "text-amber-500" : "hover:text-amber-500"}`} title={it.starred_at ? "อยู่ในคลังรูปแล้ว (กดเพื่อเอาออก)" : "เก็บเข้าคลังรูป"}><Icon name="star" /></button>
                    <button type="button" onClick={() => setEditing(it)} className="rounded p-1 hover:text-slate-800" title="แก้คำ/สไตล์ที่จดไว้"><Icon name="pencil" /></button>
                    <button type="button" disabled={busy === it.id} onClick={() => void remove(it)} className="rounded p-1 hover:text-rose-600" title="ลบ (เข้าถังขยะ)"><Icon name="trash" /></button>
                  </>}
                  {!phone && trash && canEdit && <>
                    <button type="button" disabled={busy === it.id} onClick={() => void act(it, "restore")} className="rounded p-1 hover:text-emerald-600" title="กู้คืน"><Icon name="arrow-back-up" /></button>
                    {typeApi.can.manage && <button type="button" onClick={() => setHardItem(it)} className="rounded p-1 hover:text-rose-600" title="ลบถาวร"><Icon name="trash" /></button>}
                  </>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      {phone ? <div className="space-y-3">{rightCol}{leftCol}</div>
        : <div className="grid gap-3" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1.25fr)" }}>{leftCol}{rightCol}</div>}

      <BottomSheet open={!!sheet} onClose={() => setSheet(null)} title={sheet?.words || "ตัวหนังสือศิลป์"}>
        {sheet && (
          <div className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="rounded-lg" style={checker}><img src={img(sheet.r2_key, 900)} alt={sheet.words} className="mx-auto max-h-56 object-contain p-2" /></div>
            {trash ? (
              <button type="button" className={`${btn} w-full justify-center`} onClick={() => { void act(sheet, "restore"); setSheet(null); }}><Icon name="arrow-back-up" /> กู้คืน</button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={`${btn} justify-center`} onClick={() => { void insertItem(sheet); setSheet(null); }}><Icon name="plus" /> ใส่แบบร่าง</button>
                {canEdit && <button type="button" className={`${btn} justify-center`} onClick={() => { void act(sheet, sheet.starred_at ? "unstar" : "star"); setSheet(null); }}><Icon name="star" /> {sheet.starred_at ? "เอาออกจากคลัง" : "เก็บเข้าคลัง"}</button>}
                {canEdit && <button type="button" className={`${btn} justify-center`} onClick={() => { setEditing(sheet); setSheet(null); }}><Icon name="pencil" /> แก้คำที่จดไว้</button>}
                {canEdit && <button type="button" className={`${btn} justify-center text-rose-600`} onClick={() => void remove(sheet)}><Icon name="trash" /> ลบ</button>}
              </div>
            )}
          </div>
        )}
      </BottomSheet>
      <ItemEditModal item={editing} phone={phone} onClose={() => setEditing(null)} onSaved={(it) => typeApi.upsert(it)} />
      <CapModal open={capOpen} onClose={() => setCapOpen(false)} projectId={project.id} cap={typeApi.usage.cap} used={typeApi.usage.used}
        onSaved={(cap) => typeApi.setUsage({ ...typeApi.usage, cap })} />
      <ConfirmDialog open={!!hardItem} onClose={() => setHardItem(null)} variant="danger" loading={!!hardItem && busy === hardItem.id}
        onConfirm={() => { const it = hardItem; setHardItem(null); if (it) void remove(it, true); }}
        title="ลบถาวร?" message="ย้อนไม่ได้ · ถ้าเคยเก็บเข้าคลังรูปไว้ รูปในคลังยังอยู่" confirmText="ลบถาวร" />
    </div>
  );
}

// ── แก้คำ/สไตล์ที่จดไว้ (รูปไม่เปลี่ยน) ──
function ItemEditModal({ item, phone, onClose, onSaved }: { item: TypeItem | null; phone: boolean; onClose: () => void; onSaved: (it: TypeItem) => void }) {
  const toast = useToast();
  const [w, setW] = useState(""); const [s, setS] = useState("");
  const [saving, setSaving] = useState(false);
  const opened = useRef<string | null>(null);
  if (item && opened.current !== item.id) { opened.current = item.id; setW(item.words); setS(item.style_key ?? ""); }
  if (!item && opened.current) opened.current = null;
  const dirty = !!item && (w !== item.words || s !== (item.style_key ?? ""));
  const save = async () => {
    if (!item) return;
    setSaving(true);
    try {
      const before = { words: item.words, style_key: item.style_key };
      const j = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${item.id}`, "PATCH", { action: "edit", words: w, style_key: s || null });
      onSaved(j.data); onClose();
      toast.undo("บันทึกแล้ว", async () => {
        try { const r = await studioWrite<{ data: TypeItem }>(`/api/studio/type/${item.id}`, "PATCH", { action: "edit", ...before }); onSaved(r.data); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const body = (
    <div className="space-y-3">
      <p className="text-[12px] text-slate-500">แก้ได้แค่ข้อมูลที่จดไว้ (ใช้ค้นหา/ตั้งชื่อในคลัง) — คำในรูปแก้ไม่ได้ ถ้าคำผิดให้สร้างใหม่</p>
      <ERPFormField label="คำ"><ERPInput value={w} maxLength={120} onChange={(e) => setW(e.target.value)} /></ERPFormField>
      <ERPFormField label="สไตล์">
        <ERPSelect value={s} onChange={(e) => setS(e.target.value)} options={[{ value: "", label: "ไม่ระบุ" }, ...TYPE_STYLES.map((x) => ({ value: x.key, label: x.th }))]} />
      </ERPFormField>
      <div className="flex justify-end"><SaveButton onSave={save} saving={saving} disabled={!dirty} /></div>
    </div>
  );
  return phone
    ? <BottomSheet open={!!item} onClose={onClose} title="แก้คำที่จดไว้">{body}</BottomSheet>
    : <ERPModal open={!!item} onClose={onClose} title="แก้คำที่จดไว้" size="sm" hasUnsavedChanges={dirty}>{body}</ERPModal>;
}

// ── เพดานรูป AI ต่อโปรเจกต์ (หัวหน้า) ──
function CapModal({ open, onClose, projectId, cap, used, onSaved }: { open: boolean; onClose: () => void; projectId: string; cap: number; used: number; onSaved: (cap: number) => void }) {
  const toast = useToast();
  const [v, setV] = useState(String(cap));
  const [saving, setSaving] = useState(false);
  const was = useRef(false);
  if (open && !was.current) { was.current = true; if (v !== String(cap)) setV(String(cap)); }
  if (!open && was.current) was.current = false;
  const save = async () => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 500) { toast.error("ใส่จำนวนเต็ม 0–500"); return; }
    setSaving(true);
    try {
      await studioWrite(`/api/studio/${projectId}/type`, "PATCH", { type_cap: n });
      onSaved(n); onClose();
      toast.undo(`ตั้งเพดานเป็น ${n} รูปแล้ว`, async () => {
        try { await studioWrite(`/api/studio/${projectId}/type`, "PATCH", { type_cap: cap }); onSaved(cap); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} title="เพดานรูป AI ของโปรเจกต์" size="sm" hasUnsavedChanges={v !== String(cap)}>
      <div className="space-y-3">
        <p className="text-[12px] text-slate-500">นับเฉพาะรูปที่ AI สร้างแบบเสียเงิน (ใช้ไปแล้ว {used} รูป) · โหมด prompt ไม่นับ · 0 = ปิดการสร้างด้วย AI ในโปรเจกต์นี้</p>
        <ERPFormField label="จำนวนรูปสูงสุด"><ERPInput type="number" min={0} max={500} value={v} onChange={(e) => setV(e.target.value)} /></ERPFormField>
        <div className="flex justify-end"><SaveButton onSave={save} saving={saving} disabled={v === String(cap)} /></div>
      </div>
    </ERPModal>
  );
}

// ── ③ ทะเบียนฟอนต์แบรนด์ + สิทธิ์ ──
function FontRegistry({ api, phone }: { api: ReturnType<typeof useBrandFonts>; phone: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(!phone);
  const [trash, setTrash] = useState(false);
  const trashApi = useBrandFonts(true);
  const [editing, setEditing] = useState<BrandFont | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = async (files: File[]) => {
    if (!api.can.edit) return;
    setUploading(true);
    try {
      for (const f of files.slice(0, 5)) {
        const fd = new FormData(); fd.append("file", f);
        const j = await sendForm("/api/studio/fonts", fd);
        api.upsert(j.data as BrandFont);
      }
      toast.success("อัปโหลดฟอนต์แล้ว — ตั้งสิทธิ์การใช้ด้วย (ตอนนี้ = ยังไม่ระบุ)");
    } catch (e) { toast.error((e as Error).message); }
    finally { setUploading(false); }
  };
  const drop = useFileDrop((files) => void upload(files), { accept: ["font/", "application/"], disabled: uploading || !api.can.edit });
  const remove = async (f: BrandFont) => {
    try {
      await studioWrite(`/api/studio/fonts/${f.id}`, "DELETE");
      api.drop(f.id); void trashApi.reload();
      toast.undo(`ย้าย ${f.name} เข้าถังขยะแล้ว (งานเก่าที่ใช้ฟอนต์นี้ยังแสดงได้)`, async () => {
        try { const r = await studioWrite<{ data: BrandFont }>(`/api/studio/fonts/${f.id}`, "PATCH", { restore: true }); api.upsert(r.data); void trashApi.reload(); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async (f: BrandFont) => {
    try { const r = await studioWrite<{ data: BrandFont }>(`/api/studio/fonts/${f.id}`, "PATCH", { restore: true }); api.upsert(r.data); trashApi.drop(f.id); toast.success("กู้คืนแล้ว"); }
    catch (e) { toast.error((e as Error).message); }
  };
  const list = trash ? trashApi.fonts : api.fonts;
  return (
    <div className={card}>
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="text-[13px] font-medium text-slate-700">ทะเบียนฟอนต์แบรนด์</span>
        <span className="text-[11px] text-slate-500">{api.fonts.length} ตัว · ใช้ได้ทั้งแบบร่างและ Photoshop</span>
        <Icon name={open ? "chevron-up" : "chevron-down"} className="ml-auto text-slate-400" />
      </button>
      {open && (
        <div className="mt-2 space-y-2" {...drop.guard}>
          <p className="text-[11px] text-slate-500">ฟอนต์ฟรีในระบบ (Google Fonts) = ใช้ขายได้ทุกตัว · ฟอนต์ที่อัปโหลดต้องตั้งสิทธิ์เอง · ฟอนต์ "ห้ามใช้ขาย" ระบบเตือนก่อนบันทึกรูป/ส่ง Photoshop</p>
          {api.loading ? <LoadingState rows={2} /> : api.error ? <ErrorState title="โหลดฟอนต์ไม่ได้" hint={api.error} onRetry={() => void api.reload()} /> : (
            <ul className="space-y-1">
              {!list.length && <li className="py-2 text-center text-[12px] text-slate-500">{trash ? "ถังขยะว่าง" : "ยังไม่มีฟอนต์แบรนด์"}</li>}
              {list.map((f) => {
                const lic = licenseInfo(f.license);
                return (
                  <li key={f.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[16px] text-slate-800" style={{ fontFamily: fontStack(`upload:${f.id}`) }}>{f.name}</div>
                      <div className="truncate text-[11px] text-slate-500">{f.format.toUpperCase()}{f.ps_name ? ` · Photoshop: ${f.ps_name}` : " · ยังไม่ตั้งชื่อ Photoshop"}{f.license_note ? ` · ${f.license_note}` : ""}</div>
                    </div>
                    <ToneChip tone={lic.tone}>{lic.th}</ToneChip>
                    {api.can.edit && (trash
                      ? <button type="button" className="rounded p-1 text-slate-500 hover:text-emerald-600" title="กู้คืน" onClick={() => void restore(f)}><Icon name="arrow-back-up" /></button>
                      : <>
                        <button type="button" className="rounded p-1 text-slate-500 hover:text-slate-800" title="แก้ชื่อ/สิทธิ์" onClick={() => setEditing(f)}><Icon name="pencil" /></button>
                        <button type="button" className="rounded p-1 text-slate-500 hover:text-rose-600" title="ลบ (เข้าถังขยะ)" onClick={() => void remove(f)}><Icon name="trash" /></button>
                      </>)}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {api.can.edit && !trash && (
              <div {...drop.zone("fonts")} className={`rounded-lg ${drop.over === "fonts" ? "ring-2 ring-violet-300" : ""}`}>
                <button type="button" className={btn} disabled={uploading} onClick={() => fileRef.current?.click()}><Icon name="upload" /> {uploading ? "กำลังอัปโหลด…" : "อัปโหลดฟอนต์ (.ttf/.otf)"}</button>
                <input ref={fileRef} type="file" accept=".ttf,.otf,.woff,.woff2" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length) void upload(fs); }} />
              </div>
            )}
            <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-slate-800" onClick={() => setTrash((v) => !v)}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? "กลับ" : "ถังขยะ"}</button>
          </div>
        </div>
      )}
      <FontEditModal font={editing} phone={phone} onClose={() => setEditing(null)} onSaved={(f) => api.upsert(f)} />
    </div>
  );
}

function FontEditModal({ font, phone, onClose, onSaved }: { font: BrandFont | null; phone: boolean; onClose: () => void; onSaved: (f: BrandFont) => void }) {
  const toast = useToast();
  const [v, setV] = useState({ name: "", license: "unknown", license_note: "", ps_name: "" });
  const [saving, setSaving] = useState(false);
  const opened = useRef<string | null>(null);
  const initial = (f: BrandFont) => ({ name: f.name, license: f.license, license_note: f.license_note ?? "", ps_name: f.ps_name ?? "" });
  if (font && opened.current !== font.id) { opened.current = font.id; setV(initial(font)); }
  if (!font && opened.current) opened.current = null;
  const dirty = !!font && JSON.stringify(v) !== JSON.stringify(initial(font));
  const save = async () => {
    if (!font) return;
    if (!v.name.trim()) { toast.error("กรุณาใส่ชื่อฟอนต์"); return; }
    setSaving(true);
    try {
      const before = initial(font);
      const j = await studioWrite<{ data: BrandFont }>(`/api/studio/fonts/${font.id}`, "PATCH", v);
      onSaved(j.data); onClose();
      toast.undo("บันทึกฟอนต์แล้ว", async () => {
        try { const r = await studioWrite<{ data: BrandFont }>(`/api/studio/fonts/${font.id}`, "PATCH", before); onSaved(r.data); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const body = (
    <div className="space-y-3">
      <ERPFormField label="ชื่อฟอนต์" required><ERPInput value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} /></ERPFormField>
      <ERPFormField label="สิทธิ์การใช้">
        <ERPSelect value={v.license} onChange={(e) => setV({ ...v, license: e.target.value })} options={FONT_LICENSES.map((l) => ({ value: l.key, label: l.th }))} />
      </ERPFormField>
      <ERPFormField label="โน้ตเรื่องสิทธิ์" hint="เช่น ซื้อไลเซนส์ Desktop 2026 · ใช้ได้เฉพาะสื่อออนไลน์">
        <ERPTextarea value={v.license_note} maxLength={500} rows={2} onChange={(e) => setV({ ...v, license_note: e.target.value })} />
      </ERPFormField>
      <ERPFormField label="ชื่อฟอนต์ใน Photoshop (PostScript name)" hint="ให้แผง ISG Studio ใช้ฟอนต์นี้ตอนสร้าง PSD · ว่าง = ใช้ Kanit แทน · ดูได้ใน Photoshop: พิมพ์ชื่อในช่องเลือกฟอนต์ / หรือถามกราฟิก">
        <ERPInput value={v.ps_name} maxLength={63} placeholder="เช่น LouisSerif-BoldItalic" onChange={(e) => setV({ ...v, ps_name: e.target.value })} />
      </ERPFormField>
      <div className="flex justify-end"><SaveButton onSave={save} saving={saving} disabled={!dirty} /></div>
    </div>
  );
  return phone
    ? <BottomSheet open={!!font} onClose={onClose} title="แก้ฟอนต์แบรนด์">{body}</BottomSheet>
    : <ERPModal open={!!font} onClose={onClose} title="แก้ฟอนต์แบรนด์" size="md" hasUnsavedChanges={dirty}>{body}</ERPModal>;
}
