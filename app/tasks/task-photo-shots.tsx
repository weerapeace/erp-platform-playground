"use client";
// ============================================================
// เช็กลิสต์รูปถ่ายในลิ้นชักงาน — ช็อตที่ต้องถ่ายตาม "หมวดกลางสำหรับลงขาย" ของ Parent ที่ผูกงาน (เจ้าของเลือก 2026-11-30)
//  • แต่ละช็อต: รูปตัวอย่าง (ตั้งที่ /tasks/settings แท็บ เช็กลิสต์รูปถ่าย) คู่กับรูปที่ถ่ายจริง · กดแถว = ดูเทียบใหญ่ + แนบ/ถ่ายรูป
//  • ติ๊กเอง หรือแนบรูปแรก = ติ๊กให้ · เอาติ๊กออก/ลบรูป ย้อนกลับได้ · ผลเก็บต่องาน (API /api/creative-tasks/[id]/photo-shots · ลงประวัติ)
//  • อยู่ในแท็บ "รูปที่ต้องถ่าย" ของลิ้นชักงาน · ไม่นับเข้าความพร้อมสินค้า · ไม่มีช็อตบังคับ (เจ้าของสั่ง 2026-11-30)
//  • onSummary = ตัวเลข ถ่ายแล้ว/ทั้งหมด (รวมทุก Parent) ไว้โชว์บนแท็บ
//  • กติกา lib/photo-shots · ช่องแนบรูป = ImageAttachKeys (ลากวาง/วาง/ถ่ายจากมือถือ)
// ============================================================
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuth, usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ImageAttachKeys } from "@/components/image-attach";
import { ImageLightbox } from "@/components/image-lightbox";
import { r2ImageUrl } from "@/lib/r2-image";
import { shotIssueKey, shotSummary, type ShotDef, type ShotState, type ShotStateMap } from "@/lib/photo-shots";

type ShotParent = { id: string; code: string; name: string; cover: string | null; category_id: string | null; category_name: string | null; shots: ShotDef[]; state: ShotStateMap };
export const PHOTO_SHOTS_CHANGED = "task-photo-shots-changed";

const thumb = (k: string, w = 120) => r2ImageUrl(k, w) ?? "";

export function TaskPhotoShots({ taskId, parentKey, onSummary }: { taskId: string; parentKey: string; onSummary?: (s: { done: number; total: number } | null) => void }) {
  const t = useT();
  const [parents, setParents] = useState<ShotParent[] | null>(null);
  const [err, setErr] = useState(false);
  const load = useCallback(() => {
    setErr(false);
    apiFetch(`/api/creative-tasks/${taskId}/photo-shots`).then((r) => r.json())
      .then((j) => { if (j.error) throw new Error(j.error); setParents((j.data?.parents ?? []) as ShotParent[]); })
      .catch(() => { setErr(true); setParents([]); });
  }, [taskId]);
  useEffect(() => { load(); }, [load, parentKey]);
  // ตัวเลขบนแท็บ — คำนวณจากผลที่โหลด + ฟังการติ๊กในลิ้นชัก (event PHOTO_SHOTS_CHANGED ส่ง state ล่าสุดมาด้วย)
  const [live, setLive] = useState<Record<string, ShotStateMap>>({});
  useEffect(() => { setLive({}); }, [taskId]);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ taskId?: string; parentId?: string; state?: ShotStateMap }>).detail; if (d?.taskId === taskId && d.parentId && d.state) setLive((m) => ({ ...m, [d.parentId!]: d.state! })); };
    window.addEventListener(PHOTO_SHOTS_CHANGED, on);
    return () => window.removeEventListener(PHOTO_SHOTS_CHANGED, on);
  }, [taskId]);
  const summaryRef = useRef(onSummary); summaryRef.current = onSummary;
  useEffect(() => {
    if (!parents) return;
    let done = 0, total = 0;
    for (const p of parents) { if (!p.shots.length) continue; const s = shotSummary(p.shots, p.id, live[p.id] ?? p.state); done += s.done; total += s.total; }
    summaryRef.current?.(parents.some((p) => p.shots.length) ? { done, total } : null);
  }, [parents, live]);
  if (err) return <p className="text-[11px] text-slate-400">{t("โหลดเช็กลิสต์รูปถ่ายไม่สำเร็จ — เปิดงานใหม่", "Couldn't load the photo checklist — reopen")} <button type="button" onClick={load} className="text-violet-600 underline">{t("ลองใหม่", "Retry")}</button></p>;
  if (!parents) return <div className="h-5 w-48 rounded bg-slate-100 animate-pulse" />;
  if (!parents.length) return null;
  return <div className="space-y-3">{parents.map((p) => <ParentShots key={p.id} taskId={taskId} parent={p} multi={parents.length > 1} />)}</div>;
}

