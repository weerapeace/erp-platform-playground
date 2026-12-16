"use client";

// ============================================================
// 📦 แท็บ "ส่งของตามไป" — /order-ops/after-sales?kind=followup (เจ้าของเลือกข้อเสนอ 1-5 · 2026-12-16)
//   ① เช็กประวัติแพ็ค: ค้นเลขออเดอร์/เลขพัสดุ → ใส่อะไร ข้ามอะไร ใครแพ็ค โต๊ะไหน เวลา + ปุ่มดูคลิป (คลิปอยู่ในเครื่องโต๊ะแพ็ค)
//   ② เปิดงานส่งตาม ผูกออเดอร์เดิม (ไม่สร้างออเดอร์ใหม่ในร้าน) · ของที่ขาดเติมให้เอง + เพิ่ม/ลบเอง (SkuPicker) · สาเหตุ · ที่อยู่แก้ได้
//   ③ เข้าคิวหน้าแพ็ค → แพ็คเสร็จ = รอใส่เลขพัสดุ → ส่งแล้ว → ปิด   ④ สรุปรายเดือน
// API /api/order-ops/followups · กติกา lib/order-followup · ลบ = ถังขยะ (ย้อนได้ใน toast) · ทุกการแก้ลงประวัติ
// ============================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePermission } from "@/components/auth";
import { ErrorState, LoadingState } from "@/components/state-views";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Pager } from "@/components/pager";
import { StatFilterCards } from "@/components/stat-filter-cards";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT, useLang } from "@/components/i18n";
import { useOpenParam } from "@/lib/open-param";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { SkuPicker } from "@/components/pickers";
import { r2ImageUrl } from "@/lib/r2-image";
import { manualReasonLabel, PACK_PROBLEMS } from "@/lib/packing";
import {
  FOLLOWUP_REASONS, FOLLOWUP_STATUS, followupReasonLabel, isFollowupStatus, mergeFollowupItems, nextFollowupStatuses,
  type FollowupItem, type FollowupReport, type FollowupStatus,
} from "@/lib/order-followup";
import type { FollowupRow, PackHistoryOrder, PackHistorySession } from "@/lib/order-followup-server";
import { Field, HistoryList, Pill, TrashToggle, fmtDate, inputCls, opsJson } from "../shared";

type Summary = { open?: number; waiting_pack?: number; packed?: number; shipped?: number; total?: number };
const API = "/api/order-ops/followups";
const post = <T,>(body: Record<string, unknown>) => opsJson<T>(API, { method: "POST", body: JSON.stringify(body) });

function StatusPill({ s }: { s: string }) {
  const { lang } = useLang();
  const i = isFollowupStatus(s) ? FOLLOWUP_STATUS[s] : null;
  return <Pill tone={i?.tone ?? "neutral"}>{i ? (lang === "en" ? i.label_en : i.label) : s}</Pill>;
}
const itemsText = (items: FollowupItem[]) => items.map((i) => `${i.code || i.name}${i.qty > 1 ? ` ×${i.qty}` : ""}`).join(", ");

