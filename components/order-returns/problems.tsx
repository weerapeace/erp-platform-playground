"use client";

/**
 * ⚠️ แท็บ "ปัญหา" (ออเดอร์ส่งผิด / สินค้ามีปัญหา) — หน้า /order-ops/returns?tab=problems
 * เจ้าของเลือก 2026-11-30: แบบในตัวอย่าง + ข้อเสนอ
 *   1 วางข้อความ/รูปที่คัดลอกจาก LINE → ระบบแยกเลขออเดอร์ · เบอร์ · เลขพัสดุ ให้เอง (useFileDrop รับวางรูป/ลากรูป)
 *   2 ปุ่ม "สร้างเรื่องปัญหา" ในหน้าแชท (/chat) → เปิดหน้านี้ ?tab=problems&chat=<ห้อง> ดึงข้อความ+รูปมาให้
 *   3 ข้อความแจ้งลูกค้าสำเร็จรูป (แก้ได้ก่อนคัดลอก · ไม่ส่งเอง)
 *   4 ยิงกล่องที่ลูกค้าส่งกลับที่ "สแกนรับคืน" → เรื่องเลื่อนเป็น "ได้ของกลับ" (อยู่ที่ station.tsx + API returns)
 *   7 รายงานส่งผิดบ่อย + ใครแพ็ก → ProblemReportView
 * ของกลาง: MiniTable · StatFilterCards · ERPModal · SkuPicker · useFileDrop · uploadFileByRule (หมวด return_evidence) · toast ย้อนกลับ · askText/askConfirm
 * ⚠️ ไม่แตะสต็อก ไม่สร้างออเดอร์ใหม่ ไม่ส่งข้อความหาลูกค้าเอง
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { uploadFileByRule } from "@/lib/file-upload";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { StatFilterCards } from "@/components/stat-filter-cards";
import { ERPModal } from "@/components/modal";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { LoadingState, ErrorState } from "@/components/state-views";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { HoverImage } from "@/components/hover-image";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { useFileRefResolver } from "@/components/file-ref";
import { CameraButton } from "@/components/photo-capture";
import { copyText } from "@/components/copy-button";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  PROBLEM_STATUS, PROBLEM_STEPS, PROBLEM_TYPES, canMoveProblem, isProblemOpen, maskPhone, nextProblemStep, parsePastedProblem,
  defaultItemIssue, problemCustomerMessage, problemStatusLabel, problemSummary, problemTypeLabel, type ProblemItem, type ProblemItemIssue, type ProblemStatus, type ProblemType,
} from "@/lib/order-problems";
import type { ReturnLine } from "@/lib/order-returns";
import type { ProblemRow } from "@/lib/order-problems-server";
import type { ProblemInboxItem } from "@/lib/order-problem-line";
import { usePermission } from "@/components/auth";
import { ProblemLineInbox, useProblemInboxCount } from "./problem-line-inbox";
import { RiskyBuyerButton } from "@/components/risky-buyer";

const API = "/api/order-ops/problems";
const jpost = (body: Record<string, unknown>) => apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short" }) : "-");
const STATUS_TONE: Record<ProblemStatus, string> = {
  open: "bg-slate-100 text-slate-700", waiting_return: "bg-amber-50 text-amber-800", received: "bg-sky-50 text-sky-800",
  reshipped: "bg-emerald-50 text-emerald-800", closed: "bg-emerald-100 text-emerald-900", cancelled: "bg-rose-50 text-rose-700",
};
const tone = (s: string) => STATUS_TONE[s as ProblemStatus] ?? "bg-slate-100 text-slate-600";

/** inbox = ร่างจากกลุ่มไลน์แจ้งปัญหา (กล่อง "จากไลน์") · openInbox = เปิดลิ้นชักให้เอง (ลิงก์จากบอท ?inbox=1) */
export type EditorInit = {
  row?: ProblemRow | null; chat?: string | null; order?: string | null; inbox?: ProblemInboxItem | null; openInbox?: boolean;
  /** ปุ่ม "เปิดเรื่องเลย" บนการ์ดบอท (?inbox=<ร่าง>) → เปิดฟอร์มของร่างนั้นทันที */
  draftId?: string | null;
  /** ลิงก์ "ดูเรื่อง" จากแผงปัญหาของสินค้า (?case=<เรื่อง>) → เปิดเรื่องนั้น */
  caseId?: string | null;
};

/* ═════════════════════════ รายการเรื่องปัญหา ═════════════════════════ */

