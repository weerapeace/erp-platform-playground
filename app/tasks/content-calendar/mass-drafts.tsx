"use client";
/**
 * ดราฟต์ของแผน Mass (เจ้าของเลือก 2026-12-28 ข้อเสนอ 1)
 *   useMassDraft     เซฟอัตโนมัติ ~2.5 วินาทีหลังแก้ล่าสุด (เริ่มเมื่อกดเซฟเอง หรือมีแผนร่างแล้ว) · เซฟทีละครั้งไม่ซ้อน · เลข rev กันทับงานเพื่อน
 *   MassDraftsModal  แผนที่ทำค้าง: ทำต่อ · เปลี่ยนชื่อ · ทำสำเนา · ลบ (ย้อนได้/กู้คืนได้)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { askText } from "@/components/modal/ask-dialog";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import type { MassDraftRow, MassDraftSave } from "@/lib/marketing/mass-drafts";
import { listMassDrafts, postMassDraft, type ApiError } from "../data";

export type DraftState = "idle" | "saving" | "saved" | "error" | "conflict" | "not_ready";
type Snap = Omit<MassDraftSave, "id" | "rev">;
const AUTO_MS = 2500;

/** snap ต้องเป็นค่าเดิม (useMemo) ถ้าไม่มีอะไรเปลี่ยน · auto = เริ่มเซฟเองได้แม้ยังไม่เคยกดเซฟ */
export function useMassDraft(snap: Snap, auto: boolean) {
  const [meta, setMeta] = useState<{ id: string; rev: number } | null>(null);
  const [state, setState] = useState<DraftState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [by, setBy] = useState<string | null>(null);
  const metaRef = useRef(meta), snapRef = useRef(snap), savedRef = useRef<Snap | null>(null), stateRef = useRef(state);
  const adopt = useRef(false);   // เพิ่งเปิดดราฟต์ → หน้าจอตรงกับที่เซฟอยู่แล้ว ไม่ต้องเซฟซ้ำ
  const [, tick] = useState(0);
  const running = useRef<Promise<boolean> | null>(null);
  snapRef.current = snap;
  const put = (s: DraftState) => { stateRef.current = s; setState(s); };
  const putMeta = (m: { id: string; rev: number } | null) => { metaRef.current = m; setMeta(m); };

  /** เซฟจนตรงกับหน้าจอ · คืน true = เซฟแล้ว · asCopy = เซฟเป็นดราฟต์ใหม่ของเรา (ตอนมีคนอื่นแก้ชนกัน) */
  const save = useCallback(async (asCopy = false): Promise<boolean> => {
    if (running.current) await running.current;
    if (asCopy) putMeta(null);
    else if (stateRef.current === "conflict") return false;   // ห้ามทับงานคนอื่นเงียบ ๆ
    const job = (async () => {
      try {
        do {
          const s = snapRef.current, m = metaRef.current;
          put("saving");
          const r = await postMassDraft({ action: "save", ...s, ...(m ? { id: m.id, rev: m.rev } : {}) });
          putMeta({ id: r.id, rev: r.rev }); savedRef.current = s;
        } while (savedRef.current !== snapRef.current);
        put("saved"); setError(null);
        return true;
      } catch (e) {
        const x = e as ApiError;
        put(x.code === "conflict" ? "conflict" : x.code === "not_ready" ? "not_ready" : "error");
        setBy((x.data?.updated_by_name as string) ?? null); setError(x.message);
        return false;
      }
    })();
    running.current = job;
    const ok = await job;
    running.current = null;
    return ok;
  }, []);

  const on = !!meta || auto;
  const pending = on && savedRef.current !== snap;
  useEffect(() => {
    if (adopt.current) { adopt.current = false; savedRef.current = snap; tick((n) => n + 1); return; }
    if (!on || savedRef.current === snap || stateRef.current === "conflict" || stateRef.current === "not_ready") return;
    const id = setTimeout(() => { if (!running.current) void save(); }, AUTO_MS);
    return () => clearTimeout(id);
  }, [snap, on, save, meta]);

  /** ผูกกับดราฟต์ที่เพิ่งเปิด (null = เลิกผูก) — เรียกพร้อมการตั้งค่าหน้าจอในจังหวะเดียวกัน */
  const attach = (m: { id: string; rev: number } | null) => { putMeta(m && { ...m }); adopt.current = true; setError(null); put(m ? "saved" : "idle"); };
  /** เลขเซฟเปลี่ยนจากที่อื่นที่เราทำเอง (เปลี่ยนชื่อในรายการ) */
  const rebase = (rev: number) => { if (metaRef.current) putMeta({ ...metaRef.current, rev }); };
  return { id: meta?.id ?? null, state, error, by, pending, save, attach, rebase };
}

