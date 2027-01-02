"use client";

/**
 * 🎨 Creative Studio รอบ 10 — ป๊อป "AI เขียนข้อความทั้งแบนเนอร์" (เจ้าของเลือกข้อเสนอ 1–6 · 2026-12-05)
 *   ซ้าย: ตัวอย่างแบนเนอร์ (ขนาดที่เปิดอยู่) เปลี่ยนตามชุดที่กด · ขวา: ภาษา/อารมณ์/จำนวน/ทุกขนาด + กล่องที่ล็อก + ชุดผลลัพธ์
 *   ใช้ชุดนี้ = ใส่ข้อความทุกกล่องที่ไม่ล็อก (ยังไม่บันทึก · ย้อนได้จากแจ้งผล)
 *   ข้อ 2 เตือนยาวเกินกล่อง · ข้อ 4 แท็บคลังข้อความ (เก็บ/แก้โน้ต/ลบลงถัง/กู้) · ข้อ 6 ดาว = ตัวอย่างให้ AI ครั้งหน้า
 *   ปิดบริการ/งบหมด = โหมด prompt (คัดลอกไป ChatGPT แล้ววางคำตอบกลับ ฟรี)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { CardPreview } from "@/components/card-designer/preview";
import { AiModeSwitch, AiPromptDialog, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import type { CardDoc } from "@/lib/gift-card-design";
import type { StudioSize } from "@/lib/creative-studio";
import {
  COPY_LANGS, COPY_SET_COUNTS, COPY_TONES, STUDIO_COPY_SETS_KEY, applyCopySet, boxId, copyBoxes, fitInfo, libToSet, parseCopySets, setToLib, slotInfo,
  type CopyLang, type CopyLibItem, type CopyTone,
} from "@/lib/creative-studio-copy";
import { studioWrite } from "./use-studio";
import { tr } from "@/lib/lang";

const chip = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-[12px] ${on ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";

export function CopySetsModal({ open, onClose, draftId, sizes, docs, sizeKey, brandId, projectId, phone, onApply }: {
  open: boolean; onClose: () => void; draftId: string; sizes: StudioSize[]; docs: Record<string, CardDoc>; sizeKey: string;
  brandId: string | null; projectId: string | null; phone: boolean;
  onApply: (docs: Record<string, CardDoc>, label: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const ai = useAiPrompt(STUDIO_COPY_SETS_KEY);
  const [tab, setTab] = useState<"ai" | "lib">("ai");
  const [lang, setLang] = useState<CopyLang>("th");
  const [tone, setTone] = useState<CopyTone>("luxury");
  const [count, setCount] = useState(5);
  const [allSizes, setAllSizes] = useState(sizes.length > 1);
  const [extra, setExtra] = useState("");
  const [locked, setLocked] = useState<Set<string> | null>(null);
  const [sets, setSets] = useState<Record<string, string>[]>([]);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const [lib, setLib] = useState<CopyLibItem[] | null>(null);
  const [libErr, setLibErr] = useState<string | null>(null);
  const [libSel, setLibSel] = useState<string | null>(null);

  const boxes = useMemo(() => copyBoxes(docs, sizes, { sizeKey: allSizes ? null : sizeKey, locked: locked ?? undefined }), [docs, sizes, allSizes, sizeKey, locked]);
  // ล็อกเริ่มต้น (ราคา + ชิ้นที่ล็อกในตัวออกแบบ) — จำครั้งแรกแล้วให้ผู้ใช้สลับเอง
  useEffect(() => { if (open && !locked) setLocked(new Set(copyBoxes(docs, sizes).filter((b) => b.locked).map(boxId))); }, [open, locked, docs, sizes]);
  const toggleLock = (id: string) => setLocked((s) => { const n = new Set(s ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const libScope = brandId ? `brand=${brandId}` : projectId ? `project=${projectId}` : "";
  const loadLib = useCallback(async () => {
    setLibErr(null);
    try {
      const r = await apiFetch(`/api/studio/copy-sets?${libScope}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || tr("โหลดไม่สำเร็จ", "Could not load"));
      setLib(j.data as CopyLibItem[]);
    } catch (e) { setLibErr((e as Error).message); }
  }, [libScope]);
  useEffect(() => { if (open) void loadLib(); }, [open, loadLib]);

  const libSet = libSel ? lib?.find((x) => x.id === libSel) ?? null : null;
  const current: Record<string, string> | null = tab === "lib" ? (libSet ? libToSet(boxes, libSet.values) : null) : sets[sel] ?? null;
  const preview = current ? applyCopySet(docs, boxes, current)[sizeKey] ?? docs[sizeKey] : docs[sizeKey];
  const sizeName = (k: string) => { const s = sizes.find((x) => x.key === k); return s ? `${s.w}×${s.h}` : k; };

  const body = () => ({ boxes, sizes: sizes.map((s) => ({ key: s.key, label: s.label, w: s.w, h: s.h })), lang, tone, count, extra });
  async function write() {
    if (!boxes.some((b) => !b.locked)) { toast.error(t("ทุกกล่องถูกล็อกอยู่ — ปลดล็อกอย่างน้อย 1 กล่อง", "All boxes are locked — unlock at least one")); return; }
    if (ai.mode !== "api") { setPromptOpen(true); return; }
    setBusy(true);
    try {
      const j = await studioWrite<{ data: { sets: Record<string, string>[] } }>(`/api/studio/drafts/${draftId}/copy-sets`, "POST", { ...body(), mode: "ai" });
      setSets(j.data.sets); setSel(0);
    } catch (e) { toast.error((e as Error).message); void ai.reload(); ai.setPick("prompt"); }
    finally { setBusy(false); }
  }
  const loadPrompt = async () => {
    const j = await studioWrite<{ data: { prompt: string } }>(`/api/studio/drafts/${draftId}/copy-sets`, "POST", { ...body(), mode: "prompt" });
    return { prompt: j.data.prompt, images: [] };
  };

  function apply() {
    if (!current) return;
    onApply(applyCopySet(docs, boxes, current), tab === "lib" ? t("ใส่ชุดจากคลังแล้ว", "Applied a saved set") : t(`ใส่ข้อความชุดที่ ${sel + 1} แล้ว`, `Applied set ${sel + 1}`));
    onClose();
  }
  async function saveToLib(set: Record<string, string>, starred: boolean) {
    try {
      const j = await studioWrite<{ data: CopyLibItem }>("/api/studio/copy-sets", "POST", { brand_id: brandId, project_id: projectId, lang, tone, values: setToLib(boxes, set), starred });
      setLib((l) => [j.data, ...(l ?? [])]);
      toast.undo(starred ? t("กดดาวแล้ว — ครั้งหน้า AI จะเขียนแนวนี้", "Starred — AI will write in this style next time") : t("เก็บเข้าคลังข้อความแล้ว", "Saved to the copy library"), async () => {
        await studioWrite(`/api/studio/copy-sets/${j.data.id}`, "DELETE"); setLib((l) => (l ?? []).filter((x) => x.id !== j.data.id));
      });
    } catch (e) { toast.error((e as Error).message); }
  }
  async function patchLib(item: CopyLibItem, p: Partial<{ starred: boolean; note: string }>) {
    try {
      const j = await studioWrite<{ data: CopyLibItem }>(`/api/studio/copy-sets/${item.id}`, "PATCH", p);
      setLib((l) => (l ?? []).map((x) => (x.id === item.id ? j.data : x)));
    } catch (e) { toast.error((e as Error).message); }
  }
  async function trashLib(item: CopyLibItem) {
    try {
      await studioWrite(`/api/studio/copy-sets/${item.id}`, "DELETE");
      setLib((l) => (l ?? []).filter((x) => x.id !== item.id));
      if (libSel === item.id) setLibSel(null);
      toast.undo(t("ย้ายชุดไปถังขยะแล้ว", "Moved the set to trash"), async () => {
        const j = await studioWrite<{ data: CopyLibItem }>(`/api/studio/copy-sets/${item.id}`, "PATCH", { restore: true });
        setLib((l) => [j.data, ...(l ?? [])]);
      });
    } catch (e) { toast.error((e as Error).message); }
  }

  const warnings = (set: Record<string, string>) => boxes.filter((b) => set[b.key] && fitInfo(set[b.key], b.max, b.slot).level === "long");

  const controls = (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">{COPY_LANGS.map((l) => <button key={l.key} type="button" className={chip(lang === l.key)} onClick={() => setLang(l.key)}>{t(l.th, l.en)}</button>)}</div>
      <div className="flex flex-wrap gap-1">{COPY_TONES.map((x) => <button key={x.key} type="button" className={chip(tone === x.key)} onClick={() => setTone(x.key)}>{t(x.th, x.en)}</button>)}</div>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[12px] text-slate-500">{t("จำนวน", "Sets")}</span>
        {COPY_SET_COUNTS.map((n) => <button key={n} type="button" className={chip(count === n)} onClick={() => setCount(n)}>{n}</button>)}
        {sizes.length > 1 && (
          <label className="ml-auto inline-flex items-center gap-1 text-[12px] text-slate-600" title={t("เขียนทุกขนาดพร้อมกัน ข้อความสั้น/ยาวตามกล่องของแต่ละขนาด", "Write every size at once, shortened to fit each size")}>
            <input type="checkbox" checked={allSizes} onChange={(e) => setAllSizes(e.target.checked)} /> {t(`ทุกขนาด (${sizes.length})`, `All sizes (${sizes.length})`)}
          </label>
        )}
      </div>
      <details className="rounded-lg border border-slate-200 px-2 py-1">
        <summary className="cursor-pointer text-[12px] text-slate-600"><Icon name="lock" /> {t(`กล่องข้อความ ${boxes.length} · ล็อก ${boxes.filter((b) => b.locked).length}`, `${boxes.length} text boxes · ${boxes.filter((b) => b.locked).length} locked`)}</summary>
        <div className="mt-1 max-h-40 space-y-0.5 overflow-y-auto">
          {boxes.map((b) => (
            <button key={b.key} type="button" onClick={() => toggleLock(boxId(b))} className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-[12px] hover:bg-slate-50">
              <Icon name={b.locked ? "lock" : "unlock"} className={b.locked ? "text-amber-600" : "text-slate-300"} />
              <span className="shrink-0 text-slate-500">{t(slotInfo(b.slot).th, slotInfo(b.slot).en)}{allSizes ? ` · ${sizeName(b.sizeKey)}` : ""}</span>
              <span className="min-w-0 flex-1 truncate text-slate-700">{b.text || "—"}</span>
              <span className="shrink-0 text-[10px] text-slate-400">≤{b.max}</span>
            </button>
          ))}
        </div>
      </details>
      <input value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={300} placeholder={t("ขอเพิ่ม (ไม่บังคับ) เช่น เน้นส่งฟรี", "Extra request (optional), e.g. stress free shipping")} className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[13px]" />
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => void write()} disabled={busy || !boxes.length}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-60">
          <Icon name="sparkles" /> {busy ? t("กำลังเขียน…", "Writing…") : sets.length ? t("เขียนใหม่", "Write again") : t(`เขียน ${count} ชุด`, `Write ${count} sets`)}
        </button>
        <AiModeSwitch ai={ai} />
      </div>
    </div>
  );

  const setList = (
    <div className="space-y-1.5">
      {sets.map((s, i) => {
        const w = warnings(s);
        const headline = boxes.find((b) => b.slot === "headline" && s[b.key]) ?? boxes.find((b) => s[b.key]);
        return (
          <div key={i} onClick={() => setSel(i)} className={`cursor-pointer rounded-lg border p-2 text-[12px] ${sel === i ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300"}`}>
            <div className="flex items-start gap-1">
              <span className="min-w-0 flex-1 font-medium text-slate-800">{i + 1}. {headline ? s[headline.key] : "—"}</span>
              <button type="button" onClick={(e) => { e.stopPropagation(); void saveToLib(s, true); }} className="text-slate-400 hover:text-amber-500" title={t("กดดาว (AI จำแนวนี้)", "Star (AI learns this style)")} aria-label={t("กดดาว", "Star")}><Icon name="star" /></button>
              <button type="button" onClick={(e) => { e.stopPropagation(); void saveToLib(s, false); }} className="text-slate-400 hover:text-violet-600" title={t("เก็บเข้าคลังข้อความ", "Save to library")} aria-label={t("เก็บ", "Save")}><Icon name="bookmark" /></button>
            </div>
            <div className="mt-0.5 text-slate-500">{boxes.filter((b) => s[b.key] && b !== headline).slice(0, 4).map((b) => s[b.key]).join(" · ")}</div>
            {w.length > 0 && <div className="mt-0.5 text-[11px] text-amber-600"><Icon name="alert-triangle" /> {t(`ยาวเกินกล่อง ${w.length} ช่อง (${w.map((b) => slotInfo(b.slot).th).join(", ")})`, `${w.length} box(es) too long (${w.map((b) => slotInfo(b.slot).en).join(", ")})`)}</div>}
          </div>
        );
      })}
    </div>
  );

  const libList = libErr ? <ErrorState title={t("โหลดคลังข้อความไม่ได้", "Could not load the copy library")} hint={libErr} onRetry={() => void loadLib()} />
    : !lib ? <LoadingState rows={3} />
    : !lib.length ? <EmptyState icon={<Icon name="bookmark" />} title={t("คลังข้อความยังว่าง", "Your copy library is empty")} hint={t("กด ☆ หรือ 🔖 ที่ชุดที่ AI เขียน เพื่อเก็บไว้ใช้ซ้ำ", "Star or save a set the AI wrote to reuse it")} />
    : (
      <div className="space-y-1.5">
        {lib.map((x) => {
          const vals = Object.values(x.values);
          return (
            <div key={x.id} onClick={() => setLibSel(x.id)} className={`cursor-pointer rounded-lg border p-2 text-[12px] ${libSel === x.id ? "border-violet-500 ring-2 ring-violet-200" : "border-slate-200 hover:border-slate-300"}`}>
              <div className="flex items-start gap-1">
                <span className="min-w-0 flex-1 font-medium text-slate-800">{x.values.headline ?? vals[0] ?? "—"}</span>
                <button type="button" onClick={(e) => { e.stopPropagation(); void patchLib(x, { starred: !x.starred }); }} className={x.starred ? "text-amber-500" : "text-slate-300 hover:text-amber-500"} aria-label={t("ดาว", "Star")}><Icon name="star" /></button>
                <button type="button" onClick={(e) => { e.stopPropagation(); void trashLib(x); }} className="text-slate-300 hover:text-rose-600" aria-label={t("ย้ายไปถังขยะ", "Move to trash")}><Icon name="trash" /></button>
              </div>
              <div className="mt-0.5 text-slate-500">{vals.filter((v) => v !== (x.values.headline ?? vals[0])).slice(0, 4).join(" · ")}</div>
              <input value={x.note} onClick={(e) => e.stopPropagation()} onChange={(e) => { const note = e.target.value; setLib((l) => (l ?? []).map((y) => (y.id === x.id ? { ...y, note } : y))); }}
                onBlur={(e) => void patchLib(x, { note: e.target.value })} placeholder={t("โน้ต (เช่น ใช้กับ 11.11)", "Note (e.g. for 11.11)")} className="mt-1 w-full rounded border border-slate-100 px-1.5 py-0.5 text-[11px]" />
              <div className="mt-0.5 text-[10px] text-slate-400">{x.created_by_name ?? ""} · {new Date(x.created_at).toLocaleDateString(tr("th-TH", "en-GB"), { day: "numeric", month: "short" })}</div>
            </div>
          );
        })}
      </div>
    );

  const right = (
    <div className="space-y-2">
      <div className="flex gap-1">
        <button type="button" className={chip(tab === "ai")} onClick={() => setTab("ai")}><Icon name="sparkles" /> {t("AI เขียน", "AI write")}</button>
        <button type="button" className={chip(tab === "lib")} onClick={() => setTab("lib")}><Icon name="bookmark" /> {t("คลังข้อความ", "Copy library")}{lib?.length ? ` (${lib.length})` : ""}</button>
      </div>
      {tab === "ai" ? <>{controls}{setList}</> : libList}
    </div>
  );

  return (
    <ERPModal open={open} onClose={onClose} size="xl" title={t("AI เขียนข้อความทั้งแบนเนอร์", "AI writes the whole banner copy")}
      description={t("เขียนทุกกล่องพร้อมกันหลายชุด · กดชุดเพื่อดูตัวอย่าง · กล่องที่ล็อกไม่เปลี่ยน · ไม่ส่งรูปให้ AI", "Writes every box at once in several sets · click a set to preview · locked boxes stay · no images are sent to AI")}
      footer={<div className="flex items-center justify-end gap-2">
        <button type="button" className={btn} onClick={onClose}>{t("ปิด", "Close")}</button>
        <button type="button" onClick={apply} disabled={!current} className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-50">
          <Icon name="check" /> {t(allSizes && tab === "ai" ? "ใช้ชุดนี้ทุกขนาด" : "ใช้ชุดนี้", allSizes && tab === "ai" ? "Use this set on all sizes" : "Use this set")}
        </button>
      </div>}>
      <div className={phone ? "space-y-3" : "grid gap-4"} style={phone ? undefined : { gridTemplateColumns: "minmax(0,1fr) 320px" }}>
        <div>
          {preview && <div className="rounded-xl bg-slate-100 p-2"><CardPreview doc={preview} className="mx-auto" maxHeight={phone ? 300 : 460} /></div>}
          <p className="mt-1 text-center text-[11px] text-slate-400">{t(`ตัวอย่างขนาด ${sizeName(sizeKey)} · ยังไม่บันทึกจนกว่าจะกดใช้`, `Preview ${sizeName(sizeKey)} · nothing changes until you apply`)}</p>
        </div>
        <div className={phone ? "" : "max-h-[62vh] overflow-y-auto pr-1"}>{right}</div>
      </div>
      <AiPromptDialog ai={ai} open={promptOpen} title={t("เขียนข้อความทั้งแบนเนอร์ (โหมด prompt)", "Write banner copy (prompt mode)")} load={loadPrompt} onClose={() => setPromptOpen(false)}
        onText={(text) => {
          const got = parseCopySets(text, boxes.filter((b) => !b.locked).map((b) => b.key));
          if (!got.length) return t("อ่านคำตอบไม่ออก — วางคำตอบ JSON ที่ได้ทั้งก้อน", "Could not read the answer — paste the whole JSON reply");
          setSets(got); setSel(0); setTab("ai");
        }} />
    </ERPModal>
  );
}