export function ProblemsTab({ canEdit, canDelete, initial, onCount }: {
  canEdit: boolean; canDelete: boolean;
  /** มาจากหน้าแชท (?chat=…&order=…) → เปิดฟอร์มให้เอง */
  initial: EditorInit | null;
  onCount: (n: number) => void;
}) {
  const toast = useToast();
  const phone = useMediaQuery("(max-width: 767px)");
  const [rows, setRows] = useState<ProblemRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("active");
  const [editor, setEditor] = useState<EditorInit | null>(null);
  const [msgRow, setMsgRow] = useState<ProblemRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // กล่อง "เรื่องจากไลน์" (แบบ A ลิ้นชัก เหมือนงาน design)
  const isAdmin = usePermission("admin.users");
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxKey, setInboxKey] = useState(0);
  const inbox = useProblemInboxCount(inboxKey);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch(API);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setRows(j.rows as ProblemRow[]);
      onCount((j.rows as ProblemRow[]).filter((x) => isProblemOpen(x.status)).length);
    } catch (e) { setError((e as Error).message || "โหลดเรื่องปัญหาไม่สำเร็จ"); }
  }, [onCount]);
  useEffect(() => { void load(); }, [load]);
  const opened = useRef(false);
  useEffect(() => {
    if (!initial || opened.current) return;
    if (initial.caseId) {   // รอรายการโหลดก่อน แล้วเปิดเรื่องนั้น
      if (!rows) return;
      opened.current = true;
      const r = rows.find((x) => x.id === initial.caseId);
      if (!r) toast.error("ไม่พบเรื่องนี้ (อาจถูกลบไปแล้ว)");
      else if (canEdit) setEditor({ row: r });
      else setMsgRow(r);
      return;
    }
    opened.current = true;
    if (initial.draftId) {
      void apiFetch(`/api/order-ops/problems/line-inbox?id=${encodeURIComponent(initial.draftId)}`).then((x) => x.json()).then((j: { item?: ProblemInboxItem; error?: string }) => {
        const it = j.item;
        if (it && it.status === "pending" && canEdit) setEditor({ inbox: it });
        else { if (it && it.status !== "pending") toast.info(it.status === "converted" ? "เรื่องนี้เปิดไปแล้ว" : "เรื่องนี้ไม่ได้รอเปิดเรื่องแล้ว"); setInboxOpen(true); }
      }).catch(() => setInboxOpen(true));
    } else if (initial.openInbox) setInboxOpen(true);
    else if (canEdit) setEditor(initial);
  }, [initial, canEdit, rows, toast]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows?.length ?? 0, active: 0 };
    for (const r of rows ?? []) { c[r.status] = (c[r.status] ?? 0) + 1; if (isProblemOpen(r.status)) c.active += 1; }
    return c;
  }, [rows]);
  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || (filter === "active" ? isProblemOpen(r.status) : r.status === filter)), [rows, filter]);

  const mark = async (r: ProblemRow, to: ProblemStatus) => {
    let extra: Record<string, unknown> = {};
    if (to === "reshipped") {
      const t = await askText({ title: "ส่งของใหม่แล้ว", message: `${r.order_no} — ใส่เลขพัสดุของใหม่ (เว้นว่างได้ ใส่ทีหลัง)`, placeholder: "เช่น SPXTH0123456789", initial: r.reship_tracking_no ?? "", confirmText: "บันทึก" });
      if (t === null) return;
      extra = { reship_tracking_no: t.trim() || null };
    }
    setBusy(r.id);
    try {
      const res = await jpost({ action: "mark", id: r.id, status: to, ...extra });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return; }
      toast.action(`${r.order_no} → ${problemStatusLabel(to)}`, "ย้อนกลับ", async () => {
        const u = await jpost({ action: "undo", id: r.id, before: j.before });
        if (u.ok) { toast.success("ย้อนแล้ว"); void load(); } else toast.error("ย้อนกลับไม่สำเร็จ");
      }, { ms: 10_000, more: to === "reshipped" ? [{ label: "คัดลอกข้อความแจ้งลูกค้า", onClick: () => setMsgRow(j.row as ProblemRow) }] : undefined });
      void load();
    } catch { toast.error("เน็ตหลุด — ลองใหม่"); }
    finally { setBusy(null); }
  };
  const toRepair = async (r: ProblemRow) => {
    setBusy(r.id);
    try {
      const res = await jpost({ action: "to_repair", id: r.id });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "ส่งต่อไม่สำเร็จ"); return; }
      toast.action(`ส่งต่อเป็นงานซ่อมแล้ว · ${r.order_no}`, "ย้อนกลับ", async () => {
        const u = await jpost({ action: "unlink_repair", id: r.id });
        if (u.ok) { toast.success("ย้อนการส่งต่อแล้ว"); void load(); } else toast.error("ย้อนกลับไม่สำเร็จ");
      }, { ms: 10_000, more: [{ label: "เปิดงานซ่อม", onClick: () => window.open("/order-ops/after-sales?kind=repair", "_blank") }] });
      void load();
    } finally { setBusy(null); }
  };
  const trash = async (r: ProblemRow) => {
    if (!(await askConfirm({ title: "ลบเรื่องปัญหานี้?", message: `${r.order_no} — ย้ายลงถังขยะ (กู้คืนได้)`, confirmText: "ย้ายลงถังขยะ", variant: "danger" }))) return;
    const del = (restore: boolean) => apiFetch(API, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, restore }) });
    const res = await del(false);
    if (!res.ok) { toast.error("ลบไม่สำเร็จ"); return; }
    toast.undo(`ลบเรื่องปัญหา ${r.order_no} แล้ว`, async () => { const u = await del(true); if (u.ok) void load(); else toast.error("กู้คืนไม่สำเร็จ"); });
    void load();
  };

  const btn = "rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  const actions = (r: ProblemRow) => {
    const next = nextProblemStep(r.status, r.problem_type);
    const dis = busy === r.id || !canEdit;
    return (
      <div className="flex flex-wrap justify-end gap-1">
        {next && <button type="button" disabled={dis} onClick={() => void mark(r, next)} className={`${btn} border-sky-300 text-sky-800`}>→ {problemStatusLabel(next)}</button>}
        {r.status === "closed" && <button type="button" disabled={dis} onClick={() => void mark(r, "open")} className={btn}>เปิดใหม่</button>}
        {r.status === "cancelled" && <button type="button" disabled={dis} onClick={() => void mark(r, "open")} className={btn}>กู้เรื่อง</button>}
        <button type="button" onClick={() => setMsgRow(r)} className={btn} aria-label="คัดลอกข้อความแจ้งลูกค้า" title="คัดลอกข้อความแจ้งลูกค้า"><Icon name="copy" /></button>
        {canEdit && <button type="button" onClick={() => setEditor({ row: r })} className={btn}>แก้</button>}
        {r.problem_type === "defect" && !r.repair_case_id && isProblemOpen(r.status) && <button type="button" disabled={dis} onClick={() => void toRepair(r)} className={btn}><Icon name="tool" /> ส่งซ่อม</button>}
        {r.chat_conversation_id && <a href={`/chat?c=${r.chat_conversation_id}`} target="_blank" rel="noreferrer" className={btn} aria-label="เปิดแชท" title="เปิดแชทลูกค้า"><Icon name="messages" /></a>}
        {canDelete && <button type="button" disabled={busy === r.id} onClick={() => void trash(r)} className={btn} aria-label="ลบ"><Icon name="trash" /></button>}
      </div>
    );
  };
  const orderCell = (r: ProblemRow) => (
    <div className="min-w-0">
      <div className="font-mono text-xs text-slate-900">{r.order_no}</div>
      <div className="truncate text-[11px] text-slate-600">{problemTypeLabel(r.problem_type)} · {problemSummary(r.problem_type, r.problem_items)}</div>
      <div className="truncate text-[11px] text-slate-400">{r.customer_name ?? ""}{r.customer_phone ? ` · ${maskPhone(r.customer_phone)}` : ""}{r.detail ? ` · ${r.detail}` : ""}</div>
    </div>
  );
  const statusCell = (r: ProblemRow) => (
    <div className="flex flex-col items-start gap-0.5">
      <span className={`rounded-full px-2 py-0.5 text-xs ${tone(r.status)}`}>{problemStatusLabel(r.status)}</span>
      <span className="text-[11px] text-slate-400">เปิด {when(r.created_at)}{r.repair_case_id ? " · ส่งซ่อมแล้ว" : ""}{r.return_case_id ? " · สแกนรับแล้ว" : ""}</span>
    </div>
  );
  const trackCell = (r: ProblemRow) => (
    <div className="font-mono text-[11px] leading-5 text-slate-600">
      <div title="ลูกค้าส่งกลับ">↩ {r.return_tracking_no ?? <span className="text-slate-300">-</span>}</div>
      <div title="เราส่งของใหม่">→ {r.reship_tracking_no ?? <span className="text-slate-300">-</span>}</div>
    </div>
  );
  const columns: MiniColumn<ProblemRow>[] = [
    { key: "platform", header: "ร้าน", width: "6.5rem", cell: (r) => <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{r.platform ?? "-"}</span>, sortValue: (r) => r.platform ?? "" },
    { key: "order", header: "ออเดอร์ / ปัญหา", width: "minmax(14rem,2fr)", cell: orderCell, sortValue: (r) => r.order_no },
    { key: "status", header: "สถานะ", width: "9rem", cell: statusCell, sortValue: (r) => PROBLEM_STEPS.indexOf(r.status as ProblemStatus) },
    { key: "track", header: "พัสดุ 2 ทาง", width: "10rem", cell: trackCell },
    { key: "actions", header: "", width: "minmax(14rem,auto)", align: "right", cell: actions },
  ];
  const cards = [
    { key: "active", label: "ยังไม่ปิด", value: counts.active, tone: "warning" as const, keep: true },
    { key: "open", label: "เปิดเรื่อง", value: counts.open ?? 0, tone: "neutral" as const, keep: true },
    { key: "waiting_return", label: "รอลูกค้าส่งกลับ", value: counts.waiting_return ?? 0, tone: "warning" as const, keep: true },
    { key: "received", label: "ได้ของกลับ", value: counts.received ?? 0, tone: "info" as const, keep: true },
    { key: "reshipped", label: "ส่งของใหม่แล้ว", value: counts.reshipped ?? 0, tone: "success" as const, keep: true },
    { key: "closed", label: "ปิดเรื่อง", value: counts.closed ?? 0, tone: "success" as const },
    { key: "all", label: "ทั้งหมด", value: counts.all, tone: "neutral" as const },
  ];

  return (
    <div className="space-y-3">
      {error ? <ErrorState title={error} onRetry={() => void load()} /> : !rows ? <LoadingState /> : (
        <>
          <StatFilterCards cards={cards} value={filter} onChange={setFilter} compact={phone} />
          <MiniTable<ProblemRow>
            rows={shown}
            columns={columns}
            rowKey={(r) => r.id}
            searchText={(r) => `${r.order_no} ${r.customer_name ?? ""} ${r.customer_phone ?? ""} ${r.return_tracking_no ?? ""} ${r.reship_tracking_no ?? ""} ${r.detail ?? ""} ${problemSummary(r.problem_type, r.problem_items)}`}
            searchPlaceholder="ค้นเลขออเดอร์ / เลขพัสดุ / ชื่อ / เบอร์"
            countUnit="เรื่อง"
            storageKey="order-problems-list"
            emptyText={filter === "active" ? "ไม่มีเรื่องค้าง — กด \"เปิดเรื่องปัญหา\" เมื่อลูกค้าแจ้ง" : "ไม่มีเรื่องในกลุ่มนี้"}
            layout={phone ? "cards" : "table"}
            renderCard={(r) => (
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-start justify-between gap-2"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{r.platform ?? "-"}</span>{statusCell(r)}</div>
                {orderCell(r)}
                {trackCell(r)}
                {actions(r)}
              </div>
            )}
            actions={(
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setInboxOpen(true)} title={inbox.ready ? "เรื่องที่ส่งต่อเข้ากลุ่มไลน์แจ้งปัญหาออเดอร์ รอเปิดเรื่อง" : "ยังไม่ได้ตั้งกลุ่มไลน์แจ้งปัญหา — แอดมินตั้งได้ในลิ้นชักนี้"}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${inbox.pending ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                  <Icon name="brand-line" /> จากไลน์{inbox.pending > 0 && <span className="rounded-full bg-amber-500 px-1.5 text-[11px] text-white">{inbox.pending}</span>}
                  {!inbox.ready && <span className="text-[10px] text-slate-400">(ยังไม่ตั้งกลุ่ม)</span>}
                </button>
                {canEdit && <button type="button" onClick={() => setEditor({})} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"><Icon name="plus" /> เปิดเรื่องปัญหา</button>}
              </div>
            )}
          />
        </>
      )}
      <ProblemLineInbox open={inboxOpen} onClose={() => setInboxOpen(false)} canEdit={canEdit} isAdmin={isAdmin} problems={rows ?? []}
        onConvert={(it) => setEditor({ inbox: it })} onChanged={() => { setInboxKey((k) => k + 1); void load(); }} />
      <ProblemEditor open={!!editor} init={editor} onClose={() => setEditor(null)} onSaved={() => { void load(); setInboxKey((k) => k + 1); }} />
      <CustomerMessageModal row={msgRow} onClose={() => setMsgRow(null)} />
    </div>
  );
}

