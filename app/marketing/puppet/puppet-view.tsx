"use client";
/** สตูดิโอขยับรูปวาด — รายการงานกลาง (สร้าง · เปิดไฟล์งาน · สำเนา · ลบลงถังขยะ/กู้คืน) → หน้าแก้ (?id=) */
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { MascotModeTabs } from "@/components/mascot-mode-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { buildDoc } from "@/lib/puppet2d/images";
import { localPuppets, markMoved, openLocal } from "@/lib/puppet2d/local";
import { PUPPET_EXT, copyPuppet, listPuppets, loadPuppet, readPuppetFile, restorePuppet, savePuppet, trashPuppet, type Opened, type PuppetRow } from "@/lib/puppet2d/store";
import { ImportModal } from "./import-modal";
import { Studio } from "./studio";
import { btnLine, btnMain, card } from "./ui";

export function PuppetView() {
  const t = useT(), router = useRouter(), id = useSearchParams().get("id"), { can, permsReady } = useAuth();
  const [fresh, setFresh] = useState<Opened | null>(null), [open, setOpen] = useState<Opened | null>(null), [err, setErr] = useState<string | null>(null);
  const last = useRef(id);
  useEffect(() => {
    let on = true; setErr(null);
    const left = !id && last.current; last.current = id;
    if (!id) { setOpen(null); if (left) setFresh(null); return; }   // ออกจากหน้าแก้ด้วยปุ่มย้อนของเบราว์เซอร์ → เปิดใหม่ต้องโหลดฉบับที่บันทึกแล้ว
    if (fresh?.id === id) { setOpen(fresh); return; }
    loadPuppet(id).then((p) => { if (on) setOpen(p); }).catch((e: Error) => on && setErr(e.message));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fresh]);
  if (!permsReady) return <LoadingState />;
  if (!can("tasks.view")) return <div className="p-8 text-sm text-[var(--ui-text-3)]">{t("คุณไม่มีสิทธิ์ใช้สตูดิโอขยับรูปวาด (ต้องมีสิทธิ์ดูงาน)", "You don't have access to this studio (task view permission needed)")}</div>;
  const canEdit = can("tasks.edit"), back = () => { setFresh(null); setOpen(null); router.push("/marketing/puppet"); };
  if (id) return err ? <ErrorState title={err} onRetry={back} /> : open?.id === id ? <Studio key={id} opened={open} canEdit={canEdit} onBack={back} onForked={(n) => { setFresh(null); setOpen(null); router.replace(`/marketing/puppet?id=${n}`); }} /> : <LoadingState />;
  return <List canEdit={canEdit} onOpen={(i) => router.push(`/marketing/puppet?id=${i}`)} onNew={(p) => { setFresh(p); router.push(`/marketing/puppet?id=${p.id}`); }} />;
}

