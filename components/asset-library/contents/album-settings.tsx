"use client";

/**
 * ค่าตั้งอัลบั้ม Contents (เจ้าของขอ 2026-12-06 สเปก 3 ข้อ 7.1 + 10):
 *   useAlbumSettings()      — กฎแคปชั่นต่อแพลตฟอร์ม + ชุดช่องทาง (โหลดครั้งเดียวต่อหน้า · บันทึกแล้วทุกจุดเห็นค่าใหม่)
 *   <CaptionRulesModal>     — แก้กฎทีละแพลตฟอร์ม (ตัวอักษร · แฮชแท็ก · ตัวแรกที่เห็น · ลิงก์ · อีโมจิ · โทน) · กลับค่าเริ่มต้นได้
 *   <AlbumPresetsModal>     — เพิ่ม/เปลี่ยนชื่อ/ลบ/เรียงชุดช่องทาง + เลือกแพลตฟอร์มของแต่ละชุด
 * ที่เก็บ = ui_config ผ่าน /api/content-albums/settings (audit ก่อน/หลังทุกครั้ง) · ใช้ของกลาง ERPModal · ERPInput · PlatformIcon
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { ERPModal } from "@/components/modal";
import { ERPInput } from "@/components/form";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { useCreativeOptions } from "@/app/tasks/use-options";
import { CAPTION_PLATFORMS, DEFAULT_CAPTION_RULES, resolveCaptionRules, DEFAULT_ALBUM_PRESETS, type AlbumPreset, type CaptionRule } from "@/lib/caption-platform-rules";
import { getAlbumSettings, saveAlbumSettings, type AlbumSettings } from "./api";

// ── แคชกลางในหน้า (ทุกการ์ด/ฟอร์มใช้ชุดเดียวกัน) ──
type Store = { data: AlbumSettings; canManage: boolean; loaded: boolean };
let store: Store = { data: { rules: resolveCaptionRules({}), overrides: {}, presets: DEFAULT_ALBUM_PRESETS }, canManage: false, loaded: false };
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const setStore = (s: Partial<Store>) => { store = { ...store, ...s }; emit(); };
function ensureLoaded() {
  if (store.loaded || loading) return;
  loading = getAlbumSettings().then((r) => setStore({ data: r.data, canManage: r.can_manage, loaded: true })).catch(() => setStore({ loaded: true })).finally(() => { loading = null; });
}

export function useAlbumSettings() {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => store, () => store);
  useEffect(() => { ensureLoaded(); }, []);
  return {
    ...s,
    save: async (patch: Parameters<typeof saveAlbumSettings>[0]) => { const data = await saveAlbumSettings(patch); setStore({ data }); return data; },
  };
}

const NUM_FIELDS = [["chars", "ตัวอักษรสูงสุด", "Max characters"], ["hashtags", "แฮชแท็กสูงสุด", "Max hashtags"], ["hook", "ตัวแรกที่เห็นก่อนกดดูเพิ่ม", "Shown before “more”"]] as const;
const TEXT_FIELDS = [["link", "ลิงก์", "Links"], ["style", "อีโมจิ / ขึ้นบรรทัด", "Emoji / line breaks"], ["tone", "โทน / หมายเหตุ", "Tone / note"]] as const;

export function CaptionRulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const { data, canManage, save } = useAlbumSettings();
  const { platforms } = useCreativeOptions();
  const label = (c: string) => platforms.find((p) => p.value === c)?.label ?? c;
  const [draft, setDraft] = useState<Record<string, Partial<CaptionRule>>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setDraft(data.overrides); setDirty(false); } }, [open, data.overrides]);
  const eff = resolveCaptionRules(draft);
  const upd = (p: string, f: keyof CaptionRule, v: string) => {
    setDirty(true);
    setDraft((d) => {
      const cur = { ...(d[p] ?? {}) } as Record<string, unknown>;
      const def = (DEFAULT_CAPTION_RULES[p] as Record<string, unknown> | undefined)?.[f];
      const val: unknown = f === "chars" || f === "hashtags" || f === "hook" ? (v.trim() === "" ? null : Math.max(1, Math.round(Number(v)) || 0) || null) : v;
      if (val === def) delete cur[f]; else cur[f] = val;
      const n = { ...d }; if (Object.keys(cur).length) n[p] = cur as Partial<CaptionRule>; else delete n[p];
      return n;
    });
  };
  const reset = (p: string) => { setDirty(true); setDraft((d) => { const n = { ...d }; delete n[p]; return n; }); };
  const submit = async () => {
    setBusy(true);
    try { await save({ rules: draft }); toast.success(t("บันทึกกฎแล้ว", "Rules saved")); setDirty(false); onClose(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} size="lg" hasUnsavedChanges={dirty} title={t("กฎแคปชั่นแต่ละแพลตฟอร์ม", "Caption rules per platform")}
      description={t("ตัวนับในช่องแคปชั่น + AI + ข้อความที่คัดลอกส่ง ChatGPT ใช้ค่าชุดนี้ · ตัวเลขเริ่มต้นยังไม่ได้ยืนยันกับแพลตฟอร์ม แก้ให้ตรงได้", "Used by the counters, the AI and the ChatGPT copy · defaults are unverified, adjust them")}
      footer={<>
        <button onClick={onClose} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">{canManage ? t("ยกเลิก", "Cancel") : t("ปิด", "Close")}</button>
        {canManage && <button onClick={() => void submit()} disabled={busy || !dirty} className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">{busy ? t("กำลังบันทึก...", "Saving...") : t("บันทึก", "Save")}</button>}
      </>}>
      {!canManage && <p className="mb-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{t("ดูได้อย่างเดียว — แก้ได้เฉพาะหัวหน้า/ผู้ดูแล", "View only — managers can edit")}</p>}
      <div className="space-y-3">
        {CAPTION_PLATFORMS.map((p) => (
          <div key={p} className="rounded-lg border border-slate-200 p-3">
            <div className="flex items-center gap-2 mb-2">
              <PlatformIcon code={p} size={18} /><span className="text-sm font-medium text-slate-800">{label(p)}</span>
              {draft[p] && canManage && <button type="button" onClick={() => reset(p)} className="ml-auto text-xs text-violet-700 hover:underline"><Icon value="i:arrow-back-up" className="mr-1" />{t("กลับค่าเริ่มต้น", "Reset")}</button>}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {NUM_FIELDS.map(([f, th, en]) => (
                <label key={f} className="text-[11px] text-slate-500">{t(th, en)}
                  <ERPInput type="number" min={1} disabled={!canManage} value={eff[p]?.[f] ?? ""} placeholder={t("ไม่จำกัด", "No limit")} onChange={(e) => upd(p, f, e.target.value)} />
                </label>
              ))}
              {TEXT_FIELDS.map(([f, th, en]) => (
                <label key={f} className="text-[11px] text-slate-500">{t(th, en)}
                  <ERPInput disabled={!canManage} value={eff[p]?.[f] ?? ""} onChange={(e) => upd(p, f, e.target.value)} />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </ERPModal>
  );
}

export function AlbumPresetsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const { data, canManage, save } = useAlbumSettings();
  const { platforms } = useCreativeOptions();
  const [list, setList] = useState<AlbumPreset[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setList(data.presets); setDirty(false); } }, [open, data.presets]);
  const edit = (i: number, p: Partial<AlbumPreset>) => { setDirty(true); setList((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x))); };
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= list.length) return; setDirty(true); setList((l) => { const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n; }); };
  const remove = (i: number) => {
    const gone = list[i];
    setDirty(true); setList((l) => l.filter((_, j) => j !== i));
    toast.undo(t(`เอาชุด “${gone.label}” ออก (ยังไม่บันทึก)`, `Removed “${gone.label}” (not saved yet)`), () => setList((l) => { const n = [...l]; n.splice(i, 0, gone); return n; }));
  };
  const add = () => { setDirty(true); setList((l) => [...l, { id: `p${Date.now().toString(36)}`, label: t("ชุดใหม่", "New set"), label_en: "", platforms: [] }]); };
  const submit = async () => {
    if (list.some((p) => !p.label.trim())) { toast.error(t("ตั้งชื่อทุกชุดก่อน", "Name every set first")); return; }
    setBusy(true);
    try { await save({ presets: list }); toast.success(t("บันทึกชุดช่องทางแล้ว", "Presets saved")); setDirty(false); onClose(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} size="lg" hasUnsavedChanges={dirty} title={t("ชุดช่องทาง (ชนิดงาน)", "Platform presets (content types)")}
      description={t("กดชิปในฟอร์มอัลบั้มแล้วติ๊กแพลตฟอร์มให้เอง · ช่องแคปชั่นขึ้นตามแพลตฟอร์มที่ติ๊ก", "Picking a chip ticks its platforms · caption boxes follow them")}
      footer={<>
        <button onClick={onClose} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">{canManage ? t("ยกเลิก", "Cancel") : t("ปิด", "Close")}</button>
        {canManage && <button onClick={() => void submit()} disabled={busy || !dirty} className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">{busy ? t("กำลังบันทึก...", "Saving...") : t("บันทึก", "Save")}</button>}
      </>}>
      {!canManage && <p className="mb-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{t("ดูได้อย่างเดียว — แก้ได้เฉพาะหัวหน้า/ผู้ดูแล", "View only — managers can edit")}</p>}
      <div className="space-y-3">
        {list.map((p, i) => (
          <div key={p.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <ERPInput className="flex-1 min-w-[140px]" disabled={!canManage} value={p.label} onChange={(e) => edit(i, { label: e.target.value })} placeholder={t("ชื่อ (ไทย)", "Name (Thai)")} />
              <ERPInput className="flex-1 min-w-[140px]" disabled={!canManage} value={p.label_en} onChange={(e) => edit(i, { label_en: e.target.value })} placeholder={t("ชื่อ (อังกฤษ)", "Name (English)")} />
              {canManage && <>
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="h-8 w-8 grid place-items-center rounded-md border border-slate-200 disabled:opacity-30" aria-label={t("เลื่อนขึ้น", "Move up")}><Icon value="i:chevron-up" /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === list.length - 1} className="h-8 w-8 grid place-items-center rounded-md border border-slate-200 disabled:opacity-30" aria-label={t("เลื่อนลง", "Move down")}><Icon value="i:chevron-down" /></button>
                <button type="button" onClick={() => remove(i)} className="h-8 w-8 grid place-items-center rounded-md border border-slate-200 text-rose-600 hover:bg-rose-50" aria-label={t("ลบชุด", "Delete set")}><Icon name="delete" /></button>
              </>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {platforms.map((pl) => {
                const on = p.platforms.includes(pl.value);
                return (
                  <button key={pl.value} type="button" disabled={!canManage} aria-pressed={on} onClick={() => edit(i, { platforms: on ? p.platforms.filter((x) => x !== pl.value) : [...p.platforms, pl.value] })}
                    className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-sm disabled:cursor-default ${on ? "border-violet-400 bg-violet-50 text-violet-800 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                    <PlatformIcon code={pl.value} iconKey={pl.icon_key} size={16} />{pl.label}
                  </button>
                );
              })}
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span>{t("ค่าเริ่มต้นของ", "Default for")}</span>
              <select disabled={!canManage} value={p.default_for ?? ""} onChange={(e) => edit(i, { default_for: (e.target.value || null) as AlbumPreset["default_for"] })} className="h-7 text-xs border border-slate-200 rounded-md px-1.5 bg-white">
                <option value="">{t("— ไม่ตั้ง —", "— none —")}</option>
                <option value="album">{t("อัลบั้มใหม่", "New album")}</option>
                <option value="wish">{t("รายการที่อยากได้", "Wish list")}</option>
              </select>
            </label>
          </div>
        ))}
        {canManage && <button type="button" onClick={add} className="w-full h-10 rounded-lg border border-dashed border-slate-300 text-sm text-slate-600 hover:bg-slate-50"><Icon name="add" className="mr-1" />{t("เพิ่มชุด", "Add set")}</button>}
      </div>
    </ERPModal>
  );
}
