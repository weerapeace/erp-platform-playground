"use client";

// ============================================================
// แท็บ "คอนเทนต์" ในงาน (Task) — คอนเทนต์โซเชียลที่พ่วงกับงานนี้ (task_id)
// reuse ของกลางเดิม: ContentDrawer (แก้แคปชั่น/ตั้งเวลา/ฯลฯ) · 1 งาน → หลายคอนเทนต์
// เพิ่มได้ 2 ทาง (เจ้าของเลือก 2026-12-14): ① โพสต์จริง = ป๊อปสร้างคอนเทนต์ตัวเดียวกับปฏิทิน (ลงปฏิทินทันที · เวลาว่างแนะนำ)
//   ② มอบงาน/แผน = ป๊อปเพิ่มแผนตัวเดียวกับปฏิทิน + คนทำ · วันส่ง · แจ้งกระดิ่ง · รูปอ้างอิง/โน้ตจากกระดานบรีฟ
// แนบคอนเทนต์ที่มีอยู่ · ถอดออกจากงาน · ป้าย ในปฏิทิน/แผน/เลยกำหนด/คนทำ กันเพิ่มซ้ำ
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import dynamic from "next/dynamic";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { useCreativeOptions, platformLabel } from "./use-options";
import { askConfirm } from "@/components/modal/ask-dialog";
import { type PushToast, useToast } from "@/components/toast";
import {
  CONTENT_STATUS_META, CONTENT_DONE, contentStatusLabel,
  listContent, updateContent, type TaskParentRef,
  type ContentItem, type ContentStatus, type BrandOption, postTypeLabel,
} from "./data";

import { loadBriefBoardItems } from "./brief-board-items";
import { noteToText } from "@/lib/rich-note";
import { findJobType } from "@/lib/content-job-types";
import { JobTypeTag, useJobTypes } from "./content-calendar/plan-cards/job-types";
import type { PlanTaskSource } from "./content-calendar/plan-cards/plan-modal";
import type { ContentCreatePreset } from "./content/content-create-modal";
import { todayBangkok } from "@/lib/date";
import { r2ImageUrl } from "@/lib/r2-image";
import { TASK_CONTENT_CHANGED } from "@/lib/task-content-events";

const ContentCreateModal = dynamic(() => import("./content/content-create-modal").then((m) => m.ContentCreateModal), { ssr: false });
const PlanModal = dynamic(() => import("./content-calendar/plan-cards/plan-modal").then((m) => m.PlanModal), { ssr: false });
const ContentDrawer = dynamic(() => import("./content/content-drawer").then((m) => m.ContentDrawer), { ssr: false });
type ToastFn = PushToast;   // ชนิดกลาง (components/toast)

