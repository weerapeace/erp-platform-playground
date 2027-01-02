"use client";

/** 🎨 หมวด "ธีม สี" ของตัวแก้เทมเพลต: การ์ดธีมแบบเห็นภาพ · สีของแต่ละส่วน (หลัก รอง เน้น) · โทนของทั้งภาพ */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorInput } from "@/components/color-picker";
import { googleFontsPreviewHref, useFontLink } from "@/components/font-select";
import { LutPicker } from "@/components/photo-fx-panel/lut-picker";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import { loadBrandFont } from "@/lib/brand-font-loader";
import { applyLutFit, bakeLut, type FxLut } from "@/lib/photo-lut";
import { r2ImageUrl } from "@/lib/r2-image";
import { NO_TONE, TONE_FIELDS, bkkToday, hasTone, themeWhen, type AppliedTheme, type StudioTheme } from "@/lib/studio-themes";
import { COLOR_PARTS, cleanGrade, gradeOf, lum, partOfText, type DraftLook, type Grade } from "@/lib/studio-tpl-look";
import { cssFamily } from "../themes/font-css";
import { WhenBadge } from "../themes/when-badge";
import type { Draft, useDraftTheme } from "./detail-parts";

const H = "text-sm font-semibold text-slate-700";
/** สีที่อ่านออกที่สุดบนพื้นนี้ */
const readable = (bg: string, list: string[]) => { const best = [...list].sort((a, b) => Math.abs(lum(b) - lum(bg)) - Math.abs(lum(a) - lum(bg)))[0]; return Math.abs(lum(best) - lum(bg)) >= 0.3 ? best : lum(bg) > 0.55 ? "#1e293b" : "#ffffff"; };

export function ThemeCards({ th, draft, set }: { th: ReturnType<typeof useDraftTheme>; draft: Draft; set: (p: Partial<Draft>) => void }) {
  const t = useT(), { brandThemes, festivals, brandTheme, festival } = th, all = [...brandThemes, ...festivals];
  useFontLink(googleFontsPreviewHref(all.filter((x) => !x.font_head.font_id).map((x) => x.font_head.family)));
  const ids = all.flatMap((x) => (x.font_head.font_id ? [x.font_head.font_id] : [])).join();
  useEffect(() => { for (const id of ids ? ids.split(",") : []) void loadBrandFont(id); }, [ids]);
  // เปลี่ยนธีม = สีของแต่ละส่วนกลับไปตามธีมใหม่ · คำที่ตั้งสีเองไม่ถูกแตะ
  const pick = (p: Partial<Draft>) => set({ ...p, color: null, look: { ...draft.look, colors: {} } });
  const group = (title: string, rows: StudioTheme[], now: string, put: (id: string) => void) => rows.length > 0 && (
    <div className="space-y-1.5">
      <div className="text-[12px] text-slate-500">{title}</div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(94px,1fr))] gap-2">{rows.map((x) => { const on = now === x.id, fg = readable(x.colors.main, [x.colors.mid, x.colors.second]); return (
        <button key={x.id} type="button" aria-pressed={on} onClick={() => put(on ? "" : x.id)} title={on ? t("กดอีกครั้งเพื่อเอาธีมออก", "Press again to remove the theme") : undefined} className={`overflow-hidden rounded-lg border text-left ${on ? "border-violet-600 ring-2 ring-violet-600" : "border-slate-200 hover:border-violet-400"}`}>
          <span className="flex h-16 items-end justify-between gap-1 px-2 pb-1.5" style={{ background: x.colors.main, color: fg, fontFamily: cssFamily(x.font_head), fontWeight: x.font_head.weight }}><span className="text-[30px] leading-9">Aa</span><span className="text-[15px] leading-6">14.02</span></span>
          <span className="block space-y-0.5 p-2">
            <span className="block truncate text-[13px] font-medium text-slate-800">{t(x.name, x.name_en || x.name)}</span>
            <span className="flex gap-1">{COLOR_PARTS.map((c) => <span key={c.key} title={t(c.th, c.en)} className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: x.colors[c.key] }} />)}</span>
            <span className="block truncate text-[11px] text-slate-500">{x.font_head.family}</span>
            {x.kind === "festival" && themeWhen(x, bkkToday()).when !== "always" && <WhenBadge theme={x} />}
          </span>
        </button>); })}</div>
    </div>
  );
  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-2"><h3 className={H}>{t("ธีม", "Theme")}</h3>
        {(brandTheme || festival) && <button type="button" className="text-[12px] text-slate-500 hover:text-violet-700" onClick={() => pick({ brand_theme_id: "", festival_id: "" })}>{t("ไม่ใช้ธีม", "No theme")}</button>}
        <Link href="/tasks/studio/themes" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700"><Icon name="palette" /> {t("ตั้งธีมประจำ", "Set up themes")}</Link></div>
      {group(t("ธีมแบรนด์", "Brand themes"), brandThemes, brandTheme?.id ?? "", (id) => pick({ brand_theme_id: id }))}
      {group(t("ธีมเทศกาล", "Festival themes"), festivals, festival?.id ?? "", (id) => pick({ festival_id: id }))}
      {!all.length && <p className="text-[12px] text-slate-500">{t("ยังไม่มีธีม กด \"ตั้งธีมประจำ\" เพื่อสร้าง", "No themes yet. Press \"Set up themes\" to make one")}</p>}
      {brandTheme && festival && <p className="text-[12px] text-slate-500">{festival.font_from_brand ? t("สีและแสงตามเทศกาล ฟอนต์ตามแบรนด์", "Festival colours and light, brand fonts") : t("ใช้ทั้งสี แสง และฟอนต์ตามเทศกาล", "Colours, light and fonts all come from the festival")}</p>}
    </section>
  );
}

