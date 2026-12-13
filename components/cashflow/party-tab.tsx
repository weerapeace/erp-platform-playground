"use client";

/**
 * แท็บ "ต้องจ่าย" / "ต้องรับ" ของหน้ากระแสเงินสด (/cashflow) — รวมรายการเป็น 1 แถวต่อคู่ค้า (ร้าน · ลูกค้า · เจ้าหนี้)
 * ใช้ตารางกลาง DataTable: ติ๊กหลายแถว · กดแถว = เปิดลิ้นชักเจ้าหนี้ (Drawer กลาง · 540/860px · สเปกการเงินข้อ 1.4)
 * หน้าแถว = ไอคอนเส้นตามประเภท · ปุ่มเฟือง = ตั้งสี/ไอคอน/แบบแสดงผลต่อประเภท (ต่อผู้ใช้ · /api/cashflow/type-style · สเปกข้อ 1.3)
 * ทุกปุ่มเรียก API เดิม (ไม่มีตาราง/กติกาใหม่):
 *   เลื่อนวัน   → POST  /api/cashflow/plan            (cashflow.manage · เฉพาะชนิดใน MOVABLE_SOURCES · audit ในตัว)
 *   ตั้งเครดิต  → PATCH /api/cashflow/credit-terms    (cashflow.manage · audit ในตัว)
 *   จ่ายแล้ว   → POST  /api/purchasing/mark-paid     (เฉพาะ PO · products.edit · audit ในตัว) + สลิป = ไฟล์แนบกลาง (uploadRecordFile → copyRecordFile)
 *   จัดรอบจ่าย → planPayRun (lib/cashflow) → นัดจ่าย (/api/cashflow/plan) หรือ จ่ายแล้วตอนนี้ (ป๊อปจ่ายแล้ว)
 *   รับเงินแล้ว → POST  /api/receipts                 (ใบรับชำระ 1 ใบต่อลูกค้า · receipts.create · ยอดค้างคิดใหม่จากใบรับชำระ · audit ในตัว)
 * ของใน PO (รูป · จำนวน · ราคา) โหลดตอนเปิดลิ้นชัก ทีเดียวทั้งร้าน: GET /api/cashflow/po-lines (ของกลาง lib/po-lines-server)
 * หนี้ (เงินกู้ / OD / บัตร) — ปุ่มในรายการรายใบยังเปิด MasterRecordDrawer ของทะเบียนหนี้เหมือนเดิม
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { ERPModal, ConfirmDialog, Drawer, DrawerFooterBar, DrawerSection } from "@/components/modal";
import { DrawerRelated360, related360Count, type Related360Group } from "@/components/modal/drawer-related-360";
import { DateInput } from "@/components/date-input";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { uploadRecordFile, copyRecordFile } from "@/components/record-files/upload";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { SlipPicker } from "@/components/cashflow/slip-picker";
import { CardPayModal, CardStatementModal } from "@/components/cashflow/card-actions";
import { PayrollPaidModal, payrollPayable } from "@/components/cashflow/payroll-actions";
import { RECORD_FILES_MAX } from "@/lib/record-files";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date";
import { formatAmount, normalizeCurrency } from "@/lib/money";
import { PurchaseCreditTermInput } from "@/components/purchase-credit-term-input";
import { CASHFLOW_CERTAINTY, THB, addDaysISO, daysBetween, planPayRun, staleReason, type CashflowDetail, type CashflowEvent } from "@/lib/cashflow";
import {
  TYPE_STYLE_COLORS, TYPE_STYLE_ICONS, TYPE_STYLE_MODES, cleanTypeStyleMap, resolveTypeStyle,
  type TypeStyle, type TypeStyleMap, type TypeStyleMode,
} from "@/lib/cashflow-type-style";
import { hexAlpha } from "@/lib/card-prefs";
import type { PoDetailLine } from "@/lib/po-lines-server";
import type { CashflowPoLines } from "@/app/api/cashflow/po-lines/route";

const MasterRecordDrawer = dynamic(() => import("@/components/master-crud").then((m) => m.MasterRecordDrawer), { ssr: false });
/** ทะเบียนหนี้ (บัตร · เงินกู้ · OD) ใช้สิทธิ์ชุด loan_contracts — ตัวเดียวกับแท็บหนี้ & วงเงิน */
const DEBT_PERMS = { view: "loan_contracts.view", create: "loan_contracts.create", edit: "loan_contracts.edit" } as const;
type DrawerTarget = { module: string; id: string } | null;

type Side = "out" | "in";
type Cat = "shop" | "china" | "loan" | "od" | "card" | "payroll" | "manual" | "subscription" | "customer";

const CAT: Record<Cat, { label: string; page: string }> = {
  shop:         { label: "ร้านค้า (PO)",    page: "/purchasing/po-list" },
  china:        { label: "บิลจีน",          page: "/app/china-pay" },
  loan:         { label: "งวดเงินกู้",       page: "/loan-installments" },
  od:           { label: "ดอกเบี้ย OD",      page: "/od-facilities" },
  card:         { label: "บัตร / หนี้อื่น",   page: "/debt-cards" },
  payroll:      { label: "เงินเดือน",        page: "/payroll/payments" },
  manual:       { label: "รายการประจำ",      page: "/cashflow" },
  // ค่าสมัครแอป — เดิมตกไปเป็น "ลูกค้า" (บั๊ก) · ลิงก์ไปแอป App Subscription
  subscription: { label: "Subscription",    page: "/subscriptions" },
  customer:     { label: "ลูกค้า",           page: "/sales-orders" },
};
const catOf = (e: CashflowEvent): Cat =>
  e.source === "purchase_order" ? "shop" : e.source === "china" ? "china" : e.source === "loan" ? "loan"
    : e.source === "od_interest" ? "od" : e.source === "card" ? "card" : e.source === "payroll" ? "payroll"
      : e.source === "manual" ? "manual" : e.source === "subscription" ? "subscription" : "customer";
/** ชนิดที่ตั้งเครดิตได้ (มีคู่ค้าใน partners_v2) */
const CREDIT_CATS = new Set<Cat>(["shop", "china", "customer"]);
/** ลำดับประเภทในป๊อปตั้งสี */
const CAT_ORDER: Cat[] = ["payroll", "shop", "loan", "card", "china", "od", "subscription", "manual", "customer"];

type Group = {
  id: string; cat: Cat; party: string; partyId: string | null;
  events: CashflowEvent[]; count: number; total: number;
  /** วันใกล้สุดที่ยังไม่ถึง (null = เลยกำหนดหมดแล้ว) */
  next: string | null;
  overdue: number; overdueDays: number; guessed: number;
};

/** ช่วงอายุ (นับจากวันที่ควรจ่าย/ควรได้รับ เทียบวันนี้) — ฝั่งต้องรับ (ฝั่งต้องจ่ายดูที่สไลด์ "ค้างจ่ายตามอายุ" ด้านบน) */
const AGING = [
  { key: "due", label: "ยังไม่ถึงกำหนด", color: "#10b981", test: (d: number) => d <= 0 },
  { key: "a", label: "เลย 1–30 วัน", color: "#f59e0b", test: (d: number) => d >= 1 && d <= 30 },
  { key: "b", label: "31–60 วัน", color: "#f97316", test: (d: number) => d >= 31 && d <= 60 },
  { key: "c", label: "61–90 วัน", color: "#ef4444", test: (d: number) => d >= 61 && d <= 90 },
  { key: "d", label: "เกิน 90 วัน", color: "#b91c1c", test: (d: number) => d > 90 },
];

type Modal = { kind: "date" | "credit" | "pay" | "recv"; events: CashflowEvent[]; groups: Group[] } | null;

/** สี/ไอคอนต่อประเภทของฉัน (ต่อผู้ใช้) */
function useTypeStyles() {
  const [styles, setStyles] = useState<TypeStyleMap>({});
  useEffect(() => {
    apiFetch("/api/cashflow/type-style").then((r) => r.json())
      .then((j) => { if (j?.data?.styles) setStyles(cleanTypeStyleMap(j.data.styles)); })
      .catch(() => { /* ใช้ค่าเริ่มต้น */ });
  }, []);
  const save = useCallback(async (next: TypeStyleMap): Promise<string | null> => {
    try {
      const res = await apiFetch("/api/cashflow/type-style", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ styles: next }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || j?.error) return j?.error || "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง";
      setStyles(cleanTypeStyleMap(j.data?.styles ?? next));
      return null;
    } catch { return "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"; }
  }, []);
  return { styles, save };
}

/** ป้ายประเภทตามแบบแสดงผล (ป้ายอ่อน / ป้ายเต็ม / พื้นทั้งแถว = ป้ายอ่อน + พื้นแถว) */
function TypeChip({ cat, st }: { cat: Cat; st: TypeStyle }) {
  const solid = st.mode === "solid";
  return (
    <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap"
      style={solid ? { background: st.color, color: "#fff" } : { color: st.color, background: hexAlpha(st.color, 0.12) }}>
      {CAT[cat].label}
    </span>
  );
}