function StatusChip({ status }: { status: ContentStatus }) {
  useT();   // subscribe ภาษา
  const m = CONTENT_STATUS_META[status] ?? CONTENT_STATUS_META.draft;
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border ${m.cls}`}><span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />{contentStatusLabel(status)}</span>;
}

export function TaskContentTab({ taskId, brandId, brands, pushToast, taskTitle, taskParent, compact = false, onChanged }: {
  /** Parent SKU ตัวแรกของงาน — เติมสินค้าให้ตอนเพิ่มคอนเทนต์/แผน */
  taskParent?: TaskParentRef | null;
  taskId: string; brandId: string | null; brands: BrandOption[]; pushToast: ToastFn;
  /** ชื่องาน (ตั้งชื่อคอนเทนต์ที่สร้างจากกระดานบรีฟ) */
  taskTitle?: string;
  /** โหมดย่อ = กล่องรายการคอนเทนต์บนสุดของลิ้นชักงาน (คู่กับ Parent SKU · เจ้าของเลือก 2026-11-22) — เปลี่ยนสถานะจากรายการได้ */
  compact?: boolean;
  /** แจ้งหน้าแม่เมื่อรายการ/สถานะคอนเทนต์เปลี่ยน (ให้แถบความคืบหน้าคำนวณใหม่) */
  onChanged?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const { platforms } = useCreativeOptions();
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);

  const onChangedRef = useRef(onChanged); onChangedRef.current = onChanged;
  const loadedOnce = useRef(false);
  const load = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    try { setItems(await listContent({ task_id: taskId })); if (loadedOnce.current) onChangedRef.current?.(); loadedOnce.current = true; } catch (e) { pushToast("error", (e as Error).message); }
    finally { setLoading(false); }
  }, [taskId, pushToast]);
  useEffect(() => { loadedOnce.current = false; load(); }, [load]);
  // คอนเทนต์ถูกสร้าง/เปลี่ยนจากที่อื่น (เช่น กระดานบรีฟ) → โหลดรายการใหม่
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<{ taskId?: string }>).detail?.taskId === taskId) void load(); };
    window.addEventListener(TASK_CONTENT_CHANGED, on);
    return () => window.removeEventListener(TASK_CONTENT_CHANGED, on);
  }, [taskId, load]);

  // เปลี่ยนสถานะจากรายการ (โหมดย่อ) + ปุ่มย้อนกลับในแจ้งผล · ประวัติ (audit) บันทึกฝั่ง server
  const changeStatus = async (c: ContentItem, to: ContentStatus) => {
    if (to === c.status) return;
    const from = c.status;
    setItems((xs) => xs.map((x) => (x.id === c.id ? { ...x, status: to } : x)));
    try {
      await updateContent(c.id, { status: to }); await load();
      toast.undo(t(`"${c.title}" → ${contentStatusLabel(to)}`, `"${c.title}" → ${contentStatusLabel(to)}`), async () => {
        try { await updateContent(c.id, { status: from }); await load(); } catch (e) { pushToast("error", (e as Error).message); }
      });
    } catch (e) { pushToast("error", (e as Error).message); await load(); }
  };

  // ① โพสต์จริง — ป๊อปสร้างคอนเทนต์ตัวเดียวกับปฏิทิน (ผูกงาน · แบรนด์/ชื่อ/สินค้าจากงาน · วันนี้ + เวลาว่างแนะนำ)
  const [realOpen, setRealOpen] = useState(false);
  const parentVal = useMemo(() => (taskParent ? { id: taskParent.id, code: taskParent.code ?? "", name: taskParent.name ?? "" } : null), [taskParent]);
  const realPreset = useMemo<ContentCreatePreset>(() => ({
    title: taskTitle ?? "", ...(parentVal ? { parent: parentVal } : {}), linkTask: { id: taskId, label: taskTitle ?? "" },
  }), [taskId, taskTitle, parentVal]);
  // เตือนกันซ้ำ: งานนี้มีโพสต์จริง (ไม่ใช่แผน/ยกเลิก) ช่องทางเดียวกัน วันเดียวกันแล้ว — ยังสร้างต่อได้
  const dupWarn = useCallback((f: { platforms: string[]; scheduled_at: string }) => {
    const day = (f.scheduled_at || "").slice(0, 10);
    if (!day || !f.platforms.length) return null;
    const hit = items.find((c) => !c.plan_state && c.status !== "cancelled" && (c.scheduled_at ?? "").slice(0, 10) === day && (c.platforms ?? []).some((p) => f.platforms.includes(p)));
    if (!hit) return null;
    const same = (hit.platforms ?? []).filter((p) => f.platforms.includes(p)).map((p) => platformLabel(p)).join(", ");
    return t(`งานนี้มีโพสต์ ${same} วันเดียวกันอยู่แล้ว ("${hit.title}") — ยังสร้างต่อได้`, `This task already has a ${same} post that day ("${hit.title}") — you can still create it`);
  }, [items, t]);

  // ② มอบงาน/แผน — ป๊อปเพิ่มแผนตัวเดียวกับปฏิทิน + เติมบรีฟ/รูปอ้างอิงจากกระดานบรีฟ
  const [planSrc, setPlanSrc] = useState<PlanTaskSource | null>(null);
  const [prepping, setPrepping] = useState(false);
  const openPlan = async () => {
    setPrepping(true);
    let brief = ""; let refImages: { key: string; url: string }[] = [];
    try {
      const b = await loadBriefBoardItems(taskId);
      brief = b.notes.map((n) => n.text).join("\n").trim();
      refImages = b.images.map((x) => ({ key: x.r2_key, url: r2ImageUrl(x.r2_key, 200) ?? "" }));
    } catch { /* กระดานบรีฟโหลดไม่ได้ = เปิดป๊อปโดยไม่เติมบรีฟ */ }
    setPrepping(false);
    setPlanSrc({ id: taskId, title: taskTitle ?? "", brand_id: brandId, parent: parentVal, brief, refImages });
  };
  const emptyTargets = useCallback(() => [], []);

  const detach = async (c: ContentItem) => {
    if (!(await askConfirm({ title: t(`ถอด "${c.title}" ออกจากงานนี้? (คอนเทนต์ไม่ถูกลบ)`, `Remove "${c.title}" from this task? (content is kept)`), variant: "danger" }))) return;
    try { await updateContent(c.id, { task_id: null }); await load(); pushToast("info", t("ถอดออกจากงานแล้ว", "Removed from task")); }
    catch (e) { pushToast("error", (e as Error).message); }
  };

  const live = items.filter((c) => c.status !== "cancelled");
  const [showCancelled, setShowCancelled] = useState(false);
  const doneCount = live.filter((c) => CONTENT_DONE.has(c.status)).length;

  return (
    <div className={compact ? "space-y-1.5" : "p-5 space-y-3"}>
      {compact ? (<>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-slate-400">{t("คอนเทนต์", "Content")}{live.length > 0 && <> · <span className={doneCount === live.length ? "text-emerald-600 font-medium" : "text-slate-600 font-medium"}>{doneCount}/{live.length}</span> {t("พร้อม", "ready")}</>}</span>
          <span className="ml-auto inline-flex items-center gap-1">
            <button onClick={() => setRealOpen(true)} title={t("เพิ่มโพสต์จริง — ลงปฏิทินคอนเทนต์ทันที (ผูกงานนี้)", "Add a real post — goes on the content calendar now (linked to this task)")} className="h-6 px-2 inline-flex items-center gap-1 text-[11px] text-white bg-violet-600 rounded-md hover:bg-violet-700"><Icon value="i:calendar-plus" />{t("โพสต์จริง", "Real post")}</button>
            <button onClick={() => void openPlan()} disabled={prepping} title={t("มอบงาน/เพิ่มแผน — การ์ดเส้นประในปฏิทิน + คนทำ · วันส่ง · แจ้งเตือน (เติมบรีฟ/รูปจากกระดานบรีฟ)", "Assign / add a plan — dashed calendar card + assignee, due date, notification (brief board prefilled)")} className="h-6 px-2 inline-flex items-center gap-1 text-[11px] text-violet-800 border border-dashed border-violet-400 bg-white rounded-md hover:bg-violet-50 disabled:opacity-60"><Icon value="i:user-share" />{prepping ? "…" : t("มอบงาน/แผน", "Assign/plan")}</button>
            <button onClick={() => setAttachOpen(true)} title={t("แนบคอนเทนต์ที่มีอยู่", "Attach existing content")} aria-label={t("แนบคอนเทนต์ที่มีอยู่", "Attach existing content")} className="h-6 px-2 text-[11px] text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50"><Icon value="i:link" /></button>
          </span>
        </div>
        {loading ? <div className="h-16 rounded-lg bg-slate-100 animate-pulse" />
          : live.length === 0 && !showCancelled ? <p className="rounded-lg border border-dashed border-slate-200 px-3 py-3 text-center text-xs text-slate-400">{t("ยังไม่มีคอนเทนต์ — กด โพสต์จริง หรือ มอบงาน/แผน", "No content yet — add a real post or assign a plan")}</p>
          : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {(showCancelled ? items : live).map((c) => (
                <div key={c.id} className={`flex items-center gap-2 px-2.5 py-1.5 ${c.status === "cancelled" ? "opacity-50" : ""}`}>
                  <button onClick={() => setOpenId(c.id)} className="min-w-0 flex-1 text-left text-[13px] text-slate-700 hover:text-violet-700" title={c.title}>
                    <span className="block truncate">{c.title}</span>
                    <BriefPeek c={c} />
                  </button>
                  <CalBadges c={c} />
                  <select value={c.status} onChange={(e) => void changeStatus(c, e.target.value as ContentStatus)} aria-label={t("สถานะคอนเทนต์", "Content status")}
                    className={`h-6 shrink-0 rounded-full border px-2 text-[11px] font-medium focus:outline-none focus:ring-2 focus:ring-violet-200 ${(CONTENT_STATUS_META[c.status] ?? CONTENT_STATUS_META.draft).cls}`}>
                    {(Object.keys(CONTENT_STATUS_META) as ContentStatus[]).map((k) => <option key={k} value={k}>{contentStatusLabel(k)}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
        {/* คอนเทนต์ที่ยกเลิก ซ่อนไว้ กดดูได้ (เจ้าของเลือก 2026-11-22) */}
        {!loading && items.length > live.length && (
          <button type="button" onClick={() => setShowCancelled((v) => !v)} className="text-[11px] text-slate-400 hover:text-slate-600">
            {showCancelled ? t("▴ ซ่อนที่ยกเลิกแล้ว", "▴ Hide cancelled") : t(`▸ ยกเลิกแล้ว ${items.length - live.length} (ซ่อนไว้)`, `▸ ${items.length - live.length} cancelled (hidden)`)}
          </button>
        )}
      </>) : (<>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-700">📱 {t("คอนเทนต์ของงานนี้", "Content for this task")} ({items.length})</p>
        <div className="flex items-center gap-2">
          <button onClick={() => setAttachOpen(true)} className="h-8 px-3 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">🔗 {t("แนบที่มีอยู่", "Attach existing")}</button>
          <button onClick={() => void openPlan()} disabled={prepping} className="h-8 px-3 inline-flex items-center gap-1 text-xs font-medium text-violet-800 border border-dashed border-violet-400 bg-white rounded-lg hover:bg-violet-50 disabled:opacity-60"><Icon value="i:user-share" />{t("มอบงาน/แผน", "Assign/plan")}</button>
          <button onClick={() => setRealOpen(true)} className="h-8 px-3 inline-flex items-center gap-1 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700"><Icon value="i:calendar-plus" />{t("โพสต์จริง", "Real post")}</button>
        </div>
      </div>

      {loading ? <div className="py-10 text-center text-slate-400 text-sm">{t("กำลังโหลด...", "Loading...")}</div>
        : items.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-xl p-8 text-center">
            <div className="text-3xl mb-1">📱</div>
            <p className="text-sm text-slate-500">{t("ยังไม่มีคอนเทนต์พ่วงงานนี้", "No content linked to this task yet")}</p>
            <button onClick={() => setRealOpen(true)} className="mt-3 h-9 px-4 bg-violet-50 text-violet-700 text-sm font-medium rounded-lg hover:bg-violet-100">＋ {t("โพสต์จริง", "Real post")}</button>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((c) => (
              <div key={c.id} className="border border-slate-200 rounded-lg p-3 hover:border-violet-300 transition-colors">
                <div className="flex items-start justify-between gap-2">
                  <button onClick={() => setOpenId(c.id)} className="min-w-0 text-left flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <StatusChip status={c.status} />
                      <span className="font-mono text-[10px] text-slate-400">{c.content_no}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-800 leading-snug line-clamp-2">{c.title}</p>
                    <BriefPeek c={c} />
                    <div className="flex flex-wrap items-center gap-1 mt-1.5">
                      {(c.platforms ?? []).map((p) => <span key={p} className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">{platformLabel(p)}</span>)}
                      {c.post_type && <span className="text-[10px] text-slate-400">· {postTypeLabel(c.post_type)}</span>}
                      <CalBadges c={c} />
                    </div>
                  </button>
                  <button onClick={() => detach(c)} title={t("ถอดออกจากงาน", "Remove from task")} className="text-slate-300 hover:text-red-500 text-sm shrink-0">⊘</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </>)}

      {/* ① โพสต์จริง (ป๊อปกลางตัวเดียวกับปฏิทิน) */}
      {realOpen && <ContentCreateModal open onClose={() => setRealOpen(false)} brands={brands} campaigns={[]} defaultBrandId={brandId} defaultDate={todayBangkok()}
        preset={realPreset} pushToast={pushToast} warn={dupWarn}
        onCreated={async (r) => { setRealOpen(false); await load(); setOpenId(r.id); }} />}
      {/* ② มอบงาน/แผน (ป๊อปเพิ่มแผนตัวเดียวกับปฏิทิน) */}
      {planSrc && <PlanModal open onClose={() => setPlanSrc(null)} task={planSrc} defaultBrandId={brandId} brands={brands} platforms={platforms} targets={emptyTargets}
        onSaved={async (r) => {
          setPlanSrc(null); await load();
          pushToast("success", r.real ? t("บันทึกเป็นโพสต์จริงแล้ว — อยู่ในปฏิทินคอนเทนต์", "Saved as a real post — it is on the content calendar") : t("บันทึกแผนแล้ว — เป็นการ์ดเส้นประในปฏิทิน", "Plan saved — it shows as a dashed card on the calendar"));
        }} />}

      {/* แนบคอนเทนต์ที่มีอยู่ (ยังไม่ผูกงาน) */}
      {attachOpen && <AttachContentModal onClose={() => setAttachOpen(false)} onAttached={async () => { setAttachOpen(false); await load(); }} taskId={taskId} pushToast={pushToast} />}

      {/* แก้คอนเทนต์ — ของกลาง ContentDrawer */}
      {openId && <ContentDrawer contentId={openId} brands={brands} onClose={() => setOpenId(null)} onChanged={load} pushToast={pushToast} />}
    </div>
  );
}

// บรีฟของแผน/คอนเทนต์ที่มอบให้คนทำ (ข้อความย่อ + รูปอ้างอิงเล็ก) — เจ้าของเลือก 2026-12-15 ข้อ 7
function BriefPeek({ c }: { c: ContentItem }) {
  const { all: jobTypes } = useJobTypes();
  const jt = findJobType(jobTypes, c.job_type);
  const text = c.brief ? noteToText(c.brief).replace(/\s+/g, " ").trim() : "";
  const keys = c.ref_image_keys ?? [];
  if (!text && !keys.length && !jt) return null;
  return (
    <span className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500" title={text || undefined}>
      {jt && <JobTypeTag jt={jt} size="xs" />}
      {keys.slice(0, 3).map((k) => <img key={k} src={r2ImageUrl(k, 80) ?? ""} alt="" className="h-5 w-5 shrink-0 rounded object-cover border border-slate-200" />)}
      {keys.length > 3 && <span className="shrink-0 text-[10px] text-slate-400">+{keys.length - 3}</span>}
      {text && <span className="truncate">{text}</span>}
    </span>
  );
}

// ป้ายในรายการ (กันเพิ่มซ้ำ): ในปฏิทิน วัน·เวลา / แผน (เส้นประ) / แผนเลยกำหนด (แดง) / คนทำ · วันส่ง
const thDay = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }); };
function CalBadges({ c }: { c: ContentItem }) {
  const t = useT();
  const today = todayBangkok();
  const day = c.scheduled_at ? c.scheduled_at.slice(0, 10) : null;
  const time = c.scheduled_at && c.scheduled_at.length >= 16 ? c.scheduled_at.slice(11, 16) : "";
  const who = c.assignees?.[0]?.name || c.assignee_label || null;
  const badge = "inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium";
  let main: React.ReactNode = null;
  if (c.plan_state === "plan") {
    const late = (!!day && day < today) || (!!c.due_date && c.due_date < today);
    main = <span className={`${badge} border border-dashed ${late ? "border-rose-400 bg-rose-50 text-rose-700" : "border-violet-400 bg-violet-50 text-violet-800"}`} title={t("แผน — เปลี่ยนเป็นของจริงได้ในปฏิทิน", "Plan — make it real on the calendar")}>
      {late ? t("แผนเลยกำหนด", "Plan overdue") : t("แผน", "Plan")}{day ? ` · ${thDay(day)}` : ""}</span>;
  } else if (day && c.status !== "cancelled") {
    main = <a href={`/tasks/content-calendar?content=${c.id}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className={`${badge} bg-emerald-50 text-emerald-800 hover:bg-emerald-100`} title={t("เปิดในปฏิทินคอนเทนต์", "Open in the content calendar")}>
      <Icon value="i:calendar" size={10} />{t("ในปฏิทิน", "On calendar")} {thDay(day)}{time ? ` ${time}` : ""}</a>;
  }
  return (<>
    {main}
    {(who || c.due_date) && <span className={`${badge} bg-slate-100 text-slate-600`}>{who ? <><Icon value="i:user" size={10} />{who}</> : null}{c.due_date ? `${who ? " · " : ""}${t("ส่ง", "due")} ${thDay(c.due_date)}` : ""}</span>}
  </>);
}

