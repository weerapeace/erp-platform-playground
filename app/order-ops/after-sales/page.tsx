"use client";

// ============================================================
// 🛠 รอของ & ซ่อม/เปลี่ยนคืน — /order-ops/after-sales (แอป ช่องทางขาย/ออเดอร์ออนไลน์)
// แท็บ ซ่อม รวมงานส่งของเพิ่ม (kind followup · เดิมแท็บ "ส่งของตามไป") ตั้งแต่ 2026-12-25 — ลิงก์เก่า ?kind=followup ยังใช้ได้ (lib/after-sales-tab)
// แท็บ รอของ (?kind=wait · ย้ายมาจากหน้าคำสั่งพิเศษ 2026-11-25) · งานซ่อม (รอของลูกค้า → ซ่อม → รอแพ็กส่งกลับ → ส่งคืนแล้ว)
//      · เปลี่ยน/คืน (?kind=return · รอตรวจ → ตรวจแล้ว → ปิดงาน) · ตัวเลขบนแท็บ = งานค้าง
// ย้ายจากแอปเก่า repair-and-return (2026-11-24 · ช่วงทดลอง: ปุ่มรับเข้าสต๊อกยังไม่แตะสต๊อกจริง)
// API /api/order-ops?t=cases · กติกา lib/order-ops · ชิ้นส่วนร่วม ../instructions + ../shared
// ============================================================

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { LoadingState, ErrorState } from "@/components/state-views";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Pager } from "@/components/pager";
import { StatFilterCards } from "@/components/stat-filter-cards";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { useOpenParam } from "@/lib/open-param";
import { Icon } from "@/components/icon";
import { ImageAttachKeys } from "@/components/image-attach";
import { MoneyInput } from "@/components/money-input";
import { DateInput } from "@/components/date-input";
import { SaveButton } from "@/components/save-button";
import { BankPicker } from "@/components/bank-picker";
import { SwapBox } from "../command-boxes";
import { SwapPrefill, useSwapAsk } from "../swap-ask";
import { useMediaQuery } from "@/lib/use-media-query";
import { ScrollTabs } from "@/components/scroll-tabs";
import { WaitView } from "../wait-view";
import { ShipBackFields, ShipBackModal } from "./ship-back";
import { DefectsTab } from "@/components/packing-station/defects-tab";
import { Choice } from "@/components/choice";
import { canShipFromTab, REPAIR_TAB_TYPES, repairTabStatuses, shipNotClosed, type RepairTabType } from "@/lib/after-sales-tab";
import { bkkToday } from "@/lib/packing-remote";
import type { FollowupRow } from "@/lib/order-followup-server";
import { FollowupItemsCell, FollowupStatusPill, useFollowupJobs } from "./followup-view";   // 📦 ส่งของเพิ่ม (lib/order-followup)
import { moveFollowup } from "./followup-api";
import { canMoveCase, caseStatusInfo, caseStatusList, defaultCaseStatus, hasShipProof, nextCaseStatuses, REPAIR_SHIP_METHODS, repairShipError, trackingNoError, type CaseKind } from "@/lib/order-ops";
import {
  Field, HistoryList, OptionChips, OptionsManager, OrderEntry, Pill, TrashToggle, TrialBanner, TrialPill,
  fmtDate, inputCls, opsJson, useOpsOptions, type OptionRow, type OrderHit,
} from "../shared";

type Case = {
  id: string; kind: CaseKind | "followup"; case_no?: string | null; /** มีเฉพาะงานส่งของเพิ่ม */ followup?: FollowupRow; order_no: string; customer_name: string | null; sku: string | null; qty: number;
  topic: string | null; detail: string | null; resolution: string | null; status: string; replacement_sku: string | null;
  shipping_charge: number | null; shipping_refund: number | null; bank_info: string | null; shipping_address: string | null;
  platform?: string | null; return_type?: string | null; return_reason?: string | null; refund_amount?: number | null;
  refund_bank?: string | null; refund_account?: string | null; refund_account_name?: string | null;
  return_date: string | null; images: string[]; packed_at: string | null; shipped_back_at: string | null; checked_at: string | null;
  stock_received_at: string | null; stock_received_by_name: string | null; zort_cancelled_at: string | null; note: string | null;
  reship_tracking_no: string | null; ship_back_method: string | null;
  is_trial: boolean; platform_order_id: string | null; created_at: string; created_by_name: string | null;
};
type Summary = { shipped_today?: number; open?: number; tracking?: number; active_repair?: number; active_followup?: number; repairing?: number; ready?: number; returns_open?: number; total?: number; done?: number; unlinked?: number; trial?: number; trial_mode?: number };

