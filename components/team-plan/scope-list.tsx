"use client";
/**
 * 📋 แผงแผนงานผูกเรื่อง (ของกลาง · เจ้าของเลือก 2026-12-14 แคนวาสวางแผน ข้อ 6) — เช็กลิสต์แผนงานทีมของ "ชุดเรื่อง" หนึ่ง (เช่น กล่องบนแคนวาส Workflow)
 *   ข้อมูล = แผนงานทีมเดิม (/api/team-plan · ไม่มีตารางใหม่) · ผูกด้วย metadata.plan.linked ชนิด kind (หรือสร้างจากที่นี่ = ลิงก์ "มาจาก" ของเรื่องนั้น)
 *   ทำได้: เพิ่มเร็ว (พิมพ์ + Enter) · ติ๊กเสร็จ/ยกเลิกติ๊ก (ย้อนได้) · ย้ายไปเรื่องอื่นในชุด · แก้เต็มในป๊อปแผนงานเดิม · ลบ (ย้อนได้ = สร้างคืน)
 *   ใช้: <PlanScopeList kind="workflow_step" targets={[{ id: "task:doing", label: "กำลังทำ" }]} focus="task:doing" person={{ id, name }} onCounts={…} />
 *   ใช้ที่: /tasks/workflow (แผงขวาของแคนวาส) · ห้ามใช้: หน้าแผนงานเต็ม → TeamPlanBoard
 */
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import dynamic from "next/dynamic";

import Link from "next/link";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { createPlanItem, deletePlanItem, listPlanItems, patchPlanItem } from "@/lib/team-plan-client";
import { PRIORITY_META, isOverdue, isPlanDone, linkedHref, planTargetOf, type PlanItem, type Priority } from "@/lib/team-plan";

const PlanEditModal = dynamic(() => import("./edit-modal").then((m) => m.PlanEditModal), { ssr: false });

export type PlanScopeTarget = { id: string; label: string };
/** ข้อมูลแผนงานที่หน้าแม่ถือเอง (แชร์กับแคนวาส — ติ๊กที่ไหนก็ตรงกัน) · ไม่ส่ง = โหลดเอง */
export type PlanScopeStore = { items: PlanItem[] | null; setItems: Dispatch<SetStateAction<PlanItem[] | null>>; reload: () => void; err?: boolean };
const PRIORITY_EN: Record<Priority, string> = { urgent: "Urgent", high: "High", normal: "Normal", low: "Low" };

