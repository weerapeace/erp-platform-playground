"use client";

// แผงเล็กของปุ่ม "ไฟล์" บนกระดาน flowchart (ใช้ภายใน components/flowchart-board · เจ้าของสั่ง 2026-12-29 ไม่เอาป๊อปใหญ่)
//   กดประเภท = วางเลย (lib/file-kinds) · ประเภทที่มีประเภทย่อย = ติ๊กก่อนว่ากล่องนี้มีอะไรบ้าง · เปิดจากปุ่มบนแถบ · คลิกขวาที่ว่าง (วางตรงจุดนั้น) · ดับเบิลคลิก/คลิกขวากล่องไฟล์ (เปลี่ยน/ตั้งชื่อ)
//   "เลือกตามนามสกุล" = ป๊อปเดิม (FileTypePickerModal) · ตั้งค่า = เพิ่ม แก้ ลบ (ถังขยะ) เรียงลำดับ ที่เก็บประจำ — มีผลทุกกระดาน

import { PROGRAM_ICON } from "@/lib/flow-programs";
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPInput, ERPSelect } from "@/components/form";
import { FileTypeIcon, FileTypePickerModal } from "@/components/file-type-icon";
import { ExtPickField } from "@/components/file-type-icon/ext-picker";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { useT } from "@/components/i18n";
import { SaveButton } from "@/components/save-button";
import { Popover } from "@/components/popover";
import { DragHandle, useDragReorder } from "@/components/sortable-list";
import { FALLBACK_ACTION_ICON, KIND_SETS, type KindSetName } from "@/lib/action-kinds";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { cleanExtList, suggestFileLabel } from "@/lib/file-types";
import { FILE_KIND_EXTS_MAX, FILE_KIND_NAME_MAX, FILE_KINDS_MAX, FALLBACK_KIND_ICON, fileKindName, fileKindProblems, followsKindName, newFileKindKey, type FileKind, type FileSub } from "@/lib/file-kinds";
import { FILE_SUBS_MAX, FLOW_KIND_META, type FlowNodeData } from "@/lib/flowchart";
import { STORAGE_PLACES, storagePlaceOf } from "@/lib/storage-places";
import { reloadFileKinds, saveFileKinds, useFileKinds } from "./use-file-kinds";

export type FileKindAnchor = () => { left: number; right: number; top: number; bottom: number };
const LINK_KEY = "flowchart-file-autolink";
const EXTS_KEY = "flowchart-file-show-exts";
const SUB_EXTS_KEY = "flowchart-file-sub-exts";
const W = 316;

