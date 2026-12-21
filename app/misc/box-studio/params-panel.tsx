"use client";

/**
 * 📦 Box Studio — แผงซ้าย: แบบกล่อง · ขนาด · วัสดุ · รางและช่องแบ่ง · เสริมโครง · จำนวนผลิต · คืนค่าเริ่มต้น
 *   ช่องตัวเลขเก็บข้อความที่พิมพ์ไว้เอง (พิมพ์ค่าว่าง/ผิดได้ — ไม่แอบแก้ค่า) · แสดง มม. หรือ ซม. แต่เก็บ มม. เสมอ
 *   แบบชุดใหม่ (ฝาครอบ · ลิ้นชัก · ถาดช่องตาราง) แสดงเฉพาะช่องของแบบนั้น (fields ของแบบในคลัง lib/box-templates) + ตัวตั้งช่องตาราง (จำนวน · กว้างทีละช่อง)
 *   focusField = ช่องที่ต้องแก้ (จากปุ่ม "ไปแก้" / คลิกผนังใน 3D) → เลื่อนไปและไฮไลต์
 */
import { MaterialSelect } from "./library-parts";
import { useBoxMaterials } from "./use-box-studio";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useWheelNumber } from "@/components/range-input";
import { isScalable, scaleDoc, scaleDocTo } from "@/lib/box-scale";
import { suggestCells } from "@/lib/box-templates/divider";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import {
  cellSizes, creaseFromSize, drawerSize, equalGrid, FIELD_BY_KEY, fieldDef, fromDisplay, paramOf, gridInner, isKit, isSizeKey, PARAM_FIELDS, round, setCellSize, sizeFromCrease, templateOf, toDisplay,
  type BoxDoc, type BoxParams, type DisplayUnit, type FieldGroup, type Issue, type ReinfCode,
} from "@/lib/box-studio";

/** ช่องตัวเลข · คลิกแล้วหมุนลูกกลิ้งเพิ่ม/ลดได้ (ของกลาง useWheelNumber · Shift = ทีละ 10) · onFocus/onBlur ใช้จำ "กล่องตอนเริ่มแก้" ของโหมดล็อกสัดส่วน */
export function NumField({ id, label, mm, unit, onChange, error, warn, focus, disabled, suffix, raw, onFocus, onBlur, locked }: {
  id: string; label: string; mm: number; unit: DisplayUnit; onChange: (mm: number) => void;
  error?: string; warn?: string; focus?: boolean; disabled?: boolean; suffix?: string; raw?: boolean;
  onFocus?: () => void; onBlur?: () => void; locked?: boolean;
}) {
  const shown = (v: number) => (Number.isFinite(v) ? String(raw ? v : toDisplay(v, unit)) : "");
  const [text, setText] = useState(shown(mm));
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const parsed = text.trim() === "" ? NaN : raw ? Number(text) : fromDisplay(Number(text), unit);
    if (!(Number.isNaN(parsed) && Number.isNaN(mm)) && parsed !== mm) setText(shown(mm));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mm, unit]);
  useEffect(() => { if (focus) { ref.current?.scrollIntoView({ block: "center", behavior: "smooth" }); ref.current?.focus(); } }, [focus]);
  const cur = text.trim() === "" ? NaN : Number(text);
  useWheelNumber(ref, {
    value: Number.isFinite(cur) ? cur : 0, step: raw || unit === "mm" ? 1 : 0.1, disabled,
    onChange: (v) => { const n = Math.max(0, v); setText(String(n)); onChange(raw ? n : fromDisplay(n, unit)); },
  });
  return (
    <label htmlFor={id} className={`grid grid-cols-[1fr_92px] items-center gap-2 rounded-md px-1 py-0.5 text-xs ${focus ? "bg-indigo-50 ring-1 ring-indigo-300" : ""}`}>
      <span className="flex min-w-0 items-center gap-1 text-slate-600" title={label}><span className="truncate">{label}</span>{locked && <Icon value="i:link" className="shrink-0 text-indigo-400" />}</span>
      <span className="relative">
        <input ref={ref} id={id} type="text" inputMode="decimal" disabled={disabled} value={text} onFocus={onFocus} onBlur={onBlur}
          aria-invalid={!!error}
          onChange={(e) => {
            const v = e.target.value.replace(",", ".");
            setText(v);
            const n = v.trim() === "" ? NaN : Number(v);
            onChange(raw ? n : Number.isNaN(n) ? NaN : fromDisplay(n, unit));
          }}
          className={`h-8 w-full rounded-md border px-2 pr-8 text-right text-sm tabular-nums focus:outline-none disabled:bg-slate-50 ${error ? "border-rose-400 bg-rose-50" : warn ? "border-amber-300" : "border-slate-200 focus:border-indigo-400"}`} />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">{suffix ?? unit}</span>
      </span>
      {(error || warn) && <span className={`col-span-2 text-[11px] ${error ? "text-rose-600" : "text-amber-700"}`}>{error ?? warn}</span>}
    </label>
  );
}

