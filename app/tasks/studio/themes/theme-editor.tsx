"use client";

/** 🎨 แผงแก้ธีม: ภาพตัวอย่างบนเทมเพลตจริง + สี · ฟอนต์ · โทนแสง · ช่วงวัน · คำประจำธีม (ยังไม่บันทึกจนกดบันทึก) */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Choice } from "@/components/choice";
import { BrandSelect } from "@/components/brand-select";
import { DateInput } from "@/components/date-input";
import { RangeInput } from "@/components/range-input";
import { SaveButton } from "@/components/save-button";
import { SearchableSelect } from "@/components/searchable-select";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { ListDetailBody, ListDetailFooter } from "@/components/list-detail-layout";
import { loadBrandFont } from "@/lib/brand-font-loader";
import { extractColors } from "@/lib/creative-studio-palette";
import type { BrandFont } from "@/lib/creative-studio-type";
import { uploadFontFamily } from "@/lib/gift-card-design";
import { apiFetch } from "@/lib/api";
import type { PsdTemplate } from "@/lib/studio-psd-templates";
import { HEAD_FONTS, MAX_THEME_WORDS, NO_TONE, SCRIPT_FONTS, SPACING, TONE_FIELDS, colorsFromPalette, mergeTheme, previewTheme, toneFromPixels, type StudioTheme, type ThemeColors, type ThemeFont, type ThemeInput } from "@/lib/studio-themes";
import { applyWords, nextDouble, wordTitle, type WordSet } from "@/lib/studio-tpl-words";
import { TemplatePreview } from "../ps-templates/template-preview";
import { WordRow } from "../ps-templates/word-bank";

const BTN = "inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const IN = "w-full min-w-0 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm focus:border-violet-500 focus:outline-none disabled:bg-slate-50";
const H = "text-sm font-semibold text-slate-700";
const fontKey = (f: ThemeFont) => `${f.font_id ?? ""}|${f.family}|${f.weight}`;
const cssFamily = (f: ThemeFont) => `"${f.font_id ? uploadFontFamily(f.font_id) : f.family}", serif`;