export function DraftStatus({ d, onReload }: { d: ReturnType<typeof useMassDraft>; onReload: () => void }) {
  const t = useT();
  if (d.state === "idle") return null;
  if (d.state === "conflict") return (
    <div className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <span className="min-w-0 flex-1"><Icon name="warning" /> {t(`${d.by || "คนอื่น"} แก้ดราฟต์นี้ไปแล้ว — ของคุณยังไม่ถูกเซฟ`, `${d.by || "Someone"} changed this draft — yours isn't saved yet`)}</span>
      <button type="button" onClick={() => void d.save(true)} className="h-8 rounded-lg border border-amber-300 bg-white px-3 text-xs">{t("เซฟของฉันเป็นสำเนา", "Save mine as a copy")}</button>
      <button type="button" onClick={onReload} className="h-8 rounded-lg border border-amber-300 bg-white px-3 text-xs">{t("โหลดฉบับล่าสุด", "Load the latest")}</button>
    </div>
  );
  if (d.state === "not_ready") return <span className="text-[11px] text-amber-700"><Icon name="warning" /> {t("ที่เก็บดราฟต์ยังไม่เปิดใช้ — ปิดหน้านี้แล้วแผนจะหาย", "Draft storage isn't on yet — closing loses the plan")}</span>;
  if (d.state === "error") return <button type="button" onClick={() => void d.save()} className="text-[11px] text-rose-600 underline" title={d.error ?? ""}>{t("เซฟดราฟต์ไม่สำเร็จ · ลองใหม่", "Draft not saved · retry")}</button>;
  return <span className="text-[11px] text-slate-500">{d.state === "saving" || d.pending ? t("กำลังเซฟดราฟต์…", "Saving draft…") : <><Icon name="done" /> {t("เซฟดราฟต์แล้ว", "Draft saved")}</>}</span>;
}