export function CashflowPartyTab({
  side, events, today, canManage, canPayPo, canReceipt = false, canDebtEdit = false, canPayrollPay = false, canLoanReconcile = false, cashNow = null, buffer = 0, rmbRate = 0, onOpenSettings, onChanged,
}: {
  side: Side;
  /** รายการฝั่งนี้ทั้งหมด (รวมของค้างจากก่อนวันนี้) — กรองบริษัท/แหล่งมาแล้ว */
  events: CashflowEvent[];
  today: string;
  canManage: boolean;
  canPayPo: boolean;
  /** ออกใบรับชำระได้ (receipts.create) — ใช้ฝั่งต้องรับ */
  canReceipt?: boolean;
  /** แก้ทะเบียนหนี้ได้ (loan_contracts.edit) — บัตร: จ่ายแล้ว / ใบแจ้งยอดใหม่ / แก้ข้อมูล */
  canDebtEdit?: boolean;
  /** บันทึกเงินเดือนจ่ายแล้วได้ (app.payroll + employees.edit — ด่านเดียวกับ API เงินเดือน) */
  canPayrollPay?: boolean;
  /** ตัดยอดจ่ายเงินกู้เข้างวดได้ (loan_payments.create — ด่านเดียวกับ /api/cashflow/loan-reallocate) */
  canLoanReconcile?: boolean;
  /** ไปแท็บตั้งค่า (แก้ยอด/วันของรายการประจำ) */
  onOpenSettings?: () => void;
  /** เงินในบัญชีตอนนี้ (null = ยังไม่กรอก) + เงินกันขั้นต่ำ — ใช้คิดงบแนะนำของ "จัดรอบจ่าย" */
  cashNow?: number | null;
  buffer?: number;
  /** เรทหยวน→บาทที่หน้านี้ใช้อยู่ (ตัวเดียวกับ "ยอดจริง ¥… × เรต …" ของ PO) — ใช้โชว์ ≈฿ ของแต่ละบรรทัดสินค้า */
  rmbRate?: number;
  onChanged: () => void;
}) {
  const router = useRouter();
  const { can } = useAuth();
  const [cat, setCat] = useState<Cat | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);      // ลิ้นชักเจ้าหนี้ที่เปิดอยู่
  const [modal, setModal] = useState<Modal>(null);
  const [runOpen, setRunOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  const [cardModal, setCardModal] = useState<{ kind: "pay" | "stmt"; e: CashflowEvent } | null>(null);
  const [drawer, setDrawer] = useState<DrawerTarget>(null);
  const [payrollModal, setPayrollModal] = useState<CashflowEvent[] | null>(null);
  const [reconciling, setReconciling] = useState<string | null>(null);   // id สัญญาที่กำลังตัดยอด
  const [marking, setMarking] = useState<string | null>(null);           // id รายการประจำที่กำลังติ๊ก
  const toast = useToast();
  const typeStyles = useTypeStyles();
  const styleOf = useCallback((c: Cat) => resolveTypeStyle(typeStyles.styles, c), [typeStyles.styles]);
  /** รายการประจำ: จ่ายแล้ว/รับแล้ว/ข้ามงวดนี้ (หรือย้อนกลับ) — POST /api/cashflow/manual-done (เก็บใน china_app_settings ไม่มีตารางใหม่) */
  const markManual = async (e: CashflowEvent, action: "paid" | "skipped" | "undo"): Promise<boolean> => {
    const itemId = String(e.raw?.itemId ?? ""); const period = String(e.raw?.period ?? "");
    setMarking(e.id);
    try {
      const res = await apiFetch("/api/cashflow/manual-done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId, period, action }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || j?.error) { toast.error(j?.error || "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); return false; }
      return true;
    } catch { toast.error("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); return false; }
    finally { setMarking(null); }
  };
  const doneManual = async (e: CashflowEvent, action: "paid" | "skipped") => {
    if (!(await markManual(e, action))) return;
    const what = action === "skipped" ? "ข้ามงวดนี้แล้ว" : e.direction === "in" ? "บันทึกรับแล้ว" : "บันทึกจ่ายแล้ว";
    toast.action(`${e.party} ${formatDate(e.date)} — ${what}`, "ย้อนกลับ", async () => { if (await markManual(e, "undo")) onChanged(); });
    onChanged();
  };
  /** ตัดยอดจ่ายเงินกู้เข้างวดของสัญญานี้ (RPC loan_contract_reallocate — ล้างแล้วสร้างใหม่ กดซ้ำได้ ผลเท่าเดิม) */
  const reconcileLoan = async (contractId: string, code: string) => {
    setReconciling(contractId);
    try {
      const res = await apiFetch("/api/cashflow/loan-reallocate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contract_id: contractId }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || j?.error) { toast.error(j?.error || "ตัดยอดไม่สำเร็จ ลองใหม่อีกครั้ง"); return; }
      const d = j.data as { done: number; skipped: number; results: { ok: boolean; message?: string; installmentsPaid?: number }[] };
      if (d.done > 0) { toast.success(`ตัดยอด ${code} แล้ว · ตอนนี้จ่ายครบ ${d.results[0]?.installmentsPaid ?? 0} งวด`); onChanged(); }
      else if (d.skipped > 0) toast.warning(`${code} ตัดยอดไม่ได้ — สัญญานี้ยังไม่มีตารางผ่อนที่ใช้งานอยู่`);
      else toast.info(`${code} ไม่มียอดจ่ายค้างให้ตัด — ถ้าจ่ายงวดนี้ไปแล้ว กด "บันทึกจ่าย / ตารางผ่อน" แล้วบันทึกการจ่ายที่สัญญา`);
    } catch { toast.error("ตัดยอดไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setReconciling(null); }
  };
  const { poLines, ensurePoLines } = usePoLines();

  const groups = useMemo<Group[]>(() => {
    const map = new Map<string, Group>();
    for (const e of events) {
      const c = catOf(e);
      const key = `${c}|${e.partyId ?? e.party}`;
      const g = map.get(key) ?? { id: key, cat: c, party: e.party || "(ไม่ระบุ)", partyId: e.partyId ?? null, events: [], count: 0, total: 0, next: null, overdue: 0, overdueDays: 0, guessed: 0 };
      g.events.push(e); g.count += 1; g.total += e.amount;
      const late = daysBetween(e.date, today);
      if (late > 0) { g.overdue += e.amount; g.overdueDays = Math.max(g.overdueDays, late); }
      else if (!g.next || e.date < g.next) g.next = e.date;
      if (!e.dateConfident) g.guessed += 1;
      map.set(key, g);
    }
    for (const g of map.values()) g.events.sort((a, b) => a.date.localeCompare(b.date));
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [events, today]);

  const cats = useMemo(() => {
    const t = new Map<Cat, number>();
    for (const g of groups) t.set(g.cat, (t.get(g.cat) ?? 0) + g.total);
    return [...t.entries()].sort((a, b) => b[1] - a[1]);
  }, [groups]);
  const shown = cat === "all" ? groups : groups.filter((g) => g.cat === cat);
  const shownTotal = shown.reduce((s, g) => s + g.total, 0);
  const openGroup = openId ? groups.find((g) => g.id === openId) ?? null : null;

  const aging = useMemo(() => AGING.map((a) => {
    const list = shown.flatMap((g) => g.events).filter((e) => a.test(daysBetween(e.date, today)));
    return { ...a, amount: list.reduce((s, e) => s + e.amount, 0), count: list.length };
  }), [shown, today]);

  const movable = (list: CashflowEvent[]) => list.filter((e) => e.movable && e.docId);
  const payable = (list: CashflowEvent[]) => list.filter((e) => e.source === "purchase_order" && e.docId);
  const partyWord = side === "out" ? "ร้าน" : "ลูกค้า";

  const columns = useMemo<ColumnDef<Group>[]>(() => [
    {
      id: "party", accessorKey: "party", header: side === "out" ? "จ่ายให้ใคร" : "รับจากใคร", size: 280,
      cell: ({ row }) => {
        const g = row.original; const st = styleOf(g.cat);
        return (
          <div className="flex items-center gap-2 min-w-0">
            <span style={{ color: st.color }} className="shrink-0 inline-flex"><Icon name={st.icon} size={17} /></span>
            <span className="font-medium text-slate-800 truncate" title={g.party}>{g.party}</span>
          </div>
        );
      },
    },
    { id: "type", header: "ประเภท", size: 120, accessorFn: (g) => CAT[g.cat].label, cell: ({ row }) => <TypeChip cat={row.original.cat} st={styleOf(row.original.cat)} /> },
    { id: "count", accessorKey: "count", header: "ใบ", size: 60, cell: ({ row }) => <span className="tabular-nums text-slate-600">{row.original.count}</span> },
    {
      id: "total", accessorKey: "total", header: side === "out" ? "ยอดต้องจ่าย" : "ยอดต้องรับ", size: 120,
      cell: ({ row }) => <span className="tabular-nums font-semibold text-slate-900">{THB(row.original.total)}</span>,
    },
    {
      id: "next", accessorKey: "next", header: "ครบถัดไป", size: 110,
      cell: ({ row }) => row.original.next
        ? <span className="text-slate-600 tabular-nums" title={row.original.guessed ? `ระบบเดาวันให้ ${row.original.guessed} ใบ (ยังไม่ได้ตั้งเครดิต)` : undefined}>{formatDate(row.original.next)}{row.original.guessed > 0 && " ~"}</span>
        : <span className="text-slate-300">—</span>,
    },
    {
      id: "overdue", accessorKey: "overdue", header: "เลยกำหนดแล้ว", size: 120,
      // 2 บรรทัด: ยอด / นานสุด X วัน (สเปกการเงินข้อ 1.3)
      cell: ({ row }) => row.original.overdue > 0
        ? <span className="block text-right leading-tight"><span className="block tabular-nums font-semibold text-rose-600">{THB(row.original.overdue)}</span><span className="block text-[11px] text-slate-400">นานสุด {row.original.overdueDays} วัน</span></span>
        : <span className="block text-right text-slate-300 text-xs">ไม่มี</span>,
    },
  ], [side, styleOf]);

  // ปุ่มต่อแถวอยู่ในเมนู "อื่น ๆ" (หน้าตาตามดีไซน์ — ปุ่มจัดการหลักอยู่ในลิ้นชักเจ้าหนี้)
  const rowActions = useMemo<RowAction<Group>[]>(() => ([
    { id: "pay", label: "จ่ายแล้วทั้งร้าน", description: "บันทึกว่าจ่าย PO ทุกใบของร้านนี้แล้ว (แนบสลิปได้)",
      icon: <Icon value="i:circle-check" size={14} />, variant: "success", defaultPlacement: "menu",
      show: (g) => side === "out" && canPayPo && payable(g.events).length > 0,
      onClick: (g) => setModal({ kind: "pay", events: payable(g.events), groups: [g] }) },
    { id: "recv", label: "รับเงินแล้ว", description: "ออกใบรับชำระให้ทุกใบของลูกค้ารายนี้",
      icon: <Icon value="i:cash" size={14} />, variant: "success", defaultPlacement: "menu",
      show: (g) => side === "in" && canReceipt && receivable(g.events).length > 0,
      onClick: (g) => setModal({ kind: "recv", events: receivable(g.events), groups: [g] }) },
    { id: "move", label: "เลื่อนวัน", description: "เลื่อนวันครบกำหนดของทุกใบในแถวนี้",
      icon: <Icon value="i:calendar-event" size={14} />, defaultPlacement: "menu",
      show: (g) => canManage && movable(g.events).length > 0,
      onClick: (g) => setModal({ kind: "date", events: movable(g.events), groups: [g] }) },
    { id: "credit", label: `ตั้งเครดิต${partyWord}`, icon: <Icon value="i:credit-card" size={14} />, defaultPlacement: "menu",
      show: (g) => canManage && !!g.partyId && CREDIT_CATS.has(g.cat),
      onClick: (g) => setModal({ kind: "credit", events: [], groups: [g] }) },
    { id: "payroll-paid", label: "บันทึกเงินเดือนจ่ายแล้ว", icon: <Icon value="i:circle-check" size={14} />, variant: "success", defaultPlacement: "menu",
      show: (g) => side === "out" && canPayrollPay && payrollPayable(g.events).length > 0,
      onClick: (g) => setPayrollModal(payrollPayable(g.events)) },
    { id: "page", label: "ไปหน้าเอกสาร", icon: <Icon value="i:external-link" size={14} />, defaultPlacement: "menu",
      onClick: (g) => router.push(g.events.length === 1 && g.events[0].href ? g.events[0].href : CAT[g.cat].page) },
  ] as RowAction<Group>[]).filter((a) => (side === "out" ? a.id !== "recv" : a.id !== "pay")), [side, canManage, canPayPo, canReceipt, canPayrollPay, partyWord, router]);

  const bulkActions = useMemo<BulkAction<Group>[]>(() => [
    ...(side === "out" && canPayPo ? [{ label: "จ่ายแล้ว + แนบสลิป (เฉพาะ PO)", keepSelection: true, onClick: (rows: Group[]) => setModal({ kind: "pay", events: payable(rows.flatMap((g) => g.events)), groups: rows }) }] : []),
    ...(side === "out" && canPayrollPay ? [{ label: "เงินเดือนจ่ายแล้ว (เลือกรอบได้)", keepSelection: true, onClick: (rows: Group[]) => setPayrollModal(payrollPayable(rows.flatMap((g) => g.events))) }] : []),
    ...(side === "in" && canReceipt ? [{ label: "รับเงินแล้ว (ออกใบรับชำระ)", keepSelection: true, onClick: (rows: Group[]) => setModal({ kind: "recv", events: receivable(rows.flatMap((g) => g.events)), groups: rows }) }] : []),
    ...(canManage ? [
      { label: "เลื่อนวัน", keepSelection: true, onClick: (rows: Group[]) => setModal({ kind: "date", events: movable(rows.flatMap((g) => g.events)), groups: rows }) },
      { label: `ตั้งเครดิต${partyWord}`, keepSelection: true, onClick: (rows: Group[]) => setModal({ kind: "credit", events: [], groups: rows.filter((g) => g.partyId && CREDIT_CATS.has(g.cat)) }) },
    ] : []),
  ], [side, canManage, canPayPo, canReceipt, canPayrollPay, partyWord]);

  const agingTotal = aging.reduce((s, a) => s + a.amount, 0);

  /** Export ผ่านตัวกลาง lib/export (มีบันทึกประวัติการ export ในตัว) — ตามประเภทที่เลือกอยู่ */
  const [exporting, setExporting] = useState(false);
  const exportRows = async () => {
    if (!shown.length) { toast.info("ไม่มีรายการให้ Export"); return; }
    setExporting(true);
    try {
      const { exportTable } = await import("@/lib/export");
      await exportTable({
        format: "excel", filename: side === "out" ? "cashflow-payables" : "cashflow-receivables",
        rows: shown.map((g) => ({ party: g.party, type: CAT[g.cat].label, count: g.count, total: Math.round(g.total * 100) / 100, next: g.next ?? "", overdue: Math.round(g.overdue * 100) / 100, overdueDays: g.overdue > 0 ? g.overdueDays : "" })),
        columns: [
          { key: "party", header: side === "out" ? "จ่ายให้ใคร" : "รับจากใคร" }, { key: "type", header: "ประเภท" }, { key: "count", header: "ใบ" },
          { key: "total", header: side === "out" ? "ยอดต้องจ่าย" : "ยอดต้องรับ" }, { key: "next", header: "ครบถัดไป" },
          { key: "overdue", header: "เลยกำหนดแล้ว" }, { key: "overdueDays", header: "นานสุด (วัน)" },
        ],
        can: (p: string) => can(p as Parameters<typeof can>[0]), context: { entityType: "cashflow", mode: "filtered_all", totalRows: shown.length, filterDesc: cat === "all" ? undefined : `ประเภท: ${CAT[cat].label}` },
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Export ไม่สำเร็จ"); }
    finally { setExporting(false); }
  };

  const hdrBtn = "min-h-[36px] px-3 text-sm font-medium rounded-lg border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5";

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 space-y-3">
      {/* หัวตาราง: ชื่อ + ยอด · จัดรอบจ่ายตามงบ · Export · เฟือง (ดีไซน์หน้ากระแสเงินสด) */}
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-lg font-bold text-slate-900">{side === "out" ? "ต้องจ่าย" : "ต้องรับ"} · <span className="tabular-nums">{THB(shownTotal)}</span></h2>
        <span className="text-xs text-slate-500">· 1 แถว = 1 {side === "out" ? "ร้าน / เจ้าหนี้" : "ลูกค้า"}</span>
        <span className="ml-auto" />
        {side === "out" && canManage && (
          <Link href="/cashflow/payconfirm" className={hdrBtn}><Icon value="i:receipt" size={15} />ยืนยันจากสลิป</Link>
        )}
        {side === "out" && (canPayPo || canManage) && (
          <button type="button" onClick={() => setRunOpen(true)} className={hdrBtn}>จัดรอบจ่ายตามงบ</button>
        )}
        <button type="button" onClick={exportRows} disabled={exporting} className={`${hdrBtn} disabled:opacity-50`}>{exporting ? "กำลัง Export…" : "Export"}</button>
        <button type="button" onClick={() => setStyleOpen(true)} title="ตั้งสี / ไอคอน / แบบแสดงผลต่อประเภท (ของฉัน)" aria-label="ตั้งสีและไอคอนต่อประเภท"
          className={`${hdrBtn} w-10 justify-center px-0`}><Icon name="settings" size={17} /></button>
      </div>

      {/* ชนิด */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <button type="button" onClick={() => setCat("all")}
          className={`min-h-[36px] px-3.5 text-sm rounded-lg border ${cat === "all" ? "bg-slate-900 text-white border-slate-900 font-semibold" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"}`}>
          ทั้งหมด <span className="tabular-nums ml-1">{THB(groups.reduce((s, g) => s + g.total, 0))}</span>
        </button>
        {cats.map(([c, t]) => (
          <button key={c} type="button" onClick={() => setCat(c)}
            className={`min-h-[36px] px-3.5 text-sm rounded-lg border ${cat === c ? "bg-slate-900 text-white border-slate-900 font-semibold" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"}`}>
            {CAT[c].label} <span className={`tabular-nums ml-1 ${cat === c ? "" : "text-slate-500"}`}>{THB(t)}</span>
          </button>
        ))}
      </div>

      {/* อายุลูกหนี้ (ฝั่งต้องรับ) */}
      {side === "in" && agingTotal > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="text-xs text-slate-500 mb-1.5">อายุลูกหนี้ (นับจากวันที่ควรได้รับเงิน)</div>
          <div className="flex h-3 rounded-full overflow-hidden bg-slate-100">
            {aging.filter((a) => a.amount > 0).map((a) => <div key={a.key} style={{ width: `${(a.amount / agingTotal) * 100}%`, background: a.color }} title={`${a.label} ${THB(a.amount)}`} />)}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-2">
            {aging.map((a) => (
              <div key={a.key} className="text-xs">
                <div className="flex items-center gap-1 text-slate-500"><span className="inline-block w-2 h-2 rounded-sm" style={{ background: a.color }} />{a.label}</div>
                <div className="tabular-nums font-semibold text-slate-800">{THB(a.amount)} <span className="font-normal text-slate-400">· {a.count}</span></div>
              </div>
            ))}
          </div>
        </div>
      )}

      <DataTable<Group>
        tableId={`cashflow-${side}-groups`}
        data={shown}
        columns={columns}
        emptyMessage={side === "out" ? "ไม่มีรายการที่ต้องจ่ายในช่วงนี้" : "ไม่มีรายการที่ต้องรับในช่วงนี้"}
        searchPlaceholder={`ค้นหาชื่อ${partyWord}…`}
        searchableKeys={["party"]}
        selectable={bulkActions.length > 0}
        bulkActions={bulkActions}
        bulkUnit={partyWord}
        rowActions={rowActions}
        rowMenuLabel="อื่น ๆ"
        onRowClick={(g) => setOpenId(g.id)}
        rowStyle={(g) => { const st = styleOf(g.cat); return st.mode === "row" ? { backgroundColor: hexAlpha(st.color, 0.07) } : undefined; }}
        pageSize={25}
        exportFilename={side === "out" ? "cashflow-payables" : "cashflow-receivables"}
      />
      {side === "in" && (
        <p className="text-xs text-slate-500">
          ใบขายเก่าที่จริงเก็บเงินแล้ว แต่ยังค้างอยู่ในนี้ = ยังไม่ได้ออกใบรับชำระ → ติ๊กหลายลูกค้าแล้วกด “รับเงินแล้ว” ระบบออกใบรับชำระให้ทีเดียว
          (รับบางส่วน / มีค่าธรรมเนียม → ทำที่ <Link href="/receipts" className="text-blue-600 underline">หน้ารับชำระ</Link>)
        </p>
      )}

      {openGroup && (
        <CreditorDrawer group={openGroup} list={shown} side={side} today={today} styleOf={styleOf}
          onNavigate={setOpenId} onClose={() => setOpenId(null)}
          canManage={canManage} canPayPo={canPayPo} canReceipt={canReceipt} canDebtEdit={canDebtEdit} canPayrollPay={canPayrollPay}
          canLoanReconcile={canLoanReconcile} reconciling={reconciling} onReconcile={reconcileLoan}
          poLines={poLines} ensurePoLines={ensurePoLines} rmbRate={rmbRate}
          onCard={(kind, e) => setCardModal({ kind, e })} onDrawer={setDrawer}
          onPayroll={(list) => setPayrollModal(list)}
          marking={marking} onManual={doneManual} onOpenSettings={onOpenSettings}
          onModal={setModal}
          onGoPage={(href) => router.push(href)} />
      )}

      <TypeStyleModal open={styleOpen} onClose={() => setStyleOpen(false)} styles={typeStyles.styles} onSave={typeStyles.save}
        cats={CAT_ORDER.filter((c) => c !== "customer" || side === "in").filter((c) => cats.some(([k]) => k === c) || ["payroll", "shop", "loan", "card", "china"].includes(c))} />

      <DateModal modal={modal?.kind === "date" ? modal : null} today={today} onClose={() => setModal(null)} onDone={() => { setModal(null); onChanged(); }} />
      <CreditModal modal={modal?.kind === "credit" ? modal : null} side={side} onClose={() => setModal(null)} onDone={() => { setModal(null); onChanged(); }} />
      <PayModal modal={modal?.kind === "pay" ? modal : null} today={today} onClose={() => setModal(null)} onDone={() => { setModal(null); onChanged(); }} />
      <PayRunModal open={runOpen} events={events} today={today} cashNow={cashNow} buffer={buffer} canManage={canManage} canPayPo={canPayPo}
        onClose={() => setRunOpen(false)} onDone={() => { setRunOpen(false); onChanged(); }}
        onPayNow={(picked) => { setRunOpen(false); setModal({ kind: "pay", events: picked, groups: groups.filter((g) => g.events.some((e) => picked.includes(e))) }); }} />
      <ReceiveModal modal={modal?.kind === "recv" ? modal : null} today={today} onClose={() => setModal(null)} onDone={() => { setModal(null); onChanged(); }} />
      <PayrollPaidModal events={payrollModal} onClose={() => setPayrollModal(null)} onDone={() => { setPayrollModal(null); onChanged(); }} />
      <CardPayModal event={cardModal?.kind === "pay" ? cardModal.e : null} today={today} onClose={() => setCardModal(null)} onDone={() => { setCardModal(null); onChanged(); }} />
      <CardStatementModal event={cardModal?.kind === "stmt" ? cardModal.e : null} today={today} onClose={() => setCardModal(null)} onDone={() => { setCardModal(null); onChanged(); }} />
      {drawer && (
        <MasterRecordDrawer moduleKey={drawer.module} recordId={drawer.id} onClose={() => setDrawer(null)} onChanged={onChanged} permissions={DEBT_PERMS} />
      )}
    </div>
  );
}

// ============================================================
// ลิ้นชักเจ้าหนี้ (Drawer กลาง · สเปกการเงินข้อ 1.4)
// ============================================================

const DRAWER_PAGE = 20;
type DrawerTab = "main" | "list" | "related";

function CreditorDrawer({ group: g, list, side, today, styleOf, onNavigate, onClose, onModal, onGoPage, ...doc }: {
  group: Group; list: Group[]; side: Side; today: string; styleOf: (c: Cat) => TypeStyle;
  onNavigate: (id: string) => void; onClose: () => void; onModal: (m: Modal) => void; onGoPage: (href: string) => void;
  canManage: boolean; canPayPo: boolean; canReceipt: boolean; canDebtEdit: boolean; canPayrollPay: boolean;
  canLoanReconcile: boolean; reconciling: string | null; onReconcile: (contractId: string, code: string) => void;
  poLines: PoLinesState; ensurePoLines: (ids: string[]) => void; rmbRate: number;
  onCard: (kind: "pay" | "stmt", e: CashflowEvent) => void; onDrawer: (t: DrawerTarget) => void; onPayroll: (list: CashflowEvent[]) => void;
  marking: string | null; onManual: (e: CashflowEvent, action: "paid" | "skipped") => void; onOpenSettings?: () => void;
}) {
  const [tab, setTab] = useState<DrawerTab>("main");
  const [limit, setLimit] = useState(DRAWER_PAGE);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => { setLimit(DRAWER_PAGE); setMoreOpen(false); }, [g.id]);
  const st = styleOf(g.cat);
  const idx = list.findIndex((x) => x.id === g.id);
  const go = (d: number) => { const n = list[idx + d]; if (n) onNavigate(n.id); };

  const poIds = useMemo(() => g.events.filter((e) => e.source === "purchase_order" && e.docId).map((e) => String(e.docId)), [g.events]);
  useEffect(() => { if (tab === "related" && poIds.length) doc.ensurePoLines(poIds); }, [tab, poIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const movable = g.events.filter((e) => e.movable && e.docId);
  const payPo = g.events.filter((e) => e.source === "purchase_order" && e.docId);
  const recv = receivable(g.events);
  const payroll = payrollPayable(g.events);
  const href = g.events.length === 1 && g.events[0].href ? g.events[0].href : CAT[g.cat].page;
  const extra: { key: string; label: string; onClick: () => void; show: boolean }[] = [
    { key: "credit", label: side === "out" ? "ตั้งเครดิตร้าน" : "ตั้งเครดิตลูกค้า", onClick: () => onModal({ kind: "credit", events: [], groups: [g] }), show: doc.canManage && !!g.partyId && CREDIT_CATS.has(g.cat) },
    { key: "payroll", label: "บันทึกเงินเดือนจ่ายแล้ว", onClick: () => doc.onPayroll(payroll), show: side === "out" && doc.canPayrollPay && payroll.length > 0 },
    { key: "recv", label: "รับเงินแล้ว (ออกใบรับชำระ)", onClick: () => onModal({ kind: "recv", events: recv, groups: [g] }), show: side === "in" && doc.canReceipt && recv.length > 0 },
    { key: "page", label: "ไปหน้าเอกสาร", onClick: () => onGoPage(href), show: true },
  ];

  const related: Related360Group<CashflowEvent>[] = [{
    key: "docs", label: "เอกสาร", rows: g.events, rowKey: (e) => e.id,
    columns: [
      { key: "date", header: "วันที่", width: "6.5rem", cell: (e) => formatDate(e.date) },
      { key: "ref", header: "เลขที่", cell: (e) => e.href ? <Link href={e.href} className="text-blue-700 hover:underline">{e.ref}</Link> : e.ref },
      { key: "cert", header: "ความชัวร์", width: "6.5rem", cell: (e) => <span className={`text-[11px] px-2 py-0.5 rounded-full ${CASHFLOW_CERTAINTY[e.certainty].badge}`}>{CASHFLOW_CERTAINTY[e.certainty].label}</span> },
      { key: "amt", header: "ยอด", align: "right", width: "7rem", cell: (e) => <span className="tabular-nums">{THB(e.amount)}</span> },
    ],
  }];
  type LineRow = PoDetailLine & { poRef: string };
  const lineRows: LineRow[] = poIds.flatMap((id) => {
    const s = doc.poLines[id];
    const ref = g.events.find((e) => String(e.docId) === id)?.ref ?? "";
    return s && s !== "error" ? s.lines.map((l) => ({ ...l, poRef: ref })) : [];
  });
  const relatedAll: Related360Group<any>[] = poIds.length ? [...related, { // eslint-disable-line @typescript-eslint/no-explicit-any
    key: "po-lines", label: "สินค้าในใบสั่งซื้อ", rows: lineRows, rowKey: (l: LineRow) => `${l.poRef}:${l.id}`,
    loading: poIds.some((id) => doc.poLines[id] === undefined),
    imageOf: (l: LineRow) => l.img, titleOf: (l: LineRow) => itemName(l),
    columns: [
      { key: "img", header: "", width: "2.25rem", cell: (l: LineRow) => <HoverImage url={l.img} size={28} previewSize={224} alt={l.name} /> },
      { key: "name", header: "สินค้า", cell: (l: LineRow) => <span className="truncate">{l.sku && <span className="text-slate-400 mr-1">{l.sku}</span>}{itemName(l)}</span> },
      { key: "po", header: "PO", width: "7rem", cell: (l: LineRow) => <span className="text-slate-500">{l.poRef}</span> },
      { key: "qty", header: "จำนวน", align: "right", width: "5.5rem", cell: (l: LineRow) => qtyText(l) },
    ],
  }] : related;

  return (
    <Drawer open onClose={onClose} title={g.party} subtitle={`${CAT[g.cat].label} · ${g.count} ใบ`} storageKey="cashflow-creditor-drawer"
      expandWidths={[540, 860]}
      nav={{ ids: list.map((x) => x.id), id: g.id, onNavigate }}
      badges={<>
        <TypeChip cat={g.cat} st={st} />
        {g.overdue > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700">เลยกำหนด {g.overdueDays} วัน</span>}
        {g.guessed > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">ระบบเดาวัน {g.guessed} ใบ</span>}
      </>}
      tabs={[
        { key: "main", label: "ข้อมูลหลัก" },
        { key: "list", label: "รายการ", count: g.count },
        { key: "related", label: "ข้อมูลที่เกี่ยวข้อง (360)", count: related360Count(relatedAll) },
      ]}
      activeTab={tab} onTabChange={(k) => setTab(k as DrawerTab)}
      footer={<DrawerFooterBar nav={{ index: idx, total: list.length, onPrev: () => go(-1), onNext: () => go(1) }} onClose={onClose} />}>
      {tab === "main" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <SumBox label={side === "out" ? "ยอดต้องจ่าย" : "ยอดต้องรับ"} value={THB(g.total)} strong />
            <SumBox label="จำนวนใบ" value={`${g.count} ใบ`} />
            <SumBox label="ครบถัดไป" value={g.next ? formatDate(g.next) : "—"} />
            <SumBox label="เลยกำหนด" value={g.overdue > 0 ? THB(g.overdue) : "ไม่มี"} sub={g.overdue > 0 ? `นานสุด ${g.overdueDays} วัน` : undefined} bad={g.overdue > 0} />
          </div>
          <div className="flex flex-wrap gap-2">
            {side === "out" && doc.canPayPo && payPo.length > 0 && (
              <button type="button" onClick={() => onModal({ kind: "pay", events: payPo, groups: [g] })}
                className="min-h-[40px] px-3.5 text-sm font-medium rounded-lg border border-emerald-200 text-emerald-700 bg-white hover:bg-emerald-50 inline-flex items-center gap-1.5"><Icon value="i:circle-check" size={15} />จ่ายแล้วทั้งร้าน</button>
            )}
            {doc.canManage && movable.length > 0 && (
              <button type="button" onClick={() => onModal({ kind: "date", events: movable, groups: [g] })}
                className="min-h-[40px] px-3.5 text-sm font-medium rounded-lg border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5"><Icon value="i:calendar-event" size={15} />เลื่อนวัน</button>
            )}
            <div className="relative">
              <button type="button" onClick={() => setMoreOpen((v) => !v)}
                className="min-h-[40px] px-3.5 text-sm font-medium rounded-lg border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 inline-flex items-center gap-1.5">อื่น ๆ <Icon name="chevron-down" size={14} /></button>
              {moreOpen && (
                <div className="absolute left-0 top-11 z-20 w-60 bg-white border border-slate-200 rounded-xl shadow-lg p-1">
                  {extra.filter((x) => x.show).map((x) => (
                    <button key={x.key} type="button" onClick={() => { setMoreOpen(false); x.onClick(); }} className="w-full text-left px-3 py-2 text-sm rounded-lg hover:bg-slate-50 min-h-[40px]">{x.label}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <DrawerSection title="ใบที่ครบก่อน" right={<button type="button" onClick={() => setTab("list")} className="text-xs text-blue-700 hover:underline">ดูทั้งหมด {g.count} ใบ</button>}>
            <div className="divide-y divide-slate-100">
              {g.events.slice(0, 3).map((e) => {
                const late = daysBetween(e.date, today);
                return (
                  <div key={e.id} className="py-2 flex items-center gap-2 text-sm">
                    <span className={`w-24 shrink-0 tabular-nums ${e.dateConfident ? "text-slate-700" : "text-slate-400 italic"}`}>{formatDate(e.date)}{!e.dateConfident && " ~"}</span>
                    <span className="flex-1 min-w-0 truncate text-slate-700">{e.ref}</span>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full ${CASHFLOW_CERTAINTY[e.certainty].badge}`}>{CASHFLOW_CERTAINTY[e.certainty].label}</span>
                    <span className="w-24 text-right tabular-nums font-medium">{THB(e.amount)}</span>
                    {late > 0 && <span className="sr-only">เลยกำหนด {late} วัน</span>}
                  </div>
                );
              })}
            </div>
          </DrawerSection>
        </div>
      )}
      {tab === "list" && (
        <div className="space-y-3">
          <DocList group={{ ...g, events: g.events.slice(0, limit) }} side={side} today={today} {...doc}
            onMove={(e) => onModal({ kind: "date", events: [e], groups: [g] })}
            onPay={(e) => onModal({ kind: "pay", events: [e], groups: [g] })}
            onReceive={(e) => onModal({ kind: "recv", events: [e], groups: [g] })} />
          {g.events.length > limit && (
            <button type="button" onClick={() => setLimit((n) => n + DRAWER_PAGE)}
              className="w-full min-h-[40px] text-sm text-blue-700 border border-slate-200 rounded-lg bg-white hover:bg-slate-50">
              โหลดเพิ่ม ({Math.min(DRAWER_PAGE, g.events.length - limit)} จาก {g.events.length - limit} ใบที่เหลือ)
            </button>
          )}
        </div>
      )}
      {tab === "related" && <DrawerRelated360 groups={relatedAll} storageKey="cashflow-creditor" />}
    </Drawer>
  );
}

function SumBox({ label, value, sub, strong, bad }: { label: string; value: string; sub?: string; strong?: boolean; bad?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
      <div className="text-[11px] text-slate-500">{label}</div>
      <div className={`mt-0.5 tabular-nums ${strong ? "text-lg font-bold text-slate-900" : bad ? "text-base font-semibold text-rose-600" : "text-base font-semibold text-slate-800"}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

// ============================================================
// ป๊อปตั้งสี / ไอคอน / แบบแสดงผลต่อประเภท (ต่อผู้ใช้ · ยืนยันก่อนบันทึก · ย้อนกลับได้)
// ============================================================

function TypeStyleModal({ open, onClose, styles, onSave, cats }: {
  open: boolean; onClose: () => void; styles: TypeStyleMap; cats: Cat[];
  onSave: (next: TypeStyleMap) => Promise<string | null>;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<TypeStyleMap>(styles);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setDraft(styles); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(draft) !== JSON.stringify(styles);
  const mode = resolveTypeStyle(draft, cats[0] ?? "payroll").mode;
  const setField = (c: Cat, patch: Partial<TypeStyle>) => setDraft((d) => ({ ...d, [c]: { ...d[c], ...patch } }));
  const setMode = (m: TypeStyleMode) => setDraft((d) => {
    const n: TypeStyleMap = { ...d };
    for (const c of cats) n[c] = { ...n[c], mode: m };
    return n;
  });
  const save = async () => {
    setBusy(true);
    const before = styles;
    const err = await onSave(draft);
    setBusy(false); setAsk(false);
    if (err) { toast.error(err); return; }
    onClose();
    toast.undo("บันทึกสีและไอคอนประเภทแล้ว", async () => { const e2 = await onSave(before); if (e2) toast.error(e2); });
  };
  const changedCats = cats.filter((c) => JSON.stringify(resolveTypeStyle(draft, c)) !== JSON.stringify(resolveTypeStyle(styles, c)));

  return (
    <>
      <ERPModal open={open} onClose={onClose} title="สีและไอคอนประเภท" size="lg" storageKey="cashflow-type-style" hasUnsavedChanges={dirty}
        description="ตั้งของฉันเอง (คนอื่นไม่เปลี่ยนตาม) — ใช้กับตารางต้องจ่าย/ต้องรับ"
        footer={
          <div className="flex items-center gap-2 w-full">
            <button type="button" onClick={() => setDraft({})} className="mr-auto min-h-[40px] px-3 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">คืนค่าเดิม</button>
            <button type="button" onClick={onClose} className="min-h-[40px] px-4 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">ยกเลิก</button>
            <button type="button" disabled={!dirty || busy} onClick={() => setAsk(true)} className="min-h-[40px] px-4 text-sm font-semibold rounded-lg text-white bg-[#E8590C] disabled:opacity-50">บันทึก</button>
          </div>
        }>
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-slate-700 mb-1.5">แบบแสดงผล</p>
            <div className="flex flex-wrap gap-1.5">
              {TYPE_STYLE_MODES.map((m) => (
                <button key={m.key} type="button" onClick={() => setMode(m.key)}
                  className={`min-h-[36px] px-3 text-sm rounded-lg border ${mode === m.key ? "bg-slate-900 border-slate-900 text-white font-semibold" : "bg-white border-slate-200 text-slate-700"}`}>{m.label}</button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
            {cats.map((c) => {
              const st = resolveTypeStyle(draft, c);
              return (
                <div key={c} className="p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <span style={{ color: st.color }}><Icon name={st.icon} size={18} /></span>
                    <span className="text-sm font-medium text-slate-800 flex-1">{CAT[c].label}</span>
                    <TypeChip cat={c} st={st} />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {TYPE_STYLE_COLORS.map((col) => (
                      <button key={col} type="button" onClick={() => setField(c, { color: col })} aria-label={`สี ${col}`}
                        className={`w-7 h-7 rounded-full border-2 ${st.color.toLowerCase() === col.toLowerCase() ? "border-slate-900" : "border-white shadow"}`} style={{ background: col }} />
                    ))}
                    <label className="w-7 h-7 rounded-full border border-slate-300 overflow-hidden cursor-pointer" title="เลือกสีเอง">
                      <input type="color" value={st.color} onChange={(e) => setField(c, { color: e.target.value.toUpperCase() })} className="w-10 h-10 -m-1.5 cursor-pointer" />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {TYPE_STYLE_ICONS.map((ic) => (
                      <button key={ic.key} type="button" onClick={() => setField(c, { icon: ic.key })} title={ic.label} aria-label={ic.label}
                        className={`w-9 h-9 inline-flex items-center justify-center rounded-lg border ${st.icon === ic.key ? "border-slate-900 bg-slate-100" : "border-slate-200 bg-white hover:bg-slate-50"}`}
                        style={{ color: st.icon === ic.key ? st.color : undefined }}>
                        <Icon name={ic.key} size={17} />
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </ERPModal>
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={save} loading={busy} confirmText="บันทึก"
        title="บันทึกสีและไอคอนประเภท?"
        message={changedCats.length ? `เปลี่ยน ${changedCats.map((c) => CAT[c].label).join(", ")} — เห็นเฉพาะคุณ · บันทึกแล้วกด "ย้อนกลับ" ได้` : "กลับเป็นค่าเดิมทั้งหมด — เห็นเฉพาะคุณ"} />
    </>
  );
}

/** ของใน PO: undefined = กำลังโหลด · "error" = โหลดพลาด (กดลองใหม่ได้) */
type PoLinesState = Record<string, CashflowPoLines[string] | "error">;
const PO_LINES_BATCH = 100;

/**
 * โหลดของใน PO "ตอนกางแถวร้าน" ทีเดียวทั้งร้าน แล้วจำไว้ (กางซ้ำไม่โหลดใหม่) — ไม่ดึงของทุก PO ตั้งแต่เปิดหน้า
 * เรียกซ้ำด้วย id ที่โหลดพลาด = ลองใหม่
 */
function usePoLines() {
  const [poLines, setPoLines] = useState<PoLinesState>({});
  const asked = useRef(new Set<string>());
  const ensurePoLines = useCallback((ids: string[]) => {
    const need = [...new Set(ids)].filter((id) => !asked.current.has(id));
    if (!need.length) return;
    need.forEach((id) => asked.current.add(id));
    setPoLines((s) => {
      if (!need.some((id) => s[id] === "error")) return s;
      const n = { ...s }; need.forEach((id) => { delete n[id]; }); return n;
    });
    for (let i = 0; i < need.length; i += PO_LINES_BATCH) {
      const chunk = need.slice(i, i + PO_LINES_BATCH);
      apiFetch(`/api/cashflow/po-lines?ids=${chunk.join(",")}`)
        .then((r) => r.json())
        .then((j) => {
          if (j?.error || !j?.data) throw new Error(j?.error || "load failed");
          const data = j.data as CashflowPoLines;
          setPoLines((s) => { const n = { ...s }; for (const id of chunk) n[id] = data[id] ?? { currency: null, lines: [] }; return n; });
        })
        .catch(() => {
          chunk.forEach((id) => asked.current.delete(id));
          setPoLines((s) => { const n = { ...s }; for (const id of chunk) n[id] = "error"; return n; });
        });
    }
  }, []);
  return { poLines, ensurePoLines };
}

/** เอกสารข้างในแถวคู่ค้า (แถวที่กางออก) — PO มีรายการสินค้า (รูป · จำนวน · ราคา) ใต้แต่ละใบ */
function DocList({ group, side, today, canManage, canPayPo, canReceipt, canDebtEdit, canPayrollPay, canLoanReconcile, reconciling, marking, poLines, ensurePoLines, rmbRate, onCard, onDrawer, onPayroll, onReconcile, onManual, onOpenSettings, onMove, onPay, onReceive }: {
  group: Group; side: Side; today: string; canManage: boolean; canPayPo: boolean; canReceipt: boolean; canDebtEdit: boolean; canPayrollPay: boolean;
  canLoanReconcile: boolean; reconciling: string | null;
  poLines: PoLinesState; ensurePoLines: (ids: string[]) => void; rmbRate: number;
  onCard: (kind: "pay" | "stmt", e: CashflowEvent) => void; onDrawer: (t: DrawerTarget) => void; onPayroll: (list: CashflowEvent[]) => void;
  onReconcile: (contractId: string, code: string) => void;
  marking: string | null; onManual: (e: CashflowEvent, action: "paid" | "skipped") => void; onOpenSettings?: () => void;
  onMove: (e: CashflowEvent) => void; onPay: (e: CashflowEvent) => void; onReceive: (e: CashflowEvent) => void;
}) {
  const poIds = useMemo(() => group.events.filter((e) => e.source === "purchase_order" && e.docId).map((e) => String(e.docId)), [group.events]);
  const poKey = poIds.join(",");
  useEffect(() => { if (poIds.length) ensurePoLines(poIds); }, [poKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [folded, setFolded] = useState<Set<string>>(new Set());   // PO ที่พับรายการสินค้าไว้
  const [full, setFull] = useState<Set<string>>(new Set());       // PO ที่กดดูครบทุกรายการ
  const flip = (set: Set<string>, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); return n; };
  const kinds = (["actual", "expected", "estimate"] as const).filter((k) => group.events.some((e) => e.certainty === k));
  const iconBtn = "h-9 sm:h-7 px-2.5 text-xs rounded-md border bg-white inline-flex items-center gap-1";

  return (
    <div className="bg-slate-50/70 rounded-lg border border-slate-100 text-[13px]">
      {/* อธิบายป้ายสี (เจ้าของถาม "คาดว่าจะ" คืออะไร) */}
      <div className="flex items-center gap-x-3 gap-y-1 flex-wrap px-3 py-1.5 border-b border-slate-100 text-[11px] text-slate-500">
        <span>ป้ายสี = {side === "out" ? "วันจ่าย" : "วันรับเงิน"}แน่นอนแค่ไหน:</span>
        {kinds.map((k) => (
          <span key={k} className="inline-flex items-center gap-1">
            <span className={`px-2 py-0.5 rounded-full ${CASHFLOW_CERTAINTY[k].badge}`}>{CASHFLOW_CERTAINTY[k].label}</span>{CASHFLOW_CERTAINTY[k].short}
          </span>
        ))}
        {group.guessed > 0 && <span><span className="italic text-slate-400">วันที่ ~</span> = ระบบเดาวันให้ (ยังไม่ได้ตั้งเครดิต)</span>}
      </div>
      <div className="divide-y divide-slate-100">
        {group.events.map((e) => {
          const c = CASHFLOW_CERTAINTY[e.certainty];
          const poId = e.source === "purchase_order" && e.docId ? String(e.docId) : null;
          const late = daysBetween(e.date, today);
          return (
            <div key={e.id} className="px-3 py-2">
              <div className="flex items-center gap-3 flex-wrap">
                <span className={`w-24 shrink-0 ${e.dateConfident ? "text-slate-700" : "text-slate-400 italic"}`} title={e.dateNote}>
                  {formatDate(e.date)}{!e.dateConfident && " ~"}
                </span>
                <span className="flex-1 min-w-[160px]">
                  {e.href ? <Link href={e.href} className="text-blue-700 hover:underline">{e.ref}</Link> : <span className="text-slate-700">{e.ref}</span>}
                  {(e.note || e.dateNote) && <span className="block text-[11px] text-slate-400">{e.note || e.dateNote}</span>}
                  {late > 0 && <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-rose-700"><Icon name="alert-triangle" size={12} />เลยกำหนดมา {late} วัน</span>}
                </span>
                <span className={`text-[11px] px-2 py-0.5 rounded-full ${c.badge}`} title={c.hint}>{c.label}</span>
                <span className={`w-28 text-right tabular-nums font-medium ${side === "out" ? "text-rose-600" : "text-emerald-600"}`}>{THB(e.amount)}</span>
                <span className="flex gap-1">
                  {canPayPo && e.source === "purchase_order" && e.docId && (
                    <button type="button" onClick={() => onPay(e)} className={`${iconBtn} border-emerald-200 text-emerald-700 hover:bg-emerald-50`}><Icon value="i:circle-check" size={14} />จ่ายแล้ว</button>
                  )}
                  {canReceipt && (e.source === "sales_order" || e.source === "billing_note") && e.docId && (
                    <button type="button" onClick={() => onReceive(e)} className={`${iconBtn} border-emerald-200 text-emerald-700 hover:bg-emerald-50`}><Icon value="i:cash" size={14} />รับเงินแล้ว</button>
                  )}
                  {canManage && e.movable && e.docId && (
                    <button type="button" onClick={() => onMove(e)} className={`${iconBtn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon value="i:calendar-event" size={14} />เลื่อนวัน</button>
                  )}
                  {canDebtEdit && e.source === "card" && e.docId && (<>
                    <button type="button" onClick={() => onCard("pay", e)} className={`${iconBtn} border-emerald-200 text-emerald-700 hover:bg-emerald-50`}><Icon value="i:circle-check" size={14} />จ่ายแล้ว</button>
                    <button type="button" onClick={() => onCard("stmt", e)} className={`${iconBtn} border-blue-200 text-blue-700 hover:bg-blue-50`}><Icon value="i:file-invoice" size={14} />ใบแจ้งยอดใหม่</button>
                    <button type="button" onClick={() => onDrawer({ module: "debt-cards", id: String(e.docId) })} className={`${iconBtn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon value="i:edit" size={14} />แก้ข้อมูลบัตร</button>
                  </>)}
                  {e.source === "loan" && e.raw?.contractId && (<>
                    {canLoanReconcile && (
                      <button type="button" disabled={reconciling === e.raw.contractId} onClick={() => onReconcile(String(e.raw?.contractId), e.ref.split(" งวด")[0])}
                        className={`${iconBtn} border-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-50`}><Icon value="i:refresh" size={14} />{reconciling === e.raw.contractId ? "กำลังตัดยอด…" : "ตัดยอดให้ตรง"}</button>
                    )}
                    {canDebtEdit && (
                      <button type="button" onClick={() => onDrawer({ module: "loan-contracts", id: String(e.raw?.contractId) })}
                        className={`${iconBtn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon value="i:table" size={14} />บันทึกจ่าย / ตารางผ่อน</button>
                    )}
                  </>)}
                  {canManage && e.source === "manual" && e.raw?.itemId && (<>
                    <button type="button" disabled={marking === e.id} onClick={() => onManual(e, "paid")}
                      className={`${iconBtn} border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50`}><Icon value="i:circle-check" size={14} />{e.direction === "in" ? "รับแล้ว" : "จ่ายแล้ว"}</button>
                    <button type="button" disabled={marking === e.id} onClick={() => onManual(e, "skipped")}
                      className={`${iconBtn} border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50`}>{e.raw.period === "once" ? "ไม่มีแล้ว" : "ข้ามเดือนนี้"}</button>
                    {onOpenSettings && (
                      <button type="button" onClick={onOpenSettings} className={`${iconBtn} border-slate-200 text-slate-600 hover:bg-slate-50`}><Icon value="i:settings" size={14} />แก้ยอด/วัน</button>
                    )}
                  </>)}
                  {canDebtEdit && e.source === "od_interest" && e.docId && (
                    <button type="button" onClick={() => onDrawer({ module: "od-facilities", id: String(e.docId) })}
                      className={`${iconBtn} border-blue-200 text-blue-700 hover:bg-blue-50`}><Icon value="i:edit" size={14} />อัปเดตยอดใช้</button>
                  )}
                  {canPayrollPay && e.source === "payroll" && e.docId && e.certainty !== "estimate" && (
                    <button type="button" onClick={() => onPayroll([e])} className={`${iconBtn} border-emerald-200 text-emerald-700 hover:bg-emerald-50`}><Icon value="i:circle-check" size={14} />จ่ายแล้ว</button>
                  )}
                  {e.certainty === "estimate" && e.source === "payroll" && (
                    <span className="text-[11px] text-slate-500">
                      ประมาณการ — แก้ไม่ได้ตรงนี้ · <Link href="/payroll/payments" className="text-blue-700 underline">ไปทำรอบจ่าย</Link>
                    </span>
                  )}
                </span>
              </div>
              <EventInfo e={e} today={today} />
              {poId && (
                <PoItems state={poLines[poId]} rmbRate={rmbRate} open={!folded.has(poId)} showAll={full.has(poId)}
                  onToggle={() => setFolded((s) => flip(s, poId))} onShowAll={() => setFull((s) => flip(s, poId))}
                  onRetry={() => ensurePoLines([poId])} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const fmtDetail = (d: CashflowDetail) =>
  d.value == null || d.value === "" ? "—" : d.kind === "money" ? THB(Number(d.value)) : d.kind === "date" ? formatDate(d.value) : String(d.value);

/** รายละเอียดใต้แถว (วงเงิน · ขั้นต่ำ · งวดที่ ฯลฯ จากเซิร์ฟเวอร์) + อัปเดตล่าสุด + ป้าย "ข้อมูลเก่า" (กติกา staleReason ใน lib/cashflow) */
function EventInfo({ e, today }: { e: CashflowEvent; today: string }) {
  const stale = staleReason(e, today);
  if (!e.details?.length && !e.updatedAt && !stale) return null;
  return (
    <div className="mt-1 sm:ml-[108px] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
      {e.details?.map((d) => (
        <span key={d.label} className="text-slate-500">{d.label} <span className="font-medium text-slate-700 tabular-nums">{fmtDetail(d)}</span></span>
      ))}
      {e.updatedAt && <span className="text-slate-400">อัปเดตล่าสุด {formatDate(e.updatedAt)}</span>}
      {stale && (
        <span className="inline-flex items-center gap-1 text-amber-800">
          <span className="px-1.5 py-0.5 rounded bg-amber-100 font-medium">ข้อมูลเก่า</span>{stale}
        </span>
      )}
    </div>
  );
}

const ITEM_PREVIEW = 3;
/** ชื่อสินค้าที่ย้ายมาจาก Odoo มีรหัสนำหน้า "[SKU] ชื่อ" — ตัดออกเมื่อโชว์รหัสแยกแล้ว */
const itemName = (l: PoDetailLine) => (l.sku ? l.name.replace(/^\s*\[[^\]]*\]\s*/, "") : l.name) || l.name;
const qtyText = (l: PoDetailLine) => `${l.qty.toLocaleString("th-TH", { maximumFractionDigits: 2 })}${l.uom ? ` ${l.uom}` : ""}`;

/** รายการสินค้าใต้ PO 1 ใบ: รูป · รหัส+ชื่อ · จำนวน · ราคา/หน่วย · รวม (PO หยวนมี ≈฿ ตามเรตของหน้านี้) */
function PoItems({ state, rmbRate, open, showAll, onToggle, onShowAll, onRetry }: {
  state: PoLinesState[string] | undefined; rmbRate: number; open: boolean; showAll: boolean;
  onToggle: () => void; onShowAll: () => void; onRetry: () => void;
}) {
  const wrap = "mt-1.5 sm:ml-[108px]";
  if (state === undefined) return <div className={`${wrap} text-[11px] text-slate-400`}>กำลังโหลดรายการสินค้า…</div>;
  if (state === "error") return (
    <div className={`${wrap} text-[11px] text-red-600`}>
      โหลดรายการสินค้าไม่สำเร็จ <button type="button" onClick={onRetry} className="underline">ลองใหม่</button>
    </div>
  );
  const { currency, lines } = state;
  if (!lines.length) return <div className={`${wrap} text-[11px] text-slate-400`}>ใบนี้ยังไม่มีรายการสินค้า</div>;
  const isCny = normalizeCurrency(currency) === "CNY";
  const shown = showAll ? lines : lines.slice(0, ITEM_PREVIEW);
  const adjusted = lines.some((l) => Math.abs(l.total - l.qty * l.price) > 0.01);
  const grid = "grid grid-cols-[28px_minmax(0,1fr)_auto] sm:grid-cols-[28px_minmax(0,1fr)_88px_92px_128px] gap-2 items-center";
  return (
    <div className={wrap}>
      <button type="button" onClick={onToggle} className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline">
        <Icon value="i:chevron-down" size={14} className={open ? "" : "-rotate-90"} />สินค้า {lines.length} รายการ
      </button>
      {open && (
        <div className="mt-1 border-l-2 border-slate-200 pl-2.5 space-y-1">
          <div className={`hidden sm:grid ${grid} text-[11px] text-slate-400`}>
            <span /><span>สินค้า</span><span className="text-right">จำนวน</span><span className="text-right">ราคา/หน่วย</span><span className="text-right">รวม</span>
          </div>
          {shown.map((l) => (
            <div key={l.id} className={`${grid} text-xs`}>
              <HoverImage url={l.img} size={28} previewSize={224} alt={l.name} />
              <span className="min-w-0">
                <span className="block truncate text-slate-700" title={l.name}>
                  {l.sku && <span className="text-slate-400 mr-1">{l.sku}</span>}{itemName(l)}
                </span>
                <span className="sm:hidden block text-[11px] text-slate-500 tabular-nums">{qtyText(l)} × {formatAmount(l.price, currency)}</span>
              </span>
              <span className="hidden sm:block text-right tabular-nums text-slate-600">{qtyText(l)}</span>
              <span className="hidden sm:block text-right tabular-nums text-slate-600">{formatAmount(l.price, currency)}</span>
              <span className="text-right tabular-nums text-slate-800">
                {formatAmount(l.total, currency)}
                {isCny && rmbRate > 0 && <span className="block text-[11px] text-slate-400">≈{THB(l.total * rmbRate)}</span>}
              </span>
            </div>
          ))}
          {lines.length > ITEM_PREVIEW && (
            <button type="button" onClick={onShowAll} className="text-[11px] text-blue-700 hover:underline">
              {showAll ? `ย่อเหลือ ${ITEM_PREVIEW} รายการ` : `+ ดูอีก ${lines.length - ITEM_PREVIEW} รายการ`}
            </button>
          )}
          {adjusted && <div className="text-[11px] text-slate-400">ยอดรวมบางบรรทัดไม่เท่า จำนวน × ราคา เพราะรวม VAT / ส่วนลดไว้แล้ว</div>}
        </div>
      )}
    </div>
  );
}

const sum = (list: CashflowEvent[]) => list.reduce((s, e) => s + e.amount, 0);
const btn = "h-9 px-4 text-sm rounded-lg";

/** เลื่อนวันจ่าย/วันรับเงิน — เขียนวันลงเอกสารต้นทาง (ทางเดียวกับกระดานเงินสด) */
function DateModal({ modal, today, onClose, onDone }: { modal: Modal; today: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState(addDaysISO(today, 7));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!modal) return null;
  const list = modal.events;
  const submit = async () => {
    if (!date) { setErr("เลือกวันที่ก่อน"); return; }
    if (!list.length) { setErr("รายการที่เลือกเลื่อนวันไม่ได้ (งวดเงินกู้ / เงินเดือน / ดอก OD ล็อกไว้)"); return; }
    setBusy(true); setErr("");
    try {
      const res = await apiFetch("/api/cashflow/plan", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moves: list.map((e) => ({ source: e.source, docId: e.docId, date })) }) });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      const r = j.data as { moved: number; failed: { reason: string }[] };
      if (r.failed.length) toast.warning(`เลื่อนแล้ว ${r.moved} ใบ · ไม่สำเร็จ ${r.failed.length} ใบ (${r.failed[0].reason})`);
      else toast.success(`เลื่อนวันแล้ว ${r.moved} ใบ → ${formatDate(date)}`);
      onDone();
    } catch { setErr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open onClose={onClose} title="เลื่อนวัน" size="sm" loading={busy}
      footer={<><button type="button" onClick={onClose} className={`${btn} border border-slate-200 text-slate-600`}>ยกเลิก</button>
        <button type="button" onClick={submit} disabled={busy} className={`${btn} bg-blue-600 text-white disabled:opacity-50`}>{busy ? "กำลังบันทึก…" : "เลื่อนวัน"}</button></>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">{list.length} ใบ · รวม <b className="tabular-nums">{THB(sum(list))}</b>{modal.groups.length === 1 ? ` · ${modal.groups[0].party}` : ` · ${modal.groups.length} ราย`}</p>
        <div><label className="block text-xs text-slate-500 mb-1">วันใหม่</label><DateInput value={date} onChange={(v) => { setDate(v); setErr(""); }} /></div>
        <p className="text-xs text-slate-400">เขียนวันลงเอกสารต้นทาง (PO · ใบวางบิล · ใบขาย · บิลจีน) ทุกหน้าที่อ่านวันครบกำหนดจะเห็นวันใหม่ · มีประวัติว่าใครเลื่อน</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </ERPModal>
  );
}

/** ตั้งเครดิตหลายรายพร้อมกัน (ทางเดียวกับหน้า /cashflow/credit-terms) */
function CreditModal({ modal, side, onClose, onDone }: { modal: Modal; side: Side; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState<string | null>("days:30");
  const [incomplete, setIncomplete] = useState(false);   // เลือกแบบที่ต้องใส่ตัวเลข แต่ยังไม่ครบ
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!modal) return null;
  const parties = modal.groups.filter((g) => g.partyId);
  const submit = async () => {
    if (!parties.length) { setErr("รายการที่เลือกไม่ผูกกับคู่ค้า ตั้งเครดิตไม่ได้"); return; }
    if (incomplete) { setErr("ใส่ตัวเลขเครดิตให้ครบก่อน"); return; }
    setBusy(true); setErr("");
    try {
      const res = await apiFetch("/api/cashflow/credit-terms", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ side: side === "out" ? "supplier" : "customer", items: [...new Set(parties.map((g) => g.partyId))].map((id) => ({ id, value: value || null })) }) });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      const r = j.data as { updated: number; failed: number };
      if (r.failed) toast.warning(`ตั้งเครดิตแล้ว ${r.updated} ราย · ไม่สำเร็จ ${r.failed} ราย`);
      else toast.success(`ตั้งเครดิตแล้ว ${r.updated} ราย — วันจ่าย/วันรับเงินคิดใหม่ให้แล้ว`);
      onDone();
    } catch { setErr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open onClose={onClose} title={side === "out" ? "ตั้งเครดิตร้าน" : "ตั้งเครดิตลูกค้า"} size="sm" loading={busy}
      footer={<><button type="button" onClick={onClose} className={`${btn} border border-slate-200 text-slate-600`}>ยกเลิก</button>
        <button type="button" onClick={submit} disabled={busy} className={`${btn} bg-blue-600 text-white disabled:opacity-50`}>{busy ? "กำลังบันทึก…" : "บันทึกเครดิต"}</button></>}>
      <div className="space-y-3 text-sm">
        <div className="max-h-32 overflow-y-auto text-slate-600 text-xs space-y-0.5">
          {parties.map((g) => <div key={g.id}>• {g.party} <span className="text-slate-400">({g.count} ใบ · {THB(g.total)})</span></div>)}
          {!parties.length && <div className="text-amber-700">ไม่มีรายที่ตั้งเครดิตได้ (งวดเงินกู้ เงินเดือน บัตร ไม่มีเครดิต)</div>}
        </div>
        <div>
          <label className="block text-xs text-slate-500 mb-1">เครดิต</label>
          <PurchaseCreditTermInput value={value} onChange={(v, info) => { setValue(v); setIncomplete(!!info?.incomplete); setErr(""); }} />
        </div>
        <p className="text-xs text-slate-400">ใช้กับเอกสารที่ยังไม่ได้ระบุวันครบกำหนดเอง · เก็บที่ทะเบียนคู่ค้า (ฟอร์มคู่ค้าเห็นค่าเดียวกัน)</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </ERPModal>
  );
}


/**
 * ติ๊ก "จ่ายแล้ว" ให้ PO (ทีละใบหรือทั้งร้าน) + แนบสลิปได้ — เกิน 20 ใบต้องพิมพ์ยืนยัน
 * สลิป: อัปครั้งเดียวเข้า PO ใบแรก (ไฟล์แนบกลาง) → ก๊อปให้ใบอื่นฝั่งเซิร์ฟเวอร์ · อัปพลาด = ยังไม่ติ๊กจ่ายสักใบ
 */
function PayModal({ modal, today, onClose, onDone }: { modal: Modal; today: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const { user } = useAuth();
  const [date, setDate] = useState(today);
  const [typed, setTyped] = useState("");
  const [slip, setSlip] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  if (!modal) return null;
  const list = modal.events;
  const needTyped = list.length > 20;
  const close = () => { setSlip(null); setTyped(""); setErr(""); onClose(); };
  const submit = async () => {
    if (!list.length) { setErr("ไม่มี PO ในรายการที่เลือก (ติ๊กจ่ายได้เฉพาะ PO — อย่างอื่นจ่ายที่หน้าของมัน)"); return; }
    if (!date) { setErr("เลือกวันที่จ่ายก่อน"); return; }
    if (needTyped && typed.trim() !== "CONFIRM") { setErr("พิมพ์ CONFIRM เพื่อยืนยัน"); return; }
    if (slip && slip.size > RECORD_FILES_MAX) { setErr(`สลิปใหญ่เกิน ${Math.round(RECORD_FILES_MAX / 1024 / 1024)}MB`); return; }
    setErr("");
    const actor = user?.email ?? undefined;
    // 1) แนบสลิปเข้า PO ใบแรกก่อน — พลาดตรงนี้ยังไม่ติ๊กจ่ายอะไรเลย
    let slipId: string | null = null;
    if (slip) {
      setBusy("กำลังแนบสลิป…");
      try { slipId = (await uploadRecordFile({ entityType: "purchase_orders_v2", entityId: String(list[0].docId), file: slip, actor })).id || null; }
      catch (e) { setBusy(null); setErr(`แนบสลิปไม่สำเร็จ — ยังไม่ได้ติ๊กจ่าย: ${e instanceof Error ? e.message : ""}`); return; }
    }
    // 2) ติ๊กจ่ายทีละใบ
    setBusy("กำลังบันทึกว่าจ่ายแล้ว…");
    const okIds: string[] = []; const failed: string[] = [];
    for (const e of list) {
      try {
        const res = await apiFetch("/api/purchasing/mark-paid", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: e.docId, paid: true, paid_date: date }) });
        const j = await res.json();
        if (j?.error) failed.push(`${e.ref}: ${j.error}`); else okIds.push(String(e.docId));
      } catch { failed.push(`${e.ref}: เชื่อมต่อไม่สำเร็จ`); }
    }
    // 3) ก๊อปสลิปให้ใบอื่นที่ติ๊กสำเร็จ
    let slipNote = "";
    if (slipId) {
      setBusy("กำลังแนบสลิปให้ใบอื่น…");
      const rest = okIds.filter((id) => id !== String(list[0].docId));
      try {
        const r = await copyRecordFile(slipId, rest.map((id) => ({ entityType: "purchase_orders_v2", entityId: id })), actor);
        slipNote = r.failed.length ? ` · แนบสลิปไม่ครบ ${r.failed.length} ใบ` : " · แนบสลิปแล้ว";
      } catch { slipNote = " · แนบสลิปให้ใบอื่นไม่สำเร็จ (ใบแรกมีแล้ว)"; }
    }
    setBusy(null);
    if (failed.length) toast.warning(`ติ๊กจ่ายแล้ว ${okIds.length} ใบ · ไม่สำเร็จ ${failed.length} ใบ — ${failed[0]}${slipNote}`);
    else toast.success(`ติ๊กจ่ายแล้ว ${okIds.length} ใบ · ${THB(sum(list))}${slipNote}`);
    setSlip(null); setTyped("");
    onDone();
  };
  return (
    <ERPModal open onClose={close} title="บันทึกว่าจ่ายแล้ว" size="sm" loading={!!busy} hasUnsavedChanges={!!slip && !busy}
      footer={<><button type="button" onClick={close} disabled={!!busy} className={`${btn} border border-slate-200 text-slate-600`}>ยกเลิก</button>
        <button type="button" onClick={submit} disabled={!!busy} className={`${btn} bg-emerald-600 text-white disabled:opacity-50`}>{busy ?? `จ่ายแล้ว ${list.length} ใบ`}</button></>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">PO {list.length} ใบ · รวม <b className="tabular-nums">{THB(sum(list))}</b>{modal.groups.length === 1 ? ` · ${modal.groups[0].party}` : ` · ${modal.groups.length} ร้าน`}</p>
        <div className="max-h-28 overflow-y-auto text-xs text-slate-500 space-y-0.5">
          {list.slice(0, 50).map((e) => <div key={e.id}>{e.ref} · {THB(e.amount)}</div>)}
          {list.length > 50 && <div>…อีก {list.length - 50} ใบ</div>}
        </div>
        <div><label className="block text-xs text-slate-500 mb-1">วันที่จ่าย</label><DateInput value={date} onChange={(v) => { setDate(v); setErr(""); }} /></div>
        <SlipPicker file={slip} onChange={(f) => { setSlip(f); setErr(""); }} busyLabel={busy} />
        {needTyped && (
          <div>
            <label className="block text-xs text-slate-500 mb-1">เกิน 20 ใบ — พิมพ์ <b>CONFIRM</b> เพื่อยืนยัน</label>
            <input value={typed} onChange={(e) => { setTyped(e.target.value); setErr(""); }} className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" />
          </div>
        )}
        <p className="text-xs text-slate-400">PO ที่ติ๊กแล้วหลุดจากเงินที่ต้องจ่าย · สลิปดูได้ที่หน้ารายละเอียด PO · ยังไม่หักยอดเงินในบัญชี (รอสมุดบัญชีธนาคาร) · ยกเลิกได้ที่หน้า PO · มีประวัติว่าใครกด</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </ERPModal>
  );
}

const METHODS: { value: string; label: string }[] = [
  { value: "transfer", label: "โอนเข้าบัญชี" }, { value: "cash", label: "เงินสด" }, { value: "cheque", label: "เช็ค" }, { value: "card", label: "บัตร" }, { value: "other", label: "อื่น ๆ" },
];
/** เอกสารที่ออกใบรับชำระได้ (ใบขาย / ใบวางบิล) */
const receivable = (list: CashflowEvent[]) => list.filter((e) => (e.source === "sales_order" || e.source === "billing_note") && e.docId);

/**
 * "รับเงินแล้ว" — ออกใบรับชำระ 1 ใบต่อลูกค้า (ทางเดียวกับหน้า /receipts: POST /api/receipts · ยอดค้างคิดใหม่จากใบรับชำระเสมอ)
 * ใช้บันทึกย้อนหลังใบเก่าที่เก็บเงินแล้วทีละหลายใบ · เกิน 20 ใบต้องพิมพ์ยืนยัน · หัก ณ ที่จ่ายเป็น % ต่อใบรับชำระ
 */
function ReceiveModal({ modal, today, onClose, onDone }: { modal: Modal; today: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState("transfer");
  const [account, setAccount] = useState("");
  const [whtPct, setWhtPct] = useState(0);
  const [note, setNote] = useState("บันทึกจากหน้ากระแสเงินสด");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  if (!modal) return null;
  const docs = receivable(modal.events);
  // 1 ใบรับชำระต่อลูกค้า
  const byCustomer = new Map<string, { party: string; partyId: string | null; events: CashflowEvent[] }>();
  for (const e of docs) {
    const k = e.partyId ?? e.party;
    const g = byCustomer.get(k) ?? { party: e.party, partyId: e.partyId ?? null, events: [] };
    g.events.push(e); byCustomer.set(k, g);
  }
  const customers = [...byCustomer.values()];
  const needTyped = docs.length > 20;
  const close = () => { setTyped(""); setErr(""); onClose(); };
  const submit = async () => {
    if (!docs.length) { setErr("รายการที่เลือกไม่มีใบขาย / ใบวางบิล (รายการประจำออกใบรับชำระไม่ได้)"); return; }
    if (!date) { setErr("เลือกวันที่รับเงินก่อน"); return; }
    if (needTyped && typed.trim() !== "CONFIRM") { setErr("พิมพ์ CONFIRM เพื่อยืนยัน"); return; }
    setErr("");
    let ok = 0; const okNos: string[] = []; const failed: string[] = [];
    for (let i = 0; i < customers.length; i++) {
      const c = customers[i];
      setBusy(`กำลังออกใบรับชำระ ${i + 1}/${customers.length}…`);
      const total = Math.round(sum(c.events) * 100) / 100;
      const wht = Math.round(total * whtPct) / 100;
      const companies = [...new Set(c.events.map((e) => e.companyId ?? null))];
      try {
        const res = await apiFetch("/api/receipts", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customer_id: c.partyId, customer_name: c.party, receipt_date: date, method, bank_account: account.trim() || null,
            amount: Math.round((total - wht) * 100) / 100, wht_amount: wht, fee_amount: 0, status: "confirmed", note: note.trim() || null,
            company_id: companies.length === 1 ? companies[0] : null,
            lines: c.events.map((e) => e.source === "billing_note"
              ? { billing_note_id: e.docId, bill_number: e.ref, amount: e.amount }
              : { so_id: e.docId, so_number: e.ref, amount: e.amount }),
          }) });
        const j = await res.json();
        if (j?.error) failed.push(`${c.party}: ${j.error}`); else { ok += 1; okNos.push(String(j.data?.receipt_no ?? "")); }
      } catch { failed.push(`${c.party}: เชื่อมต่อไม่สำเร็จ`); }
    }
    setBusy(null);
    if (failed.length) toast.warning(`ออกใบรับชำระแล้ว ${ok} ใบ · ไม่สำเร็จ ${failed.length} — ${failed[0]}`);
    else toast.success(`ออกใบรับชำระแล้ว ${ok} ใบ (${okNos.slice(0, 3).join(", ")}${okNos.length > 3 ? "…" : ""}) · ${THB(sum(docs))}`);
    setTyped("");
    onDone();
  };
  return (
    <ERPModal open onClose={close} title="บันทึกว่ารับเงินแล้ว" size="md" loading={!!busy}
      footer={<><button type="button" onClick={close} disabled={!!busy} className={`${btn} border border-slate-200 text-slate-600`}>ยกเลิก</button>
        <button type="button" onClick={submit} disabled={!!busy} className={`${btn} bg-emerald-600 text-white disabled:opacity-50`}>{busy ?? `ออกใบรับชำระ ${customers.length} ใบ`}</button></>}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600">{docs.length} ใบ · รวม <b className="tabular-nums">{THB(sum(docs))}</b> · ออกใบรับชำระ 1 ใบต่อลูกค้า ({customers.length} ราย)</p>
        <div className="max-h-28 overflow-y-auto text-xs text-slate-500 space-y-0.5">
          {customers.map((c) => <div key={c.partyId ?? c.party}>• {c.party} — {c.events.length} ใบ · {THB(sum(c.events))}</div>)}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div><label className="block text-xs text-slate-500 mb-1">วันที่รับเงิน</label><DateInput value={date} onChange={(v) => { setDate(v); setErr(""); }} /></div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">รับทาง</label>
            <select value={method} onChange={(e) => setMethod(e.target.value)} className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white">
              {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">เข้าบัญชี (ไม่บังคับ)</label>
            <input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="กสิกร 123-4-56789" className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">ลูกค้าหัก ณ ที่จ่าย</label>
            <select value={whtPct} onChange={(e) => setWhtPct(Number(e.target.value))} className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg bg-white">
              {[0, 1, 2, 3, 5].map((p) => <option key={p} value={p}>{p === 0 ? "ไม่หัก" : `${p}%`}</option>)}
            </select>
          </div>
        </div>
        <div><label className="block text-xs text-slate-500 mb-1">หมายเหตุ</label><input value={note} onChange={(e) => setNote(e.target.value)} className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" /></div>
        {needTyped && (
          <div>
            <label className="block text-xs text-slate-500 mb-1">เกิน 20 ใบ — พิมพ์ <b>CONFIRM</b> เพื่อยืนยัน</label>
            <input value={typed} onChange={(e) => { setTyped(e.target.value); setErr(""); }} className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg" />
          </div>
        )}
        <p className="text-xs text-slate-400">รับเต็มยอดค้างของทุกใบที่เลือก (รับบางส่วน / ใส่ค่าธรรมเนียม → ทำที่หน้ารับชำระ) · ยอดค้างของใบขาย/ใบวางบิลลดเอง · ยกเลิกได้ที่หน้ารับชำระ · มีประวัติว่าใครกด</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </ERPModal>
  );
}

/**
 * จัดรอบจ่ายร้านค้าตามงบ — PO ที่ครบกำหนดภายในวันที่เลือก (รวมที่เลยกำหนด) เก่าสุดก่อนจนเต็มงบ (lib/cashflow planPayRun)
 * งบแนะนำ = เงินในบัญชี − เงินกันขั้นต่ำ − เงินออกอย่างอื่นที่ต้องจ่ายในรอบ (เงินเดือน งวดกู้ บัตร บิลจีน ประจำ)
 * ทำต่อได้ 2 ทาง: นัดจ่าย (เขียนวันครบกำหนดของ PO ที่เลือก = วันรอบ ผ่าน /api/cashflow/plan) · จ่ายแล้วตอนนี้ (ป๊อปจ่ายแล้ว + สลิป)
 */
function PayRunModal({ open, events, today, cashNow, buffer, canManage, canPayPo, onClose, onPayNow, onDone }: {
  open: boolean; events: CashflowEvent[]; today: string; cashNow: number | null; buffer: number;
  canManage: boolean; canPayPo: boolean; onClose: () => void; onPayNow: (picked: CashflowEvent[]) => void; onDone: () => void;
}) {
  const toast = useToast();
  const [until, setUntil] = useState(addDaysISO(today, 7));
  const [budgetText, setBudgetText] = useState("");
  const [sel, setSel] = useState<Set<string> | null>(null);   // null = ใช้ที่ระบบเลือกตามงบ
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const locked = useMemo(() => events.filter((e) => e.direction === "out" && e.source !== "purchase_order" && e.date <= until).reduce((s, e) => s + e.amount, 0), [events, until]);
  const suggest = cashNow == null ? null : Math.max(0, Math.round(cashNow - buffer - locked));
  const budget = budgetText === "" ? (suggest ?? 0) : Math.max(0, Number(budgetText) || 0);
  const plan = useMemo(() => planPayRun(events, budget, until), [events, budget, until]);
  const candidates = useMemo(() => [...plan.picked, ...plan.left].sort((a, b) => a.date.localeCompare(b.date)), [plan]);
  const byShop = useMemo(() => {
    const m = new Map<string, CashflowEvent[]>();
    for (const e of candidates) { const k = e.party || "(ไม่ระบุร้าน)"; m.set(k, [...(m.get(k) ?? []), e]); }
    return [...m.entries()];
  }, [candidates]);
  if (!open) return null;
  const pickedIds = new Set(plan.picked.map((p) => p.id));
  const isOn = (e: CashflowEvent) => (sel ? sel.has(e.id) : pickedIds.has(e.id));
  const chosen = candidates.filter(isOn);
  const chosenTotal = sum(chosen);
  const toggle = (e: CashflowEvent) => {
    const base = new Set(sel ?? pickedIds);
    if (base.has(e.id)) base.delete(e.id); else base.add(e.id);
    setSel(base); setErr("");
  };
  const close = () => { setSel(null); setErr(""); onClose(); };
  const schedule = async () => {
    if (!chosen.length) { setErr("ยังไม่ได้เลือก PO"); return; }
    setBusy(true); setErr("");
    try {
      const res = await apiFetch("/api/cashflow/plan", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moves: chosen.map((e) => ({ source: e.source, docId: e.docId, date: until })) }) });
      const j = await res.json();
      if (j?.error) { setErr(j.error); return; }
      const r = j.data as { moved: number; failed: { reason: string }[] };
      if (r.failed.length) toast.warning(`นัดจ่ายแล้ว ${r.moved} ใบ · ไม่สำเร็จ ${r.failed.length} ใบ`);
      else toast.success(`นัดจ่าย ${r.moved} ใบ วันที่ ${formatDate(until)} · ${THB(chosenTotal)}`);
      setSel(null); onDone();
    } catch { setErr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setBusy(false); }
  };
  const payNow = () => { if (!chosen.length) { setErr("ยังไม่ได้เลือก PO"); return; } onPayNow(chosen); setSel(null); };
  return (
    <ERPModal open onClose={close} title="จัดรอบจ่ายร้านค้าตามงบ" size="lg" loading={busy} hasUnsavedChanges={!!sel && !busy}
      footer={<>
        <button type="button" onClick={close} className={`${btn} border border-slate-200 text-slate-600`}>ปิด</button>
        {canManage && <button type="button" onClick={schedule} disabled={busy || !chosen.length} className={`${btn} border border-blue-200 text-blue-700 bg-white hover:bg-blue-50 disabled:opacity-40`}>นัดจ่ายวันที่ {formatDate(until)}</button>}
        {canPayPo && <button type="button" onClick={payNow} disabled={busy || !chosen.length} className={`${btn} bg-emerald-600 text-white disabled:opacity-40`}>จ่ายแล้วตอนนี้ + แนบสลิป</button>}
      </>}>
      <div className="space-y-3 text-sm">
        <div className="grid sm:grid-cols-2 gap-3">
          <div><label className="block text-xs text-slate-500 mb-1">จ่าย PO ที่ครบกำหนดภายในวันที่</label><DateInput value={until} onChange={(v) => { setUntil(v || addDaysISO(today, 7)); setSel(null); }} /></div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">งบที่จ่ายได้รอบนี้ (บาท)</label>
            <input type="number" min={0} step={1000} value={budgetText === "" ? String(suggest ?? "") : budgetText} placeholder="เช่น 200000"
              onChange={(e) => { setBudgetText(e.target.value); setSel(null); }} className="w-full h-9 px-2.5 text-sm text-right border border-slate-200 rounded-lg" />
          </div>
        </div>
        <div className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
          {suggest == null
            ? <>ยังไม่ได้กรอกยอดเงินในบัญชี (แท็บตั้งค่า) ระบบเลยแนะนำงบไม่ได้ — พิมพ์งบเองได้เลย</>
            : <>งบแนะนำ = เงินในบัญชี {THB(cashNow ?? 0)} − เงินกันขั้นต่ำ {THB(buffer)} − ต้องจ่ายอย่างอื่นภายในวันที่นี้ (เงินเดือน งวดกู้ บัตร บิลจีน ประจำ) {THB(locked)} = <b className="text-slate-700">{THB(suggest)}</b>
                {budgetText !== "" && <button type="button" onClick={() => { setBudgetText(""); setSel(null); }} className="ml-2 text-blue-600 underline">ใช้งบแนะนำ</button>}</>}
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className={chosenTotal > budget + 0.005 ? "text-red-600 font-medium" : "text-slate-700"}>
            เลือก {chosen.length} ใบ · <b className="tabular-nums">{THB(chosenTotal)}</b> จากงบ {THB(budget)}{chosenTotal > budget + 0.005 && " — เกินงบ"}
          </span>
          {sel && <button type="button" onClick={() => setSel(null)} className="text-xs text-blue-600 underline">ให้ระบบเลือกตามงบใหม่</button>}
        </div>
        {plan.left.length > 0 && !sel && <p className="text-xs text-amber-700">งบไม่พอ: ยังเหลือ PO ที่ครบกำหนดในรอบนี้ {plan.left.length} ใบ · {THB(sum(plan.left))} — ไม่ได้เลือก</p>}
        <div className="max-h-[45vh] overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
          {!candidates.length && <p className="px-3 py-6 text-center text-slate-400">ไม่มี PO ที่ครบกำหนดภายในวันที่นี้</p>}
          {byShop.map(([shop, list]) => (
            <div key={shop}>
              <div className="flex items-center justify-between px-3 py-1.5 bg-slate-50 text-xs font-medium text-slate-700">
                <span>{shop}</span><span className="tabular-nums">{THB(sum(list.filter(isOn)))} / {THB(sum(list))}</span>
              </div>
              {list.map((e) => {
                const late = daysBetween(e.date, today);
                return (
                  <label key={e.id} className="flex items-center gap-3 px-3 py-1.5 cursor-pointer hover:bg-slate-50">
                    <input type="checkbox" checked={isOn(e)} onChange={() => toggle(e)} />
                    <span className={`w-28 shrink-0 text-xs ${late > 0 ? "text-red-600" : "text-slate-600"}`}>{formatDate(e.date)}{late > 0 ? ` · เลย ${late} วัน` : ""}</span>
                    <span className="flex-1 min-w-0 truncate">{e.ref}</span>
                    <span className="tabular-nums text-rose-600">{THB(e.amount)}</span>
                  </label>
                );
              })}
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-400">เรียง “ครบกำหนดก่อน → ยอดน้อยก่อน” แล้วหยิบจนเต็มงบ (ใบที่ใหญ่เกินงบที่เหลือข้ามไปใบถัดไป) · ติ๊กเพิ่ม/เอาออกเองได้ · นัดจ่าย = เขียนวันครบกำหนดใน PO (เลื่อนกลับได้) · ยังไม่หักยอดเงินในบัญชี</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
      </div>
    </ERPModal>
  );
}
