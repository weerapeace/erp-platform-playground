"use client";

/**
 * 🧍 ตัวละคร 3D — หน้าปั้น (กรอบ public/char3d/all/index.html · ทุกตัวใช้คลังเดียวกัน) + แถบบน: กลับ · ชื่อ · บันทึก / บันทึกเป็นตัวใหม่
 *   ในกรอบ: แต่งตัว ท่า สีหน้า มือ แสง มุม ย้อนกลับ-ทำซ้ำ · ต่อกันด้วย contentWindow.char3dOpen(host) (public/char3d/loader.js)
 *   ปิดหน้าทั้งที่ยังไม่บันทึก = ถามก่อน · งานค้างเก็บในเครื่อง เปิดใหม่แล้วกลับมาทำต่อได้
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { SaveButton } from "@/components/save-button";
import { ErrorState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { CHAR3D_KIT, CHAR3D_PART, CHAR3D_PET, cleanLook, cleanThumb, lookKey, upgradeDraft, DRAFT_KIT, type Character3d, type Look, type RunnerPref } from "@/lib/characters-3d";
import { characterPart, petFile, createLook, LookError, saveLook, trashLook, type SavedLook } from "./store";
import { ShotDialog, type Shot } from "./photo-dialog";
import { RunLoader } from "./run-loader";

type Page = { get(): Look; thumb(): string; put(v: Look): void; start(): Look; mark(): void; say(t: string): void };
type Host = {
  slug: string; character: string; version: string; bytes: number; partSize: number; look: Look | null;
  pet: { key: string; version: string; load(): Promise<ArrayBuffer> };
  part(i: number): Promise<ArrayBuffer>; progress(p: number): void; setup(p: number): void; heavy(): void; ready(p: Page): void; fail(msg: string): void;
  changed(l: Look): void; save(): void; shot(s: Shot): void;
};
type FrameWindow = Window & { char3dOpen?: (h: Host) => void };

const draftKey = (c: string, id?: string | null) => `char3d-draft:${c}:${id ?? "new"}`;
/** kit = รุ่นของคลังชิ้นส่วน (2 = คลังรวม · 3 = ผม กระโปรง และของห้อยขยับแบบใหม่) */
type Draft = { look: Look; base: number; kit?: number };
const readDraft = (k: string, character: string): Draft | null => { try { const d = JSON.parse(localStorage.getItem(k) ?? "null"); const look = cleanLook(d?.look); return look ? { look: upgradeDraft(character, look, Number(d.kit) || 1, k.endsWith(":new")), base: Number(d.base) || 0 } : null; } catch { return null; } };
const writeDraft = (k: string, d: Draft | null) => { try { if (d) localStorage.setItem(k, JSON.stringify({ ...d, kit: DRAFT_KIT })); else localStorage.removeItem(k); } catch { /* ที่เก็บเต็ม/ปิดไว้ */ } };