export function MassDraftsModal({ onClose, onOpen, brandName, currentId, onRemoved, onRenamed }: {
  onClose: () => void; onOpen: (id: string) => void; brandName: (id: string | null) => string; currentId: string | null; onRemoved: (id: string) => void; onRenamed: (r: MassDraftRow) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<MassDraftRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showOld, setShowOld] = useState(false);
  const load = useCallback(async () => { try { setRows(await listMassDrafts()); setErr(null); } catch (e) { setErr((e as ApiError).code === "not_ready" ? t("ที่เก็บดราฟต์ยังไม่เปิดใช้", "Draft storage isn't on yet") : (e as Error).message); } }, [t]);
  useEffect(() => { void load(); }, [load]);
  const run = async (body: Parameters<typeof postMassDraft>[0]) => { try { const r = await postMassDraft(body); await load(); return r; } catch (e) { toast.error((e as Error).message); return null; } };
  const open = (rows ?? []).filter((r) => !r.deleted_at && r.status === "open");
  const old = (rows ?? []).filter((r) => r.deleted_at || r.status === "done");
  const rename = async (r: MassDraftRow) => {
    const name = await askText({ title: t("เปลี่ยนชื่อดราฟต์", "Rename draft"), initial: r.name, required: true, rows: 1 });
    if (!name?.trim()) return;
    const x = await run({ action: "rename", id: r.id, name: name.trim() }); if (x) onRenamed(x);
  };
  const remove = async (r: MassDraftRow) => {
    if (!(await run({ action: "remove", id: r.id }))) return;
    onRemoved(r.id);
    toast.undo(t(`ลบดราฟต์ "${r.name}" แล้ว`, `Deleted "${r.name}"`), async () => { await run({ action: "restore", id: r.id }); });
  };
  const btn = "h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50";
  const card = (r: MassDraftRow) => (
    <div key={r.id} className={`rounded-xl border p-3 ${r.id === currentId ? "border-violet-300 bg-violet-50/40" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-center gap-x-2">
        <span className={`min-w-0 flex-1 truncate text-sm font-medium ${r.deleted_at ? "text-slate-400 line-through" : "text-slate-800"}`}>{r.name}</span>
        <span className="text-xs text-slate-500">{r.status === "done" ? t("ลงครบแล้ว", "All added") : r.post_count ? t(`รูปครบ ${r.ready_count}/${r.post_count}`, `Images ${r.ready_count}/${r.post_count}`) : t("ยังไม่ได้ร่าง", "Not drafted yet")}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-slate-500">{[brandName(r.brand_id), r.updated_by_name, new Date(r.updated_at).toLocaleString(t("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })].filter(Boolean).join(" · ")}</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {r.deleted_at ? <button type="button" onClick={() => void run({ action: "restore", id: r.id })} className={btn}>{t("กู้คืน", "Restore")}</button> : <>
          {r.status === "open" && <button type="button" onClick={() => onOpen(r.id)} className="h-8 rounded-lg bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-700">{t("ทำต่อ", "Continue")}</button>}
          <button type="button" onClick={() => void run({ action: "copy", id: r.id, name: t(`${r.name} (สำเนา)`, `${r.name} (copy)`) })} className={btn}>{t("ทำสำเนา", "Duplicate")}</button>
          <button type="button" onClick={() => void rename(r)} className={btn}>{t("เปลี่ยนชื่อ", "Rename")}</button>
          <button type="button" onClick={() => void remove(r)} className="h-8 rounded-lg border border-rose-200 px-2.5 text-xs text-rose-600 hover:bg-rose-50">{t("ลบ", "Delete")}</button></>}
      </div>
    </div>
  );
  return (
    <ERPModal open onClose={onClose} size="md" title={t("แผนที่ทำค้าง", "Plans in progress")} description={t("ทุกคนในทีมเปิดทำต่อกันได้", "Anyone on the team can continue these")}
      footer={<button type="button" onClick={onClose} className={`${btn} ml-auto h-9`}>{t("ปิด", "Close")}</button>}>
      {err ? <div className="space-y-2 py-6 text-center text-sm text-slate-600"><div>{err}</div><button type="button" onClick={() => void load()} className={btn}>{t("ลองใหม่", "Retry")}</button></div>
        : !rows ? <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100" />)}</div>
        : <div className="space-y-2">
          {open.map(card)}
          {!open.length && <div className="py-6 text-center text-sm text-slate-500">{t("ยังไม่มีแผนที่ทำค้าง — ตั้งโจทย์แล้วกดเซฟดราฟต์", "No plans yet — set a brief and save a draft")}</div>}
          {old.length > 0 && <button type="button" onClick={() => setShowOld((v) => !v)} className="text-xs text-slate-500">{showOld ? t("ซ่อนที่ลงครบ/ลบแล้ว", "Hide finished and deleted") : t(`ลงครบ/ลบแล้ว ${old.length} แผน`, `${old.length} finished or deleted`)}</button>}
          {showOld && old.map(card)}
        </div>}
    </ERPModal>
  );
}
