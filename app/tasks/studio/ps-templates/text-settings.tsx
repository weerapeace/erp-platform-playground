"use client";

/**
 * 🔤 ตั้งค่าตัวหนังสือของคำ 1 ช่อง (แผงขวา · เจ้าของเลือกแบบ A + ข้อ 1–7 และการตั้งค่ารอบ 2 · 2027-01-02)
 *   ฟอนต์ · ขนาด · หนา/เอียง/ขีดเส้นใต้ · จัดชิด · สี (ตามธีม หลัก รอง เน้น หรือเลือกเอง) · ขอบ+สีขอบ · เงา · ระยะตัว/บรรทัด · ตำแหน่ง/หมุน · วันที่จากปฏิทิน
 *   กติกา/ช่วงค่า = lib/studio-tpl-look.ts · วาดจริง = preview-render.ts และแผง Photoshop (host.jsx isgTextLook)
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Choice } from "@/components/choice";
import { ColorInput } from "@/components/color-picker";
import { DateInput } from "@/components/date-input";
import { FontSelect } from "@/components/font-select";
import { RangeInput } from "@/components/range-input";
import { TextStyleControl } from "@/components/text-style-control";
import { useToast } from "@/components/toast";
import { loadBrandFont } from "@/lib/brand-font-loader";
import type { BrandFont } from "@/lib/creative-studio-type";
import type { PvText } from "@/lib/studio-psd-templates";
import { COLOR_PARTS, LOOK_RANGE as R, lookIn, partOfText, pasteText, patchText, resetText, styleOnly, type DraftLook, type TextLook, type TextRole } from "@/lib/studio-tpl-look";
import { dateTexts, isDateText } from "@/lib/studio-tpl-words";
import { cssFamily, fontChoices, fontKey } from "../themes/font-css";
import { useUserPref } from "@/lib/use-user-pref";
import { WordLine } from "./detail-parts";

export type TextClip = { look: TextLook; name: string } | null;

export function TextSettings({ id, name, base, sheetW, size, sizeLabel, many, all, onAll, look, onLook, inkOfPart, themed, themeTrack, fonts, clip, onClip, word, onWord, onDelete, multi, own, onLetter }: {
  id: string; name: string; /** ค่าของแบบ (ยังโหลดไม่เสร็จ = null) */ base: PvText | null; sheetW: number; size: string; sizeLabel: string; /** แบบนี้มีหลายขนาด */ many: boolean; all: boolean; onAll: (v: boolean) => void;
  look: DraftLook; onLook: (f: (c: DraftLook) => DraftLook) => void; /** สีที่ได้จริงถ้าให้คำนี้เป็นส่วนนั้น · undefined = สีที่เห็นตอนนี้ */ inkOfPart: (r?: TextRole | null) => string;
  themed: boolean; themeTrack: number; fonts: BrandFont[]; clip: TextClip; onClip: (c: TextClip) => void; word: string; onWord: (v: string) => void; onDelete: () => void; /** คำของแบบมีหลายบรรทัด */ multi: boolean; /** แก้คำไปจากแบบแล้ว */ own: boolean; /** ใช้ตัวหนังสือแต่งแทนได้ (หัวเรื่อง) */ onLetter?: () => void;
}) {
  const [more, setMore] = useUserPref<boolean>("studio-text-more", false, (v) => (typeof v === "boolean" ? v : null)), [cal, setCal] = useState(false);
  const t = useT(), toast = useToast(), l = lookIn(look, size, id), one = all || !many ? null : size;
  const set = (p: TextLook) => onLook((c) => patchText(c, id, one, p, size));
  const choices = useMemo(() => fontChoices(fonts, t), [fonts, t]), ownFont = l.font && !choices.some((x) => fontKey(x.f) === fontKey(l.font!)) ? [{ value: fontKey(l.font), label: l.font.family, family: cssFamily(l.font) }] : [];
  // ฟอนต์ที่ทีมอัปโหลดโหลดตอนชี้ที่ช่องเลือกฟอนต์ จะได้เห็นหน้าตาจริงในรายการ
  const warm = () => { for (const f of fonts.filter((x) => !x.deleted_at && !x.italic).slice(0, 40)) void loadBrandFont(f.id, { weight: f.weight || 400 }); };
  const baseStroke = base?.stroke ? Math.round((base.stroke.w / sheetW) * 10000) / 10 : 0, stroke = l.stroke ?? baseStroke, strokeColor = l.strokeColor ?? (l.stroke === undefined ? base?.stroke?.color : undefined) ?? "#ffffff";
  const part = l.color ? "own" : l.role ?? "auto", autoPart = partOfText(id), changed = Object.keys(l).length > 0, r = (label: string, k: "size" | "track" | "leading" | "opacity" | "shadow" | "rot", def: number, unit?: string) => (
    <RangeInput label={label} ariaLabel={label} unit={unit} min={R[k][0]} max={R[k][1]} hardMin={R[k][0]} hardMax={R[k][1]} value={l[k] ?? def} defaultValue={def} onChange={(v) => set({ [k]: k === "rot" ? v : Math.round(v) })} />
  );
  const pick = (k: "auto" | TextRole) => set({ color: undefined, role: k === "auto" ? undefined : k });
  const ICON = "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50";
  const extraOn = [l.stroke, l.strokeColor, l.shadow, l.opacity, l.track, l.leading, l.x, l.y, l.rot].some((x) => x !== undefined);
  return (
    <div className="space-y-3">
      <div>
        <WordLine name={name} value={word} multi={multi} on onChange={onWord} tail={<>
          {isDateText(id) && <button type="button" className={`${ICON} ${cal ? "!border-violet-400 !bg-violet-50 !text-violet-700" : ""}`} aria-expanded={cal} title={t("ใส่วันที่จากปฏิทิน", "Fill a date from the calendar")} aria-label={t("ใส่วันที่จากปฏิทิน", "Fill a date from the calendar")} onClick={() => setCal((v) => !v)}><Icon name="calendar" /></button>}
          {own && <button type="button" className={ICON} title={t("ใช้คำของแบบ", "Use the original words")} aria-label={t("ใช้คำของแบบ", "Use the original words")} onClick={() => onWord("")}><Icon value="i:arrow-back-up" /></button>}
        </>} />
        {cal && isDateText(id) && <DatePick value={word} onPick={onWord} />}
      </div>
      {onLetter && <button type="button" className="text-[12px] text-violet-700 hover:underline" onClick={onLetter}><Icon name="typography" /> {t("ใช้ตัวหนังสือแต่งแทน", "Use lettering instead")}</button>}

      <section className="space-y-2" onPointerEnter={warm} onFocus={warm}>
        <FontSelect value={l.font ? fontKey(l.font) : ""} sample="Aa กข 14.02" googleFonts={choices.filter((x) => !x.f.font_id).map((x) => x.f.family)}
          options={[{ value: "", label: themed ? t("ฟอนต์ตามธีม", "Font from the theme") : t(`ฟอนต์ตามแบบ${base ? ` (${base.font})` : ""}`, `Font as designed${base ? ` (${base.font})` : ""}`) }, ...ownFont, ...choices.map((x) => x.o)]}
          onChange={(k) => { const f = choices.find((x) => fontKey(x.f) === k)?.f; if (f?.font_id) void loadBrandFont(f.font_id, { weight: f.weight }); set({ font: f }); }} />
        <TextStyleControl flat value={{ bold: l.bold, italic: l.italic ?? base?.italic, underline: l.underline, align: l.align ?? base?.anchor }} hide={{ font: true, size: true, color: true, highlight: true, list: true, strike: true }}
          onChange={(v) => set({ bold: v.bold || undefined, underline: v.underline || undefined, italic: !!v.italic === !!base?.italic ? undefined : !!v.italic, align: v.align === (base?.anchor ?? "center") ? undefined : v.align })} />
        {r(t("ขนาด", "Size"), "size", 100, "%")}
      </section>

      <section className="space-y-2 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-1">
          {([...(themed ? [{ key: "auto" as const, th: "ตามธีม", en: "Theme" }, ...COLOR_PARTS] : []), { key: (themed ? "original" : "auto") as "auto" | TextRole, th: "สีของแบบ", en: "As designed" }]).map((x) => (
            <button key={x.key} type="button" aria-pressed={part === x.key} onClick={() => pick(x.key)} className={`inline-flex h-7 items-center gap-1 rounded-md border px-1.5 text-[11px] ${part === x.key ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:border-violet-400"}`}>
              <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: inkOfPart(x.key === "auto" ? null : x.key) }} />{t(x.th, x.en)}</button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[12px] text-slate-500">{t("สีเลือกเอง", "Your own colour")}<ColorInput value={inkOfPart()} onChange={(c) => /^#[0-9a-f]{6}$/i.test(c) && set({ color: c.toLowerCase(), role: undefined })} /></div>
        {part === "own" && themed && <p className="text-[11px] text-slate-500">{t("คำนี้ตั้งสีเอง เปลี่ยนธีมแล้วสีนี้อยู่เหมือนเดิม", "This word has its own colour and keeps it when the theme changes")}</p>}
        {part === "auto" && themed && autoPart === "original" && <p className="text-[11px] text-slate-500">{t("คำนี้คงสีของแบบไว้ เลือกส่วนสีเองได้", "This word keeps the design's colour. You can pick a part yourself")}</p>}
      </section>

      <section className="border-t border-slate-100 pt-1">
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="flex h-8 w-full items-center gap-1.5 text-[12px] font-medium text-slate-600 hover:text-violet-700">
          <Icon value={more ? "i:chevron-down" : "i:chevron-right"} /> {t("เพิ่มเติม", "More")}<span className="truncate font-normal text-slate-400">{t("ขอบ เงา ความทึบ ระยะ ตำแหน่ง", "Outline, shadow, opacity, spacing, position")}</span>{extraOn && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-600" title={t("มีค่าที่ตั้งไว้", "Some of these are set")} />}</button>
        {more && <div className="space-y-2 pt-1">
          <RangeInput label={t("ความหนาขอบ", "Outline width")} ariaLabel={t("ความหนาขอบ", "Outline width")} min={R.stroke[0]} max={12} hardMin={R.stroke[0]} hardMax={R.stroke[1]} step={0.5} value={stroke} defaultValue={baseStroke} onChange={(v) => set({ stroke: v, strokeColor })} />
          {stroke > 0 && <div className="flex items-center gap-2 text-[12px] text-slate-500">{t("สีขอบ", "Outline colour")}<ColorInput value={strokeColor} onChange={(c) => /^#[0-9a-f]{6}$/i.test(c) && set({ strokeColor: c.toLowerCase(), stroke })} /></div>}
          {r(t("เงา", "Shadow"), "shadow", base?.shadow ? 4 : 0)}
          {r(t("ความทึบ", "Opacity"), "opacity", 100, "%")}
          {r(t("ระยะห่างตัวอักษร", "Letter spacing"), "track", themeTrack)}
          {word.includes("\n") && r(t("ระยะบรรทัด", "Line spacing"), "leading", 100, "%")}
          <RangeInput label={t("ซ้าย – ขวา", "Left – right")} ariaLabel={t("ซ้าย – ขวา", "Left – right")} unit="%" min={-60} max={60} hardMin={-100} hardMax={100} step={0.5} value={Math.round((l.x ?? 0) * 1000) / 10} defaultValue={0} onChange={(v) => set({ x: v / 100 || undefined })} />
          <RangeInput label={t("ขึ้น – ลง", "Up – down")} ariaLabel={t("ขึ้น – ลง", "Up – down")} unit="%" min={-60} max={60} hardMin={-100} hardMax={100} step={0.5} value={Math.round((l.y ?? 0) * 1000) / 10} defaultValue={0} onChange={(v) => set({ y: v / 100 || undefined })} />
          {r(t("หมุน", "Rotate"), "rot", 0, "°")}
          <p className="text-[11px] text-slate-500">{t("ลากคำบนภาพหรือกดลูกศรก็ได้ ตำแหน่งจำแยกแต่ละขนาดภาพ", "You can also drag the word or use arrow keys. Position is kept for each picture size")}</p>
        </div>}
      </section>

      <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-3">
        {many && <div className="mr-auto"><Choice use="one" value={all ? "all" : "one"} onChange={(k) => onAll(k === "all")} options={[{ key: "all", label: "ทุกขนาด", label_en: "All sizes" }, { key: "one", label: `เฉพาะ ${sizeLabel}`, label_en: `Only ${sizeLabel}` }]} /></div>}
        <button type="button" className={ICON} title={t("ก๊อปหน้าตาคำนี้ไปวางที่คำอื่น", "Copy this look to other words")} aria-label={t("ก๊อปหน้าตา", "Copy look")} onClick={() => { onClip({ look: styleOnly(l), name }); toast.success(t("ก๊อปหน้าตาแล้ว กดคำอื่นแล้วกดไอคอนวาง", "Look copied. Pick another word and press the paste icon")); }}><Icon name="copy" /></button>
        {clip && clip.name !== name && <button type="button" className={`${ICON} !border-violet-300 !text-violet-700`} title={t(`วางหน้าตาของ "${clip.name}"`, `Paste the look of "${clip.name}"`)} aria-label={t("วางหน้าตา", "Paste look")} onClick={() => onLook((c) => pasteText(c, id, one, clip.look, size))}><Icon value="i:clipboard" /></button>}
        {changed && <button type="button" className={ICON} title={t("กลับหน้าตาของแบบ", "Reset the look")} aria-label={t("กลับหน้าตาของแบบ", "Reset the look")} onClick={() => { const before = look; onLook((c) => resetText(c, id)); toast.undo(t("กลับไปหน้าตาของแบบแล้ว", "Back to the design's look"), () => onLook(() => before)); }}><Icon value="i:refresh" /></button>}
        <button type="button" className={`${ICON} !text-rose-600`} title={t("ลบคำนี้ (Delete)", "Delete this word (Delete)")} aria-label={t("ลบคำนี้", "Delete this word")} onClick={onDelete}><Icon name="trash" /></button>
      </div>
    </div>
  );
}

/** เลือกวันจากปฏิทิน แล้วกดรูปแบบที่อยากได้ */
function DatePick({ value, onPick }: { value: string; onPick: (v: string) => void }) {
  const t = useT(), [a, setA] = useState(""), [b, setB] = useState(""), list = dateTexts(a, b);
  return (
    <section className="mt-1 space-y-2 rounded-lg bg-slate-50 p-2">
      <div className="grid grid-cols-2 gap-2 text-[12px] text-slate-500"><div className="min-w-0">{t("วันที่", "Date")}<DateInput value={a} onChange={setA} /></div><div className="min-w-0">{t("ถึง (ไม่ใส่ก็ได้)", "To (optional)")}<DateInput value={b} onChange={setB} /></div></div>
      {list.length > 0 && <div className="flex flex-wrap gap-1.5">{list.map((x) => <button key={x} type="button" aria-pressed={x === value} onClick={() => onPick(x)} className={`rounded-lg border px-2 py-1 text-[13px] ${x === value ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-300 text-slate-700 hover:border-violet-400"}`}>{x}</button>)}</div>}
    </section>
  );
}
