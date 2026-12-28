"use client";
/**
 * เลือกชิ้นงานทีละช่องทาง — ขั้น "ตั้งโจทย์" ของวางแผนแบบ Mass (เจ้าของเลือก 2026-12-28 แบบ A + ข้อเสนอ 2, 6)
 *   MassPiecePicker   ซ้าย = ช่องทาง + จำนวน (มือถือ = แถบเลื่อน) · ขวา = ประเภทของช่องทางนั้น −/+ ต่อสัปดาห์/ต่อเดือน
 *   ManagePiecesModal ประเภทชิ้นงาน: เพิ่ม · แก้ (ชื่อ ชื่ออังกฤษ แบบ ขนาดรูป ประจำ) · ลากเรียง · ลบแบบเก็บไว้ + กู้คืน
 *   MassRecipeBar     สูตรจำนวนชิ้นงานที่เซฟไว้ใช้เดือนหน้า: ใช้ · เซฟ · เซฟทับ · เปลี่ยนชื่อ · ลบ/กู้คืน
 * ข้อมูล = lib/marketing/mass-pieces (ui_config ใช้ร่วมทั้งทีม)
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { StepInput } from "@/components/step-input";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { tr } from "@/lib/lang";
import { useSWRLite, mutateSWR } from "@/lib/swr-lite";
import { FREQ_MAX, type MassFreq, type MassFreqUnit } from "@/lib/marketing/mass-plan";
import { DEFAULT_PIECE_TYPES, PIECE_KINDS, activePieces, parseRatio, pieceName, ratioTokens, type MassRecipe, type PieceKind, type PieceType } from "@/lib/marketing/mass-pieces";
import { MASS_RECIPES_SWR, PIECE_TYPES_SWR, listMassRecipes, listPieceTypes, postMassRecipes, postPieceTypes } from "../data";
import { platformMeta } from "../use-options";

export function usePieceTypes() {
  const swr = useSWRLite(PIECE_TYPES_SWR, listPieceTypes, { revalidateOnFocus: false });
  const all = swr.data ?? DEFAULT_PIECE_TYPES;   // โหลดไม่ขึ้น = ใช้รายการตั้งต้นไปก่อน
  return { all, active: activePieces(all), set: (v: PieceType[]) => mutateSWR(PIECE_TYPES_SWR, v) };
}
const kindText = (k: PieceKind) => { const x = PIECE_KINDS.find((y) => y.value === k); return x ? tr(x.label, x.label_en) : ""; };
const inputCls = "mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm";
const ghostBtn = "h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50";
const NEW_FREQ: Record<string, MassFreq> = { banner: { n: 1, unit: "month" }, article: { n: 1, unit: "month" } };

export type PickerPlat = { code: string; label: string };

export function MassPiecePicker({ plats, freq, onFreq, countOf, canEdit, noteOf }: {
  plats: PickerPlat[];
  /** จำนวนต่อประเภท (id → ความถี่) · ไม่มี = ไม่ลง */
  freq: Record<string, MassFreq>;
  onFreq: (id: string, f: MassFreq | null) => void;
  /** จำนวนชิ้นในช่วงวันที่เลือก */
  countOf: (f: MassFreq) => number;
  canEdit: boolean;
  /** คำเตือน/ค่าทั่วไปของช่องทาง */
  noteOf?: (code: string) => { text: string; warn: boolean } | null;
}) {
  const t = useT();
  const { active } = usePieceTypes();
  const [cur, setCur] = useState<string>(plats[0]?.code ?? "");
  const [manage, setManage] = useState(false);
  const [edit, setEdit] = useState<PieceType | "new" | null>(null);
  const plat = plats.find((p) => p.code === cur) ?? plats[0];
  if (!plat) return null;
  const mine = active.filter((x) => x.platform === plat.code);
  const totalOf = (code: string) => active.reduce((n, x) => n + (x.platform === code && freq[x.id] ? countOf(freq[x.id]) : 0), 0);
  const note = noteOf?.(plat.code);
  const setN = (x: PieceType, n: number) => {
    const unit = freq[x.id]?.unit ?? NEW_FREQ[x.kind]?.unit ?? "week";
    onFreq(x.id, n > 0 ? { n: Math.min(FREQ_MAX[unit], n), unit } : null);
  };
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 sm:grid sm:grid-cols-[10.5rem_minmax(0,1fr)]">
      <div role="tablist" aria-label={t("ช่องทาง", "Channels")} className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50 p-1.5 sm:flex-col sm:overflow-visible sm:border-b-0 sm:border-r">
        {plats.map((p) => {
          const n = totalOf(p.code), on = p.code === plat.code;
          return (
            <button key={p.code} type="button" role="tab" aria-selected={on} onClick={() => setCur(p.code)}
              className={`flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-2 text-left text-xs sm:h-9 ${on ? "bg-white font-medium text-slate-900 shadow-sm ring-1 ring-violet-300" : "text-slate-600 hover:bg-white"}`}>
              <PlatformIcon code={p.code} iconKey={platformMeta(p.code)?.icon_key ?? null} size={18} />
              <span className="min-w-0 flex-1 truncate">{p.label}</span>
              {n > 0 && <span className="rounded-full bg-violet-600 px-1.5 text-[11px] font-medium leading-5 text-white tabular-nums">{n}</span>}
            </button>
          );
        })}
      </div>
      <div className="min-w-0 p-2.5">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-slate-800">{plat.label}</span>
          {note && <span className={`text-[11px] ${note.warn ? "text-amber-700" : "text-slate-400"}`}>{note.text}</span>}
          {canEdit && <button type="button" onClick={() => setManage(true)} className="ml-auto h-7 rounded-lg border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50"><Icon name="settings" /> {t("จัดการประเภท", "Manage types")}</button>}
        </div>
        <div className="divide-y divide-slate-100">
          {mine.map((x) => {
            const f = freq[x.id], n = f?.n ?? 0, unit = f?.unit ?? NEW_FREQ[x.kind]?.unit ?? "week";
            return (
              <div key={x.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-2">
                <div className="min-w-[8rem] flex-1">
                  <div className={`text-sm ${n ? "font-medium text-slate-900" : "text-slate-600"}`}>
                    {pieceName(x)}
                    {x.regular && <span className="ml-1.5 rounded bg-amber-100 px-1 text-[10px] font-normal text-amber-800">{t("ประจำ", "Regular")}</span>}
                  </div>
                  <div className="text-[11px] text-slate-400">{kindText(x.kind)}{x.ratios && ` · ${x.ratios}`}{f && <span className="text-violet-700"> · {t(`≈ ${countOf(f)} ชิ้น`, `≈ ${countOf(f)}`)}</span>}</div>
                </div>
                <StepInput value={n} min={0} max={FREQ_MAX[unit]} integer onChange={(v) => { if (v != null) setN(x, v); }} className="h-8 w-28" ariaLabel={t(`จำนวน ${pieceName(x)}`, `${pieceName(x)} count`)} />
                <div role="radiogroup" aria-label={t("หน่วย", "Unit")} className={`flex h-8 overflow-hidden rounded-lg border border-slate-200 text-[11px] ${n ? "" : "opacity-40"}`}>
                  {([["week", t("ต่อสัปดาห์", "/ week")], ["month", t("ต่อเดือน", "/ month")]] as [MassFreqUnit, string][]).map(([u, l]) => (
                    <button key={u} type="button" role="radio" aria-checked={unit === u} disabled={!n} onClick={() => onFreq(x.id, { n: Math.min(FREQ_MAX[u], n), unit: u })}
                      className={`px-2 ${unit === u ? "bg-violet-50 font-medium text-violet-700" : "bg-white text-slate-600"}`}>{l}</button>
                  ))}
                </div>
              </div>
            );
          })}
          {!mine.length && <div className="py-4 text-center text-xs text-slate-500">{t("ช่องทางนี้ยังไม่มีประเภทชิ้นงาน", "No piece types for this channel yet")}</div>}
        </div>
        {canEdit && <button type="button" onClick={() => setEdit("new")} className="mt-1 h-8 rounded-lg border border-dashed border-violet-300 px-3 text-xs text-violet-700 hover:bg-violet-50">＋ {t("เพิ่มประเภท", "Add type")}</button>}
      </div>
      {edit && <PieceEditModal plat={plat} item={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
      {manage && <ManagePiecesModal plat={plat} onClose={() => setManage(false)} />}
    </div>
  );
}

function PieceEditModal({ plat, item, onClose }: { plat: PickerPlat; item: PieceType | null; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const { set } = usePieceTypes();
  const [orig] = useState(() => ({ name: item?.name ?? "", name_en: item?.name_en ?? "", kind: item?.kind ?? ("image" as PieceKind), ratios: item?.ratios ?? "", regular: !!item?.regular }));
  const [d, setD] = useState(orig);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!d.name.trim()) { setErr(t("ใส่ชื่อก่อน", "Enter a name first")); return; }
    const bad = ratioTokens(d.ratios).find((x) => parseRatio(x) == null);
    if (bad) { setErr(t(`อ่านขนาด "${bad}" ไม่ออก — ใส่แบบ 4:5 หรือ 1200x600`, `Can't read "${bad}" — use 4:5 or 1200x600`)); return; }
    setSaving(true);
    try {
      set(await postPieceTypes({ action: "save", piece: { ...d, id: item?.id, platform: plat.code } }));
      toast.success(item ? t("แก้ประเภทแล้ว", "Type updated") : t("เพิ่มประเภทแล้ว", "Type added"));
      onClose();
    } catch (e) { setErr((e as Error).message); }
    finally { setSaving(false); }
  };
  return (
    <ERPModal open onClose={onClose} size="sm" hasUnsavedChanges={JSON.stringify(d) !== JSON.stringify(orig)}
      title={item ? t(`แก้ประเภท · ${plat.label}`, `Edit type · ${plat.label}`) : t(`เพิ่มประเภท · ${plat.label}`, `Add type · ${plat.label}`)}
      footer={<div className="flex w-full justify-end gap-2"><button type="button" onClick={onClose} className={ghostBtn}>{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={save} saving={saving} /></div>}>
      <div className="space-y-3">
        <label className="block text-xs font-medium text-slate-600">{t("ชื่อ", "Name")} *
          <input autoFocus value={d.name} maxLength={60} onChange={(e) => { setD({ ...d, name: e.target.value }); setErr(null); }} placeholder={t("เช่น แบนเนอร์ Flash Sale", "e.g. Flash sale banner")} className={inputCls} /></label>
        <label className="block text-xs font-medium text-slate-600">{t("ชื่ออังกฤษ", "English name")}
          <input value={d.name_en} maxLength={60} onChange={(e) => setD({ ...d, name_en: e.target.value })} className={inputCls} /></label>
        <label className="block text-xs font-medium text-slate-600">{t("แบบของชิ้นงาน", "Kind")}
          <select value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as PieceKind })} className={inputCls}>
            {PIECE_KINDS.map((k) => <option key={k.value} value={k.value}>{tr(k.label, k.label_en)}</option>)}
          </select></label>
        <label className="block text-xs font-medium text-slate-600">{t("ขนาดหรือสัดส่วนรูป", "Image size or ratio")}
          <input value={d.ratios} maxLength={80} onChange={(e) => { setD({ ...d, ratios: e.target.value }); setErr(null); }} placeholder="4:5, 1200x600" className={inputCls} />
          <span className="mt-1 block text-[11px] font-normal text-slate-500">{t("ใส่ได้หลายแบบ คั่นด้วยจุลภาค · รูปไม่ตรงจะเตือน · เว้นว่าง = ไม่ตรวจ", "Several allowed, comma separated · mismatches warn · empty = no check")}</span></label>
        {d.kind === "banner" && <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={d.regular} onChange={(e) => setD({ ...d, regular: e.target.checked })} className="mt-0.5 h-4 w-4 accent-violet-600" />
          <span>{t("แบนเนอร์ที่ลงประจำ", "Regular banner")}<span className="block text-[11px] text-slate-500">{t("รอบจากเทมเพลตประจำจะเข้าประเภทนี้ก่อน", "Recurring template rounds use this type first")}</span></span></label>}
        {err && <p className="text-xs text-rose-600">{err}</p>}
      </div>
    </ERPModal>
  );
}

