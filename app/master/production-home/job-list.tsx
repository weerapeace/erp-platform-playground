"use client";

/**
 * รายการงานแบบแถวบอร์ดจ่ายงาน บนแดชบอร์ดผลิต (รอบ 5 · เจ้าของเลือก 2026-12-11)
 *   แถว = ของกลาง MoJobRow (components/mo-job-row — ช่องเดียวกับบอร์ด) · ข้อมูลใบผลิตจากตัวคิดเดียวกับบอร์ด:
 *     /api/mo/job-rows (เฉพาะใบบนจอ) + /api/mo/material-progress (แถบวัตถุดิบ — โหลดครั้งเดียวต่อ 2 นาที ใช้ร่วมทุกรายการ)
 *   ติ๊กหลายแถว = ของกลาง select-mode → เลื่อนวัน/ล้างวันพร้อมกัน (หน้าแม่ทำ + ย้อนกลับทั้งชุด + audit ที่ API)
 *   โน้ตของฉัน = MyNoteCell (ชุดเดียวกับบอร์ด my_notes:mo)
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { MoJobRow, MoJobRowHeader, type MoJobRowData } from "@/components/mo-job-row";
import { MyNoteCell, useMyNotes } from "@/components/my-note";
import { SelectModeBar, useSelectMode } from "@/components/select-mode";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { JobRowInfo } from "@/app/api/mo/job-rows/route";
import type { MoProgress } from "@/app/api/mo/material-progress/route";

export type JobInput = {
  row: Omit<MoJobRowData, "mo" | "prog" | "progLoading">;
  /** ใบสั่งผลิต (ใช้ดึงจำนวน/ช่าง/วัตถุดิบ) — ไม่มี = แถวชนิดอื่น */
  moId?: string | null;
  canSet: boolean;
  onOpen?: () => void;
  actions?: ReactNode;
};

// แถบวัตถุดิบ — ใช้ร่วมกันทั้งหน้า (ตัวคิดเดียวกับบอร์ด)
let progCache: { at: number; p: Promise<Record<string, MoProgress>> } | null = null;
function loadProgress(): Promise<Record<string, MoProgress>> {
  if (progCache && Date.now() - progCache.at < 120_000) return progCache.p;
  const p = apiFetch("/api/mo/material-progress").then((r) => r.json()).then((j) => (j?.data ?? {}) as Record<string, MoProgress>).catch(() => ({}));
  progCache = { at: Date.now(), p };
  return p;
}

export function useJobInfo(moIds: string[]) {
  const key = [...new Set(moIds)].sort().join(",");
  const [info, setInfo] = useState<Record<string, JobRowInfo>>({});
  const [prog, setProg] = useState<Record<string, MoProgress> | null>(null);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const id = setTimeout(() => {
      apiFetch(`/api/mo/job-rows?ids=${encodeURIComponent(key)}`).then((r) => r.json()).then((j) => { if (alive) setInfo((cur) => ({ ...cur, ...(j?.data ?? {}) })); }).catch(() => undefined);
      void loadProgress().then((p) => { if (alive) setProg(p); });
    }, 150);
    return () => { alive = false; clearTimeout(id); };
  }, [key]);
  return { info, prog, reloadInfo: () => setInfo({}) };
}

export function JobList({ items, phone, onMoveDates, emptyText, tick = true }: {
  items: JobInput[]; phone: boolean;
  /** เลื่อน/ล้างวันหลายแถว (key ของแถว) — หน้าแม่ทำ + ย้อนกลับทั้งชุด */
  onMoveDates?: (keys: string[], date: string | null) => Promise<void>;
  emptyText?: string;
  tick?: boolean;
}) {
  const t = useT();
  const moIds = useMemo(() => items.map((i) => i.moId).filter((x): x is string => !!x), [items]);
  const { info, prog } = useJobInfo(moIds);
  const notes = useMyNotes("mo");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const keys = useMemo(() => items.map((i) => i.row.key), [items]);
  useEffect(() => { setSel((cur) => { const n = new Set([...cur].filter((k) => keys.includes(k))); return n.size === cur.size ? cur : n; }); }, [keys]);
  const canTick = tick && !!onMoveDates;
  const sm = useSelectMode({ order: keys, selected: sel, onChange: setSel, enabled: canTick });
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const settable = items.filter((i) => sel.has(i.row.key) && i.canSet).map((i) => i.row.key);
  const move = async (d: string | null) => {
    if (!onMoveDates || !settable.length) return;
    setBusy(true);
    try { await onMoveDates(settable, d); setSel(new Set()); setDate(""); } finally { setBusy(false); }
  };

  if (!items.length) return <div className="px-3 py-3 text-sm text-slate-400">{emptyText ?? t("ไม่มีรายการ", "Nothing here")}</div>;
  return (
    <div>
      {sm.mode && (
        <div className="space-y-1.5 border-b px-3 py-2">
          <SelectModeBar count={sel.size} total={keys.length} onAll={() => setSel(new Set(keys))} onClear={() => setSel(new Set())} unit={t("งาน", "jobs")} />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-600">{t(`เลื่อนวัน ${settable.length} งาน เป็น`, `Move ${settable.length} job(s) to`)}</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded border px-1.5 py-0.5" />
            <button type="button" disabled={!date || busy || !settable.length} onClick={() => void move(date)} className="rounded-md bg-slate-900 px-3 py-1 text-white disabled:opacity-40">{t("เลื่อนวัน", "Move date")}</button>
            <button type="button" disabled={busy || !settable.length} onClick={() => void move(null)} className="rounded-md border px-3 py-1 disabled:opacity-40">{t("ล้างวัน", "Clear date")}</button>
            {settable.length < sel.size && <span className="text-amber-700">{t(`${sel.size - settable.length} งานไม่มีสิทธิ์ตั้งวัน (ข้าม)`, `${sel.size - settable.length} without permission (skipped)`)}</span>}
          </div>
        </div>
      )}
      {!phone && <MoJobRowHeader selectAll={canTick ? <input type="checkbox" aria-label={t("เลือกทั้งหมด", "Select all")} checked={sel.size > 0 && sel.size === keys.length} onChange={(e) => setSel(e.target.checked ? new Set(keys) : new Set())} /> : undefined} />}
      <div className="divide-y">
        {items.map((it) => {
          const k = it.row.key;
          const mi = it.moId ? info[it.moId] : undefined;
          const row: MoJobRowData = {
            ...it.row,
            mo: it.row.kind === "mo" ? (mi ? { remaining: mi.remaining, dispatched: mi.dispatched, created_at: mi.created_at, assignees: mi.assignees, internal_due_date: mi.internal_due_date } : undefined) : null,
            prog: it.row.mo_no ? prog?.[it.row.mo_no] ?? null : null, progLoading: prog === null,
          };
          const moNo = it.row.mo_no ?? (it.row.kind === "mo" ? it.row.no : null);
          return (
            <MoJobRow key={k} row={row} phone={phone}
              selected={canTick ? sel.has(k) : undefined}
              onToggle={(e) => sm.pick(k, e)}
              onOpen={(e?: unknown) => { void e; if (sm.mode && canTick) sm.pick(k); else it.onOpen?.(); }}
              rowProps={canTick ? sm.pressProps(k) : undefined}
              note={moNo ? <MyNoteCell note={notes.notes[moNo]} onSave={(txt) => notes.setNote(moNo, txt)} /> : null}
              actions={it.actions} />
          );
        })}
      </div>
    </div>
  );
}