export function FollowupView({ onCount }: { onCount: (n: number) => void }) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const canEdit = usePermission("order_ops.edit");
  const canDelete = usePermission("order_ops.delete");
  const [filter, setFilter] = useState("active");
  const [q, setQ] = useState("");
  const [trash, setTrash] = useState(false);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<FollowupRow[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<FollowupRow | Draft | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [bump, setBump] = useState(0);
  const reload = () => setBump((b) => b + 1);

  useOpenParam(true, (id) => {
    void opsJson<{ row: FollowupRow }>(`${API}?id=${encodeURIComponent(id)}`).then((r) => setEditing(r.row)).catch(() => toast.error(t("ไม่พบงานนี้ หรือไม่มีสิทธิ์ดู", "Job not found or no access")));
  });

  const statusFilter = filter === "active" ? ["open", "waiting_pack", "packed"] : filter === "all" ? [] : [filter];
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    const p = new URLSearchParams({ page: String(page) });
    if (trash) p.set("trash", "1"); else if (statusFilter.length) p.set("status", statusFilter.join(","));
    if (q.trim()) p.set("q", q.trim());
    try {
      const r = await opsJson<{ rows: FollowupRow[]; total: number; summary: Summary }>(`${API}?${p}`);
      setRows(r.rows); setTotal(r.total);
      if (!trash) { setSummary(r.summary); onCount((r.summary.open ?? 0) + (r.summary.waiting_pack ?? 0) + (r.summary.packed ?? 0)); }
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, trash, filter, q]);
  useEffect(() => { const h = setTimeout(() => void load(), q ? 300 : 0); return () => clearTimeout(h); }, [load, bump, q]);
  useEffect(() => { setPage(1); }, [filter, trash, q]);

  const move = async (r: FollowupRow, to: FollowupStatus, tracking?: string) => {
    try {
      const res = await post<{ row: FollowupRow; prev?: string }>({ action: "move", id: r.id, status: to, tracking_no: tracking });
      reload();
      if (editing && "id" in editing && editing.id === r.id) setEditing(res.row);
      const prev = res.prev ?? r.status;
      toast.undo(`${r.case_no ?? ""} → ${lang === "en" ? FOLLOWUP_STATUS[to].label_en : FOLLOWUP_STATUS[to].label}`, async () => {
        try { await post({ action: "move", id: r.id, status: prev }); reload(); if (editing && "id" in editing && editing.id === r.id) setEditing(null); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const del = async (r: FollowupRow, restore = false) => {
    try {
      await opsJson(API, { method: "DELETE", body: JSON.stringify({ id: r.id, restore }) });
      reload(); setEditing(null);
      if (!restore) toast.undo(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), async () => { await opsJson(API, { method: "DELETE", body: JSON.stringify({ id: r.id, restore: true }) }); reload(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  const columns: MiniColumn<FollowupRow>[] = [
    { key: "no", header: t("งาน / ออเดอร์เดิม", "Job / original order"), width: "1.3fr", locked: true, sortValue: (r) => r.case_no ?? "", cell: (r) => (
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-800">{r.case_no ?? "-"}{r.source === "packing" && <Pill tone="warning" title={t("เปิดเองตอนแพ็ค (กดข้ามของแถม)", "Opened automatically at packing (gift skipped)")}>{t("จากหน้าแพ็ค", "From packing")}</Pill>}</div>
        <div className="truncate text-xs text-slate-500">{r.order_no ?? "-"} · {r.customer_name ?? "-"}</div>
      </div>) },
    { key: "reason", header: t("สาเหตุ", "Reason"), width: "9rem", sortValue: (r) => r.topic ?? "", cell: (r) => <span className="text-xs">{followupReasonLabel(r.topic, lang)}</span> },
    { key: "items", header: t("ของที่ต้องส่ง", "Items to send"), width: "1.4fr", cell: (r) => (
      <div className="flex min-w-0 items-center gap-1.5">
        {r.items.slice(0, 3).map((i, k) => <HoverImage key={k} url={r2ImageUrl(i.image_key, 200)} size={26} fallback={<Icon name={i.source === "gift" ? "gift" : "package"} />} caption={`${i.code} ${i.name}`} />)}
        <span className="truncate text-xs text-slate-600">{itemsText(r.items)}</span>
      </div>) },
    { key: "status", header: t("สถานะ", "Status"), width: "10rem", sortValue: (r) => FOLLOWUP_STATUSES_ORDER.indexOf(r.status), cell: (r) => <StatusPill s={r.status} /> },
    { key: "track", header: t("เลขพัสดุส่งตาม", "Follow-up tracking"), width: "9rem", defaultHidden: false, cell: (r) => <span className="font-mono text-xs">{r.reship_tracking_no ?? "-"}</span> },
    { key: "at", header: t("เปิดเมื่อ", "Opened"), width: "8rem", sortValue: (r) => r.created_at, cell: (r) => <span className="text-xs text-slate-500">{fmtDate(r.created_at)}</span> },
    { key: "act", header: "", width: "9rem", noExport: true, cell: (r) => trash ? (
      canDelete ? <button type="button" onClick={(e) => { e.stopPropagation(); void del(r, true); }} className="rounded-lg border border-slate-300 px-2 py-1 text-xs">{t("กู้คืน", "Restore")}</button> : null
    ) : canEdit ? <QuickNext r={r} onMove={move} onOpen={() => setEditing(r)} /> : null },
  ];

  const cards = [
    { key: "active", label: t("ค้างอยู่", "Open"), value: (summary.open ?? 0) + (summary.waiting_pack ?? 0) + (summary.packed ?? 0), tone: "warning" as const },
    { key: "open", label: t("เปิดงาน (ยังไม่เข้าคิว)", "Open (not queued)"), value: summary.open, tone: "warning" as const },
    { key: "waiting_pack", label: t("รอแพ็ค", "Waiting to pack"), value: summary.waiting_pack, tone: "info" as const },
    { key: "packed", label: t("รอเลขพัสดุ", "Needs tracking no."), value: summary.packed, tone: "info" as const },
    { key: "shipped", label: t("ส่งแล้ว", "Shipped"), value: summary.shipped, tone: "success" as const },
    { key: "all", label: t("ทั้งหมด", "All"), value: summary.total, tone: "neutral" as const },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900">
        {t("ลูกค้าทักว่าไม่ได้ของแถม/ของไม่ครบ → เช็กประวัติแพ็ค แล้วเปิดงานส่งตาม (ผูกออเดอร์เดิม ไม่สร้างออเดอร์ใหม่ในร้าน) · ถ้าคนแพ็คกด \"ข้าม (ของหมด)\" ระบบเปิดงานรอไว้ให้เอง",
          "Customer says the free gift/an item is missing → check the packing history, then open a follow-up (linked to the original order, no new shop order) · if the packer pressed \"Skip (out of stock)\" a job is opened automatically")}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setHistoryOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white"><Icon name="history" /> {t("เช็กประวัติแพ็ค", "Check packing history")}</button>
        {canEdit && <button type="button" onClick={() => setEditing(emptyDraft())} className="inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 py-2 text-sm font-medium text-violet-800"><Icon name="add" /> {t("เปิดงานส่งตาม", "New follow-up")}</button>}
        <button type="button" onClick={() => setReportOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"><Icon name="chart" /> {t("สรุปรายเดือน", "Monthly summary")}</button>
        <div className="ml-auto flex items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นเลขงาน / ออเดอร์ / ลูกค้า / เลขพัสดุ", "Search job / order / customer / tracking")} className={`${inputCls} w-64 max-w-full`} />
          <TrashToggle on={trash} onChange={setTrash} />
        </div>
      </div>
      {!trash && <StatFilterCards cards={cards} value={filter} onChange={setFilter} showZero compact />}
      {error ? <ErrorState title={t("โหลดรายการไม่ได้", "Couldn't load the list")} hint={error} onRetry={() => void load()} />
        : loading && !rows.length ? <LoadingState />
        : (
          <>
            <MiniTable rows={rows} columns={columns} rowKey={(r) => r.id} onRowClick={(r) => !trash && setEditing(r)}
              emptyText={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีงานส่งของตามไป — กด \"เช็กประวัติแพ็ค\" เมื่อลูกค้าทักมา", "No follow-up jobs yet — press \"Check packing history\" when a customer gets in touch")} />
            <Pager page={page - 1} pageSize={50} total={total} onPage={(p) => setPage(p + 1)} unitLabel={t("งาน", "jobs")} hideWhenSingle />
          </>
        )}
      {historyOpen && <PackHistoryModal onClose={() => setHistoryOpen(false)} canEdit={canEdit}
        onOpenFollowup={(d) => { setHistoryOpen(false); setEditing(d); }} onOpenJob={(id) => { setHistoryOpen(false); void opsJson<{ row: FollowupRow }>(`${API}?id=${id}`).then((r) => setEditing(r.row)).catch((e) => toast.error((e as Error).message)); }} />}
      {editing && <FollowupEditor value={editing} canEdit={canEdit} canDelete={canDelete} onClose={() => setEditing(null)} onSaved={(r) => { reload(); setEditing(r); }} onMove={move} onDelete={(r) => void del(r)} />}
      {reportOpen && <ReportModal onClose={() => setReportOpen(false)} />}
    </div>
  );
}
const FOLLOWUP_STATUSES_ORDER = ["open", "waiting_pack", "packed", "shipped", "closed", "cancelled"];

/** ปุ่มขั้นต่อไปในแถว (ส่งแล้วต้องใส่เลขพัสดุ → เปิดป๊อป) */
function QuickNext({ r, onMove, onOpen }: { r: FollowupRow; onMove: (r: FollowupRow, to: FollowupStatus) => void; onOpen: () => void }) {
  const t = useT();
  const step: { to: FollowupStatus; label: string } | null = r.status === "open" ? { to: "waiting_pack", label: t("ส่งเข้าคิวแพ็ค", "Send to packing") }
    : r.status === "shipped" ? { to: "closed", label: t("ปิดงาน", "Close") } : null;
  if (r.status === "packed") return <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-medium text-white">{t("ใส่เลขพัสดุ", "Add tracking")}</button>;
  if (!step) return null;
  return <button type="button" onClick={(e) => { e.stopPropagation(); onMove(r, step.to); }} className="rounded-lg border border-violet-300 bg-white px-2 py-1 text-xs font-medium text-violet-800">{step.label}</button>;
}

/* ───────────── ป๊อปเปิด/แก้งาน ───────────── */

type Draft = { draft: true; platform_order_id: string | null; order_no: string | null; customer_name: string | null; customer_phone: string | null; shipping_address: string | null; items: FollowupItem[]; topic: string; detail: string | null; packing_session_id: string | null };
const emptyDraft = (): Draft => ({ draft: true, platform_order_id: null, order_no: null, customer_name: null, customer_phone: null, shipping_address: null, items: [], topic: "forgot_gift", detail: null, packing_session_id: null });

function FollowupEditor({ value, canEdit, canDelete, onClose, onSaved, onMove, onDelete }: {
  value: FollowupRow | Draft; canEdit: boolean; canDelete: boolean; onClose: () => void; onSaved: (r: FollowupRow) => void;
  onMove: (r: FollowupRow, to: FollowupStatus, tracking?: string) => void; onDelete: (r: FollowupRow) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const row = "draft" in value ? null : value;
  const locked = !!row && (row.status === "closed" || row.status === "cancelled");
  const readOnly = !canEdit || locked;
  const [orderNo, setOrderNo] = useState(value.order_no ?? "");
  const [orderId, setOrderId] = useState<string | null>(value.platform_order_id);
  const [form, setForm] = useState({ customer_name: value.customer_name ?? "", customer_phone: value.customer_phone ?? "", shipping_address: value.shipping_address ?? "", topic: value.topic ?? "other", detail: value.detail ?? "" });
  const [items, setItems] = useState<FollowupItem[]>(value.items);
  const [finding, setFinding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tracking, setTracking] = useState(row?.reship_tracking_no ?? "");
  const [logs, setLogs] = useState<{ id: string; action: string; metadata: Record<string, unknown> | null; created_at: string }[]>([]);
  const [packs, setPacks] = useState<{ id: string; status: string; packer_name: string | null; station: string | null; started_at: string; duration_sec: number }[]>([]);
  const initial = useMemo(() => JSON.stringify({ orderId: value.platform_order_id, items: value.items, ...{ customer_name: value.customer_name ?? "", customer_phone: value.customer_phone ?? "", shipping_address: value.shipping_address ?? "", topic: value.topic ?? "other", detail: value.detail ?? "" } }), [value]);
  const dirty = JSON.stringify({ orderId, items, ...form }) !== initial;

  useEffect(() => {
    if (!row) return;
    void opsJson<{ history: typeof logs; pack_sessions: typeof packs }>(`${API}?id=${row.id}`).then((r) => { setLogs(r.history); setPacks(r.pack_sessions); }).catch(() => {});
  }, [row]);

  // ออเดอร์เดิม: ค้นด้วยประวัติแพ็ค → เติมของที่ขาด + ที่อยู่
  const findOrder = async () => {
    const code = orderNo.trim();
    if (!code) return;
    setFinding(true);
    try {
      const r = await opsJson<{ orders: PackHistoryOrder[] }>(`${API}?history=${encodeURIComponent(code)}`);
      const o = r.orders[0];
      if (!o) { toast.warning(t("ไม่พบออเดอร์นี้ในศูนย์ออเดอร์", "Order not found in the order centre")); return; }
      setOrderId(o.id); setOrderNo(o.order_no ?? code);
      const b = await opsJson<{ order: { customer_name: string | null; customer_phone: string | null; address: string | null } }>(`${API}?order_id=${o.id}`).catch(() => null);
      setForm((f) => ({ ...f, customer_name: f.customer_name || b?.order.customer_name || o.customer_name || "", customer_phone: f.customer_phone || b?.order.customer_phone || "", shipping_address: f.shipping_address || b?.order.address || "", topic: o.missing.length ? o.missing_reason : f.topic }));
      if (o.missing.length && !items.length) { setItems(o.missing); toast.info(t(`เติมของที่ขาดจากบันทึกแพ็คให้ ${o.missing.length} รายการ`, `Filled ${o.missing.length} missing item(s) from the packing record`)); }
    } catch (e) { toast.error((e as Error).message); }
    finally { setFinding(false); }
  };

  const save = async (toQueue: boolean) => {
    setSaving(true);
    try {
      const r = await post<{ row: FollowupRow }>({ action: "save", id: row?.id, platform_order_id: orderId, order_no: orderNo.trim() || null, items, ...form, to_queue: toQueue, packing_session_id: "draft" in value ? value.packing_session_id : undefined });
      toast.success(toQueue ? t(`ส่งเข้าคิวหน้าแพ็คแล้ว · ${r.row.case_no ?? ""}`, `Sent to the packing queue · ${r.row.case_no ?? ""}`) : t(`บันทึกแล้ว · ${r.row.case_no ?? ""}`, `Saved · ${r.row.case_no ?? ""}`));
      onSaved(r.row);
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  const setQty = (k: number, d: number) => setItems((list) => list.map((x, i) => (i === k ? { ...x, qty: Math.min(999, Math.max(1, x.qty + d)) } : x)));
  const removeItem = (k: number) => {
    const prev = items;
    setItems((list) => list.filter((_, i) => i !== k));
    toast.undo(t("เอาออกจากรายการแล้ว", "Removed from the list"), () => setItems(prev));
  };

  const footer = (
    <div className="flex w-full flex-wrap items-center gap-2">
      {row && canDelete && !locked && <button type="button" onClick={() => onDelete(row)} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-700"><Icon name="delete" /> {t("ลบ", "Delete")}</button>}
      <div className="ml-auto flex flex-wrap gap-2">
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">{t("ปิด", "Close")}</button>
        {!readOnly && <button type="button" disabled={saving || !items.length} onClick={() => void save(false)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium disabled:opacity-50">{t("บันทึก", "Save")}</button>}
        {!readOnly && (!row || row.status === "open") && <button type="button" disabled={saving || !items.length || !orderId} onClick={() => void save(true)} title={!orderId ? t("ต้องผูกออเดอร์ในระบบก่อนถึงจะเข้าคิวแพ็คได้", "Link an order first to queue it for packing") : undefined}
          className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"><Icon name="truck" /> {t("บันทึก + ส่งเข้าคิวแพ็ค", "Save + send to packing")}</button>}
      </div>
    </div>
  );

  return (
    <ERPModal open onClose={onClose} size="lg" hasUnsavedChanges={dirty && !readOnly} storageKey="order-followup-editor"
      title={row ? `${t("ส่งของตามไป", "Follow-up shipment")} ${row.case_no ?? ""}` : t("เปิดงานส่งของตามไป", "New follow-up shipment")}
      description={row ? undefined : t("ผูกออเดอร์เดิม — ไม่สร้างออเดอร์ใหม่ในร้าน · ไม่ตัดสต๊อก", "Linked to the original order — no new shop order · stock isn't deducted")} footer={footer}>
      <div className="flex flex-col gap-3">
        {row && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <StatusPill s={row.status} />
            {row.packed_at && <span className="text-xs text-slate-500">{t("แพ็คเมื่อ", "Packed")} {fmtDate(row.packed_at)}</span>}
            {canEdit && (
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                {nextFollowupStatuses(row.status).filter((s) => s !== "shipped").map((s) => (
                  <button key={s} type="button" disabled={dirty} title={dirty ? t("บันทึกก่อนเปลี่ยนสถานะ", "Save before changing status") : undefined} onClick={() => onMove(row, s)}
                    className={`rounded-lg border px-2 py-1 text-xs disabled:opacity-50 ${s === "cancelled" ? "border-rose-200 text-rose-700" : "border-slate-300 bg-white text-slate-700"}`}>
                    → {lang === "en" ? FOLLOWUP_STATUS[s].label_en : FOLLOWUP_STATUS[s].label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {row && canEdit && nextFollowupStatuses(row.status).includes("shipped") && (
          <div className="flex flex-wrap items-end gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
            <Field label={t("เลขพัสดุที่ส่งตามไป", "Follow-up tracking number")}><input value={tracking} onChange={(e) => setTracking(e.target.value)} className={`${inputCls} w-56 font-mono`} placeholder="TH0123456789" /></Field>
            <button type="button" disabled={!tracking.trim() || dirty} onClick={() => onMove(row, "shipped", tracking)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{t("ส่งแล้ว", "Mark shipped")}</button>
          </div>
        )}
        {row?.reship_tracking_no && row.status !== "packed" && <p className="text-sm">{t("เลขพัสดุส่งตาม", "Follow-up tracking")}: <span className="font-mono font-semibold">{row.reship_tracking_no}</span></p>}

        <Field label={t("ออเดอร์เดิม (เลขออเดอร์ / เลขพัสดุ)", "Original order (order no. / tracking no.)")}>
          <div className="flex gap-2">
            <input value={orderNo} disabled={readOnly} onChange={(e) => { setOrderNo(e.target.value); setOrderId(null); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void findOrder(); } }} className={`${inputCls} font-mono`} />
            {!readOnly && <button type="button" onClick={() => void findOrder()} disabled={finding || !orderNo.trim()} className="shrink-0 rounded-lg border border-slate-300 px-3 text-sm disabled:opacity-50">{finding ? t("กำลังค้น…", "Searching…") : t("ค้น", "Find")}</button>}
          </div>
          <p className={`mt-1 text-xs ${orderId ? "text-emerald-700" : "text-amber-700"}`}>{orderId ? t("ผูกออเดอร์ในระบบแล้ว", "Linked to an order in the system") : t("ยังไม่ผูกออเดอร์ — กด \"ค้น\" (ต้องผูกถึงจะเข้าคิวหน้าแพ็คได้)", "Not linked yet — press \"Find\" (must be linked to go to the packing queue)")}</p>
        </Field>

        <Field label={t("สาเหตุ", "Reason")}>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {FOLLOWUP_REASONS.map((r) => (
              <button key={r.key} type="button" disabled={readOnly} onClick={() => setForm((f) => ({ ...f, topic: r.key }))}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-sm ${form.topic === r.key ? "border-violet-500 bg-violet-50 font-medium text-violet-900" : "border-slate-200 text-slate-700"}`}>
                <Icon name={r.icon} /> {lang === "en" ? r.label_en : r.label}
              </button>
            ))}
          </div>
        </Field>

        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">{t("ของที่ต้องส่งตาม", "Items to send")} <span className="text-xs font-normal text-slate-400">{t("(ไม่ตัดสต๊อก · ของแถมตัดตามสวิตช์ของแถมเดิมตอนแพ็ค)", "(no stock deduction · gifts follow the existing gift-stock switch when packed)")}</span></p>
          {items.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 px-3 py-3 text-center text-xs text-slate-400">{t("ยังไม่มีรายการ — กด \"ค้น\" ออเดอร์เพื่อเติมของที่ขาด หรือเลือกสินค้าด้านล่าง", "No items yet — find the order to fill in what's missing, or pick products below")}</p> : (
            <ul className="flex flex-col gap-1.5">
              {items.map((it, k) => (
                <li key={k} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
                  <HoverImage url={r2ImageUrl(it.image_key, 200)} size={36} fallback={<Icon name={it.source === "gift" ? "gift" : "package"} />} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm"><span className="font-mono">{it.code}</span> {it.name}</p>
                    <p className="text-[11px] text-slate-500">{it.source === "gift" ? `${t("ของแถม", "Gift")}${it.rule_name ? ` · ${it.rule_name}` : ""}` : it.source === "item" ? t("สินค้าในออเดอร์ที่ขาด", "Missing order item") : t("เพิ่มเอง", "Added by hand")}{!it.sku_id ? ` · ${t("ยังไม่รู้ SKU (ยิงบาร์โค้ดไม่ได้ ติ๊กมือแทน)", "SKU unknown (can't scan — tick by hand)")}` : ""}</p>
                  </div>
                  {!readOnly && <button type="button" onClick={() => setQty(k, -1)} className="h-8 w-8 rounded-lg border border-slate-300">−</button>}
                  <span className="w-8 text-center font-semibold tabular-nums">{it.qty}</span>
                  {!readOnly && <button type="button" onClick={() => setQty(k, 1)} className="h-8 w-8 rounded-lg border border-slate-300">+</button>}
                  {!readOnly && <button type="button" onClick={() => removeItem(k)} aria-label={t("เอาออก", "Remove")} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"><Icon name="delete" /></button>}
                </li>
              ))}
            </ul>
          )}
          {!readOnly && (
            <div className="mt-2">
              <SkuPicker value={null} placeholder={t("+ เพิ่มสินค้า (ค้น/ยิงบาร์โค้ด)", "+ Add a product (search/scan)")} onChange={(v) => { if (v) setItems((list) => mergeFollowupItems([...list, { sku_id: v.id, code: v.code, name: v.name, qty: 1, source: "manual", image_key: v.image_key ?? null }])); }} />
            </div>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t("ชื่อผู้รับ", "Recipient")}><input value={form.customer_name} disabled={readOnly} onChange={(e) => setForm((f) => ({ ...f, customer_name: e.target.value }))} className={inputCls} /></Field>
          <Field label={t("เบอร์โทร", "Phone")}><input value={form.customer_phone} disabled={readOnly} onChange={(e) => setForm((f) => ({ ...f, customer_phone: e.target.value }))} className={inputCls} inputMode="tel" /></Field>
        </div>
        <Field label={t("ที่อยู่จัดส่ง (ของออเดอร์เดิม แก้ได้)", "Shipping address (from the original order, editable)")}>
          <textarea value={form.shipping_address} disabled={readOnly} onChange={(e) => setForm((f) => ({ ...f, shipping_address: e.target.value }))} rows={3} className={inputCls} />
        </Field>
        <Field label={t("โน้ต", "Note")}><textarea value={form.detail} disabled={readOnly} onChange={(e) => setForm((f) => ({ ...f, detail: e.target.value }))} rows={2} className={inputCls} /></Field>

        {row && packs.length > 0 && (
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">{t("บันทึกแพ็คงานนี้", "Packing records for this job")}</p>
            <ul className="space-y-1 text-xs text-slate-600">{packs.map((p) => <li key={p.id}>{fmtDate(p.started_at)} · {p.packer_name ?? "-"}{p.station ? ` (${p.station})` : ""} · {p.status === "done" ? t("แพ็คเสร็จ", "Packed") : p.status === "voided" ? t("ยกเลิก", "Voided") : p.status}</li>)}</ul>
          </div>
        )}
        {row && <div><p className="mb-1 text-sm font-medium text-slate-700">{t("ประวัติ", "History")}</p><HistoryList logs={logs} /></div>}
      </div>
    </ERPModal>
  );
}

/* ───────────── ① ประวัติแพ็ค ───────────── */

function PackHistoryModal({ onClose, canEdit, onOpenFollowup, onOpenJob }: { onClose: () => void; canEdit: boolean; onOpenFollowup: (d: Draft) => void; onOpenJob: (id: string) => void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [orders, setOrders] = useState<PackHistoryOrder[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const search = async () => {
    if (!code.trim()) return;
    setLoading(true); setError(null);
    try { setOrders((await opsJson<{ orders: PackHistoryOrder[] }>(`${API}?history=${encodeURIComponent(code.trim())}`)).orders); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };
  const openFrom = async (o: PackHistoryOrder) => {
    const b = await opsJson<{ order: { customer_name: string | null; customer_phone: string | null; address: string | null } }>(`${API}?order_id=${o.id}`).catch(() => null);
    onOpenFollowup({ draft: true, platform_order_id: o.id, order_no: o.order_no, customer_name: b?.order.customer_name ?? o.customer_name, customer_phone: b?.order.customer_phone ?? null, shipping_address: b?.order.address ?? null, items: o.missing, topic: o.missing.length ? o.missing_reason : "forgot_gift", detail: null, packing_session_id: o.last_session_id });
  };
  return (
    <ERPModal open onClose={onClose} size="lg" storageKey="order-followup-history" title={t("เช็กประวัติแพ็ค", "Check packing history")} description={t("ค้นเลขออเดอร์ หรือยิงเลขพัสดุ — ดูว่าใส่อะไร ข้ามอะไร ใครแพ็ค โต๊ะไหน", "Search an order no. or scan a tracking no. — see what went in, what was skipped, who packed and at which table")}>
      <div className="flex flex-col gap-3">
        <div className="flex gap-2">
          <input autoFocus value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} placeholder={t("เลขออเดอร์ / เลขพัสดุ", "Order no. / tracking no.")} className={`${inputCls} font-mono`} />
          <button type="button" onClick={() => void search()} disabled={loading || !code.trim()} className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white disabled:opacity-50"><Icon name="search" /> {t("ค้น", "Search")}</button>
        </div>
        {error ? <ErrorState title={t("ค้นไม่สำเร็จ", "Search failed")} hint={error} onRetry={() => void search()} />
          : loading ? <LoadingState label={t("กำลังค้น…", "Searching…")} />
          : orders === null ? null
          : orders.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">{t("ไม่พบออเดอร์ — ลองเลขอื่น (เลขออเดอร์ร้าน / เลขพัสดุ)", "No order found — try another number (shop order no. / tracking no.)")}</p>
          : orders.map((o) => (
            <div key={o.id} className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-lg font-bold text-slate-900">{o.order_no}</p>
                <span className="text-xs text-slate-500">{[o.platform, o.customer_name, o.tracking_no].filter(Boolean).join(" · ")}</span>
              </div>
              <p className="text-xs text-slate-500">{o.packed_at ? `${t("แพ็คแล้ว", "Packed")} ${fmtDate(o.packed_at)}` : t("ยังไม่มีบันทึกแพ็คเสร็จ", "No finished packing record")}</p>
              {o.followups.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {o.followups.map((f) => <button key={f.id} type="button" onClick={() => onOpenJob(f.id)} className="inline-flex items-center gap-1 rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-xs text-violet-800"><Icon name="truck" /> {f.case_no} · <StatusPill s={f.status} /></button>)}
                </div>
              )}
              {o.sessions.length === 0 ? <p className="mt-2 text-sm text-slate-400">{t("ออเดอร์นี้ไม่ได้แพ็คผ่านหน้าแพ็คของระบบ (ไม่มีบันทึก)", "This order wasn't packed through the packing station (no record)")}</p>
                : <div className="mt-2 flex flex-col gap-2">{o.sessions.map((s) => <SessionCard key={s.id} s={s} orderNo={o.order_no} />)}</div>}
              {o.missing.length > 0 && <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-amber-900"><Icon name="warning" /> {t("ของที่ขาดจากบันทึกล่าสุด", "Missing from the latest record")}: {itemsText(o.missing)}</p>}
              {canEdit && <button type="button" onClick={() => void openFrom(o)} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-sm font-medium text-white"><Icon name="truck" /> {t("เปิดงานส่งตามจากออเดอร์นี้", "Open a follow-up for this order")}</button>}
            </div>
          ))}
      </div>
    </ERPModal>
  );
}

function SessionCard({ s, orderNo }: { s: PackHistorySession; orderNo: string | null }) {
  const t = useT();
  const { lang } = useLang();
  const mm = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
  const statusText = s.status === "done" ? t("แพ็คเสร็จ", "Packed") : s.status === "problem" ? t("มีปัญหา", "Problem") : s.status === "voided" ? t("ยกเลิกบันทึก", "Voided") : s.status === "packing" ? t("กำลังแพ็ค", "Packing") : s.status;
  const prob = PACK_PROBLEMS.find((p) => p.key === s.problem);
  return (
    <div className={`rounded-lg border px-2.5 py-2 ${s.status === "voided" ? "border-slate-200 bg-slate-50 opacity-70" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <Pill tone={s.status === "done" ? "success" : s.status === "problem" ? "danger" : "neutral"}>{statusText}</Pill>
        {s.followup_case_id && <Pill tone="accent">{t("งานส่งตาม", "Follow-up")}</Pill>}
        <span><Icon name="user" /> {s.packer_name ?? "-"}</span>
        <span className="text-slate-500">{t("โต๊ะ", "Table")} {s.station ?? "-"}</span>
        <span className="text-slate-500">{fmtDate(s.started_at)}{s.duration_sec ? ` · ${mm(s.duration_sec)} ${t("นาที", "min")}` : ""}</span>
        {s.box_used && <span className="text-slate-500">{t("กล่อง", "Box")} {s.box_used}</span>}
        {s.clip ? (
          <a href={`/packing?tab=clips&q=${encodeURIComponent(orderNo ?? "")}`} target="_blank" rel="noreferrer" title={t("คลิปเก็บในเครื่องโต๊ะแพ็ค — เปิดลิงก์นี้ที่เครื่องโต๊ะที่แพ็ค", "Clips are stored on the packing-table device — open this link on that device")}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-xs font-medium text-sky-800"><Icon name="video" /> {t("ดูคลิป", "View clip")} ({mm(s.clip.duration_sec)})</a>
        ) : <span className="ml-auto text-xs text-slate-400">{t("ไม่มีคลิป", "No clip")}</span>}
      </div>
      {s.status === "problem" && <p className="mt-1 text-xs text-rose-700">{prob ? (lang === "en" ? prob.en : prob.label) : s.problem}{s.problem_note ? ` · ${s.problem_note}` : ""}</p>}
      {s.special_ack_at && <p className="mt-1 text-xs text-pink-700">{t("รับทราบงานพิเศษ", "Special work acknowledged")} {fmtDate(s.special_ack_at)} {s.special_ack_by ?? ""}</p>}
      {(s.lines.length > 0 || s.gifts.length > 0) && (
        <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
          {s.lines.map((l) => {
            const ok = l.scanned + l.manual >= l.qty;
            return (
              <li key={l.id} className={`flex items-start gap-1.5 rounded-md px-2 py-1 text-xs ${ok ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900"}`}>
                <Icon name={ok ? "done" : "warning"} />
                <span className="min-w-0 flex-1"><span className="font-mono">{l.code ?? "?"}</span> {l.name ?? ""} — {l.scanned + l.manual}/{l.qty}
                  {l.manual > 0 && <span className="text-slate-500"> · {t("ติ๊กมือ", "ticked")} {l.manual}{l.reason ? ` (${manualReasonLabel(l.reason, lang)})` : ""}</span>}</span>
              </li>
            );
          })}
          {s.gifts.map((g, k) => (
            <li key={`g${k}`} className={`flex items-start gap-1.5 rounded-md px-2 py-1 text-xs ${g.given ? "bg-orange-50 text-orange-900" : "bg-rose-100 font-medium text-rose-900"}`}>
              <Icon name="gift" />
              <span className="min-w-0 flex-1"><span className="font-mono">{g.code}</span> {g.name} ×{g.qty} — {g.given ? t("ใส่แล้ว", "added") : g.reason === "out_of_stock" ? t("ข้าม (ของหมด)", "skipped (out of stock)") : t("ไม่ได้ใส่", "not added")}</span>
            </li>
          ))}
        </ul>
      )}
      {s.wrong_scans.length > 0 && <p className="mt-1 text-[11px] text-slate-500">{t("ยิงผิด", "Wrong scans")}: {s.wrong_scans.slice(0, 6).join(", ")}</p>}
    </div>
  );
}

/* ───────────── ④ สรุปรายเดือน ───────────── */

function ReportModal({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const [month, setMonth] = useState(() => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7));
  const [data, setData] = useState<FollowupReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setData(null); setError(null);
    try { setData((await opsJson<{ report: FollowupReport }>(`${API}?report=1&month=${month}`)).report); }
    catch (e) { setError((e as Error).message); }
  }, [month]);
  useEffect(() => { void load(); }, [load]);
  const max = (list: { n: number }[]) => Math.max(1, ...list.map((x) => x.n));
  const Bars = ({ list, label }: { list: { key: string; label: string; n: number; extra?: string }[]; label: string }) => (
    <div className="rounded-xl border border-slate-200 p-3">
      <p className="mb-2 text-sm font-semibold text-slate-800">{label}</p>
      {list.length === 0 ? <p className="text-xs text-slate-400">{t("ไม่มีข้อมูล", "No data")}</p> : (
        <ul className="space-y-1.5">
          {list.map((x) => (
            <li key={x.key} className="text-xs">
              <div className="flex justify-between gap-2"><span className="truncate">{x.label}</span><span className="shrink-0 font-semibold tabular-nums">{x.n}{x.extra ? ` · ${x.extra}` : ""}</span></div>
              <div className="mt-0.5 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-violet-500" style={{ width: `${(x.n / max(list)) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <ERPModal open onClose={onClose} size="lg" storageKey="order-followup-report" title={t("สรุปส่งของตามไป รายเดือน", "Follow-up shipments — monthly summary")}>
      <div className="flex flex-col gap-3">
        <label className="flex items-center gap-2 text-sm">{t("เดือน", "Month")} <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5" /></label>
        {error ? <ErrorState title={t("โหลดสรุปไม่ได้", "Couldn't load the summary")} hint={error} onRetry={() => void load()} />
          : !data ? <LoadingState />
          : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {([[t("ส่งตามทั้งหมด", "Total follow-ups"), data.total, "bg-slate-50"], [t("เปิดเองจากหน้าแพ็ค", "Auto from packing"), data.auto, "bg-amber-50"], [t("ยังค้าง", "Still open"), data.open, "bg-sky-50"], [t("ส่งแล้ว", "Shipped"), data.shipped, "bg-emerald-50"]] as [string, number, string][]).map(([l, n, c]) => (
                  <div key={l} className={`rounded-xl px-3 py-2 ${c}`}><p className="text-xs text-slate-600">{l}</p><p className="text-2xl font-bold tabular-nums">{n}</p></div>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Bars label={t("สาเหตุ", "Reasons")} list={data.reasons.map((r) => ({ key: r.key, label: followupReasonLabel(r.key, lang), n: r.n }))} />
                <Bars label={t("ของที่ต้องส่งตามบ่อย", "Most-sent items")} list={data.items.map((i) => ({ key: i.code || i.name, label: `${i.code} ${i.name}`.trim(), n: i.n, extra: `${i.qty} ${t("ชิ้น", "pcs")}` }))} />
                <Bars label={t("คนแพ็คออเดอร์เดิม", "Who packed the original")} list={data.packers.map((p) => ({ key: p.name, label: p.name === "-" ? t("ไม่ได้แพ็คผ่านระบบ", "Not packed in the system") : p.name, n: p.n }))} />
              </div>
              {data.cancelled > 0 && <p className="text-xs text-slate-400">{t(`ไม่นับงานที่ยกเลิก ${data.cancelled} งาน`, `${data.cancelled} cancelled job(s) not counted`)}</p>}
            </>
          )}
      </div>
    </ERPModal>
  );
}
