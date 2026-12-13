"use client";

// ============================================================
// ⏳ รอของ — แท็บแรกของหน้า "รอของ & ซ่อม/เปลี่ยนคืน" (/order-ops/after-sales?kind=wait)
// ย้ายมาจากหน้า คำสั่งพิเศษ & การ์ด (เจ้าของสั่ง 2026-11-25) · ข้อมูล /api/order-ops?t=waitlist · ช่วงทดลอง
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { usePermission } from "@/components/auth";
import { LoadingState, ErrorState } from "@/components/state-views";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { StatFilterCards } from "@/components/stat-filter-cards";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useMediaQuery } from "@/lib/use-media-query";
import { PlatformOrderPicker } from "@/components/platform-order-picker";
import { Field, HistoryList, OptionChips, OrderEntry, Pill, TrashToggle, TrialBanner, TrialPill, fmtDate, inputCls, opsJson, useOpsOptions } from "./shared";
import { DateInput } from "@/components/date-input";

type Wait = {
  id: string; order_no: string | null; platform: string | null; customer_name: string | null; sku: string | null; note: string | null;
  informed: boolean; informed_at: string | null; informed_by_name: string | null; is_trial: boolean; created_at: string; deleted_at: string | null;
  /** คาดว่าของเข้า */
  expected_at?: string | null; platform_order_id?: string | null;
};
type Summary = { waiting?: number; total?: number; unlinked?: number; trial?: number; trial_mode?: number };

const PLATFORMS = ["Shopee", "Lazada", "TikTok", "LINE", "Facebook", "IG", "เว็บไซต์", "อื่นๆ"];

/* ───────────── แท็บรอของ ───────────── */

