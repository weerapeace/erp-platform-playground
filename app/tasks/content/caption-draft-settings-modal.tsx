"use client";

/**
 * ⚙️ ป๊อปตั้งค่า "ให้ AI ร่าง" แคปชั่น (เจ้าของเลือก 2026-12-14 · รอบ 2)
 *   แท็บ สไตล์        — กดแพลตฟอร์มด้านบน แล้วเลือกสไตล์ได้ทุกแบบ (มีคำอธิบาย + ตัวอย่าง) · คำสั่งเพิ่มต่อแพลตฟอร์ม · แม่แบบ
 *   แท็บ ข้อมูล/ภาษา   — ให้ AI อ่านอะไรก่อน · ภาษา TH/EN/TH+EN · ถ้ามีแคปชั่นอยู่แล้ว ข้าม/ทับ/เสนอทางเลือก
 *   แท็บ แฮชแท็ก      — ต้องมีอะไร · แท็กบังคับ · จำนวนต่อแพลตฟอร์ม
 *   แท็บ สไตล์ของแบรนด์ — เพิ่ม/แก้/ลบสไตล์เอง (ชื่อ · คำอธิบาย · ตัวอย่าง · คำสั่ง AI)
 *   2026-12-15: ทุกแพลตฟอร์มในระบบ (ที่ติ๊กลงขึ้นก่อน) · ตั้งละเอียดต่อแพลตฟอร์ม (ความยาว/ภาษา/อีโมจิ/ใส่อะไร) · เขียนกี่แบบ · แท็บ ความจำ AI · ปุ่ม บันทึก + ร่างเลย
 *   บันทึก: เป็นค่าของแบรนด์ (จำไว้ทุกโพสต์) หรือ เฉพาะโพสต์นี้ · ของกลาง ERPModal / Choice / ScrollTabs
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Choice } from "@/components/choice";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import {
  allStyles, DEFAULT_HASHTAG_COUNT, EMOJI_OPTS, INCLUDE_OPTS, LENGTH_OPTS, type AiMemory, type DraftEmoji, type DraftInclude, type DraftLength, type PlatformTune, DRAFT_SOURCES, HASHTAG_MUSTS, hashtagCount, normalizeDraftSettings, styleFor, styleMeta,
  type DraftLang, type DraftSettings, type DraftSource, type ExistingMode, type HashtagMust, type StylePreset,
} from "@/lib/caption-draft";

type Tab = "style" | "source" | "hashtags" | "custom" | "memory";

export function CaptionDraftSettingsModal({ brandId, brandLabel, contentId, platforms, ticked = [], platformLabel, templates, initial, postOverride, canSave, onClose, onSaved, onSaveAndDraft, initialTab }: {
  brandId: string | null; brandLabel: string; contentId: string;
  /** ทุกแพลตฟอร์มในระบบ (ตัวที่ติ๊กลงโพสต์นี้ควรอยู่หน้า) */
  platforms: string[];
  /** แพลตฟอร์มที่ติ๊กลงโพสต์นี้ — ตัวอื่นโชว์จาง แต่ตั้งค่าไว้ได้ */
  ticked?: string[];
  platformLabel: (p: string) => string;
  /** บันทึกแล้วสั่งร่างทันที */
  onSaveAndDraft?: () => void;
  initialTab?: Tab;
  templates: { key: string; label: string }[];
  initial: DraftSettings; postOverride: boolean; canSave: boolean;
  onClose: () => void;
  /** scope = brand | post (null settings = ล้างค่าเฉพาะโพสต์) */
  onSaved: (s: DraftSettings, scope: "brand" | "post") => void;
}) {
  const t = useT();
  const toast = useToast();
  const [s, setS] = useState<DraftSettings>(() => normalizeDraftSettings(initial));
  const [orig] = useState(() => JSON.stringify(normalizeDraftSettings(initial)));
  const [tab, setTab] = useState<Tab>(initialTab ?? "style");
  const [plat, setPlat] = useState(ticked[0] ?? platforms[0] ?? "facebook");
  const tune: PlatformTune = s.per[plat] ?? {};
  const setTune = (p: Partial<PlatformTune>) => {
    const next: PlatformTune = { ...tune, ...p };
    (Object.keys(next) as (keyof PlatformTune)[]).forEach((k) => { const v = next[k]; if (v == null || (Array.isArray(v) && !v.length)) delete next[k]; });
    const per = { ...s.per }; if (Object.keys(next).length) per[plat] = next; else delete per[plat];
    patch({ per });
  };
  const [scope, setScope] = useState<"brand" | "post">(postOverride ? "post" : "brand");
  const [busy, setBusy] = useState(false);
  const [editStyle, setEditStyle] = useState<StylePreset | null>(null);
  const dirty = JSON.stringify(s) !== orig || scope !== (postOverride ? "post" : "brand");
  const styles = useMemo(() => allStyles(s), [s]);
  const patch = (p: Partial<DraftSettings>) => setS((x) => ({ ...x, ...p }));

  const save = async (andDraft = false) => {
    setBusy(true);
    try {
      const body = scope === "post" ? { scope, content_id: contentId, settings: s } : { scope, brand_id: brandId, settings: s };
      const r = await apiFetch("/api/ai/caption-draft-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      // เปลี่ยนจาก "เฉพาะโพสต์" กลับเป็น "ของแบรนด์" → ล้างค่าเฉพาะโพสต์ทิ้ง
      if (scope === "brand" && postOverride) await apiFetch("/api/ai/caption-draft-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope: "post", content_id: contentId, settings: null }) });
      const before = j.data?.before as DraftSettings | null | undefined;
      onSaved(s, scope);
      if (scope === "brand" && before) {
        toast.undo(t(`บันทึกตั้งค่าของ ${brandLabel} แล้ว`, `Saved settings for ${brandLabel}`), async () => {
          await apiFetch("/api/ai/caption-draft-settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope: "brand", brand_id: brandId, settings: before }) });
          onSaved(before, "brand");
        }, { ms: 8000 });
      } else toast.success(scope === "post" ? t("บันทึกเฉพาะโพสต์นี้แล้ว", "Saved for this post") : t("บันทึกแล้ว", "Saved"));
      if (andDraft) onSaveAndDraft?.();
    } catch (e) { toast.error(t(`บันทึกไม่สำเร็จ: ${(e as Error).message}`, `Couldn't save: ${(e as Error).message}`)); }
    finally { setBusy(false); }
  };

  const curStyle = styleFor(plat, s);
  const tabs = [
    { key: "style", label: t("สไตล์", "Style"), icon: "i:pencil" },
    { key: "source", label: t("ข้อมูล / ภาษา", "Sources / language"), icon: "i:database" },
    { key: "hashtags", label: t("แฮชแท็ก", "Hashtags"), icon: "i:hash" },
    { key: "memory", label: t("ความจำ AI", "AI memory"), icon: "i:brain" },
    { key: "custom", label: `${t("สไตล์ของแบรนด์", "Brand styles")}${s.custom_styles.length ? ` (${s.custom_styles.length})` : ""}`, icon: "i:plus" },
  ];

  return (
    <ERPModal open onClose={onClose} size="lg" hasUnsavedChanges={dirty}
      title={`${t("ตั้งค่า AI ร่าง", "AI draft settings")} · ${brandLabel || t("ทุกแบรนด์", "All brands")}`}
      footer={<div className="flex flex-wrap items-center justify-between gap-2 w-full">
        <Choice use="one" value={scope} onChange={(k) => setScope(k as "brand" | "post")} collapseAt={false}
          options={[{ key: "brand", label: t("จำเป็นค่าของแบรนด์", "Save for the brand") }, { key: "post", label: t("ใช้เฉพาะโพสต์นี้", "This post only") }]} />
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-9 px-3 text-sm text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void save()} disabled={busy || !canSave || !dirty}
            title={canSave ? undefined : t("ต้องมีสิทธิ์ใช้ AI แคปชั่น", "Needs AI caption access")}
            className="h-9 px-4 text-sm font-medium text-violet-700 border border-violet-300 bg-white rounded-lg hover:bg-violet-50 disabled:opacity-50">{busy ? t("กำลังบันทึก...", "Saving...") : t("บันทึกค่า", "Save")}</button>
          {onSaveAndDraft && (
            <button type="button" onClick={() => { if (dirty) void save(true); else { onClose(); onSaveAndDraft(); } }} disabled={busy || !canSave}
              className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50"><Icon value="i:sparkles" className="mr-1" />{dirty ? t("บันทึก + ร่างเลย", "Save + draft now") : t("ร่างเลย", "Draft now")}</button>
          )}
        </div>
      </div>}>
      <div className="space-y-3">
        <Choice use="section" value={tab} onChange={(k) => setTab(k as Tab)} options={tabs} />

        {tab === "style" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400">{t("ตั้งให้:", "Set for:")}</span>
              {platforms.map((p) => (
                <button key={p} type="button" onClick={() => setPlat(p)} title={ticked.length && !ticked.includes(p) ? t("ยังไม่ได้ติ๊กลงโพสต์นี้ — ตั้งค่าไว้ใช้ทีหลังได้", "Not ticked on this post — you can still set it") : undefined}
                  className={`h-7 px-2.5 rounded-full border text-xs ${p === plat ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200 hover:border-violet-300"} ${p !== plat && ticked.length && !ticked.includes(p) ? "opacity-55" : ""}`}>
                  {platformLabel(p)} · <span className="opacity-80">{t(styleMeta(styleFor(p, s), s).th, styleMeta(styleFor(p, s), s).en)}</span>
                </button>
              ))}
            </div>
            <Choice use="action" collapseAt={false} collapseAtMobile={false} value={curStyle}
              onChange={(k) => patch({ styles: { ...s.styles, [plat]: k } })}
              options={styles.map((st) => ({ key: st.key, label: st.th, label_en: st.en, icon: st.custom ? "i:star" : "i:pencil",
                hint: `${st.desc_th}${st.example ? ` · เช่น “${st.example}”` : ""}`, hint_en: `${st.desc_en || st.desc_th}${st.example ? ` · e.g. “${st.example}”` : ""}` }))} />
            <label className="block">
              <span className="text-[11px] text-slate-500">{t(`คำสั่งเพิ่มสำหรับ ${platformLabel(plat)} (ไม่บังคับ)`, `Extra instructions for ${platformLabel(plat)} (optional)`)}</span>
              <textarea value={s.extra[plat] ?? ""} rows={2} maxLength={400} onChange={(e) => patch({ extra: { ...s.extra, [plat]: e.target.value } })}
                placeholder={t("เช่น ขึ้นต้นด้วยอีโมจิ 1 ตัว · ห้ามใช้คำว่า 'ถูกที่สุด'", "e.g. start with one emoji · don't say 'cheapest'")}
                className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
            </label>
            {/* ตั้งละเอียดต่อแพลตฟอร์ม (2026-12-15) — ไม่เลือก = ตามค่ารวม */}
            <div className="rounded-lg border border-slate-200 p-2.5 space-y-2.5">
              <p className="text-[11px] font-medium text-slate-500">{t(`ตั้งละเอียดสำหรับ ${platformLabel(plat)}`, `Fine-tune for ${platformLabel(plat)}`)}</p>
              <Choice use="one" label={t("ความยาว", "Length")} value={tune.length ?? "auto"} collapseAt={false}
                onChange={(k) => setTune({ length: k === "auto" ? undefined : (k as DraftLength) })}
                options={[{ key: "auto", label: "ตามแพลตฟอร์ม", label_en: "Auto" }, ...LENGTH_OPTS.map((o) => ({ key: o.key, label: o.th, label_en: o.en }))]} />
              <Choice use="one" label={t("ภาษา", "Language")} value={tune.lang ?? "auto"} collapseAt={false}
                onChange={(k) => setTune({ lang: k === "auto" ? undefined : (k as DraftLang) })}
                options={[{ key: "auto", label: "ตามค่ารวม", label_en: "Same as overall" }, { key: "th", label: "ไทย", label_en: "Thai" }, { key: "en", label: "อังกฤษ", label_en: "English" }, { key: "both", label: "ไทย + อังกฤษ", label_en: "Thai + English" }]} />
              <Choice use="one" label={t("อีโมจิ", "Emoji")} value={tune.emoji ?? "auto"} collapseAt={false}
                onChange={(k) => setTune({ emoji: k === "auto" ? undefined : (k as DraftEmoji) })}
                options={[{ key: "auto", label: "ให้ AI เลือก", label_en: "AI decides" }, ...EMOJI_OPTS.map((o) => ({ key: o.key, label: o.th, label_en: o.en }))]} />
              <Choice use="few" label={t("ต้องพูดถึงในแคปชั่น", "Must mention")} values={tune.include ?? []} collapseAt={false}
                onChange={(v) => setTune({ include: v as DraftInclude[] })}
                options={INCLUDE_OPTS.map((o) => ({ key: o.key, label: o.th, label_en: o.en }))} />
            </div>
            <label className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-[11px] text-slate-500">{t("แม่แบบแคปชั่น (ไม่บังคับ)", "Caption template (optional)")}</span>
              <select value={s.template ?? ""} onChange={(e) => patch({ template: e.target.value || null })} className="h-8 rounded-lg border border-slate-200 px-2 text-sm">
                <option value="">{t("— ไม่เปลี่ยนแม่แบบ —", "— Keep current template —")}</option>
                {templates.map((tp) => <option key={tp.key} value={tp.key}>{tp.label}</option>)}
              </select>
              <span className="text-[11px] text-slate-400">{t("AI เขียนเฉพาะส่วน {caption} — ลิงก์/ราคาเติมจากแม่แบบ", "AI writes only {caption} — links/prices come from the template")}</span>
            </label>
          </div>
        )}

        {tab === "source" && (
          <div className="space-y-4">
            <Choice use="switches" label={t("ให้ AI อ่านอะไรก่อนเขียน", "What should AI read first?")} values={s.sources} onChange={(v) => patch({ sources: v as DraftSource[] })}
              options={DRAFT_SOURCES.map((d) => ({ key: d.key, label: d.th, label_en: d.en, hint: d.hint_th, hint_en: d.hint_en }))} />
            <Choice use="one" label={t("ภาษา", "Language")} value={s.lang} onChange={(k) => patch({ lang: k as DraftLang })} collapseAt={false}
              options={[{ key: "th", label: "ไทย", label_en: "Thai" }, { key: "en", label: "อังกฤษ", label_en: "English" }, { key: "both", label: "ไทย + อังกฤษ", label_en: "Thai + English" }]} />
            <Choice use="one" label={t("ปุ่มใหญ่เขียนกี่แบบ", "How many versions")} value={String(s.variants)} onChange={(k) => patch({ variants: k === "3" ? 3 : 1 })} collapseAt={false}
              options={[{ key: "1", label: "1 แบบ (ใส่ลงช่องเลย)", label_en: "1 (fill in directly)" }, { key: "3", label: "หลายแบบ (ให้เลือกก่อน)", label_en: "Several (pick first)" }]} />
            <Choice use="action" label={t("ถ้ามีแคปชั่นอยู่แล้ว", "If a caption already exists")} value={s.existing} onChange={(k) => patch({ existing: k as ExistingMode })} collapseAt={false}
              options={[
                { key: "skip", label: "ข้าม", label_en: "Skip", icon: "i:player-skip-forward", hint: "เขียนเฉพาะช่องที่ยังว่าง", hint_en: "Only fill empty ones" },
                { key: "overwrite", label: "เขียนทับ", label_en: "Overwrite", icon: "i:replace", hint: "ให้ดู “เดิม → ใหม่” ก่อนกดรับ", hint_en: "Shows old → new before you accept" },
                { key: "alternative", label: "เสนอเป็นทางเลือก", label_en: "Offer as option", icon: "i:arrows-split", hint: "ของเดิมไม่หาย เลือกเองว่าจะใช้ไหม", hint_en: "Keeps the old one; you choose" },
              ]} />
          </div>
        )}

        {tab === "hashtags" && (
          <div className="space-y-4">
            <Choice use="few" label={t("แฮชแท็กต้องมี", "Hashtags must include")} values={s.hashtags.must} onChange={(v) => patch({ hashtags: { ...s.hashtags, must: v as HashtagMust[] } })} collapseAt={false}
              options={HASHTAG_MUSTS.map((m) => ({ key: m.key, label: m.th, label_en: m.en }))} />
            <label className="block">
              <span className="text-[11px] text-slate-500">{t("แท็กที่ต้องใส่ทุกครั้ง (คั่นด้วยเว้นวรรค)", "Tags to always include (space separated)")}</span>
              <input value={s.hashtags.required} maxLength={300} onChange={(e) => patch({ hashtags: { ...s.hashtags, required: e.target.value } })}
                placeholder="#LouisMontini #ของแท้" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm" />
            </label>
            <div className="space-y-1.5">
              <p className="text-[11px] text-slate-500">{t("จำนวนต่อแพลตฟอร์ม (ไม่เกินที่แพลตฟอร์มรับ)", "Count per platform (capped at the platform limit)")}</p>
              {platforms.map((p) => {
                const n = hashtagCount(p, s);
                return (
                  <div key={p} className="flex items-center gap-2">
                    <span className="w-24 shrink-0 text-xs text-slate-600">{platformLabel(p)}</span>
                    <input type="range" min={0} max={30} step={1} value={n} className="flex-1 accent-violet-600"
                      onChange={(e) => patch({ hashtags: { ...s.hashtags, counts: { ...s.hashtags.counts, [p]: Number(e.target.value) } } })} />
                    <span className="w-8 text-right text-xs tabular-nums">{n}</span>
                    {s.hashtags.counts[p] != null && s.hashtags.counts[p] !== (DEFAULT_HASHTAG_COUNT[p] ?? 5) && (
                      <button type="button" onClick={() => { const c = { ...s.hashtags.counts }; delete c[p]; patch({ hashtags: { ...s.hashtags, counts: c } }); }}
                        className="text-[11px] text-slate-400 hover:text-violet-700" title={t("กลับเป็นค่าเริ่ม", "Reset")}><Icon value="i:rotate" /></button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "memory" && <MemoryTab brandId={brandId} platforms={platforms} platformLabel={platformLabel} />}

        {tab === "custom" && (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-500">{t("เพิ่มสไตล์ของแบรนด์เอง — จะโผล่ในแท็บสไตล์ให้ทุกแพลตฟอร์มเลือกได้", "Add your own brand styles — they appear in the Style tab for every platform")}</p>
            {s.custom_styles.map((cs) => (
              <div key={cs.key} className="flex items-start gap-2 rounded-lg border border-slate-200 p-2">
                <div className="min-w-0 flex-1"><b className="text-sm font-medium">{t(cs.th, cs.en)}</b><p className="text-[11px] text-slate-500">{cs.desc_th || cs.prompt.slice(0, 120)}</p></div>
                <button type="button" onClick={() => setEditStyle(cs)} className="h-7 px-2 text-xs border border-slate-200 rounded-md hover:bg-slate-50"><Icon name="edit" /> {t("แก้", "Edit")}</button>
                <button type="button" onClick={() => {
                  const prev = s;
                  const styles2 = Object.fromEntries(Object.entries(s.styles).filter(([, v]) => v !== cs.key));
                  patch({ custom_styles: s.custom_styles.filter((x) => x.key !== cs.key), styles: styles2 });
                  toast.undo(t("ลบสไตล์แล้ว (ยังไม่บันทึก)", "Style removed (not saved yet)"), () => setS(prev));
                }} className="h-7 px-2 text-xs text-rose-600 border border-rose-200 rounded-md hover:bg-rose-50"><Icon name="delete" /> {t("ลบ", "Delete")}</button>
              </div>
            ))}
            <button type="button" disabled={s.custom_styles.length >= 20}
              onClick={() => setEditStyle({ key: `c_${Date.now().toString(36).slice(-6)}`, th: "", en: "", desc_th: "", desc_en: "", example: "", prompt: "", custom: true })}
              className="h-8 px-3 text-sm text-violet-700 border border-dashed border-violet-300 rounded-lg hover:bg-violet-50 disabled:opacity-50">＋ {t("เพิ่มสไตล์", "Add style")}</button>
          </div>
        )}
      </div>

      {editStyle && (
        <StyleEditModal value={editStyle} onClose={() => setEditStyle(null)}
          onSave={(v) => { patch({ custom_styles: s.custom_styles.some((x) => x.key === v.key) ? s.custom_styles.map((x) => (x.key === v.key ? v : x)) : [...s.custom_styles, v] }); setEditStyle(null); }} />
      )}
    </ERPModal>
  );
}

function StyleEditModal({ value, onClose, onSave }: { value: StylePreset; onClose: () => void; onSave: (v: StylePreset) => void }) {
  const t = useT();
  const [v, setV] = useState(value);
  const [err, setErr] = useState("");
  const dirty = JSON.stringify(v) !== JSON.stringify(value);
  const field = (k: keyof StylePreset, label: string, rows = 1, ph = "") => (
    <label className="block">
      <span className="text-[11px] text-slate-500">{label}</span>
      {rows > 1
        ? <textarea rows={rows} value={String(v[k] ?? "")} placeholder={ph} onChange={(e) => { setV({ ...v, [k]: e.target.value }); setErr(""); }} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm" />
        : <input value={String(v[k] ?? "")} placeholder={ph} onChange={(e) => { setV({ ...v, [k]: e.target.value }); setErr(""); }} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm" />}
    </label>
  );
  return (
    <ERPModal open onClose={onClose} size="md" hasUnsavedChanges={dirty} title={value.th ? t("แก้สไตล์", "Edit style") : t("เพิ่มสไตล์", "Add style")}
      footer={<div className="flex items-center justify-end gap-2 w-full">
        {err && <span className="mr-auto text-[13px] text-rose-600">{err}</span>}
        <button type="button" onClick={onClose} className="h-9 px-3 text-sm text-slate-600 border border-slate-200 rounded-lg">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => { if (!v.th.trim() || !v.prompt.trim()) { setErr(t("ใส่ชื่อและคำสั่ง AI ก่อน", "Enter a name and AI instructions first")); return; } onSave({ ...v, th: v.th.trim(), en: v.en.trim() || v.th.trim(), custom: true }); }}
          className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700">{t("ใช้สไตล์นี้", "Use this style")}</button>
      </div>}>
      <div className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{field("th", t("ชื่อ (ไทย)", "Name (Thai)"), 1, "เล่าแบบเพื่อนสนิท")}{field("en", t("ชื่อ (อังกฤษ)", "Name (English)"), 1, "Best-friend tone")}</div>
        {field("desc_th", t("คำอธิบาย (ไทย)", "Description (Thai)"), 2, "คุยเหมือนเพื่อนแนะนำของ ใช้คำว่า 'แก'")}
        {field("desc_en", t("คำอธิบาย (อังกฤษ)", "Description (English)"), 2)}
        {field("example", t("ตัวอย่างประโยค", "Example line"), 1, "แก ใบนี้คือดีมาก ใส่บัตรได้ทั้งกระเป๋า")}
        {field("prompt", t("คำสั่งให้ AI", "Instructions for AI"), 4, "เขียนเหมือนเพื่อนสนิทแนะนำของ เป็นกันเอง ประโยคสั้น ไม่เกิน 4 บรรทัด")}
      </div>
    </ERPModal>
  );
}

/** แท็บ "ความจำ AI" — ชอบ/ไม่ชอบ ต่อแบรนด์ (ทุกแพลตฟอร์ม หรือเฉพาะแพลตฟอร์ม) · บันทึกทันที · ลบแล้วย้อนกลับได้ */
function MemoryTab({ brandId, platforms, platformLabel }: { brandId: string | null; platforms: string[]; platformLabel: (p: string) => string }) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState<AiMemory[] | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [edit, setEdit] = useState<{ id?: string; kind: "like" | "dislike"; text: string; platform: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!brandId) { setList([]); return; }
    apiFetch(`/api/ai/caption-draft-settings?brand_id=${brandId}`).then((r) => r.json()).then((j) => setList(j?.data?.memory ?? [])).catch(() => setList([]));
  }, [brandId]);
  const call = async (body: Record<string, unknown>) => {
    const r = await apiFetch("/api/ai/caption-draft-settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand_id: brandId, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
    setList(j.data.memory ?? []);
    return j.data as { removed: AiMemory | null };
  };
  if (!brandId) return <p className="text-sm text-slate-500">{t("เลือกแบรนด์ของโพสต์ก่อน — ความจำ AI เก็บแยกตามแบรนด์", "Pick the post's brand first — AI memory is kept per brand")}</p>;
  const shown = (list ?? []).filter((m) => filter === "all" || m.platform === filter || (filter === "_all" && !m.platform));
  return (
    <div className="space-y-2">
      <p className="text-[11px] text-slate-500">{t("AI อ่านข้อเหล่านี้ทุกครั้งที่ร่างแคปชั่นของแบรนด์นี้ · กด 👍/👎 ใต้แคปชั่นในลิ้นชักก็จดมาที่นี่", "AI reads these every time it drafts for this brand · 👍/👎 under a caption also saves here")}</p>
      <div className="flex flex-wrap gap-1">
        {[["all", t("ทั้งหมด", "All")], ["_all", t("ทุกแพลตฟอร์ม", "Every platform")], ...platforms.map((p) => [p, platformLabel(p)])].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} className={`h-7 px-2.5 rounded-full border text-xs ${filter === k ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-600 border-slate-200"}`}>{l}</button>
        ))}
      </div>
      {list == null ? <p className="text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
        : shown.length === 0 ? <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-400">{t("ยังไม่มีข้อจำ — เพิ่มเอง หรือกด 👍/👎 ใต้แคปชั่น", "Nothing yet — add one, or use 👍/👎 under a caption")}</p>
        : <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {shown.map((m) => (
            <div key={m.id} className="flex items-start gap-2 px-2.5 py-2 text-sm">
              <Icon value={m.kind === "like" ? "i:thumb-up" : "i:thumb-down"} className={m.kind === "like" ? "text-emerald-600 mt-0.5" : "text-rose-600 mt-0.5"} />
              <span className="min-w-0 flex-1">{m.text}<span className="ml-1.5 text-[11px] text-slate-400">· {m.platform ? platformLabel(m.platform) : t("ทุกแพลตฟอร์ม", "every platform")}</span></span>
              <button type="button" onClick={() => setEdit({ id: m.id, kind: m.kind, text: m.text, platform: m.platform })} className="text-slate-400 hover:text-violet-700" title={t("แก้", "Edit")}><Icon name="edit" /></button>
              <button type="button" onClick={async () => {
                try { const r = await call({ op: "memory_delete", id: m.id }); const rm = r.removed;
                  toast.undo(t("ลบข้อจำแล้ว", "Memory removed"), async () => { if (rm) await call({ op: "memory_add", memory: rm }); });
                } catch (e) { toast.error((e as Error).message); }
              }} className="text-slate-400 hover:text-rose-600" title={t("ลบ", "Delete")}><Icon name="delete" /></button>
            </div>
          ))}
        </div>}
      {edit ? (
        <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-2.5 space-y-2">
          <Choice use="one" value={edit.kind} onChange={(k) => setEdit({ ...edit, kind: k as "like" | "dislike" })} collapseAt={false}
            options={[{ key: "like", label: "👍 ชอบ / ให้ทำ", label_en: "👍 Like / do this" }, { key: "dislike", label: "👎 ไม่ชอบ / ห้ามทำ", label_en: "👎 Dislike / avoid" }]} />
          <input value={edit.text} maxLength={300} autoFocus onChange={(e) => setEdit({ ...edit, text: e.target.value })}
            placeholder={t("เช่น ไม่ต้องขึ้นต้นด้วย 'ใบเดียวจบ'", "e.g. don't open with 'one bag for everything'")} className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <select value={edit.platform ?? ""} onChange={(e) => setEdit({ ...edit, platform: e.target.value || null })} className="h-8 rounded-lg border border-slate-200 px-2 text-sm">
              <option value="">{t("ทุกแพลตฟอร์ม", "Every platform")}</option>
              {platforms.map((p) => <option key={p} value={p}>{platformLabel(p)}</option>)}
            </select>
            <button type="button" onClick={() => setEdit(null)} className="ml-auto h-8 px-3 text-sm text-slate-600 border border-slate-200 rounded-lg bg-white">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={busy || !edit.text.trim()} onClick={async () => {
              setBusy(true);
              try { await call({ op: edit.id ? "memory_update" : "memory_add", memory: edit }); setEdit(null); toast.success(t("จำไว้แล้ว", "Saved to memory")); }
              catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
            }} className="h-8 px-3 text-sm font-medium text-white bg-violet-600 rounded-lg disabled:opacity-50">{t("จำไว้", "Remember")}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setEdit({ kind: "dislike", text: "", platform: null })} className="h-8 px-3 text-sm text-violet-700 border border-dashed border-violet-300 rounded-lg hover:bg-violet-50">＋ {t("เพิ่มข้อจำเอง", "Add a memory")}</button>
      )}
    </div>
  );
}
