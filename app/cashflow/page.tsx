"use client";

/**
 * กระแสเงินสด (Cashflow) — ดู + จัดการเงินเข้า-ออกทั้งกลุ่มในหน้าเดียว
 * URL: /cashflow
 *
 * รวมจาก: ใบขาย · ใบวางบิล · ใบซื้อ · เงินเดือน · เงินกู้/OD/บัตร · บิลจีน · รายการประจำ (สูตรรวมยอดอยู่ที่ lib/cashflow.ts — ห้ามเขียนซ้ำ)
 * โครงหน้า (ออกแบบใหม่ 2026-11-03 เฟส 1 — ไม่แตะฐานข้อมูล):
 *   หัวพับได้ (useViewPref cashflow_header) → การ์ดสรุป 4 ใบ (กดแล้วพาไปแท็บ) → ต้องจัดการก่อนเชื่อตัวเลข (components/cashflow/todo-list) → กราฟรายสัปดาห์/เดือน (period-chart)
 *   → แท็บ: ต้องจ่าย / ต้องรับ (party-tab: 1 แถวต่อคู่ค้า · จ่ายแล้ว · เลื่อนวัน · ตั้งเครดิต) · หนี้ & วงเงิน (debt-tab: /api/bank-debts + ลงหนี้ใหม่)
 *           · รายการทั้งหมด (ตารางกลาง + ตั้งบริษัทหลายรายการ) · ตั้งค่า (ยอดเงินในบัญชี · ค่าที่ใช้เดา · รายการประจำ · แหล่งที่นับ)
 * ทุกปุ่มแก้ข้อมูลเรียก API เดิมที่มีสิทธิ์ + ประวัติในตัวอยู่แล้ว (ดู docs/cashflow.md)
 * เลือกดูทีละบริษัทได้ (ปุ่มชุดเดียวกับกระดาน /cashflow/board — เลือกที่หน้าไหน อีกหน้าตามไปด้วย)
 */
import { LoadingState } from "@/components/state-views";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { PlaygroundShell } from "@/components/playground-shell";
import { DataTable } from "@/components/data-table";
import { ConfirmDialog } from "@/components/modal";
import { MoneyInput } from "@/components/money-input";
import { DateInput } from "@/components/date-input";
import { InfoHint } from "@/components/info-hint";
import { Icon } from "@/components/icon";
import { IpadPreview, IpadPreviewSwitch, isInIframe, useIpadPreview } from "@/components/device-view";
import { InstallAppModal } from "@/components/install-app";
import { usePwaInstall } from "@/components/pwa-install-button";
import { usePermission, AccessDenied, useAuth } from "@/components/auth";
import { CompanyFilterChips, CompanySelect, CompanyTag, useCompanyFilter } from "@/components/company-filter";
import { UnassignedNotice } from "@/components/cashflow/unassigned-notice";
import { CashflowSlideCard } from "@/components/cashflow/slide-card";
import { WHAT_IF_LATE_OPTIONS, cashflowTrust, shiftIncoming, splitMustMovable } from "@/lib/cashflow-insights";
import { CashflowTodo, type CashflowTab } from "@/components/cashflow/todo-list";
import { CashflowPartyTab } from "@/components/cashflow/party-tab";
import { CashflowDebtTab, NEW_DEBT, summarizeDebts, type NewDebtKey } from "@/components/cashflow/debt-tab";
import { CashflowAlertSettings } from "@/components/cashflow/alert-settings";
import { CashSourcesPanel } from "@/components/cashflow/cash-sources-panel";
import { DEFAULT_CASHFLOW_SETTINGS, type CashflowSettings } from "@/lib/cashflow-settings";
import { apiFetch } from "@/lib/api";
import { useViewPref } from "@/lib/use-view-pref";
import { formatDate } from "@/lib/date";
import {
  CASHFLOW_CERTAINTY, CASHFLOW_SOURCE, MANUAL_CATEGORIES, THB, manualScheduleLabel,
  addDaysISO, bucketSeries, buildDailySeries, filterEventsByCompany, findLowCash, firstNegativeDay, openingForCompany,
  summarizeDays, todayISO, unassignedBySource, isCompanyAssignable, COMPANY_ASSIGNABLE,
  type CashflowBucket, type CashflowEvent, type CashflowSource,
} from "@/lib/cashflow";
import { COMPANY_ALL, COMPANY_NONE, companyLabel, matchCompany, type CompanyRef } from "@/lib/company-filter";
import type { CashflowApiData } from "@/app/api/cashflow/route";
import type { OpeningBalance } from "@/app/api/cashflow/opening-balances/route";
import type { LoanReconcileRow } from "@/app/api/cashflow/loan-reallocate/route";
import type { ManualItem } from "@/app/api/cashflow/manual-items/route";
import type { AssignResult } from "@/app/api/cashflow/assign-company/route";
import type { DebtItem } from "@/app/api/bank-debts/route";

const RANGES = [
  { days: 30,  label: "30 วัน" },
  { days: 90,  label: "3 เดือน" },
  { days: 180, label: "6 เดือน" },
  { days: 365, label: "1 ปี" },
];

/** ค่าที่ผู้ใช้ปรับเอง — จำไว้ต่อเครื่อง (ไม่กระทบคนอื่น) */
type Prefs = { rangeDays: number; customerDays: number; supplierDays: number; rmbRate: number | null; off: CashflowSource[] };
const PREF_KEY = "erp-cashflow-prefs";
const TAB_KEY = "erp-cashflow-tab";
const DEFAULT_PREFS: Prefs = { rangeDays: 90, customerDays: 30, supplierDays: 30, rmbRate: null, off: [] };

function loadPrefs(): Prefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = localStorage.getItem(PREF_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch { return DEFAULT_PREFS; }
}

type Row = CashflowEvent & { balance: number };

