"use client";
// ============================================================
// 🎨 Creative Studio รอบ 14 — อ่านรูปตัวอย่างผ่าน ChatGPT (ฟรี) + ชิ้นตกแต่งที่พบ (เจ้าของเลือก 2026-12-05: ข้อเสนอ 1-4)
//   ReadModeBar      = สวิตช์ "AI ในระบบ (เสียเงิน) / ให้ ChatGPT อ่าน (ฟรี)" + ปุ่มอ่าน + การ์ดผลที่วางกลับ (ใช้ผลนี้ / เทียบกับผลเดิม)
//   ElementPieces    = รายการป้าย/ไอคอน/ของตกแต่งในรูป → "ทำชิ้นนี้" (ตัวสร้างชิ้นส่วนที่เขียนคำสั่งไว้ให้) · "ทำทุกชิ้นรวดเดียว"
//   ทุกอย่างย้อนได้จากแจ้งผลมุมจอ · ผล ChatGPT ไม่ทับผลเดิมจนกว่าจะกดใช้ · กติกา lib/creative-studio-read-paste.ts
// ============================================================
import { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { AiModeSwitch, AiPromptDialog, AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import { STUDIO_READ_KEY, zoneInfo, type RefAiResult, type RefZone, type StudioRead, type StudioRef } from "@/lib/creative-studio-refs";
import { STUDIO_ELEMENT_KEY } from "@/lib/creative-studio-elements";
import { elementBatchPrompt, elementHint, elementZones, parseReadPaste, readPastePrompt, readSummary } from "@/lib/creative-studio-read-paste";
import { studioWrite } from "./use-studio";
import { CompareModal } from "./read-extras";
import { ElementMaker } from "./element-maker";
import { tr } from "@/lib/lang";

const img = (key: string, w = 1200) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
const hasResult = (r: RefAiResult | null | undefined) => !!r && (r.zones.length > 0 || r.palette.length > 0);

// ─── แถบอ่านรูป: AI ในระบบ / ChatGPT ───────────────────────────────────
export function ReadModeBar({ ref_, fonts, reads, dirty, reading, onRead, onRefUpdated, reloadReads }: {
  ref_: StudioRef; fonts: string[]; reads: StudioRead[]; dirty: boolean; reading: boolean;
  onRead: () => void; onRefUpdated: (r: StudioRef) => void; reloadReads: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const ai = useAiPrompt(STUDIO_READ_KEY);
  const [dialog, setDialog] = useState(false);
  const [pending, setPending] = useState<StudioRead | null>(null);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const prompt = !ai.loading && ai.mode === "prompt";

  const undoTo = (prevReadId: string | null, prevResult: RefAiResult | null, edited: boolean) => async () => {
    const back = prevReadId
      ? await studioWrite<{ data: StudioRef }>(`/api/studio/references/${ref_.id}/reads`, "PATCH", { read_id: prevReadId, ai_result: prevResult, edited })
      : await studioWrite<{ data: StudioRef }>(`/api/studio/references/${ref_.id}`, "PATCH", { ai_result: prevResult });
    onRefUpdated(back.data); reloadReads();
  };

  // ③ วางคำตอบกลับ → เก็บเป็นผลอ่านอีกชุด · ยังไม่เคยอ่าน = ใช้เลย (ไม่มีอะไรให้เทียบ)
  const onText = async (text: string): Promise<string | void> => {
    const check = parseReadPaste(text, fonts);
    if (!check.ok) return check.error;
    const first = !hasResult(ref_.ai_result);
    try {
      const j = await studioWrite<{ data: { read: StudioRead; ref: StudioRef | null } }>(`/api/studio/references/${ref_.id}/read`, "POST", { pasted: text, apply: first && !dirty });
      reloadReads();
      if (j.data.ref) {
        onRefUpdated(j.data.ref);
        toast.undo(t("ใส่ผลอ่านจาก ChatGPT แล้ว — ตรวจ/แก้ได้ที่แผงนี้", "ChatGPT reading applied — check/edit in this panel"), undoTo(null, ref_.ai_result, !!ref_.ai_edited_at), { label: t("ย้อนผลเดิม", "Restore previous") });
      } else setPending(j.data.read);
    } catch (e) { return (e as Error).message; }
  };

  async function apply(r: StudioRead) {
    const chosen = reads.find((x) => x.chosen) ?? null;
    const undo = undoTo(chosen?.id ?? null, ref_.ai_result, !!ref_.ai_edited_at);
    setBusy(true);
    try {
      const j = await studioWrite<{ data: StudioRef }>(`/api/studio/references/${ref_.id}/reads`, "PATCH", { read_id: r.id });
      onRefUpdated(j.data); reloadReads(); setPending(null);
      toast.undo(t("ใช้ผลอ่านจาก ChatGPT แล้ว", "Now using ChatGPT's reading"), undo, { label: t("ย้อนผลเดิม", "Restore previous") });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  const sum = pending ? readSummary(pending.result) : null;
  return (
    <div className="min-w-0 flex-1 space-y-2">
      {!ai.loading && <AiModeSwitch ai={ai} apiLabel={t("AI ในระบบ (เสียเงิน)", "Built-in AI (paid)")} />}
      <button type="button" onClick={() => (prompt ? setDialog(true) : onRead())} disabled={reading}
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 font-medium text-white disabled:opacity-60">
        <Icon name="sparkles" />
        {reading ? t("กำลังอ่าน…", "Reading…") : prompt
          ? t("ให้ ChatGPT อ่านรูปนี้ (ฟรี)", "Have ChatGPT read this (free)")
          : ref_.ai_read_at ? t("AI อ่านใหม่", "AI re-read") : t("AI อ่านรูป", "AI read image")}
      </button>

      {pending && sum && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-[13px]">
          <div className="flex items-start gap-1.5 text-emerald-800">
            <Icon name="check" />
            <span className="min-w-0 flex-1">{t(`ChatGPT อ่านได้ ${sum.zones} กล่อง · ${sum.colors} สี · ${sum.fonts} ฟอนต์${sum.elements ? ` · ${sum.elements} ชิ้นตกแต่ง` : ""}`, `ChatGPT found ${sum.zones} boxes · ${sum.colors} colours · ${sum.fonts} fonts${sum.elements ? ` · ${sum.elements} decorations` : ""}`)}</span>
            <button type="button" onClick={() => setPending(null)} aria-label={t("ซ่อน", "Hide")} title={t("ซ่อน (ผลยังอยู่ในหน้าเทียบ)", "Hide (still kept for comparing)")} className="text-emerald-700 hover:text-emerald-900"><Icon name="x" /></button>
          </div>
          <p className="mt-0.5 text-[11px] text-emerald-700">{t("ยังไม่ทับผลที่ใช้อยู่ — เลือกได้ว่าจะใช้ไหม", "Your current reading is untouched until you choose")}</p>
          {dirty && <p className="mt-0.5 text-[11px] text-amber-700">{t("บันทึกที่แก้ในแผงก่อน ถึงจะใช้ผลนี้ได้", "Save your panel edits first before using this result")}</p>}
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => void apply(pending)} disabled={busy || dirty}
              className="h-9 rounded-lg bg-violet-600 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-50">{t("ใช้ผลนี้", "Use this")}</button>
            <button type="button" onClick={() => setCompare(true)}
              className="h-9 rounded-lg border border-slate-300 bg-white text-[13px] text-slate-700 hover:bg-slate-50">{t("เทียบกับผลเดิม", "Compare with current")}</button>
          </div>
        </div>
      )}

      <AiPromptDialog ai={ai} open={dialog} onClose={() => setDialog(false)}
        title={t("ให้ ChatGPT อ่านรูปตัวอย่าง (ฟรี)", "Have ChatGPT read the reference (free)")}
        description={t("① คัดลอกคำสั่ง + รูป ② วางใน ChatGPT / Gemini ของเรา ③ คัดลอกคำตอบทั้งก้อนมาวางกลับ — ผลไม่ทับของเดิมจนกว่าจะกดใช้", "① Copy the prompt + image ② paste into your ChatGPT / Gemini ③ paste the whole reply back — nothing is replaced until you choose")}
        load={async () => ({ prompt: readPastePrompt(fonts, ai.template), images: ref_.r2_key ? [img(ref_.r2_key)] : [] })}
        onText={onText} />
      {compare && pending && (
        <CompareModal open onClose={() => setCompare(false)} ref_={ref_} reads={reads} dirty={dirty} initialPick={pending}
          onApplied={(r, reload) => { onRefUpdated(r); if (reload) reloadReads(); if (r.ai_model === pending.model) setPending(null); }} />
      )}
    </div>
  );
}

// ─── ชิ้นตกแต่งที่พบ: ทำทีละชิ้น / รวดเดียว ─────────────────────────────
type Uploaded = { id: string; r2_key: string; words: string };

async function uploadOne(projectId: string, file: File, words: string, prompt: string): Promise<Uploaded | null> {
  const fd = new FormData();
  fd.append("file", file); fd.append("kind", "element"); fd.append("source", "manual");
  fd.append("words", words.slice(0, 120) || file.name.replace(/\.[^.]+$/, ""));
  if (prompt) fd.append("prompt", prompt.slice(0, 8000));
  const res = await apiFetch(`/api/studio/${projectId}/type`, { method: "POST", body: fd });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || tr("อัปโหลดไม่สำเร็จ กรุณาลองใหม่", "Could not upload. Please try again"));
  return ((j.data ?? []) as Uploaded[])[0] ?? null;
}

export function ElementPieces({ projectId, refR2, result, setZ, editable, phone }: {
  projectId: string; refR2: string | null; result: RefAiResult; setZ: (i: number, p: Partial<RefZone>) => void;
  editable: boolean; phone: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const items = useMemo(() => elementZones(result), [result]);
  const [makeIdx, setMakeIdx] = useState<number | null>(null);
  const [batch, setBatch] = useState(false);
  if (!items.length) return null;
  const colors = result.palette.map((c) => c.hex);
  const target = makeIdx != null ? result.zones[makeIdx] : null;
  const empty = items.filter(({ z }) => !z.f?.r2).length;
  const fillZone = (i: number, it: Uploaded & { kind?: "asset" }) => {
    const prev = result.zones[i]?.f;
    setZ(i, { f: { r2: it.r2_key, label: it.words, src: { kind: it.kind ?? "element", id: it.id } } });
    return prev;
  };

  return (
    <section className="rounded-lg border border-amber-200 bg-amber-50/60 p-2.5">
      <div className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium text-amber-900">
        <Icon name="sparkles" /> {t(`ชิ้นตกแต่งที่พบ (${items.length})`, `Decorations found (${items.length})`)}
        {empty < items.length && <span className="text-[11px] font-normal text-amber-700">· {t(`ทำแล้ว ${items.length - empty}`, `${items.length - empty} done`)}</span>}
      </div>
      <ul className="space-y-1.5">
        {items.map(({ i, z }) => (
          <li key={i} className="flex items-center gap-2 rounded-md bg-white px-2 py-1.5">
            {z.f?.r2
              ? <img src={img(z.f.r2, 96)} alt="" className="h-8 w-8 shrink-0 rounded object-contain" style={{ background: "repeating-conic-gradient(#f1f5f9 0 25%, #fff 0 50%) 0 0/8px 8px" }} />
              : <span className="grid h-8 w-8 shrink-0 place-items-center rounded border border-dashed border-amber-300 text-amber-500"><Icon name="photo" /></span>}
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] font-medium text-slate-700">{t(zoneInfo(z.t).th, zoneInfo(z.t).en)}{z.n ? ` ×${z.n}` : ""}</span>
              <span className="block truncate text-[11px] text-slate-500" title={elementHint(z)}>{z.c || z.art || t("ไม่มีคำบรรยาย", "No description")}</span>
            </span>
            {editable && (
              <button type="button" onClick={() => setMakeIdx(i)} className="h-8 shrink-0 rounded-md border border-violet-200 bg-violet-50 px-2 text-[12px] text-violet-700 hover:bg-violet-100">
                {z.f?.r2 ? t("เปลี่ยน", "Change") : t("ทำชิ้นนี้", "Make this")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {editable && items.length > 1 && (
        <button type="button" onClick={() => setBatch(true)} className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-white text-[13px] text-amber-900 hover:bg-amber-50">
          <Icon name="copy" /> {t(`ทำทุกชิ้นรวดเดียว (ChatGPT · ${items.length} ชิ้น)`, `Make all at once (ChatGPT · ${items.length} pieces)`)}
        </button>
      )}

      {target && makeIdx != null && (
        <ElementMaker projectId={projectId} open onClose={() => setMakeIdx(null)} colors={colors} mood={result.mood} hint={elementHint(target)} zoneType={target.t} preview={refR2 ? { r2: refR2, box: { x: target.x, y: target.y, w: target.w, h: target.h } } : null} phone={phone}
          onPick={(it) => {
            const i = makeIdx;
            const prev = fillZone(i, { id: it.id, r2_key: it.r2_key, words: it.words, kind: it.kind });
            setMakeIdx(null);
            toast.undo(t("ใส่ชิ้นตกแต่งแล้ว — กดบันทึกเพื่อเก็บ", "Decoration placed — press Save to keep it"), () => setZ(i, { f: prev }));
          }} />
      )}
      {batch && (
        <ElementBatchModal projectId={projectId} refR2={refR2} items={items} colors={colors} mood={result.mood} phone={phone}
          onClose={() => setBatch(false)} onFill={fillZone} onUndo={(i, prev) => setZ(i, { f: prev })} />
      )}
    </section>
  );
}

/** ข้อเสนอ 4: คัดลอกคำสั่งวาดทุกชิ้น → วางรูปกลับตามลำดับ (ใส่ให้ชิ้นที่ยังว่าง) · แก้ทีละชิ้นได้ด้วยปุ่มเลือกไฟล์ */
function ElementBatchModal({ projectId, refR2, items, colors, mood, phone, onClose, onFill, onUndo }: {
  projectId: string; refR2: string | null; items: { i: number; z: RefZone }[]; colors: string[]; mood: string; phone: boolean;
  onClose: () => void;
  onFill: (i: number, it: Uploaded) => RefZone["f"];
  onUndo: (i: number, prev: RefZone["f"]) => void;
}) {
  const t = useT();
  const toast = useToast();
  const ai = useAiPrompt(STUDIO_ELEMENT_KEY);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<number, string>>({});
  const prompt = useMemo(() => elementBatchPrompt(items, colors, mood), [items, colors, mood]);
  const pickFor = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const place = async (pairs: { i: number; file: File; words: string }[], used: string) => {
    if (!pairs.length) return;
    setBusy(true);
    const undo: { i: number; prev: RefZone["f"] }[] = [];
    try {
      for (const p of pairs) {
        const it = await uploadOne(projectId, p.file, p.words, used);
        if (!it) continue;
        undo.push({ i: p.i, prev: onFill(p.i, it) });
        setDone((d) => ({ ...d, [p.i]: it.r2_key }));
      }
      if (undo.length) toast.undo(t(`ใส่ชิ้นตกแต่ง ${undo.length} ชิ้นแล้ว — กดบันทึกในแผงเพื่อเก็บ`, `Placed ${undo.length} decoration(s) — press Save in the panel to keep them`), () => { for (const u of undo) onUndo(u.i, u.prev); setDone({}); });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  // วางหลายรูปพร้อมกัน = ใส่ตามลำดับให้ชิ้นที่ยังว่าง
  const onFiles = async (files: File[], used: string) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    const open = items.filter(({ i, z }) => !z.f?.r2 && !done[i]);
    const queue = open.length ? open : items;
    const pairs = imgs.slice(0, queue.length).map((file, k) => ({ i: queue[k].i, file, words: elementHint(queue[k].z) }));
    if (imgs.length > queue.length) toast.info(t(`รับ ${queue.length} รูปแรก (เท่าจำนวนชิ้นที่ยังว่าง)`, `Used the first ${queue.length} image(s)`));
    await place(pairs, used);
  };

  return (
    <ERPModal open onClose={busy ? () => {} : onClose} size="lg" title={t("ทำชิ้นตกแต่งทุกชิ้นรวดเดียว (ChatGPT)", "Make every decoration at once (ChatGPT)")}
      description={t("คัดลอกคำสั่ง + รูปตัวอย่างไป ChatGPT · ได้รูปมาแล้วลากวางกลับตามลำดับ (ใส่ให้ชิ้นที่ยังว่าง) · ชิ้นไหนผิด กด \"เลือกรูป\" ของชิ้นนั้นแทนได้", "Copy the prompt + reference to ChatGPT · drop the images back in order (empty pieces first) · fix any piece with its own \"Pick image\"")}>
      <div className={phone ? "space-y-3" : "grid gap-4"} style={phone ? undefined : { gridTemplateColumns: "minmax(0,1fr) 240px" }}>
        <AiPromptPanel ai={ai} prompt={prompt} images={refR2 ? [img(refR2)] : []} result="image" phone={phone} busy={busy} onFiles={onFiles} />
        <ol className="space-y-1.5">
          {items.map(({ i, z }, k) => {
            const r2 = done[i] ?? z.f?.r2;
            return (
              <li key={i} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2 py-1.5">
                <span className="w-4 shrink-0 text-center text-[12px] text-slate-500">{k + 1}</span>
                {r2
                  ? <img src={img(r2, 96)} alt="" className="h-8 w-8 shrink-0 rounded object-contain" />
                  : <span className="grid h-8 w-8 shrink-0 place-items-center rounded border border-dashed border-slate-300 text-slate-400"><Icon name="photo" /></span>}
                <span className="min-w-0 flex-1 truncate text-[12px] text-slate-700" title={elementHint(z)}>{z.c || z.art || t(zoneInfo(z.t).th, zoneInfo(z.t).en)}</span>
                <button type="button" disabled={busy} onClick={() => { pickFor.current = i; fileRef.current?.click(); }}
                  className="h-7 shrink-0 rounded border border-slate-300 px-1.5 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-50">{t("เลือกรูป", "Pick image")}</button>
              </li>
            );
          })}
        </ol>
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        const i = pickFor.current; pickFor.current = null;
        const it = items.find((x) => x.i === i);
        if (f && it) void place([{ i: it.i, file: f, words: elementHint(it.z) }], prompt);
      }} />
    </ERPModal>
  );
}