export function WaitView({ bump, onSummary }: { bump: number; onSummary: (s: Summary) => void }) {
  const toast = useToast();
  const t = useT();
  const isPhone = !useMediaQuery("(min-width: 768px)");
  const canEdit = usePermission("order_ops.edit");
  const canDelete = usePermission("order_ops.delete");
  const canManage = usePermission("order_ops.manage");
  const [filter, setFilter] = useState("open");
  const [trash, setTrash] = useState(false);
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Wait[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Wait | "new" | null>(null);
  const [summary, setSummary] = useState<Summary>({});
  const [localBump, setLocalBump] = useState(0);
  // หน้าแม่ส่งฟังก์ชันใหม่ทุกครั้งที่วาด → เก็บใน ref (เดิมใส่ใน deps = โหลดวนไม่จบ การ์ด/แท่งเทาค้าง · ภาคผนวกข้อ 3.4)
  const onSummaryRef = useRef(onSummary); onSummaryRef.current = onSummary;

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    const p = new URLSearchParams({ t: "waitlist", page_size: "200" });
    if (trash) p.set("trash", "1");
    else if (filter === "open") p.set("informed", "0");
    else if (filter === "informed") p.set("informed", "1");
    else if (filter === "unlinked") { p.set("unlinked", "1"); p.set("informed", "0"); }
    if (q.trim()) p.set("q", q.trim());
    try {
      const r = await opsJson<{ rows: Wait[]; total: number; summary: Summary }>(`/api/order-ops?${p}`);
      setRows(r.rows);
      if (!trash) { setSummary(r.summary); onSummaryRef.current(r.summary); }
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [trash, filter, q]);
  useEffect(() => { const timer = setTimeout(() => void load(), q ? 300 : 0); return () => clearTimeout(timer); }, [load, bump, localBump, q]);
  useEffect(() => setSelected(new Set()), [filter, trash]);

  const setInformed = async (ids: string[], informed: boolean, prev?: Map<string, boolean>) => {
    try {
      await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "waitlist", ids, patch: { informed } }) });
      setSelected(new Set()); void load();
      if (prev) toast.undo(informed ? t("บันทึกว่าแจ้งลูกค้าแล้ว", "Marked as customer informed") : t("ตั้งเป็นยังไม่แจ้ง", "Marked as not informed"), async () => {
        const back = [...prev].filter(([, v]) => v !== informed).map(([k]) => k);
        if (back.length) await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "waitlist", ids: back, patch: { informed: !informed } }) });
        void load();
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const del = async (ids: string[], mode: "soft" | "restore" | "hard") => {
    if (mode === "hard" && !(await askConfirm({ title: t(`ลบถาวร ${ids.length} รายการ?`, `Delete ${ids.length} items permanently?`), message: t("ลบแล้วกู้คืนไม่ได้", "This can't be undone."), confirmText: t("ลบถาวร", "Delete permanently"), variant: "danger" }))) return;
    try {
      await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "waitlist", ids, restore: mode === "restore", hard: mode === "hard" }) });
      setSelected(new Set()); void load();
      if (mode === "soft") toast.undo(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), async () => { await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "waitlist", ids, restore: true }) }); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const sel = rows.filter((r) => selected.has(r.id));
  const informedPill = (r: Wait) => r.informed ? <Pill tone="success" title={`${fmtDate(r.informed_at)} ${r.informed_by_name ?? ""}`}>{t("แจ้งแล้ว", "Informed")}</Pill> : <Pill tone="warning">{t("ยังไม่แจ้ง", "Not informed")}</Pill>;

  const columns: MiniColumn<Wait>[] = [
    { key: "cust", header: t("ลูกค้า", "Customer"), width: "1.4fr", locked: true, sortValue: (r) => r.customer_name ?? "", cell: (r) => (
      <div><div className="flex items-center gap-1 text-sm">{r.customer_name ?? "-"} {r.is_trial && <TrialPill />}</div><div className="text-xs text-slate-500">{r.platform && <PlatformIcon name={r.platform} size={14} title={false} className="mr-1" />}{r.platform ?? "-"}{r.order_no ? ` · ${r.order_no}` : ""}</div></div>) },
    { key: "sku", header: "SKU", width: "8rem", sortValue: (r) => r.sku ?? "", cell: (r) => <span className="font-mono text-xs">{r.sku ?? "-"}</span> },
    { key: "note", header: t("หมายเหตุ", "Note"), width: "1.5fr", cell: (r) => <span className="text-xs text-slate-600">{r.note ?? "-"}</span> },
    { key: "informed", header: t("แจ้งลูกค้า", "Customer informed"), width: "6.5rem", cell: (r) => <button disabled={!canEdit || trash} onClick={(e) => { e.stopPropagation(); void setInformed([r.id], !r.informed, new Map([[r.id, r.informed]])); }}>{informedPill(r)}</button> },
    { key: "expected", header: t("คาดว่าของเข้า", "Expected arrival"), width: "7rem", sortValue: (r) => r.expected_at ?? "9999", cell: (r) => r.expected_at ? <span className={`text-xs ${!r.informed && r.expected_at <= new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) ? "font-medium text-rose-600" : "text-slate-600"}`}>{new Date(`${r.expected_at}T00:00:00+07:00`).toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short" })}</span> : <span className="text-xs text-slate-300">-</span> },
    { key: "created", header: t("บันทึกเมื่อ", "Recorded"), width: "7.5rem", sortValue: (r) => r.created_at, cell: (r) => <span className="text-xs text-slate-500">{fmtDate(r.created_at)}</span> },
  ];

  return (
    <>
      <TrialBanner trialCount={summary.trial ?? 0} trialMode={summary.trial_mode !== 0} onChanged={() => setLocalBump((b) => b + 1)} />
      <StatFilterCards value={trash ? "" : filter} onChange={(k) => { setTrash(false); setFilter(k); }} showZero
        cards={[
          { key: "open", label: t("ยังไม่แจ้งลูกค้า", "Not informed yet"), value: summary.waiting, tone: "warning" },
          { key: "informed", label: t("แจ้งแล้ว", "Informed"), value: summary.total != null && summary.waiting != null ? summary.total - summary.waiting : undefined, tone: "success" },
          { key: "unlinked", label: t("ผูกออเดอร์ไม่ได้", "Order not linked"), value: summary.unlinked, tone: "danger" },
          { key: "all", label: t("ทั้งหมด", "All"), value: summary.total, tone: "neutral" },
        ]} />
      <div className="my-2 flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อลูกค้า / SKU / เลขออเดอร์", "Search customer / SKU / order no.")} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        <TrashToggle on={trash} onChange={setTrash} />
        {canEdit && !trash && <button onClick={() => setEditing("new")} className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-700"><Icon name="plus" className="h-4 w-4" /> {t("เพิ่มรายการรอของ", "Add waiting item")}</button>}
      </div>
      {sel.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
          <span>{t(`เลือก ${sel.length} รายการ`, `${sel.length} selected`)}</span><span className="flex-1" />
          {!trash && canEdit && <button onClick={() => setInformed(sel.map((r) => r.id), true, new Map(sel.map((r) => [r.id, r.informed])))} className="rounded-md border border-sky-200 bg-white px-2 py-1 text-xs">{t("แจ้งลูกค้าแล้ว", "Customer informed")}</button>}
          {!trash && canDelete && <button onClick={() => del(sel.map((r) => r.id), "soft")} className="rounded-md border border-rose-200 bg-white px-2 py-1 text-xs text-rose-600">{t("ลบ", "Delete")}</button>}
          {trash && canDelete && <button onClick={() => del(sel.map((r) => r.id), "restore")} className="rounded-md border border-sky-200 bg-white px-2 py-1 text-xs">{t("กู้คืน", "Restore")}</button>}
          {trash && canManage && <button onClick={() => del(sel.map((r) => r.id), "hard")} className="rounded-md border border-rose-200 bg-white px-2 py-1 text-xs text-rose-600">{t("ลบถาวร", "Delete permanently")}</button>}
          <button onClick={() => setSelected(new Set())} className="text-xs text-sky-700 underline">{t("ยกเลิกเลือก", "Clear selection")}</button>
        </div>
      )}
      {error ? <ErrorState title={error} onRetry={load} /> : loading && !rows.length ? <LoadingState /> : (
        <MiniTable rows={rows} columns={columns} rowKey={(r) => r.id} hideSearch selectable selected={selected} onSelectedChange={setSelected}
          onRowClick={(r) => setEditing(r)} layout={isPhone ? "cards" : "table"} storageKey="order-ops-waitlist" countUnit={t("รายการ", "items")}
          emptyText={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ไม่มีรายการรอของ", "No waiting items")}
          renderCard={(r) => (
            <div className="space-y-1 p-1">
              <div className="flex items-start justify-between gap-2"><span className="text-sm">{r.customer_name ?? "-"}</span><span className="flex gap-1">{r.is_trial && <TrialPill />}{informedPill(r)}</span></div>
              <div className="text-xs text-slate-500">{r.platform && <PlatformIcon name={r.platform} size={14} title={false} className="mr-1" />}{r.platform ?? "-"} · <span className="font-mono">{r.sku ?? "-"}</span>{r.note ? ` · ${r.note}` : ""}</div>
              {!trash && canEdit && <button onClick={(e) => { e.stopPropagation(); void setInformed([r.id], !r.informed, new Map([[r.id, r.informed]])); }} className="mt-1 w-full rounded-md border border-slate-200 py-1.5 text-xs">{r.informed ? t("ตั้งเป็นยังไม่แจ้ง", "Mark as not informed") : t("แจ้งลูกค้าแล้ว", "Customer informed")}</button>}
            </div>
          )}
        />
      )}
      {editing && <WaitForm row={editing === "new" ? null : editing} readOnly={!canEdit || trash} canDelete={canDelete && !trash} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />}
    </>
  );
}