function Section({ title, icon, children, defaultOpen = true }: { title: string; icon: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-slate-100 py-2 last:border-0">
      <button type="button" onClick={() => setOpen(!open)} className="mb-1 flex w-full items-center gap-1.5 text-left text-xs font-semibold text-slate-700">
        <Icon value={icon} /> <span className="flex-1">{title}</span><Icon value={open ? "i:chevron-up" : "i:chevron-down"} />
      </button>
      {open && <div className="space-y-1">{children}</div>}
    </div>
  );
}

/**
 * ล็อกสัดส่วน + สเกลทั้งกล่อง % (lib/box-scale) — ใช้ทั้งทรงลาดและแบบในคลัง
 *   ล็อกอยู่: แก้ช่องขนาด/ส่วนย่อยช่องไหน ทั้งกล่องยืดหดตาม (ความหนา ค่าเผื่อ ระยะหลวม จำนวน คงที่) · ปัด มม. เต็ม · ลายบนกล่องสเกลตาม
 *   base = กล่องตอนเริ่มแก้ช่อง (focus) → พิมพ์ทีละตัว/หมุนลูกกลิ้งไม่คลาดสะสม
 */
function useScaleEdit(doc: BoxDoc, onChange: (fn: (d: BoxDoc) => BoxDoc) => void, lock: boolean) {
  const base = useRef<BoxDoc | null>(null);
  const setP = (k: string, v: number) => onChange((d) => (lock && isScalable(k) && Number.isFinite(v) && v > 0
    ? scaleDocTo(base.current ?? d, k, v)
    : { ...d, parameters: { ...d.parameters, [k]: v } }));
  const focusProps = (k: string) => (lock && isScalable(k) ? { locked: true, onFocus: () => { base.current = doc; }, onBlur: () => { base.current = null; } } : {});
  return { setP, focusProps };
}