/* ═════════════════════════ ข้อความแจ้งลูกค้า (ข้อเสนอ 3) ═════════════════════════ */

type MsgSource = { problem_type: string | null; status: string; order_no: string; problem_items: ProblemItem[]; reship_tracking_no: string | null; return_tracking_no: string | null };

export function CustomerMessageModal({ row, onClose }: { row: MsgSource | null; onClose: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  useEffect(() => {
    if (row) setText(problemCustomerMessage({ type: row.problem_type, status: row.status, order_no: row.order_no, items: row.problem_items, reship_tracking_no: row.reship_tracking_no, return_tracking_no: row.return_tracking_no }));
  }, [row]);
  const copy = async () => { if (await copyText(text)) { toast.success("คัดลอกแล้ว — ไปวางในแชทลูกค้าได้เลย"); onClose(); } else toast.error("คัดลอกไม่ได้ — เลือกข้อความแล้วกด Ctrl+C แทน"); };
  return (
    <ERPModal open={!!row} onClose={onClose} title="ข้อความแจ้งลูกค้า" size="sm"
      footer={<><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">ปิด</button><button type="button" onClick={() => void copy()} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white"><Icon name="copy" /> คัดลอก</button></>}>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      <p className="mt-1 text-xs text-slate-500">ข้อความเปลี่ยนตามสถานะ + เลขพัสดุ · แก้ได้ก่อนคัดลอก · ระบบไม่ส่งให้ลูกค้าเอง</p>
    </ERPModal>
  );
}

/* ═════════════════════════ ฟอร์มเปิด/แก้เรื่อง ═════════════════════════ */

type FoundOrder = { id: string; order_no: string; platform: string | null; customer_name: string | null; tracking_no: string | null };
type Found = { order: FoundOrder | null; lines: ReturnLine[]; problems?: { id: string; status: string; problem_type: string | null }[] };
type ChatCtx = { conversation: { id: string; channel: string; customer_name: string | null }; text: string; images: string[]; orders: { id: string; order_no: string; status: string | null; ordered_at: string | null; via: string }[] };

const lineToItem = (l: { key: string; sku_id: string | null; sku_code: string | null; name: string | null; image_key: string | null }, qty: number): ProblemItem =>
  ({ key: l.key, sku_id: l.sku_id, sku_code: l.sku_code, name: l.name, image_key: l.image_key, qty });

export function ProblemEditor({ open, init, onClose, onSaved }: { open: boolean; init: EditorInit | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const fileUrl = useFileRefResolver();
  const row = init?.row ?? null;
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [finding, setFinding] = useState(false);
  const [findMsg, setFindMsg] = useState<string | null>(null);
  const [manualNo, setManualNo] = useState("");
  const [chat, setChat] = useState<ChatCtx | null>(null);
  const [chatPick, setChatPick] = useState<string[]>([]);
  const [pool, setPool] = useState<string[]>([]);   // รูปจากแชท/ไลน์ที่ให้ติ๊กเลือกแนบ
  const lastFind = useRef("");   // เลขชุดล่าสุดที่ค้นออเดอร์ไปแล้ว (กันค้นซ้ำ)
  const [type, setType] = useState<ProblemType | null>(null);
  const [items, setItems] = useState<Record<string, ProblemItem>>({});
  const [extra, setExtra] = useState<ProblemItem[]>([]);
  const [detail, setDetail] = useState("");
  const [phoneNo, setPhoneNo] = useState("");
  const [retTrack, setRetTrack] = useState("");
  const [reTrack, setReTrack] = useState("");
  const [status, setStatus] = useState<ProblemStatus>("open");
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msgOpen, setMsgOpen] = useState(false);
  const touch = () => setDirty(true);
  const parsed = useMemo(() => parsePastedProblem(text), [text]);

  const loadOrder = useCallback(async (q: string) => {
    setFinding(true); setFindMsg(null);
    try {
      const r = await apiFetch(`${API}?${q}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setFindMsg(j.error || "ไม่พบออเดอร์"); return null; }
      setFound(j as Found);
      return j as Found;
    } catch { setFindMsg("เน็ตหลุด — ค้นไม่สำเร็จ"); return null; }
    finally { setFinding(false); }
  }, []);

  // เปิดฟอร์ม → ตั้งค่าเริ่ม (แก้เรื่องเดิม / มาจากแชท / มาจากออเดอร์ / เปล่า)
  useEffect(() => {
    if (!open || !init) return;
    const r = init.row ?? null;
    setText(""); setFound(null); setFindMsg(null); setManualNo(r && !r.platform_order_id ? r.order_no : ""); setChat(null); setChatPick(r?.evidence?.chat_images ?? []); setPool(r?.evidence?.chat_images ?? []);
    setType((r?.problem_type as ProblemType) ?? null); setDetail(r?.detail ?? ""); setPhoneNo(r?.customer_phone ?? ""); setRetTrack(r?.return_tracking_no ?? ""); setReTrack(r?.reship_tracking_no ?? "");
    setStatus((r?.status as ProblemStatus) ?? "open"); setNote(r?.note ?? ""); setPhotos(r?.evidence?.photos ?? []); setDirty(false); setUploading(0);
    const its = r?.problem_items ?? [];
    setItems(Object.fromEntries(its.filter((i) => !i.key.startsWith("x-")).map((i) => [i.key, i])));
    setExtra(its.filter((i) => i.key.startsWith("x-")));
    if (r?.platform_order_id) void loadOrder(`order_id=${r.platform_order_id}`);
    else if (init.chat) {
      void (async () => {
        const c = await apiFetch(`${API}?chat=${init.chat}`).then((x) => x.json().then((j) => (x.ok ? j as ChatCtx : null))).catch(() => null);
        if (!c) { setFindMsg("เปิดข้อความจากแชทไม่ได้ (ต้องมีสิทธิ์ดูแชท) — คัดลอกข้อความมาวางเองได้"); return; }
        setChat(c); setText(c.text); setChatPick(c.images); setPool(c.images);
        const g = parsePastedProblem(c.text);
        if (g.type) setType(g.type);
        if (g.phones[0]) setPhoneNo(g.phones[0]);
        const oid = init.order ?? (c.orders.length === 1 ? c.orders[0].id : null);
        if (oid) void loadOrder(`order_id=${oid}`);
        else if (g.codes.length) void loadOrder(`find=${encodeURIComponent(g.codes.join(","))}`);
      })();
    } else if (init.inbox) {
      // ร่างจากกลุ่มไลน์แจ้งปัญหา → ข้อความ + รูป + ออเดอร์ที่ระบบจับคู่ได้ กรอกให้แล้ว
      const it = init.inbox;
      setText(it.text ?? ""); setChatPick(it.image_keys); setPool(it.image_keys);
      if (it.parsed?.type) setType(it.parsed.type as ProblemType);
      if (it.parsed?.phones?.[0]) setPhoneNo(it.parsed.phones[0]);
      lastFind.current = parsePastedProblem(it.text ?? "").codes.join(",");
      // สินค้าที่ทีมแตะเลือก/พิมพ์ในไลน์ → ติ๊กชิ้นนั้นในออเดอร์ให้ (ไม่อยู่ในออเดอร์ = เพิ่มเป็นสินค้าเพิ่มเอง)
      const pre = it.sku_code ? { id: it.sku_id, code: it.sku_code, name: it.sku_name } : null;
      const preselect = (f: Found | null) => {
        if (!pre) return;
        const l = f?.lines.find((x) => x.sku_code === pre.code);
        if (l) setItems({ [l.key]: lineToItem(l, 1) });
        else setExtra([{ key: `x-${Date.now()}`, sku_id: pre.id, sku_code: pre.code, name: pre.name, image_key: null, qty: 1 }]);
      };
      if (it.order_id) void loadOrder(`order_id=${it.order_id}`).then(preselect);
      else if (lastFind.current) void loadOrder(`find=${encodeURIComponent(lastFind.current)}`).then(preselect);
      else preselect(null);
    } else if (init.order) void loadOrder(`order_id=${init.order}`);
  }, [open, init, loadOrder]);

  // วางข้อความ → ยังไม่มีออเดอร์ ค้นให้เอง + เดาประเภท/เบอร์ (คนเปลี่ยนได้)
  const onText = (v: string) => {
    setText(v); touch();
    const g = parsePastedProblem(v);
    if (!type && g.type) setType(g.type);
    if (!phoneNo && g.phones[0]) setPhoneNo(g.phones[0]);
    if (!retTrack && g.trackings.length && found?.order && !g.trackings.includes(String(found.order.tracking_no ?? ""))) setRetTrack(g.trackings[0]);
  };
  useEffect(() => {
    if (!open || found?.order || row || !parsed.codes.length) return;
    const key = parsed.codes.join(",");
    if (key === lastFind.current) return;
    const t = window.setTimeout(() => { lastFind.current = key; void loadOrder(`find=${encodeURIComponent(key)}`); }, 600);
    return () => window.clearTimeout(t);
  }, [open, parsed.codes, found, row, loadOrder]);

  // รูป: วาง (Ctrl+V) / ลากวาง / ถ่ายจากมือถือ → ตัวอัปกลาง หมวด return_evidence (Supabase ส่วนตัว)
  const upload = useCallback(async (files: File[]) => {
    for (const file of files.slice(0, 10)) {
      setUploading((n) => n + 1);
      try { const ref = await uploadFileByRule({ category: "return_evidence", file, r2Folder: "problems" }); setPhotos((p) => [...p, ref]); setDirty(true); }
      catch (e) { toast.error((e as Error).message || "อัปโหลดรูปไม่สำเร็จ"); }
      finally { setUploading((n) => Math.max(0, n - 1)); }
    }
  }, [toast]);
  const drop = useFileDrop((fs) => void upload(fs), { accept: "image/", onReject: () => toast.error("รับเฉพาะรูป (jpg/png/webp) — วิดีโอให้เก็บไว้ในแชท") });

  const lines = found?.lines ?? [];
  const typeInfo = PROBLEM_TYPES.find((t) => t.key === type);
  const pickedItems: ProblemItem[] = [...lines.filter((l) => items[l.key]).map((l) => items[l.key]), ...extra];
  const setLine = (l: ReturnLine, on: boolean) => {
    setItems((m) => { const n = { ...m }; if (on) n[l.key] = n[l.key] ?? lineToItem(l, 1); else delete n[l.key]; return n; });
    touch();
  };
  const patchItem = (key: string, p: Partial<ProblemItem>) => {
    if (key.startsWith("x-")) setExtra((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));
    else setItems((m) => (m[key] ? { ...m, [key]: { ...m[key], ...p } } : m));
    touch();
  };
  const should = (v: SkuPickerValue | null): Partial<ProblemItem> => ({ should_sku_id: v?.id ?? null, should_sku_code: v?.code ?? null, should_name: v?.name ?? null, should_image_key: v?.image_key ?? null });
  const addExtra = (v: SkuPickerValue | null) => {
    if (!v) return;
    setExtra((xs) => [...xs, { key: `x-${Date.now()}`, sku_id: v.id, sku_code: v.code, name: v.name, image_key: v.image_key ?? null, qty: 1 }]);
    touch();
  };

  // สินค้าชำรุด: "จดเป็นปัญหาของสินค้า" ต่อชิ้น (ข้อเสนอ 9 · ติ๊กไว้ให้ แก้คำ/ขอบเขตได้) — ยังไม่เคยตั้ง = ค่าเริ่มจากอาการบรรทัดแรก
  const issueOf = (it: ProblemItem): ProblemItemIssue => it.issue ?? defaultItemIssue(type, detail);
  const startStatus = (row?.status as ProblemStatus) ?? null;
  const save = async () => {
    if (saving) return;
    if (!type) { toast.error("เลือกว่าปัญหาแบบไหน"); return; }
    if (!found?.order && !row && !manualNo.trim()) { toast.error("ใส่เลขออเดอร์ก่อน (หรือวางข้อความที่มีเลขออเดอร์)"); return; }
    if (uploading) { toast.error("รอรูปอัปโหลดเสร็จก่อน"); return; }
    if (type === "wrong_item" && pickedItems.some((i) => !i.should_sku_code) && !(await askConfirm({ title: "ยังไม่ได้เลือก \"ควรเป็น\"", message: "บางชิ้นยังไม่ได้เลือกรหัสที่ถูกต้อง — บันทึกไว้ก่อนแล้วค่อยใส่ทีหลังได้", confirmText: "บันทึกไว้ก่อน" }))) return;
    setSaving(true);
    try {
      const res = await jpost({
        action: "save", id: row?.id ?? null, order_id: found?.order?.id ?? null, order_no: manualNo.trim() || null,
        problem_type: type, items: type === "defect" ? pickedItems.map((i) => ({ ...i, issue: issueOf(i) })) : pickedItems, detail, customer_phone: phoneNo, return_tracking_no: retTrack, reship_tracking_no: reTrack,
        status, note, photos, chat_images: chatPick, chat_conversation_id: chat?.conversation.id ?? row?.chat_conversation_id ?? null,
        source: chat ? "chat" : text.trim() ? "paste" : "manual", line_inbox_id: !row && init?.inbox ? init.inbox.id : null,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return; }
      const saved = j.row as ProblemRow;
      const linked = Number((j.issues as { linked?: number } | null)?.linked) || 0;
      const msg = `${j.created ? `เปิดเรื่องปัญหาแล้ว · ${saved.order_no}` : `บันทึกเรื่อง ${saved.order_no} แล้ว`}${linked ? ` · จดเป็นปัญหาของสินค้า ${linked} รายการ (ฝ่ายผลิตเห็นที่ BOM/ใบสั่งผลิต)` : ""}`;
      toast.action(msg, "ย้อนกลับ", async () => {
        const u = await jpost({ action: "undo", id: saved.id, created: j.created === true, before: j.before });
        if (u.ok) { toast.success("ย้อนแล้ว"); onSaved(); } else toast.error("ย้อนกลับไม่สำเร็จ");
      }, { ms: 12_000 });
      setDirty(false);
      onSaved(); onClose();
    } catch { toast.error("เน็ตหลุด — บันทึกไม่สำเร็จ ลองอีกครั้ง"); }
    finally { setSaving(false); }
  };

  const o = found?.order;
  const others = (found?.problems ?? []).filter((p) => p.id !== row?.id);
  const chip = "rounded-full px-2 py-0.5 text-xs";
  const lbl = "mb-1 mt-3 text-xs font-medium text-slate-500";
  const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

  return (
    <ERPModal open={open} onClose={onClose} title={row ? `เรื่องปัญหา · ${row.order_no}` : "เปิดเรื่องปัญหา"} size="xl" hasUnsavedChanges={dirty} closeOnBackdrop={!dirty} storageKey="order-problem-editor"
      footer={<>
        <button type="button" onClick={() => setMsgOpen(true)} className="mr-auto inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-sm"><Icon name="copy" /> <span className="sm:hidden">ข้อความลูกค้า</span><span className="hidden sm:inline">คัดลอกข้อความแจ้งลูกค้า</span></button>
        <button type="button" onClick={onClose} className="hidden whitespace-nowrap rounded-lg border border-slate-300 px-3 py-1.5 text-sm sm:inline-block">ยกเลิก</button>
        <button type="button" onClick={() => void save()} disabled={saving} className="whitespace-nowrap rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">{saving ? "กำลังบันทึก…" : <><span className="sm:hidden">บันทึก</span><span className="hidden sm:inline">บันทึกเรื่องปัญหา</span></>}</button>
      </>}>
      <div className="grid gap-3 md:grid-cols-2" {...drop.guard}>
        {/* ── ซ้าย: วางจาก LINE / แชท ── */}
        <div {...drop.zone("paste")} className={`relative rounded-xl border bg-white p-3 ${drop.over === "paste" ? "border-sky-400 ring-2 ring-sky-200" : "border-slate-200"}`}>
          <FileDropHint show={drop.over === "paste"} label="วางรูปที่นี่" />
          <div className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-slate-800">
            <Icon name={chat ? "messages" : "brand-line"} /> {init?.inbox && !chat ? `จากกลุ่มไลน์ · ${init.inbox.sender_name ?? "ไลน์"}` : chat ? `จากแชท ${chat.conversation.channel === "line" ? "LINE" : chat.conversation.channel} · ${chat.conversation.customer_name ?? "ลูกค้า"}` : "วางจาก LINE"}
          </div>
          <textarea value={text} onChange={(e) => onText(e.target.value)} rows={5} placeholder="คัดลอกข้อความลูกค้าจาก LINE แล้ววางที่นี่ — ระบบหาเลขออเดอร์ · เบอร์ · เลขพัสดุ ให้เอง"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-slate-300 p-2 text-xs text-slate-500">
            <Icon name="photo" /> วางรูป (Ctrl+V) / ลากรูปมาวาง{uploading ? ` · กำลังอัป ${uploading}` : ""}
            <CameraButton onFiles={(fs) => void upload(fs)} label="ถ่ายรูป" multiple className="ml-auto inline-flex items-center gap-1 rounded-md border border-slate-300 px-2 py-0.5 text-xs text-slate-700" />
          </div>
          {(photos.length > 0 || chatPick.length > 0 || pool.length > 0) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {photos.map((p) => (
                <div key={p} className="relative">
                  <HoverImage url={fileUrl(p) ?? null} size={56} rounded="rounded-md" fallback="" />
                  <button type="button" onClick={() => { setPhotos((xs) => xs.filter((x) => x !== p)); touch(); }} className="absolute -right-1 -top-1 rounded-full bg-white px-1 text-xs text-slate-500 shadow" aria-label="เอารูปออก">×</button>
                </div>
              ))}
              {[...new Set([...pool, ...chatPick])].map((k) => {
                const on = chatPick.includes(k);
                return (
                  <button key={k} type="button" onClick={() => { setChatPick((xs) => (on ? xs.filter((x) => x !== k) : [...xs, k])); touch(); }}
                    className={`relative rounded-md ring-2 ${on ? "ring-sky-500" : "opacity-40 ring-transparent"}`} title={on ? "รูปจากแชท — กดเพื่อไม่เอา" : "กดเพื่อแนบรูปนี้"}>
                    <img src={r2ImageUrl(k, 160) ?? ""} alt="รูปจากแชท" className="h-14 w-14 rounded-md object-cover" />
                    {on && <span className="absolute bottom-0 right-0 rounded-tl bg-sky-500 px-1 text-[10px] text-white">แนบ</span>}
                  </button>
                );
              })}
            </div>
          )}
          {text.trim() && (
            <>
              <div className={lbl}>ระบบอ่านเจอ</div>
              <div className="flex flex-wrap gap-1.5">
                {parsed.orders.map((c) => <span key={c} className={`${chip} ${o && (o.order_no === c) ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>ออเดอร์ {c}</span>)}
                {parsed.trackings.map((c) => <button key={c} type="button" onClick={() => { setRetTrack(c); touch(); }} className={`${chip} bg-slate-100 text-slate-700`} title="กดเพื่อใส่เป็นเลขพัสดุที่ลูกค้าส่งกลับ">พัสดุ {c}</button>)}
                {parsed.phones.map((p) => <span key={p} className={`${chip} bg-emerald-50 text-emerald-800`}>เบอร์ {maskPhone(p)}</span>)}
                {parsed.type && <span className={`${chip} bg-slate-100 text-slate-600`}>น่าจะ: {problemTypeLabel(parsed.type)}</span>}
                {!parsed.codes.length && !parsed.phones.length && <span className="text-xs text-slate-400">ยังไม่เจอเลขออเดอร์ — ใส่เลขเองทางขวาได้</span>}
              </div>
            </>
          )}
          <p className="mt-3 text-[11px] text-slate-400">
            หรือกด &quot;สร้างเรื่องปัญหา&quot; จากหน้าแชท — แชท Shopee ใช้ได้เลย · LINE ใช้ได้เมื่อเชื่อม LINE OA บริษัทแล้ว (ตอนนี้ยังไม่ได้เชื่อม ให้คัดลอกมาวางที่นี่แทน)
          </p>
        </div>

        {/* ── ขวา: รายละเอียดเรื่อง ── */}
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          {o ? (
            <div className="flex flex-wrap items-center gap-1.5 text-sm">
              <span className={`${chip} bg-slate-100 text-slate-700`}>{o.platform ?? "-"}</span>
              <b className="font-mono font-medium">{o.order_no}</b>
              {o.customer_name && <span className="text-slate-500">· {o.customer_name}</span>}
              <RiskyBuyerButton orderId={o.id} buyerName={o.customer_name} />
              {!row && <button type="button" onClick={() => { setFound(null); setItems({}); lastFind.current = parsed.codes.join(","); }} className="ml-auto text-xs text-sky-700 underline">เปลี่ยนออเดอร์</button>}
            </div>
          ) : row ? (
            <div className="text-sm"><b className="font-mono font-medium">{row.order_no}</b> <span className="text-xs text-slate-400">(ไม่พบออเดอร์นี้ในระบบ)</span></div>
          ) : (
            <div>
              {chat && chat.orders.length > 1 && (
                <div className="mb-2">
                  <div className="mb-1 text-xs text-slate-500">ออเดอร์ของลูกค้าคนนี้ — เลือกใบที่มีปัญหา</div>
                  <div className="flex flex-wrap gap-1.5">{chat.orders.map((x) => <button key={x.id} type="button" onClick={() => void loadOrder(`order_id=${x.id}`)} className="rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs hover:bg-slate-50">{x.order_no}</button>)}</div>
                </div>
              )}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manualNo.trim()) void loadOrder(`find=${encodeURIComponent(manualNo.trim())}`); }}>
                <input value={manualNo} onChange={(e) => { setManualNo(e.target.value); touch(); }} placeholder="เลขออเดอร์ / เลขพัสดุ" className={`${input} font-mono`} />
                <button type="submit" disabled={finding} className="shrink-0 rounded-lg border border-slate-300 px-3 text-sm disabled:opacity-50">{finding ? "ค้น…" : "ค้น"}</button>
              </form>
              {findMsg && <p className="mt-1 text-xs text-amber-700">{findMsg} {manualNo.trim() ? "· บันทึกด้วยเลขที่พิมพ์ได้" : ""}</p>}
            </div>
          )}
          {others.length > 0 && (
            <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1.5 text-xs text-amber-800"><Icon name="alert-triangle" /> ออเดอร์นี้มีเรื่องปัญหาอยู่แล้ว {others.length} เรื่อง ({others.map((p) => `${problemTypeLabel(p.problem_type)} · ${problemStatusLabel(p.status)}`).join(", ")}) — เช็กก่อนว่าไม่ซ้ำ</p>
          )}

          <div className={lbl}>ปัญหาแบบไหน</div>
          <div className="flex flex-wrap gap-1.5">
            {PROBLEM_TYPES.map((t) => (
              <button key={t.key} type="button" onClick={() => { setType(t.key); touch(); }}
                className={`rounded-full border px-2.5 py-1 text-xs ${type === t.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-700 hover:bg-slate-50"}`}>{t.label}</button>
            ))}
          </div>

          {type && (
            <>
              <div className={lbl}>{type === "wrong_item" ? "ส่งผิดอะไร → ควรเป็นอะไร" : type === "missing" ? "ชิ้นที่ขาด" : type === "extra" ? "ชิ้นที่ส่งเกิน" : "ชิ้นที่มีปัญหา"} <span className="font-normal text-slate-400">· {typeInfo?.hint}</span></div>
              <div className="space-y-1.5">
                {lines.map((l) => {
                  const it = items[l.key];
                  return (
                    <div key={l.key} className={`rounded-lg border px-2 py-1.5 ${it ? "border-sky-300 bg-sky-50/40" : "border-slate-200"}`}>
                      <label className="flex items-center gap-2 text-xs">
                        <input type="checkbox" checked={!!it} onChange={(e) => setLine(l, e.target.checked)} />
                        <HoverImage url={r2ImageUrl(l.image_key, 160)} size={30} rounded="rounded-md" />
                        <span className="min-w-0 flex-1"><span className="font-mono">{l.sku_code ?? "-"}</span> <span className="text-slate-500">{l.name ?? ""}</span></span>
                        <span className="shrink-0 text-slate-400">สั่ง {l.qty}</span>
                      </label>
                      {it && <ItemExtra it={it} max={l.qty} wrong={type === "wrong_item"} onQty={(q) => patchItem(l.key, { qty: q })} onShould={(v) => patchItem(l.key, should(v))} issue={type === "defect" ? issueOf(it) : null} onIssue={(v) => patchItem(l.key, { issue: v })} />}
                    </div>
                  );
                })}
                {extra.map((x) => (
                  <div key={x.key} className="rounded-lg border border-sky-300 bg-sky-50/40 px-2 py-1.5">
                    <div className="flex items-center gap-2 text-xs">
                      <HoverImage url={r2ImageUrl(x.image_key, 160)} size={30} rounded="rounded-md" />
                      <span className="min-w-0 flex-1"><span className="font-mono">{x.sku_code ?? "-"}</span> <span className="text-slate-500">{x.name ?? ""}</span></span>
                      <button type="button" onClick={() => { setExtra((xs) => xs.filter((y) => y.key !== x.key)); touch(); }} className="text-slate-400 hover:text-rose-600" aria-label="เอาออก"><Icon name="x" /></button>
                    </div>
                    <ItemExtra it={x} max={999} wrong={type === "wrong_item"} onQty={(q) => patchItem(x.key, { qty: q })} onShould={(v) => patchItem(x.key, should(v))} issue={type === "defect" ? issueOf(x) : null} onIssue={(v) => patchItem(x.key, { issue: v })} />
                  </div>
                ))}
                <div className="text-xs">
                  <div className="mb-1 text-slate-400">{lines.length ? "สินค้าไม่อยู่ในออเดอร์? เพิ่มเอง" : "เพิ่มสินค้า"}</div>
                  <SkuPicker value={null} onChange={addExtra} placeholder="ค้นรหัส/ชื่อสินค้า…" />
                </div>
              </div>
            </>
          )}

          <div className={lbl}>ข้อมูลจากลูกค้า</div>
          <textarea value={detail} onChange={(e) => { setDetail(e.target.value); touch(); }} rows={2} placeholder="อาการ / สิ่งที่ลูกค้าเล่า เช่น ได้สีน้ำตาล สั่งสีดำ · ยังไม่แกะซอง" className={input} />
          <input value={phoneNo} onChange={(e) => { setPhoneNo(e.target.value); touch(); }} placeholder="เบอร์ลูกค้า (ถ้ามี)" inputMode="tel" className={`${input} mt-1.5`} />

          <div className={lbl}>เลขพัสดุ 2 ทาง</div>
          <div className="grid grid-cols-2 gap-1.5">
            <input value={retTrack} onChange={(e) => { setRetTrack(e.target.value); touch(); }} placeholder="ลูกค้าส่งกลับ" className={`${input} font-mono`} />
            <input value={reTrack} onChange={(e) => { setReTrack(e.target.value); touch(); }} placeholder="เราส่งของใหม่" className={`${input} font-mono`} />
          </div>
          <p className="mt-1 text-[11px] text-slate-400">ยิงเลขพัสดุที่ลูกค้าส่งกลับที่แท็บ &quot;สแกนรับคืน&quot; → เรื่องเลื่อนเป็น &quot;ได้ของกลับ&quot; ให้เอง</p>

          <div className={lbl}>สถานะ</div>
          <div className="flex flex-wrap gap-1">
            {[...PROBLEM_STEPS, "cancelled" as ProblemStatus].map((s) => {
              const ok = !startStatus || canMoveProblem(startStatus, s);
              const idx = PROBLEM_STEPS.indexOf(status);
              const done = status !== "cancelled" && PROBLEM_STEPS.indexOf(s) >= 0 && PROBLEM_STEPS.indexOf(s) < idx;
              return (
                <button key={s} type="button" disabled={!ok} onClick={() => { setStatus(s); touch(); }}
                  className={`rounded-full px-2.5 py-1 text-xs ${status === s ? tone(s) + " ring-2 ring-slate-400" : done ? "bg-emerald-50 text-emerald-700" : "bg-slate-50 text-slate-500"} disabled:opacity-30`}>
                  {done ? "✓ " : ""}{PROBLEM_STATUS[s].label}
                </button>
              );
            })}
          </div>
          <input value={note} onChange={(e) => { setNote(e.target.value); touch(); }} placeholder="โน้ตภายใน (ลูกค้าไม่เห็น)" className={`${input} mt-2`} />
        </div>
      </div>
      <CustomerMessageModal row={msgOpen ? { problem_type: type, status, order_no: o?.order_no ?? row?.order_no ?? manualNo, problem_items: pickedItems, reship_tracking_no: reTrack || null, return_tracking_no: retTrack || null } : null} onClose={() => setMsgOpen(false)} />
    </ERPModal>
  );
}