// เลือกคอนเทนต์ที่ยังไม่ผูกงาน มาแนบกับงานนี้
function AttachContentModal({ taskId, onClose, onAttached, pushToast }: { taskId: string; onClose: () => void; onAttached: () => void; pushToast: ToastFn }) {
  const t = useT();
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { (async () => { setLoading(true); try { setItems(await listContent({ unlinked: true })); } catch (e) { pushToast("error", (e as Error).message); } finally { setLoading(false); } })(); }, [pushToast]);
  const shown = items.filter((c) => !q.trim() || `${c.content_no ?? ""} ${c.title}`.toLowerCase().includes(q.trim().toLowerCase()));
  const attach = async (c: ContentItem) => {
    setBusy(c.id);
    try { await updateContent(c.id, { task_id: taskId }); pushToast("success", t("แนบคอนเทนต์แล้ว", "Content attached")); onAttached(); }
    catch (e) { pushToast("error", (e as Error).message); } finally { setBusy(null); }
  };

  return (
    <ERPModal open onClose={onClose} title={t("แนบคอนเทนต์ที่มีอยู่", "Attach existing content")} size="md"
      footer={<button onClick={onClose} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ปิด", "Close")}</button>}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาคอนเทนต์...", "Search content...")} className="w-full h-9 border border-slate-200 rounded-lg px-3 text-sm mb-3" />
      {loading ? <div className="py-8 text-center text-slate-400 text-sm">{t("กำลังโหลด...", "Loading...")}</div>
        : shown.length === 0 ? <div className="py-8 text-center text-slate-400 text-sm">{t("ไม่มีคอนเทนต์ลอย (ที่ยังไม่ผูกงาน)", "No unlinked content available")}</div>
        : (
          <div className="space-y-1.5 max-h-[50vh] overflow-y-auto">
            {shown.map((c) => (
              <div key={c.id} className="flex items-center gap-2 border border-slate-100 rounded-lg px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-700 truncate">{c.title}</p>
                  <span className="font-mono text-[10px] text-slate-400">{c.content_no}</span>
                </div>
                <button onClick={() => attach(c)} disabled={busy === c.id} className="h-8 px-3 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50 shrink-0">{busy === c.id ? "..." : t("แนบ", "Attach")}</button>
              </div>
            ))}
          </div>
        )}
    </ERPModal>
  );
}