/** สีของแต่ละส่วน: เห็นว่าส่วนไหนคุมคำอะไรบ้าง · เลือกจากสีธีมหรือเลือกเอง */
export function PartColorsPick({ look, onLook, theme, texts, size }: { look: DraftLook; onLook: (l: DraftLook) => void; theme: AppliedTheme | null; texts: { id: string; name: string }[]; size: string }) {
  const t = useT(), swatches = [...(theme ? COLOR_PARTS.map((c) => ({ color: theme.colors[c.key], label: t(c.th, c.en) })) : []), { color: "#ffffff", label: t("ขาว", "White") }, { color: "#111827", label: t("ดำ", "Black") }];
  const of = (id: string) => { const l = { ...look.all[id], ...look.by[size]?.[id] }; return l.color ? "own" : l.role ?? partOfText(id); }, own = texts.filter((x) => of(x.id) === "own");
  const put = (k: keyof DraftLook["colors"], v: string | null) => { const colors = { ...look.colors }; if (v) colors[k] = v; else delete colors[k]; onLook({ ...look, colors }); };
  return (
    <section className="space-y-2">
      <h3 className={H}>{t("สีของแต่ละส่วน", "Colour of each part")}</h3>
      {COLOR_PARTS.map((c) => { const mine = look.colors[c.key], now = mine ?? theme?.colors[c.key], names = texts.filter((x) => of(x.id) === c.key).map((x) => x.name); return (
        <div key={c.key} className={`space-y-1.5 rounded-lg border border-slate-200 p-2 ${names.length ? "" : "opacity-60"}`}>
          <div className="flex items-center gap-2"><span className="text-[13px] font-medium text-slate-700">{t(c.th, c.en)}</span><span className="min-w-0 flex-1 truncate text-[12px] text-slate-500" title={names.join(", ")}>{names.length ? names.join(", ") : t("แบบนี้ไม่มีคำส่วนนี้", "No words in this part")}</span>
            {mine && <button type="button" className="shrink-0 text-[12px] text-slate-500 hover:text-violet-700" onClick={() => put(c.key, null)}>{theme ? t("ตามธีม", "Theme") : t("ตามแบบ", "As designed")}</button>}</div>
          <div className="flex flex-wrap items-center gap-1.5">{swatches.map((s, i) => <button key={i} type="button" title={s.label} aria-label={`${t(c.th, c.en)}: ${s.label}`} aria-pressed={now === s.color} onClick={() => put(c.key, s.color)} className={`h-7 w-7 rounded-full border border-slate-300 ${now === s.color ? "ring-2 ring-violet-600 ring-offset-1" : ""}`} style={{ background: s.color }} />)}
            <ColorInput value={now ?? ""} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && put(c.key, v.toLowerCase())} /></div>
        </div>); })}
      {own.length > 0 && <p className="text-[12px] text-slate-500">{t(`ตั้งสีเอง ไม่เปลี่ยนตามธีม: ${own.map((x) => x.name).join(", ")}`, `Own colour, not changed by the theme: ${own.map((x) => x.name).join(", ")}`)}</p>}
    </section>
  );
}

