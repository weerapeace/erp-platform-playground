"use client";

/**
 * 🎚 แผงเอฟเฟกต์ตัวอักษรของปั๊มชื่อ (แบบชั้น Photoshop) — ใช้ในแผงปั๊มชื่อ/ตั้งค่าสลักชื่อ (components/personalize-editor)
 *   - เลือกแบบที่พรีวิว (พิมพ์จม / เงิน / ทอง) → ชุดสำเร็จรูป + ⭐ ชุดของฉัน (บันทึก/แก้ชื่อ/ทับค่า/ลบ+ย้อน)
 *   - รายการชั้น: กดรูปตา = เปิด/ปิดชั้น · กดชื่อชั้น = แถบปรับของชั้นนั้นโผล่ด้านล่าง (ไม่รก)
 *   - 🌗 เงาซ้อน: + เงาตกกระทบซ้อน / + เงาในซ้อน (รวมสูงสุด 3 ชั้น · มุม/สี/ความเข้ม/ระยะ/ความฟุ้งของตัวเอง) — ทั้งจม เงิน ทอง
 *   ชนิดข้อมูล/ตัววาด = lib/website-personalize (extra) · ชุดของฉัน = lib/personalize-fx-presets + /api/personalize-fx-presets
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { RangeInput } from "@/components/range-input";
import { ColorInput } from "@/components/color-picker";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { PersonalizeFxPreset } from "@/lib/personalize-fx-presets";
import {
  DEFAULT_EMBOSS_FX,
  DEFAULT_FOIL_FX,
  EMBOSS_FX_RANGE,
  FOIL_FX_RANGE,
  FOIL_MAX_STOPS,
  FOIL_PRESETS,
  FX_SHADOW_RANGE,
  PERSONALIZE_MAX_EXTRA_SHADOWS,
  PERSONALIZE_STYLES,
  makeFxShadow,
  personalizeFoilCss,
  type PersonalizeEmbossFx,
  type PersonalizeFoilFx,
  type PersonalizeFoilStyle,
  type PersonalizeFxShadow,
  type PersonalizeStyle,
} from "@/lib/website-personalize";

type FxNum = keyof typeof EMBOSS_FX_RANGE;
type FoilNum = keyof typeof FOIL_FX_RANGE;
type Row<K> = [K, string, string, string];

/** ชั้นพิมพ์จม — [ช่อง, ไทย, อังกฤษ, หน่วย] */
const EMBOSS_LAYERS: { key: "bevel" | "inner" | "glow" | "drop" | "fill"; title: string; th: string; en: string; rows: Row<FxNum>[] }[] = [
  {
    key: "bevel", title: "Bevel & Emboss", th: "ขอบนูน/ยุบ", en: "raised/sunken edge",
    rows: [["depth", "ความลึก", "Depth", "%"], ["size", "ขนาด", "Size", "px"], ["soften", "นุ่ม", "Soften", "px"], ["angle", "มุมแสง", "Angle", "°"], ["altitude", "ความสูงแสง", "Altitude", "°"], ["highlight", "ไฮไลต์", "Highlight", "%"], ["shadow", "เงา", "Shadow", "%"]],
  },
  { key: "inner", title: "Inner Shadow", th: "เงาในร่อง", en: "shadow in the groove", rows: [["innerOpacity", "ความเข้ม", "Opacity", "%"], ["innerDistance", "ระยะ", "Distance", "px"], ["innerSize", "ขนาด", "Size", "px"]] },
  { key: "glow", title: "Outer Glow", th: "ขอบเข้มรอบตัว", en: "dark rim around letters", rows: [["glowOpacity", "ความเข้ม", "Opacity", "%"], ["glowSpread", "กระจาย", "Spread", "%"], ["glowSize", "ขนาด", "Size", "px"]] },
  { key: "drop", title: "Drop Shadow", th: "เงาตกกระทบ", en: "cast shadow", rows: [["dropOpacity", "ความเข้ม", "Opacity", "%"], ["dropDistance", "ระยะ", "Distance", "px"], ["dropSpread", "กระจาย", "Spread", "%"], ["dropSize", "ความฟุ้ง", "Size", "px"]] },
  { key: "fill", title: "Fill", th: "เนื้อตัวอักษร", en: "letter fill", rows: [["fill", "ความทึบ", "Fill", "%"]] },
];
/** ชั้นเงิน/ทอง (นอกจากชั้นสี) */
const FOIL_LAYERS: { key: "bevel" | "drop" | "inner"; title: string; th: string; en: string; rows: Row<FoilNum>[] }[] = [
  { key: "bevel", title: "Bevel & Emboss", th: "ขอบนูน", en: "raised edge", rows: [["depth", "ความลึก", "Depth", "%"], ["size", "ขนาด", "Size", "px"], ["angle", "มุมแสง", "Angle", "°"], ["altitude", "ความสูงแสง", "Altitude", "°"], ["highlight", "ไฮไลต์", "Highlight", "%"], ["shadow", "เงาขอบ", "Shadow", "%"]] },
  { key: "drop", title: "Drop Shadow", th: "เงาใต้ตัวอักษร", en: "shadow under letters", rows: [["dropOpacity", "ความเข้ม", "Opacity", "%"], ["dropDistance", "ระยะ", "Distance", "px"], ["dropSize", "ความฟุ้ง", "Size", "px"]] },
  { key: "inner", title: "Inner Shadow", th: "เงาด้านใน", en: "inner shadow", rows: [["innerOpacity", "ความเข้ม", "Opacity", "%"], ["innerDistance", "ระยะ", "Distance", "px"], ["innerSize", "ขนาด", "Size", "px"]] },
];
const SHADOW_ROWS: Row<keyof typeof FX_SHADOW_RANGE>[] = [["opacity", "ความเข้ม", "Opacity", "%"], ["angle", "มุมแสง", "Angle", "°"], ["distance", "ระยะ", "Distance", "px"], ["size", "ความฟุ้ง", "Size", "px"]];
const STYLE_EN: Record<PersonalizeStyle, string> = { emboss: "Debossed", silver: "Silver foil", gold: "Gold foil" };
const FOIL_PRESET_EN: Record<string, string> = {
  "ทองฟอยล์เงา (เดิม)": "Glossy gold foil (original)", "ทองอ่อน": "Light gold", "ทองเข้ม": "Dark gold", "ทองชมพู": "Rose gold",
  "เงินฟอยล์ (เดิม)": "Silver foil (original)", "เงินเงา": "Glossy silver", "เงินด้าน": "Matte silver",
};
/** ชุดสำเร็จรูปของพิมพ์จม */
const EMBOSS_BUILTIN: { th: string; en: string; fx: PersonalizeEmbossFx }[] = [
  { th: "ค่า Photoshop", en: "Photoshop values", fx: DEFAULT_EMBOSS_FX },
  { th: "จมลึก", en: "Deep", fx: { ...DEFAULT_EMBOSS_FX, depth: 200, innerOpacity: 32, glowOpacity: 70, dropOpacity: 90 } },
  { th: "จมบาง", en: "Light", fx: { ...DEFAULT_EMBOSS_FX, depth: 80, innerOpacity: 10, glowOpacity: 35, dropOpacity: 55 } },
];

