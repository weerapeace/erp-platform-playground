"use client";

/** 🧩 หนึ่งชุดในแท็บ Element: หัวชุด + ตารางชิ้น · ดูทุกชุด = โชว์ 12 ชิ้นแรก · เปิดชุดเดียว = ทั้งหมด + โยนรูปเพิ่มได้ */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ErrorState, SkeletonRows } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { ImageDropBox, useUploadResize } from "@/components/upload-resize";
import { r2ImageUrl } from "@/lib/r2-image";
import { pieceLabel, setLabel } from "@/lib/studio-elements";
import { usePieceCut } from "../ps-templates/album-pieces";
import { pieceBlob, uploadPicture } from "../ps-templates/cut-photo";
import { BTN } from "./piece-panel";
import { trashPiece, usePieces, type ElementSet, type Piece } from "./use-elements";

const FEW = 12, PAGE = 60;
export function PieceGrid({ rows, active, onPick }: { rows: Piece[]; active: string | null; onPick: (p: Piece) => void }) {
  const t = useT();
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(116px,1fr))]">
      {rows.filter((p) => p.r2_key).map((p) => { const n = pieceLabel(p), name = t(n.th, n.en); return (
        <button key={p.id} type="button" aria-pressed={active === p.id} onClick={() => onPick(p)} title={name} className={`min-w-0 rounded-xl border p-1.5 text-center ${active === p.id ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200 hover:border-violet-400"}`}>
          {/* พื้นเทากลาง — ชิ้นสีขาวและสีเงินมองเห็นทั้งคู่ */}
          <span className="flex aspect-square items-center justify-center rounded-lg bg-slate-400/60 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r2ImageUrl(p.r2_key, 300) ?? ""} alt="" loading="lazy" decoding="async" className="max-h-full max-w-full object-contain" /></span>
          <span className="block truncate pt-1 text-[12px] text-slate-600">{name}</span>
        </button>); })}
    </div>
  );
}

export function SetSection({ set, open, active, rev, can, onOpen, onPick, onUse, onRename, onTrash, onChanged }: {
  set: ElementSet; /** เปิดดูชุดนี้ชุดเดียว */ open: boolean; active: string | null; rev: number; can: { upload: boolean; manage: boolean; remove: boolean };
  onOpen: () => void; onPick: (p: Piece) => void; onUse: () => void; onRename: () => void; onTrash: () => void; onChanged: () => void;
}) {
  const t = useT(), toast = useToast(), name = setLabel(set.name), box = useRef<HTMLElement>(null), [near, setNear] = useState(open);
  const api = usePieces(set.id, "", open ? PAGE : FEW, rev, near, FEW);
  // โหลดเฉพาะชุดที่ใกล้ถึงจอ — มีกี่ชุดก็เปิดหน้าเร็วเท่าเดิม
  useEffect(() => {
    if (near || !box.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setNear(true); }, { rootMargin: "500px" });
    io.observe(box.current); return () => io.disconnect();
  }, [near]);
  const rz = useUploadResize("gift_card", { initial: 2400 }), [cut, setCut] = usePieceCut(), [saving, setSaving] = useState<string | null>(null);
  useEffect(() => {
    if (!saving) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", stop); return () => window.removeEventListener("beforeunload", stop);
  }, [saving]);
  const drop = async (files: File[]) => {
    const d = await rz.resolve(); if (!d) return;
    const ids: string[] = []; let fail = 0;
    for (let i = 0; i < files.length; i++) {
      setSaving(t(`กำลังเก็บ ${i + 1} จาก ${files.length}`, `Saving ${i + 1} of ${files.length}`));
      try { ids.push((await uploadPicture(await pieceBlob(files[i], cut, d), files[i].name.replace(/\.\w{3,4}$/, ""), t("อัปโหลดไม่สำเร็จ", "Upload failed"), set.id)).id); } catch { fail++; }
    }
    setSaving(null); onChanged();
    if (fail) toast.error(t(`เก็บไม่สำเร็จ ${fail} รูป ลองโยนใหม่เฉพาะรูปนั้น`, `${fail} couldn't be saved. Try those again`));
    if (ids.length) toast.undo(t(`เพิ่ม ${ids.length} ชิ้นแล้ว`, `Added ${ids.length}`), async () => { await Promise.all(ids.map((x) => trashPiece(x).catch(() => undefined))); onChanged(); });
  };
  return (
    <section ref={box} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold text-slate-800">{t(name.th, name.en)}</h2>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12px] text-slate-500">{t(`${set.count} ชิ้น`, `${set.count}`)}</span>
        <span className="flex-1" />
        {open && can.manage && <><button type="button" className={BTN} onClick={onRename}><Icon name="edit" /> {t("เปลี่ยนชื่อ", "Rename")}</button><button type="button" className={`${BTN} text-rose-600`} onClick={onTrash}><Icon name="trash" /> {t("ลบชุด", "Delete set")}</button></>}
        {set.count > 0 && <button type="button" className={BTN} onClick={onUse}><Icon name="image" /> {t("ใช้ชุดนี้ในเทมเพลต", "Use this set in a template")}</button>}
      </div>
      {open && can.upload && <div className="space-y-1">
        <ImageDropBox compact rz={rz} busy={!!saving} onFiles={(f) => void drop(f)} title={saving ?? t("โยนรูปเพิ่มในชุดนี้ (Ctrl+V ได้)", "Drop pictures into this set (or Ctrl+V)")} />
        <label className="inline-flex items-center gap-1.5 text-[13px] text-slate-600"><input type="checkbox" className="accent-violet-600" checked={cut} onChange={(e) => setCut(e.target.checked)} /> {t("ตัดพื้นหลังให้อัตโนมัติ", "Remove backgrounds automatically")}</label>
      </div>}
      {api.state === "error" ? <ErrorState title={t("โหลดชิ้นส่วนไม่สำเร็จ", "Couldn't load the elements")} onRetry={() => void api.load(0)} />
        : api.state === "loading" && !api.rows.length ? <SkeletonRows variant="cards" rows={3} />
        : !api.rows.length ? <p className="text-[13px] text-slate-500">{t("ชุดนี้ยังไม่มีชิ้นส่วน", "This set has no elements yet")}</p>
        : <PieceGrid rows={api.rows} active={active} onPick={onPick} />}
      {!open && set.count > FEW && <button type="button" className="text-[13px] font-medium text-violet-700 hover:underline" onClick={onOpen}>{t(`ดูทั้งหมด ${set.count} ชิ้น`, `See all ${set.count}`)}</button>}
      {open && api.more && <button type="button" className={`${BTN} w-full`} disabled={api.state === "loading"} onClick={() => void api.load(api.rows.length)}>{t("ดูเพิ่ม", "Show more")}</button>}
    </section>
  );
}
