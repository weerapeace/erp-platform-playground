"use client";

/** 🗂 งานภาพขยับที่บันทึกไว้ — เปิดทำต่อ · ทำสำเนา · ลบลงถังขยะ · กู้คืน */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { deletePromoProject, duplicatePromoProject, listRevealProjects, restorePromoProject } from "@/lib/promo-video/client";
import type { PromoProject } from "@/lib/promo-video/types";
import { r2ImageUrl } from "@/lib/r2-image";
import { itemKey } from "@/lib/studio-reveal";

export function RevealWorks({ canEdit, currentId, onOpen, onRemoved, onLoaded }: { canEdit: boolean; currentId: string | null; onOpen: (p: PromoProject) => void; onRemoved: (id: string) => void; /** รายการที่โหลดมา (ใช้รูปงานล่าสุดเป็นปกของแบบ) */ onLoaded?: (rows: PromoProject[]) => void }) {
  const t = useT();
  const toast = useToast();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<PromoProject[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const done = useRef(onLoaded); done.current = onLoaded;
  const load = useCallback(async () => { setErr(null); try { const r = await listRevealProjects(trash); setRows(r); if (!trash) done.current?.(r); } catch (e) { setErr((e as Error).message); } }, [trash]);
  useEffect(() => { setRows(null); void load(); }, [load]);
  const act = async (fn: () => Promise<void>) => { try { await fn(); await load(); } catch (e) { toast.error((e as Error).message); } };
  const shown = (rows ?? []).filter((r) => `${r.name} ${r.items.map((i) => i.code).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()));
  const B = "inline-flex items-center gap-1 text-[13px]";
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center gap-2"><h2 className="w-full text-sm font-semibold text-slate-700 sm:mr-2 sm:w-auto">{trash ? t("ถังขยะงานภาพขยับ", "Motion trash") : t("งานที่บันทึกไว้", "Saved work")}</h2>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาชื่องานหรือรหัสสินค้า", "Search by name or SKU")} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        {canEdit && <button type="button" onClick={() => setTrash((v) => !v)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"><Icon name={trash ? "arrow-left" : "trash"} /> {trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>}
      </div>
      {err ? <ErrorState title={t("โหลดงานไม่สำเร็จ", "Couldn't load your work")} hint={err} onRetry={() => void load()} /> : !rows ? <LoadingState rows={4} />
        : !shown.length ? <EmptyState icon={<Icon name="movie" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : q ? t("ไม่พบงาน ลองคำอื่น", "Nothing found. Try another word") : t("ยังไม่มีงานที่บันทึกไว้", "No saved work yet")} />
        : <ul className="divide-y divide-slate-100">{shown.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 py-2">
              <div className="flex shrink-0 -space-x-3">{r.items.slice(0, r.options.reveal?.n ?? 5).filter((i) => itemKey(i)).slice(0, 4).map((i, n) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={n} src={r2ImageUrl(itemKey(i), 120) ?? ""} alt="" loading="lazy" className="h-10 w-10 rounded-lg border border-white bg-slate-100 object-contain" />))}</div>
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-slate-800">{r.name}{r.id === currentId && <span className="ml-1.5 text-[12px] font-normal text-violet-700">{t("กำลังเปิดอยู่", "Open now")}</span>}</div>
                <div className="text-[12px] text-slate-500">{new Date(r.updated_at).toLocaleString(t("th-TH", "en-GB"), { dateStyle: "medium", timeStyle: "short" })} {r.updated_by_name ?? ""}</div></div>
              <div className="flex gap-3">
                {trash ? <button type="button" className={`${B} text-violet-700 hover:underline`} onClick={() => void act(async () => { await restorePromoProject(r.id); toast.success(t("กู้คืนแล้ว", "Restored")); })}>{t("กู้คืน", "Restore")}</button> : <>
                  <button type="button" className={`${B} font-medium text-violet-700 hover:underline`} onClick={() => onOpen(r)}>{t("เปิด", "Open")}</button>
                  {canEdit && <button type="button" className={`${B} text-slate-600 hover:underline`} onClick={() => void act(async () => { await duplicatePromoProject(r.id); toast.success(t("ทำสำเนาแล้ว", "Duplicated")); })}>{t("ทำสำเนา", "Duplicate")}</button>}
                  {canEdit && <button type="button" className={`${B} text-rose-600 hover:underline`} onClick={() => void act(async () => { await deletePromoProject(r.id); onRemoved(r.id); toast.undo(t("ย้ายเข้าถังขยะแล้ว", "Moved to trash"), async () => { await restorePromoProject(r.id); await load(); }); })}>{t("ลบ", "Delete")}</button>}
                </>}
              </div>
            </li>))}</ul>}
    </section>
  );
}