function ScaleBar({ lock, onLock, onScale, readOnly }: { lock: boolean; onLock: (v: boolean) => void; onScale: (ratio: number) => void; readOnly: boolean }) {
  const t = useT();
  const [pct, setPct] = useState("");
  const apply = (r: number) => { if (Number.isFinite(r) && r > 0.1 && r < 10) onScale(r); };
  return (
    <div className="space-y-1 rounded-md bg-slate-50 px-1.5 py-1.5 text-[11px]">
      <div className="flex items-center gap-1.5">
        <button type="button" disabled={readOnly} onClick={() => onLock(!lock)} aria-pressed={lock}
          title={t("เปิดแล้ว แก้ช่องไหน ทั้งกล่องยืดหดตามสัดส่วน (ความหนาวัสดุ/ค่าเผื่อไม่เปลี่ยน) · ลากจุดจับพร้อม Shift ได้ผลเดียวกัน", "When on, changing any size scales the whole box proportionally (board thickness/allowances stay) · Shift+drag a handle does the same")}
          className={`flex items-center gap-1 rounded-md border px-2 py-1 ${lock ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600"}`}>
          <Icon value={lock ? "i:lock" : "i:lock-open"} /> {lock ? t("ล็อกสัดส่วน: เปิด", "Keep proportions: on") : t("ล็อกสัดส่วน: ปิด", "Keep proportions: off")}
        </button>
        <span className="ml-auto text-slate-400">{t("หมุนลูกกลิ้งที่ช่องได้", "Scroll on a field")}</span>
      </div>
      {!readOnly && <div className="flex flex-wrap items-center gap-1">
        <span className="text-slate-500">{t("สเกลทั้งกล่อง", "Scale box")}</span>
        {[80, 90, 110, 125].map((n) => <button key={n} type="button" onClick={() => apply(n / 100)} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 hover:bg-indigo-50">{n}%</button>)}
        <input value={pct} onChange={(e) => setPct(e.target.value.replace(/[^0-9.]/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") { apply(Number(pct) / 100); setPct(""); } }}
          placeholder="%" inputMode="decimal" aria-label={t("สเกลเป็นเปอร์เซ็นต์", "Scale percent")} className="h-6 w-12 rounded border border-slate-200 px-1 text-right" />
        <button type="button" disabled={!pct} onClick={() => { apply(Number(pct) / 100); setPct(""); }} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 disabled:opacity-40">{t("ใช้", "Apply")}</button>
      </div>}
    </div>
  );
}

export function ParamsPanel({ doc, onChange, issues, focusField, readOnly, onReset, onTemplate, scaleLock = false, onScaleLock }: {
  scaleLock?: boolean; onScaleLock?: (v: boolean) => void;
  doc: BoxDoc;
  onChange: (fn: (d: BoxDoc) => BoxDoc) => void;
  issues: Issue[];
  focusField: string | null;
  readOnly: boolean;
  onReset: () => void;
  onTemplate: (k: "sample" | "tray") => void;
}) {
  const t = useT();
  const u = doc.displayUnit;
  const msg = (k: string, level: "error" | "warning") => { const i = issues.find((x) => x.field === k && x.level === level); return i ? t(i.th, i.en) : undefined; };
  const { setP, focusProps } = useScaleEdit(doc, onChange, scaleLock);
  const setO = (patch: Partial<BoxDoc["options"]>) => onChange((d) => ({ ...d, options: { ...d.options, ...patch } }));
  const field = (k: string) => {
    const f = FIELD_BY_KEY[k];
    return <NumField key={k} id={`bs-${k}`} label={`${t(f.th, f.en)} (${k})`} mm={paramOf(doc.parameters, k)} unit={u} onChange={(v) => setP(k, v)} {...focusProps(k)}
      error={msg(k, "error")} warn={msg(k, "warning")} focus={focusField === k} disabled={readOnly} />;
  };
  const group = (g: "size" | "material" | "rail" | "reinf") => PARAM_FIELDS.filter((f) => f.group === g).map((f) => field(f.key));
  const toggleReinf = (c: ReinfCode) => setO({ reinforcements: doc.options.reinforcements.includes(c) ? doc.options.reinforcements.filter((x) => x !== c) : [...doc.options.reinforcements, c].sort() as ReinfCode[] });
  const chk = "h-4 w-4 accent-indigo-600";

  if (isKit(doc.templateId)) return <KitParams doc={doc} onChange={onChange} issues={issues} focusField={focusField} readOnly={readOnly} onReset={onReset} scaleLock={scaleLock} onScaleLock={onScaleLock} />;
  const scaleBar = <ScaleBar lock={scaleLock} onLock={(v) => onScaleLock?.(v)} onScale={(r) => onChange((d) => scaleDoc(d, r))} readOnly={readOnly} />;

  return (
    <div className="text-sm">
      <Section title={t("แบบกล่อง", "Box style")} icon="i:package">
        <div className="text-xs text-slate-600">{t("กล่องทรงลาด (หน้าเตี้ย ข้างลาด หลังสูง)", "Sloped bin (low front, sloped sides, tall back)")}</div>
        {!readOnly && <div className="flex flex-wrap gap-1.5 pt-1">
          <button type="button" onClick={() => onTemplate("sample")} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] hover:bg-slate-50">{t("โหลดตัวอย่าง 130 × 240", "Load sample 130 × 240")}</button>
          <button type="button" onClick={() => onTemplate("tray")} className="rounded-full border border-slate-200 px-2.5 py-1 text-[11px] hover:bg-slate-50">{t("ถาดผนังตรง (F = H)", "Straight tray (F = H)")}</button>
        </div>}
        <div className="flex items-center gap-2 pt-1 text-xs">
          <span className="text-slate-500">{t("แสดงหน่วย", "Show in")}</span>
          {(["mm", "cm"] as const).map((x) => (
            <button key={x} type="button" disabled={readOnly && false} onClick={() => onChange((d) => ({ ...d, displayUnit: x }))}
              className={`rounded-md border px-2 py-0.5 ${u === x ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200"}`}>{x === "mm" ? t("มม.", "mm") : t("ซม.", "cm")}</button>
          ))}
        </div>
      </Section>

      <Section title={t("ขนาด (กึ่งกลางรอยพับ)", "Size (crease-center)")} icon="i:ruler-measure">{scaleBar}{group("size")}</Section>

      <Section title={t("วัสดุ", "Material")} icon="i:stack-2">
        <label className="grid grid-cols-[1fr_140px] items-center gap-2 px-1 text-xs">
          <span className="text-slate-600">{t("ชื่อวัสดุ", "Material name")}</span>
          <input disabled={readOnly} value={doc.material} onChange={(e) => onChange((d) => ({ ...d, material: e.target.value }))} className="h-8 rounded-md border border-slate-200 px-2 text-sm focus:border-indigo-400 focus:outline-none" />
        </label>
        {group("material")}
      </Section>

      <Section title={t("รางและช่องแบ่ง", "Rails and dividers")} icon="i:layout-columns">
        <label className="flex items-center gap-2 px-1 text-xs"><input type="checkbox" className={chk} disabled={readOnly} checked={doc.options.rails} onChange={(e) => setO({ rails: e.target.checked })} /> {t("ราง", "Rails")}
          <span className="ml-auto flex items-center gap-1 text-slate-500">{t("ชั้น/ข้าง", "layers/side")}
            <select disabled={readOnly || !doc.options.rails} value={doc.options.railLayersPerSide} onChange={(e) => setO({ railLayersPerSide: Number(e.target.value) })} className="h-7 rounded border border-slate-200 px-1">
              {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </select></span>
        </label>
        <label className="flex items-center gap-2 px-1 text-xs"><input type="checkbox" className={chk} disabled={readOnly || !doc.options.rails} checked={doc.options.rails && doc.options.dividers} onChange={(e) => setO({ dividers: e.target.checked })} /> {t("แผ่นกั้น", "Dividers")}
          <span className="ml-auto text-slate-500">{t(`ใช้ ${doc.options.dividerPositionsFromFront.length}`, `${doc.options.dividerPositionsFromFront.length} used`)}</span>
        </label>
        {doc.options.rails && <>
          <NumField id="bs-spare" label={t("แผ่นกั้นสำรอง", "Spare dividers")} mm={doc.options.spareDividers} unit={u} raw suffix={t("แผ่น", "pcs")} disabled={readOnly}
            onChange={(v) => setO({ spareDividers: Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0 })} />
          <NumField id="bs-measuredSlotSpan" label={t("ระยะก้นร่องที่วัดจริง (ว่าง = ประมาณ)", "Measured slot span (blank = estimate)")} mm={doc.options.measuredSlotSpan ?? NaN} unit={u} disabled={readOnly}
            error={msg("measuredSlotSpan", "error")} focus={focusField === "measuredSlotSpan"}
            onChange={(v) => setO({ measuredSlotSpan: Number.isNaN(v) ? null : v })} />
          {group("rail")}
        </>}
      </Section>

      <Section title={t("เสริมโครง", "Reinforcements")} icon="i:shield-check">
        {([["A", t("A ใต้ก้นด้านนอก", "A under base")], ["B", t("B ครอบขอบหน้า", "B front lip")], ["C", t("C ประกบข้างซ้าย/ขวา", "C side panels")]] as const).map(([c, label]) => (
          <label key={c} className="flex items-center gap-2 px-1 text-xs"><input type="checkbox" className={chk} disabled={readOnly} checked={doc.options.reinforcements.includes(c)} onChange={() => toggleReinf(c)} /> {label}</label>
        ))}
        {doc.options.reinforcements.length > 0 && group("reinf")}
      </Section>

      <Section title={t("จำนวนผลิต", "Production quantity")} icon="i:stack-3">
        <NumField id="bs-quantity" label={t("จำนวนกล่อง", "Boxes")} mm={doc.quantity} unit={u} raw suffix={t("ใบ", "pcs")} disabled={readOnly}
          error={msg("quantity", "error")} focus={focusField === "quantity"} onChange={(v) => onChange((d) => ({ ...d, quantity: v }))} />
      </Section>

      {!readOnly && <button type="button" onClick={onReset} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-1.5 text-xs text-slate-600 hover:bg-slate-50">
        <Icon value="i:refresh" /> {t("คืนค่าเริ่มต้น", "Reset to defaults")}
      </button>}
    </div>
  );
}

/** หัวข้อกลุ่มช่องที่ใช้บ่อย (แบบในคลังเพิ่มกลุ่มเองได้ที่ groups ของแบบ) */
const GROUP_TITLE: Record<string, { th: string; en: string; icon: string }> = {
  size: { th: "ขนาด", en: "Size", icon: "i:ruler-measure" },
  material: { th: "วัสดุ", en: "Material", icon: "i:stack-2" },
  lid: { th: "ฝาครอบ", en: "Lid", icon: "i:packages" },
  window: { th: "หน้าต่าง", en: "Window", icon: "i:photo" },
  drawer: { th: "ลิ้นชัก", en: "Drawer", icon: "i:archive" },
  pull: { th: "หูดึงสายผ้า", en: "Strap pull", icon: "i:hand-finger" },
  grid: { th: "ช่องตาราง", en: "Grid cells", icon: "i:layout-grid" },
  flaps: { th: "ปีกและลิ้นเสียบ", en: "Flaps and tucks", icon: "i:stack" },
};
/** ป้ายช่องที่ต่างจากทรงลาด (แบบในคลังใช้ H = สูงทั้งกล่อง) */
const KIT_LABEL: Record<string, [string, string]> = { W: ["ยาว (หน้า)", "Length"], D: ["กว้าง (ลึก)", "Width"], H: ["สูง", "Height"] };

function KitParams({ doc, onChange, issues, focusField, readOnly, onReset, scaleLock = false, onScaleLock }: {
  doc: BoxDoc; onChange: (fn: (d: BoxDoc) => BoxDoc) => void; issues: Issue[]; focusField: string | null; readOnly: boolean; onReset: () => void;
  scaleLock?: boolean; onScaleLock?: (v: boolean) => void;
}) {
  const t = useT();
  const u = doc.displayUnit, p = doc.parameters, o = doc.options, id = doc.templateId;
  const tpl = templateOf(id);
  const msg = (k: string, level: "error" | "warning") => { const i = issues.find((x) => x.field === k && x.level === level); return i ? t(i.th, i.en) : undefined; };
  const { setP, focusProps } = useScaleEdit(doc, onChange, scaleLock);
  const setO = (patch: Partial<BoxDoc["options"]>) => onChange((d) => ({ ...d, options: { ...d.options, ...patch } }));
  const field = (k: string) => {
    const f = fieldDef(k, id);
    const lb = KIT_LABEL[k];
    const extra = id === "drawer-box" && isSizeKey(k) ? t(" ปลอก", " sleeve") : "";
    const sized = isSizeKey(k) && o.sizeMode !== "crease";
    return <NumField key={k} id={`bs-${k}`} label={`${lb ? t(lb[0], lb[1]) : t(f.th, f.en)}${extra} (${k})`} mm={sized ? sizeFromCrease(doc, k) : paramOf(p, k)} unit={u}
      onChange={(v) => setP(k, sized ? creaseFromSize(doc, k, v) : v)} {...focusProps(k)}
      error={msg(k, "error")} warn={msg(k, "warning")} focus={focusField === k} disabled={readOnly} />;
  };
  const chk = "h-4 w-4 accent-indigo-600";
  const isOn = (key: string) => (key.startsWith("flag:") ? !!o.flags[key.slice(5)] : !!(o as unknown as Record<string, unknown>)[key]);
  const setOn = (key: string, v: boolean) => (key.startsWith("flag:") ? setO({ flags: { ...o.flags, [key.slice(5)]: v } }) : setO({ [key]: v } as Partial<BoxDoc["options"]>));
  const ds = drawerSize(p);
  const L = (v: number) => toDisplay(v, u);
  const ul = u === "mm" ? t("มม.", "mm") : t("ซม.", "cm");
  const inner = gridInner(p);
  const groups = Object.entries(tpl.fields) as [string, string[]][];

  const groupBody = (g: string, keys: string[]) => {
    const tg = (tpl.toggles ?? []).filter((x) => x.group === g);
    const hidden = tg.some((x) => x.hidesGroup && !isOn(x.key));
    return <>
      {tg.map((x) => {
        const blocked = !!x.requires && !isOn(x.requires);
        return <label key={x.key} className="flex items-center gap-2 px-1 text-xs"><input type="checkbox" className={chk} disabled={readOnly || blocked} checked={isOn(x.key) && !blocked} onChange={(e) => setOn(x.key, e.target.checked)} /> {t(x.th, x.en)}</label>;
      })}
      {g === "size" && <ScaleBar lock={scaleLock} onLock={(v) => onScaleLock?.(v)} onScale={(r) => onChange((d) => scaleDoc(d, r))} readOnly={readOnly} />}
      {g === "size" && id === "cross-divider" && <div className="px-1 pb-1 text-[11px] text-slate-500">{t(`กรอกขนาดด้านในของกล่องที่มีอยู่ · ระบบเว้นจากผนังให้ ${L(paramOf(p, "clear"))} ${ul}/ด้าน (ตั้งได้ที่ “ช่องแบ่ง”)`, `Enter the inside size of your existing box · the dividers stop ${L(paramOf(p, "clear"))} ${ul} short of each wall (set in “Cells”)`)}</div>}
      {g === "size" && id !== "cross-divider" && <div className="flex items-center gap-1 px-1 pb-1 text-[11px]">
        <span className="text-slate-500">{t("กรอกเป็น", "Enter as")}</span>
        {([["inner", "ด้านใน", "Inside"], ["outer", "ด้านนอก", "Outside"], ["crease", "แนวรอยพับ", "Crease"]] as const).map(([m, th, en]) => (
          <button key={m} type="button" disabled={readOnly} onClick={() => setO({ sizeMode: m })}
            className={`rounded-md border px-1.5 py-0.5 ${o.sizeMode === m ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>{t(th, en)}</button>
        ))}
      </div>}
      {g === "material" && <>
        <MaterialPick doc={doc} onChange={onChange} readOnly={readOnly} />
      </>}
      {!hidden && keys.filter((k) => !(k === "filmOverlap" && !o.film)).map(field)}
      {g === "drawer" && id === "drawer-box" && <div className="px-1 text-[11px] text-slate-500">{t(`ลิ้นชัก ${L(ds.W)} × ${L(ds.D)} × ${L(ds.H)} ${ul} (คำนวณจากปลอก · เผื่อด้านละ ${L(p.slideClear)})`, `Drawer ${L(ds.W)} × ${L(ds.D)} × ${L(ds.H)} ${ul} (from the sleeve, ${L(p.slideClear)} per side)`)}</div>}
      {g === "pull" && !hidden && <div className="px-1 text-[11px] text-slate-500">{t("รูอยู่กลางผนังหน้า ในช่วงขอบล่างหน้าต่าง", "Slots sit centered in the bottom margin of the window")}</div>}
      {g === "cells" && id === "cross-divider" && <ItemCellHelper doc={doc} readOnly={readOnly} onChange={onChange} />}
      {g === "cells" && id === "cross-divider" && <div className="px-1 text-[11px] text-slate-500">{t("ลากเส้นแบ่งให้ช่องไม่เท่ากันได้ในแท็บ “ผังช่อง (มุมบน)”", "Drag the lines for uneven cells in the “Grid plan (top)” tab")}</div>}
      {g === "grid" && <>
        <CellEditor title={t("แนวกว้าง (ซ้าย→ขวา)", "Across (left→right)")} inner={inner.W} centers={o.gridX} dt={p.dividerT} unit={u} readOnly={readOnly}
          error={msg("gridX", "error") ?? msg("gridX", "warning")} onChange={(v) => setO({ gridX: v })} idp="gx" />
        <CellEditor title={t("แนวลึก (หน้า→หลัง)", "Deep (front→back)")} inner={inner.D} centers={o.gridZ} dt={p.dividerT} unit={u} readOnly={readOnly}
          error={msg("gridZ", "error")} onChange={(v) => setO({ gridZ: v })} idp="gz" />
        <div className="px-1 text-[11px] text-slate-500">{t("ลากแผ่นกั้นในแท็บ “ผังช่อง” ได้ด้วย", "You can also drag dividers in the “Grid plan” tab")}</div>
      </>}
    </>;
  };

  return (
    <div className="text-sm">
      <Section title={t("แบบกล่อง", "Box style")} icon="i:package">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
          <span className="font-medium">{t(tpl.th, tpl.en)}</span>
          {tpl.code && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600" title={t("รหัสแบบกล่องมาตรฐานที่ใกล้เคียง (ไว้คุยกับโรงงาน)", "Closest standard box style code (for talking to the factory)")}>{tpl.code}</span>}
        </div>
        <div className="text-[11px] text-slate-500">{t(tpl.hintTh, tpl.hintEn)}</div>
        <div className="flex items-center gap-2 pt-1 text-xs">
          <span className="text-slate-500">{t("แสดงหน่วย", "Show in")}</span>
          {(["mm", "cm"] as const).map((x) => (
            <button key={x} type="button" onClick={() => onChange((d) => ({ ...d, displayUnit: x }))}
              className={`rounded-md border px-2 py-0.5 ${u === x ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200"}`}>{x === "mm" ? t("มม.", "mm") : t("ซม.", "cm")}</button>
          ))}
        </div>
      </Section>

      {groups.map(([g, keys]) => {
        const gt = tpl.groups?.[g] ?? GROUP_TITLE[g] ?? { th: g, en: g, icon: "i:settings" };
        return <Section key={g} title={t(gt.th, gt.en)} icon={gt.icon}>{groupBody(g, keys)}</Section>;
      })}

      <Section title={t("จำนวนผลิต", "Production quantity")} icon="i:stack-3">
        <NumField id="bs-quantity" label={t("จำนวนกล่อง", "Boxes")} mm={doc.quantity} unit={u} raw suffix={t("ใบ", "pcs")} disabled={readOnly}
          error={msg("quantity", "error")} focus={focusField === "quantity"} onChange={(v) => onChange((d) => ({ ...d, quantity: v }))} />
      </Section>

      {!readOnly && <button type="button" onClick={onReset} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-1.5 text-xs text-slate-600 hover:bg-slate-50">
        <Icon value="i:refresh" /> {t("คืนค่าเริ่มต้น", "Reset to defaults")}
      </button>}
    </div>
  );
}

/** วัสดุ: เลือกจากตารางวัสดุ (ใส่ความหนา + ค่าเผื่อพับให้) หรือพิมพ์ชื่อเอง · ลิงก์ไปหน้าตารางวัสดุ */
function MaterialPick({ doc, onChange, readOnly }: { doc: BoxDoc; onChange: (fn: (d: BoxDoc) => BoxDoc) => void; readOnly: boolean }) {
  const t = useT();
  const mats = useBoxMaterials();
  return (
    <div className="space-y-1 px-1 text-xs">
      <div className="flex items-center justify-between"><span className="text-slate-600">{t("วัสดุ", "Material")}</span>
        <Link href="/misc/box-studio/materials" className="text-[11px] text-indigo-600 hover:underline">{t("ตารางวัสดุ", "Materials table")}</Link></div>
      <MaterialSelect doc={doc} materials={mats.rows} disabled={readOnly} onChange={(nd) => onChange(() => nd)} />
      <input disabled={readOnly} value={doc.material} onChange={(e) => onChange((d) => ({ ...d, material: e.target.value }))} placeholder={t("หรือพิมพ์ชื่อวัสดุเอง", "or type a material name")}
        className="h-8 w-full rounded-md border border-slate-200 px-2 text-xs focus:border-indigo-400 focus:outline-none" />
      {doc.options.foldAllow != null && <div className="text-[11px] text-slate-500">{t(`ค่าเผื่อพับ ${doc.options.foldAllow} มม. (จากตารางวัสดุ)`, `Fold allowance ${doc.options.foldAllow} mm (from the materials table)`)}</div>}
    </div>
  );
}

/** ตั้งช่องตามแนวหนึ่ง: จำนวนช่อง (แบ่งเท่า) · กว้างทีละช่อง (ช่องสุดท้ายรับส่วนที่เหลือ) */
function CellEditor({ title, inner, centers, dt, unit, readOnly, error, onChange, idp }: {
  title: string; inner: number; centers: number[]; dt: number; unit: DisplayUnit; readOnly: boolean; error?: string; onChange: (c: number[]) => void; idp: string;
}) {
  const t = useT();
  const cells = cellSizes(inner, centers, dt);
  const n = cells.length;
  return (
    <div className="rounded-md border border-slate-100 p-1.5">
      <div className="flex items-center justify-between px-1 text-xs font-medium text-slate-700">{title}
        {!readOnly && <button type="button" onClick={() => onChange(equalGrid(inner, n, dt))} className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] font-normal text-slate-600 hover:bg-slate-50">{t("แบ่งเท่า", "Equalize")}</button>}
      </div>
      <NumField id={`bs-${idp}-n`} label={t("จำนวนช่อง", "Cells")} mm={n} unit={unit} raw suffix={t("ช่อง", "cells")} disabled={readOnly}
        onChange={(v) => { if (Number.isFinite(v) && v >= 1) onChange(equalGrid(inner, Math.min(20, Math.round(v)), dt)); }} />
      {cells.map((w, i) => i < n - 1
        ? <NumField key={`${i}-${n}`} id={`bs-${idp}-${i}`} label={t(`ช่อง ${i + 1}`, `Cell ${i + 1}`)} mm={w} unit={unit} disabled={readOnly}
            onChange={(v) => { if (Number.isFinite(v) && v > 0) onChange(setCellSize(centers, i, v, dt)); }} />
        : <div key="last" className="grid grid-cols-[1fr_92px] items-center gap-2 px-1 py-0.5 text-xs">
            <span className="text-slate-500">{t(`ช่อง ${i + 1} (ที่เหลือ)`, `Cell ${i + 1} (remainder)`)}</span>
            <span className={`pr-2 text-right tabular-nums ${w < 10 ? "text-rose-600" : "text-slate-700"}`}>{toDisplay(round(w, 2), unit)} <span className="text-[10px] text-slate-400">{unit}</span></span>
          </div>)}
      {error && <div className="px-1 text-[11px] text-rose-600">{error}</div>}
    </div>
  );
}

/** คำนวณช่องจากของที่จะใส่ (แผ่นกั้นไขว้): ขนาดของ ก×ย + จำนวน → เสนอ คอลัมน์×แถว ที่พอดีกล่อง (สูตร suggestCells ใน lib/box-templates/divider) */
function ItemCellHelper({ doc, readOnly, onChange }: { doc: BoxDoc; readOnly: boolean; onChange: (fn: (d: BoxDoc) => BoxDoc) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [a, setA] = useState(""), [b, setB] = useState(""), [n, setN] = useState("");
  const p = doc.parameters;
  const sug = suggestCells(p.W, p.D, p.t, { a: Number(a), b: Number(b), n: Number(n) });
  const inp = "h-7 w-16 rounded border border-slate-200 px-1.5 text-right text-xs tabular-nums focus:border-indigo-400 focus:outline-none";
  return (
    <div className="mx-1 rounded-md border border-slate-200 p-1.5 text-xs">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-1 text-left text-slate-700"><Icon value="i:calculator" />{t("คำนวณช่องจากของที่จะใส่", "Work out cells from what goes in")}<Icon value={open ? "i:chevron-up" : "i:chevron-down"} /></button>
      {open && <div className="space-y-1.5 pt-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-slate-500">{t("ของชิ้นละ", "Each item")}</span>
          <input className={inp} inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} aria-label={t("ยาว", "Length")} placeholder="60" />×
          <input className={inp} inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} aria-label={t("กว้าง", "Width")} placeholder="40" /><span className="text-slate-400">{t("มม.", "mm")}</span>
        </div>
        <div className="flex items-center gap-1"><span className="text-slate-500">{t("จำนวน (ชิ้นละช่อง)", "How many (one per cell)")}</span><input className={inp} inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} placeholder="6" /></div>
        {sug ? <div className={`rounded px-1.5 py-1 ${sug.fits ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
          {sug.fits
            ? t(`แนะนำ ${sug.cols} × ${sug.rows} ช่อง · ช่องละ ~${sug.cellL} × ${sug.cellW} มม.`, `Suggest ${sug.cols} × ${sug.rows} cells · ~${sug.cellL} × ${sug.cellW} mm each`)
            : t(`กล่องนี้ใส่ได้สูงสุด ${sug.cols * sug.rows} ช่อง (${sug.cols} × ${sug.rows}) — ไม่พอ ${Math.round(Number(n))} ชิ้น`, `This box fits at most ${sug.cols * sug.rows} cells (${sug.cols} × ${sug.rows}) — not enough for ${Math.round(Number(n))}`)}
          <button type="button" disabled={readOnly} onClick={() => onChange((d) => ({ ...d, parameters: { ...d.parameters, cols: sug.cols, rows: sug.rows } as BoxDoc["parameters"], options: { ...d.options, gridX: [], gridZ: [] } }))}
            className="ml-2 rounded border border-current px-1.5 py-0.5 text-[11px] disabled:opacity-40">{t("ใช้", "Use")}</button>
        </div> : <div className="text-[11px] text-slate-400">{t("กรอกขนาดของและจำนวน แล้วระบบเสนอจำนวนช่อง (เผื่อหลวม 2 มม.)", "Enter the item size and count to get a cell layout (2 mm clearance)")}</div>}
      </div>}
    </div>
  );
}