function ParentShots({ taskId, parent, multi }: { taskId: string; parent: ShotParent; multi: boolean }) {
  const t = useT();
  const toast = useToast();
  const { user } = useAuth();
  const canEdit = usePermission("tasks.edit");
  const [state, setState] = useState<ShotStateMap>(parent.state);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [lb, setLb] = useState<{ urls: string[]; i: number } | null>(null);
  useEffect(() => { setState(parent.state); }, [parent.state]);

  const settingsHref = "/tasks/settings?tab=photo_shots";
  if (!parent.category_id) return (
    <p className="text-[11px] text-slate-400"><Icon value="i:camera" /> {multi ? `${parent.code}: ` : ""}{t("ยังไม่มีหมวดกลางสำหรับลงขาย — ตั้งหมวดที่ Parent SKU แล้วเช็กลิสต์รูปถ่ายจะขึ้นเอง", "No central listing category — set it on the Parent SKU to get the photo checklist")}</p>
  );
  if (!parent.shots.length) return (
    <p className="text-[11px] text-slate-400"><Icon value="i:camera" /> {multi ? `${parent.code}: ` : ""}{t(`หมวด "${parent.category_name ?? ""}" ยังไม่ตั้งเช็กลิสต์รูปถ่าย`, `"${parent.category_name ?? ""}" has no photo checklist yet`)} · <a href={settingsHref} className="text-violet-600 hover:underline">{t("ไปตั้ง", "Set it up")}</a></p>
  );

  const sum = shotSummary(parent.shots, parent.id, state);
  const pct = sum.total ? Math.round((sum.done / sum.total) * 100) : 0;

  /** บันทึกช็อต (optimistic) · คืน true เมื่อสำเร็จ */
  const write = async (shot: ShotDef, patch: { done?: boolean; image_keys?: string[] }): Promise<boolean> => {
    const k = shotIssueKey(parent.id, shot.id);
    const prev = state[k];
    const base: ShotState = prev ?? { done: false, image_keys: [], by: null, at: null };
    setState((s) => ({ ...s, [k]: { ...base, ...patch } }));
    setBusy(shot.id);
    try {
      const r = await apiFetch(`/api/creative-tasks/${taskId}/photo-shots`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_id: parent.id, shot_id: shot.id, actor: user?.name, ...patch }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      const next: ShotStateMap = { ...state, [k]: j.state as ShotState };
      setState((s) => ({ ...s, [k]: j.state as ShotState }));
      window.dispatchEvent(new CustomEvent(PHOTO_SHOTS_CHANGED, { detail: { taskId, parentId: parent.id, state: next } }));
      return true;
    } catch (e) {
      setState((s) => { const n = { ...s }; if (prev) n[k] = prev; else delete n[k]; return n; });
      toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed"));
      return false;
    } finally { setBusy(null); }
  };

  const toggle = async (shot: ShotDef) => {
    if (!canEdit) return;
    const was = state[shotIssueKey(parent.id, shot.id)]?.done === true;
    const ok = await write(shot, { done: !was });
    if (ok && was) toast.undo(t(`เอาติ๊ก "${shot.label}" ออกแล้ว`, `Unticked "${shot.label}"`), () => { void write(shot, { done: true }); });
  };
  const setImages = async (shot: ShotDef, keys: string[]) => {
    const cur = state[shotIssueKey(parent.id, shot.id)];
    const before = cur?.image_keys ?? [];
    const removed = before.filter((x) => !keys.includes(x));
    // แนบรูปแรก = ติ๊กให้ (ถ่ายแล้ว) · ลบรูปจนหมดไม่เอาติ๊กออกเอง
    const ok = await write(shot, { image_keys: keys, ...(keys.length && !before.length && !cur?.done ? { done: true } : {}) });
    if (ok && removed.length) toast.undo(t("ลบรูปแล้ว", "Photo removed"), () => { void write(shot, { image_keys: before }); });
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center gap-2 px-3 pt-2.5 text-xs">
        <Icon value="i:camera" className="text-slate-500" />
        <span className="font-medium text-slate-700 truncate">{t("รูปที่ต้องถ่าย", "Shots to take")} · {parent.code}{parent.category_name ? <span className="font-normal text-slate-400"> ({parent.category_name})</span> : null}</span>
        <span className={`ml-auto shrink-0 font-medium ${sum.done < sum.total ? "text-slate-600" : "text-emerald-600"}`}>{t(`ถ่ายแล้ว ${sum.done}/${sum.total}`, `Done ${sum.done}/${sum.total}`)}</span>
      </div>
      <div className="mx-3 mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
      <div className="mt-1 divide-y divide-slate-100">
        {parent.shots.map((s) => {
          const st = state[shotIssueKey(parent.id, s.id)];
          const done = st?.done === true;
          const imgs = st?.image_keys ?? [];
          const isOpen = open === s.id;
          return (
            <div key={s.id}>
              <div className="flex items-center gap-2 px-3 py-1.5 cursor-pointer hover:bg-slate-50" onClick={() => setOpen(isOpen ? null : s.id)}>
                <button type="button" disabled={!canEdit || busy === s.id} onClick={(e) => { e.stopPropagation(); void toggle(s); }}
                  className={`shrink-0 text-[20px] leading-none ${done ? "text-emerald-500" : "text-slate-300 hover:text-slate-400"} disabled:cursor-default`}
                  aria-label={done ? t("เอาติ๊กออก", "Untick") : t("ติ๊กว่าถ่ายแล้ว", "Mark as shot")}>
                  <Icon value={done ? "i:circle-check" : "i:circle"} />
                </button>
                {s.ref_keys[0]
                  ? /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={thumb(s.ref_keys[0])} alt="" title={t("รูปตัวอย่าง", "Reference")} className="h-9 w-9 shrink-0 rounded object-cover ring-2 ring-sky-200" />
                  : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-slate-50 text-[9px] text-slate-300">{t("ไม่มีตัวอย่าง", "no ref")}</span>}
                {imgs[0]
                  ? /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={thumb(imgs[0])} alt="" title={t("รูปที่ถ่าย", "Your photo")} className="h-9 w-9 shrink-0 rounded object-cover ring-2 ring-emerald-200" />
                  : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-dashed border-slate-300 text-slate-300"><Icon value="i:camera" /></span>}
                <div className="min-w-0 flex-1">
                  <div className={`truncate text-sm ${done ? "text-slate-400 line-through" : "text-slate-800"}`}>{s.label}{imgs.length > 1 ? <span className="ml-1 text-[10px] text-slate-400 no-underline">+{imgs.length - 1}</span> : null}</div>
                  {s.hint && <div className="truncate text-[11px] text-slate-400">{s.hint}</div>}
                </div>
                <Icon value={isOpen ? "i:chevron-up" : "i:chevron-down"} className="shrink-0 text-slate-300" />
              </div>
              {isOpen && (
                <div className="grid gap-3 bg-slate-50/70 px-3 py-2.5 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-sky-700">{t("รูปตัวอย่าง", "Reference")}</div>
                    {s.ref_keys.length ? (
                      <div className="grid grid-cols-3 gap-1.5">
                        {s.ref_keys.map((k, i) => (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img key={k} src={thumb(k, 400)} alt="" onClick={() => setLb({ urls: s.ref_keys.map((x) => r2ImageUrl(x, 1600) ?? ""), i })} className="aspect-square w-full cursor-zoom-in rounded-lg object-cover ring-1 ring-sky-200" />
                        ))}
                      </div>
                    ) : <p className="text-[11px] text-slate-400">{t("ยังไม่มีรูปตัวอย่าง", "No reference photo yet")} · <a href={settingsHref} className="text-violet-600 hover:underline">{t("เพิ่มที่หน้าตั้งค่า", "Add in settings")}</a></p>}
                    {s.hint && <p className="mt-1 text-[11px] text-slate-500">{s.hint}</p>}
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-medium text-emerald-700">{t("รูปที่ถ่าย", "Your photos")}{st?.by && done ? <span className="font-normal text-slate-400"> · {t("ติ๊กโดย", "by")} {st.by}</span> : null}</div>
                    <ImageAttachKeys value={imgs} onChange={(keys) => void setImages(s, keys)} folder="photo-shots" disabled={!canEdit || busy === s.id} library={false} />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <ImageLightbox images={(lb?.urls ?? []).map((url) => ({ url }))} index={lb ? lb.i : -1} onClose={() => setLb(null)} onIndex={(i) => setLb((x) => (x ? { ...x, i } : x))} />
    </div>
  );
}