export default function CashflowPage() {
  const canView = usePermission("cashflow.view");
  const canManage = usePermission("cashflow.manage");
  const canPayPo = usePermission("products.edit");             // /api/purchasing/mark-paid
  const canDebtView = usePermission("loan_contracts.view");     // /api/bank-debts
  const canDebtCreate = usePermission("loan_contracts.create");
  const canDebtEdit = usePermission("loan_contracts.edit");     // แท็บต้องจ่าย: บัตรจ่ายแล้ว / ใบแจ้งยอดใหม่ / แก้ทะเบียนหนี้
  // แท็บต้องจ่าย: เงินเดือนจ่ายแล้ว — ด่านเดียวกับ API เงินเดือน (guardPayroll: app.payroll + employees.edit)
  const canPayrollApp = usePermission("app.payroll");
  const canPayrollEdit = usePermission("employees.edit");
  const canLoanReconcile = usePermission("loan_payments.create");  // แท็บต้องจ่าย: ปุ่ม "ตัดยอดให้ตรง" ของงวดเงินกู้
  const canReceipt = usePermission("receipts.create");         // /api/receipts — รับเงินแล้วจากแท็บต้องรับ
  const { permsReady } = useAuth();

  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [data, setData] = useState<CashflowApiData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [assignMsg, setAssignMsg] = useState<string | null>(null);
  const [tab, setTabState] = useState<CashflowTab>("pay");
  const [picked, setPicked] = useState<CashflowBucket | null>(null);
  const [addMenu, setAddMenu] = useState(false);
  const [debtCreate, setDebtCreate] = useState<NewDebtKey | null>(null);
  // ดูแบบ iPad (กรอบเครื่องจริง · เฉพาะคอม) + ดาวน์โหลดแอป "กระแสเงินสด" (ซ่อนเมื่อเปิดอยู่ในแอป/ในกรอบแล้ว — เชลล์แอปมีปุ่มติดตั้งของตัวเอง)
  const ipad = useIpadPreview();
  const pwa = usePwaInstall();
  const [inFrame, setInFrame] = useState(false);
  useEffect(() => { setInFrame(isInIframe()); }, []);
  const [installOpen, setInstallOpen] = useState(false);
  const showInstall = !inFrame && !pwa.installed;
  const tabsRef = useRef<HTMLDivElement | null>(null);
  // หัวหน้าพับได้ — จำต่อผู้ใช้ (ข้ามเครื่อง · /api/user-prefs)
  const { view: headerView, setView: setHeaderView, saveDefault: saveHeaderDefault } = useViewPref("cashflow_header", ["open", "closed"] as const, "open");

  useEffect(() => {
    setPrefs(loadPrefs());
    try { const t = localStorage.getItem(TAB_KEY) as CashflowTab | null; if (t && ["pay", "recv", "debt", "all", "settings"].includes(t)) setTabState(t); } catch { /* โหมดส่วนตัว */ }
  }, []);
  const savePrefs = (next: Prefs) => {
    setPrefs(next);
    try { localStorage.setItem(PREF_KEY, JSON.stringify(next)); } catch { /* โหมดส่วนตัวของเบราว์เซอร์ */ }
  };
  /** สลับแท็บ + เลื่อนจอลงมาที่แท็บ (ใช้จากการ์ดสรุป / รายการต้องจัดการ) */
  const goTab = (t: CashflowTab, scroll = true) => {
    setTabState(t);
    try { localStorage.setItem(TAB_KEY, t); } catch { /* โหมดส่วนตัว */ }
    if (scroll) setTimeout(() => tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const from = todayISO();
  const to = addDaysISO(from, prefs.rangeDays);

  const load = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({
      from, to,
      incomeBasis: "both",
      customerDays: String(prefs.customerDays),
      supplierDays: String(prefs.supplierDays),
    });
    if (prefs.rmbRate && prefs.rmbRate > 0) qs.set("rmbRate", String(prefs.rmbRate));
    apiFetch(`/api/cashflow?${qs}`)
      .then((r) => r.json())
      .then((j) => { if (j?.error) setError(j.error); else setData(j.data as CashflowApiData); })
      .catch(() => setError("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่"))
      .finally(() => setLoading(false));
  }, [from, to, prefs.customerDays, prefs.supplierDays, prefs.rmbRate]);

  useEffect(() => { if (canView) load(); }, [canView, load]);

  // ---- หนี้ธนาคาร (ทะเบียนเดียวกับ /bank-debts) — เฉพาะคนที่ดูหนี้ได้ ----
  const [debts, setDebts] = useState<DebtItem[]>([]);
  const [debtsLoading, setDebtsLoading] = useState(false);
  const [debtsErr, setDebtsErr] = useState<string | null>(null);
  const loadDebts = useCallback(() => {
    if (!canDebtView) return;
    setDebtsLoading(true); setDebtsErr(null);
    apiFetch("/api/bank-debts").then((r) => r.json())
      .then((j) => { if (j?.error) setDebtsErr(String(j.error)); else setDebts(((j.data?.items ?? []) as DebtItem[])); })
      .catch(() => setDebtsErr("โหลดข้อมูลหนี้ไม่สำเร็จ"))
      .finally(() => setDebtsLoading(false));
  }, [canDebtView]);
  useEffect(() => { if (canView) loadDebts(); }, [canView, loadDebts]);
  const reloadAll = () => { load(); loadDebts(); };

  // ---- ค่าตั้งกลาง: เงินกันขั้นต่ำ + แจ้งเตือน (ใช้ร่วมทุกคน — lib/cashflow-settings) ----
  const [cfSettings, setCfSettings] = useState<CashflowSettings>(DEFAULT_CASHFLOW_SETTINGS);
  useEffect(() => {
    if (!canView) return;
    apiFetch("/api/cashflow/settings").then((r) => r.json())
      .then((j) => { if (!j?.error && j?.data) setCfSettings(j.data as CashflowSettings); })
      .catch(() => { /* ใช้ค่าตั้งต้นไปก่อน */ });
  }, [canView]);
  const buffer = cfSettings.safetyBuffer;

  // ---- แยกบริษัท (จำที่เลือกไว้ร่วมกับกระดาน) ----
  const companies: CompanyRef[] = useMemo(() => data?.meta.companies ?? [], [data]);
  const [companyFilter, setCompanyFilter] = useCompanyFilter("erp-cashflow-company", companies);
  const accounts = useMemo(
    () => (data?.meta.openingAccounts ?? []).filter((a) => matchCompany(a.company_id, companyFilter)),
    [data, companyFilter],
  );
  const opening = useMemo(() => openingForCompany(accounts, COMPANY_ALL), [accounts]);
  const openingAsOf = accounts.length ? accounts.map((a) => a.as_of_date).sort().slice(-1)[0] : null;
  const filterName = companyFilter === COMPANY_ALL ? "ทั้งกลุ่ม" : companyLabel(companies, companyFilter === COMPANY_NONE ? null : companyFilter, "full");
  const myDebts = useMemo(() => debts.filter((d) => matchCompany(d.company_id, companyFilter)), [debts, companyFilter]);
  const debtSum = useMemo(() => summarizeDebts(myDebts), [myDebts]);

  // ---- กรองตามแหล่งที่ผู้ใช้เปิดไว้ + บริษัท แล้วคำนวณเส้นเงินคงเหลือ ----
  // ที่มาของเงินที่ไม่นับ — เลือกที่ ตั้งค่า › ที่มาของเงินเข้า-ออก (ชุดเดียวทั้งกลุ่ม · เซิร์ฟเวอร์กรองให้แล้ว) · prefs.off ต่อเครื่องเลิกใช้ 2026-12-08
  const offSet = useMemo(
    () => new Set((data?.meta.sources ?? []).filter((s) => s.state !== "counted" && !s.waiting).map((s) => s.id as CashflowSource)),
    [data],
  );
  const sourceEvents = useMemo(
    () => (data?.events ?? []).filter((e) => !offSet.has(e.source)),
    [data, offSet],
  );
  const events = useMemo(() => filterEventsByCompany(sourceEvents, companyFilter), [sourceEvents, companyFilter]);
  const unassigned = useMemo(() => unassignedBySource(sourceEvents, to), [sourceEvents, to]);
  const unassignedCount = unassigned.reduce((s, u) => s + u.count, 0);

  // ลองสมมติ "ลูกค้าจ่ายช้า X วัน" — เลื่อนเฉพาะวันเงินเข้าในหน้าจอ (ไม่บันทึก · ไม่จำ · ตารางต้องจ่าย/ต้องรับยังเป็นวันจริง)
  const [lateDays, setLateDays] = useState(0);
  const planEvents = useMemo(() => shiftIncoming(events, lateDays), [events, lateDays]);

  const series = useMemo(
    () => buildDailySeries(planEvents, opening, from, to),
    [planEvents, opening, from, to],
  );
  const summary = useMemo(() => summarizeDays(series.days, series.startBalance), [series]);
  const buckets = useMemo(() => bucketSeries(series, from, to, prefs.rangeDays <= 180 ? "week" : "month"), [series, from, to, prefs.rangeDays]);

  const rows: Row[] = useMemo(() => {
    let running = series.startBalance;
    const out: Row[] = [];
    for (const d of series.days) {
      for (const e of d.events) {
        running += e.direction === "in" ? e.amount : -e.amount;
        out.push({ ...e, balance: running });
      }
    }
    return out;
  }, [series]);
  const shownRows = useMemo(
    () => (picked ? rows.filter((r) => r.date >= picked.start && r.date <= picked.end) : rows),
    [rows, picked],
  );

  const inTotal  = series.days.reduce((s, d) => s + d.in, 0);
  const outTotal = series.days.reduce((s, d) => s + d.out, 0);
  const endBalance = series.days.length ? series.days[series.days.length - 1].balance : series.startBalance;
  const negative = firstNegativeDay(series.days);
  const lowCash = useMemo(() => findLowCash(series, buffer, from), [series, buffer, from]);
  // แท็บต้องจ่าย/ต้องรับ = ทุกอย่างที่ยังค้างจนถึงปลายช่วง (รวมของค้างจากก่อนวันนี้)
  const outEvents = useMemo(() => events.filter((e) => e.direction === "out" && e.date <= to), [events, to]);
  const inEvents = useMemo(() => events.filter((e) => e.direction === "in" && e.date <= to), [events, to]);
  const owedOut = series.carriedOut + outTotal;
  const owedIn = series.carriedIn + inTotal;
  // ต้องจ่ายแน่ vs เลื่อนได้ (ทะเบียน MOVABLE_SOURCES ชุดเดียวกับกระดาน) · ตัวเลขเชื่อได้แค่ไหน (สัดส่วนยอดตามความแน่นอน)
  const mustMovable = useMemo(() => splitMustMovable(outEvents), [outEvents]);
  const trust = useMemo(() => cashflowTrust(series.days.flatMap((d) => d.events)), [series]);

  /**
   * ตั้งบริษัทหลายใบพร้อมกัน — ใช้ "แก้หลายรายการ" ของตารางกลาง (มีหน้ายืนยัน + ดูก่อนบันทึกให้แล้ว)
   * ใบขาย/ใบวางบิล/เงินเดือน/รายการประจำ เปลี่ยนจากที่นี่ไม่ได้ → นับเป็นข้าม และบอกเหตุผล
   */
  const bulkAssignCompany = async (edits: { row: Row; changes: Record<string, unknown> }[]) => {
    setAssignMsg(null);
    const byCompany = new Map<string, { source: string; docId: string }[]>();
    let skipped = 0;
    for (const { row, changes } of edits) {
      const cid = String(changes.companyId ?? "");
      if (!cid || cid === row.companyId) continue;
      if (!isCompanyAssignable(row.source) || !row.docId) { skipped += 1; continue; }
      byCompany.set(cid, [...(byCompany.get(cid) ?? []), { source: row.source, docId: row.docId }]);
    }
    let ok = 0, failed = skipped;
    for (const [cid, items] of byCompany) {
      try {
        const res = await apiFetch("/api/cashflow/assign-company", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items, company_id: cid }),
        });
        const j = await res.json();
        if (j?.error) { failed += items.length; setAssignMsg(`ไม่สำเร็จ: ${j.error}`); continue; }
        const r = j.data as AssignResult;
        ok += r.updated + r.unchanged;
        failed += r.failed.length;
      } catch { failed += items.length; }
    }
    setAssignMsg(
      `ตั้งบริษัทแล้ว ${ok} รายการ` +
      (skipped ? ` · ข้าม ${skipped} รายการที่ต้องแก้ที่หน้าของมันเอง (ใบขาย / ใบวางบิล / เงินเดือน / รายการประจำ)` : "") +
      (failed - skipped > 0 ? ` · ไม่สำเร็จ ${failed - skipped} รายการ` : ""),
    );
    load();
    return { success: ok, failed };
  };

  const columns = useMemo<ColumnDef<Row>[]>(() => [
    {
      id: "date", accessorKey: "date", header: "วันที่", size: 110,
      cell: ({ row }) => (
        <span className={row.original.dateConfident ? "text-slate-700" : "text-slate-400 italic"}>
          {formatDate(row.original.date)}
          {!row.original.dateConfident && <span className="ml-1" title={row.original.dateNote}>~</span>}
        </span>
      ),
    },
    {
      id: "source", accessorKey: "source", header: "มาจาก", size: 130,
      cell: ({ row }) => {
        const meta = CASHFLOW_SOURCE[row.original.source];
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full"
                style={{ color: meta.color, background: `${meta.color}18` }}>
            <Icon value={meta.icon} /> {meta.label}
          </span>
        );
      },
    },
    {
      id: "company", header: "บริษัท", size: 90,
      accessorFn: (r) => companyLabel(companies, r.companyId),
      cell: ({ row }) => <CompanyTag companies={companies} companyId={row.original.companyId} />,
    },
    {
      id: "ref", accessorKey: "ref", header: "เอกสาร", size: 170,
      cell: ({ row }) => row.original.href
        ? <Link href={row.original.href} className="text-blue-700 hover:underline">{row.original.ref}</Link>
        : <span>{row.original.ref}</span>,
    },
    { id: "party", accessorKey: "party", header: "คู่ค้า / เจ้าหนี้", size: 220 },
    {
      id: "in", header: "เงินเข้า", size: 120,
      accessorFn: (r) => (r.direction === "in" ? r.amount : 0),
      cell: ({ row }) => row.original.direction === "in"
        ? <span className="tabular-nums font-medium text-emerald-600">{THB(row.original.amount)}</span>
        : <span className="text-slate-300">—</span>,
    },
    {
      id: "out", header: "เงินออก", size: 120,
      accessorFn: (r) => (r.direction === "out" ? r.amount : 0),
      cell: ({ row }) => row.original.direction === "out"
        ? <span className="tabular-nums font-medium text-rose-600">{THB(row.original.amount)}</span>
        : <span className="text-slate-300">—</span>,
    },
    {
      id: "balance", accessorKey: "balance", header: "เงินคงเหลือ", size: 130,
      cell: ({ row }) => (
        <span className={`tabular-nums font-semibold ${row.original.balance < 0 ? "text-red-600" : "text-slate-700"}`}>
          {THB(row.original.balance)}
        </span>
      ),
    },
    {
      id: "certainty", accessorKey: "certainty", header: "ความมั่นใจ", size: 110,
      cell: ({ row }) => {
        const c = CASHFLOW_CERTAINTY[row.original.certainty];
        return <span className={`text-[11px] px-2 py-0.5 rounded-full ${c.badge}`} title={c.hint}>{c.label}</span>;
      },
    },
    {
      id: "note", accessorKey: "note", header: "หมายเหตุ", size: 260,
      cell: ({ row }) => (
        <span className="text-xs text-slate-500">{row.original.note || row.original.dateNote || "—"}</span>
      ),
    },
  ], [companies]);

  if (permsReady && !canView) {
    return <PlaygroundShell><AccessDenied message="หน้ากระแสเงินสดเปิดให้เฉพาะผู้ที่มีสิทธิ์ดูข้อมูลการเงิน" /></PlaygroundShell>;
  }

  const warnings = data?.meta.warnings ?? [];
  const subSum = data?.meta.subscriptionSummary ?? null;
  const subCounted = (data?.meta.sources ?? []).some((x) => x.id === "subscription" && x.state === "counted");
  /** ไปแผง "ที่มาของเงินเข้า-ออก" ในแท็บตั้งค่า */
  const openSources = () => {
    goTab("settings", false);
    setTimeout(() => document.getElementById("cash-sources")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const TABS: { key: CashflowTab; label: string; sub?: string; show: boolean }[] = [
    { key: "pay", label: "ต้องจ่าย", sub: THB(owedOut), show: true },
    { key: "recv", label: "ต้องรับ", sub: THB(owedIn), show: true },
    { key: "debt", label: "หนี้ & วงเงิน", sub: canDebtView ? THB(debtSum.loanOutstanding + debtSum.odUsed + debtSum.cardOutstanding) : undefined, show: true },
    { key: "all", label: "รายการทั้งหมด", sub: `${rows.length} รายการ`, show: true },
    { key: "settings", label: "ตั้งค่า", show: true },
  ];
  const addItems: { label: string; hint: string; onClick?: () => void; href?: string; show: boolean }[] = [
    ...NEW_DEBT.map((n) => ({ label: `ลงหนี้: ${n.label}`, hint: n.hint, onClick: () => { setDebtCreate(n.key); goTab("debt"); }, show: canDebtCreate })),
    { label: "บันทึกรับเงินจากลูกค้า", hint: "ออกใบรับชำระ — ยอดค้างรับลดเอง", href: "/receipts", show: true },
    { label: "ยอดเงินในบัญชีวันนี้", hint: "จุดเริ่มของเส้นเงินคงเหลือ", onClick: () => goTab("settings"), show: true },
    { label: "รายจ่าย / รายรับประจำ", hint: "ค่าเช่า น้ำไฟ ประกันสังคม ภาษี", onClick: () => goTab("settings"), show: true },
    { label: "ตั้งเครดิตหลายรายพร้อมกัน", hint: "ลูกค้า / ร้านค้า", href: "/cashflow/credit-terms", show: true },
  ];

  return (
    <PlaygroundShell>
      {/* ---------- หัวหน้า (พับได้ · จำต่อผู้ใช้) ---------- */}
      <div className="px-3 sm:px-4 md:px-8 pt-4 sm:pt-5">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-4 sm:px-5 py-4">
          <div className="flex items-start justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-11 h-11 shrink-0 rounded-xl bg-[#15803D] text-white inline-flex items-center justify-center"><Icon name="trending-up" size={22} /></span>
              <div className="min-w-0">
                <h1 className="text-2xl font-bold text-slate-900 leading-tight">กระแสเงินสด</h1>
                <p className="text-slate-500 text-sm truncate">เงินเข้า-ออกทั้งกลุ่ม · จ่ายแล้ว · เลื่อนวัน · ตั้งเครดิต · ลงหนี้</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap relative">
              <button type="button" onClick={() => { const v = headerView === "open" ? "closed" : "open"; setHeaderView(v); void saveHeaderDefault(v); }}
                      aria-expanded={headerView === "open"} title={headerView === "open" ? "พับหัวให้เหลือแถวเดียว (จำไว้ให้คุณ)" : "กางหัว"}
                      className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50">
                {headerView === "open" ? "พับหัว" : "กางหัว"} <Icon name={headerView === "open" ? "chevron-up" : "chevron-down"} size={15} />
              </button>
              <button type="button" onClick={reloadAll} disabled={loading}
                      className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">
                <Icon name="refresh" size={15} /> {loading ? "กำลังโหลด…" : "โหลดใหม่"}
              </button>
              <button type="button" onClick={() => setAddMenu((v) => !v)}
                      className="min-h-[40px] px-4 inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-[#E8590C] rounded-lg hover:brightness-95">
                <Icon name="plus" size={15} /> เพิ่มรายการ
              </button>
              {addMenu && (
                <div className="absolute right-0 top-12 z-30 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-1">
                  {addItems.filter((i) => i.show).map((i) => i.href ? (
                    <Link key={i.label} href={i.href} onClick={() => setAddMenu(false)} className="block px-3 py-2 rounded-lg hover:bg-slate-50">
                      <span className="block text-sm text-slate-800">{i.label}</span><span className="block text-[11px] text-slate-500">{i.hint}</span>
                    </Link>
                  ) : (
                    <button key={i.label} type="button" onClick={() => { setAddMenu(false); i.onClick?.(); }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50">
                      <span className="block text-sm text-slate-800">{i.label}</span><span className="block text-[11px] text-slate-500">{i.hint}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {headerView === "open" ? (<>
            {/* ช่วงเวลา + บริษัท */}
            <div className="flex items-center gap-x-2 gap-y-2 mt-4 flex-wrap">
              <span className="text-xs text-slate-500">ช่วงเวลา</span>
              {RANGES.map((r) => (
                <button key={r.days} type="button" onClick={() => { savePrefs({ ...prefs, rangeDays: r.days }); setPicked(null); }}
                        className={`min-h-[36px] px-3.5 text-sm rounded-full border transition-colors ${
                          prefs.rangeDays === r.days ? "bg-slate-900 border-slate-900 text-white font-semibold" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                  {r.label}
                </button>
              ))}
              <span className="text-xs text-slate-500 tabular-nums">{formatDate(from)} – {formatDate(to)}</span>
              {offSet.size > 0 && (
                <button type="button" onClick={openSources} className="text-xs text-amber-700 underline">ปิดไว้ {offSet.size} แหล่ง — ดู / เปิดคืน</button>
              )}
              {companies.length > 0 && (<>
                <span className="text-xs text-slate-500 sm:ml-3">บริษัท</span>
                <CompanyFilterChips companies={companies} value={companyFilter} onChange={setCompanyFilter} unassignedCount={unassignedCount} />
              </>)}
            </div>
            {/* ลิงก์ไปหน้าที่เกี่ยวข้อง + มุมมอง */}
            <div className="flex items-center gap-2 mt-3 flex-wrap">
              <Link href="/cashflow/board" className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50">
                กระดานเงินสด <Icon name="external-link" size={13} />
              </Link>
              <Link href="/cashflow/credit-terms" className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50">
                ตั้งเครดิตร้านค้า/ลูกค้า <Icon name="external-link" size={13} />
              </Link>
              <button type="button" onClick={openSources} className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50">
                ที่มาของเงินเข้า-ออก <Icon name="external-link" size={13} />
              </button>
              <span className="flex-1" />
              {ipad.canPreview && (<><span className="text-xs text-slate-500">มุมมอง</span><IpadPreviewSwitch view={ipad.view} onChange={ipad.setView} /></>)}
              {showInstall && (
                <button type="button" onClick={() => setInstallOpen(true)} title="ติดตั้งแอป “กระแสเงินสด” บน iPad / มือถือ / คอม — ได้ไอคอนบนหน้าจอ เปิดเหมือนแอป"
                        className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50">
                  ดาวน์โหลดแอป
                </button>
              )}
            </div>
          </>) : (
            // พับแล้ว: เหลือแถวเดียว — ยังเลือกบริษัทได้
            <div className="flex items-center gap-2 mt-3 flex-wrap text-xs text-slate-500">
              <span className="tabular-nums">{RANGES.find((r) => r.days === prefs.rangeDays)?.label ?? `${prefs.rangeDays} วัน`} · {formatDate(from)} – {formatDate(to)}</span>
              {companies.length > 0 && <CompanyFilterChips companies={companies} value={companyFilter} onChange={setCompanyFilter} unassignedCount={unassignedCount} />}
            </div>
          )}
        </div>
      </div>

      {ipad.view !== "pc" ? (
        <div className="px-4 md:px-8 py-5 space-y-3">
          <p className="text-sm text-slate-600">
            หน้าตาตอนติดตั้งเป็นแอป “กระแสเงินสด” บน iPad — ขนาดเท่าเครื่องจริง กดใช้งานในกรอบได้เลย · สแกน QR ด้านขวาเพื่อเปิด/ติดตั้งบน iPad จริง
          </p>
          <IpadPreview view={ipad.view} src="/app/cashflow"
            qr={{ openUrl: typeof window !== "undefined" ? `${window.location.origin}/app/cashflow` : undefined, appKey: "cashflow", appLabel: "กระแสเงินสด", installGo: "/cashflow" }} />
        </div>
      ) : (

      <div className="px-3 sm:px-4 md:px-8 py-5 space-y-5">
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-center">
            <p className="text-red-600 font-medium inline-flex items-center gap-1.5"><Icon name="alert-triangle" size={16} />{error}</p>
            <button onClick={load} className="mt-3 h-9 px-4 text-sm text-white bg-red-600 rounded-lg">ลองใหม่</button>
          </div>
        )}

        {loading && !data && <div className="text-center text-slate-400 py-16">กำลังรวมข้อมูลจากทุกแหล่ง…</div>}

        {data && (
          <>
            {/* ---------- การ์ดสรุป 4 ใบ (กดแล้วพาไปแท็บ) ---------- */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {accounts.length ? (
                <Card label={companyFilter === COMPANY_ALL ? "เงินในบัญชีตอนนี้" : `เงินในบัญชี · ${filterName}`} value={THB(opening)}
                      sub={openingAsOf ? `ยอด ณ ${formatDate(openingAsOf)} · ${accounts.length} บัญชี` : `${accounts.length} บัญชี`}
                      tone="text-slate-900" onClick={() => goTab("settings")} />
              ) : (
                <div className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
                  <p className="text-xs text-orange-800">{companyFilter === COMPANY_ALL ? "เงินในบัญชีตอนนี้" : `เงินในบัญชี · ${filterName}`}</p>
                  <p className="mt-1.5 text-2xl font-bold text-orange-700">ยังไม่กรอก</p>
                  <button type="button" onClick={() => goTab("settings")}
                          className="mt-2 min-h-[36px] px-3 inline-flex items-center gap-1 text-sm font-semibold text-white bg-[#E8590C] rounded-lg hover:brightness-95">
                    กรอกยอดทุกบัญชี <Icon name="chevron-right" size={14} />
                  </button>
                </div>
              )}
              <Card label="ต้องรับ (ถึงปลายช่วง)" value={THB(owedIn)}
                    sub={`ในช่วงนี้ ${THB(inTotal)} · ค้างก่อนวันนี้ ${THB(series.carriedIn)}`}
                    tone="text-emerald-600" onClick={() => goTab("recv")} />
              <Card label="ต้องจ่าย (ถึงปลายช่วง)" value={THB(owedOut)}
                    sub={`ในช่วงนี้ ${THB(outTotal)} · ค้างก่อนวันนี้ ${THB(series.carriedOut)}`}
                    tone="text-rose-600" onClick={() => goTab("pay")} />
              <Card label="เงินคงเหลือปลายช่วง" value={THB(endBalance)}
                    sub={`${summary.lowDay ? `ต่ำสุดวันที่ ${formatDate(summary.lowDay)} · ` : ""}${negative ? `ติดลบวันที่ ${formatDate(negative.date)}` : "เงินไม่ติดลบตลอดช่วง"}`}
                    tone={endBalance < 0 ? "text-red-600" : "text-slate-900"} onClick={() => goTab("all")} />
            </div>

            {/* ---------- ตัวเลขเชื่อได้แค่ไหน (สัดส่วนยอดตามความแน่นอน + ยอดเงินในบัญชี) ---------- */}
            {trust.total > 0 && (
              <div className={`rounded-xl border px-4 py-2.5 flex items-center gap-x-4 gap-y-1.5 flex-wrap text-sm ${
                !accounts.length || trust.pct.estimate >= 30 ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-slate-50 border-slate-200 text-slate-700"}`}>
                <span className="font-semibold flex items-center gap-1.5"><Icon value="i:alert-triangle" size={15} /> ตัวเลขเชื่อได้แค่ไหน</span>
                <span className="text-xs">
                  {(["actual", "expected", "estimate"] as const).map((k, i) => (
                    <span key={k} title={CASHFLOW_CERTAINTY[k].hint}>{i > 0 && " · "}{CASHFLOW_CERTAINTY[k].label} <b className="tabular-nums">{trust.pct[k]}%</b></span>
                  ))}
                  <span className="text-slate-500"> ของยอดในช่วงนี้</span>
                </span>
                {!accounts.length && (
                  <button type="button" onClick={() => goTab("settings")} className="text-xs font-medium underline">
                    ยังไม่กรอกยอดเงินในบัญชี — เส้นเงินคงเหลือเป็นค่าประมาณ · กรอกยอดเงิน
                  </button>
                )}
                {warnings.length > 0 && <span className="text-xs">· มี {warnings.length} เรื่องที่ทำให้ตัวเลขคลาดเคลื่อน (ดูด้านล่าง)</span>}
              </div>
            )}

            {/* ---------- ต้องจัดการก่อนเชื่อตัวเลข ---------- */}
            <CashflowTodo warnings={warnings} onTab={(t) => goTab(t)} />

            {companyFilter !== COMPANY_ALL && (
              <UnassignedNotice rows={unassigned} viewingNone={companyFilter === COMPANY_NONE}
                                onShowNone={() => setCompanyFilter(COMPANY_NONE)} />
            )}

            {/* ---------- เตือนวันเงินขาด + ต้องหาเงินเพิ่มเท่าไร ---------- */}
            {negative ? (
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3.5 flex items-center gap-3 flex-wrap">
                <span className="text-red-600"><Icon name="alert-triangle" size={26} /></span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-red-700">
                    เงินจะไม่พอวันที่ {formatDate(negative.date)} — ติดลบ {THB(Math.abs(negative.balance))}
                  </p>
                  <p className="text-sm text-red-600/90 mt-0.5">
                    ต้องหาเงินเพิ่มอย่างน้อย <b>{THB(lowCash.shortfall)}</b> ก่อนวันที่ {formatDate(negative.date)}{buffer > 0 ? ` (ให้เหลือไม่ต่ำกว่าเงินกันขั้นต่ำ ${THB(buffer)})` : ""} — เก็บเงินลูกค้า · ขายเพิ่ม · หรือเลื่อนจ่ายบางรายการ
                    {canDebtView && debtSum.odLimit > 0 && (
                      <> · วงเงิน OD ยังเบิกได้ {THB(debtSum.odHeadroom)} ({debtSum.odHeadroom >= lowCash.shortfall ? "พอรับได้" : "ไม่พอ"})</>
                    )}
                  </p>
                </div>
                <button type="button" onClick={() => goTab("recv")} className="h-9 px-3 text-sm rounded-lg bg-white border border-red-200 text-red-700 hover:bg-red-100">ดูลูกหนี้ที่เก็บได้</button>
              </div>
            ) : lowCash.first ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3.5 flex items-center gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-amber-800">
                    เงินจะต่ำกว่าเงินกันขั้นต่ำ {THB(buffer)} วันที่ {formatDate(lowCash.first.date)} — เหลือ {THB(lowCash.first.balance)}
                  </p>
                  <p className="text-sm text-amber-700/90 mt-0.5">
                    ยังไม่ติดลบ แต่ควรหาเงินเพิ่มอย่างน้อย <b>{THB(lowCash.shortfall)}</b> (ต่ำสุด {THB(lowCash.low.balance)} วันที่ {formatDate(lowCash.low.date)}) · หรือจัดรอบจ่ายร้านค้าให้พอดีงบ
                  </p>
                </div>
                <button type="button" onClick={() => goTab("pay")} className="h-9 px-3 text-sm rounded-lg bg-white border border-amber-300 text-amber-800 hover:bg-amber-100">จัดรอบจ่าย</button>
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-sm text-emerald-700">
                ✓ ตามตัวเลขที่มีตอนนี้ เงินไม่{buffer > 0 ? `ต่ำกว่าเงินกันขั้นต่ำ ${THB(buffer)}` : "ติดลบ"}ตลอดช่วง {formatDate(from)} – {formatDate(to)}
                {!accounts.length && " (แต่ยังไม่ได้กรอกยอดเงินในบัญชี — เส้นเริ่มจากศูนย์)"}
              </div>
            )}

            {/* ---------- ลองสมมติ: ลูกค้าจ่ายช้า (ไม่บันทึก) ---------- */}
            <div className={`rounded-xl border px-4 py-2.5 flex items-center gap-3 flex-wrap ${lateDays ? "bg-violet-50 border-violet-200" : "bg-white border-slate-200"}`}>
              <span className="text-sm text-slate-700 flex items-center gap-1.5"><Icon value="i:adjustments" size={15} /> ลองสมมติ ลูกค้าจ่ายช้า</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                {WHAT_IF_LATE_OPTIONS.map((d) => (
                  <button key={d} type="button" onClick={() => setLateDays(d)}
                          className={`h-7 px-2.5 text-sm rounded-md ${lateDays === d ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
                    {d === 0 ? "ตามจริง" : `${d} วัน`}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-500">
                {lateDays ? `กำลังสมมติ: เงินเข้าทุกรายการเลื่อนไป ${lateDays} วัน — กราฟ การ์ด และแถบเตือนคิดใหม่ทั้งหมด (ไม่บันทึกอะไร)` : "เลือกจำนวนวันเพื่อดูว่าเงินจะตึงแค่ไหนถ้าลูกค้าจ่ายช้า"}
              </span>
            </div>

            {/* ---------- การ์ดกราฟแบบสไลด์ (7 สไลด์) ---------- */}
            <CashflowSlideCard series={series} buckets={buckets} outEvents={outEvents} today={from}
              unitLabel={prefs.rangeDays <= 180 ? "รายสัปดาห์" : "รายเดือน"} buffer={buffer}
              cashNow={accounts.length ? opening : null}
              od={canDebtView ? { limit: debtSum.odLimit, used: debtSum.odUsed, headroom: debtSum.odHeadroom } : null}
              picked={picked?.start ?? null}
              onPickBucket={(b) => { setPicked(b); if (b) goTab("all"); }}
              onPickDay={(day) => {
                const d = series.days.find((x) => x.date === day);
                setPicked({ start: day, end: day, label: formatDate(day), in: d?.in ?? 0, out: d?.out ?? 0, balance: d?.balance ?? 0, events: d?.events ?? [] });
                goTab("all");
              }}
              onOpenPay={() => goTab("pay")} company={companyFilter} />

            {/* ---------- รายจ่ายประจำ · App Subscription (ตัวเลขจริงจากแอป /subscriptions) ---------- */}
            {subSum && subSum.total > 0 && (
              <div className="space-y-1.5">
                <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3.5 flex items-center gap-3 flex-wrap">
                  <span className="w-10 h-10 shrink-0 rounded-xl bg-violet-50 text-violet-600 inline-flex items-center justify-center"><Icon name="credit-card" size={20} /></span>
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold text-slate-900">รายจ่ายประจำ · App Subscription</p>
                    <p className="text-xs text-slate-500">เชื่อมจากแอป App Subscription — ใช้งาน {subSum.activeCount} จาก {subSum.total} รายการ · ใกล้ต่ออายุ {subSum.renewing} รายการ</p>
                  </div>
                  <div className="flex items-end gap-5">
                    <div><p className="text-[11px] text-slate-500">ต่อเดือน</p><p className="text-xl font-bold tabular-nums text-slate-900">{THB(subSum.monthly)}</p></div>
                    <div><p className="text-[11px] text-slate-500">ต่อปี</p><p className="text-xl font-bold tabular-nums text-slate-900">{THB(subSum.yearly)}</p></div>
                  </div>
                  <Link href="/subscriptions" className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50">
                    เปิดแอป <Icon name="external-link" size={13} />
                  </Link>
                </div>
                <p className="text-[11px] text-slate-500 px-1">
                  {subCounted
                    ? <>รายการต่ออายุนับรวมในยอดต้องจ่ายด้านล่างแล้ว — เป็นเจ้าหนี้ประเภท “Subscription” (ตัวเลขต่อเดือน/ต่อปีด้านบนคิดแบบเดียวกับแอป App Subscription) · ปิดได้ที่ <button type="button" onClick={openSources} className="underline">ที่มาของเงินเข้า-ออก</button></>
                    : <>ตัวเลขนี้ยังไม่รวมในยอดต้องจ่ายด้านล่าง เพราะปิดแหล่ง “Subscription” ไว้ — เปิดได้ที่ <button type="button" onClick={openSources} className="underline">ที่มาของเงินเข้า-ออก</button></>}
                </p>
              </div>
            )}

            {/* ---------- แท็บจัดการ ---------- */}
            <div ref={tabsRef} className="scroll-mt-4 border-b border-slate-200 flex gap-1 overflow-x-auto">
              {TABS.filter((t) => t.show).map((t) => (
                <button key={t.key} type="button" onClick={() => goTab(t.key, false)}
                        className={`px-4 py-2.5 text-sm whitespace-nowrap border-b-2 -mb-px ${tab === t.key ? "border-blue-600 text-blue-700 font-semibold" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
                  {t.label}{t.sub && <span className="ml-1.5 text-xs font-normal text-slate-400 tabular-nums">{t.sub}</span>}
                </button>
              ))}
            </div>

            {tab === "pay" && <CashflowPartyTab side="out" events={outEvents} today={from} canManage={canManage} canPayPo={canPayPo} cashNow={accounts.length ? opening : null} buffer={buffer} rmbRate={data?.meta.rmbRate ?? 0} canDebtEdit={canDebtEdit} canPayrollPay={canPayrollApp && canPayrollEdit} canLoanReconcile={canLoanReconcile} onOpenSettings={() => goTab("settings")} onChanged={load} />}
            {tab === "recv" && <CashflowPartyTab side="in" events={inEvents} today={from} canManage={canManage} canPayPo={false} canReceipt={canReceipt} onOpenSettings={() => goTab("settings")} onChanged={load} />}
            {tab === "debt" && (canDebtView ? (
              <CashflowDebtTab items={myDebts} loading={debtsLoading} error={debtsErr} canCreate={canDebtCreate} onChanged={reloadAll}
                startCreate={debtCreate} onStartCreateHandled={() => setDebtCreate(null)}>
                <LoanReconcilePanel onDone={reloadAll} />
              </CashflowDebtTab>
            ) : (
              <div className="space-y-3">
                <LoanReconcilePanel onDone={load} />
                <p className="text-sm text-slate-500 bg-white border border-slate-200 rounded-xl px-4 py-6 text-center">ดูรายละเอียดหนี้ธนาคารต้องมีสิทธิ์ “ดูสัญญาเงินกู้”</p>
              </div>
            ))}
            {tab === "all" && (
              <div className="space-y-3">
                {series.carriedIn > 0 || series.carriedOut > 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm text-slate-600 flex gap-4 flex-wrap items-center">
                    <span className="font-medium text-slate-700">ของค้างจากก่อนวันนี้ (รวมเข้ายอดตั้งต้นแล้ว)</span>
                    <span>ค้างรับ <b className="text-emerald-600 tabular-nums">{THB(series.carriedIn)}</b></span>
                    <span>ค้างจ่าย <b className="text-rose-600 tabular-nums">{THB(series.carriedOut)}</b></span>
                    <span className="text-slate-400">→ เริ่มที่ <b className="tabular-nums">{THB(series.startBalance)}</b></span>
                  </div>
                ) : null}
                {picked && (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">ช่วง {formatDate(picked.start)} – {formatDate(picked.end)} · {shownRows.length} รายการ</span>
                    <button type="button" onClick={() => setPicked(null)} className="text-xs text-slate-500 underline">ดูทุกช่วง</button>
                  </div>
                )}
                {assignMsg && (
                  <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-700 flex items-center justify-between gap-3">
                    <span>{assignMsg}</span>
                    <button onClick={() => setAssignMsg(null)} className="text-slate-400 hover:text-slate-600" aria-label="ปิด">✕</button>
                  </div>
                )}
                <DataTable<Row>
                  data={shownRows}
                  columns={columns}
                  tableId="cashflow-events"
                  title="รายการเงินเข้า-เงินออกทั้งหมด"
                  description={canManage && companies.length > 0
                    ? `เรียงตามวันที่ · คอลัมน์เงินคงเหลือคือยอดสะสมหลังรายการนั้น · ติ๊กหลายรายการแล้วกด “แก้หลายรายการ” เพื่อตั้งบริษัท (${Object.values(COMPANY_ASSIGNABLE).map((c) => c!.label).join(" / ")})`
                    : "เรียงตามวันที่ · คอลัมน์เงินคงเหลือคือยอดสะสมหลังรายการนั้น"}
                  loading={loading}
                  emptyMessage="ไม่มีรายการเงินเข้า-ออกในช่วงนี้"
                  searchPlaceholder="ค้นหาเลขเอกสาร / ชื่อคู่ค้า…"
                  searchableKeys={["ref", "party", "note"]}
                  exportFilename={companyFilter === COMPANY_ALL ? "cashflow" : `cashflow-${companyLabel(companies, companyFilter === COMPANY_NONE ? null : companyFilter)}`}
                  exportEntityType="cashflow"
                  selectable
                  bulkEditFields={canManage && companies.length > 0
                    ? [{ key: "companyId", label: "บริษัท", type: "select", options: companies.map((c) => ({ value: c.id, label: c.name || c.code })) }]
                    : []}
                  onBulkEdit={canManage && companies.length > 0 ? bulkAssignCompany : undefined}
                  bulkRowLabel={(r) => `${r.ref} · ${r.party}`}
                  pageSize={50}
                  onRetry={load}
                />
              </div>
            )}
            {tab === "settings" && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
                <CashflowAlertSettings key={JSON.stringify(cfSettings)} value={cfSettings} canManage={canManage} onSaved={setCfSettings} />
              </div>
            )}
            {tab === "settings" && (
              <SettingsPanel
                canManage={canManage}
                prefs={prefs}
                onPrefsChange={savePrefs}
                rmbRateSource={data.meta.rmbRateSource ?? ""}
                rmbRateInUse={data.meta.rmbRate ?? 0}
                companies={companies}
                onSaved={load}
              />
            )}
          </>
        )}
      </div>
      )}

      <InstallAppModal open={installOpen} onClose={() => setInstallOpen(false)}
        qr={{ appKey: "cashflow", appLabel: "กระแสเงินสด", installGo: "/cashflow" }} />
    </PlaygroundShell>
  );
}

// ============================================================
// ชิ้นส่วนย่อยของหน้านี้
// ============================================================

function Card({ label, value, sub, tone, onClick }: { label: string; value: string; sub: string; tone: string; onClick?: () => void }) {
  const body = (
    <>
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1.5 text-[26px] leading-tight font-bold tabular-nums ${tone}`}>{value}</p>
      <p className="text-xs text-slate-500 mt-1">{sub}</p>
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} className="text-left bg-white rounded-2xl border border-slate-200 p-4 hover:border-slate-300 hover:shadow-sm transition-colors">{body}</button>
    : <div className="bg-white rounded-2xl border border-slate-200 p-4">{body}</div>;
}

/**
 * แผง "ตัดยอดจ่ายเงินกู้ให้ตรง"
 * โผล่เฉพาะเมื่อเจอสัญญาที่มีบันทึกการจ่ายอยู่ แต่ยังไม่ได้ตัดเข้างวดผ่อนเลย
 * (ของเก่าที่เข้าฐานข้อมูลมาโดยไม่ผ่านหน้าบันทึกจ่าย)
 */
function LoanReconcilePanel({ onDone }: { onDone: () => void }) {
  const canFix = usePermission("loan_payments.create");
  const [rows, setRows] = useState<LoanReconcileRow[]>([]);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(() => {
    apiFetch("/api/cashflow/loan-reallocate")
      .then((r) => r.json())
      .then((j) => { if (!j?.error) setRows((j.data ?? []) as LoanReconcileRow[]); })
      .catch(() => { /* ไม่ต้องรบกวนผู้ใช้ — แผงนี้เป็นของเสริม */ });
  }, []);

  useEffect(load, [load]);

  const run = async () => {
    setRunning(true); setErr(null); setResult(null);
    try {
      const res = await apiFetch("/api/cashflow/loan-reallocate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      const { done, skipped } = j.data as { done: number; skipped: number };
      setResult(`ตัดยอดให้ ${done} สัญญาแล้ว${skipped ? ` · ข้าม ${skipped} สัญญาที่ยังไม่มีตารางผ่อน` : ""}`);
      setConfirmOpen(false);
      load();
      onDone();
    } catch { setErr("ตัดยอดไม่สำเร็จ"); }
    finally { setRunning(false); }
  };

  if (!rows.length && !result) return null;

  const doable = rows.filter((r) => r.canReconcile);
  const totalPaid = doable.reduce((s, r) => s + r.paid_total, 0);

  return (
    <>
      <div className="bg-violet-50 border border-violet-200 rounded-xl px-4 py-3.5">
        {result && <p className="text-sm text-emerald-700 font-medium mb-2 inline-flex items-center gap-1.5"><Icon name="circle-check" size={15} />{result}</p>}
        {err && <p className="text-sm text-red-600 mb-2 inline-flex items-center gap-1.5"><Icon name="alert-triangle" size={15} />{err}</p>}

        {rows.length > 0 && (
          <>
            <div className="flex items-start gap-3 flex-wrap justify-between">
              <div className="min-w-0">
                <p className="font-semibold text-violet-800 text-sm">
                  <Icon name="building-bank" size={15} className="inline -mt-0.5 mr-1" />มีบันทึกการจ่ายเงินกู้ที่ยังไม่ได้ตัดเข้างวดผ่อน
                </p>
                <p className="text-sm text-violet-700/80 mt-0.5">
                  {rows.length} สัญญา · จ่ายไปแล้วรวม {THB(rows.reduce((s, r) => s + r.paid_total, 0))} —
                  ยอดหนี้ในหน้านี้จึงสูงเกินจริง
                </p>
              </div>
              {canFix && doable.length > 0 && (
                <button onClick={() => setConfirmOpen(true)} disabled={running}
                        className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50 whitespace-nowrap">
                  {running ? "กำลังตัดยอด…" : "ตัดยอดให้ตรง"}
                </button>
              )}
            </div>

            <ul className="mt-2.5 space-y-1">
              {rows.map((r) => (
                <li key={r.contract_id} className="text-xs text-violet-900/80 flex flex-wrap gap-x-2">
                  <span className="font-mono">{r.loan_code}</span>
                  <span>{r.loan_name}</span>
                  <span className="text-violet-500">· จ่ายแล้ว {r.payments} ครั้ง {THB(r.paid_total)}</span>
                  {!r.canReconcile && <span className="text-amber-700">· {r.reason}</span>}
                </li>
              ))}
            </ul>
            {!canFix && <p className="text-xs text-violet-500 mt-2">ต้องมีสิทธิ์ “บันทึกการจ่ายเงินกู้” ถึงจะกดตัดยอดได้</p>}
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={run}
        loading={running}
        title="ตัดยอดจ่ายเข้างวดผ่อน?"
        message={
          <span>
            ระบบจะเอาเงินที่จ่ายไปแล้ว <b>{THB(totalPaid)}</b> ({doable.length} สัญญา) ไปตัดงวดผ่อนจากงวดเก่าสุดก่อน
            แล้วอัปเดตสถานะงวดเป็น “จ่ายแล้ว / จ่ายบางส่วน” ตามจริง
            <br /><br />
            การทำงานนี้ <b>คำนวณใหม่จากต้นทางทั้งหมด</b> กดกี่รอบผลก็เท่าเดิม ไม่ตัดซ้ำซ้อน
            และย้อนกลับได้ด้วยการแก้/ลบบันทึกการจ่าย
          </span>
        }
        confirmText="ตัดยอดเลย"
      />
    </>
  );
}

/** แท็บตั้งค่า: ยอดเงินในบัญชี · แหล่งที่นับ · ค่าที่ใช้เดาวันจ่าย/วันรับเงิน · รายการประจำ (เดิมเป็นป๊อปอัป — ย้ายมาอยู่ในหน้า 2026-11-03) */
function SettingsPanel({
  canManage, prefs, onPrefsChange, rmbRateSource, rmbRateInUse, companies, onSaved,
}: {
  canManage: boolean;
  prefs: Prefs;
  onPrefsChange: (p: Prefs) => void;
  rmbRateSource: string;
  rmbRateInUse: number;
  companies: CompanyRef[];
  onSaved: () => void;
}) {
  const [accounts, setAccounts] = useState<OpeningBalance[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newDate, setNewDate] = useState(todayISO());
  const [newCompany, setNewCompany] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OpeningBalance | null>(null);

  const loadAccounts = useCallback(() => {
    setLoading(true); setErr(null);
    apiFetch("/api/cashflow/opening-balances")
      .then((r) => r.json())
      .then((j) => { if (j?.error) setErr(j.error); else setAccounts((j.data ?? []) as OpeningBalance[]); })
      .catch(() => setErr("โหลดรายการบัญชีไม่สำเร็จ"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadAccounts(); }, [loadAccounts]);

  const add = async () => {
    if (!newLabel.trim()) { setErr("ต้องใส่ชื่อบัญชี"); return; }
    setSaving(true); setErr(null);
    try {
      const res = await apiFetch("/api/cashflow/opening-balances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: newLabel.trim(), amount: Number(newAmount || 0), as_of_date: newDate, company_id: newCompany }),
      });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      setNewLabel(""); setNewAmount("");
      loadAccounts(); onSaved();
    } catch { setErr("บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  const patch = async (id: string, changes: Record<string, unknown>) => {
    setErr(null);
    try {
      const res = await apiFetch("/api/cashflow/opening-balances", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...changes }),
      });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      loadAccounts(); onSaved();
    } catch { setErr("บันทึกไม่สำเร็จ"); }
  };

  const remove = async (row: OpeningBalance) => {
    setErr(null);
    try {
      const res = await apiFetch(`/api/cashflow/opening-balances?id=${row.id}`, { method: "DELETE" });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      setDeleteTarget(null);
      loadAccounts(); onSaved();
    } catch { setErr("ลบไม่สำเร็จ"); }
  };

  const total = accounts.reduce((s, a) => s + Number(a.amount || 0), 0);
  /** รวมแยกบริษัท — เห็นทันทีว่าบริษัทไหนยังไม่ได้กรอก */
  const totalsByCompany = [...companies.map((c) => c.id), null].map((id) => ({
    id, amount: accounts.filter((a) => (a.company_id ?? null) === id).reduce((s, a) => s + Number(a.amount || 0), 0),
    count: accounts.filter((a) => (a.company_id ?? null) === id).length,
  })).filter((t) => t.id !== null || t.count > 0);

  return (
    <>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        <div className="space-y-6">
          {err && <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-600">{err}</div>}

          {/* ---- ยอดเงินในบัญชี ---- */}
          <section>
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-semibold text-slate-800 flex items-center gap-1.5"><Icon name="wallet" size={16} />เงินในบัญชีตอนนี้</h3>
              <InfoHint>ระบบยังไม่ได้ต่อกับธนาคาร จึงต้องบอกก่อนว่าตอนนี้มีเงินอยู่เท่าไหร่ กราฟถึงจะบอกได้ว่าเงินจะพอไหม · ใส่ได้หลายบัญชี ระบบจะรวมยอดให้เอง</InfoHint>
            </div>
            <p className="text-xs text-slate-500 mb-3">
              อัปเดตเมื่อไหร่ก็ได้ — ยิ่งใส่ตรงกับยอดจริง กราฟยิ่งเชื่อถือได้
              {companies.length > 0 && " · ระบุบริษัทของแต่ละบัญชีด้วย จะได้ดูเงินแยกบริษัทได้"}
            </p>

            {loading && <LoadingState label="กำลังโหลด…" boxClassName="text-sm text-slate-400 py-2" />}

            {!loading && accounts.length === 0 && (
              <p className="text-sm text-slate-400 border border-dashed border-slate-200 rounded-lg py-4 text-center">
                ยังไม่มีบัญชี — เพิ่มด้านล่างได้เลย
              </p>
            )}

            {accounts.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {accounts.map((a) => (
                  <div key={a.id} className="flex items-center gap-2 px-3 py-2 flex-wrap">
                    <input
                      defaultValue={a.label} disabled={!canManage}
                      onBlur={(e) => e.target.value.trim() !== a.label && patch(a.id, { label: e.target.value.trim() })}
                      className="flex-1 min-w-[140px] h-8 px-2 text-sm border border-transparent hover:border-slate-200 focus:border-blue-400 rounded outline-none disabled:bg-transparent"
                    />
                    <div className="w-36">
                      <MoneyInput
                        value={a.amount} disabled={!canManage}
                        onChange={() => { /* บันทึกตอนออกจากช่อง */ }}
                        onBlur={(raw) => Number(raw || 0) !== Number(a.amount) && patch(a.id, { amount: Number(raw || 0) })}
                        className="w-full h-8 px-2 text-sm text-right border border-slate-200 rounded"
                      />
                    </div>
                    <div className="w-36">
                      <DateInput value={a.as_of_date} disabled={!canManage}
                                 onChange={(iso) => iso !== a.as_of_date && patch(a.id, { as_of_date: iso })} />
                    </div>
                    {companies.length > 0 && (
                      <CompanySelect companies={companies} value={a.company_id} disabled={!canManage}
                                     onChange={(id) => id !== (a.company_id ?? null) && patch(a.id, { company_id: id })}
                                     className="w-44 !h-8" />
                    )}
                    {canManage && (
                      <button onClick={() => setDeleteTarget(a)}
                              className="h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded" title="เอาบัญชีนี้ออก">
                        <Icon name="trash" size={15} className="mx-auto" />
                      </button>
                    )}
                  </div>
                ))}
                {companies.length > 0 && (
                  <div className="flex items-center gap-x-4 gap-y-1 flex-wrap px-3 py-2 bg-slate-50/60 text-xs">
                    {totalsByCompany.map((t) => (
                      <span key={t.id ?? "none"} className="flex items-center gap-1.5">
                        <CompanyTag companies={companies} companyId={t.id} />
                        {t.count
                          ? <b className="tabular-nums text-slate-700">{THB(t.amount)}</b>
                          : <span className="text-amber-700">ยังไม่ได้กรอก</span>}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between px-3 py-2 bg-slate-50 text-sm">
                  <span className="text-slate-500">รวมทุกบัญชี</span>
                  <span className="font-bold tabular-nums text-slate-800">{THB(total)}</span>
                </div>
              </div>
            )}

            {canManage && (
              <div className="flex items-end gap-2 mt-3 flex-wrap">
                <div className="flex-1 min-w-[160px]">
                  <label className="block text-xs text-slate-500 mb-1">ชื่อบัญชี</label>
                  <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)}
                         placeholder="เช่น กสิกร 123-4-56789"
                         className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg outline-none focus:border-blue-400" />
                </div>
                <div className="w-36">
                  <label className="block text-xs text-slate-500 mb-1">ยอดคงเหลือ</label>
                  <MoneyInput value={newAmount} onChange={setNewAmount}
                              className="w-full h-9 px-2.5 text-sm text-right border border-slate-200 rounded-lg" />
                </div>
                <div className="w-36">
                  <label className="block text-xs text-slate-500 mb-1">ยอด ณ วันที่</label>
                  <DateInput value={newDate} onChange={setNewDate} />
                </div>
                {companies.length > 0 && (
                  <div className="w-44">
                    <label className="block text-xs text-slate-500 mb-1">บัญชีของบริษัท</label>
                    <CompanySelect companies={companies} value={newCompany} onChange={setNewCompany} className="w-full" />
                  </div>
                )}
                <button onClick={add} disabled={saving}
                        className="h-9 px-4 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
                  {saving ? "กำลังเพิ่ม…" : "+ เพิ่มบัญชี"}
                </button>
              </div>
            )}
            {!canManage && <p className="text-xs text-slate-400 mt-2">คุณดูได้อย่างเดียว — การแก้ยอดเงินต้องมีสิทธิ์ “ตั้งค่ายอดเงินตั้งต้น”</p>}
          </section>

          {/* ---- ค่าที่ใช้เดา ---- */}
          <section>
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-semibold text-slate-800 flex items-center gap-1.5"><Icon name="sparkles" size={16} />ค่าที่ใช้เดา (เมื่อข้อมูลจริงยังไม่ครบ)</h3>
              <InfoHint>ใช้เฉพาะกับเอกสารที่ยังไม่ได้ตั้งเครดิต — ถ้าตั้งเครดิตรายลูกค้า/รายร้านไว้แล้ว ระบบจะใช้ของจริงเสมอ · ค่านี้จำไว้เฉพาะเครื่องของคุณ</InfoHint>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 mt-2">
              <div>
                <label className="block text-xs text-slate-500 mb-1">ลูกค้าจ่ายภายในกี่วัน</label>
                <input type="number" min={0} value={prefs.customerDays}
                       onChange={(e) => onPrefsChange({ ...prefs, customerDays: Math.max(0, Number(e.target.value) || 0) })}
                       className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">เราจ่ายร้านค้าภายในกี่วัน</label>
                <input type="number" min={0} value={prefs.supplierDays}
                       onChange={(e) => onPrefsChange({ ...prefs, supplierDays: Math.max(0, Number(e.target.value) || 0) })}
                       className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">เรตเงินหยวน (บาท/หยวน)</label>
                <input type="number" min={0} step="0.001" value={prefs.rmbRate ?? ""}
                       placeholder={String(rmbRateInUse || "")}
                       onChange={(e) => onPrefsChange({ ...prefs, rmbRate: e.target.value === "" ? null : Number(e.target.value) })}
                       className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" />
                <p className="text-[11px] text-slate-400 mt-1">ตอนนี้ใช้ {rmbRateInUse} — {rmbRateSource}</p>
              </div>
            </div>
          </section>

          {/* ---- รายการที่กรอกเอง ---- */}
          <ManualItemsSection canManage={canManage} companies={companies} onChanged={onSaved} />

          {/* ---- ที่มาของเงินเข้า-ออก (ชุดเดียวทั้งกลุ่ม · components/cashflow/cash-sources-panel) ---- */}
          <div id="cash-sources" className="scroll-mt-4"><CashSourcesPanel canManage={canManage} query={prefs} onChanged={onSaved} /></div>
        </div>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove(deleteTarget)}
        title="เอาบัญชีนี้ออกจากการคำนวณ?"
        message={deleteTarget ? `“${deleteTarget.label}” (${THB(Number(deleteTarget.amount || 0))}) จะไม่ถูกนับเป็นเงินตั้งต้นอีก — ข้อมูลเก่ายังเก็บไว้ในประวัติ` : ""}
        confirmText="เอาออก"
        variant="danger"
      />
    </>
  );
}

/**
 * รายจ่าย/รายรับประจำที่ไม่มีเอกสารในระบบ — ค่าเช่า · ค่าน้ำไฟ · ภาษี · ประกันสังคม
 * ถ้าไม่ใส่ตรงนี้ ยอด "เงินออก" บนกระแสเงินสดจะต่ำกว่าความจริงทุกเดือน
 */
function ManualItemsSection({ canManage, companies, onChanged }: { canManage: boolean; companies: CompanyRef[]; onChanged: () => void }) {
  const [items, setItems] = useState<ManualItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<ManualItem | null>(null);
  const [editId, setEditId] = useState<string | null>(null);   // รายการที่กำลังแก้ (null = เพิ่มใหม่) — ใช้ฟอร์มเดียวกัน

  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<"in" | "out">("out");
  const [category, setCategory] = useState(MANUAL_CATEGORIES[0]);
  const [repeatKind, setRepeatKind] = useState<"once" | "monthly">("monthly");
  const [dayOfMonth, setDayOfMonth] = useState("1");
  const [onceDate, setOnceDate] = useState(todayISO());
  const [companyId, setCompanyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true); setErr(null);
    apiFetch("/api/cashflow/manual-items")
      .then((r) => r.json())
      .then((j) => { if (j?.error) setErr(j.error); else setItems((j.data ?? []) as ManualItem[]); })
      .catch(() => setErr("โหลดรายการประจำไม่สำเร็จ"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const resetForm = () => { setEditId(null); setLabel(""); setAmount(""); };   // บริษัทคงไว้ — กรอกหลายรายการของบริษัทเดียวกันติดกันได้เร็ว
  // แก้ไข = เอาค่าเดิมมาใส่ฟอร์มด้านล่าง แล้วบันทึกทับรายการเดิม (ค่าเช่าขึ้น ไม่ต้องลบแล้วเพิ่มใหม่)
  const startEdit = (i: ManualItem) => {
    setErr(null); setEditId(i.id);
    setLabel(i.label ?? ""); setAmount(String(Number(i.amount || 0)));
    setDirection(i.direction === "in" ? "in" : "out");
    setCategory(i.category && MANUAL_CATEGORIES.includes(i.category) ? i.category : MANUAL_CATEGORIES[0]);
    setRepeatKind(i.repeat_kind === "once" ? "once" : "monthly");
    setDayOfMonth(i.day_of_month != null ? String(i.day_of_month) : "1");
    setOnceDate(i.once_date || todayISO());
    setCompanyId(i.company_id ?? null);
  };

  const add = async () => {
    setSaving(true); setErr(null);
    try {
      const res = await apiFetch("/api/cashflow/manual-items", {
        method: editId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editId ? { id: editId } : {}),
          label, amount: Number(amount || 0), direction, category,
          repeat_kind: repeatKind,
          day_of_month: repeatKind === "monthly" ? Number(dayOfMonth) : null,
          once_date: repeatKind === "once" ? onceDate : null,
          company_id: companyId,
        }),
      });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      resetForm();
      load(); onChanged();
    } catch { setErr("บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  const remove = async (item: ManualItem) => {
    setErr(null);
    try {
      const res = await apiFetch(`/api/cashflow/manual-items?id=${item.id}`, { method: "DELETE" });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      setRemoveTarget(null);
      if (editId === item.id) resetForm();
      load(); onChanged();
    } catch { setErr("ลบไม่สำเร็จ"); }
  };

  const monthlyOut = items
    .filter((i) => i.repeat_kind === "monthly" && i.direction === "out")
    .reduce((s, i) => s + Number(i.amount || 0), 0);

  return (
    <section>
      <div className="flex items-center gap-2 mb-1">
        <h3 className="font-semibold text-slate-800 flex items-center gap-1.5"><Icon name="pin" size={16} />รายจ่าย/รายรับประจำ</h3>
        <InfoHint>ค่าใช้จ่ายที่ไม่มีใบเอกสารในระบบ เช่น ค่าเช่า ค่าน้ำไฟ ภาษี ประกันสังคม — ใส่ไว้แล้วจะไปโผล่บนเส้นเวลาและกระดานเงินสดให้ทุกเดือนเอง</InfoHint>
      </div>
      <p className="text-xs text-slate-500 mb-3">
        ถ้าไม่ใส่ ยอด “เงินออก” จะต่ำกว่าความจริงทุกเดือน
        {monthlyOut > 0 && <> · ตอนนี้รายจ่ายประจำรวม <b className="text-slate-700">{THB(monthlyOut)}/เดือน</b></>}
      </p>

      {err && <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-600 mb-2">{err}</div>}
      {loading && <LoadingState label="กำลังโหลด…" boxClassName="text-sm text-slate-400 py-2" />}

      {!loading && items.length === 0 && (
        <p className="text-sm text-slate-400 border border-dashed border-slate-200 rounded-lg py-4 text-center">
          ยังไม่มีรายการประจำ — เพิ่มด้านล่างได้เลย
        </p>
      )}

      {items.length > 0 && (
        <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
          {items.map((i) => (
            <div key={i.id} className={`flex items-center gap-2 px-3 py-2 text-sm ${editId === i.id ? "bg-blue-50/60" : ""}`}>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ${
                i.direction === "in" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>
                {i.direction === "in" ? "เข้า" : "ออก"}
              </span>
              {companies.length > 0 && <CompanyTag companies={companies} companyId={i.company_id} className="shrink-0" />}
              <span className="flex-1 min-w-0 truncate text-slate-700">
                {i.label}
                {i.category && <span className="ml-1.5 text-[11px] text-slate-400">{i.category}</span>}
              </span>
              <span className="text-[11px] text-slate-500 whitespace-nowrap">
                {manualScheduleLabel(i.repeat_kind, i.day_of_month, i.once_date)}
              </span>
              <span className={`tabular-nums font-medium whitespace-nowrap ${
                i.direction === "in" ? "text-emerald-600" : "text-rose-600"}`}>
                {THB(Number(i.amount || 0))}
              </span>
              {canManage && (
                <button onClick={() => startEdit(i)}
                        className="h-7 w-7 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded shrink-0" title="แก้ไข (ชื่อ / จำนวนเงิน / รอบ)">
                  <Icon name="pencil" size={14} className="mx-auto" />
                </button>
              )}
              {canManage && (
                <button onClick={() => setRemoveTarget(i)}
                        className="h-7 w-7 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded shrink-0" title="เอาออก">
                  <Icon name="trash" size={14} className="mx-auto" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {canManage && (
        <div className={`mt-3 grid sm:grid-cols-2 gap-2 items-end ${editId ? "p-3 rounded-lg border border-blue-200 bg-blue-50/40" : ""}`}>
          {editId && <div className="sm:col-span-2 text-xs font-medium text-blue-700">กำลังแก้รายการเดิม — แก้แล้วกด “บันทึกการแก้ไข”</div>}
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-500 mb-1">ชื่อรายการ</label>
            <input value={label} onChange={(e) => setLabel(e.target.value)}
                   placeholder="เช่น ค่าเช่าโรงงาน"
                   className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg outline-none focus:border-blue-400" />
          </div>
          {companies.length > 0 && (
            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-500 mb-1">เป็นของบริษัท</label>
              <CompanySelect companies={companies} value={companyId} onChange={setCompanyId} className="w-full" />
            </div>
          )}
          <div>
            <label className="block text-xs text-slate-500 mb-1">หมวด</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)}
                    className="w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white">
              {MANUAL_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">เข้าหรือออก</label>
            <select value={direction} onChange={(e) => setDirection(e.target.value as "in" | "out")}
                    className="w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white">
              <option value="out">เงินออก (จ่าย)</option>
              <option value="in">เงินเข้า (รับ)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">จำนวนเงิน</label>
            <MoneyInput value={amount} onChange={setAmount}
                        className="w-full h-9 px-2.5 text-sm text-right border border-slate-200 rounded-lg" />
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-xs text-slate-500 mb-1">รอบ</label>
              <select value={repeatKind} onChange={(e) => setRepeatKind(e.target.value as "once" | "monthly")}
                      className="w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white">
                <option value="monthly">ทุกเดือน</option>
                <option value="once">ครั้งเดียว</option>
              </select>
            </div>
            <div className="flex-1">
              <label className="block text-xs text-slate-500 mb-1">{repeatKind === "monthly" ? "วันที่ของเดือน" : "วันที่"}</label>
              {repeatKind === "monthly" ? (
                <select value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value)}
                        className="w-full h-9 px-2 text-sm border border-slate-200 rounded-lg bg-white">
                  <option value="0">สิ้นเดือน</option>
                  {Array.from({ length: 31 }, (_, n) => String(n + 1)).map((d) => (
                    <option key={d} value={d}>วันที่ {d}</option>
                  ))}
                </select>
              ) : (
                <DateInput value={onceDate} onChange={setOnceDate} />
              )}
            </div>
          </div>
          <div className="sm:col-span-2 flex items-center gap-2">
            <button onClick={add} disabled={saving || !label.trim() || Number(amount || 0) <= 0}
                    className="h-9 px-4 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? "กำลังบันทึก…" : editId ? "✓ บันทึกการแก้ไข" : "+ เพิ่มรายการประจำ"}
            </button>
            {editId && (
              <button onClick={resetForm} disabled={saving}
                      className="h-9 px-4 text-sm text-slate-700 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 disabled:opacity-50">
                ยกเลิกการแก้
              </button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => removeTarget && remove(removeTarget)}
        title="เอารายการนี้ออก?"
        message={removeTarget
          ? `“${removeTarget.label}” (${THB(Number(removeTarget.amount || 0))}) จะไม่ถูกนับในกระแสเงินสดอีก — ข้อมูลเก่ายังเก็บไว้ในประวัติ`
          : ""}
        confirmText="เอาออก"
        variant="danger"
      />
    </section>
  );
}