function WaitForm({ row, readOnly, canDelete, onClose, onSaved }: { row: Wait | null; readOnly: boolean; canDelete: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const t = useT();
  const { options, platforms, reload } = useOpsOptions();
  const init = useMemo(() => ({ order_no: row?.order_no ?? "", platform: row?.platform ?? "", customer_name: row?.customer_name ?? "", sku: row?.sku ?? "", note: row?.note ?? "", informed: row?.informed ?? false, expected_at: row?.expected_at ?? "", platform_order_id: row?.platform_order_id ?? null as string | null }), [row]);
  const [f, setF] = useState(init);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<{ id: string; action: string; metadata: Record<string, unknown> | null; created_at: string }[]>([]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  useEffect(() => { if (row) opsJson<{ history: typeof history }>(`/api/order-ops?t=waitlist&id=${row.id}`).then((r) => setHistory(r.history)).catch(() => {}); }, [row]);

  const save = async () => {
    if (!f.customer_name.trim() && !f.order_no.trim()) { toast.error(t("กรุณาใส่ชื่อลูกค้าหรือเลขออเดอร์", "Please enter a customer name or order no.")); return; }
    setSaving(true);
    try {
      const body = { ...f, platform_order_id: f.platform_order_id ?? undefined, expected_at: f.expected_at || null };
      if (row) await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "waitlist", id: row.id, patch: body }) });
      else await opsJson("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "waitlist", ...body, is_trial: true }) });
      toast.success(t("บันทึกแล้ว", "Saved")); onSaved();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const del = async () => {
    if (!row) return;
    try {
      await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "waitlist", ids: [row.id] }) });
      onSaved();
      toast.undo(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), async () => { await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "waitlist", ids: [row.id], restore: true }) }); onSaved(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  // ข้อความลัด → เติมท้ายหมายเหตุ (ไม่ทับที่พิมพ์ไว้)
  const addPhrase = (p: string) => { if (!p) return; setF((x) => ({ ...x, note: x.note.includes(p) ? x.note : [x.note.trim(), p].filter(Boolean).join(" · ") })); };

  return (
    <ERPModal open onClose={onClose} title={row ? t("รายการรอของ", "Waiting item") : t("เพิ่มรายการรอของ", "Add waiting item")} size="md" defaultExpanded={false} storageKey="order-ops-wait-form"
      hasUnsavedChanges={!readOnly && JSON.stringify(f) !== JSON.stringify(init)}
      footer={readOnly ? undefined : (
        <div className="flex w-full items-center gap-2">
          {row && canDelete && <button onClick={del} className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50">{t("ลบ", "Delete")}</button>}
          <span className="flex-1" />
          <button onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={save} disabled={saving} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
        </div>
      )}>
      <fieldset disabled={readOnly} className="space-y-3">
        <OrderEntry autoFocus={!row} platforms={platforms} existingLabel={t("มีคำสั่งแล้ว", "Already has an instruction")} skuLabel={t("สินค้าที่รอ", "Waiting product")}
          value={{ order_no: f.order_no, platform: f.platform, customer_name: f.customer_name, sku: f.sku, platform_order_id: f.platform_order_id }}
          onChange={(p) => setF((x) => ({ ...x, ...p }))}
          onOrder={(o) => { if (o?.note) setF((p) => ({ ...p, note: p.note || o.note || "" })); }} />
        <OptionChips kind="wait_phrase" label={t("ข้อความลัด (กด = เติมในหมายเหตุ)", "Quick phrases (tap = add to note)")} options={options} value="" onChange={addPhrase} onChanged={reload} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("คาดว่าของเข้า", "Expected arrival")}><DateInput value={f.expected_at} onChange={(v) => set("expected_at", v)} /></Field>
          <Field label={t("หมายเหตุ", "Note")}><input value={f.note} onChange={(e) => set("note", e.target.value)} placeholder={t("เช่น สีน้ำตาล", "e.g. Brown")} className={inputCls} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.informed} onChange={(e) => set("informed", e.target.checked)} /> {t("แจ้งลูกค้าแล้ว", "Customer informed")}</label>
      </fieldset>
      {row && <div className="mt-4 border-t border-slate-100 pt-3"><div className="mb-1 text-xs font-medium text-slate-600">{t("ประวัติ", "History")}</div><HistoryList logs={history} /></div>}
    </ERPModal>
  );
}
