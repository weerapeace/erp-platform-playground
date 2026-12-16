"use client";

/**
 * 🧯 แท็บ "ของเสียรอจัดการ" (สเปก 7 ธ.ค.) — ใช้ 2 ที่: หน้าแพ็ค /packing และ ศูนย์ออเดอร์ หลังการขาย (/order-ops/after-sales)
 *   การ์ดสรุป 5 ใบ (กด = กรอง) · ตัวกรอง สถานะ/รหัส/เจอที่ไหน/วันที่/ค้นหา · ตาราง (ของกลาง MiniTable) · ลิ้นชักเคส (ของกลาง Drawer)
 *   ลิ้นชัก: รูป · คลิปการแพ็ค · ประวัติ (ของกลาง RecordHistoryInline) · ตัดสินใจ ส่งซ่อม/ส่งคืนโรงงาน/ขายลดราคา/ทิ้ง · ปิด/เปิดเคส · แก้ · ลบลงถังขยะ/กู้คืน
 *   ทุกการเปลี่ยน audit ที่ API (/api/packing/defects) · ช่วงแรกจดอย่างเดียว ไม่ตัด/ย้ายสต๊อก
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { packFetch } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Drawer, ConfirmDialog } from "@/components/modal";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { LoadingState, ErrorState } from "@/components/state-views";
import { RecordHistoryInline } from "@/components/activity-feed/record-history-drawer";
import { ImageAttachKeys } from "@/components/image-attach";
import { HoverImage } from "@/components/hover-image";
import { r2ImageUrl } from "@/lib/r2-image";
import {
  DEFECT_DECISIONS, DEFECT_FOUND_AT, DEFECT_STATUSES, decisionLabel, defectAgeText, defectStatusLabel, foundAtLabel, isDefectOpen, isDefectOverdue,
  type DefectDecision, type DefectStats,
} from "@/lib/packing-defect";
import { useDefectCodes } from "./defect-report";

type Row = {
  id: string; case_no: string | null; status: string; sku: string | null; qty: number; defect_code: string | null; topic: string | null; found_at: string | null;
  note: string | null; images: string[] | null; platform_order_id: string | null; order_no: string | null; customer_name: string | null; packing_session_id: string | null;
  order_action: string | null; order_action_by_name: string | null; waitlist_id: string | null; decision: string | null; decision_note: string | null; decided_at: string | null; decided_by_name: string | null;
  closed_at: string | null; closed_by_name: string | null; created_by_name: string | null; created_at: string; deleted_at: string | null;
};
type Session = { id: string; packer_name: string | null; station: string | null; started_at: string; finished_at: string | null; clip: { store?: string; size?: number; duration_sec?: number; file_name?: string } | null };

const TONE: Record<string, string> = {
  warn: "bg-amber-100 text-amber-800", info: "bg-sky-100 text-sky-800", purple: "bg-violet-100 text-violet-800", neutral: "bg-slate-100 text-slate-700", success: "bg-emerald-100 text-emerald-800",
};
const post = (body: Record<string, unknown>) => packFetch("/api/packing/defects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const fmtTime = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

export function DefectStatusBadge({ status }: { status: string }) {
  const { lang } = useLang();
  const s = DEFECT_STATUSES.find((x) => x.key === status);
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONE[s?.tone ?? "neutral"]}`}>{defectStatusLabel(status, lang)}</span>;
}

export function DefectsTab({ onCount, onOpenClip, initialCaseId }: { onCount?: (n: number) => void; onOpenClip?: (orderNo: string) => void; initialCaseId?: string | null }) {
  const t = useT();
  const { lang } = useLang();
  const codes = useDefectCodes();
  const [status, setStatus] = useState("open");
  const [code, setCode] = useState("");
  const [foundAt, setFoundAt] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [trash, setTrash] = useState(false);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<DefectStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(initialCaseId ?? null);
  const [visible, setVisible] = useState<Row[]>([]);
  const onCountRef = useRef(onCount);   // ผู้เรียกส่งฟังก์ชันใหม่ทุกรอบได้ — ไม่ให้โหลดซ้ำวนไม่จบ
  useEffect(() => { onCountRef.current = onCount; }, [onCount]);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const p = new URLSearchParams({ status });
      if (code) p.set("code", code);
      if (foundAt) p.set("found_at", foundAt);
      if (from) p.set("from", from);
      if (to) p.set("to", to);
      if (trash) p.set("trash", "1");
      const r = await packFetch(`/api/packing/defects?${p}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Couldn't load"));
      setRows(j.rows ?? []); setStats(j.stats ?? null);
      if (j.stats) onCountRef.current?.(j.stats.open);
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")); }
    finally { setLoading(false); }
  }, [code, foundAt, from, status, t, to, trash]);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => (overdueOnly ? rows.filter((r) => isDefectOverdue(r)) : rows), [overdueOnly, rows]);
  const now = Date.now();
  const columns: MiniColumn<Row>[] = [
    { key: "case_no", header: t("เลขเคส", "Case"), width: "8.5rem", sortValue: (r) => r.case_no, cell: (r) => <span className="font-mono text-xs font-semibold text-slate-800">{r.case_no ?? "—"}</span> },
    { key: "sku", header: t("สินค้า", "Product"), width: "minmax(8rem,1.4fr)", sortValue: (r) => r.sku, cell: (r) => (
      <span className="flex min-w-0 items-center gap-2">
        {r.images?.[0] ? <HoverImage url={r2ImageUrl(r.images[0])} size={32} previewSize={260} rounded="rounded" /> : null}
        <span className="truncate font-mono text-xs">{r.sku}</span>
      </span>) },
    { key: "code", header: t("รหัส", "Code"), width: "minmax(7rem,1fr)", sortValue: (r) => r.defect_code, cell: (r) => <span className="truncate text-xs"><b className="font-mono">{r.defect_code}</b> {r.topic}</span> },
    { key: "qty", header: t("จำนวน", "Qty"), width: "4rem", align: "right", sortValue: (r) => r.qty, cell: (r) => <span className="tabular-nums">{r.qty}</span> },
    { key: "found", header: t("เจอที่", "Found"), width: "6rem", sortValue: (r) => r.found_at, cell: (r) => <span className="text-xs">{foundAtLabel(r.found_at, lang)}</span> },
    { key: "order", header: t("ออเดอร์", "Order"), width: "8rem", sortValue: (r) => r.order_no, cell: (r) => <span className="truncate font-mono text-xs">{r.order_no ?? "—"}</span> },
    { key: "status", header: t("สถานะ", "Status"), width: "7.5rem", sortValue: (r) => DEFECT_STATUSES.findIndex((s) => s.key === r.status), cell: (r) => <DefectStatusBadge status={r.status} /> },
    { key: "by", header: t("ผู้แจ้ง", "Reporter"), width: "6.5rem", sortValue: (r) => r.created_by_name, cell: (r) => <span className="truncate text-xs">{r.created_by_name ?? "—"}</span> },
    { key: "time", header: t("เวลา", "Time"), width: "7rem", sortValue: (r) => r.created_at, cell: (r) => <span className="text-xs tabular-nums text-slate-600">{fmtTime(r.created_at)}</span> },
    { key: "age", header: t("อายุ", "Age"), width: "5rem", align: "right", sortValue: (r) => -new Date(r.created_at).getTime(), cell: (r) => <span className={`text-xs tabular-nums ${isDefectOverdue(r, now) ? "font-semibold text-red-600" : "text-slate-600"}`}>{isDefectOpen(r.status) ? defectAgeText(r.created_at, now, lang) : "—"}</span> },
  ];

  const cards: { key: string; label: string; n: number | undefined; tone: string; on: () => void; active: boolean }[] = [
    { key: "pending", label: t("รอจัดการ", "Pending"), n: stats?.pending, tone: "border-amber-300 bg-amber-50 text-amber-900", on: () => { setOverdueOnly(false); setStatus("pending"); }, active: status === "pending" && !overdueOnly },
    { key: "repairing", label: t("ส่งซ่อมอยู่", "In repair"), n: stats?.repairing, tone: "border-sky-300 bg-sky-50 text-sky-900", on: () => { setOverdueOnly(false); setStatus("repairing"); }, active: status === "repairing" },
    { key: "factory", label: t("ส่งคืนโรงงาน", "Back to factory"), n: stats?.factory, tone: "border-violet-300 bg-violet-50 text-violet-900", on: () => { setOverdueOnly(false); setStatus("factory"); }, active: status === "factory" },
    { key: "closed", label: t("ปิดวันนี้", "Closed today"), n: stats?.closed_today, tone: "border-emerald-300 bg-emerald-50 text-emerald-900", on: () => { setOverdueOnly(false); setStatus("closed"); }, active: status === "closed" },   // ตารางโชว์ที่ปิดแล้วทั้งหมด (ใหม่สุดบน) · ตัวเลขการ์ด = ปิดวันนี้
    { key: "overdue", label: t(`ค้างเกิน 3 วัน`, "Over 3 days"), n: stats?.overdue, tone: "border-red-300 bg-red-50 text-red-800", on: () => { setStatus("open"); setOverdueOnly(true); }, active: overdueOnly },
  ];
  const sel = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm";

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {cards.map((c) => (
          <button key={c.key} type="button" onClick={c.on} className={`rounded-xl border p-3 text-left transition ${c.tone} ${c.active ? "ring-2 ring-slate-900/40" : ""}`}>
            <span className="block text-xs">{c.label}</span>
            <span className="block text-2xl font-bold tabular-nums">{c.n ?? "–"}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select value={status} onChange={(e) => { setOverdueOnly(false); setStatus(e.target.value); }} className={sel} aria-label={t("สถานะ", "Status")}>
          <option value="open">{t("ยังไม่ปิดทั้งหมด", "All open")}</option>
          <option value="all">{t("ทุกสถานะ", "All statuses")}</option>
          {DEFECT_STATUSES.map((s) => <option key={s.key} value={s.key}>{lang === "en" ? s.en : s.label}</option>)}
        </select>
        <select value={code} onChange={(e) => setCode(e.target.value)} className={sel} aria-label={t("รหัส", "Code")}>
          <option value="">{t("ทุกรหัส", "All codes")}</option>
          {codes.codes.map((c) => <option key={c.code} value={c.code}>{c.code} {c.name}</option>)}
        </select>
        <select value={foundAt} onChange={(e) => setFoundAt(e.target.value)} className={sel} aria-label={t("เจอที่ไหน", "Found where")}>
          <option value="">{t("เจอทุกที่", "Found anywhere")}</option>
          {DEFECT_FOUND_AT.map((f) => <option key={f.key} value={f.key}>{lang === "en" ? f.en : f.label}</option>)}
        </select>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={sel} aria-label={t("ตั้งแต่วันที่", "From")} />
        <span className="text-xs text-slate-400">–</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={sel} aria-label={t("ถึงวันที่", "To")} />
        <label className="inline-flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={trash} onChange={(e) => setTrash(e.target.checked)} /> {t("ถังขยะ", "Trash")}</label>
        <button type="button" onClick={() => void load()} className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"><Icon name="refresh" /> {t("รีเฟรช", "Refresh")}</button>
      </div>

      {error ? <ErrorState hint={error} onRetry={() => void load()} retrying={loading} />
        : loading && !rows.length ? <LoadingState label={t("กำลังโหลดของเสีย…", "Loading defects…")} />
        : (
          <MiniTable rows={shown} columns={columns} rowKey={(r) => r.id} countUnit={t("เคส", "cases")}
            searchText={(r) => [r.case_no, r.sku, r.defect_code, r.topic, r.order_no, r.created_by_name, r.note].filter(Boolean).join(" ")}
            searchPlaceholder={t("ค้นเลขเคส / สินค้า / ออเดอร์ / ผู้แจ้ง", "Search case / product / order / reporter")}
            onRowClick={(r) => setOpenId(r.id)} activeRow={(r) => r.id === openId} onVisibleRowsChange={setVisible}
            emptyText={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ไม่มีของเสียค้าง 🎉 — แจ้งได้จากหน้าแพ็ค (การ์ด \"ของเสีย\" หรือปุ่ม \"ของเสีย\")", "No pending defects — report from the packing station (\"Defect\" card or button)")} />
        )}

      <DefectCaseDrawer id={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} onOpenClip={onOpenClip}
        nav={openId ? { ids: visible.map((r) => r.id), id: openId, onNavigate: setOpenId } : undefined} />
    </div>
  );
}

function DefectCaseDrawer({ id, onClose, onChanged, onOpenClip, nav }: {
  id: string | null; onClose: () => void; onChanged: () => void; onOpenClip?: (orderNo: string) => void;
  nav?: { ids: readonly string[]; id: string; onNavigate: (id: string) => void };
}) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const codes = useDefectCodes();
  const [c, setC] = useState<Row | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(false);
  const [decision, setDecision] = useState<DefectDecision | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [histKey, setHistKey] = useState(0);
  const [edit, setEdit] = useState<{ qty: number; defect_code: string; note: string; images: string[] } | null>(null);

  useEffect(() => {
    if (!id) { setC(null); return; }
    let live = true;
    setLoading(true); setEdit(null);
    packFetch(`/api/packing/defects?id=${encodeURIComponent(id)}`).then((r) => r.json()).then((j) => {
      if (!live) return;
      setC(j.case ?? null); setSession(j.session ?? null);
      setDecision((j.case?.decision as DefectDecision) ?? ""); setNote(j.case?.decision_note ?? "");
    }).catch(() => {}).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [id]);

  const act = async (body: Record<string, unknown>, okText: string, undo?: Record<string, unknown>) => {
    if (!c) return;
    setBusy(true);
    try {
      const r = await post({ id: c.id, ...body });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.case) { toast.error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save")); return; }
      setC(j.case); setHistKey((k) => k + 1); onChanged();
      if (undo) toast.action(okText, t("ย้อนกลับ", "Undo"), () => { void post({ id: c.id, ...undo }).then(async (rr) => { const jj = await rr.json().catch(() => ({})); if (rr.ok && jj.case) { setC(jj.case); setHistKey((k) => k + 1); onChanged(); } else toast.error(t("ย้อนกลับไม่สำเร็จ", "Couldn't undo")); }); }, { variant: "success", ms: 10_000 });
      else toast.success(okText);
    } catch { toast.error(t("เน็ตหลุด ลองใหม่", "Connection lost, try again")); }
    finally { setBusy(false); }
  };

  const decisions = DEFECT_DECISIONS.filter((d) => d.key !== "discount" || codes.discount || c?.decision === "discount");
  const canDecide = codes.canDecide;
  const open = !!c && isDefectOpen(c.status);
  const deleted = !!c?.deleted_at;

  return (
    <Drawer open={!!id} onClose={onClose} size="lg" storageKey="packing-defect-drawer" nav={nav}
      title={c ? `${c.case_no ?? t("เคสของเสีย", "Defect case")} · ${c.sku ?? ""}` : t("เคสของเสีย", "Defect case")}
      description={c ? `${c.defect_code ?? ""} ${c.topic ?? ""} · ${foundAtLabel(c.found_at, lang)}` : undefined}
      footer={c && canDecide ? (
        <div className="flex flex-wrap items-center gap-2">
          {!deleted && open && <button type="button" disabled={busy} onClick={() => void act({ action: "close", note }, t("ปิดเคสแล้ว", "Case closed"), { action: "reopen" })} className="h-9 rounded-lg border border-emerald-300 px-3 text-sm text-emerald-800 disabled:opacity-50">{t("ปิดเคส", "Close case")}</button>}
          {!deleted && !open && <button type="button" disabled={busy} onClick={() => void act({ action: "reopen" }, t("เปิดเคสกลับมาแล้ว", "Case reopened"))} className="h-9 rounded-lg border border-slate-300 px-3 text-sm text-slate-700 disabled:opacity-50">{t("เปิดเคสใหม่", "Reopen")}</button>}
          {!deleted ? <button type="button" disabled={busy} onClick={() => setAskDelete(true)} className="h-9 rounded-lg px-3 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50">{t("ลบ", "Delete")}</button>
            : <button type="button" disabled={busy} onClick={() => void act({ action: "restore" }, t("กู้คืนแล้ว", "Restored"))} className="h-9 rounded-lg border border-slate-300 px-3 text-sm disabled:opacity-50">{t("กู้คืนจากถังขยะ", "Restore")}</button>}
          {!deleted && <button type="button" disabled={busy || !decision} onClick={() => void act({ action: "decide", decision, note }, t(`บันทึกการตัดสินใจ: ${decisionLabel(decision)}`, `Decision saved: ${decisionLabel(decision, "en")}`), c.decision ? undefined : { action: "reopen" })}
            className="ml-auto h-9 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-40">{t("บันทึกการตัดสินใจ", "Save decision")}</button>}
        </div>
      ) : undefined}>
      {loading && !c ? <LoadingState label={t("กำลังโหลด…", "Loading…")} /> : !c ? null : (
        <div className="flex flex-col gap-4">
          {deleted && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{t("เคสนี้อยู่ในถังขยะ — กู้คืนได้", "This case is in the trash — it can be restored")}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <DefectStatusBadge status={c.status} />
            {c.decision && <span className="text-xs text-slate-600">{t("ตัดสินใจ", "Decision")}: <b>{decisionLabel(c.decision, lang)}</b>{c.decided_by_name ? ` · ${c.decided_by_name}` : ""}</span>}
            {isDefectOverdue(c) && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">{t("ค้างเกิน 3 วัน", "Over 3 days")}</span>}
          </div>

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-slate-500">{t("สินค้า", "Product")}</dt><dd className="font-mono">{c.sku} ×{c.qty}</dd></div>
            <div><dt className="text-xs text-slate-500">{t("รหัสของเสีย", "Defect code")}</dt><dd><b className="font-mono">{c.defect_code}</b> {c.topic}</dd></div>
            <div><dt className="text-xs text-slate-500">{t("เจอที่", "Found")}</dt><dd>{foundAtLabel(c.found_at, lang)}</dd></div>
            <div><dt className="text-xs text-slate-500">{t("ออเดอร์", "Order")}</dt><dd className="font-mono">{c.order_no ?? "—"}{c.customer_name ? <span className="block font-sans text-xs text-slate-500">{c.customer_name}</span> : null}</dd></div>
            <div><dt className="text-xs text-slate-500">{t("ทางไปต่อของออเดอร์", "Order follow-up")}</dt><dd>{c.order_action === "replace" ? t("ส่งชิ้นใหม่แทน", "Replaced") : c.order_action === "wait" ? t("แจ้งลูกค้า (รอของ)", "Customer told (waiting)") : c.order_no ? <span className="text-red-600">{t("ยังไม่เลือก", "Not chosen")}</span> : "—"}</dd></div>
            <div><dt className="text-xs text-slate-500">{t("แจ้งโดย", "Reported by")}</dt><dd>{c.created_by_name ?? "—"} · <span className="text-xs text-slate-500">{fmtTime(c.created_at)}</span></dd></div>
          </dl>

          {/* รูป */}
          <section>
            <h3 className="mb-1.5 text-xs font-semibold text-slate-500">{t("รูปของเสีย", "Photos")}</h3>
            {edit ? <ImageAttachKeys value={edit.images} onChange={(images) => setEdit({ ...edit, images })} folder="packing-defects" library={false} />
              : (c.images?.length ? (
                <div className="flex flex-wrap gap-2">{c.images.map((k) => <HoverImage key={k} url={r2ImageUrl(k)} size={96} previewSize={480} rounded="rounded-lg" />)}</div>
              ) : <p className="text-sm text-slate-400">{t("ไม่มีรูป", "No photos")}</p>)}
          </section>

          {/* คลิปการแพ็ค */}
          {session && (
            <section className="rounded-lg bg-slate-50 p-3 text-sm">
              <h3 className="mb-1 text-xs font-semibold text-slate-500">{t("คลิปการแพ็ค", "Packing clip")}</h3>
              <p className="text-slate-700">{session.packer_name ?? "—"} · {t("โต๊ะ", "Station")} {session.station ?? "—"} · {fmtTime(session.started_at)}</p>
              <p className="text-xs text-slate-500">{session.clip ? t("ช่วงทดลอง: คลิปเก็บในเครื่องโต๊ะแพ็คนั้น — เปิดดูที่โต๊ะนั้น แท็บ \"คลิปในเครื่องนี้\"", "Trial: the clip is stored on that packing station — open it there in \"Clips on this device\"") : t("ออเดอร์นี้ไม่มีคลิป", "No clip for this order")}</p>
              {session.clip && c.order_no && onOpenClip && <button type="button" onClick={() => onOpenClip(c.order_no!)} className="mt-1 inline-flex items-center gap-1 text-xs text-sky-700 hover:underline"><Icon name="camera" /> {t("ค้นคลิปในเครื่องนี้", "Find clip on this device")}</button>}
            </section>
          )}

          {/* หมายเหตุ / แก้ไข */}
          <section>
            <div className="mb-1.5 flex items-center gap-2">
              <h3 className="text-xs font-semibold text-slate-500">{t("หมายเหตุตอนแจ้ง", "Report note")}</h3>
              {canDecide && !deleted && !edit && <button type="button" onClick={() => setEdit({ qty: c.qty, defect_code: c.defect_code ?? "", note: c.note ?? "", images: c.images ?? [] })} className="ml-auto inline-flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900"><Icon name="edit" /> {t("แก้ไข", "Edit")}</button>}
            </div>
            {edit ? (
              <div className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap gap-2">
                  <label className="text-xs text-slate-600">{t("จำนวน", "Qty")} <input type="number" min={1} max={999} value={edit.qty} onChange={(e) => setEdit({ ...edit, qty: Number(e.target.value) })} className="ml-1 h-8 w-20 rounded border border-slate-200 px-2 text-sm" /></label>
                  <select value={edit.defect_code} onChange={(e) => setEdit({ ...edit, defect_code: e.target.value })} className="h-8 rounded border border-slate-200 px-2 text-sm">
                    {codes.codes.map((x) => <option key={x.code} value={x.code}>{x.code} {x.name}</option>)}
                  </select>
                </div>
                <textarea value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} rows={2} className="w-full rounded border border-slate-200 px-2 py-1.5 text-sm" />
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => { const before = { qty: c.qty, defect_code: c.defect_code, note: c.note, images: c.images ?? [] }; void act({ action: "edit", ...edit }, t("บันทึกการแก้ไขแล้ว", "Changes saved"), { action: "edit", ...before }).then(() => setEdit(null)); }} className="h-8 rounded-lg bg-slate-900 px-3 text-sm text-white disabled:opacity-50">{t("บันทึก", "Save")}</button>
                  <button type="button" onClick={() => setEdit(null)} className="h-8 rounded-lg border border-slate-200 px-3 text-sm">{t("ยกเลิก", "Cancel")}</button>
                </div>
              </div>
            ) : <p className="whitespace-pre-wrap text-sm text-slate-700">{c.note || <span className="text-slate-400">—</span>}</p>}
          </section>

          {/* ตัดสินใจ */}
          {canDecide && !deleted && (
            <section>
              <h3 className="mb-1.5 text-xs font-semibold text-slate-500">{t("ตัดสินใจ", "Decision")}</h3>
              <div className="grid grid-cols-2 gap-2">
                {decisions.map((d) => (
                  <button key={d.key} type="button" onClick={() => setDecision(d.key)}
                    className={`rounded-lg border px-3 py-2 text-left text-sm ${decision === d.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
                    {lang === "en" ? d.en : d.label}
                    <span className="block text-[11px] opacity-75">→ {defectStatusLabel(d.to, lang)}</span>
                  </button>
                ))}
              </div>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={t("หมายเหตุการตัดสินใจ (ถ้ามี)", "Decision note (optional)")} className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              <p className="mt-1 text-[11px] text-slate-400">{t("ช่วงแรกจดอย่างเดียว — ยังไม่ตัด/ย้ายสต๊อก", "For now this only records the case — stock is not moved")}</p>
            </section>
          )}
          {!canDecide && <p className="text-xs text-slate-500">{t("การตัดสินใจทำได้โดยหัวหน้าแพ็ค/QC", "Decisions are made by the packing lead / QC")}</p>}

          <section>
            <h3 className="mb-1.5 text-xs font-semibold text-slate-500">{t("ประวัติ", "Timeline")}</h3>
            <RecordHistoryInline key={histKey} entityType="after_sales_cases" entityId={c.id} emptyMessage={t("ยังไม่มีประวัติ", "No history yet")} />
          </section>
        </div>
      )}
      <ConfirmDialog open={askDelete} onClose={() => setAskDelete(false)} variant="danger" title={t("ย้ายเคสนี้ลงถังขยะ?", "Move this case to the trash?")}
        message={t("กู้คืนได้จากตัวกรอง \"ถังขยะ\"", "You can restore it from the \"Trash\" filter")} confirmText={t("ลบ", "Delete")}
        onConfirm={() => { setAskDelete(false); void act({ action: "delete" }, t("ย้ายลงถังขยะแล้ว", "Moved to trash"), { action: "restore" }); }} />
    </Drawer>
  );
}