function List({ canEdit, onOpen, onNew }: { canEdit: boolean; onOpen: (id: string) => void; onNew: (p: Opened) => void }) {
  const t = useT(), toast = useToast(), inp = useRef<HTMLInputElement>(null);
  const [trash, setTrash] = useState(false), [rows, setRows] = useState<PuppetRow[] | null>(null), [err, setErr] = useState<string | null>(null), [add, setAdd] = useState(false), [old, setOld] = useState<{ id: string; name: string }[]>([]), [moving, setMoving] = useState(false);
  const load = useCallback(() => { setErr(null); listPuppets(trash).then(setRows).catch((e: Error) => setErr(e.message)); }, [trash]);
  useEffect(() => { setRows(null); load(); }, [load]);
  useEffect(() => { localPuppets().then(setOld).catch(() => {}); }, []);   // งานรุ่นแรกที่ค้างในเบราว์เซอร์นี้
  const moveUp = async () => {
    setMoving(true); let n = 0;
    try { for (const o of old) { const p = await openLocal(o.id, crypto.randomUUID()); if (!p) continue; await savePuppet(p, p.thumb); await markMoved(o.id); n++; } toast.success(t(`ย้ายขึ้นที่เก็บกลางแล้ว ${n} ตัว`, `Moved ${n} character(s)`)); }
    catch (e) { toast.error(`${t("ย้ายไม่ครบ กดอีกครั้งเพื่อทำต่อ", "Not everything moved. Press again to continue.")} · ${(e as Error).message}`, { details: e }); }
    finally { setMoving(false); localPuppets().then(setOld).catch(() => {}); load(); }
  };
  const act = async (f: () => Promise<unknown>) => { try { await f(); load(); return true; } catch (e) { toast.error(t("ทำรายการไม่สำเร็จ", "That didn't work"), { details: e }); return false; } };
  const remove = async (r: PuppetRow) => { if (await act(() => trashPuppet(r.id))) toast.undo(t(`ลบ "${r.name}" ลงถังขยะแล้ว`, `Moved "${r.name}" to trash`), async () => { await act(() => restorePuppet(r.id)); }); };
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1"><h1 className="text-xl font-semibold text-[var(--ui-text)]">{t("ทำตัวละครขยับได้", "Mascot Studio")}</h1><p className="text-[13px] text-[var(--ui-text-3)]">{t("ใส่กระดูกให้รูปวาด แล้วต่อท่ากระโดด พับขา เต้น พูด ได้เหมือนแอนิเมชัน · เก็บที่กลาง เปิดได้ทุกเครื่อง", "Add bones to a drawing, then chain jumps, kicks, dances and speech. Saved centrally, open it on any computer.")}</p></div>
        <button className={btnLine} onClick={() => setTrash((v) => !v)} aria-pressed={trash}><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับไปงานทั้งหมด", "Back to characters") : t("ถังขยะ", "Trash")}</button>
        {canEdit && !trash && <><button className={btnLine} onClick={() => inp.current?.click()}><Icon name="folder-open" /> {t("เปิดไฟล์งาน", "Open project file")}</button><button className={btnMain} onClick={() => setAdd(true)}><Icon name="plus" /> {t("ตัวละครใหม่", "New character")}</button></>}
        <input ref={inp} type="file" accept={`${PUPPET_EXT},application/json`} className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const p = await readPuppetFile(f, crypto.randomUUID()).catch(() => null); if (p) onNew(p); else toast.error(t("ไฟล์นี้ไม่ใช่ไฟล์งานขยับรูปวาด หรือไฟล์เสีย", "Not a valid project file")); }} />
      </header>
      <MascotModeTabs mode="full" />
      {!trash && canEdit && old.length > 0 && <div className={`${card} flex flex-wrap items-center gap-3 p-3 text-[13px] text-[var(--ui-text)]`}><span className="min-w-0 flex-1">{t(`มี ${old.length} ตัวละครที่เก็บไว้เฉพาะในเบราว์เซอร์นี้`, `${old.length} character(s) are stored only in this browser`)}</span><button className={btnMain} disabled={moving} onClick={() => void moveUp()}><Icon name="upload" /> {moving ? t("กำลังย้าย…", "Moving…") : t("ย้ายขึ้นที่เก็บกลาง", "Move to central storage")}</button></div>}
      {err ? <ErrorState title={err} onRetry={load} /> : !rows ? <LoadingState variant="cards" /> : !rows.length ? (
        <EmptyState icon={<Icon name="man" size={32} />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีตัวละคร", "No characters yet")} hint={trash ? undefined : t("เริ่มจากไฟล์ PSD ที่แยกชั้น", "Start with a layered PSD")} onCreate={canEdit && !trash ? () => setAdd(true) : undefined} createLabel={t("ตัวละครใหม่", "New character")} />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{rows.map((r) => (
          <div key={r.id} className={`${card} overflow-hidden`}>
            <button type="button" disabled={trash} onClick={() => onOpen(r.id)} className="block w-full text-left">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.thumb ?? ""} alt="" className="aspect-square w-full bg-[var(--ui-page-2)] object-contain" />
              <div className="p-3"><div className="truncate text-[14px] font-semibold text-[var(--ui-text)]">{r.name}</div><div className="text-[12px] text-[var(--ui-text-3)]">{new Date(r.updated_at).toLocaleDateString(t("th-TH", "en-GB"))}{r.updated_by_name ? ` · ${r.updated_by_name}` : ""}</div></div>
            </button>
            {canEdit && <div className="flex gap-1 border-t border-[var(--ui-border-soft)] p-2">{trash
              ? <><button className={`${btnLine} flex-1`} onClick={() => void act(() => restorePuppet(r.id))}><Icon name="arrow-back-up" /> {t("กู้คืน", "Restore")}</button></>
              : <><button className={`${btnLine} flex-1`} onClick={() => void act(() => copyPuppet(r.id))}><Icon name="copy" /> {t("สำเนา", "Copy")}</button><button className={btnLine} aria-label={t("ลบ", "Delete")} title={t("ลบ (ลงถังขยะ)", "Delete (to trash)")} onClick={() => void remove(r)}><Icon name="trash" /></button></>}</div>}
          </div>))}</div>
      )}
      {add && <ImportModal title={t("ตัวละครใหม่", "New character")} onClose={() => setAdd(false)} onDone={(r) => { const b = buildDoc(r); onNew({ id: crypto.randomUUID(), name: r.name, doc: b.doc, srcs: b.srcs, rev: null }); }} />}
    </div>
  );
}
