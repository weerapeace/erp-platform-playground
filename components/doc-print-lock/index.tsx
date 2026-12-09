"use client";
/**
 * 🔒 พิมพ์แล้วล็อก (ของกลาง) — กติกา lib/doc-print-lock.ts · API /api/doc-locks
 *
 *   useDocLock(docType, docId)  → { state, history, loading, reload } — หน้าเอกสารใช้ปิดปุ่มแก้ไขตอนล็อก
 *   <DocLockBanner lock={…} docNo onDuplicate? />  → แถบ "พิมพ์แล้ว ล็อกแก้ไข" + ปุ่มปลดล็อก (ต้องใส่เหตุผล) / ล็อกกลับ / ทำเป็นใบใหม่ + ประวัติ
 *   <DocPrintChip state />     → ป้ายเล็กในตาราง: "พิมพ์แล้ว N" / "ยังไม่พิมพ์" / "ปลดล็อกอยู่"
 *   useDocLockStates(docType, ids) → Map สถานะหลายใบ (คอลัมน์ป้าย + ตัวกรอง "ยังไม่พิมพ์")
 *
 * ใช้ที่: /quotations · /sales/orders (+ ใบส่งของต่อรอบ ในรอบถัดไป)
 * ห้ามใช้: เอกสารที่ไม่ต้องล็อกหลังพิมพ์ → ใช้แค่ PrintHistoryBadge (components/print-history)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { usePermission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { askText } from "@/components/modal/ask-dialog";
import { FloatingDropdown } from "@/components/floating-dropdown";
import { apiFetch } from "@/lib/api";
import { NOT_PRINTED, UNLOCK_REASON_MAX, type DocLockState, type LockDocType } from "@/lib/doc-print-lock";

type HistoryRow = { kind: "print" | "unlock" | "relock"; at: string; by: string | null; reason: string | null };

const when = (iso: string | null | undefined) => iso
  ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

export type DocLock = {
  docType: LockDocType; docId: string | null;
  state: DocLockState; history: HistoryRow[]; loading: boolean; reload: () => Promise<void>;
};

export function useDocLock(docType: LockDocType, docId: string | null | undefined): DocLock {
  const [state, setState] = useState<DocLockState>(NOT_PRINTED);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const reload = useCallback(async () => {
    if (!docId) { setState(NOT_PRINTED); setHistory([]); return; }
    setLoading(true);
    try {
      const res = await apiFetch(`/api/doc-locks?doc_type=${docType}&doc_id=${encodeURIComponent(docId)}`);
      const j = await res.json().catch(() => ({})) as { state?: DocLockState; history?: HistoryRow[] };
      if (res.ok && j.state) { setState(j.state); setHistory(j.history ?? []); }
    } finally { setLoading(false); }
  }, [docType, docId]);
  useEffect(() => { void reload(); }, [reload]);
  // กลับมาที่แท็บนี้หลังไปพิมพ์ในแท็บอื่น = โหลดสถานะใหม่ (พิมพ์แล้วล็อกทันทีที่กลับมา)
  useEffect(() => {
    const onFocus = () => { if (document.visibilityState === "visible") void reload(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [reload]);
  return { docType, docId: docId ?? null, state, history, loading, reload };
}

/** สถานะหลายใบ (ตารางรายการ) — โหลดใหม่เมื่อรายการ id เปลี่ยน */
export function useDocLockStates(docType: LockDocType, ids: string[], reloadKey = 0): Map<string, DocLockState> {
  const [map, setMap] = useState<Map<string, DocLockState>>(new Map());
  const [tick, setTick] = useState(0);
  const key = useMemo(() => [...new Set(ids)].sort().join(","), [ids]);
  // กลับมาที่แท็บหลังไปพิมพ์ในแท็บอื่น = ป้ายอัปเดตเอง
  useEffect(() => {
    const on = () => { if (document.visibilityState === "visible") setTick((n) => n + 1); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  useEffect(() => {
    let alive = true;
    const list = key ? key.split(",") : [];
    if (!list.length) { setMap(new Map()); return; }
    (async () => {
      const out = new Map<string, DocLockState>();
      for (let i = 0; i < list.length; i += 400) {
        const res = await apiFetch(`/api/doc-locks?doc_type=${docType}&ids=${encodeURIComponent(list.slice(i, i + 400).join(","))}`);
        const j = await res.json().catch(() => ({})) as { states?: Record<string, DocLockState> };
        for (const [k, v] of Object.entries(j.states ?? {})) out.set(k, v);
      }
      if (alive) setMap(out);
    })().catch(() => { /* ป้ายไม่ขึ้น ไม่ทำให้ตารางพัง */ });
    return () => { alive = false; };
  }, [docType, key, reloadKey, tick]);
  return map;
}

export function DocPrintChip({ state }: { state: DocLockState | null | undefined }) {
  if (!state) return <span className="text-[10px] text-slate-300">—</span>;
  if (!state.printed) return <span className="inline-flex items-center rounded border border-dashed border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-400 whitespace-nowrap">ยังไม่พิมพ์</span>;
  if (state.unlocked) return <span title={`ปลดล็อกโดย ${state.unlocked.by ?? "-"} · ${when(state.unlocked.at)}`} className="inline-flex items-center gap-0.5 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-700 whitespace-nowrap"><Icon name="unlock" className="text-[11px]" />ปลดล็อก</span>;
  return <span title={`พิมพ์ล่าสุด ${when(state.printedAt)}${state.printedBy ? ` · ${state.printedBy}` : ""}`} className="inline-flex items-center gap-0.5 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700 whitespace-nowrap"><Icon name="print" className="text-[11px]" />พิมพ์แล้ว {state.printCount}</span>;
}

export function DocLockBanner({ lock, docNo, onDuplicate, onChanged }: {
  lock: DocLock;
  docNo?: string | null;
  /** ปุ่ม "ทำเป็นใบใหม่" (คัดลอกเป็นร่าง) — ไม่ส่ง = ไม่โชว์ปุ่ม */
  onDuplicate?: () => void;
  onChanged?: (s: DocLockState) => void;
}) {
  const canUnlock = usePermission("sales.unlock_printed");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const { state, history } = lock;
  if (!lock.docId || !state.printed) return null;

  const act = async (action: "unlock" | "relock", reason?: string): Promise<boolean> => {
    setBusy(true);
    try {
      const res = await apiFetch("/api/doc-locks", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doc_type: lock.docType, doc_id: lock.docId, doc_no: docNo ?? null, action, reason }) });
      const j = await res.json().catch(() => ({})) as { error?: string; state?: DocLockState };
      if (!res.ok) { toast.error(j.error ?? "ทำไม่สำเร็จ ลองใหม่อีกครั้ง"); return false; }
      await lock.reload();
      if (j.state) onChanged?.(j.state);
      return true;
    } finally { setBusy(false); }
  };
  const unlock = async () => {
    const reason = await askText({ title: `ปลดล็อก${docNo ? ` ${docNo}` : ""}?`, required: true, rows: 2, confirmText: "ปลดล็อก",
      message: "ระบบจะบันทึกชื่อคุณ เวลา และเหตุผล · พิมพ์ครั้งหน้าจะล็อกเองอีกรอบ", placeholder: "เหตุผล เช่น ลูกค้าขอเปลี่ยนจำนวน" });
    if (!reason?.trim()) return;
    if (await act("unlock", reason.trim().slice(0, UNLOCK_REASON_MAX))) toast.undo("ปลดล็อกแล้ว แก้ใบได้", () => { void act("relock"); }, { label: "ล็อกกลับ" });
  };
  const relock = async () => { if (await act("relock")) toast.success("ล็อกกลับแล้ว"); };

  const open = !!state.unlocked;
  return (
    <div className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-xs ${open ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
      <Icon name={open ? "unlock" : "lock"} className="text-[15px]" />
      <span className="min-w-0 flex-1 leading-relaxed">
        {open
          ? <>ปลดล็อกอยู่ โดย <b>{state.unlocked!.by ?? "-"}</b> · {when(state.unlocked!.at)}{state.unlocked!.reason ? <> · เหตุผล: {state.unlocked!.reason}</> : null} · พิมพ์ครั้งหน้าจะล็อกเองอีกรอบ</>
          : <>พิมพ์แล้ว ล็อกแก้ไข · ล่าสุด {when(state.printedAt)}{state.printedBy ? <> โดย {state.printedBy}</> : null} (รวม {state.printCount} ครั้ง) · ยังเปลี่ยนสถานะ / แนบไฟล์ / ส่ง ได้</>}
      </span>
      <button ref={anchor} type="button" onClick={() => setHistOpen((v) => !v)} className="h-7 px-2 rounded-md border border-current/20 bg-white/70 hover:bg-white inline-flex items-center gap-1"><Icon name="history" className="text-[13px]" />ประวัติ</button>
      {canUnlock && !open && <button type="button" disabled={busy} onClick={() => void unlock()} className="h-7 px-2.5 rounded-md border border-current/30 bg-white hover:bg-white/80 inline-flex items-center gap-1 disabled:opacity-50"><Icon name="unlock" className="text-[13px]" />ปลดล็อก</button>}
      {canUnlock && open && <button type="button" disabled={busy} onClick={() => void relock()} className="h-7 px-2.5 rounded-md border border-current/30 bg-white hover:bg-white/80 inline-flex items-center gap-1 disabled:opacity-50"><Icon name="lock" className="text-[13px]" />ล็อกกลับ</button>}
      {onDuplicate && !open && <button type="button" onClick={onDuplicate} className="h-7 px-2.5 rounded-md border border-current/30 bg-white hover:bg-white/80 inline-flex items-center gap-1"><Icon name="copy" className="text-[13px]" />ทำเป็นใบใหม่</button>}
      <FloatingDropdown anchorRef={anchor} open={histOpen} onClose={() => setHistOpen(false)} minWidth={300} maxWidth={440}>
        <div className="rounded-lg border border-slate-200 bg-white p-2 shadow-lg text-xs text-slate-700 max-h-72 overflow-auto">
          {history.length === 0 ? <p className="p-2 text-slate-400">ยังไม่มีประวัติ</p> : history.map((h, i) => (
            <div key={i} className="flex gap-2 border-t border-slate-100 py-1.5 first:border-t-0">
              <Icon name={h.kind === "print" ? "print" : h.kind === "unlock" ? "unlock" : "lock"} className="mt-0.5 text-[13px] text-slate-400" />
              <div className="min-w-0">
                <div>{h.kind === "print" ? "พิมพ์" : h.kind === "unlock" ? "ปลดล็อก" : "ล็อกกลับ"} · {h.by ?? "-"} · <span className="text-slate-400">{when(h.at)}</span></div>
                {h.reason && <div className="text-slate-500">เหตุผล: {h.reason}</div>}
              </div>
            </div>
          ))}
        </div>
      </FloatingDropdown>
    </div>
  );
}