function ManagePiecesModal({ plat, onClose }: { plat: PickerPlat; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const { all, active, set } = usePieceTypes();
  const mine = active.filter((x) => x.platform === plat.code);
  const deleted = all.filter((x) => x.platform === plat.code && x.deleted_at);
  const [edit, setEdit] = useState<PieceType | "new" | null>(null);
  const run = async (body: Parameters<typeof postPieceTypes>[0]) => {
    try { set(await postPieceTypes(body)); return true; } catch (e) { toast.error((e as Error).message); return false; }
  };
  // ลำดับเก็บรวมทุกช่องทาง → ส่งลำดับเต็มที่สลับเฉพาะของช่องทางนี้
  const drag = useDragReorder((from, to) => {
    const next = moveItem(mine, from, to);
    let i = 0;
    const ids = active.map((x) => (x.platform === plat.code ? next[i++].id : x.id));
    void run({ action: "reorder", ids });
  });
  const remove = async (x: PieceType) => {
    if (await run({ action: "remove", id: x.id })) toast.undo(t(`ลบ "${pieceName(x)}" แล้ว`, `Deleted "${pieceName(x)}"`), async () => { await run({ action: "restore", id: x.id }); });
  };
  return (
    <ERPModal open onClose={onClose} size="md" title={t(`ประเภทชิ้นงาน · ${plat.label}`, `Piece types · ${plat.label}`)}
      footer={<div className="flex w-full items-center gap-2"><button type="button" onClick={() => setEdit("new")} className="h-9 rounded-lg border border-violet-300 bg-violet-50 px-3 text-sm text-violet-800">＋ {t("เพิ่มประเภท", "Add type")}</button><span className="flex-1" /><button type="button" onClick={onClose} className={ghostBtn}>{t("ปิด", "Close")}</button></div>}>
      <p className="mb-2 text-xs text-slate-500">{t("ใช้ร่วมกันทั้งทีม · ลากเพื่อเรียง · ลบแล้วกู้คืนได้", "Shared by the team · drag to reorder · deleted types can be restored")}</p>
      <div className="space-y-1.5">
        {mine.map((x, i) => (
          <div key={x.id} {...drag.rowProps(i)} className={`flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 ${drag.rowCls(i)}`}>
            <DragHandle {...drag.handleProps(i)} />
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-slate-800">{pieceName(x)}</div><div className="truncate text-[11px] text-slate-400">{kindText(x.kind)}{x.ratios && ` · ${x.ratios}`}{x.regular && ` · ${t("ประจำ", "Regular")}`}</div></div>
            <button type="button" onClick={() => setEdit(x)} aria-label={t("แก้", "Edit")} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100"><Icon value="i:pencil" /></button>
            <button type="button" onClick={() => void remove(x)} aria-label={t("ลบ", "Delete")} className="h-8 w-8 rounded-lg text-rose-500 hover:bg-rose-50"><Icon value="i:trash" /></button>
          </div>
        ))}
        {deleted.length > 0 && <div className="pt-2 text-[11px] text-slate-400">{t("ลบแล้ว (กู้คืนได้)", "Deleted (restorable)")}</div>}
        {deleted.map((x) => (
          <div key={x.id} className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-2 py-1 text-sm text-slate-400"><span className="flex-1 truncate line-through">{pieceName(x)}</span>
            <button type="button" onClick={() => void run({ action: "restore", id: x.id })} className="h-7 rounded border border-slate-200 px-2 text-xs text-slate-600">{t("กู้คืน", "Restore")}</button></div>
        ))}
      </div>
      {edit && <PieceEditModal plat={plat} item={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </ERPModal>
  );
}

export function MassRecipeBar({ pieces, share, onApply, canEdit }: {
  pieces: Record<string, MassFreq>; share: boolean; onApply: (r: MassRecipe) => void; canEdit: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const swr = useSWRLite(MASS_RECIPES_SWR, listMassRecipes, { revalidateOnFocus: false });
  const all = swr.data ?? [];
  const live = all.filter((x) => !x.deleted_at), deleted = all.filter((x) => x.deleted_at);
  const [open, setOpen] = useState<"new" | "manage" | MassRecipe | null>(null);
  const has = Object.keys(pieces).length > 0;
  const run = async (body: Parameters<typeof postMassRecipes>[0], ok?: string) => {
    try { mutateSWR(MASS_RECIPES_SWR, await postMassRecipes(body)); if (ok) toast.success(ok); return true; } catch (e) { toast.error((e as Error).message); return false; }
  };
  const remove = async (x: MassRecipe) => { if (await run({ action: "remove", id: x.id })) toast.undo(t(`ลบสูตร "${x.name}" แล้ว`, `Deleted "${x.name}"`), async () => { await run({ action: "restore", id: x.id }); }); };
  if (!live.length && !canEdit) return null;
  const nm = (x: MassRecipe) => t(x.name, x.name_en || x.name);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {live.length > 0 && <span className="text-[11px] text-slate-500">{t("สูตร", "Recipes")}</span>}
      {live.map((x) => <button key={x.id} type="button" onClick={() => onApply(x)} className="h-7 rounded-full border border-violet-200 px-2.5 text-xs text-violet-700 hover:bg-violet-50"><Icon name="bookmark" /> {nm(x)}</button>)}
      {canEdit && has && <button type="button" onClick={() => setOpen("new")} className="h-7 rounded-full border border-dashed border-violet-300 px-2.5 text-xs text-violet-700 hover:bg-violet-50">＋ {t("เซฟเป็นสูตร", "Save as recipe")}</button>}
      {canEdit && all.length > 0 && <button type="button" onClick={() => setOpen("manage")} className="h-7 px-1.5 text-[11px] text-slate-500 hover:text-slate-800">{t("จัดการสูตร", "Manage recipes")}</button>}
      {(open === "manage") && (
        <ERPModal open onClose={() => setOpen(null)} size="sm" title={t("จัดการสูตร", "Manage recipes")} footer={<button type="button" onClick={() => setOpen(null)} className={`${ghostBtn} ml-auto`}>{t("ปิด", "Close")}</button>}>
          <div className="space-y-1.5">
            {live.map((x) => (
              <div key={x.id} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-slate-800">{nm(x)}</div><div className="text-[11px] text-slate-400">{t(`${Object.keys(x.pieces).length} ประเภท`, `${Object.keys(x.pieces).length} types`)}</div></div>
                {has && <button type="button" onClick={() => void run({ action: "save", recipe: { ...x, pieces, share } }, t(`เซฟทับ "${x.name}" แล้ว`, `Updated "${x.name}"`)).then((ok) => { if (ok) toast.undo(t("เซฟทับสูตรแล้ว", "Recipe replaced"), async () => { await run({ action: "save", recipe: x }); }); })} className="h-8 rounded-lg border border-slate-200 px-2 text-xs text-slate-600">{t("เซฟทับด้วยชุดนี้", "Replace with current")}</button>}
                <button type="button" onClick={() => setOpen(x)} aria-label={t("เปลี่ยนชื่อ", "Rename")} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100"><Icon value="i:pencil" /></button>
                <button type="button" onClick={() => void remove(x)} aria-label={t("ลบ", "Delete")} className="h-8 w-8 rounded-lg text-rose-500 hover:bg-rose-50"><Icon value="i:trash" /></button>
              </div>
            ))}
            {deleted.map((x) => (
              <div key={x.id} className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-2 py-1 text-sm text-slate-400"><span className="flex-1 truncate line-through">{nm(x)}</span>
                <button type="button" onClick={() => void run({ action: "restore", id: x.id })} className="h-7 rounded border border-slate-200 px-2 text-xs text-slate-600">{t("กู้คืน", "Restore")}</button></div>
            ))}
          </div>
        </ERPModal>
      )}
      {open && open !== "manage" && <RecipeNameModal item={open === "new" ? null : open} onClose={() => setOpen(null)}
        onSave={(name, name_en) => run({ action: "save", recipe: open === "new" ? { name, name_en, pieces, share } : { ...open, name, name_en } }, t("เซฟสูตรแล้ว", "Recipe saved"))} />}
    </div>
  );
}

function RecipeNameModal({ item, onClose, onSave }: { item: MassRecipe | null; onClose: () => void; onSave: (name: string, nameEn: string | null) => Promise<boolean> }) {
  const t = useT();
  const [name, setName] = useState(item?.name ?? "");
  const [en, setEn] = useState(item?.name_en ?? "");
  const [saving, setSaving] = useState(false);
  useEffect(() => { setName(item?.name ?? ""); setEn(item?.name_en ?? ""); }, [item]);
  const save = async () => { setSaving(true); const ok = await onSave(name.trim(), en.trim() || null); setSaving(false); if (ok) onClose(); };
  return (
    <ERPModal open onClose={onClose} size="sm" title={item ? t("เปลี่ยนชื่อสูตร", "Rename recipe") : t("เซฟเป็นสูตรใช้ซ้ำ", "Save as recipe")}
      footer={<div className="flex w-full justify-end gap-2"><button type="button" onClick={onClose} className={ghostBtn}>{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={save} saving={saving} disabled={!name.trim()} /></div>}>
      <div className="space-y-3">
        <label className="block text-xs font-medium text-slate-600">{t("ชื่อสูตร", "Recipe name")} *<input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t("เช่น เดือนปกติ", "e.g. Normal month")} className={inputCls} /></label>
        <label className="block text-xs font-medium text-slate-600">{t("ชื่ออังกฤษ", "English name")}<input value={en} maxLength={60} onChange={(e) => setEn(e.target.value)} className={inputCls} /></label>
        {!item && <p className="text-[11px] text-slate-500">{t("เก็บประเภทและจำนวนที่ตั้งไว้ ไม่เก็บวันที่กับโพสต์", "Keeps the types and counts, not dates or posts")}</p>}
      </div>
    </ERPModal>
  );
}