function ItemExtra({ it, max, wrong, onQty, onShould, issue, onIssue }: {
  it: ProblemItem; max: number; wrong: boolean; onQty: (q: number) => void; onShould: (v: SkuPickerValue | null) => void;
  /** สินค้าชำรุด = โชว์ช่อง "จดเป็นปัญหาของสินค้า" (null = ไม่โชว์) */
  issue: ProblemItemIssue | null; onIssue: (v: ProblemItemIssue) => void;
}) {
  const val: SkuPickerValue | null = it.should_sku_id && it.should_sku_code ? { id: it.should_sku_id, code: it.should_sku_code, name: it.should_name ?? "", image_key: it.should_image_key ?? null, image_url: r2ImageUrl(it.should_image_key ?? null, 160) } as SkuPickerValue : null;
  return (
    <>
    <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-6 text-xs">
      {max > 1 && (
        <span className="inline-flex items-center gap-1">
          จำนวน
          <button type="button" onClick={() => onQty(Math.max(1, it.qty - 1))} className="h-6 w-6 rounded border border-slate-300">−</button>
          <b className="w-5 text-center font-medium">{it.qty}</b>
          <button type="button" onClick={() => onQty(Math.min(max, it.qty + 1))} className="h-6 w-6 rounded border border-slate-300">+</button>
        </span>
      )}
      {wrong && (
        <span className="flex min-w-[12rem] flex-1 items-center gap-1.5">
          <span className="shrink-0 text-slate-500">→ ควรเป็น</span>
          <span className="min-w-0 flex-1"><SkuPicker value={val} onChange={onShould} placeholder="เลือกรหัสที่ถูกต้อง…" /></span>
        </span>
      )}
    </div>
    {issue && it.sku_code && (
      <div className={`mt-1.5 ml-6 rounded-lg border px-2 py-1.5 text-xs ${issue.on ? "border-amber-200 bg-amber-50/60" : "border-slate-200"}`}>
        <label className="flex items-center gap-1.5 font-medium text-slate-700">
          <input type="checkbox" checked={issue.on} onChange={(e) => onIssue({ ...issue, on: e.target.checked })} />
          จดเป็น &quot;ปัญหาของสินค้า&quot; ด้วย <span className="font-normal text-slate-400">(ฝ่ายผลิตเห็นที่ BOM · ใบสั่งผลิต · QC)</span>
        </label>
        {issue.on && (
          <div className="mt-1.5 space-y-1.5 pl-5">
            <input value={issue.text} onChange={(e) => onIssue({ ...issue, text: e.target.value })} maxLength={200} placeholder="อาการสั้น ๆ เช่น ซิปพัง · สีตก"
              className="w-full rounded-md border border-slate-300 px-2 py-1 text-xs" />
            <div className="flex flex-wrap gap-1">
              {([["all", "ทุกสีในรุ่น"], ["sku", `เฉพาะ ${it.sku_code}`]] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => onIssue({ ...issue, scope: k })}
                  className={`rounded-md border px-2 py-0.5 ${issue.scope === k ? "border-amber-500 bg-amber-100 text-amber-900" : "border-slate-200 text-slate-500"}`}>{l}</button>
              ))}
            </div>
            {!issue.text.trim() && <p className="text-[11px] text-amber-700">ใส่อาการก่อน ไม่งั้นจะไม่จด</p>}
            <p className="text-[11px] text-slate-400">อาการเดิมที่จดไว้แล้ว = ไม่จดซ้ำ นับเพิ่มเป็นครั้ง · ลบเรื่อง/เลิกติ๊ก = ถอนให้เอง</p>
          </div>
        )}
      </div>
    )}
    </>
  );
}