/** โทนของทั้งภาพ: เลือกจากคลังโทนกลาง (แยกประเภท · ดาว · ไฟล์ LUT ของทีม) แล้วปรับเองเพิ่มได้ */
export function TonePick({ grade, onGrade, cover, theme }: { grade: Grade; onGrade: (v: Grade) => void; cover: string | null; theme: AppliedTheme | null }) {
  const t = useT(), toast = useToast(), g = cleanGrade(grade), tone = g.tone, used = !!gradeOf(g), [open, setOpen] = useState(!!tone), v = tone ?? NO_TONE;
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2"><h3 className={H}>{t("โทนของทั้งภาพ", "Tone of the whole picture")}</h3>{used && <button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-violet-700" onClick={() => { onGrade({ tone: null }); toast.undo(t("กลับไปโทนของแบบแล้ว", "Back to the original tone"), () => onGrade(g)); }}>{t("ล้างโทน", "Clear")}</button>}</div>
      <LutPicker columns={3} noneLabel={t("ตามแบบ", "As designed")} noneOn={!used} value={g.lut} onChange={(lut) => onGrade(lut ? { ...g, lut } : { tone: null })} thumb={(lut) => <ToneThumb src={cover} lut={lut} />} />
      {used && <ToggleSwitch size="sm" on={!!g.photoOnly} onChange={(photoOnly) => onGrade({ ...g, photoOnly })} label={<span className="text-[13px] text-slate-600">{t("เฉพาะรูป ไม่โดนฉากและตัวหนังสือ", "Photos only, not the scene or words")}</span>} />}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-[13px] text-slate-600 hover:text-violet-700"><Icon value={open ? "i:chevron-down" : "i:chevron-right"} /> {t("ปรับเอง", "Adjust yourself")}</button>
      {open && <div className="space-y-2">{TONE_FIELDS.map((f) => <RangeInput key={f.key} label={t(f.th, f.en)} ariaLabel={t(f.th, f.en)} min={f.min} max={f.max} hardMin={f.min} hardMax={f.max} defaultValue={0} value={v[f.key]} onChange={(n) => { const next = { ...v, [f.key]: Math.round(n) }; onGrade({ ...g, tone: g.lut && !hasTone(next) ? null : next }); }} />)}</div>}
      {!used && theme && <p className="text-[12px] text-slate-500">{t("ตอนนี้ใช้โทนแสงของธีมเฉพาะในรูป เลือกโทนที่นี่จะใช้แทนโทนของธีม", "The theme's light is used inside the photo only. A tone picked here replaces it")}</p>}
    </section>
  );
}
function ToneThumb({ src, lut }: { src: string | null; lut: FxLut | null }) {
  const ref = useRef<HTMLCanvasElement>(null), url = r2ImageUrl(src, 200), key = JSON.stringify(lut);
  useEffect(() => {
    let on = true; if (!url) return;
    const i = new Image(); i.crossOrigin = "anonymous";
    i.onload = () => { const c = ref.current, g = on && c?.getContext("2d", { willReadFrequently: true }); if (!c || !g) return; const k = Math.max(c.width / i.width, c.height / i.height); g.drawImage(i, (c.width - i.width * k) / 2, (c.height - i.height * k) / 2, i.width * k, i.height * k); const fit = bakeLut(JSON.parse(key) as FxLut | null); if (fit) { const d = g.getImageData(0, 0, c.width, c.height); applyLutFit(d.data, fit); g.putImageData(d, 0, 0); } };
    i.src = url; return () => { on = false; };
  }, [url, key]);
  return <canvas ref={ref} width={132} height={96} className="block aspect-[132/96] w-full rounded bg-slate-200" />;
}