export function PlanScopeList({ kind, targets, focus, person, onCounts, title, store }: {
  /** ชนิดของที่ผูก (lib/team-plan PLAN_LINK_KINDS) */
  kind: string;
  /** เรื่องทั้งหมดในชุด (id ตามชนิด kind) */
  targets: PlanScopeTarget[];
  /** เรื่องที่เลือกอยู่ (null = ทั้งชุด) — เพิ่มใหม่ไปที่เรื่องนี้ */
  focus: string | null;
  /** กรองเฉพาะงานของคนนี้ + เพิ่มใหม่มอบให้คนนี้ */
  person?: { id: string; name: string } | null;
  /** จำนวนงานที่ยังไม่เสร็จต่อเรื่อง (ป้ายบนแคนวาส) */
  onCounts?: (c: Record<string, number>) => void;
  title?: string;
  store?: PlanScopeStore;
}) {
  const t = useT();
  const toast = useToast();
  const { user, can } = useAuth();
  const canAdd = can("tasks.create"), canEdit = can("tasks.edit");
  const [own, setOwn] = useState<PlanItem[] | null>(null);
  const [ownErr, setErr] = useState(false);
  const items = store ? store.items : own, setItems = store ? store.setItems : setOwn, err = store ? !!store.err : ownErr;
  const [text, setText] = useState("");
  const [target, setTarget] = useState<string>(focus ?? targets[0]?.id ?? "");
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<PlanItem | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (focus) setTarget(focus); }, [focus]);

  const reload = store?.reload;
  const load = useCallback(() => { if (reload) { reload(); return; } setErr(false); listPlanItems().then(setOwn).catch(() => { setErr(true); setOwn([]); }); }, [reload]);
  useEffect(() => { if (!store) load(); }, [store, load]);

  const ids = useMemo(() => targets.map((x) => x.id), [targets]);
  const label = useMemo(() => new Map(targets.map((x) => [x.id, x.label])), [targets]);
  const mine = useMemo(() => (items ?? []).map((it) => ({ it, to: planTargetOf(it, kind, ids) })).filter((x) => x.to !== null) as { it: PlanItem; to: string }[], [items, kind, ids]);
  const countsRef = useRef("");
  useEffect(() => {
    if (!onCounts || items === null) return;
    const c: Record<string, number> = {};
    for (const x of mine) if (!isPlanDone(x.it)) c[x.to] = (c[x.to] ?? 0) + 1;
    const k = JSON.stringify(c); if (k !== countsRef.current) { countsRef.current = k; onCounts(c); }
  }, [mine, items, onCounts]);
  const shown = mine.filter((x) => (!focus || x.to === focus) && (!person || (x.it.assigned_to ?? "").toLowerCase() === person.id.toLowerCase()))
    .sort((a, b) => Number(isPlanDone(a.it)) - Number(isPlanDone(b.it)) || String(a.it.due_at ?? "9999").localeCompare(String(b.it.due_at ?? "9999")));
  const open = shown.filter((x) => !isPlanDone(x.it)), done = shown.filter((x) => isPlanDone(x.it));

  const upsert = (list: PlanItem[]) => setItems((cur) => { const m = new Map((cur ?? []).map((x) => [x.id, x])); for (const x of list) m.set(x.id, x); return [...m.values()]; });
  const add = async () => {
    const v = text.trim(); if (!v || busy) return;
    if (!target) { toast.error(t("เลือกขั้นก่อน", "Pick a step first")); return; }
    const href = linkedHref({ kind, id: target });
    setBusy(true);
    try {
      const it = await createPlanItem({ title: v, assigned_to: person?.id ?? user?.id ?? null, source: href ? { label: label.get(target) ?? target, href } : null });
      upsert([it]); setText("");
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เพิ่มไม่สำเร็จ", "Couldn't add")); }
    finally { setBusy(false); }
  };
  const toggle = async (it: PlanItem) => {
    const to = isPlanDone(it) ? "open" : "resolved";
    try {
      const r = await patchPlanItem(it.id, { status: to });
      upsert([r.item, ...(r.next ? [r.next] : [])]);
      if (to === "resolved") toast.undo(t("ติ๊กเสร็จแล้ว", "Marked done"), async () => { const b = await patchPlanItem(it.id, { status: "open" }); upsert([b.item]); });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
  };
  const moveTo = async (it: PlanItem, id: string) => {
    const linked = [...it.plan.linked.filter((x) => x.kind !== kind), { kind, id, label: label.get(id) ?? id }];
    try { const r = await patchPlanItem(it.id, { linked }); upsert([r.item]); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("ย้ายไม่สำเร็จ", "Couldn't move")); }
  };
  const remove = async (it: PlanItem) => {
    try {
      await deletePlanItem(it.id);
      setItems((cur) => (cur ?? []).filter((x) => x.id !== it.id));
      toast.undo(t(`ลบ “${it.title}” แล้ว`, `Deleted “${it.title}”`), async () => {
        const back = await createPlanItem({ title: it.title, note: it.note, priority: it.priority, due_at: it.due_at, assigned_to: it.assigned_to, source: it.plan.source });
        const r = it.plan.linked.length ? (await patchPlanItem(back.id, { linked: it.plan.linked })).item : back;
        upsert([r]);
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Couldn't delete")); }
  };

  const row = ({ it, to }: { it: PlanItem; to: string }) => {
    const d = isPlanDone(it), late = !d && isOverdue(it.due_at);
    return (
      <div key={it.id} className="group flex items-start gap-2 rounded-lg border border-slate-100 bg-white px-2 py-1.5">
        <input type="checkbox" checked={d} disabled={!canEdit} onChange={() => void toggle(it)} className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600" aria-label={t("ติ๊กเสร็จ", "Mark done")} />
        <button type="button" onClick={() => setEditing(it)} className="min-w-0 flex-1 text-left">
          <div className={`text-[12.5px] leading-snug ${d ? "text-slate-400 line-through" : "text-slate-800"}`}>{it.title}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10.5px] text-slate-500">
            {!focus && <span className="rounded bg-slate-100 px-1">{label.get(to) ?? to}</span>}
            {it.priority !== "normal" && <span className="rounded px-1" style={{ background: `${PRIORITY_META[it.priority].color}22`, color: PRIORITY_META[it.priority].color }}>{t(PRIORITY_META[it.priority].label, PRIORITY_EN[it.priority])}</span>}
            {it.assigned_name && <span>{it.assigned_name}</span>}
            {it.due_at && <span className={late ? "text-rose-600" : ""}>{new Date(it.due_at).toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short" })}</span>}
            {it.checklist && it.checklist.done + it.checklist.open.length > 0 && <span>✓ {it.checklist.done}/{it.checklist.done + it.checklist.open.length}</span>}
          </div>
        </button>
        {canEdit && (
          <div className="flex shrink-0 items-center opacity-60 group-hover:opacity-100">
            <span className="relative inline-flex h-6 w-6 items-center justify-center text-slate-400 hover:text-violet-700" title={t("ย้ายไปขั้นอื่น", "Move to another step")}>
              <Icon value="i:arrows-exchange" size={12} />
              <select value={to} onChange={(e) => void moveTo(it, e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t("ย้ายไปขั้นอื่น", "Move to another step")}>
                {targets.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </span>
            <button type="button" onClick={() => void remove(it)} className="ml-1 p-0.5 text-slate-400 hover:text-rose-600" title={t("ลบ (ย้อนได้)", "Delete (undo available)")}><Icon value="i:trash" size={12} /></button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-[13.5px] font-semibold text-slate-800">{title ?? t("แผนงาน", "Plan")}</span>
        <span className="text-[12px] text-slate-500">{focus ? label.get(focus) ?? "" : t("ทุกขั้น", "All steps")}{person ? ` · ${person.name}` : ""} · {open.length}</span>
        <Link href="/tasks/plan" className="ml-auto text-[11.5px] text-violet-700 hover:underline">{t("หน้าแผนงานเต็ม ↗", "Full plan page ↗")}</Link>
      </div>
      {canAdd && (
        <div className="flex gap-1.5">
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void add(); } }}
            placeholder={t("+ เพิ่มรายการ แล้วกด Enter", "+ Add an item, then Enter")} maxLength={300} className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 text-[12.5px] outline-none focus:border-violet-400" />
          {!focus && (
            <select value={target} onChange={(e) => setTarget(e.target.value)} className="h-8 max-w-[120px] rounded-lg border border-slate-200 px-1.5 text-[12px]" aria-label={t("ขั้น", "Step")}>
              {targets.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          )}
          <button type="button" onClick={() => void add()} disabled={busy || !text.trim()} className="h-8 rounded-lg bg-violet-600 px-2.5 text-[12.5px] text-white disabled:opacity-40">{t("เพิ่ม", "Add")}</button>
        </div>
      )}
      {items === null ? <div className="h-16 animate-pulse rounded-lg bg-slate-100" aria-label={t("กำลังโหลด…", "Loading…")} />
        : err ? <div className="text-[12px] text-slate-500">{t("โหลดแผนงานไม่สำเร็จ", "Couldn't load the plan")} <button type="button" onClick={load} className="text-violet-700 underline">{t("ลองใหม่", "Try again")}</button></div>
        : !open.length && !done.length ? <div className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-[12px] text-slate-500">{t("ยังไม่มีแผนงานของขั้นนี้ — พิมพ์ด้านบนเพื่อเริ่ม", "No plan items here yet — type above to start")}</div>
        : (
          <div className="space-y-1">
            {open.map(row)}
            {done.length > 0 && <button type="button" onClick={() => setShowDone((v) => !v)} className="text-[11.5px] text-slate-500 hover:text-slate-800">{showDone ? t(`ซ่อนที่เสร็จแล้ว (${done.length})`, `Hide done (${done.length})`) : t(`ดูที่เสร็จแล้ว (${done.length})`, `Show done (${done.length})`)}</button>}
            {showDone && done.map(row)}
          </div>
        )}
      {editing && (
        <PlanEditModal item={(items ?? []).find((x) => x.id === editing.id) ?? editing} canEdit={canEdit} me={user?.id ?? ""}
          onClose={() => setEditing(null)} onSaved={(list) => upsert(list)}
          onDeleted={(id) => { setItems((cur) => (cur ?? []).filter((x) => x.id !== id)); setEditing(null); }} />
      )}
    </div>
  );
}