export function FileKindPicker({ anchor, editing, counts, onClose, onPickExts, onPickKind, onShowExts, onFind }: {
  /** กรอบที่แผงเกาะ (ปุ่ม · กล่อง · จุดคลิกขวา) */
  anchor: FileKindAnchor;
  /** กล่องที่กำลังแก้ · null = วางกล่องใหม่ */
  editing: FlowNodeData | null;
  /** จำนวนกล่องของแต่ละประเภทบนกระดานนี้ */
  counts: Record<string, number>;
  onClose: () => void;
  onPickExts: (exts: string[], label: string) => void;
  /** ownLabel "" = ใช้ชื่อประเภท · link = ลากเส้นไปที่เก็บประจำ */
  onPickKind: (kind: FileKind, ownLabel: string, link: boolean, showExts: boolean, subKeys: string[]) => void;
  /** สลับโชว์นามสกุลของกล่องที่กำลังแก้ (มีผลทันที) */
  onShowExts: (on: boolean) => void;
  onFind: (key: string) => void;
}) {
  const t = useT();
  const { set, canEdit, error, loading } = useFileKinds(true);
  useEffect(() => { void reloadFileKinds(); }, []);   // เปิดแผง = เอาชุดล่าสุด (มีคนอื่นแก้)
  const [view, setView] = useState<"kind" | "ext" | "setup">("kind");
  const [q, setQ] = useState("");
  const [link, setLink] = useState(() => { try { return localStorage.getItem(LINK_KEY) !== "0"; } catch { return true; } });
  const toggleLink = (on: boolean) => { setLink(on); try { localStorage.setItem(LINK_KEY, on ? "1" : "0"); } catch { /* จำไม่ได้ก็ไม่เป็นไร */ } };
  // แก้กล่องเดิม = ตามกล่องนั้น · วางใหม่ = จำที่เลือกครั้งก่อน (ค่าเริ่ม = ซ่อน)
  const [exts, setExts] = useState(() => { if (editing?.fileKind) return !!editing.showExts; try { return localStorage.getItem(EXTS_KEY) === "1"; } catch { return false; } });
  const toggleExts = (on: boolean) => {
    setExts(on);
    if (editing?.fileKind) onShowExts(on);
    else try { localStorage.setItem(EXTS_KEY, on ? "1" : "0"); } catch { /* จำไม่ได้ก็ไม่เป็นไร */ }
  };
  // ชื่อที่คนตั้งเอง — ชื่อที่ระบบใส่ให้ (ชื่อประเภท · "ไฟล์" · ชื่อเดาจากนามสกุล) ไม่นับ
  const [own, setOwn] = useState(() => {
    if (!editing || followsKindName(editing)) return "";
    const auto = [FLOW_KIND_META.file.th, FLOW_KIND_META.file.en, suggestFileLabel(editing.exts ?? [], (th) => th), suggestFileLabel(editing.exts ?? [], (_, en) => en)];
    return auto.includes(editing.label) ? "" : editing.label;
  });

  const kinds = useMemo(() => (set?.kinds ?? []).filter((k) => !k.hidden || k.key === editing?.fileKind), [set, editing?.fileKind]);
  const current = kinds.find((k) => k.key === editing?.fileKind) ?? null;
  const qq = q.trim().toLowerCase();
  const shown = kinds.filter((k) => !qq || k.name.toLowerCase().includes(qq) || k.name_en.toLowerCase().includes(qq) || k.exts.some((e) => e.includes(qq)));
  // ── ประเภทย่อย: กดประเภท → ติ๊กว่ากล่องนี้มีอะไรบ้าง (วางใหม่ = ติ๊กให้ครบ · แก้กล่องเดิม = ตามที่กล่องมี) ──
  const had = useMemo(() => (editing?.subs ?? []).map((s) => s.key), [editing?.subs]);
  const [openKey, setOpenKey] = useState<string | null>(editing?.fileKind ?? null);
  const [ticks, setTicks] = useState<string[]>(had);
  // นามสกุลในแถวย่อยโชว์เป็นค่าเริ่มต้น (มีที่พอ) — จำแยกจากกล่องแบบไม่มีรายการย่อย
  const [subExts, setSubExts] = useState(() => { if (had.length) return !!editing?.showExts; try { return localStorage.getItem(SUB_EXTS_KEY) !== "0"; } catch { return true; } });
  const toggleSubExts = (on: boolean) => { setSubExts(on); if (had.length) onShowExts(on); else try { localStorage.setItem(SUB_EXTS_KEY, on ? "1" : "0"); } catch { /* จำไม่ได้ก็ไม่เป็นไร */ } };
  const subsOf = (k: FileKind) => k.subs.filter((s) => !s.hidden || (k.key === editing?.fileKind && had.includes(s.key)));
  const open = kinds.find((k) => k.key === openKey && subsOf(k).length) ?? null;
  const commit = (k: FileKind, keys: string[]) => onPickKind(k, own, link && (keys.length > 0 || (!!k.place && k.key !== editing?.fileKind)), keys.length ? subExts : exts, keys);
  const pick = (k: FileKind) => {
    if (!subsOf(k).length) { commit(k, []); return; }
    setTicks(k.key === editing?.fileKind ? had : subsOf(k).map((s) => s.key));
    setOpenKey(k.key);
  };

  if (view === "ext") return (
    <FileTypePickerModal open onClose={onClose} onDone={onPickExts}
      initial={editing ? { exts: editing.fileKind ? [] : editing.exts, label: editing.fileKind ? own : editing.label } : undefined}
      confirmText={editing ? t("ใช้ประเภทนี้", "Apply") : undefined} />
  );
  if (view === "setup" && set) return <FileKindSettings kinds={set.kinds} openKey={openKey} onBack={() => setView("kind")} onClose={onClose} />;

  return (
    <Popover at={anchor} width={W} onClose={onClose} panelClassName="p-2">
      {() => (
        <div style={{ width: W - 18 }} role="dialog" aria-label={t("เลือกประเภทไฟล์", "Choose a file kind")}>
          {!set ? (error && !loading ? <ErrorState title={error} onRetry={() => void reloadFileKinds()} /> : <LoadingState className="py-8 text-sm" />) : open ? (
            <form onSubmit={(e) => { e.preventDefault(); commit(open, ticks); }}>
              <div className="mb-1.5 flex items-center gap-1.5">
                <button type="button" onClick={() => setOpenKey(null)} title={t("เลือกประเภทอื่น", "Choose another kind")} aria-label={t("เลือกประเภทอื่น", "Choose another kind")} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"><Icon value="i:chevron-left" /></button>
                <Icon value={open.icon} size={24} />
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-slate-800">{fileKindName(open, t)}</span>
                <button type="button" onClick={() => setTicks(ticks.length ? [] : subsOf(open).map((s) => s.key))} className="shrink-0 rounded-md px-1.5 py-1 text-[11.5px] text-violet-700 hover:bg-violet-50">{ticks.length ? t("ไม่เลือกเลย", "Clear all") : t("เลือกทั้งหมด", "Select all")}</button>
              </div>
              <ERPInput value={own} onChange={(e) => setOwn(e.target.value)} aria-label={t("ชื่อกล่อง", "Box name")} placeholder={t("ชื่อใต้ประเภท เช่น KCPB018 (ไม่ใส่ก็ได้)", "Name, e.g. KCPB018 (optional)")} />
              <div className="mt-1.5 max-h-60 overflow-y-auto">
                {subsOf(open).map((s) => {
                  const p = storagePlaceOf(s.place || open.place);
                  return (
                    <label key={s.key} className="flex min-h-[34px] cursor-pointer items-center gap-2 rounded-md px-1.5 text-[12.5px] text-slate-700 hover:bg-slate-50">
                      <input type="checkbox" checked={ticks.includes(s.key)} onChange={(e) => setTicks((v) => (e.target.checked ? [...v, s.key] : v.filter((x) => x !== s.key)))} />
                      <span className="min-w-0 flex-1 truncate">{fileKindName(s, t)}</span>
                      <span className="flex shrink-0 gap-0.5">{s.exts.slice(0, 3).map((e) => <FileTypeIcon key={e} ext={e} size={16} title={e.toUpperCase()} />)}</span>
                      {p && <span className="max-w-[80px] shrink-0 truncate text-[11px] text-slate-500">→ {t(p.th, p.en).split(" / ")[0]}</span>}
                    </label>
                  );
                })}
              </div>
              {ticks.length > 0 && (
                <div className="mt-1.5 space-y-1.5 border-t border-slate-100 px-1 pt-2 text-[12px] text-slate-600">
                  <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={subExts} onChange={(e) => toggleSubExts(e.target.checked)} />{t("โชว์นามสกุลไฟล์ในแต่ละแถว", "Show file types on each row")}</label>
                  {subsOf(open).some((s) => s.place || open.place)
                    ? <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={link} onChange={(e) => toggleLink(e.target.checked)} />{t("ลากเส้นจากแต่ละแถวไปที่เก็บให้เลย", "Draw a line from each row to its storage")}</label>
                    : canEdit && <p className="text-[11.5px] text-slate-500">{t("ยังไม่ได้ตั้งที่เก็บ — ตั้งแล้วระบบลากเส้นให้เอง", "No storage set yet. Set it and lines are drawn for you.")}</p>}
                </div>
              )}
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                {canEdit ? <button type="button" onClick={() => setView("setup")} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[12px] text-slate-600 hover:bg-slate-100"><Icon value="i:settings" />{t("ตั้งค่า", "Settings")}</button> : <span />}
                <button type="submit" className="h-9 rounded-lg bg-violet-600 px-4 text-sm text-white hover:bg-violet-700">{editing ? t("ใช้แบบนี้", "Apply") : ticks.length ? t(`วางกล่อง (${ticks.length} รายการ)`, `Place box (${ticks.length})`) : t("วางกล่องเปล่า", "Place without a list")}</button>
              </div>
            </form>
          ) : (
            <>
              {kinds.length > 12 && <div className="mb-1.5"><ERPInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาประเภท", "Search")} leftIcon={<Icon value="i:search" />} /></div>}
              <form className="mb-1.5 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (current) pick(current); }}>
                <div className="min-w-0 flex-1"><ERPInput value={own} onChange={(e) => setOwn(e.target.value)} aria-label={t("ชื่อกล่อง", "Box name")} placeholder={current ? t("ชื่อใต้ประเภท (ไม่ใส่ก็ได้)", "Name under the kind (optional)") : t("ชื่อต่อท้าย (ถ้ามี) เช่น โปร 1.1", "Name (optional), e.g. 1.1 sale")} /></div>
                {current && <button type="submit" className="h-9 shrink-0 rounded-lg bg-violet-600 px-3 text-sm text-white hover:bg-violet-700">{t("ตกลง", "OK")}</button>}
              </form>
              <div className="grid grid-cols-3 gap-1">
                {shown.map((k) => {
                  const on = k.key === current?.key, n = counts[k.key] ?? 0, p = storagePlaceOf(k.place);
                  return (
                    <div key={k.key} className="relative">
                      <button type="button" aria-pressed={on} onClick={() => pick(k)} title={p ? t(`เก็บที่ ${p.th}`, `Store in ${p.en}`) : undefined}
                        className={`flex h-full w-full flex-col items-center gap-1 rounded-lg px-1 pb-1.5 pt-2 text-center ${on ? "bg-violet-100" : "hover:bg-slate-100"}`}>
                        <Icon value={k.icon} size={30} animate={on ? "loop" : "hover"} />
                        <span className="text-[12px] font-medium leading-tight text-slate-800">{fileKindName(k, t)}</span>
                        {exts && k.exts.length > 0 && <span className="flex flex-wrap justify-center gap-0.5">{k.exts.slice(0, 4).map((e) => <FileTypeIcon key={e} ext={e} size={14} title="" />)}</span>}
                      </button>
                      {n > 0 && (
                        <button type="button" onClick={() => onFind(k.key)} title={t(`อยู่บนผัง ${n} กล่อง — กดเพื่อหา`, `${n} on the board — click to find`)}
                          className="absolute right-0.5 top-0.5 inline-flex h-5 items-center gap-0.5 rounded-full bg-white px-1.5 text-[10.5px] text-violet-700 shadow-sm ring-1 ring-violet-200 hover:bg-violet-50"><Icon value="i:search" />{n}</button>
                      )}
                    </div>
                  );
                })}
              </div>
              {!shown.length && <p className="py-3 text-center text-[12px] text-slate-400">{t("ไม่พบประเภทที่ค้นหา", "No matching kind")}</p>}
              <label className="mt-1.5 flex cursor-pointer items-center gap-2 border-t border-slate-100 px-1 pt-2 text-[12px] text-slate-600">
                <input type="checkbox" checked={exts} onChange={(e) => toggleExts(e.target.checked)} />{t("โชว์นามสกุลไฟล์ใต้ชื่อ", "Show file types under the name")}
              </label>
              {kinds.some((k) => k.place) && (
                <label className="flex cursor-pointer items-center gap-2 px-1 pt-1.5 text-[12px] text-slate-600">
                  <input type="checkbox" checked={link} onChange={(e) => toggleLink(e.target.checked)} />{t("ลากเส้นไปที่เก็บประจำให้เลย", "Draw a line to its storage")}
                </label>
              )}
              <div className="mt-1.5 flex justify-between border-t border-slate-100 pt-1.5 text-[12px]">
                <button type="button" onClick={() => setView("ext")} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100"><Icon value="i:files" />{t("เลือกตามนามสกุล", "By extension")}</button>
                {canEdit && <button type="button" onClick={() => setView("setup")} className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100"><Icon value="i:settings" />{t("ตั้งค่า", "Settings")}</button>}
              </div>
            </>
          )}
        </div>
      )}
    </Popover>
  );
}

/** ปุ่มลาก/ลบ: จางไว้ ชัดตอนชี้หรือกดแป้นถึง (จอสัมผัสชัดตลอด) */
const QUIET = "[@media(hover:hover)]:opacity-30 group-hover:opacity-100 group-focus-within:opacity-100";
const TRASH_BTN = `shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-20 ${QUIET}`;

/** ช่องเลือกที่เก็บ (แบบเตี้ย + ลูกศรให้รู้ว่ากดเลือกได้) */
function PlaceSelect({ value, empty, label, onChange }: { value: string; empty: string; label: string; onChange: (v: string) => void }) {
  const t = useT();
  return (
    <div className="relative">
      <ERPSelect value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={`!pl-2 !pr-6 !text-[13px] truncate sm:!h-8 ${value ? "" : "!text-slate-500"}`}
        options={[{ value: "", label: empty }, ...STORAGE_PLACES.map((p) => ({ value: p.key, label: t(p.th, p.en) }))]} />
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[12px] leading-none text-slate-400"><Icon value="i:chevron-down" /></span>
    </div>
  );
}

/** รายการประเภทย่อยของ 1 ประเภท: แถวละบรรทัด (มือถือ 2 บรรทัด) — บันทึกพร้อมปุ่มบันทึกของหน้าตั้งค่า */
function SubKindRows({ kind, problems, showEn, onChange }: { kind: FileKind; problems: Record<string, "empty" | "duplicate">; showEn: boolean; onChange: (subs: FileSub[]) => void }) {
  const t = useT();
  const live = kind.subs.filter((s) => !s.hidden), trash = kind.subs.filter((s) => s.hidden);
  const patch = (key: string, p: Partial<FileSub>) => onChange(kind.subs.map((s) => (s.key === key ? { ...s, ...p } : s)));
  const { rowProps, handleProps, rowCls } = useDragReorder((from, to) => {
    const l = [...live];
    const [m] = l.splice(from, 1);
    if (m) l.splice(to, 0, m);
    onChange([...l, ...trash]);
  }, { group: `subs-${kind.key}` });
  const place = storagePlaceOf(kind.place);
  return (
    <div>
      {live.length === 0 && <p className="border-t border-slate-100 py-3 text-[12px] text-slate-500">{t("ยังไม่มีประเภทย่อย — กล่องนี้จะเป็นไฟล์เดียว", "No sub-kinds yet. This box stays a single file")}</p>}
      {live.map((s, i) => {
        const bad = problems[`${kind.key}/${s.key}`];
        return (
          <div key={s.key} {...rowProps(i)} className={`group flex flex-wrap items-center gap-1.5 border-t border-slate-100 py-1.5 sm:flex-nowrap sm:py-1 ${rowCls(i)}`}>
            <DragHandle {...handleProps(i)} className={QUIET} />
            <div className="min-w-0 flex-1">
              <ERPInput value={s.name} maxLength={FILE_KIND_NAME_MAX} error={!!bad} onChange={(e) => patch(s.key, { name: e.target.value })} className="!px-2 sm:!h-8" placeholder={t("ชื่อประเภทย่อย", "Name (Thai)")} aria-label={t("ชื่อประเภทย่อย", "Name (Thai)")} />
              {bad && <p className="mt-0.5 text-[11px] text-rose-600">{bad === "empty" ? t("กรุณาใส่ชื่อ", "Name is required") : t("ชื่อซ้ำในประเภทนี้", "Already used in this kind")}</p>}
            </div>
            <span className="order-2 -mt-1.5 h-0 basis-full sm:hidden" />
            {showEn && <div className="order-3 min-w-0 basis-full pl-6 sm:order-none sm:flex-1 sm:basis-0 sm:pl-0">
              <ERPInput value={s.name_en} maxLength={FILE_KIND_NAME_MAX} onChange={(e) => patch(s.key, { name_en: e.target.value })} className="!px-2 sm:!h-8" placeholder={t("ชื่ออังกฤษ", "English name")} aria-label={t("ชื่ออังกฤษ", "English name")} /></div>}
            <ExtPickField value={s.exts} onChange={(exts) => patch(s.key, { exts })} max={FILE_KIND_EXTS_MAX} className="order-3 ml-6 min-w-0 flex-1 sm:order-none sm:ml-0 sm:w-[134px] sm:flex-none" />
            <div className="order-3 min-w-0 flex-1 sm:order-none sm:w-[132px] sm:flex-none">
              <PlaceSelect value={s.place} onChange={(v) => patch(s.key, { place: v })} label={t("ที่เก็บ", "Storage")} empty={place ? t(`ตามประเภท (${place.th})`, `Same as kind (${place.en})`) : t("ตามประเภท", "Same as kind")} />
            </div>
            <button type="button" onClick={() => (s.name || s.name_en ? patch(s.key, { hidden: true }) : onChange(kind.subs.filter((x) => x.key !== s.key)))} title={t("ย้ายไปถังขยะ (แถวในกล่องเดิมยังอยู่)", "Move to trash (rows in existing boxes stay)")} aria-label={t(`ลบ ${s.name}`, `Delete ${s.name}`)}
              className={`order-1 sm:order-none ${TRASH_BTN}`}><Icon value="i:trash" /></button>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-1 text-[12px]">
        <button type="button" disabled={kind.subs.length >= FILE_SUBS_MAX} onClick={() => onChange([...live, { key: newFileKindKey("s"), name: "", name_en: "", exts: [], place: "" }, ...trash])}
          className="rounded-md px-1.5 py-1 text-violet-700 hover:bg-violet-50 disabled:opacity-40"><Icon value="i:plus" /> {t("เพิ่มประเภทย่อย", "Add a sub-kind")}</button>
        {trash.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1 text-slate-500"><Icon value="i:trash" /><span className="line-through">{fileKindName(s, t) || "—"}</span>
            <button type="button" onClick={() => patch(s.key, { hidden: undefined })} className="text-violet-700 hover:underline">{t("กู้คืน", "Restore")}</button></span>
        ))}
      </div>
    </div>
  );
}

/** ตั้งค่าชุดกลาง: ซ้าย = รายการ · ขวา = แก้ตัวที่เลือก (มือถือ: รายการ → กดเข้าไปแก้)
 *  which "file" = ประเภทไฟล์ (มีนามสกุล/ที่เก็บ/ประเภทย่อย) · "action" = รายการของกล่องงาน · "program" = ชื่อโปรแกรมที่พิมพ์เอง (สองแบบหลังมีแค่ชื่อ + ไอคอน) */
export function FileKindSettings({ kinds, openKey, onBack, onClose, which = "file" }: { which?: KindSetName; kinds: FileKind[]; openKey: string | null; onBack: () => void; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const act = which !== "file", prog = which === "program";   // act = มีแค่ชื่อ + ไอคอน
  const newIcon = prog ? PROGRAM_ICON : act ? FALLBACK_ACTION_ICON : FALLBACK_KIND_ICON;
  const [base, setBase] = useState(kinds);
  const [draft, setDraft] = useState(kinds);
  const [showTrash, setShowTrash] = useState(false);
  const [curKey, setCurKey] = useState(openKey ?? "");
  const [drill, setDrill] = useState(!!openKey);   // มือถือ: กำลังดูรายละเอียดอยู่ไหม
  const [showEn, setShowEn] = useState(() => t("th", "en") === "en");
  const live = draft.filter((k) => !k.hidden), trash = draft.filter((k) => k.hidden);
  const cur = live.find((k) => k.key === curKey) ?? live[0];
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  const problems = fileKindProblems(draft);
  const badKinds = new Set(Object.keys(problems).map((x) => x.split("/")[0]));
  const patch = (key: string, p: Partial<FileKind>) => setDraft((d) => d.map((k) => (k.key === key ? { ...k, ...p } : k)));
  const open = (key: string) => { setCurKey(key); setDrill(true); };
  const { rowProps, handleProps, rowCls } = useDragReorder((from, to) => setDraft((d) => {
    const l = d.filter((k) => !k.hidden);
    const [m] = l.splice(from, 1);
    if (m) l.splice(to, 0, m);
    return [...l, ...d.filter((k) => k.hidden)];
  }), { group: `${which}-kinds` });

  /** แก้ทีเดียวหลายช่อง → มีย้อนกลับมุมจอ */
  const patchWithUndo = (k: FileKind, p: Partial<FileKind>, msg: string) => { patch(k.key, p); toast.undo(msg, () => patch(k.key, k)); };
  const std = cur && KIND_SETS[which].defaults.find((k) => k.key === cur.key);
  const reset = () => {
    if (!cur || !std) return;
    const own = cur.subs.filter((s) => (s.name || s.name_en) && !std.subs.some((x) => x.key === s.key)).map((s) => ({ ...s, hidden: true }));   // ที่เพิ่มเอง → ถังขยะ ไม่หาย
    patchWithUndo(cur, { ...structuredClone(std), subs: [...structuredClone(std.subs), ...own] }, t(`คืนค่าเริ่มต้นของ ${std.name} แล้ว (ยังไม่บันทึก)`, `${std.name_en} is back to its defaults (not saved yet)`));
  };

  const save = async () => {
    if (badKinds.size) { open([...badKinds][0]); toast.warning(t("มีรายการที่ยังไม่ได้ใส่ชื่อ หรือชื่อซ้ำกัน", "Some items have no name or share a name")); return; }
    const before = base;
    const err = await saveFileKinds(draft, which);
    if (err) { toast.error(err); return; }
    setBase(draft);
    toast.undo(prog ? t("บันทึกชื่อโปรแกรมแล้ว — มีผลทุกกระดาน", "Program names saved for every board") : act ? t("บันทึกรายการงานแล้ว — มีผลทุกกระดาน", "Actions saved for every board") : t("บันทึกประเภทไฟล์แล้ว — มีผลทุกกระดาน", "File kinds saved for every board"), async () => {
      const e = await saveFileKinds(before, which);
      if (e) toast.error(e); else { setBase(before); setDraft(before); toast.success(t("ย้อนกลับแล้ว", "Undone")); }
    }, { ms: 10000 });
    onBack();
  };

  const link = "rounded-md px-1.5 py-1 text-[12px] text-slate-600 hover:bg-slate-100";
  return (
    <ERPModal open onClose={onClose} size={act ? "lg" : "xl"} defaultExpanded={false} hasUnsavedChanges={dirty} title={prog ? t("ชื่อโปรแกรมที่จำไว้", "Saved program names") : act ? t("ตั้งค่ารายการงาน", "Action settings") : t("ตั้งค่าประเภทไฟล์", "File kind settings")}
      description={t("ใช้ร่วมกันทุกกระดาน · แก้แล้วกล่องที่วางไว้เปลี่ยนตาม", "Shared by every board · placed boxes update too")}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={onBack} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-700">{dirty ? t("กลับโดยไม่บันทึก", "Back without saving") : t("กลับ", "Back")}</button>
          <SaveButton onSave={save} disabled={!dirty} />
        </div>
      }>
      <div className="sm:grid sm:grid-cols-[186px_minmax(0,1fr)] sm:gap-3">
        <div className={`${drill ? "hidden sm:block" : ""} sm:max-h-[58vh] sm:overflow-y-auto sm:border-r sm:border-slate-100 sm:pr-2`}>
          {live.map((k, i) => (
            <div key={k.key} {...rowProps(i)} className={`group flex items-center gap-0.5 rounded-lg ${k.key === cur?.key ? "sm:bg-violet-50" : "hover:bg-slate-50"} ${rowCls(i)}`}>
              <DragHandle {...handleProps(i)} className={QUIET} />
              <button type="button" onClick={() => open(k.key)} aria-current={k.key === cur?.key ? "true" : undefined}
                className={`flex h-11 min-w-0 flex-1 items-center gap-2 pr-2 text-left text-[13px] sm:h-9 ${k.key === cur?.key ? "text-slate-700 sm:font-medium sm:text-violet-700" : "text-slate-700"}`}>
                <Icon value={k.icon} size={20} />
                <span className="min-w-0 flex-1 truncate">{fileKindName(k, t) || <span className="text-slate-400">{t("ยังไม่มีชื่อ", "No name")}</span>}</span>
                {badKinds.has(k.key) && <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" title={t("มีชื่อที่ต้องแก้", "A name needs fixing")} />}
                <span className="shrink-0 text-[12px] text-slate-400">{k.subs.filter((s) => !s.hidden).length || ""}</span>
                <Icon value="i:chevron-right" className="shrink-0 text-slate-300 sm:!hidden" />
              </button>
            </div>
          ))}
          <button type="button" disabled={draft.length >= FILE_KINDS_MAX}
            onClick={() => { const key = newFileKindKey(); setDraft((d) => [...d.filter((k) => !k.hidden), { key, name: "", name_en: "", icon: act ? newIcon : "a:lt-file", exts: [], place: "", subs: [] }, ...d.filter((k) => k.hidden)]); open(key); }}
            className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-[13px] text-violet-700 hover:bg-violet-50 disabled:opacity-40"><Icon value="i:plus" /> {prog ? t("เพิ่มโปรแกรม", "Add a program") : act ? t("เพิ่มงาน", "Add an action") : t("เพิ่มประเภท", "Add a kind")}</button>
          {trash.length > 0 && (
            <div className="mt-1 border-t border-slate-100 pt-1">
              <button type="button" onClick={() => setShowTrash((v) => !v)} aria-expanded={showTrash} className={`flex w-full items-center gap-1.5 ${link}`}><Icon value="i:trash" />{t(`ถังขยะ ${trash.length}`, `Trash ${trash.length}`)}<Icon value="i:chevron-down" /></button>
              {showTrash && trash.map((k) => (
                <div key={k.key} className="flex items-center gap-1.5 px-1.5 py-1 text-[12px] text-slate-600">
                  <Icon value={k.icon} size={16} /><span className="min-w-0 flex-1 truncate">{fileKindName(k, t) || "—"}</span>
                  <button type="button" onClick={() => { patch(k.key, { hidden: undefined }); setCurKey(k.key); }} className="shrink-0 text-violet-700 hover:underline">{t("กู้คืน", "Restore")}</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {cur && (
          <div className={`${drill ? "" : "hidden sm:block"} min-w-0 sm:max-h-[58vh] ${act ? "sm:min-h-[260px]" : "sm:min-h-[380px]"} sm:overflow-y-auto sm:pr-1`}>
            <button type="button" onClick={() => setDrill(false)} className="mb-2 flex h-9 items-center gap-1 text-[13px] text-violet-700 sm:hidden"><Icon value="i:chevron-left" />{prog ? t("โปรแกรมทั้งหมด", "All programs") : act ? t("งานทั้งหมด", "All actions") : t("ประเภททั้งหมด", "All kinds")}</button>
            <div className="flex flex-wrap items-start gap-1.5">
              <IconField key={cur.key} value={cur.icon} onChange={(v) => patch(cur.key, { icon: v || newIcon })} suggestFrom={cur.name} allowClear={false} undo={false} />
              <div className="min-w-[130px] flex-1">
                <ERPInput value={cur.name} maxLength={FILE_KIND_NAME_MAX} error={!!problems[cur.key]} onChange={(e) => patch(cur.key, { name: e.target.value })} placeholder={prog ? t("ชื่อโปรแกรม", "Program name") : act ? t("ชื่องาน", "Name (Thai)") : t("ชื่อประเภท", "Name (Thai)")} aria-label={prog ? t("ชื่อโปรแกรม", "Program name") : act ? t("ชื่องาน", "Name (Thai)") : t("ชื่อประเภท", "Name (Thai)")} />
                {problems[cur.key] && <p className="mt-0.5 text-[11px] text-rose-600">{problems[cur.key] === "empty" ? t("กรุณาใส่ชื่อ", "Name is required") : t("ชื่อนี้มีอยู่แล้ว", "This name is already used")}</p>}
              </div>
              {showEn && <div className="min-w-[130px] flex-1"><ERPInput value={cur.name_en} maxLength={FILE_KIND_NAME_MAX} onChange={(e) => patch(cur.key, { name_en: e.target.value })} placeholder={t("ชื่ออังกฤษ", "English name")} aria-label={t("ชื่ออังกฤษ", "English name")} /></div>}
            </div>
            {!act && <div className="mt-1.5 flex items-center gap-2 text-[12px] text-slate-500 sm:gap-4">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none"><span className="shrink-0">{t("ไฟล์", "Files")}</span><ExtPickField value={cur.exts} onChange={(exts) => patch(cur.key, { exts })} max={FILE_KIND_EXTS_MAX} className="min-w-0 flex-1 sm:w-[134px] sm:flex-none" /></div>
              <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none"><span className="shrink-0">{t("เก็บที่", "Store in")}</span>
              <div className="min-w-0 flex-1 sm:w-[160px] sm:flex-none"><PlaceSelect value={cur.place} onChange={(v) => patch(cur.key, { place: v })} label={t("ที่เก็บประจำ", "Default storage")} empty={t("ยังไม่ตั้ง", "Not set")} /></div></div>
            </div>}
            <div className="mt-3 flex flex-wrap items-center gap-x-1 pb-1">
              <span className="mr-auto text-[12px] font-medium text-slate-600">{!act && <>{t("ประเภทย่อย", "Sub-kinds")} {cur.subs.filter((s) => !s.hidden).length || ""}</>}</span>
              {cur.subs.some((s) => !s.hidden && s.place) && <button type="button" className={link} onClick={() => patchWithUndo(cur, { subs: cur.subs.map((s) => ({ ...s, place: "" })) }, t("ทุกประเภทย่อยใช้ที่เก็บตามประเภทแล้ว", "All sub-kinds now use the kind's storage"))}>{t("ใช้ที่เก็บตามประเภททั้งหมด", "Use the kind's storage for all")}</button>}
              <button type="button" aria-pressed={showEn} onClick={() => setShowEn((v) => !v)} title={t("แสดง/ซ่อนช่องชื่ออังกฤษ", "Show or hide English names")} className={`${link} ${showEn ? "!bg-violet-50 !text-violet-700" : ""}`}>EN</button>
              {std && <button type="button" onClick={reset} className={link} title={act ? t("คืนชื่อและไอคอนของงานนี้", "Reset this action's name and icon") : t("คืนชื่อ ไอคอน นามสกุล และประเภทย่อยของประเภทนี้ (ที่เพิ่มเองไปอยู่ถังขยะ)", "Reset this kind. Your own sub-kinds go to the trash")}>{t("คืนค่าเริ่มต้น", "Reset")}</button>}
              <button type="button" disabled={!prog && live.length <= 1} onClick={() => { if (cur.name || cur.name_en) patch(cur.key, { hidden: true }); else setDraft((d) => d.filter((k) => k.key !== cur.key)); setDrill(false); }} title={t("ย้ายไปถังขยะ (กล่องเดิมบนผังยังอยู่)", "Move to trash (existing boxes stay)")}
                className={`${link} hover:!bg-rose-50 hover:!text-rose-600 disabled:opacity-30`}><Icon value="i:trash" /> {prog ? t("ลบชื่อนี้", "Delete name") : act ? t("ลบงานนี้", "Delete action") : t("ลบประเภทนี้", "Delete kind")}</button>
            </div>
            {!act && <SubKindRows key={cur.key} kind={cur} problems={problems} showEn={showEn} onChange={(subs) => patch(cur.key, { subs })} />}
          </div>
        )}
      </div>
    </ERPModal>
  );
}
