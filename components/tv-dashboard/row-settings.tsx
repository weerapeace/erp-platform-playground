"use client";
/**
 * 📺 แผงตั้งค่าแถวรายการ + กระดานพลิก + ปฏิทิน (ของกลางของหน้าจัดจอ /admin/tv/editor → คลิกกล่อง)
 *   ใช้กับกล่อง "ตาราง / รายการ" และกล่อง "ปฏิทิน" มุมมองรายการ — ตั้งที่เดียว ใช้ทั้งสองแบบ
 *   ช่องในแถว: ติ๊กเลือก · ลากเรียง (SortableList) · กดชื่อช่อง = กางตั้งค่าละเอียด · คืนค่าเริ่มรายช่อง (ย้อนได้)
 *   ชุดหน้าตาแถว (บันทึก/ใช้/เปลี่ยนชื่อ/อัปเดต/ลบ) + สีประเภทงาน → เก็บในค่าตั้งทีวี (audit · ย้อนได้ ผ่านตัวบันทึกของหน้าจัดจอ)
 *   ค่าแบบ/ป้าย: lib/tv-rows · ภาพบนจอ: screen.tsx RowLine / FlipBoard / CalendarBody
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ColorInput } from "@/components/color-picker";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { TV_ROW_FIELDS, TV_ROW_FIELD_EN, type TvRowField, type TvRowPreset, type TvWidget } from "@/lib/tv-dashboard";
import {
  TV_CAL_ANIMS, TV_CAL_LOOKS, TV_CAL_SPEEDS, TV_DUE_STYLES, TV_FLIP_SEC_DEFAULT, TV_FLIP_STYLES, TV_IMG_SHAPES, TV_JOB_STYLES, TV_LIST_ANIMS, TV_OWNER_STYLES,
  TV_POS, TV_PROG_STYLES, TV_SIZES, TV_STATUS_STYLES, jobColorOf, patchRowFmt,
  type TvCalAnim, type TvCalLook, type TvListAnim, type TvFlipStyle, type TvRowFmt, type TvRowFmtKey,
} from "@/lib/tv-rows";

type Opt3 = [string, string, string];
const inputCls = "w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm";

/** ปุ่มเลือก 1 ตัว (ของกลาง ScrollTabs) · ป้าย 2 ภาษา */
function Pick({ label, list, value, onPick }: { label: string; list: Opt3[]; value: string; onPick: (k: string) => void }) {
  const t = useT();
  return (
    <div className="space-y-1">
      <span className="text-[11px] font-medium text-slate-500">{label}</span>
      <ScrollTabs items={list.map(([k, th, en]) => ({ key: k, label: t(th, en) }))} activeKey={value} onChange={onPick} />
    </div>
  );
}

export type RowKit = {
  jobColors?: Record<string, string>;
  presets?: TvRowPreset[];
  /** บันทึกค่าตั้งทีวีบางส่วน (สี/ชุดหน้าตา) — ตัวเรียก audit + แจ้งผลพร้อมปุ่มย้อนกลับ */
  saveSettings: (patch: { jobColors?: Record<string, string>; rowPresets?: TvRowPreset[] }, msg: string) => Promise<boolean>;
  /** ประเภทงานที่เจอในข้อมูลจอนี้ (ใช้ตั้งสี) */
  jobTypes: { key: string; label: string }[];
};

const FMT_OF: Partial<Record<TvRowField, TvRowFmtKey>> = { image: "image", title: "title", jobType: "jobType", status: "status", progress: "progress", due: "due", owner: "owner", code: "code" };