export default function AfterSalesPage() {
  const { permsReady } = useAuth();
  const canView = usePermission("order_ops.view");
  const t = useT();
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-7xl px-3 py-3 sm:px-4">
        {!permsReady ? <LoadingState label={t("กำลังตรวจสิทธิ์…", "Checking access…")} />
          : !canView ? <AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูงานหลังขาย (order_ops.view)", "You need after-sales view access (order_ops.view) for this page")} />
          : <Suspense fallback={<LoadingState />}><Body /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}

type Tab = "wait" | "repair" | "return" | "defect";
/** หัวหน้า + แท็บ รอของ · ซ่อม · เปลี่ยน/คืน (ตัวเลขงานค้างบนแท็บ) */
function Body() {
  const router = useRouter();
  const sp = useSearchParams();
  const k = sp.get("kind");
  // เปิดหน้ามา = แท็บแรก "รอของ" เสมอ (สเปก 6 ธ.ค. ภาคผนวก 3.1) · ?kind=repair / ?kind=return = ลิงก์ตรงแท็บ
  const tab: Tab = k === "repair" || k === "followup" ? "repair" : k === "return" ? "return" : k === "defect" ? "defect" : "wait";
  const [counts, setCounts] = useState<{ wait?: number; repair?: number; ret?: number; defect?: number }>({});
  const t = useT();
  const [bump, setBump] = useState(0);
  useEffect(() => {
    void opsJson<{ stats: { open?: number } | null }>("/api/packing/defects?stats=1").then((r) => setCounts((c) => ({ ...c, defect: r.stats?.open }))).catch(() => {});
    void opsJson<{ summary: { waiting?: number } }>("/api/order-ops?t=waitlist&page=1&page_size=10").then((r) => setCounts((c) => ({ ...c, wait: r.summary.waiting }))).catch(() => {});
    void opsJson<{ summary: Summary }>("/api/order-ops?t=cases&kind=repair&type=all&page=1&page_size=1").then((r) => setCounts((c) => ({ ...c, ...caseCounts(r.summary) }))).catch(() => {});
  }, [bump, tab]);
  const tabs: { key: Tab; label: string; icon: string; badge?: number }[] = [
    { key: "wait", label: t("รอของ", "Waiting stock"), icon: "clock", badge: counts.wait },
    { key: "repair", label: t("ซ่อม", "Repairs"), icon: "tool", badge: counts.repair },
    { key: "return", label: t("เปลี่ยน / คืน", "Exchange / return"), icon: "arrows-exchange", badge: counts.ret },
    { key: "defect", label: t("ของเสีย", "Defects"), icon: "warning", badge: counts.defect },
    // 🧯 ของเสียจากหน้าแพ็ค (สเปก 7 ธ.ค. · ตัวเดียวกับแท็บในหน้าแพ็ค)
  ];
  return (
    <>
      <div className="mb-2">
        <h1 className="text-xl font-bold text-slate-900">{t("รอของ & ซ่อม/เปลี่ยนคืน", "Waiting stock, repairs & returns")}</h1>
        <p className="text-sm text-slate-500">{t("งานหลังขายที่ต้องติดตามกับลูกค้า — รอของเข้า · ซ่อม · เปลี่ยน/คืน/ตีกลับ · ผูกกับออเดอร์ในศูนย์ออเดอร์ด้วยเลขออเดอร์", "After-sales work to follow up with customers: waiting stock, repairs, exchanges and returns. Linked to orders by order number.")}</p>
      </div>
      <ScrollTabs activeKey={tab} className="mb-3 border-b border-slate-200">
        {tabs.map((tb) => (
          <button key={tb.key} type="button" data-tab-key={tb.key} onClick={() => router.replace(tb.key === "wait" ? "/order-ops/after-sales" : `/order-ops/after-sales?kind=${tb.key}`)}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === tb.key ? "border-sky-600 font-medium text-sky-700" : "border-transparent text-slate-600 hover:text-slate-800"}`}>
            <Icon name={tb.icon} className="h-4 w-4" /> {tb.label}
            {!!tb.badge && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-700">{tb.badge}</span>}
          </button>
        ))}
      </ScrollTabs>
      {tab === "defect" ? <DefectsTab onCount={(n) => setCounts((c) => ({ ...c, defect: n }))} initialCaseId={sp.get("case")} />
        : tab === "wait" ? <WaitView bump={bump} onSummary={(s) => setCounts((c) => ({ ...c, wait: s.waiting }))} />
        : <CasesView key={tab} onSummary={(x) => setCounts((c) => ({ ...c, ...caseCounts(x) }))} />}
    </>
  );
}

/** ตัวเลขบนแท็บ: ซ่อม = งานค้างทั้ง 2 ประเภท (แท็บเปลี่ยน/คืนไม่ได้นับงานซ่อม → คงเลขเดิม) */
const caseCounts = (x: Summary) => ({ ...(x.active_repair != null ? { repair: x.active_repair + (x.active_followup ?? 0) } : {}), ret: x.returns_open });

function CasesView({ onSummary }: { onSummary: (s: Summary) => void }) {
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const kind: CaseKind = sp.get("kind") === "return" ? "return" : "repair";
  const isPhone = !useMediaQuery("(min-width: 768px)");
  const canEdit = usePermission("order_ops.edit");
  const canDelete = usePermission("order_ops.delete");
  const canManage = usePermission("order_ops.manage");
  const { options, platforms, reload: reloadOptions } = useOpsOptions();
  const [filter, setFilter] = useState(kind === "repair" ? "active" : "open");
  const [type, setType] = useState<RepairTabType>(sp.get("kind") === "followup" && !sp.get("open") ? "followup" : "all");
  const [addOpen, setAddOpen] = useState(false);   // เลือกประเภทก่อนรับงาน
  const [q, setQ] = useState("");
  const [trash, setTrash] = useState(false);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Case[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<Summary>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Case | "new" | null>(null);
  const t = useT();
  // ลิงก์ตรงถึงเคส ?kind=repair|return&open=<id> (เช่น ปุ่ม "ดูเอกสาร" ในแจ้งเตือน) → โหลดเคสแล้วเปิดป๊อปให้เลย (ไม่ต้องอยู่ในหน้า/ตัวกรองปัจจุบัน)
  useOpenParam(true, (id) => {
    void opsJson<{ row: Case }>(`/api/order-ops?t=cases&id=${encodeURIComponent(id)}`)
      .then((r) => (r.row.followup ? jobsRef.current.open(r.row.followup) : setEditing(r.row)))
      .catch(() => toast.error(t("ไม่พบเคสนี้ หรือไม่มีสิทธิ์ดู", "Case not found or no access")));
  });
  const [shipping, setShipping] = useState<Case[] | null>(null);   // หน้าต่างใส่เลขพัสดุก่อนส่งคืน
  const [optOpen, setOptOpen] = useState(false);
  const [bump, setBump] = useState(0);
  const onSummaryRef = useRef(onSummary); onSummaryRef.current = onSummary;

  const jobs = useFollowupJobs({ readOnly: trash, onChanged: () => setBump((b) => b + 1) });
  const jobsRef = useRef(jobs); jobsRef.current = jobs;
  const setKind = (k: CaseKind) => { setFilter("open"); router.replace(k === "return" ? "/order-ops/after-sales?kind=return" : "/order-ops/after-sales?kind=repair"); };

  const statusFilter = useMemo(() => {
    if (kind === "repair") return repairTabStatuses(filter);
    if (filter === "all") return null;
    if (filter === "unlinked") return ["waiting", "received", "checked"];
    return filter === "done" ? ["closed"] : ["received", "checked"];
  }, [filter, kind]);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    const p = new URLSearchParams({ t: "cases", kind, page: String(page), page_size: "50" });
    if (kind === "repair") p.set("type", type);
    if (trash) p.set("trash", "1"); else if (statusFilter) p.set("status", statusFilter.join(","));
    if (!trash && filter === "unlinked") p.set("unlinked", "1");
    if (!trash && kind === "repair" && filter === "today") p.set("shipped_today", "1");
    if (q.trim()) p.set("q", q.trim());
    try {
      const r = await opsJson<{ rows: Case[]; total: number; summary: Summary }>(`/api/order-ops?${p}`);
      setRows(r.rows); setTotal(r.total); if (!trash) { setSummary(r.summary); onSummaryRef.current(r.summary); }
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [kind, type, page, trash, filter, statusFilter, q]);
  useEffect(() => { const t = setTimeout(() => void load(), q ? 300 : 0); return () => clearTimeout(t); }, [load, bump, q]);
  useEffect(() => { setPage(1); setSelected(new Set()); }, [filter, trash, q, kind, type]);

  const sel = rows.filter((r) => selected.has(r.id));
  const patchOne = async (r: Case, patch: Record<string, unknown>, msg: string, undoPatch: Record<string, unknown>) => {
    try {
      await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", id: r.id, patch }) });
      void load();
      toast.undo(msg, async () => { await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", id: r.id, patch: undoPatch }) }); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const bulkStatus = async (to: string) => {
    if (kind === "repair" && to === "shipped_back") {
      if (!sel.some((r) => canShipFromTab(r.kind, r.status))) { toast.error(t("งานที่เลือกส่ง/ยกเลิกไปแล้ว หรือยังไม่เข้าคิวแพ็ก", "The selected jobs are already shipped, cancelled, or not in the packing queue")); return; }
      setShipping(sel); return;
    }
    const prev = sel.filter((r) => !r.followup).map((r) => ({ id: r.id, status: r.status }));   // ขั้นของงานซ่อม/ของคืน — งานส่งของเพิ่มมีขั้นของตัวเอง
    const skipFu = sel.length - prev.length;
    try {
      const r = await opsJson<{ updated: number; results: { ok: boolean; error?: string }[] }>("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", ids: prev.map((x) => x.id), patch: { status: to } }) });
      const failed = r.results.filter((x) => !x.ok).length + skipFu;
      setSelected(new Set()); void load();
      toast.undo(t(`เปลี่ยนสถานะ ${r.updated} รายการ${failed ? ` · ข้าม ${failed} รายการ (เปลี่ยนตรง ๆ ไม่ได้)` : ""}`, `Updated ${r.updated}${failed ? ` · skipped ${failed} (not allowed from their status)` : ""}`), async () => {
        for (const p of prev) await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", id: p.id, patch: { status: p.status } }) }).catch(() => {});
        void load();
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const bulkQueue = async () => {
    const list = sel.filter((r) => r.followup?.status === "open");
    const ok: string[] = []; let err = "";
    for (const r of list) await moveFollowup(r.id, "waiting_pack").then(() => ok.push(r.id), (e: Error) => { err = e.message; });
    setSelected(new Set()); void load();
    if (err) toast.error(err);
    if (ok.length) toast.undo(t(`ส่งเข้าคิวแพ็ก ${ok.length} งาน`, `${ok.length} sent to packing`), async () => { for (const id of ok) await moveFollowup(id, "open").catch((e) => toast.error((e as Error).message)); void load(); });
  };
  const del = async (ids: string[], mode: "soft" | "restore" | "hard") => {
    if (mode === "hard" && !(await askConfirm({ title: t(`ลบถาวร ${ids.length} รายการ?`, `Permanently delete ${ids.length}?`), message: t("ลบแล้วกู้คืนไม่ได้", "This can't be undone"), confirmText: t("ลบถาวร", "Delete permanently"), variant: "danger" }))) return;
    try {
      await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "cases", ids, restore: mode === "restore", hard: mode === "hard" }) });
      setSelected(new Set()); void load();
      if (mode === "soft") toast.undo(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), async () => { await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "cases", ids, restore: true }) }); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  const typePill = (r: Case) => <Pill tone={r.followup ? "neutral" : "accent"}>{r.followup ? t("ส่งของเพิ่ม", "Follow-up") : t("ซ่อม", "Repair")}</Pill>;
  /** ปุ่มขั้นต่อไปของแถว (เฉพาะแท็บซ่อม) */
  const nextBtn = (r: Case) => {
    if (trash || !canEdit) return null;
    const fu = r.followup;
    const cls = "rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700";
    if (fu?.status === "open") return <button type="button" onClick={(e) => { e.stopPropagation(); void jobs.move(fu, "waiting_pack"); }} className={cls}>{t("ส่งเข้าคิวแพ็ก", "Send to packing")}</button>;
    if (fu?.status === "shipped") return <button type="button" onClick={(e) => { e.stopPropagation(); void jobs.move(fu, "closed"); }} className={cls}>{t("ปิดงาน", "Close")}</button>;
    if (fu ? fu.status === "packed" : canShipFromTab(r.kind, r.status)) return <button type="button" onClick={(e) => { e.stopPropagation(); setShipping([r]); }} className="whitespace-nowrap rounded-lg border border-emerald-600 bg-white px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50">+ {t("ใส่เลขพัสดุ", "Add tracking")}</button>;
    return null;
  };
  /** ลงวันส่ง/เลขพัสดุแล้ว แต่ลืมกดส่งแล้ว */
  const lateNote = (r: Case) => {
    const w = trash ? null : shipNotClosed(r, bkkToday());
    return w && <div className="mt-0.5 flex items-start gap-1 text-[11px] leading-tight text-amber-700"><Icon name="warning" className="mt-px h-3 w-3 shrink-0" />{w === "date" ? t("ลงวันส่งแล้ว แต่ยังไม่ปิดงาน", "Ship date set, not closed yet") : t("มีเลขพัสดุแล้ว แต่ยังไม่ปิดงาน", "Tracking set, not closed yet")}</div>;
  };
  const statusPill = (r: Case) => { if (r.kind === "followup") return <FollowupStatusPill s={r.status} />; const s = caseStatusInfo(r.kind, r.status); return <Pill tone={s.tone}>{t(s.label, s.label_en)}</Pill>; };
  const shipText = (r: Case) => {
    const m = REPAIR_SHIP_METHODS.find((x) => x.key === r.ship_back_method);
    return r.reship_tracking_no ? <span className="break-all font-mono text-xs">{r.reship_tracking_no}</span> : <span className={`text-xs ${m ? "text-slate-600" : "text-slate-300"}`}>{m ? t(m.label, m.label_en) : "-"}</span>;
  };
  const commonStatuses = kind === "repair" ? ["repairing", "ready_to_ship", "shipped_back"] : ["checked", "closed"];

  const columns: MiniColumn<Case>[] = kind === "repair" ? [
    { key: "order", header: t("งาน / ออเดอร์", "Job / order"), width: "minmax(9.5rem,1.3fr)", locked: true, sortValue: (r) => r.order_no, cell: (r) => (
      <div className="min-w-0">
        <div className="flex items-center gap-1 font-mono text-xs">{r.followup ? r.case_no ?? r.order_no : r.order_no} {r.is_trial && <TrialPill />}</div>
        <div className="truncate text-xs text-slate-500">{r.followup ? `${r.order_no ?? "-"} · ` : ""}{r.customer_name ?? "-"}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">{typePill(r)}{r.followup?.source === "packing" && <span className="text-[11px] text-amber-700" title={t("เปิดเองตอนแพ็ค (กดข้ามของแถม)", "Opened automatically at packing (gift skipped)")}>{t("จากหน้าแพ็ค", "From packing")}</span>}</div>
      </div>) },
    { key: "sku", header: "SKU", width: "6.5rem", sortValue: (r) => r.sku ?? "", cell: (r) => <span className="font-mono text-xs">{r.sku ?? "-"}{r.qty > 1 ? ` ×${r.qty}` : ""}</span> },
    { key: "topic", header: t("หัวข้อ / ของที่ต้องส่ง", "Issue / items"), width: "minmax(8rem,1.4fr)", cell: (r) => r.followup ? <FollowupItemsCell r={r.followup} /> : <div className="text-xs"><div>{r.topic ?? "-"}</div><div className="text-slate-500">{r.resolution ?? ""}{r.replacement_sku ? ` → ${r.replacement_sku}` : ""}</div></div> },
    { key: "status", header: t("สถานะ", "Status"), width: "8.5rem", sortValue: (r) => r.status, cell: (r) => <div>{statusPill(r)}{lateNote(r)}</div> },
    { key: "ship", header: t("เลขพัสดุ", "Tracking"), width: "8.5rem", sortValue: (r) => r.reship_tracking_no ?? "", cell: (r) => { const b = nextBtn(r); return b && !r.reship_tracking_no && !r.ship_back_method ? b : <div className="space-y-1">{shipText(r)}{b && <div>{b}</div>}</div>; } },
    { key: "fee", header: t("ค่าส่ง", "Shipping"), width: "4.5rem", align: "right", cell: (r) => <span className="text-xs">{r.shipping_charge != null ? `${r.shipping_charge.toLocaleString()} ฿` : "-"}{r.shipping_refund != null ? <span className="block text-rose-600">{t("คืน", "Refund")} {r.shipping_refund.toLocaleString()}</span> : null}</span> },
    { key: "img", header: t("รูป", "Photos"), width: "3rem", align: "center", cell: (r) => r.images?.length ? <span className="text-xs text-slate-500"><Icon name="photo" className="inline h-3.5 w-3.5" /> {r.images.length}</span> : <span className="text-xs text-slate-300">-</span> },
    { key: "created", header: t("รับงานเมื่อ", "Received"), width: "6.5rem", sortValue: (r) => r.created_at, cell: (r) => <span className="text-xs text-slate-500">{fmtDate(r.created_at)}</span> },
  ] : [
    { key: "order", header: t("ออเดอร์", "Order"), width: "1.3fr", locked: true, sortValue: (r) => r.order_no, cell: (r) => (
      <div className="min-w-0"><div className="flex items-center gap-1 font-mono text-xs">{r.order_no} {r.is_trial && <TrialPill />}</div><div className="truncate text-xs text-slate-500">{r.customer_name ?? "-"}</div></div>) },
    { key: "sku", header: "SKU", width: "8rem", sortValue: (r) => r.sku ?? "", cell: (r) => <span className="font-mono text-xs">{r.sku ?? "-"}{r.qty > 1 ? ` ×${r.qty}` : ""}</span> },
    { key: "checked", header: t("ตรวจของ", "Inspected"), width: "6rem", cell: (r) => r.checked_at ? <Pill tone="success">{t("ตรวจแล้ว", "Inspected")}</Pill> : <Pill>{t("ยัง", "Not yet")}</Pill> },
    { key: "stock", header: t("เข้าสต๊อก", "Restocked"), width: "7rem", cell: (r) => r.stock_received_at
        ? <Pill tone="success" title={`${fmtDate(r.stock_received_at)} ${r.stock_received_by_name ?? ""} · ${t("ช่วงทดลองยังไม่เพิ่มสต๊อกจริง", "Trial: real stock is not changed yet")}`}>{t("รับเข้าแล้ว", "Restocked")}</Pill>
        : canEdit && !trash ? <button onClick={(e) => { e.stopPropagation(); void patchOne(r, { stock_received: true }, t("บันทึกรับเข้าสต๊อกแล้ว (ช่วงทดลอง ยังไม่เพิ่มสต๊อกจริง)", "Marked as restocked (trial, real stock not changed)"), { stock_received: false }); }} className="rounded border border-slate-200 px-2 py-0.5 text-[11px] hover:bg-slate-50">{t("รับเข้า", "Restock")}</button> : <span className="text-xs text-slate-300">-</span> },
    { key: "zort", header: "ZORT", width: "5.5rem", cell: (r) => r.zort_cancelled_at ? <Pill tone="success">{t("ยกเลิกแล้ว", "Cancelled")}</Pill> : <Pill>{t("ยัง", "Not yet")}</Pill> },
    { key: "status", header: t("สถานะ", "Status"), width: "7rem", sortValue: (r) => r.status, cell: statusPill },
    { key: "created", header: t("รับของเมื่อ", "Received"), width: "7.5rem", sortValue: (r) => r.created_at, cell: (r) => <span className="text-xs text-slate-500">{fmtDate(r.created_at)}</span> },
  ];

  return (
    <>
      <TrialBanner trialCount={summary.trial ?? 0} trialMode={summary.trial_mode !== 0} onChanged={() => setBump((b) => b + 1)} />
      <StatFilterCards className={kind === "repair" ? "lg:grid-cols-5" : ""}
        value={trash ? "" : filter}
        onChange={(k) => {
          setTrash(false);
          if (k === "returns") { setKind("return"); return; }
          setFilter(k);
        }}
        showZero
        cards={kind === "repair" ? [
          { key: "active", label: t("งานค้างทั้งหมด", "All open work"), value: summary.open == null ? undefined : summary.open + (summary.ready ?? 0) + (summary.tracking ?? 0), tone: "warning" },
          { key: "open", label: t("กำลังทำ", "In progress"), value: summary.open, tone: "warning" },
          { key: "ready", label: t("รอแพ็ก", "Ready to pack"), value: summary.ready, tone: "info" },
          { key: "tracking", label: t("รอเลขพัสดุ", "Needs tracking no."), value: summary.tracking, tone: "info" },
          { key: "returns", label: t("ของคืน รอตรวจ", "Returns to inspect"), value: summary.returns_open, tone: "warning" },
          { key: "today", label: t("ส่งคืนวันนี้", "Shipped today"), value: summary.shipped_today, tone: "success" },
          { key: "done", label: t("ส่งแล้ว", "Shipped"), value: summary.done, tone: "success" },
          { key: "unlinked", label: t("ผูกออเดอร์ไม่ได้", "No linked order"), value: summary.unlinked, tone: "danger" },
          { key: "all", label: t("ทั้งหมด", "All"), value: summary.total, tone: "neutral" },
        ] : [
          { key: "open", label: t("รอตรวจ / ตรวจแล้ว", "To inspect / inspected"), value: summary.returns_open, tone: "warning" },
          { key: "done", label: t("ปิดงาน", "Closed"), value: summary.done, tone: "success" },
          { key: "unlinked", label: t("ผูกออเดอร์ไม่ได้", "No linked order"), value: summary.unlinked, tone: "danger" },
          { key: "all", label: t("ของคืนทั้งหมด", "All returns"), value: summary.total, tone: "neutral" },
        ]}
      />
      <div className="my-2 flex flex-wrap items-center gap-2">
        {kind === "repair" && <Choice<RepairTabType> use="one" collapseAtMobile={false} options={REPAIR_TAB_TYPES} value={type} onChange={setType} />}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นเลขงาน / ออเดอร์ / เลขพัสดุ / ชื่อลูกค้า / SKU", "Search job / order / tracking / customer / SKU")} className="min-w-[13rem] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
        <TrashToggle on={trash} onChange={setTrash} />
        {canManage && kind === "repair" && <button onClick={() => setOptOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="settings" className="h-3.5 w-3.5" /> {t("จัดการหัวข้อซ่อม", "Manage repair topics")}</button>}
        {kind === "repair" && <button type="button" onClick={jobs.openHistory} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="history" className="h-3.5 w-3.5" /> {t("เช็กประวัติแพ็ค", "Packing history")}</button>}
        {kind === "repair" && <button type="button" onClick={jobs.openReport} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="chart" className="h-3.5 w-3.5" /> {t("สรุปรายเดือน", "Monthly summary")}</button>}
        {canEdit && !trash && <button onClick={() => (kind === "repair" ? setAddOpen(true) : setEditing("new"))} className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-sky-700"><Icon name="plus" className="h-4 w-4" /> {kind === "repair" ? t("รับงาน", "New job") : t("รับของคืน", "New return")}</button>}
      </div>

      {sel.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
          <span>{t(`เลือก ${sel.length} รายการ`, `${sel.length} selected`)}</span><span className="flex-1" />
          {!trash && canEdit && commonStatuses.filter((s) => s === "shipped_back" || sel.some((r) => !r.followup)).map((s) => <button key={s} onClick={() => bulkStatus(s)} className="rounded-md border border-sky-200 bg-white px-2 py-1 text-xs">→ {s === "shipped_back" ? t("ใส่เลขพัสดุ + ส่งแล้ว", "Add tracking + ship") : t(caseStatusInfo(kind, s).label, caseStatusInfo(kind, s).label_en)}</button>)}
          {!trash && canEdit && sel.some((r) => r.followup?.status === "open") && <button onClick={() => void bulkQueue()} className="rounded-md border border-sky-200 bg-white px-2 py-1 text-xs">→ {t("ส่งเข้าคิวแพ็ก", "Send to packing")}</button>}
          {!trash && canDelete && <button onClick={() => del(sel.map((r) => r.id), "soft")} className="rounded-md border border-rose-200 bg-white px-2 py-1 text-xs text-rose-600">{t("ลบ", "Delete")}</button>}
          {trash && canDelete && <button onClick={() => del(sel.map((r) => r.id), "restore")} className="rounded-md border border-sky-200 bg-white px-2 py-1 text-xs">{t("กู้คืน", "Restore")}</button>}
          {trash && canManage && sel.some((r) => !r.followup) && <button title={t("งานส่งของเพิ่มลบถาวรไม่ได้ (ผูกกับบันทึกแพ็ค)", "Follow-up jobs can't be deleted permanently (linked to packing records)")} onClick={() => del(sel.filter((r) => !r.followup).map((r) => r.id), "hard")} className="rounded-md border border-rose-200 bg-white px-2 py-1 text-xs text-rose-600">{t("ลบถาวร", "Delete permanently")}</button>}
          <button onClick={() => setSelected(new Set())} className="text-xs text-sky-700 underline">{t("ยกเลิกเลือก", "Clear selection")}</button>
        </div>
      )}

      {error ? <ErrorState title={error} onRetry={load} /> : loading && !rows.length ? <LoadingState /> : (
        <MiniTable rows={rows} columns={columns} rowKey={(r) => r.id} hideSearch selectable selected={selected} onSelectedChange={setSelected}
          onRowClick={(r) => (r.followup ? jobs.open(r.followup) : setEditing(r))} layout={isPhone ? "cards" : "table"} storageKey={`order-ops-cases-${kind}`} countUnit={t("รายการ", "items")}
          emptyText={trash ? t("ถังขยะว่าง", "Trash is empty") : q ? t("ไม่พบรายการ ลองเปลี่ยนคำค้น", "Nothing found. Try another search.") : kind === "repair" ? t("ไม่มีงานในกลุ่มนี้", "No jobs here") : t("ไม่มีของคืนในกลุ่มนี้", "No returns here")}
          renderCard={(r) => (
            <div className="space-y-1 p-1">
              <div className="flex items-start justify-between gap-2"><span className="min-w-0 font-mono text-xs">{r.followup ? r.case_no ?? r.order_no : r.order_no}</span><span className="flex flex-wrap justify-end gap-1">{r.is_trial && <TrialPill />}{r.kind !== "return" && typePill(r)}{statusPill(r)}</span></div>
              {r.followup ? <><div className="text-xs text-slate-500">{r.order_no ?? "-"}{r.customer_name ? ` · ${r.customer_name}` : ""}</div><FollowupItemsCell r={r.followup} /></>
                : <div className="text-xs text-slate-500"><span className="font-mono">{r.sku ?? "-"}</span>{r.topic ? ` · ${r.topic}` : ""}{r.customer_name ? ` · ${r.customer_name}` : ""}</div>}
              {(r.reship_tracking_no || r.ship_back_method) && <div className="text-xs text-slate-500">{t("ส่ง", "Sent")}: {shipText(r)}</div>}
              {kind === "repair" && lateNote(r)}
              {kind === "repair" && <div className="pt-1 empty:hidden">{nextBtn(r)}</div>}
              {!trash && canEdit && r.kind !== "followup" && (
                <div className="flex gap-2 pt-1" onClick={(e) => e.stopPropagation()}>
                  {nextCaseStatuses(r.kind, r.status).filter((s) => s !== "cancelled" && !(kind === "repair" && s === "shipped_back")).slice(0, r.status === "shipped_back" ? 1 : 2).map((s) => (
                    <button key={s} onClick={() => void patchOne(r, { status: s }, t(`เปลี่ยนเป็น "${caseStatusInfo(kind, s).label}"`, `Changed to "${caseStatusInfo(kind, s).label_en}"`), { status: r.status })} className="flex-1 rounded-md border border-slate-200 py-1.5 text-xs">{t(caseStatusInfo(kind, s).label, caseStatusInfo(kind, s).label_en)}</button>
                  ))}
                </div>
              )}
            </div>
          )}
        />
      )}
      <Pager page={page - 1} pageSize={50} total={total} onPage={(p) => setPage(p + 1)} unitLabel={t("รายการ", "items")} hideWhenSingle />

      {editing && (
        <CaseForm kind={kind} row={editing === "new" ? null : editing} options={options} platforms={platforms} onOptionsChanged={reloadOptions}
          readOnly={!canEdit || trash} canDelete={canDelete && !trash} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />
      )}
      {jobs.modals}
      {addOpen && (
        <ERPModal open onClose={() => setAddOpen(false)} size="sm" defaultExpanded={false} title={t("รับงานประเภทไหน", "What kind of job?")}>
          <Choice<string> use="action" collapseAtMobile={false} value="" onChange={(v) => { setAddOpen(false); if (v === "followup") jobs.openNew(); else setEditing("new"); }}
            options={[{ key: "repair", icon: "tool", label: "งานซ่อม / เปลี่ยนชิ้น", label_en: "Repair / replace" }, { key: "followup", icon: "truck", label: "ส่งของเพิ่ม", label_en: "Follow-up shipment" }]} />
        </ERPModal>
      )}
      {shipping && <ShipBackModal rows={shipping} onClose={() => setShipping(null)} onDone={() => { setShipping(null); setSelected(new Set()); void load(); }} />}
      <OptionsManager open={optOpen} onClose={() => setOptOpen(false)} kind="repair_topic" options={options} onChanged={reloadOptions} />
      {isPhone ? null : <p className="mt-3 text-[11px] text-slate-400">{t("ทุกการเปลี่ยนแปลงลงประวัติ (ใครทำ · เมื่อไหร่ · จากอะไรเป็นอะไร) — ดูได้ในหน้ารายละเอียด", "Every change is logged (who, when, from what to what). Open an item to see it.")}</p>}
    </>
  );
}

/* ───────────── ฟอร์มงานซ่อม / ของคืน ───────────── */

function CaseForm({ kind, row, options, platforms, onOptionsChanged, readOnly, canDelete, onClose, onSaved }: {
  kind: CaseKind; row: Case | null; options: OptionRow[]; platforms: string[]; onOptionsChanged: () => void; readOnly: boolean; canDelete: boolean; onClose: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const t = useT();
  const k: CaseKind = row && row.kind !== "followup" ? row.kind : kind;
  const init = useMemo(() => ({
    order_no: row?.order_no ?? "", platform: row?.platform ?? "", customer_name: row?.customer_name ?? "", sku: row?.sku ?? "", qty: row?.qty ?? 1,
    topic: row?.topic ?? "", detail: row?.detail ?? "", resolution: row?.resolution ?? "", status: row?.status ?? defaultCaseStatus(k),
    replacement_sku: row?.replacement_sku ?? "", shipping_charge: row?.shipping_charge != null ? String(row.shipping_charge) : "",
    shipping_refund: row?.shipping_refund != null ? String(row.shipping_refund) : "", bank_info: row?.bank_info ?? "",
    shipping_address: row?.shipping_address ?? "", return_date: row?.return_date ?? "", images: row?.images ?? [], note: row?.note ?? "",
    return_type: row?.return_type ?? "", return_reason: row?.return_reason ?? "", refund_amount: row?.refund_amount != null ? String(row.refund_amount) : "",
    refund_bank: row?.refund_bank ?? "", refund_account: row?.refund_account ?? "", refund_account_name: row?.refund_account_name ?? "",
    checked: !!row?.checked_at, stock_received: !!row?.stock_received_at, zort_cancelled: !!row?.zort_cancelled_at, packed: !!row?.packed_at,
    reship_tracking_no: row?.reship_tracking_no ?? "", ship_back_method: row?.ship_back_method ?? "",
    platform_order_id: row?.platform_order_id ?? null as string | null,
  }), [row, k]);
  const [f, setF] = useState(init);
  const [hit, setHit] = useState<OrderHit | null>(null);
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState<{ id: string; action: string; metadata: Record<string, unknown> | null; created_at: string }[]>([]);
  const set = <K extends keyof typeof f>(key: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [key]: v }));
  useEffect(() => { if (row) opsJson<{ history: typeof history }>(`/api/order-ops?t=cases&id=${row.id}`).then((r) => setHistory(r.history)).catch(() => {}); }, [row]);

  const allowed = row ? [row.status, ...nextCaseStatuses(k, row.status)] : caseStatusList(k);
  // ส่งของแทน (ซ่อม: วิธีแก้ไม่ใช่ "ซ่อม") / เปลี่ยนเป็น (ของคืน: ชนิด "เปลี่ยน…")
  const needReplace = k === "repair" ? !!f.resolution && f.resolution !== "ซ่อม" : /เปลี่ยน/.test(f.return_type);
  // 🔁 ตัวใหม่ไม่ตรงกับใบอื่นของออเดอร์ → ถามตอนบันทึก (เฉพาะตอนใบใหม่/เปลี่ยนตัว ไม่ถามซ้ำทุกครั้งที่บันทึก)
  const swapAsk = useSwapAsk();
  const hadReplace = !!row && (k === "repair" ? !!row.resolution && row.resolution !== "ซ่อม" : /เปลี่ยน/.test(row.return_type ?? ""));
  const swapChanged = needReplace && !!f.replacement_sku && (!hadReplace || f.replacement_sku !== init.replacement_sku || f.sku !== init.sku);
  const needRefund = k === "return" && /คืนเงิน/.test(f.return_type);

  // กล่องเลขพัสดุส่งกลับ: โผล่ตอนถึงขั้นส่งได้ / ส่งไปแล้ว (แก้เลขย้อนหลังได้) / เลือกสถานะส่งคืนแล้ว
  const canShipNow = k === "repair" && !!row && row.status !== "shipped_back" && canMoveCase("repair", row.status, "shipped_back");
  const showShip = k === "repair" && (canShipNow || row?.status === "shipped_back" || f.status === "shipped_back" || !!f.reship_tracking_no || !!f.ship_back_method || !!f.return_date);
  const shipOk = hasShipProof(f) && !trackingNoError(f.reship_tracking_no);

  const save = async (toStatus?: "shipped_back") => {
    const status = toStatus ?? f.status;
    if (!f.order_no.trim()) { toast.error(t("กรุณาใส่เลขออเดอร์", "Enter the order number")); return; }
    if (k === "repair" && !f.topic) { toast.error(t("กรุณาเลือกหัวข้อซ่อม", "Choose a repair topic")); return; }
    const shipErr = k === "repair" ? repairShipError(row, { ...f, status }) : null;
    if (shipErr) { toast.error(t(shipErr.th, shipErr.en)); return; }
    setSaving(true);
    try {
      const asked = swapChanged ? await swapAsk.ask({ source: k === "repair" ? "repair" : "return", id: row?.id, order_id: f.platform_order_id, order_no: f.order_no, sku: f.sku, qty: f.qty, to: f.replacement_sku }) : { go: true };
      if (!asked.go) return;
      let selfId = row?.id ?? "";
      const body: Record<string, unknown> = { ...f, status, kind: k };
      if (toStatus && !f.return_date) body.return_date = bkkToday();
      if (!row) delete body.platform_order_id;
      if (row) await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", id: row.id, patch: body }) });
      else {
        const { checked, stock_received, zort_cancelled, packed, ...create } = body;
        void checked; void stock_received; void zort_cancelled; void packed;
        const r = await opsJson<{ row: { id: string } }>("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "cases", ...create, platform_order_id: f.platform_order_id, is_trial: true }) });
        selfId = r.row.id;
        const flags = { checked: f.checked, stock_received: f.stock_received, zort_cancelled: f.zort_cancelled, packed: f.packed };
        if (Object.values(flags).some(Boolean)) await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", id: r.row.id, patch: flags }) });
      }
      let undoOthers: (() => Promise<void>) | null = null;
      if (asked.fix) {
        try { undoOthers = await asked.fix(); }
        catch (e) { toast.warning(`${t("บันทึกใบนี้แล้ว แต่แก้ใบอื่นไม่สำเร็จ", "This one is saved, but the other records weren't changed")}: ${(e as Error).message}`); }
      }
      const shippedNow = !!row && k === "repair" && status === "shipped_back" && row.status !== "shipped_back";
      if (shippedNow || undoOthers) {
        toast.undo(undoOthers ? t("บันทึกแล้ว แก้ให้ตรงกันทุกใบ", "Saved. All records now match") : t("ส่งคืนลูกค้าแล้ว", "Sent back"), async () => {
          try {
            if (undoOthers) await undoOthers();
            if (row) await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "cases", id: row.id, patch: {
              ...(shippedNow ? { status: row.status, reship_tracking_no: row.reship_tracking_no, ship_back_method: row.ship_back_method, return_date: row.return_date } : {}),
              ...(undoOthers ? { replacement_sku: row.replacement_sku, sku: row.sku, ...(k === "repair" ? { resolution: row.resolution } : { return_type: row.return_type }) } : {}),
            } }) });
            else await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "cases", ids: [selfId] }) });
            onSaved();
          } catch (e) { toast.error((e as Error).message); }
        });
      } else toast.success(t("บันทึกแล้ว", "Saved"));
      onSaved();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const del = async () => {
    if (!row) return;
    try {
      await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "cases", ids: [row.id] }) });
      onSaved();
      toast.undo(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), async () => { await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "cases", ids: [row.id], restore: true }) }); onSaved(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <ERPModal open onClose={onClose} title={row ? `${k === "repair" ? t("งานซ่อม", "Repair") : t("ของคืน / เปลี่ยน", "Return / exchange")} — ${row.order_no}` : k === "repair" ? t("รับงานซ่อม", "New repair") : t("รับของคืน / เปลี่ยน / ตีกลับ", "New return / exchange / bounced parcel")}
      size="lg" defaultExpanded={false} storageKey="order-ops-case-form" hasUnsavedChanges={!readOnly && JSON.stringify(f) !== JSON.stringify(init)}
      footer={readOnly ? undefined : (
        <div className="flex w-full items-center gap-2">
          {row && canDelete && <button onClick={del} className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50">{t("ลบ", "Delete")}</button>}
          <span className="flex-1" />
          <button onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <SaveButton onSave={() => save()} saving={saving} />
        </div>
      )}>
      {swapAsk.node}
      <fieldset disabled={readOnly} className="space-y-3">
        {showShip && (
          <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
            <div className="text-xs font-medium text-slate-600">{t("ส่งคืนลูกค้า — ใส่เลขพัสดุแล้วกดปุ่มเขียว งานจะปิดและหายจากงานค้าง", "Send back: add the tracking number, then press the green button to close the job")}</div>
            {readOnly
              ? <p className="font-mono text-sm">{f.reship_tracking_no || (() => { const m = REPAIR_SHIP_METHODS.find((x) => x.key === f.ship_back_method); return m ? t(m.label, m.label_en) : "-"; })()}</p>
              : <ShipBackFields value={f} caseId={row?.id} onChange={(v) => setF((p) => ({ ...p, ...v }))} />}
            <div className="max-w-[12rem]"><Field label={canShipNow ? t("วันที่ส่งกลับ (ว่าง = วันนี้)", "Ship-back date (blank = today)") : t("วันที่ส่งกลับ", "Ship-back date")}><DateInput value={f.return_date} onChange={(v) => set("return_date", v)} /></Field></div>
            {canShipNow && !readOnly && <button type="button" disabled={!shipOk || saving} onClick={() => void save("shipped_back")} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">{t("ส่งแล้ว ปิดงาน", "Shipped, close job")}</button>}
          </div>
        )}
        <OrderEntry required autoFocus={!row} platforms={platforms} existingLabel={t("มีคำสั่งพิเศษ", "Has special instructions")}
          value={{ order_no: f.order_no, platform: f.platform, customer_name: f.customer_name, sku: f.sku, platform_order_id: f.platform_order_id }}
          onChange={(p) => setF((x) => ({ ...x, ...p }))}
          onOrder={(o) => { setHit(o); if (o?.note) setF((p) => ({ ...p, note: p.note || `${t("ลูกค้าเขียน", "Customer note")}: ${o.note}` })); }} />
        <div className="w-28"><Field label={t("จำนวน", "Qty")}><input type="number" min={1} value={f.qty} onChange={(e) => set("qty", Math.max(1, Number(e.target.value) || 1))} className={inputCls} /></Field></div>

        {k === "repair" ? (
          <>
            <OptionChips kind="repair_topic" label={t("หัวข้อซ่อม", "Repair topic")} required options={options} value={f.topic} onChange={(v) => set("topic", v)} onChanged={onOptionsChanged} />
            <OptionChips kind="repair_resolution" label={t("วิธีแก้", "Fix")} options={options} value={f.resolution} onChange={(v) => set("resolution", v)} onChanged={onOptionsChanged} />
            <Field label={t("รายละเอียด", "Details")}><textarea value={f.detail} onChange={(e) => set("detail", e.target.value)} rows={2} className={inputCls} /></Field>
          </>
        ) : (
          <>
            <OptionChips kind="return_type" label={t("ชนิด", "Type")} options={options} value={f.return_type} onChange={(v) => set("return_type", v)} onChanged={onOptionsChanged} />
            <OptionChips kind="return_reason" label={t("เหตุผล", "Reason")} options={options} value={f.return_reason} onChange={(v) => set("return_reason", v)} onChanged={onOptionsChanged} />
          </>
        )}
        {needReplace && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <div className="mb-1 text-xs font-medium text-slate-600">{k === "repair" ? t("ส่งตัวไหนให้แทน", "Replacement item") : t("เปลี่ยนเป็น", "Exchange for")}</div>
            <SwapPrefill args={readOnly || hadReplace ? null : { source: k === "repair" ? "repair" : "return", id: row?.id, order_id: f.platform_order_id, order_no: f.order_no, sku: f.sku }} value={f.replacement_sku} onFill={(v) => set("replacement_sku", v.sku_code)} />
            <SwapBox fromSku={f.sku} detail={{ sku_id: f.replacement_sku || undefined, sku_code: f.replacement_sku || undefined }} onChange={(p) => set("replacement_sku", p.sku_code ?? "")} />
          </div>
        )}

        <Field label={t("สถานะ", "Status")}>
          <div className="flex flex-wrap gap-1">
            {caseStatusList(k).map((s) => {
              const info = caseStatusInfo(k, s); const ok = allowed.includes(s);
              return <button key={s} type="button" disabled={!ok} onClick={() => set("status", s)} title={ok ? "" : t("ต้องผ่านขั้นก่อนหน้าก่อน", "Finish the earlier step first")} className={`rounded-md border px-2.5 py-1 text-xs ${f.status === s ? "border-sky-400 bg-sky-50 text-sky-700" : ok ? "border-slate-200 text-slate-600" : "border-slate-100 text-slate-300"}`}>{t(info.label, info.label_en)}</button>;
            })}
          </div>
        </Field>

        <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-lg border border-slate-200 p-3 text-sm">
          {k === "repair" && <label className="flex items-center gap-2"><input type="checkbox" checked={f.packed} onChange={(e) => set("packed", e.target.checked)} /> {t("แพ็กแล้ว", "Packed")}</label>}
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.checked} onChange={(e) => set("checked", e.target.checked)} /> {t("ตรวจเช็กสินค้าแล้ว", "Item inspected")}</label>
          {k === "return" && <label className="flex items-center gap-2" title={t("ช่วงทดลอง: จดไว้อย่างเดียว ยังไม่เพิ่มสต๊อกจริง", "Trial: noted only, real stock not changed")}><input type="checkbox" checked={f.stock_received} onChange={(e) => set("stock_received", e.target.checked)} /> {t("รับเข้าสต๊อกแล้ว", "Restocked")} <span className="text-[11px] text-amber-700">{t("(ทดลอง ยังไม่เพิ่มสต๊อกจริง)", "(trial, real stock not changed)")}</span></label>}
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.zort_cancelled} onChange={(e) => set("zort_cancelled", e.target.checked)} /> {t("ยกเลิกใน ZORT แล้ว", "Cancelled in ZORT")}</label>
        </div>

        {k === "repair" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("เก็บค่าส่ง (บาท)", "Shipping charged (THB)")}><MoneyInput value={f.shipping_charge} onChange={(v) => set("shipping_charge", v)} className={inputCls} placeholder="0.00" /></Field>
            <Field label={t("คืนค่าส่ง (บาท)", "Shipping refunded (THB)")}><MoneyInput value={f.shipping_refund} onChange={(v) => set("shipping_refund", v)} className={inputCls} placeholder="0.00" /></Field>
          </div>
        )}
        {(k === "repair" || needRefund) && (
          <div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="text-xs font-medium text-slate-600">{t("คืนเงินลูกค้า", "Refund to customer")}</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {needRefund && <Field label={t("ยอดคืน (บาท)", "Refund amount (THB)")}><MoneyInput value={f.refund_amount} onChange={(v) => set("refund_amount", v)} className={inputCls} placeholder="0.00" /></Field>}
              <Field label={t("ธนาคาร", "Bank")}><BankPicker value={f.refund_bank} onChange={(name) => set("refund_bank", name)} disabled={readOnly} /></Field>
              <Field label={t("เลขบัญชี", "Account no.")}><input value={f.refund_account} onChange={(e) => set("refund_account", e.target.value.replace(/[^\d-]/g, ""))} inputMode="numeric" className={`${inputCls} font-mono`} /></Field>
              <Field label={t("ชื่อบัญชี", "Account name")}><input value={f.refund_account_name} onChange={(e) => set("refund_account_name", e.target.value)} className={inputCls} /></Field>
            </div>
            {f.bank_info && <p className="text-[11px] text-slate-500">{t("ข้อมูลบัญชีเดิม (พิมพ์ไว้ก่อนหน้า)", "Earlier account info")}: {f.bank_info}</p>}
          </div>
        )}
        {k === "repair" && (
          <Field label={t("ที่อยู่ส่งกลับ", "Ship-back address")}>
            <textarea value={f.shipping_address} onChange={(e) => set("shipping_address", e.target.value)} rows={2} className={inputCls} />
            {hit?.ship_to ? <button type="button" onClick={() => set("shipping_address", hit.ship_to ?? "")} className="mt-1 text-[12px] text-sky-700 hover:underline">{t("ใช้ที่อยู่ในออเดอร์", "Use the order address")}</button>
              : f.platform_order_id ? <p className="mt-1 text-[11px] text-slate-400">{t("ออเดอร์นี้ไม่มีที่อยู่ผู้รับในระบบ — พิมพ์เอง", "No recipient address on this order. Type it in.")}</p> : null}
          </Field>
        )}
        <Field label={k === "repair" ? t("รูปตำหนิ / สลิปโอน", "Defect photos / transfer slip") : t("รูปสินค้าที่รับคืน", "Returned item photos")}>
          <ImageAttachKeys value={f.images} onChange={(v) => set("images", v)} folder="after-sales" disabled={readOnly} library={false} />
        </Field>
        <Field label={t("หมายเหตุ", "Note")}><textarea value={f.note} onChange={(e) => set("note", e.target.value)} rows={2} className={inputCls} /></Field>
      </fieldset>
      {!row && <p className="mt-3 text-[11px] text-amber-700">{t("ช่วงทดลอง: รายการใหม่จะติดป้าย \"ทดลอง\" และล้างทิ้งได้ทีเดียวตอนเริ่มใช้จริง", "Trial: new items are tagged \"Trial\" and can be cleared in one go at launch")}</p>}
      {row && <div className="mt-4 border-t border-slate-100 pt-3"><div className="mb-1 text-xs font-medium text-slate-600">{t("ประวัติ", "History")}</div><HistoryList logs={history} /></div>}
    </ERPModal>
  );
}
