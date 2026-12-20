"use client";

/**
 * 📦 Box Studio — แผงซ้าย: แบบกล่อง · ขนาด · วัสดุ · รางและช่องแบ่ง · เสริมโครง · จำนวนผลิต · คืนค่าเริ่มต้น
 *   ช่องตัวเลขเก็บข้อความที่พิมพ์ไว้เอง (พิมพ์ค่าว่าง/ผิดได้ — ไม่แอบแก้ค่า) · แสดง มม. หรือ ซม. แต่เก็บ มม. เสมอ
 *   แบบชุดใหม่ (ฝาครอบ · ลิ้นชัก · ถาดช่องตาราง) แสดงเฉพาะช่องของแบบนั้น (TEMPLATE_FIELDS) + ตัวตั้งช่องตาราง (จำนวน · กว้างทีละช่อง)
 *   focusField = ช่องที่ต้องแก้ (จากปุ่ม "ไปแก้" / คลิกผนังใน 3D) → เลื่อนไปและไฮไลต์
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import {
  cellSizes, drawerSize, equalGrid, FIELD_BY_KEY, fromDisplay, gridInner, isKit, PARAM_FIELDS, round, setCellSize, TEMPLATE_FIELDS, TEMPLATE_META, toDisplay,
  type BoxDoc, type BoxParams, type DisplayUnit, type FieldGroup, type Issue, type ReinfCode,
} from "@/lib/box-studio";

export function NumField({ id, label, mm, unit, onChange, error, warn, focus, disabled, suffix, raw }: {
  id: string; label: string; mm: number; unit: DisplayUnit; onChange: (mm: number) => void;
  error?: string; warn?: string; focus?: boolean; disabled?: boolean; suffix?: string; raw?: boolean;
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
  return (
    <label htmlFor={id} className={`grid grid-cols-[1fr_92px] items-center gap-2 rounded-md px-1 py-0.5 text-xs ${focus ? "bg-indigo-50 ring-1 ring-indigo-300" : ""}`}>
      <span className="truncate text-slate-600" title={label}>{label}</span>
      <span className="relative">
        <input ref={ref} id={id} type="text" inputMode="decimal" disabled={disabled} value={text}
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

export function ParamsPanel({ doc, onChange, issues, focusField, readOnly, onReset, onTemplate }: {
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
  const setP = (k: keyof BoxParams, v: number) => onChange((d) => ({ ...d, parameters: { ...d.parameters, [k]: v } }));
  const setO = (patch: Partial<BoxDoc["options"]>) => onChange((d) => ({ ...d, options: { ...d.options, ...patch } }));
  const field = (k: keyof BoxParams) => {
    const f = FIELD_BY_KEY[k];
    return <NumField key={k} id={`bs-${k}`} label={`${t(f.th, f.en)} (${k})`} mm={doc.parameters[k]} unit={u} onChange={(v) => setP(k, v)}
      error={msg(k, "error")} warn={msg(k, "warning")} focus={focusField === k} disabled={readOnly} />;
  };
  const group = (g: "size" | "material" | "rail" | "reinf") => PARAM_FIELDS.filter((f) => f.group === g).map((f) => field(f.key));
  const toggleReinf = (c: ReinfCode) => setO({ reinforcements: doc.options.reinforcements.includes(c) ? doc.options.reinforcements.filter((x) => x !== c) : [...doc.options.reinforcements, c].sort() as ReinfCode[] });
  const chk = "h-4 w-4 accent-indigo-600";

  if (isKit(doc.templateId)) return <KitParams doc={doc} onChange={onChange} issues={issues} focusField={focusField} readOnly={readOnly} onReset={onReset} />;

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

      <Section title={t("ขนาด (กึ่งกลางรอยพับ)", "Size (crease-center)")} icon="i:ruler-measure">{group("size")}</Section>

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

/** ป้ายช่องที่ต่างจากทรงลาด (แบบชุดใหม่ใช้ H = สูงทั้งกล่อง) */
const KIT_LABEL: Partial<Record<keyof BoxParams, [string, string]>> = { W: ["กว้าง", "Width"], D: ["ลึก หน้า→หลัง", "Depth"], H: ["สูง", "Height"] };