/** ช่องในแถว: ติ๊ก · ลากเรียง · กางตั้งค่าละเอียดรายช่อง · ชุดหน้าตาแถว */
export function RowFieldsEditor({ w, base, onPatch, kit }: {
  w: Pick<TvWidget, "cols" | "rowFmt">;
  /** ช่องตั้งต้นเมื่อกล่องยังไม่เคยเลือก (กล่องรายการเก่า = แบบเดิม · ปฏิทินแบบรายการ = รูป + ชื่อ) */
  base: TvRowField[];
  onPatch: (p: Partial<Pick<TvWidget, "cols" | "rowFmt">>) => void;
  kit: RowKit;
}) {
  const t = useT();
  const toast = useToast();
  const cur = w.cols ?? base;
  const fmt = w.rowFmt;
  const rest = TV_ROW_FIELDS.map(([k]) => k).filter((k) => !cur.includes(k));
  const [open, setOpen] = useState<TvRowField | null>(null);
  const label = (k: TvRowField) => t(TV_ROW_FIELDS.find(([x]) => x === k)?.[1] ?? k, TV_ROW_FIELD_EN[k]);
  const { rowProps, handleProps, rowCls } = useDragReorder((from, to) => onPatch({ cols: moveItem(cur, from, to) }));
  const setFmt = (key: TvRowFmtKey, p: Record<string, unknown> | null) => onPatch({ rowFmt: patchRowFmt(fmt, key, p) });
  const resetField = (key: TvRowFmtKey, name: string) => {
    const before = fmt;
    setFmt(key, null);
    toast.undo(t(`คืนค่าเริ่ม "${name}" แล้ว`, `Reset "${name}" to default`), () => onPatch({ rowFmt: before }));
  };
  const toggle = (k: TvRowField, on: boolean) => {
    const next = on ? [...cur, k] : cur.filter((x) => x !== k);
    onPatch({ cols: next.length ? next : ["title"] });
  };

  // ── ชุดหน้าตาแถว ──
  const presets = kit.presets ?? [];
  const apply = (id: string) => {
    const p = presets.find((x) => x.id === id);
    if (!p) return;
    const before = { cols: w.cols, rowFmt: w.rowFmt };
    onPatch({ cols: p.cols, rowFmt: p.fmt });
    toast.undo(t(`ใช้ชุด "${p.name}" แล้ว`, `Applied "${p.name}"`), () => onPatch(before));
  };
  const saveNew = async () => {
    const name = (await askText({ title: t("ตั้งชื่อชุดหน้าตาแถว", "Name this row style"), placeholder: t("เช่น งาน WIP รูปใหญ่", "e.g. WIP big images"), required: true }))?.trim();
    if (!name) return;
    const id = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    await kit.saveSettings({ rowPresets: [...presets, { id, name: name.slice(0, 60), cols: cur, ...(fmt ? { fmt } : {}) }] }, t(`บันทึกชุด "${name}" แล้ว`, `Saved "${name}"`));
  };
  const rename = async (p: TvRowPreset) => {
    const name = (await askText({ title: t("เปลี่ยนชื่อชุด", "Rename style"), initial: p.name, required: true }))?.trim();
    if (!name || name === p.name) return;
    await kit.saveSettings({ rowPresets: presets.map((x) => (x.id === p.id ? { ...x, name: name.slice(0, 60) } : x)) }, t("เปลี่ยนชื่อแล้ว", "Renamed"));
  };
  const overwrite = async (p: TvRowPreset) => {
    if (!(await askConfirm({ title: t(`อัปเดตชุด "${p.name}" ด้วยหน้าตาของกล่องนี้?`, `Update "${p.name}" with this box's style?`), message: t("กล่องอื่นที่เคยกดใช้ชุดนี้จะไม่เปลี่ยนตาม (ต้องกดใช้ใหม่)", "Boxes that applied it earlier keep their copy until re-applied") }))) return;
    await kit.saveSettings({ rowPresets: presets.map((x) => (x.id === p.id ? { id: x.id, name: x.name, cols: cur, ...(fmt ? { fmt } : {}) } : x)) }, t(`อัปเดตชุด "${p.name}" แล้ว`, `Updated "${p.name}"`));
  };
  const remove = async (p: TvRowPreset) => {
    await kit.saveSettings({ rowPresets: presets.filter((x) => x.id !== p.id) }, t(`ลบชุด "${p.name}" แล้ว`, `Deleted "${p.name}"`));
  };
  const [manage, setManage] = useState(false);

  const row = (k: TvRowField, i: number | null) => {
    const on = i != null;
    const fk = FMT_OF[k];
    const has = !!(fk && fmt?.[fk]);
    const isOpen = open === k && on && !!fk;
    return (
      <div key={k} {...(on ? rowProps(i) : {})} className={`${on ? rowCls(i) : ""} border-b border-slate-100 last:border-b-0`}>
        <div className={`flex items-center gap-2 px-2 py-1 text-sm ${on ? "" : "text-slate-400"}`}>
          {on ? <DragHandle {...handleProps(i)} title={t("ลากเพื่อเรียง", "Drag to reorder")} /> : <span className="w-4" />}
          <input type="checkbox" checked={on} onChange={(e) => toggle(k, e.target.checked)} aria-label={label(k)} />
          <button type="button" disabled={!on || !fk} onClick={() => setOpen(isOpen ? null : k)} className="flex min-w-0 flex-1 items-center gap-1 text-left disabled:cursor-default">
            <span className="truncate">{label(k)}</span>
            {has && <span className="rounded bg-blue-50 px-1.5 text-[10px] text-blue-700">{t("ตั้งแล้ว", "Custom")}</span>}
            {on && fk && <Icon value={isOpen ? "i:chevron-up" : "i:chevron-down"} size={14} className="ml-auto text-slate-400" />}
          </button>
        </div>
        {isOpen && fk && (
          <div className="space-y-2 bg-slate-50 px-3 py-2">
            <FieldDetail k={fk} fmt={fmt} set={(p) => setFmt(fk, p)} kit={kit} />
            {has && <button type="button" onClick={() => resetField(fk, label(k))} className="text-[11px] text-blue-600 underline">{t("คืนค่าเริ่มช่องนี้", "Reset this field")}</button>}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <select className={inputCls} value="" onChange={(e) => e.target.value && apply(e.target.value)} aria-label={t("ใช้ชุดหน้าตาที่บันทึกไว้", "Apply a saved style")}>
          <option value="">{presets.length ? t(`ใช้ชุดที่บันทึกไว้… (${presets.length})`, `Apply saved style… (${presets.length})`) : t("ยังไม่มีชุดที่บันทึกไว้", "No saved styles yet")}</option>
          {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button type="button" onClick={() => void saveNew()} className="h-8 shrink-0 rounded-lg border border-slate-300 px-2 text-xs">{t("+ บันทึกเป็นชุด", "+ Save as style")}</button>
        {presets.length > 0 && <button type="button" onClick={() => setManage(!manage)} aria-label={t("จัดการชุด", "Manage styles")} className="h-8 w-8 shrink-0 rounded-lg border border-slate-300"><Icon value="i:settings" size={14} /></button>}
      </div>
      {manage && presets.length > 0 && (
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
          {presets.map((p) => (
            <div key={p.id} className="flex items-center gap-1 px-2 py-1">
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <button type="button" onClick={() => void rename(p)} className="rounded px-1.5 text-xs text-slate-600 hover:bg-slate-100">{t("เปลี่ยนชื่อ", "Rename")}</button>
              <button type="button" onClick={() => void overwrite(p)} className="rounded px-1.5 text-xs text-slate-600 hover:bg-slate-100">{t("อัปเดต", "Update")}</button>
              <button type="button" onClick={() => void remove(p)} className="rounded px-1.5 text-xs text-red-600 hover:bg-red-50">{t("ลบ", "Delete")}</button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center text-xs font-medium text-slate-600">
        {t("ช่องที่โชว์ในแต่ละแถว (ลากเรียงซ้าย → ขวา · กดชื่อเพื่อตั้งละเอียด)", "Fields in each row (drag left → right · click a name for details)")}
        {(w.cols || w.rowFmt) && (
          <button type="button" onClick={() => { const before = { cols: w.cols, rowFmt: w.rowFmt }; onPatch({ cols: undefined, rowFmt: undefined }); toast.undo(t("คืนค่าเริ่มทั้งแถวแล้ว", "Reset the whole row"), () => onPatch(before)); }}
            className="ml-auto shrink-0 text-[11px] font-normal text-blue-600 underline">{t("คืนค่าเริ่มทั้งหมด", "Reset all")}</button>
        )}
      </div>
      <div className="rounded-lg border border-slate-200">
        {cur.map((k, i) => row(k, i))}
        {rest.map((k) => row(k, null))}
      </div>
      <span className="block text-[11px] text-slate-400">{t("ช่องที่ไม่มีข้อมูลในแถวนั้นจะไม่โชว์เอง · ประเภทงานมีเฉพาะงาน WIP", "Empty fields hide themselves · Job type exists on WIP tasks only")}</span>
    </div>
  );
}

/** ตั้งค่าละเอียดของ 1 ช่อง */
function FieldDetail({ k, fmt, set, kit }: { k: TvRowFmtKey; fmt?: TvRowFmt; set: (p: Record<string, unknown>) => void; kit: RowKit }) {
  const t = useT();
  const SZ = TV_SIZES as Opt3[];
  switch (k) {
    case "image": return <>
      <Pick label={t("ขนาดรูป", "Image size")} list={SZ} value={fmt?.image?.size ?? "m"} onPick={(v) => set({ size: v })} />
      <Pick label={t("ทรง", "Shape")} list={TV_IMG_SHAPES as Opt3[]} value={fmt?.image?.shape ?? "rounded"} onPick={(v) => set({ shape: v })} />
    </>;
    case "title": return <>
      <Pick label={t("ขนาด", "Size")} list={SZ} value={fmt?.title?.size ?? "m"} onPick={(v) => set({ size: v })} />
      <Pick label={t("จำนวนบรรทัด", "Lines")} list={[["1", "1 บรรทัด", "1 line"], ["2", "2 บรรทัด", "2 lines"]]} value={String(fmt?.title?.lines ?? 1)} onPick={(v) => set({ lines: v === "2" ? 2 : undefined })} />
      <Pick label={t("น้ำหนัก", "Weight")} list={[["n", "ปกติ", "Normal"], ["b", "ตัวหนา", "Bold"]]} value={fmt?.title?.bold ? "b" : "n"} onPick={(v) => set({ bold: v === "b" ? true : undefined })} />
      <ColorRow label={t("สีตัวหนังสือ", "Text colour")} value={fmt?.title?.color} onChange={(c) => set({ color: c })} />
    </>;
    case "jobType": return <>
      <Pick label={t("แบบ", "Style")} list={TV_JOB_STYLES as Opt3[]} value={fmt?.jobType?.style ?? "chip"} onPick={(v) => set({ style: v })} />
      <Pick label={t("ขนาด", "Size")} list={SZ} value={fmt?.jobType?.size ?? "m"} onPick={(v) => set({ size: v })} />
      <Pick label={t("ตำแหน่ง", "Position")} list={[["", "ตามลำดับที่ลาก", "Drag order"], ...(TV_POS as Opt3[])]} value={fmt?.jobType?.pos ?? ""} onPick={(v) => set({ pos: v || undefined })} />
      <JobColors kit={kit} />
    </>;
    case "status": return <>
      <Pick label={t("แบบ", "Style")} list={TV_STATUS_STYLES as Opt3[]} value={fmt?.status?.style ?? "pill"} onPick={(v) => set({ style: v })} />
      <Pick label={t("ขนาด", "Size")} list={SZ} value={fmt?.status?.size ?? "m"} onPick={(v) => set({ size: v })} />
      <Pick label={t("ตำแหน่ง", "Position")} list={[["", "ตามลำดับที่ลาก", "Drag order"], ...(TV_POS.filter(([p]) => p !== "before") as Opt3[])]} value={fmt?.status?.pos ?? ""} onPick={(v) => set({ pos: v || undefined })} />
    </>;
    case "progress": {
      const st = fmt?.progress?.style ?? "line";
      return <>
        <Pick label={t("แบบ", "Style")} list={TV_PROG_STYLES as Opt3[]} value={st} onPick={(v) => set({ style: v })} />
        {st !== "pct" && (
          <label className="flex items-center gap-2 text-xs text-slate-600">{t("ความหนา", "Thickness")}
            <input type="range" min={2} max={16} value={fmt?.progress?.thick ?? (st === "bar" ? 10 : 5)} onChange={(e) => set({ thick: Number(e.target.value) })} className="min-w-0 flex-1" />
            <span className="w-8 text-right tabular-nums">{fmt?.progress?.thick ?? (st === "bar" ? 10 : 5)}</span>
          </label>
        )}
        {st !== "pct" && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={fmt?.progress?.showPct ?? (st === "bar" || st === "ring")} onChange={(e) => set({ showPct: e.target.checked })} />{t("โชว์ตัวเลข %", "Show % number")}</label>}
        <ColorRow label={t("สี", "Colour")} value={fmt?.progress?.color} onChange={(c) => set({ color: c })} />
      </>;
    }
    case "due": return <>
      <Pick label={t("แบบ", "Style")} list={TV_DUE_STYLES as Opt3[]} value={fmt?.due?.style ?? "rel"} onPick={(v) => set({ style: v })} />
      <Pick label={t("ขนาด", "Size")} list={SZ} value={fmt?.due?.size ?? "m"} onPick={(v) => set({ size: v })} />
    </>;
    case "owner": return <Pick label={t("แบบ", "Style")} list={TV_OWNER_STYLES as Opt3[]} value={fmt?.owner?.style ?? "name"} onPick={(v) => set({ style: v })} />;
    case "code": return <Pick label={t("ขนาด", "Size")} list={SZ} value={fmt?.code?.size ?? "m"} onPick={(v) => set({ size: v })} />;
  }
}

function ColorRow({ label, value, onChange }: { label: string; value?: string; onChange: (c: string | undefined) => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2 text-xs text-slate-600">
      <span className="w-24 shrink-0">{label}</span>
      <ColorInput value={value ?? "#2563eb"} onChange={(v) => onChange(v)} />
      {value && <button type="button" onClick={() => onChange(undefined)} className="text-[11px] text-slate-500 underline">{t("ตามธีม", "Theme")}</button>}
    </div>
  );
}

/** สีประเภทงาน — ตั้งครั้งเดียว ใช้ทุกจอ (บันทึกในค่าตั้งทีวี · ย้อนได้) */
function JobColors({ kit }: { kit: RowKit }) {
  const t = useT();
  const saved = kit.jobColors ?? {};
  const [draft, setDraft] = useState<Record<string, string>>(saved);
  const keys = [...new Map([...kit.jobTypes, ...Object.keys(saved).filter((k) => !kit.jobTypes.some((j) => j.key === k)).map((k) => ({ key: k, label: k }))].map((j) => [j.key, j])).values()];
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  if (!keys.length) return <p className="text-[11px] text-slate-400">{t("ยังไม่เจอประเภทงานในข้อมูลจอนี้ (มีเฉพาะจอ งาน WIP)", "No job types on this screen yet (WIP screen only)")}</p>;
  return (
    <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-2">
      <div className="text-[11px] font-medium text-slate-500">{t("สีประเภทงาน (ใช้ทุกจอ)", "Job type colours (all screens)")}</div>
      {keys.map((j) => (
        <div key={j.key} className="flex items-center gap-2 text-xs">
          <span className="min-w-0 flex-1 truncate">{j.label}</span>
          <ColorInput value={draft[j.key] ?? jobColorOf(j.key, saved)} allowText={false} onChange={(v) => setDraft({ ...draft, [j.key]: v })} />
          {draft[j.key] && <button type="button" onClick={() => { const n = { ...draft }; delete n[j.key]; setDraft(n); }} className="text-[11px] text-slate-500 underline">{t("ตั้งต้น", "Default")}</button>}
        </div>
      ))}
      {dirty && (
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={() => setDraft(saved)} className="h-7 flex-1 rounded border border-slate-300 text-xs">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void kit.saveSettings({ jobColors: draft }, t("บันทึกสีประเภทงานแล้ว (ทีวีเปลี่ยนภายใน 1 นาที)", "Job colours saved (TVs update within 1 min)"))} className="h-7 flex-1 rounded bg-blue-600 text-xs font-semibold text-white">{t("บันทึกสี", "Save colours")}</button>
        </div>
      )}
    </div>
  );
}

/** แอนิเมชันรายการ + กระดานพลิกแบบสนามบิน (กล่องรายการ · ปฏิทินแบบรายการ) */
export function FlipSettings({ w, onPatch, calendar }: { w: TvWidget; onPatch: (p: Partial<TvWidget>) => void; calendar?: boolean }) {
  const t = useT();
  const val = w.listAnim ?? (calendar ? "flip" : "");
  const flip = val === "flip";
  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <span className="text-xs font-medium text-slate-600">{calendar ? t("แอนิเมชันมุมมองรายการ", "List view animation") : t("แอนิเมชันรายการ", "List animation")}</span>
        <select className={inputCls} value={val} onChange={(e) => onPatch({ listAnim: (e.target.value || undefined) as TvListAnim | undefined })}>
          {!calendar && <option value="">{t("แบบเดิม (เลื่อนวนตามสวิตช์ของจอ)", "Original (follows screen scroll switch)")}</option>}
          {TV_LIST_ANIMS.map(([k, th, en]) => <option key={k} value={k}>{t(th, en)}</option>)}
        </select>
      </div>
      {flip && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-2">
          <Pick label={t("แบบพลิก", "Flip style")} list={TV_FLIP_STYLES as Opt3[]} value={w.flipStyle ?? "row"} onPick={(v) => onPatch({ flipStyle: v === "row" ? undefined : (v as TvFlipStyle) })} />
          <label className="flex items-center gap-2 text-xs text-slate-600"><span className="w-24 shrink-0">{t("พลิกทุก", "Flip every")}</span>
            <select className={inputCls} value={w.flipSec ?? TV_FLIP_SEC_DEFAULT} onChange={(e) => onPatch({ flipSec: Number(e.target.value) === TV_FLIP_SEC_DEFAULT ? undefined : Number(e.target.value) })}>
              {[5, 8, 10, 15, 20, 30, 45, 60].map((s) => <option key={s} value={s}>{s} {t("วินาที", "s")}</option>)}
            </select></label>
          <label className="flex items-center gap-2 text-xs text-slate-600"><span className="w-24 shrink-0">{t("ชุดละ", "Rows per set")}</span>
            <select className={inputCls} value={w.flipRows ?? ""} onChange={(e) => onPatch({ flipRows: e.target.value ? Number(e.target.value) : undefined })}>
              <option value="">{t("เท่าที่พอดีกล่อง", "Fit the box")}</option>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} {t("แถว", "rows")}</option>)}
            </select></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.flipBoard} onChange={(e) => onPatch({ flipBoard: e.target.checked || undefined })} />{t("ธีมกระดานดำ ตัวหนังสือเหลือง", "Black board, yellow text")}</label>
          <span className="block text-[11px] text-slate-400">{t("งานเลยกำหนดติดบนสุดทุกชุด · มุมขวาบนโชว์ \"ชุด 1/3\" + แถบนับถอยหลัง", "Overdue rows stay on top of every set · top-right shows \"set 1/3\" + countdown")}</span>
        </div>
      )}
    </div>
  );
}

/** ปฏิทิน: แบบ · แอนิเมชันตาราง · ความเร็ว · วนเฉพาะวันใกล้ ๆ · หยุดตอนประกาศด่วน */
export function CalendarAnimSettings({ w, onPatch }: { w: TvWidget; onPatch: (p: Partial<TvWidget>) => void }) {
  const t = useT();
  const look = w.calLook ?? "grid";
  const anim = w.calAnim ?? "spot";
  return (
    <div className="space-y-2">
      <Pick label={t("หน้าตาปฏิทิน", "Calendar look")} list={TV_CAL_LOOKS as Opt3[]} value={look} onPick={(v) => onPatch({ calLook: v === "grid" ? undefined : (v as TvCalLook) })} />
      {look !== "list" && (
        <div className="space-y-1">
          <span className="text-xs font-medium text-slate-600">{t("แอนิเมชันตาราง", "Grid animation")}</span>
          <select className={inputCls} value={anim} onChange={(e) => onPatch({ calAnim: e.target.value as TvCalAnim })}>
            {TV_CAL_ANIMS.map(([k, th, en]) => <option key={k} value={k}>{t(th, en)}</option>)}
          </select>
        </div>
      )}
      {(look !== "list" && anim !== "none") && (
        <Pick label={t("เร็ว (วินาทีต่อวัน)", "Speed (seconds per day)")} list={TV_CAL_SPEEDS.map((s): Opt3 => [String(s), `${s} วิ`, `${s} s`])} value={String(w.calSpeed ?? 3)} onPick={(v) => onPatch({ calSpeed: v === "3" ? undefined : (Number(v) as 5 | 8) })} />
      )}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.calNear} onChange={(e) => onPatch({ calNear: e.target.checked || undefined })} />{t("วนเฉพาะวันนี้ + 7 วันข้างหน้า + วันที่เลยกำหนด", "Only today + next 7 days + overdue days")}</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={w.calHold !== false} onChange={(e) => onPatch({ calHold: e.target.checked ? undefined : false })} />{t("หยุดแอนิเมชันตอนมีประกาศด่วนขึ้นจอ", "Pause while an urgent announcement shows")}</label>
      <span className="block text-[11px] text-slate-400">{t("กด ▶ ดูแอนิเมชัน ด้านบนเพื่อดูผล", "Press ▶ play animation above to preview")}</span>
    </div>
  );
}