/* ── ⭐ ชุดของฉัน: โหลดครั้งเดียวต่อการเปิดเว็บ · ทุกแผงใช้ก้อนเดียวกัน ── */
let presets: PersonalizeFxPreset[] = [];
let presetsState: "idle" | "loading" | "ready" | "error" = "idle";
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
async function loadPresets(force = false) {
  if (presetsState === "loading" || (presetsState === "ready" && !force)) return;
  presetsState = "loading";
  try {
    const res = await apiFetch("/api/personalize-fx-presets");
    const j = (await res.json().catch(() => ({}))) as { data?: PersonalizeFxPreset[] };
    if (!res.ok) throw new Error();
    presets = j.data ?? [];
    presetsState = "ready";
  } catch {
    presetsState = "error";
  }
  emit();
}
async function postPreset(body: Record<string, unknown>): Promise<PersonalizeFxPreset> {
  const res = await apiFetch("/api/personalize-fx-presets", { method: "POST", body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as { data?: { preset: PersonalizeFxPreset; presets: PersonalizeFxPreset[] }; error?: string };
  if (!res.ok || !j.data) throw new Error(j.error || tr("บันทึกชุดเอฟเฟกต์ไม่สำเร็จ", "Couldn't save the effect set"));
  presets = j.data.presets;
  presetsState = "ready";
  emit();
  return j.data.preset;
}
function usePresets() {
  useEffect(() => { void loadPresets(); }, []);
  return useSyncExternalStore(
    (f) => { subs.add(f); return () => { subs.delete(f); }; },
    () => presets,
    () => presets,
  );
}

export function PersonalizeFxPanel({ styles, preview, onPreview, embossFx, foilFx, setFx, setFoil, disabled = false }: {
  /** แบบที่ร้านเปิดให้เลือก */
  styles: PersonalizeStyle[];
  preview: PersonalizeStyle;
  onPreview: (s: PersonalizeStyle) => void;
  embossFx: PersonalizeEmbossFx;
  foilFx: Record<PersonalizeFoilStyle, PersonalizeFoilFx>;
  setFx: (p: Partial<PersonalizeEmbossFx>) => void;
  setFoil: (style: PersonalizeFoilStyle, p: Partial<PersonalizeFoilFx>) => void;
  /** แท็บสีที่ยังไม่แยกค่า = ดูได้อย่างเดียว */
  disabled?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const mine = usePresets();
  const [layer, setLayer] = useState<string>(preview === "emboss" ? "bevel" : "color");
  const [manage, setManage] = useState(false);
  useEffect(() => { setLayer(preview === "emboss" ? "bevel" : "color"); }, [preview]);
  const foil = preview === "emboss" ? null : foilFx[preview];
  const extra: PersonalizeFxShadow[] = (foil ? foil.extra : embossFx.extra) ?? [];
  const setExtra = (next: PersonalizeFxShadow[]) => (foil && preview !== "emboss" ? setFoil(preview, { extra: next }) : setFx({ extra: next }));
  const curFx = foil ?? embossFx;
  /** ทับเอฟเฟกต์ทั้งชุดของแบบที่เปิด (ย้อนได้จากแจ้งผล) */
  const applyAll = (fx: PersonalizeEmbossFx | PersonalizeFoilFx, msg: string) => {
    const prev = curFx;
    const style = preview;
    const put = (v: PersonalizeEmbossFx | PersonalizeFoilFx) => (style === "emboss" ? setFx({ ...(v as PersonalizeEmbossFx) }) : setFoil(style, { ...(v as PersonalizeFoilFx), stops: (v as PersonalizeFoilFx).stops.map((s) => ({ ...s })) }));
    put(fx);
    toast.undo(msg, () => put(prev));
  };
  const presetName = (p: PersonalizeFxPreset) => t(p.name, p.name_en || p.name);
  const saveMine = async () => {
    const name = await askText({ title: t("บันทึกเป็นชุดของฉัน", "Save as my effect set"), message: t(`ตั้งชื่อชุด (${t(PERSONALIZE_STYLES.find((s) => s.value === preview)?.label ?? "", STYLE_EN[preview])}) — ใช้กับรุ่นอื่นได้`, `Name this ${STYLE_EN[preview].toLowerCase()} set — usable on other models`), placeholder: t("เช่น จมลึก Louis", "e.g. Louis deep"), required: true });
    if (!name?.trim()) return;
    const nameEn = await askText({ title: t("ชื่อภาษาอังกฤษ (ไม่ใส่ก็ได้)", "English name (optional)"), placeholder: "e.g. Louis deep" });
    try {
      const p = await postPreset({ action: "save", name, name_en: nameEn ?? "", style: preview, fx: curFx });
      toast.success(t(`บันทึกชุด "${p.name}" แล้ว`, `Saved "${p.name_en || p.name}"`));
    } catch (e) { toast.error((e as Error).message); }
  };
  const renameMine = async (p: PersonalizeFxPreset) => {
    const name = await askText({ title: t("แก้ชื่อชุด", "Rename set"), initial: p.name, required: true });
    if (!name?.trim()) return;
    const nameEn = await askText({ title: t("ชื่อภาษาอังกฤษ (ไม่ใส่ก็ได้)", "English name (optional)"), initial: p.name_en });
    try { await postPreset({ action: "rename", id: p.id, name, name_en: nameEn ?? p.name_en }); toast.success(t("แก้ชื่อแล้ว", "Renamed")); }
    catch (e) { toast.error((e as Error).message); }
  };
  const overwriteMine = async (p: PersonalizeFxPreset) => {
    if (!(await askConfirm({ title: t(`ทับชุด "${p.name}" ด้วยค่าตอนนี้?`, `Overwrite "${p.name_en || p.name}" with the current values?`), message: t("รุ่นที่เคยกดใช้ชุดนี้ไปแล้วไม่เปลี่ยนตาม", "Models that already used this set won't change"), confirmText: t("ทับค่า", "Overwrite") }))) return;
    const before = p.fx;
    try {
      await postPreset({ action: "update", id: p.id, fx: curFx });
      toast.undo(t(`อัปเดตชุด "${p.name}" แล้ว`, `Updated "${p.name_en || p.name}"`), async () => {
        try { await postPreset({ action: "update", id: p.id, fx: before }); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const deleteMine = async (p: PersonalizeFxPreset) => {
    try {
      await postPreset({ action: "delete", id: p.id });
      toast.undo(t(`ลบชุด "${p.name}" แล้ว`, `Deleted "${p.name_en || p.name}"`), async () => {
        try { await postPreset({ action: "restore", id: p.id }); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const addShadow = (kind: PersonalizeFxShadow["kind"]) => {
    if (extra.length >= PERSONALIZE_MAX_EXTRA_SHADOWS) return;
    const next = [...extra, makeFxShadow(kind, (curFx as { angle: number }).angle ?? 119)];
    setExtra(next);
    setLayer(`x${next.length - 1}`);
  };
  const removeShadow = (i: number) => {
    const prev = extra;
    setExtra(extra.filter((_, j) => j !== i));
    setLayer(foil ? "color" : "bevel");
    toast.undo(t("ลบชั้นเงาซ้อนแล้ว", "Stacked shadow removed"), () => setExtra(prev));
  };
  const setShadow = (i: number, p: Partial<PersonalizeFxShadow>) => setExtra(extra.map((s, j) => (j === i ? { ...s, ...p } : s)));
  /** ทำซ้ำชั้น — สำเนาวางต่อท้ายชั้นเดิม แล้วเลือกชั้นใหม่ให้ปรับต่อ (ย้อนได้ด้วยปุ่มย้อนกลับของหน้า) */
  const duplicateShadow = (i: number) => {
    if (extra.length >= PERSONALIZE_MAX_EXTRA_SHADOWS) return;
    setExtra([...extra.slice(0, i + 1), { ...extra[i] }, ...extra.slice(i + 1)]);
    setLayer(`x${i + 1}`);
  };

  const chip = (on: boolean) => `px-2.5 py-1 rounded-full border text-xs ${on ? "border-orange-500 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:border-slate-400"}`;
  const mineHere = mine.filter((p) => p.style === preview);

  /** แถวชั้นในรายการ (รูปตา · ชื่อ · ป้ายใหม่) */
  const layerRow = ({ id, title, sub, on, onToggle, onRemove, onDuplicate }: { id: string; title: string; sub: string; on: boolean | null; onToggle?: () => void; onRemove?: () => void; onDuplicate?: () => void }) => (
    <div key={id} className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs cursor-pointer ${layer === id ? "bg-orange-50 text-orange-800 ring-1 ring-orange-200" : "hover:bg-slate-50 text-slate-700"}`} onClick={() => setLayer(id)}>
      {on === null ? (
        <span className="w-5" />
      ) : (
        <button type="button" onClick={(e) => { e.stopPropagation(); onToggle?.(); }} className={`flex h-5 w-5 items-center justify-center rounded ${on ? "text-slate-600" : "text-slate-300"}`} aria-label={on ? t("ซ่อนชั้นนี้", "Hide layer") : t("แสดงชั้นนี้", "Show layer")}>
          <Icon name={on ? "eye" : "eye-off"} className="h-4 w-4" />
        </button>
      )}
      <span className={`flex-1 truncate ${on === false ? "text-slate-400" : ""}`}>{title} <span className="text-[11px] text-slate-400">· {sub}</span></span>
      {onDuplicate && (
        <button type="button" onClick={(e) => { e.stopPropagation(); onDuplicate(); }} className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:text-slate-700" aria-label={t("ทำซ้ำชั้นนี้", "Duplicate layer")} title={t("ทำซ้ำชั้นนี้", "Duplicate layer")}>
          <Icon name="copy" className="h-3.5 w-3.5" />
        </button>
      )}
      {onRemove && (
        <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(); }} className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:text-red-600" aria-label={t("ลบชั้นนี้", "Delete layer")}>
          <Icon name="trash" className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  const xi = layer.startsWith("x") ? Number(layer.slice(1)) : -1;
  const xs = xi >= 0 ? extra[xi] : undefined;
  const embossLayer = !foil ? EMBOSS_LAYERS.find((l) => l.key === layer) : undefined;
  const foilLayer = foil ? FOIL_LAYERS.find((l) => l.key === layer) : undefined;

  return (
    <fieldset disabled={disabled} className={`space-y-2 ${disabled ? "opacity-60" : ""}`}>
      {/* แบบที่พรีวิว */}
      <div className="flex items-center gap-1 flex-wrap">
        {PERSONALIZE_STYLES.filter((s) => styles.includes(s.value)).map((s) => (
          <button key={s.value} type="button" onClick={() => onPreview(s.value)} className={chip(preview === s.value)}>{t(s.label, STYLE_EN[s.value])}</button>
        ))}
      </div>

      {/* ชุดสำเร็จรูป + ชุดของฉัน */}
      <div className="flex items-center gap-1 flex-wrap text-[11px] text-slate-500">
        <span>{t("ชุด:", "Sets:")}</span>
        {preview === "emboss"
          ? EMBOSS_BUILTIN.map((b) => (
              <button key={b.th} type="button" onClick={() => applyAll(b.fx, t(`ใช้ชุด "${b.th}" แล้ว`, `Applied "${b.en}"`))} className={chip(false)}>{t(b.th, b.en)}</button>
            ))
          : (
            <button type="button" onClick={() => applyAll(DEFAULT_FOIL_FX[preview], t("กลับค่าเริ่มต้นแล้ว", "Back to defaults"))} className={chip(false)}>
              {preview === "gold" ? t("ค่าเริ่มต้นทอง", "Gold defaults") : t("ค่าเริ่มต้นเงิน", "Silver defaults")}
            </button>
          )}
        {mineHere.map((p) => (
          <span key={p.id} className="inline-flex items-center gap-0.5">
            <button type="button" onClick={() => applyAll(p.fx, t(`ใช้ชุด "${p.name}" แล้ว`, `Applied "${p.name_en || p.name}"`))} className={`${chip(false)} inline-flex items-center gap-1`}>
              <Icon name="star" className="h-3 w-3 text-amber-500" />
              {presetName(p)}
            </button>
            {manage && (
              <>
                <button type="button" onClick={() => void renameMine(p)} className="h-6 w-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700" aria-label={t("แก้ชื่อ", "Rename")}><Icon name="pencil" className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => void overwriteMine(p)} className="h-6 w-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700" aria-label={t("ทับด้วยค่าตอนนี้", "Overwrite with current values")}><Icon name="device-floppy" className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => void deleteMine(p)} className="h-6 w-6 inline-flex items-center justify-center rounded text-slate-400 hover:text-red-600" aria-label={t("ลบชุดนี้", "Delete set")}><Icon name="trash" className="h-3.5 w-3.5" /></button>
              </>
            )}
          </span>
        ))}
        {mineHere.length > 0 && (
          <button type="button" onClick={() => setManage((m) => !m)} className="text-[11px] text-slate-500 hover:underline">{manage ? t("เสร็จ", "Done") : t("จัดการ", "Manage")}</button>
        )}
        {/* ปุ่มบันทึกชุดเห็นชัด (เจ้าของหาไม่เจอตอนเป็นลิงก์เล็ก · 2026-12-13) */}
        <button type="button" onClick={() => void saveMine()} title={t("เก็บเอฟเฟกต์ตอนนี้เป็นชุดตั้งชื่อเอง แล้วกดใช้กับรุ่นอื่นได้", "Keep the current effect as a named set to use on other models")}
          className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100">
          <Icon name="star" className="h-3.5 w-3.5 text-amber-500" />
          {t("บันทึกเอฟเฟกต์เป็นชุด", "Save effect as set")}
        </button>
      </div>

      {/* รายการชั้น */}
      <div className="rounded-lg border border-slate-200 p-1 space-y-0.5">
        {foil ? (
          <>
            {layerRow({ id: "color", title: "Color / Gradient", sub: t("สีตัวอักษร", "text colour"), on: null })}
            {FOIL_LAYERS.map((l) => (
              layerRow({ id: l.key, title: l.title, sub: t(l.th, l.en), on: foil[l.key], onToggle: () => setFoil(preview as PersonalizeFoilStyle, { [l.key]: !foil[l.key] }) })
            ))}
          </>
        ) : (
          EMBOSS_LAYERS.map((l) => (
            layerRow({ id: l.key, title: l.title, sub: t(l.th, l.en), on: l.key === "fill" ? null : embossFx[l.key], onToggle: () => { if (l.key !== "fill") setFx({ [l.key]: !embossFx[l.key] }); } })
          ))
        )}
        {extra.map((s, i) => layerRow({
          id: `x${i}`,
          title: s.kind === "drop" ? `Drop Shadow ${i + 2}` : `Inner Shadow ${i + 2}`,
          sub: s.kind === "drop" ? t("เงาตกกระทบซ้อน", "stacked cast shadow") : t("เงาในซ้อน", "stacked inner shadow"),
          on: s.on,
          onToggle: () => setShadow(i, { on: !s.on }),
          onRemove: () => removeShadow(i),
          onDuplicate: extra.length < PERSONALIZE_MAX_EXTRA_SHADOWS ? () => duplicateShadow(i) : undefined,
        }))}
      </div>
      {extra.length < PERSONALIZE_MAX_EXTRA_SHADOWS && (
        <div className="flex items-center gap-1.5 flex-wrap">
          <button type="button" onClick={() => addShadow("drop")} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:border-slate-400">
            <Icon name="plus" className="h-3.5 w-3.5" />{t("เงาตกกระทบซ้อน", "Stacked cast shadow")}
          </button>
          <button type="button" onClick={() => addShadow("inner")} className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:border-slate-400">
            <Icon name="plus" className="h-3.5 w-3.5" />{t("เงาในซ้อน", "Stacked inner shadow")}
          </button>
          {extra.length > 0 && <span className="text-[11px] text-slate-400">{t(`เงาซ้อน ${extra.length} ชั้น`, `${extra.length} stacked`)}</span>}
        </div>
      )}
      {extra.length >= PERSONALIZE_MAX_EXTRA_SHADOWS && (
        <p className="text-[11px] text-slate-400">{t(`ครบ ${PERSONALIZE_MAX_EXTRA_SHADOWS} ชั้นแล้ว (กันเครื่องลูกค้าค้าง) — ลบหรือปิดชั้นที่ไม่ใช้ก่อน`, `Reached ${PERSONALIZE_MAX_EXTRA_SHADOWS} layers (keeps customers' phones smooth) — delete or hide one first`)}</p>
      )}

      {/* แถบปรับของชั้นที่เลือก */}
      <div className="rounded-lg border border-slate-200 p-2 space-y-1.5">
        {xs ? (
          <>
            <p className="text-[11px] font-medium text-slate-700">{xs.kind === "drop" ? t("เงาตกกระทบซ้อน", "Stacked cast shadow") : t("เงาในซ้อน", "Stacked inner shadow")}</p>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500">{t("สีเงา", "Shadow colour")}</span>
              <ColorInput value={xs.color} onChange={(v) => setShadow(xi, { color: v })} />
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {SHADOW_ROWS.map(([k, th, en, unit]) => (
                <RangeInput key={k} label={<span className="text-[11px] text-slate-500">{t(th, en)}</span>} min={FX_SHADOW_RANGE[k][0]} max={FX_SHADOW_RANGE[k][1]} step={1} unit={unit} value={xs[k]}
                  onChange={(v) => setShadow(xi, { [k]: Math.round(Math.min(FX_SHADOW_RANGE[k][1], Math.max(FX_SHADOW_RANGE[k][0], v))) })} />
              ))}
            </div>
          </>
        ) : foil && layer === "color" ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-700">{t("สีตัวอักษร", "Text colour")}</span>
              <div className="flex gap-1">
                {(["solid", "gradient"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setFoil(preview as PersonalizeFoilStyle, { mode: m })} className={chip(foil.mode === m)}>{m === "solid" ? t("สีเดียว", "Solid") : t("ไล่สี", "Gradient")}</button>
                ))}
              </div>
            </div>
            <div className="h-4 rounded" style={{ backgroundImage: personalizeFoilCss(foil) }} aria-hidden />
            {foil.mode === "solid" ? (
              <ColorInput value={foil.solid} onChange={(v) => setFoil(preview as PersonalizeFoilStyle, { solid: v })} />
            ) : (
              <>
                {foil.stops.map((st, i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_24px] items-end gap-2">
                    <ColorInput value={st.color} onChange={(v) => setFoil(preview as PersonalizeFoilStyle, { stops: foil.stops.map((x, j) => (j === i ? { ...x, color: v } : x)) })} />
                    <RangeInput label={<span className="text-[11px] text-slate-500">{t(`ระดับที่ ${i + 1}`, `Stop ${i + 1}`)}</span>} min={0} max={100} step={1} unit="%" value={st.pos}
                      onChange={(v) => setFoil(preview as PersonalizeFoilStyle, { stops: foil.stops.map((x, j) => (j === i ? { ...x, pos: Math.round(Math.min(100, Math.max(0, v))) } : x)) })} />
                    <button type="button" disabled={foil.stops.length <= 2} onClick={() => setFoil(preview as PersonalizeFoilStyle, { stops: foil.stops.filter((_, j) => j !== i) })}
                      className="h-7 rounded border border-slate-200 text-xs text-slate-500 hover:border-red-300 hover:text-red-600 disabled:opacity-30" title={t("ลบระดับสีนี้", "Remove this colour stop")}>
                      <Icon name="trash" className="h-3.5 w-3.5 mx-auto" />
                    </button>
                  </div>
                ))}
                {foil.stops.length < FOIL_MAX_STOPS && (
                  <button type="button" onClick={() => setFoil(preview as PersonalizeFoilStyle, { stops: [...foil.stops, { color: "#ffffff", pos: 100 }] })} className="text-[11px] text-orange-600 hover:underline">
                    {t(`+ เพิ่มระดับสี (สูงสุด ${FOIL_MAX_STOPS})`, `+ Add colour stop (max ${FOIL_MAX_STOPS})`)}
                  </button>
                )}
                <RangeInput label={<span className="text-[11px] text-slate-500">{t("มุมไล่สี (90 = บนลงล่าง)", "Gradient angle (90 = top to bottom)")}</span>} min={0} max={180} step={1} unit="°" value={foil.gradAngle}
                  onChange={(v) => setFoil(preview as PersonalizeFoilStyle, { gradAngle: Math.round(Math.min(180, Math.max(0, v))) })} />
              </>
            )}
            <div className="flex items-center gap-1 flex-wrap text-[11px] text-slate-500">
              {t("ชุดสี:", "Colour sets:")}
              {FOIL_PRESETS[preview as PersonalizeFoilStyle].map((p) => (
                <button key={p.name} type="button" onClick={() => setFoil(preview as PersonalizeFoilStyle, { mode: "gradient", stops: p.stops.map((x) => ({ ...x })) })} className={chip(false)}>
                  <span className="inline-block w-3 h-3 rounded-full align-[-2px] mr-1" style={{ backgroundImage: personalizeFoilCss({ ...foil, mode: "gradient", stops: p.stops }) }} />
                  {t(p.name, FOIL_PRESET_EN[p.name] ?? p.name)}
                </button>
              ))}
            </div>
          </>
        ) : foil && foilLayer ? (
          <>
            <p className="text-[11px] font-medium text-slate-700">{foilLayer.title} <span className="font-normal text-slate-400">· {t(foilLayer.th, foilLayer.en)}</span></p>
            {!foil[foilLayer.key] && <p className="text-[11px] text-slate-400">{t("ชั้นนี้ปิดอยู่ — กดรูปตาเพื่อเปิด", "This layer is off — click the eye to turn it on")}</p>}
            {foilLayer.key === "bevel" && (
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                {t("ทิศ:", "Direction:")}
                {(["up", "down"] as const).map((d) => (
                  <button key={d} type="button" onClick={() => setFoil(preview as PersonalizeFoilStyle, { dir: d })} className={chip(foil.dir === d)}>{d === "up" ? t("นูนขึ้น", "Raised") : t("ยุบลง", "Sunken")}</button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {foilLayer.rows.map(([k, th, en, unit]) => (
                <RangeInput key={k} label={<span className="text-[11px] text-slate-500">{t(th, en)}</span>} min={FOIL_FX_RANGE[k][0]} max={FOIL_FX_RANGE[k][1]} step={1} unit={unit} value={foil[k]}
                  onChange={(v) => setFoil(preview as PersonalizeFoilStyle, { [k]: Math.round(Math.min(FOIL_FX_RANGE[k][1], Math.max(FOIL_FX_RANGE[k][0], v))) })} />
              ))}
            </div>
          </>
        ) : embossLayer ? (
          <>
            <p className="text-[11px] font-medium text-slate-700">{embossLayer.title} <span className="font-normal text-slate-400">· {t(embossLayer.th, embossLayer.en)}</span></p>
            {embossLayer.key !== "fill" && !embossFx[embossLayer.key] && <p className="text-[11px] text-slate-400">{t("ชั้นนี้ปิดอยู่ — กดรูปตาเพื่อเปิด", "This layer is off — click the eye to turn it on")}</p>}
            {embossLayer.key === "bevel" && (
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                {t("ทิศ:", "Direction:")}
                {(["down", "up"] as const).map((d) => (
                  <button key={d} type="button" onClick={() => setFx({ dir: d })} className={chip(embossFx.dir === d)}>{d === "down" ? t("ยุบลง", "Sunken") : t("นูนขึ้น", "Raised")}</button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {embossLayer.rows.map(([k, th, en, unit]) => (
                <RangeInput key={k} label={<span className="text-[11px] text-slate-500">{t(th, en)}</span>} min={EMBOSS_FX_RANGE[k][0]} max={EMBOSS_FX_RANGE[k][1]} step={1} unit={unit} value={embossFx[k]}
                  onChange={(v) => setFx({ [k]: Math.round(Math.min(EMBOSS_FX_RANGE[k][1], Math.max(EMBOSS_FX_RANGE[k][0], v))) })} />
              ))}
            </div>
          </>
        ) : null}
      </div>
      <p className="text-[11px] text-slate-400">{t("ค่า px อ้างอิงตัวอักษรสูง 100px แล้วย่อ/ขยายตามขนาดจริงบนรูป · ปรับแล้วรูปใหญ่และรูปทุกสีเปลี่ยนทันที", "px values assume 100px-tall letters, then scale to the real size · the big photo and every colour update instantly")}</p>
    </fieldset>
  );
}