function KitParams({ doc, onChange, issues, focusField, readOnly, onReset }: {
  doc: BoxDoc; onChange: (fn: (d: BoxDoc) => BoxDoc) => void; issues: Issue[]; focusField: string | null; readOnly: boolean; onReset: () => void;
}) {
  const t = useT();
  const u = doc.displayUnit, p = doc.parameters, o = doc.options, id = doc.templateId;
  const meta = TEMPLATE_META[id];
  const F = TEMPLATE_FIELDS[id];
  const msg = (k: string, level: "error" | "warning") => { const i = issues.find((x) => x.field === k && x.level === level); return i ? t(i.th, i.en) : undefined; };
  const setP = (k: keyof BoxParams, v: number) => onChange((d) => ({ ...d, parameters: { ...d.parameters, [k]: v } }));
  const setO = (patch: Partial<BoxDoc["options"]>) => onChange((d) => ({ ...d, options: { ...d.options, ...patch } }));
  const field = (k: keyof BoxParams) => {
    const f = FIELD_BY_KEY[k];
    const lb = KIT_LABEL[k];
    const extra = id === "drawer-box" && (k === "W" || k === "D" || k === "H") ? t(" ปลอก", " sleeve") : "";
    return <NumField key={k} id={`bs-${k}`} label={`${lb ? t(lb[0], lb[1]) : t(f.th, f.en)}${extra} (${k})`} mm={p[k]} unit={u} onChange={(v) => setP(k, v)}
      error={msg(k, "error")} warn={msg(k, "warning")} focus={focusField === k} disabled={readOnly} />;
  };
  const group = (g: FieldGroup) => (F[g] ?? []).map(field);
  const chk = "h-4 w-4 accent-indigo-600";
  const toggle = (label: string, on: boolean, set: (v: boolean) => void, disabled = false) => (
    <label className="flex items-center gap-2 px-1 text-xs"><input type="checkbox" className={chk} disabled={readOnly || disabled} checked={on} onChange={(e) => set(e.target.checked)} /> {label}</label>
  );
  const ds = drawerSize(p);
  const L = (v: number) => toDisplay(v, u);
  const ul = u === "mm" ? t("มม.", "mm") : t("ซม.", "cm");
  const inner = gridInner(p);

  return (
    <div className="text-sm">
      <Section title={t("แบบกล่อง", "Box style")} icon="i:package">
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
          <span className="font-medium">{t(meta.th, meta.en)}</span>
          {meta.fefco && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600" title={t("รหัสแบบกล่องมาตรฐานที่ใกล้เคียง (ไว้คุยกับโรงงาน)", "Closest standard box style code (for talking to the factory)")}>{meta.fefco}</span>}
        </div>
        <div className="text-[11px] text-slate-500">{t(meta.hintTh, meta.hintEn)}</div>
        <div className="flex items-center gap-2 pt-1 text-xs">
          <span className="text-slate-500">{t("แสดงหน่วย", "Show in")}</span>
          {(["mm", "cm"] as const).map((x) => (
            <button key={x} type="button" onClick={() => onChange((d) => ({ ...d, displayUnit: x }))}
              className={`rounded-md border px-2 py-0.5 ${u === x ? "border-indigo-400 bg-indigo-50 text-indigo-700" : "border-slate-200"}`}>{x === "mm" ? t("มม.", "mm") : t("ซม.", "cm")}</button>
          ))}
        </div>
      </Section>

      <Section title={t("ขนาด (กึ่งกลางรอยพับ)", "Size (crease-center)")} icon="i:ruler-measure">{group("size")}</Section>

      <Section title={t("วัสดุ", "Material")} icon="i:stack-2">
        <label className="grid grid-cols-[1fr_140px] items-center gap-2 px-1 text-xs">
          <span className="text-slate-600">{t("ชื่อวัสดุ", "Material name")}</span>
          <input disabled={readOnly} value={doc.material} onChange={(e) => onChange((d) => ({ ...d, material: e.target.value }))} className="h-8 rounded-md border border-slate-200 px-2 text-sm focus:border-indigo-400 focus:outline-none" />
        </label>
        {group("material")}
      </Section>

      {id === "lid-box" && <Section title={t("ฝาครอบ", "Lid")} icon="i:packages">{group("lid")}</Section>}
      {id === "grid-tray" && <Section title={t("ฝาครอบ", "Lid")} icon="i:packages">
        {toggle(t("มีฝาครอบ", "With lid"), o.lid, (v) => setO({ lid: v }))}
        {o.lid && group("lid")}
      </Section>}

      {id === "drawer-box" && <Section title={t("ลิ้นชัก", "Drawer")} icon="i:archive">
        {group("drawer")}
        <div className="px-1 text-[11px] text-slate-500">{t(`ลิ้นชัก ${L(ds.W)} × ${L(ds.D)} × ${L(ds.H)} ${ul} (คำนวณจากปลอก · เผื่อด้านละ ${L(p.slideClear)})`, `Drawer ${L(ds.W)} × ${L(ds.D)} × ${L(ds.H)} ${ul} (from the sleeve, ${L(p.slideClear)} per side)`)}</div>
      </Section>}

      {(id === "lid-box" || id === "drawer-box") && <Section title={t("หน้าต่าง", "Window")} icon="i:photo">
        {toggle(t("เจาะหน้าต่างผนังหน้า", "Cut a front window"), o.window, (v) => setO({ window: v }))}
        {toggle(t("แผ่นใสเป็นชิ้นแยกในรายการ", "Clear film as a separate part"), o.window && o.film, (v) => setO({ film: v }), !o.window)}
        {o.window && (F.window ?? []).filter((k) => k !== "filmOverlap" || o.film).map(field)}
      </Section>}

      {id === "drawer-box" && <Section title={t("หูดึงสายผ้า", "Strap pull")} icon="i:hand-finger">
        {toggle(t("เจาะ 2 รูร้อยสายผ้า", "Cut 2 strap slots"), o.pullHoles, (v) => setO({ pullHoles: v }))}
        {o.pullHoles && <>{group("pull")}<div className="px-1 text-[11px] text-slate-500">{t("รูอยู่กลางผนังหน้า ในช่วงขอบล่างหน้าต่าง", "Slots sit centered in the bottom margin of the window")}</div></>}
      </Section>}

      {id === "grid-tray" && <Section title={t("ช่องตาราง", "Grid cells")} icon="i:layout-grid">
        <CellEditor title={t("แนวกว้าง (ซ้าย→ขวา)", "Across (left→right)")} inner={inner.W} centers={o.gridX} dt={p.dividerT} unit={u} readOnly={readOnly}
          error={msg("gridX", "error") ?? msg("gridX", "warning")} onChange={(v) => setO({ gridX: v })} idp="gx" />
        <CellEditor title={t("แนวลึก (หน้า→หลัง)", "Deep (front→back)")} inner={inner.D} centers={o.gridZ} dt={p.dividerT} unit={u} readOnly={readOnly}
          error={msg("gridZ", "error")} onChange={(v) => setO({ gridZ: v })} idp="gz" />
        <div className="px-1 text-[11px] text-slate-500">{t("ลากแผ่นกั้นในแท็บ “ผังช่อง” ได้ด้วย", "You can also drag dividers in the “Grid plan” tab")}</div>
        {group("grid")}
      </Section>}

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