/** อ่านพิกเซลรูปต้นแบบในเครื่อง (ไม่อัปโหลด) */
async function readPixels(file: File): Promise<Uint8ClampedArray> {
  const bmp = await createImageBitmap(file), k = Math.min(1, 200 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d"); if (!g) throw new Error("canvas");
  g.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
  return g.getImageData(0, 0, c.width, c.height).data;
}

function FontField({ label, value, list, fonts, disabled, onChange }: { label: string; value: ThemeFont; list: ThemeFont[]; fonts: BrandFont[]; disabled: boolean; onChange: (f: ThemeFont) => void }) {
  const t = useT();
  const own = useMemo(() => fonts.filter((f) => !f.italic && !f.deleted_at).map((f): ThemeFont => ({ family: f.family || f.name, weight: f.weight || 400, font_id: f.id })), [fonts]);
  const all = [...list, ...own], opts = all.some((f) => fontKey(f) === fontKey(value)) ? all : [value, ...all];
  useEffect(() => { if (value.font_id) void loadBrandFont(value.font_id, { weight: value.weight }); }, [value.font_id, value.weight]);
  return (
    <div className="min-w-0 text-[12px] text-slate-500">{label}
      <SearchableSelect disabled={disabled} value={fontKey(value)} onChange={(k) => { const f = opts.find((x) => fontKey(x) === k); if (f) onChange(f); }}
        options={opts.map((f) => ({ value: fontKey(f), label: `${f.family}${f.weight !== 400 ? ` ${f.weight}` : ""}${f.font_id ? t(" (คลังของทีม)", " (team library)") : ""}` }))} />
      <div className="mt-1 truncate rounded-lg bg-slate-50 px-2 py-1 text-[22px] leading-8 text-slate-800" style={{ fontFamily: cssFamily(value), fontWeight: value.weight }}>New Arrival 11.11</div>
    </div>
  );
}

export function ThemeEditor({ id, value, dirty, saving, canEdit, templates, brands, fonts, brandThemes, onChange, onSave, onRevert, onDuplicate, onDelete }: {
  id: string; value: ThemeInput; dirty: boolean; saving: boolean; canEdit: boolean; templates: PsdTemplate[]; brands: { id: string; name: string }[]; fonts: BrandFont[]; brandThemes: StudioTheme[];
  onChange: (p: Partial<ThemeInput>) => void; onSave: () => Promise<void>; onRevert: () => void; onDuplicate: () => void; onDelete: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [tplId, setTplId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [colorKey, setColorKey] = useState<keyof ThemeColors>("main");
  const [word, setWord] = useState(0);
  const [bank, setBank] = useState<WordSet[] | null>(null);
  const [reading, setReading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setWord(0); setColorKey("main"); }, [id]);
  useEffect(() => { let on = true; apiFetch("/api/studio/psd-words").then((r) => r.json()).then((j) => { if (on) setBank(j.data ?? []); }).catch(() => { if (on) setBank([]); }); return () => { on = false; }; }, []);

  const fest = value.kind === "festival", tpl = templates.find((x) => x.id === tplId) ?? templates[0] ?? null, size = tpl?.sizes[0];
  const day = nextDouble(new Date()), w = value.words[word] ?? value.words[0];
  const brand = fest ? brandThemes.find((b) => b.id === brandId) ?? null : null;
  const theme = brand ? mergeTheme(brand, { ...value, id: "preview", created_at: "", updated_at: "", deleted_at: null }) : previewTheme(value);
  const setWords = (words: WordSet[]) => onChange({ words });
  const addWord = (x?: WordSet) => { if (value.words.length >= MAX_THEME_WORDS) { toast.warning(t(`ใส่ได้ไม่เกิน ${MAX_THEME_WORDS} สำนวน`, `Up to ${MAX_THEME_WORDS} phrases`)); return; } setWords([...value.words, x ? { ...x, id: `t${Date.now().toString(36)}` } : { id: `t${Date.now().toString(36)}`, group: "other", top: "", mid: "", bottom: "", big: ["", "", ""], line: "" }]); setWord(value.words.length); };
  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    const old = { colors: value.colors, tone: value.tone };
    try {
      const px = await readPixels(file);
      onChange({ colors: colorsFromPalette(extractColors(px, { k: 8 })), tone: toneFromPixels(px) });
      toast.undo(t("ตั้งสีและโทนแสงจากรูปแล้ว ปรับต่อได้ ฟอนต์ต้องเลือกเอง", "Colours and light set from the photo. Adjust as you like; choose the fonts yourself"), () => onChange(old));
    } catch { toast.error(t("อ่านรูปนี้ไม่ได้ ใช้ไฟล์ JPG, PNG หรือ WebP", "Couldn't read this picture. Use a JPG, PNG or WebP file")); } finally { setReading(false); }
  };
  const COLORS: { key: keyof ThemeColors; label: string }[] = [{ key: "main", label: t("สีหลัก", "Main") }, { key: "second", label: t("สีรอง", "Second") }, { key: "mid", label: t("คำกลาง", "Middle word") }];

  return (
    <>
      <ListDetailBody className="p-3">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(340px,400px)]">
          <div className="min-w-0 space-y-3 xl:sticky xl:top-0 xl:self-start">
            {tpl && size ? <>
              <TemplatePreview templateId={tpl.id} size={size} photos={{}} words={w ? applyWords(size.texts, w, day) : {}} color={null} theme={theme} />
              {templates.length > 1 && <Choice use="one" value={tpl.id} onChange={setTplId} options={templates.map((x) => ({ key: x.id, label: t(x.name, x.name_en || x.name) }))} />}
            </> : <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">{t("ยังไม่มีเทมเพลตให้ดูตัวอย่าง ตั้งค่าธีมไว้ก่อนได้", "No template to preview yet. You can still set up the theme")}</p>}
            {fest && <div className="space-y-2 rounded-lg border border-slate-200 p-2.5 text-[13px] text-slate-700">
              <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" disabled={!canEdit} checked={value.font_from_brand} onChange={(e) => onChange({ font_from_brand: e.target.checked })} />
                <span>{t("ใช้ฟอนต์ของแบรนด์ เมื่อเลือกคู่กับธีมแบรนด์", "Use the brand's fonts when combined with a brand theme")}<span className="block text-[12px] text-slate-500">{t("สี โทนแสง และคำ ตามเทศกาล", "Colours, light and words come from the festival")}</span></span></label>
              <div className="flex items-center gap-2"><span className="shrink-0 text-[12px] text-slate-500">{t("ลองดูกับแบรนด์", "Try with a brand")}</span><div className="min-w-0 flex-1"><SearchableSelect value={brandId} onChange={setBrandId} options={[{ value: "", label: t("ไม่ใช้", "None") }, ...brandThemes.map((b) => ({ value: b.id, label: t(b.name, b.name_en || b.name) }))]} /></div></div>
            </div>}
          </div>

          <fieldset disabled={!canEdit} className="min-w-0 space-y-5">
            <section className="grid grid-cols-2 gap-2">
              <label className="text-[12px] text-slate-500">{t("ชื่อธีม", "Name (Thai)")}<input className={IN} maxLength={60} value={value.name} onChange={(e) => onChange({ name: e.target.value })} /></label>
              <label className="text-[12px] text-slate-500">{t("ชื่ออังกฤษ", "Name (English)")}<input className={IN} maxLength={60} value={value.name_en ?? ""} onChange={(e) => onChange({ name_en: e.target.value })} /></label>
              {!fest ? <div className="col-span-2 text-[12px] text-slate-500">{t("แบรนด์", "Brand")}<BrandSelect brands={brands} value={value.brand_id ?? ""} emptyLabel={t("ไม่ผูกแบรนด์", "No brand")} disabled={!canEdit} onChange={(v) => onChange({ brand_id: v || null })} /></div> : <>
                <div className="text-[12px] text-slate-500">{t("เริ่ม", "From")}<DateInput value={value.date_from} disabled={!canEdit} onChange={(v) => onChange({ date_from: v || null })} /></div>
                <div className="text-[12px] text-slate-500">{t("ถึง", "To")}<DateInput value={value.date_to} disabled={!canEdit} onChange={(v) => onChange({ date_to: v || null })} /></div>
                <label className="col-span-2 flex items-center gap-2 text-[13px] text-slate-700"><input type="checkbox" checked={value.yearly} onChange={(e) => onChange({ yearly: e.target.checked })} />{t("วันเดิมทุกปี (ตรุษจีนและลอยกระทงวันเปลี่ยน อย่าติ๊ก)", "Same dates every year (leave off for Chinese New Year, Loy Krathong)")}</label>
              </>}
            </section>

            <section>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
              <button type="button" disabled={!canEdit || reading} className={`${BTN} w-full justify-center border-dashed py-2.5`} onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (canEdit) void fromPhoto(e.dataTransfer.files[0]); }}>
                <Icon name="image" /> {reading ? t("กำลังอ่านรูป…", "Reading the picture…") : t("ดึงสีและโทนแสงจากรูปต้นแบบ", "Take colours and light from a picture")}</button>
            </section>

            <section className="space-y-2">
              <h3 className={H}>{t("สี", "Colours")}</h3>
              <div className="flex gap-2">{COLORS.map((c) => (
                <button key={c.key} type="button" aria-pressed={colorKey === c.key} onClick={() => setColorKey(c.key)} className={`min-w-0 flex-1 rounded-lg border p-1.5 text-[12px] text-slate-600 ${colorKey === c.key ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200"}`}>
                  <span className="mb-1 block h-8 rounded border border-slate-200" style={{ background: value.colors[c.key] }} />{c.label}</button>
              ))}</div>
              <ColorFamilyPicker key={colorKey} set="general" ro={!canEdit} allowClear={false} value={{ color: value.colors[colorKey], th: "", en: "" }} onChange={(v) => { if (v) onChange({ colors: { ...value.colors, [colorKey]: v.color.toLowerCase() } }); }} />
            </section>

            <section className="space-y-2">
              <h3 className={H}>{t("ฟอนต์และไทโปกราฟี", "Fonts and typography")}</h3>
              <FontField label={t("หัวเรื่อง", "Headline")} value={value.font_head} list={HEAD_FONTS} fonts={fonts} disabled={!canEdit} onChange={(f) => onChange({ font_head: f })} />
              <FontField label={t("ลายมือ", "Script")} value={value.font_script} list={SCRIPT_FONTS} fonts={fonts} disabled={!canEdit} onChange={(f) => onChange({ font_script: f })} />
              <RangeInput label={t("ระยะห่างตัวอักษร", "Letter spacing")} min={SPACING.min} max={SPACING.max} hardMin={SPACING.min} hardMax={SPACING.max} defaultValue={0} disabled={!canEdit} value={value.spacing} onChange={(v) => onChange({ spacing: Math.round(v) })} />
              <p className="text-[12px] text-slate-500">{t("คอมที่ใช้ Photoshop ต้องติดตั้งฟอนต์นี้ด้วย ถ้าไม่มี แผงจะเตือนและใช้ฟอนต์ของแบบแทน", "The Photoshop computer needs these fonts installed. If not, the panel warns you and keeps the design's own font")}</p>
            </section>

            <section className="space-y-2">
              <div className="flex items-center"><h3 className={H}>{t("โทนสีและแสง", "Colour tone and light")}</h3>{TONE_FIELDS.some((f) => value.tone[f.key]) && <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700" onClick={() => { const old = value.tone; onChange({ tone: NO_TONE }); toast.undo(t("ล้างโทนแล้ว", "Tone cleared"), () => onChange({ tone: old })); }}>{t("ล้างโทน", "Clear")}</button>}</div>
              {TONE_FIELDS.map((f) => <RangeInput key={f.key} label={t(f.th, f.en)} min={f.min} max={f.max} hardMin={f.min} hardMax={f.max} defaultValue={0} disabled={!canEdit} value={value.tone[f.key]} onChange={(v) => onChange({ tone: { ...value.tone, [f.key]: Math.round(v) } })} />)}
            </section>

            <section className="space-y-2">
              <h3 className={H}>{t("คำประจำธีม", "Theme words")}</h3>
              {value.words.length > 0 && <div className="flex flex-wrap gap-1.5">{value.words.map((x, i) => <button key={x.id} type="button" aria-pressed={i === word} onClick={() => setWord(i)} className={`rounded-lg border px-2.5 py-1 text-[13px] ${i === word ? "border-violet-500 text-violet-700" : "border-slate-300 text-slate-700"}`}>{wordTitle(x, day) || t("สำนวนใหม่", "New phrase")}</button>)}</div>}
              {value.words[word] && <WordRow narrow w={value.words[word]} onChange={(p) => setWords(value.words.map((x, i) => (i === word ? { ...x, ...p } : x)))} onDelete={() => { const old = value.words; setWords(old.filter((_, i) => i !== word)); setWord(0); toast.undo(t("ลบสำนวนแล้ว", "Phrase deleted"), () => setWords(old)); }} />}
              <div className="flex flex-wrap items-center gap-2"><button type="button" className={BTN} onClick={() => addWord()}><Icon name="plus" /> {t("เพิ่มสำนวน", "Add a phrase")}</button>
                <div className="min-w-[180px] flex-1"><SearchableSelect disabled={!canEdit} value="" placeholder={t("หยิบจากคลังคำ", "Take from the word bank")} onChange={(v) => { const x = bank?.find((b) => b.id === v); if (x) addWord(x); }} options={(bank ?? []).map((b) => ({ value: b.id, label: wordTitle(b, day) }))} /></div></div>
            </section>
          </fieldset>
        </div>
      </ListDetailBody>
      {canEdit && <ListDetailFooter>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BTN} onClick={onDuplicate}><Icon name="copy" /> {t("ทำสำเนา", "Duplicate")}</button>
          <button type="button" className={`${BTN} text-rose-600`} onClick={onDelete}><Icon name="trash" /> {id === "new" ? t("ทิ้งร่างนี้", "Discard") : t("ลบ", "Delete")}</button>
          <span className="ml-auto flex items-center gap-2">{dirty && id !== "new" && <button type="button" className={BTN} onClick={onRevert}>{t("ย้อนกลับ", "Revert")}</button>}<SaveButton onSave={onSave} saving={saving} disabled={!dirty} /></span>
        </div>
      </ListDetailFooter>}
    </>
  );
}