export function CharacterEditor({ character, saved, count, canEdit, runners, onBack, onCreated }: {
  runners: RunnerPref; character: Character3d; saved: SavedLook | null; count: number; canEdit: boolean; onBack: () => void; onCreated: (id: string) => void;
}) {
  const t = useT(), toast = useToast();
  const { lang } = useLang();
  const fs = useFullscreenStage("characters3d_fullscreen", { hotkey: false });
  const frame = useRef<HTMLIFrameElement>(null), page = useRef<Page | null>(null);
  const [run, setRun] = useState(0);
  const [load, setLoad] = useState<{ pct: number; setup?: number; heavy?: boolean; ready: boolean; error: string | null }>({ pct: 0, ready: false, error: null });
  const [dirty, setDirty] = useState(false);
  const [leave, setLeave] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Shot | null>(null);
  /** ของล่าสุดในระบบ (หลังบันทึกแต่ละครั้ง) + ลุคที่ถือว่า "ยังไม่ได้แก้" */
  const base = useRef({ row: saved, key: "" });
  const saveRef = useRef<() => void>(() => {});
  const key = draftKey(character.key, saved?.id);
  const frameLang = useRef(lang === "en" ? "en" : "th");   // สลับภาษากลางทาง = ไม่โหลดกรอบใหม่ (งานที่ยังไม่บันทึกจะหาย) — เปิดครั้งหน้าได้ภาษาใหม่

  const onLoad = useCallback(() => {
    const win = frame.current?.contentWindow as FrameWindow | null;
    if (!win?.char3dOpen) { setLoad({ pct: 0, ready: false, error: "frame" }); return; }
    page.current = null;
    const row = base.current.row, draft = readDraft(key, character.key), useDraft = !!draft && (!row || draft.base === row.version);
    win.char3dOpen({
      slug: CHAR3D_KIT.key, character: character.key, version: CHAR3D_KIT.version, bytes: CHAR3D_KIT.bytes, partSize: CHAR3D_PART, look: useDraft ? draft!.look : row?.look ?? null,
      pet: { key: CHAR3D_PET.key, version: CHAR3D_PET.version, load: petFile },
      part: (i) => characterPart(i),
      progress: (pct) => setLoad((s) => ({ ...s, pct })),
      setup: (setup) => setLoad((s) => ({ ...s, setup })),
      heavy: () => setLoad((s) => ({ ...s, heavy: true })),
      ready: (p) => {
        page.current = p;
        base.current.key = lookKey(row ? row.look : p.start());
        const now = lookKey(p.get()), d = now !== base.current.key;
        setDirty(d); setLoad({ pct: 1, ready: true, error: null });
        if (useDraft && d) toast.action(t("เปิดงานที่ปรับค้างไว้ต่อให้แล้ว", "Picked up your unsaved changes"), t("เริ่มจากตัวเดิม", "Start over"), () => { p.put(row ? row.look : p.start()); }, { variant: "info" });
      },
      fail: (error) => setLoad((s) => ({ ...s, ready: false, error })),
      changed: (l) => { if (!page.current) return; const d = lookKey(l) !== base.current.key; setDirty(d); writeDraft(key, d ? { look: l, base: base.current.row?.version ?? 0 } : null); },
      save: () => saveRef.current(),
      shot: (s) => setPhoto(s),
    });
  }, [character, key, t, toast]);

  useEffect(() => {
    if (!dirty) return;
    const on = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", on);
    return () => window.removeEventListener("beforeunload", on);
  }, [dirty]);

  const done = (row: SavedLook, look: Look) => { base.current = { row, key: lookKey(look) }; page.current?.mark(); setDirty(lookKey(page.current?.get()) !== base.current.key); writeDraft(key, null); };
  const overwrite = async () => {
    const p = page.current, old = base.current.row; if (!p || !old) return;
    const look = p.get();
    try {
      const row = await saveLook(old.id, look, cleanThumb(p.thumb()), old.version);
      done(row, look);
      toast.undo(t("บันทึกแล้ว", "Saved"), async () => {
        try { const b = await saveLook(row.id, old.look, old.thumb, row.version); base.current = { row: b, key: lookKey(b.look) }; page.current?.put(b.look); }
        catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); if (e instanceof LookError && e.status === 409) setNaming(`${old.name} 2`); }
  };
  const create = async () => {
    const p = page.current, name = (naming ?? "").trim(); if (!p || !name) return;
    try {
      const look = p.get(), row = await createLook({ character: character.key, name, look, thumb: cleanThumb(p.thumb()) });
      writeDraft(key, null); setDirty(false); setNaming(null);
      toast.undo(t(`บันทึก "${name}" ไว้ในคลังแล้ว`, `Saved "${name}" to the gallery`), async () => { try { await trashLook(row.id, true); onBack(); } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } });
      onCreated(row.id);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };
  const askName = () => setNaming(saved ? `${saved.name} 2` : `${t(character.th, character.en)} ${count + 1}`);
  const save = () => (saved ? overwrite() : askName());
  saveRef.current = () => { if (canEdit && load.ready && naming === null && !photo && (dirty || !saved)) void save(); };
  /** เทียบสด ๆ ตอนกด — หน้าปั้นแจ้ง changed ช้ากว่ามือเล็กน้อย */
  const exit = () => { const p = page.current, d = p ? lookKey(p.get()) !== base.current.key : dirty; if (d) { setDirty(true); setLeave(true); } else onBack(); };

  const bar = load.pct * 0.7 + (load.heavy ? 0.29 : (load.setup ?? 0) * 0.25);   // โหลดไฟล์ 70% · เตรียมขึ้นจอ 30%
  const name = saved?.name ?? t(character.th, character.en);
  return (
    <FullscreenStage fs={fs} className="flex h-[calc(100dvh-7.5rem)] min-h-[560px] flex-col gap-2 p-2">
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" onClick={exit} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:arrow-left" /><span className="hidden sm:inline">{t("คลังตัวละคร", "Gallery")}</span></button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold text-slate-800">{name}</h1>
          <p className="truncate text-xs text-slate-500" role="status">{!load.ready ? "" : dirty ? t("ยังไม่ได้บันทึก", "Not saved yet") : saved ? t("บันทึกแล้ว", "Saved") : t("ตัวตั้งต้น", "Starter")}</p>
        </div>
        {!fs.phone && <button type="button" onClick={fs.toggle} aria-pressed={fs.on} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-600 hover:bg-slate-50"><Icon value={fs.on ? "i:minimize" : "i:maximize"} />{fs.on ? t("ออกเต็มจอ", "Exit full screen") : t("เต็มจอ", "Full screen")}</button>}
        {canEdit && saved && <button type="button" disabled={!load.ready} onClick={askName} className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"><span className="sm:hidden">{t("ตัวใหม่", "As new")}</span><span className="hidden sm:inline">{t("บันทึกเป็นตัวใหม่", "Save as new")}</span></button>}
        {canEdit && <SaveButton onSave={save} disabled={!load.ready || (!!saved && !dirty)} shortcut={naming === null && !photo} />}
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-200 bg-slate-200">
        <iframe key={run} ref={frame} onLoad={onLoad} src={`/char3d/${CHAR3D_KIT.key}/index.html?lang=${frameLang.current}`} title={t("หน้าปั้นตัวละคร 3D", "3D character maker")} className="absolute inset-0 h-full w-full border-0" allow="clipboard-write" />
        {!load.ready && (
          load.error ? <div className="absolute inset-0 flex items-center justify-center bg-slate-100 p-4"><ErrorState title={t("เปิดตัวละครไม่ได้", "Couldn't open the character")} hint={t("เช็กอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง", "Check your connection and try again")} onRetry={() => { setLoad({ pct: 0, ready: false, error: null }); setRun((n) => n + 1); }} /></div>
            : <RunLoader key={`load-${run}`} lead={character.key} runners={runners} value={bar} stage={load.pct < 1 ? "load" : "setup"} heavy={!!load.heavy} />
        )}
      </div>

      {naming !== null && (
        <ERPModal open size="sm" onClose={() => setNaming(null)} title={t("บันทึกเป็นตัวใหม่", "Save as a new character")}
          footer={<div className="flex justify-end"><SaveButton onSave={create} disabled={!naming.trim()} /></div>}>
          <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่อตัวละคร", "Character name")}</span>
            <input autoFocus maxLength={80} value={naming} onChange={(e) => setNaming(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm focus:border-blue-400 focus:outline-none" /></label>
        </ERPModal>
      )}
      {photo && <ShotDialog shot={photo} name={name} onClose={() => setPhoto(null)} />}
      <ConfirmDialog open={leave} onClose={() => setLeave(false)} title={t("ยังไม่ได้บันทึก", "Not saved yet")} message={t("ออกตอนนี้ ตัวในคลังจะยังเป็นแบบเดิม", "If you leave now, the gallery keeps the previous version.")}
        cancelText={t("อยู่ต่อ", "Stay")} confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} onConfirm={() => { writeDraft(key, null); setLeave(false); onBack(); }} />
    </FullscreenStage>
  );
}
