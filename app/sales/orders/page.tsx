"use client";

/**
 * 🧾 ใบสั่งขาย (Sales Order) — /sales/orders
 *
 * เอกสาร "ลูกค้าสั่งของ" ที่ลงเอง — ต้นทางของงานทั้งสาย:
 *   ใบเสนอราคา / ใบสั่งผลิต  →  **ใบสั่งขาย**  →  เปิดใบสั่งผลิต  →  ส่งของ  →  ออกใบขาย/บิล
 * (คนละใบกับ "ใบขาย (SO)" ที่ระบบใช้เป็นบิล/ใบกำกับปลายทาง)
 *
 * สถานะ: ยืนยันแล้ว → ส่งแล้ว · ยกเลิกได้ทุกเมื่อ
 *   • ยืนยันแล้ว = เปิด/ผูกใบสั่งผลิตให้ (บรรทัดที่ดึงมาจาก MO = ผูก · บรรทัดใหม่ = เปิดใบสั่งผลิตให้เลย)
 *   • ส่งแล้ว    = เลือกได้ว่าจะ "ออกใบขายให้เลย" หรือ "แค่ติ๊กว่าออกใบขายแล้ว"
 *
 * ชุด (= กลุ่มใบสั่งงาน mo_groups): แต่ละรายการเลือกชุดได้ → เปิดใบสั่งผลิตแล้วใบเข้าชุดให้เอง
 *   ลงทีละหลายรายการ = OrderBatchEntryModal (components/order-batch-entry)
 *
 * ของกลาง: MiniTable · DocCalendar · SOLineEditor + SalesTotalsPreview (ตัวเดียวกับใบขาย) ·
 *          CustomerPicker · DateInput · MoGroupPicker · SourceDocPickerModal · MoMultiPickerModal ·
 *          OrderBatchEntryModal · ERPModal/ConfirmDialog · useViewPref · openLink
 */
import { LoadingState } from "@/components/state-views";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { DocCalendar, type CalDoc } from "@/components/doc-calendar";
import { CustomerPicker, type CustomerPickerValue } from "@/components/pickers";
import { SOLineEditor, SalesTotalsPreview, VatModeToggle, calculateEditorTotals, emptyLine, vatRateForCompany, type EditorLine, type LineExtraColumn } from "@/components/sales-line-items";
import { DateInput } from "@/components/date-input";
import { Icon } from "@/components/icon";
import { PrintHistoryBadge } from "@/components/print-history";
import { DocLockBanner, DocPrintChip, useDocLock, useDocLockStates } from "@/components/doc-print-lock";   // พิมพ์ใบสั่งขายแล้วล็อก
import { SO_ORDER_STATUS } from "@/lib/so-order-status";
import type { SoLineMo, SoLineProgress } from "@/lib/mo-so-rule";
import type { SoLineStage } from "@/lib/so-order-stage";
import { SourceDocPickerModal, type SourceDocRow } from "@/components/source-doc-picker";
import { MoMultiPickerModal, type MoPickRow } from "@/components/mo-picker";
import { MoGroupPicker, useMoGroups, rememberMoGroup, type MoGroupPick } from "@/components/mo-group-picker";
import { OrderBatchEntryModal } from "@/components/order-batch-entry";
import { SoBatchView } from "./batch-view";
import { SoOrderReadView } from "@/components/so-order-read-view";
import { CustomerFilesPanel } from "@/components/customer-files/so-panel";   // 📥 ไฟล์จากลูกค้า (กลุ่มแชต LINE)
import { VectorFilesSoPanel } from "@/components/vector-editor/so-panel";   // ไฟล์งาน Vector Editor ของใบนี้
import { SoBillMatchModal } from "./bill-match-modal";
import { SoBillModal, ShipResultPanel, type ShipResult } from "./bill-modal";
import { SoMergeModal } from "./merge-modal";
import { SoDocPathStrip, SoDocPathPanel, useSoDocPaths } from "@/components/so-doc-path";   // เส้นทางเอกสาร 6 ขั้น (2026-12-11)
import { DOC_STUCK_FILTERS } from "@/lib/so-doc-path";
import { useViewportLayout } from "@/components/device-view";
import { SoRoundsPanel } from "./rounds-panel";   // 🚚 รอบส่ง + โหมดเก็บเงิน (รอบ 3)
import { SoDueEditor, useSaveSoDue, type SoDueItem } from "./due-editor";
import { useViewPref } from "@/lib/use-view-pref";
import { openLink, useOpenParam } from "@/lib/open-param";
import { pickQuoteDocs } from "@/lib/quote-pull";
import type { SourceDoc, SourceLine } from "@/app/api/so-orders/sources/route";
import type { SheetOfQuote, SheetSkuOption } from "@/app/api/so-orders/sheet-skus/route";
import { SoSkuLinkHint, type SkuLinkPick } from "@/components/so-sku-link";
import { guessSkuForLine } from "@/lib/design-sheet-quotations";
import { lineNeedsSku, looksNonProduct, skuLinkErrorText, unlinkedLineNames } from "@/lib/so-sku-link";

type Row = {
  id: string; order_no: string | null; status: string;
  company_code: string | null; customer_name: string | null; customer_code: string | null;
  customer_po_no: string | null; sale_person_name: string | null;
  order_date: string; due_date: string | null; grand_total: number; line_count: number;
  mo_opened_at: string | null; invoice_so_id: string | null; shipped_at: string | null;
  groups: { id: string; name: string }[];
  merged_into_id?: string | null; merged_from_no?: string | null;
  ship?: { done: number; partial: number; ordered: number; shipped: number; merged_in: number } | null;
};
type MergeHint = { ids: string[]; order_nos: string[]; customer_name: string | null; order_date: string | null; last_date: string | null; lines: number; zero_price: number };
/** ข้อมูลประจำบรรทัดที่ SOLineEditor ไม่มีช่อง (ผูกใบสั่งผลิต · ใบเสนอราคาต้นทาง · ชุด) — key = tempId */
type LineMeta = { mo_id: string | null; mo_no: string | null; quote_id?: string | null; quote_no?: string | null; group: MoGroupPick | null;
  /** ผูก SKU (2026-11-19 · lib/so-sku-link): บรรทัดใบเสนอราคาต้นทาง · ระบบเดาให้ · ติ๊กไม่ใช่สินค้า (ไม่ตั้ง = เดาจากชื่อ "ค่า…") */
  quote_line_id?: string | null; sku_guessed?: boolean; non_product?: boolean;
  /** ยอดต่อรายการ สั่ง/เปิดผลิต/ส่ง (อ่านอย่างเดียว — มาจาก GET ใบ · lib/mo-so-rule) */
  progress?: SoLineProgress | null;
  /** ขั้นงานของรายการ 0-4 (อ่านอย่างเดียว — หน้าสถานะ · lib/so-order-stage) */
  stage?: SoLineStage | null;
  /** วันนัดส่งเฉพาะรายการ — ต้องส่งกลับตอนบันทึก ไม่งั้นการบันทึก (เขียนรายการใหม่ทั้งชุด) จะล้างวันทิ้ง */
  due_date?: string | null };
type Company = { id: string; company_code: string; name: string; is_default: boolean; vat_registered: boolean };

// ป้าย/สี + กติกาเปลี่ยนสถานะ = ของกลาง lib/so-order-status
const ST = SO_ORDER_STATUS;
const money = (n: number) => "฿" + (Math.round(n) || 0).toLocaleString("th-TH");
const dayText = (s: string | null) => (s ? new Date(s + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short" }) : "—");
/** ใบที่ยังต้องใส่วันนัดส่ง (ยืนยันแล้ว · ยังไม่ส่ง · ไม่ถูกรวม) — ปุ่มกรอง "ยังไม่ใส่วันนัดส่ง" */
const needsDue = (r: { due_date: string | null; status: string; merged_into_id?: string | null }) => !r.due_date && r.status === "confirmed" && !r.merged_into_id;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

type Form = {
  id: string | null;
  company_code: string; company_id: string | null;
  customer: CustomerPickerValue | null;
  customer_po_no: string; sale_person_name: string;
  order_date: string; due_date: string;
  vat_rate: number; vat_included: boolean; wht_rate: number;
  header_discount_type: "percent" | "amount"; header_discount_value: number; shipping_fee: number;
  note: string; lines: EditorLine[];
  status: string; mo_opened_at: string | null; invoice_so_id: string | null; order_no: string | null;
};
const emptyForm = (): Form => ({
  id: null, company_code: "", company_id: null, customer: null, customer_po_no: "", sale_person_name: "",
  order_date: today(), due_date: "", vat_rate: 7, vat_included: false, wht_rate: 0,
  header_discount_type: "amount", header_discount_value: 0, shipping_fee: 0,
  note: "", lines: [emptyLine()], status: "confirmed", mo_opened_at: null, invoice_so_id: null, order_no: null,
});

export default function SoOrdersPage() {
  const canView = usePermission("so.view");
  const canEdit = usePermission("so.create");
  const canShip = usePermission("so.ship");
  const canCancel = usePermission("so.cancel");
  // ผูกใบขาย (บิล) เข้าใบสั่งผลิต = สิทธิ์เดียวกับผูกที่บอร์ดจ่ายงาน (/api/mo/sales-match)
  const canLinkBills = usePermission("products.edit");
  const toast = useToast();
  const t = useT();

  const [rows, setRows] = useState<Row[]>([]);
  const [lockReload, setLockReload] = useState(0);
  const lockStates = useDocLockStates("so_doc", useMemo(() => rows.map((r) => r.id), [rows]), lockReload);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const { view, setView } = useViewPref("so_order_view", ["table", "batch", "calendar"] as const, "table");
  const [reloadKey, setReloadKey] = useState(0);              // บอกมุมมองตามชุดให้โหลดใหม่

  const [form, setForm] = useState<Form | null>(null);
  // ใบที่บันทึกแล้วเปิดมาเป็น "หน้าอ่าน" (สรุป + จัดกลุ่มตามรุ่น) · กด "แก้ไขรายการ" ถึงเป็นช่องกรอก (เจ้าของเลือกแบบ D+C)
  const [editing, setEditing] = useState(false);
  const [meta, setMeta] = useState<Record<string, LineMeta>>({});
  const [orphanMos, setOrphanMos] = useState<SoLineMo[]>([]);
  const [saving, setSaving] = useState(false);
  const [srcOpen, setSrcOpen] = useState<null | "quote" | "mo">(null);
  // ผูกใบสั่งผลิตให้รายการเดียว (ปุ่มต่อรายการ) — read = ผูกทันที · edit = จำไว้ ผูกตอนบันทึก
  const [linkFor, setLinkFor] = useState<null | { tempId: string; sku: string | null; name: string; mode: "read" | "edit" }>(null);
  // 🔄 "อัปเดตสถานะ" — ผูกใบขาย (บิล) เข้ารายการ อัปเดตใบสั่งขาย + ใบสั่งผลิตพร้อมกัน (./bill-match-modal)
  const [billMatch, setBillMatch] = useState<{ id: string; no: string | null } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [unlinkMo, setUnlinkMo] = useState<{ id: string; mo_no: string } | null>(null);   // ยืนยัน "เลิกผูกใบสั่งผลิต"
  const [batchOpen, setBatchOpen] = useState(false);
  const [groupFilter, setGroupFilter] = useState("");
  const { groups: moGroups } = useMoGroups(canView);
  const [askShip, setAskShip] = useState<Row | Form | null>(null);
  const [askCancel, setAskCancel] = useState<Row | Form | null>(null);
  // จัดระเบียบ (2026-11-21): เลือกหลายใบ → รวม · แบนเนอร์ใบที่ควรรวม · เปิดใบขายจากใบ · ผลส่งของ
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // ป๊อปตั้งวันนัดส่ง (ทั้งใบ / เฉพาะรายการ / หลายใบ) — ./due-editor
  const [dueFor, setDueFor] = useState<{ title: string; subtitle?: string; value: string | null; baseDate: string | null; moHint: string | null; items: (due: string | null) => SoDueItem[]; label: (due: string | null) => string; reopen?: string } | null>(null);
  const [noDue, setNoDue] = useState(false);
  const [unprinted, setUnprinted] = useState(false);   // ตัวกรอง "ยังไม่พิมพ์ใบสั่งขาย"
  // ลิงก์ ?nodue=1 (ทางลัดจากหน้าจัดการ LINE) = เปิดมากรอง "ยังไม่ใส่วันนัดส่ง" ไว้เลย
  useEffect(() => { if (new URLSearchParams(window.location.search).get("nodue") === "1") setNoDue(true); }, []);
  const [mergeIds, setMergeIds] = useState<string[] | null>(null);
  const [mergeHints, setMergeHints] = useState<MergeHint[]>([]);
  const [hintsOpen, setHintsOpen] = useState(false);   // แผง "ใบที่น่ารวม" (ลูกค้า+สาขา+บริษัทเดียวกัน · ยังไม่ส่ง · ห่าง ≤ 30 วัน)
  const [stuck, setStuck] = useState("");               // ตัวกรอง "ค้างอยู่ขั้นไหน" (lib/so-doc-path)
  const isPhone = useViewportLayout() === "phone";
  const [billFor, setBillFor] = useState<string[] | null>(null);
  const [shipResult, setShipResult] = useState<ShipResult | null>(null);
  const [askUnmerge, setAskUnmerge] = useState(false);
  const [mergedLines, setMergedLines] = useState(0);
  // ไม่มีสิทธิ์ดูราคา (so.price.view) — API ตัดยอดเงินมาแล้ว · ซ่อนราคา + ปิดปุ่มแก้รายการ/สร้างใบ/พิมพ์ใบให้ลูกค้า (lib/so-price-access)
  const [priceHidden, setPriceHidden] = useState(false);
  const canEditLines = canEdit && !priceHidden;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await apiFetch("/api/so-orders?limit=400");
      const j = await r.json();
      setRows((j.data ?? []) as Row[]);
      setPriceHidden(!!j.price_hidden);
      apiFetch("/api/so-orders/tidy").then((x) => x.json()).then((t) => setMergeHints((t.data ?? []) as MergeHint[])).catch(() => { /* ไม่มีคำแนะนำก็ได้ */ });
    } catch { /* toast ด้านล่างพอ */ }
    finally { setLoading(false); setReloadKey((k) => k + 1); }
  }, []);
  const tidy = async (body: Record<string, unknown>) => {
    const res = await apiFetch("/api/so-orders/tidy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json(); if (!res.ok || j?.error) throw new Error(j?.error || "ทำรายการไม่สำเร็จ");
    return j as Record<string, unknown>;
  };
  useEffect(() => { if (canView) void load(); }, [canView, load]);
  useEffect(() => {
    if (!canView) return;
    void (async () => {
      try { const j = await apiFetch("/api/admin/companies").then((r) => r.json()); setCompanies((j.data ?? []) as Company[]); } catch { /* ไม่มีก็ไม่เป็นไร */ }
    })();
  }, [canView]);

  // เส้นทางเอกสาร: โหลดเป็นชุดหลังตารางขึ้นแล้ว (GET /api/so-orders/path) · reloadKey เปลี่ยนทุกครั้งที่โหลดรายการใหม่
  const pathIds = useMemo(() => rows.filter((r) => !r.merged_into_id && r.status !== "cancelled").map((r) => r.id), [rows]);
  const { paths, error: pathErr } = useSoDocPaths(pathIds, reloadKey);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      // ใบที่ถูกรวมเข้าใบอื่นแล้ว ซ่อนไว้ (ดูได้ในแท็บ "ยกเลิก")
      .filter((r) => (status ? r.status === status : !r.merged_into_id))
      .filter((r) => !groupFilter || (r.groups ?? []).some((g) => g.id === groupFilter))
      .filter((r) => !noDue || needsDue(r))
      .filter((r) => !unprinted || (r.status !== "cancelled" && !r.merged_into_id && !lockStates.get(r.id)?.printed))
      .filter((r) => !stuck || paths[r.id]?.stuck === stuck)
      .filter((r) => !q || `${r.order_no ?? ""} ${r.customer_name ?? ""} ${r.customer_po_no ?? ""}`.toLowerCase().includes(q));
  }, [rows, status, search, groupFilter, noDue, unprinted, lockStates, stuck, paths]);
  // ชุดที่มีใบสั่งขายอยู่ (ไว้ทำปุ่มกรอง)
  const groupChips = useMemo(() => {
    const m = new Map<string, { id: string; name: string; n: number }>();
    for (const r of rows) for (const g of r.groups ?? []) { const x = m.get(g.id) ?? { ...g, n: 0 }; x.n++; m.set(g.id, x); }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [rows]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.status, (m.get(r.status) ?? 0) + 1);
    return m;
  }, [rows]);

  // ผู้ออกบิลที่ไม่ได้จด VAT → บังคับ VAT = 0 (ของกลาง VatModeToggle ล็อกปุ่ม "มี VAT" ด้วย)
  const companyNoVat = !!form && companies.find((c) => c.id === form.company_id)?.vat_registered === false;
  useEffect(() => {
    if (companyNoVat) setForm((f) => (f && f.vat_rate !== 0 ? { ...f, vat_rate: 0, vat_included: false } : f));
  }, [companyNoVat]);

  // ---- ผูก SKU ทุกรายการ (เจ้าของสั่ง 2026-11-19 · กติกา lib/so-sku-link) ----
  const lineEditable = !!form && form.status !== "cancelled" && (!form.id || editing);
  const nonProductOf = (l: EditorLine) => meta[l.tempId]?.non_product ?? looksNonProduct(l.product_name);
  const skuLines = (form?.lines ?? []).filter((l) => l.product_name.trim() || l.sku)
    .map((l) => ({ sku: l.sku, product_name: l.product_name, non_product: nonProductOf(l) }));
  const unlinkedCount = skuLines.filter(lineNeedsSku).length;
  // SKU ของใบงานเบื้องหลังใบเสนอราคาที่ดึงมา
  const [sheetSkus, setSheetSkus] = useState<{ sheets: SheetOfQuote[]; skus: SheetSkuOption[]; quote_sheets: Record<string, string[]> }>({ sheets: [], skus: [], quote_sheets: {} });
  const quoteKey = [...new Set((form?.lines ?? []).map((l) => meta[l.tempId]?.quote_id).filter((x): x is string => !!x))].sort().join(",");
  useEffect(() => {
    if (!quoteKey) { setSheetSkus({ sheets: [], skus: [], quote_sheets: {} }); return; }
    let alive = true;
    apiFetch(`/api/so-orders/sheet-skus?quote_ids=${quoteKey}`).then((r) => r.json())
      .then((j) => { if (alive && !j.error) setSheetSkus({ sheets: j.sheets ?? [], skus: j.skus ?? [], quote_sheets: j.quote_sheets ?? {} }); })
      .catch(() => { /* ไม่มีตัวช่วยก็ยังค้นจาก SKU ทั้งหมดได้ */ });
    return () => { alive = false; };
  }, [quoteKey]);
  const sheetIdsOf = (l: EditorLine) => { const q = meta[l.tempId]?.quote_id; return q ? sheetSkus.quote_sheets[q] ?? [] : sheetSkus.sheets.map((x) => x.id); };
  const optionsOf = (l: EditorLine) => { const ids = sheetIdsOf(l); return sheetSkus.skus.filter((k) => ids.includes(k.sheet_id)); };
  const pickLineSku = (tempId: string, p: SkuLinkPick, guessed = false) => {
    setForm((f) => f ? { ...f, lines: f.lines.map((l) => l.tempId !== tempId ? l : {
      ...l, sku: p.code, product_name: l.product_name.trim() ? l.product_name : (p.name ?? p.code),
      image_url: l.image_url || p.image_url, note: l.note?.trim() ? l.note : (p.color ?? undefined),
    }) } : f);
    setMeta((m) => ({ ...m, [tempId]: { ...(m[tempId] ?? { mo_id: null, mo_no: null, group: null }), sku_guessed: guessed, non_product: false } }));
  };
  const setNonProduct = (tempId: string, v: boolean) =>
    setMeta((m) => ({ ...m, [tempId]: { ...(m[tempId] ?? { mo_id: null, mo_no: null, group: null }), non_product: v } }));
  // ข้อเสนอ 1: เดา SKU ให้บรรทัดที่ยังไม่ผูก (จากชื่อ + สี) — เดาครั้งเดียวต่อบรรทัด · มีป้าย "เดา" ให้ตรวจ
  const guessTried = useRef(new Set<string>());
  useEffect(() => {
    if (!form || !lineEditable || !sheetSkus.skus.length) return;
    for (const l of form.lines) {
      if (l.sku || !l.product_name.trim() || nonProductOf(l) || guessTried.current.has(l.tempId)) continue;
      guessTried.current.add(l.tempId);
      const g = guessSkuForLine(`${l.product_name} ${l.note ?? ""}`, optionsOf(l));
      if (g) pickLineSku(l.tempId, { code: g.code, name: g.name_th, color: g.color, image_url: g.image_url }, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetSkus, form?.lines.length, lineEditable]);
  const skuRowBelow = (l: EditorLine) => {
    if (!l.product_name.trim() && !l.sku) return null;
    const ids = sheetIdsOf(l);
    return (
      <SoSkuLinkHint sku={l.sku} needs={lineNeedsSku({ sku: l.sku, non_product: nonProductOf(l) })}
        guessed={!!meta[l.tempId]?.sku_guessed} nonProduct={nonProductOf(l)} readonly={!lineEditable}
        options={optionsOf(l)} emptySheets={sheetSkus.sheets.filter((x) => ids.includes(x.id) && x.sku_count === 0)}
        onPick={(p) => pickLineSku(l.tempId, p)}
        onConfirmGuess={() => setMeta((m) => ({ ...m, [l.tempId]: { ...m[l.tempId], sku_guessed: false } }))}
        onNonProduct={(v) => setNonProduct(l.tempId, v)} />
    );
  };

  const totals = useMemo(() => calculateEditorTotals(form?.lines ?? [], {
    vatRate: form?.vat_rate ?? 7, vatIncluded: !!form?.vat_included, whtRate: form?.wht_rate ?? 0,
    headerDiscountType: form?.header_discount_type ?? "amount", headerDiscountValue: form?.header_discount_value ?? 0,
    shippingFee: form?.shipping_fee ?? 0,
  }), [form]);

  // พิมพ์ใบสั่งขายแล้ว = ล็อก (lib/doc-print-lock · doc_type so_doc) — ใบเช็กไม่ล็อก
  const formLock = useDocLock("so_doc", form?.id ?? null);
  const locked = formLock.state.locked;
  /** ทำเป็นใบใหม่ = คัดลอกหัวใบ+รายการเป็นใบใหม่ (ยังไม่บันทึก · ไม่ผูกใบสั่งผลิต/ใบเสนอราคาเดิม) */
  const duplicateForm = () => {
    if (!form) return;
    setMeta({}); setOrphanMos([]); setMergedLines(0);
    setEditing(true);
    setForm({ ...form, id: null, order_no: null, status: "confirmed", mo_opened_at: null, invoice_so_id: null, order_date: today(),
      lines: form.lines.map((l) => ({ ...l, tempId: String(Math.random()).slice(2) })) });
    toast.success("คัดลอกเป็นใบใหม่แล้ว — ตรวจแล้วกดบันทึก (ใบเดิมไม่เปลี่ยน)");
  };

  // ---- เปิดใบ ----
  const openNew = () => {
    const def = companies.find((c) => c.is_default) ?? companies[0];
    setMeta({}); setOrphanMos([]);
    setEditing(true);
    setForm({ ...emptyForm(), company_code: def?.company_code ?? "", company_id: def?.id ?? null, vat_rate: vatRateForCompany(def) });
  };
  const openRow = async (r: { id: string; groups?: Row["groups"] }) => {
    try {
      const j = await apiFetch(`/api/so-orders/${r.id}`).then((x) => x.json());
      const d = j.data as Record<string, unknown> & { lines: Record<string, unknown>[] };
      // ข้อมูลประจำบรรทัด (ผูกใบสั่งผลิต · ใบเสนอราคาต้นทาง · ชุด) — ต้องส่งกลับตอนบันทึก ไม่งั้นการผูกหาย
      const nameOfGroup = new Map((moGroups ?? []).map((g) => [g.id, g.name]));
      const m: Record<string, LineMeta> = {};
      for (const l of d.lines ?? []) {
        const gid = (l.mo_group_id as string) ?? null;
        m[String(l.id)] = { mo_id: (l.mo_id as string) ?? null, mo_no: (l.mo_no as string) ?? null,
          quote_id: (l.quote_id as string) ?? null, quote_no: (l.quote_no as string) ?? null,
          progress: (l.progress as SoLineProgress | null) ?? null,
          stage: (l.stage as SoLineStage | null) ?? null,
          due_date: l.due_date ? String(l.due_date).slice(0, 10) : null,
          group: gid ? { id: gid, name: nameOfGroup.get(gid) ?? (r.groups ?? []).find((g) => g.id === gid)?.name ?? "ชุด" } : null };
      }
      setMeta(m);
      setMergedLines((d.lines ?? []).filter((l) => !!l.merged_from_order_id).length);
      if (d.price_hidden) setPriceHidden(true);
      setOrphanMos(((d as { orphan_mos?: SoLineMo[] }).orphan_mos) ?? []);
      setEditing(false);
      setForm({
        id: String(d.id), company_code: (d.company_code as string) ?? "", company_id: (d.company_id as string) ?? null,
        customer: d.customer_id ? ({ id: String(d.customer_id), code: (d.customer_code as string) ?? null, name: (d.customer_name as string) ?? "" } as CustomerPickerValue) : null,
        customer_po_no: (d.customer_po_no as string) ?? "", sale_person_name: (d.sale_person_name as string) ?? "",
        order_date: String(d.order_date ?? today()).slice(0, 10), due_date: d.due_date ? String(d.due_date).slice(0, 10) : "",
        vat_rate: Number(d.vat_rate ?? 7), vat_included: !!d.vat_included, wht_rate: Number(d.wht_rate ?? 0),
        header_discount_type: (d.header_discount_type as "percent" | "amount") ?? "amount",
        header_discount_value: Number(d.header_discount_value ?? 0), shipping_fee: Number(d.shipping_fee ?? 0),
        note: (d.note as string) ?? "", status: (d.status as string) ?? "confirmed",
        mo_opened_at: (d.mo_opened_at as string) ?? null, invoice_so_id: (d.invoice_so_id as string) ?? null,
        order_no: (d.order_no as string) ?? null,
        lines: (d.lines ?? []).map((l) => ({
          tempId: String(l.id), sku: (l.sku as string) ?? null,
          product_name: (l.product_name as string) ?? "", qty: Number(l.qty) || 0, unit: (l.unit as string) || "ชิ้น",
          unit_price: Number(l.unit_price) || 0,
          discount_type: ((l.discount_type as string) === "percent" ? "percent" : "amount") as "percent" | "amount",
          discount_value: Number(l.discount_value) || 0, note: (l.note as string) || undefined,
          // รูปปกสินค้า (จาก API — ยังไม่มีช่องเก็บรูปต่อรายการ) → หน้าสถานะ + ตารางแก้ไขโชว์รูปเดียวกัน
          image_url: (l.image_url as string | null) ?? null,
        })),
      });
    } catch { toast.error("เปิดใบไม่สำเร็จ"); }
  };
  // ลิงก์ตรงถึงใบ `?open=<id>` (เช่น จากหน้าใบเสนอราคา "ไปที่ใบสั่งขาย")
  useOpenParam(canView, (id) => void openRow({ id }));

  // การ์ด "รอสร้าง" ของเส้นทางงาน: `?new=1&from_quote=<เลขใบเสนอราคา>` → เปิดใบใหม่ + ดึงใบเสนอราคานั้นให้เลย (คนตรวจแล้วกดบันทึกเอง)
  const [fromQuote, setFromQuote] = useState<string | null>(null);
  useEffect(() => {
    if (!canEdit || !companies.length || typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search).get("from_quote");
    if (!q) return;
    window.history.replaceState(null, "", window.location.pathname);
    openNew(); setFromQuote(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, companies.length]);
  useEffect(() => {
    if (!fromQuote || !form) return;
    const q = fromQuote; setFromQuote(null);
    apiFetch(`/api/so-orders/sources?type=quote&search=${encodeURIComponent(q)}`).then((r) => r.json())
      .then((j) => {
        const doc = ((j.data ?? []) as SourceDoc[]).find((d) => d.no === q);
        if (doc) onQuotesPicked([doc as unknown as SourceDocRow]);
        else toast.error(t(`ไม่พบใบเสนอราคา ${q} ที่ดึงได้ (อาจแปลงเป็นใบสั่งขายไปแล้ว)`, `Quotation ${q} can't be pulled (maybe already converted)`));
      })
      .catch(() => toast.error(t("ดึงใบเสนอราคาไม่สำเร็จ", "Couldn't pull the quotation")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromQuote, !!form]);

  // ---- ดึงรายการจากใบเสนอราคา / ใบสั่งผลิต (ตัวเลือกกลาง) ----
  const addSourceLines = (src: SourceLine[], customer: CustomerPickerValue | null, label: string) => {
    if (!form) return;
    const add: EditorLine[] = src.map((l) => ({
      ...emptyLine(), sku: l.sku, product_name: l.product_name,
      qty: l.qty, unit: l.unit, unit_price: l.unit_price,
      discount_type: l.discount_type ?? "amount", discount_value: l.discount_value ?? 0,
      note: l.mo_no ? `จากใบสั่งผลิต ${l.mo_no}` : undefined,
    }));
    const keep = form.lines.filter((l) => l.product_name.trim() || l.sku);
    setForm({
      ...form,
      customer: form.customer ?? customer ?? form.customer,
      due_date: form.due_date || (src.find((l) => l.due_date)?.due_date ?? ""),
      lines: [...keep, ...add],
    });
    setMeta((m) => { const n = { ...m }; add.forEach((l, i) => { n[l.tempId] = { mo_id: src[i].mo_id, mo_no: src[i].mo_no, quote_id: src[i].quote_id, quote_no: src[i].quote_no, quote_line_id: src[i].quote_line_id ?? null, group: null }; }); return n; });
    toast.success(`ดึง ${add.length} รายการจาก ${label} แล้ว`);
  };
  // ใบเสนอราคาหลายใบเข้าใบเดียวได้ — ต้องเป็นลูกค้าเดียวกัน · ใบที่ดึงมาแล้วไม่ดึงซ้ำ (กติกา lib/quote-pull)
  const onQuotesPicked = (rows: SourceDocRow[]) => {
    if (!form) return;
    const have = Object.entries(meta).filter(([tid, m]) => m.quote_id && form.lines.some((l) => l.tempId === tid)).map(([, m]) => m.quote_id as string);
    const { keep, skipped } = pickQuoteDocs(rows as unknown as SourceDoc[], { customerId: form.customer?.id || null, customerName: form.customer?.name ?? null, have });
    if (skipped.length) toast.error(`ข้าม ${skipped.join(" · ")}`);
    if (!keep.length) return;
    const d0 = keep[0];
    const cust = d0.customer_name ? ({ id: d0.customer_id ?? "", code: d0.customer_code ?? null, name: d0.customer_name } as CustomerPickerValue) : null;
    addSourceLines(keep.flatMap((d) => d.lines), cust, keep.length === 1 ? (d0.no ?? "ใบเสนอราคา") : `ใบเสนอราคา ${keep.length} ใบ`);
  };
  const onMosPicked = async (picked: MoPickRow[]) => {
    setSrcOpen(null);
    if (picked.length === 0) return;
    try {
      const j = await apiFetch(`/api/so-orders/sources?type=mo&mo_nos=${encodeURIComponent(picked.map((p) => p.mo_no).join(","))}`).then((x) => x.json());
      const docs = (j.data ?? []) as SourceDoc[];
      if (docs.length) addSourceLines(docs.flatMap((d) => d.lines), null, `ใบสั่งผลิต ${docs.length} ใบ`);
      if (picked.length > docs.length) toast.error(`${picked.length - docs.length} ใบผูกใบสั่งขายอื่นแล้ว หรือปิด/ยกเลิกไปแล้ว — ข้าม`);
    } catch { toast.error("ดึงใบสั่งผลิตไม่สำเร็จ"); }
  };

  // ---- ผูกใบสั่งผลิตต่อรายการ ----
  /** ทำรายการกับใบนี้แล้ว "อยู่หน้าเดิม" (โหลดใบใหม่ ไม่ปิดป๊อปเหมือน act) */
  // ตั้งวันนัดส่งแล้ว (หรือกดย้อนกลับ) → โหลดตาราง + ใบที่เปิดอ่านอยู่ใหม่
  const readOpenId = useRef<string | null>(null);
  readOpenId.current = form?.id && !editing ? form.id : null;
  const saveDue = useSaveSoDue(async () => { await load(); if (readOpenId.current) await openRow({ id: readOpenId.current }); });
  const moCountText = (ids: Set<string>) => (ids.size ? `มีใบสั่งผลิต ${ids.size} ใบ` : null);
  /** ป๊อปวันนัดส่งของใบที่เปิดอยู่: lineIds ว่าง = ทั้งใบ · มี = เฉพาะรายการ */
  const openDueForForm = (lineIds: string[]) => {
    if (!form?.id) return;
    const orderId = form.id;
    const mosOf = (ids: string[]) => new Set(ids.flatMap((id) => { const m = meta[id]; return m?.progress?.mos.length ? m.progress.mos.map((x) => x.id) : m?.mo_id ? [m.mo_id] : []; }));
    if (!lineIds.length) {
      setDueFor({ title: `วันนัดส่ง ${form.order_no ?? ""}`.trim(), subtitle: "ทั้งใบ · รายการที่ตั้งวันแยกไว้จะใช้วันของตัวเอง", value: form.due_date || null, baseDate: form.order_date,
        moHint: moCountText(mosOf(Object.keys(meta))), items: (d) => [{ order_id: orderId, due_date: d }], label: (d) => d ? `ตั้งวันนัดส่ง ${dayText(d)} แล้ว` : "ลบวันนัดส่งแล้ว" });
      return;
    }
    const dues = [...new Set(lineIds.map((id) => meta[id]?.due_date ?? null))];
    setDueFor({ title: `วันนัดส่ง ${lineIds.length} รายการ`, subtitle: `เฉพาะรายการที่เลือก · ลบวัน = กลับไปใช้วันของหัวใบ${form.due_date ? ` (${dayText(form.due_date)})` : ""}`,
      value: dues.length === 1 ? dues[0] : null, baseDate: form.order_date, moHint: moCountText(mosOf(lineIds)),
      items: (d) => [{ order_id: orderId, lines: Object.fromEntries(lineIds.map((id) => [id, d])) }],
      label: (d) => d ? `ตั้งวันนัดส่ง ${lineIds.length} รายการ เป็น ${dayText(d)} แล้ว` : `ลบวันนัดส่ง ${lineIds.length} รายการแล้ว` });
  };
  /** ป๊อปวันนัดส่งจากตาราง (1 ใบ หรือหลายใบที่ติ๊กไว้) */
  const openDueForRows = (rs: Row[]) => {
    const list = rs.filter((r) => r.status !== "cancelled" && !r.merged_into_id);
    if (!list.length) return;
    const one = list.length === 1 ? list[0] : null;
    const vals = [...new Set(list.map((r) => r.due_date?.slice(0, 10) ?? null))];
    setDueFor({ title: one ? `วันนัดส่ง ${one.order_no ?? ""}`.trim() : `วันนัดส่ง ${list.length} ใบ`,
      subtitle: one ? (one.customer_name ?? undefined) : `ตั้งวันเดียวกันให้ทุกใบที่เลือก${rs.length > list.length ? ` (ข้ามใบยกเลิก/ถูกรวม ${rs.length - list.length} ใบ)` : ""}`,
      value: vals.length === 1 ? vals[0] : null, baseDate: one ? one.order_date : null,
      moHint: list.some((r) => r.mo_opened_at) ? "ใบสั่งผลิตที่ผูกกับใบเหล่านี้" : null,
      items: (d) => list.map((r) => ({ order_id: r.id, due_date: d })),
      label: (d) => d ? `ตั้งวันนัดส่ง ${list.length} ใบ เป็น ${dayText(d)} แล้ว` : `ลบวันนัดส่ง ${list.length} ใบแล้ว` });
  };

  const lineAct = async (body: Record<string, unknown>, okMsg: string) => {
    if (!form?.id) return false;
    setLinkBusy(true);
    try {
      const res = await apiFetch(`/api/so-orders/${form.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json(); if (!res.ok || j?.error) throw new Error(j?.error || "ทำรายการไม่สำเร็จ");
      toast.success(okMsg);
      await openRow({ id: form.id }); void load();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); return false; }
    finally { setLinkBusy(false); }
  };
  const onLinkPicked = async (row: MoPickRow | undefined) => {
    const target = linkFor;
    if (!row || !target || !form) return;
    const norm = (s: string | null | undefined) => String(s ?? "").trim().toUpperCase();
    if (target.sku && row.sku && norm(target.sku) !== norm(row.sku)) { toast.error(`รหัสสินค้าไม่ตรง: รายการ ${target.sku} · ใบสั่งผลิต ${row.sku}`); return; }
    if (row.so_order_no && row.so_order_no !== form.order_no) { toast.error(`${row.mo_no} ผูกใบสั่งขาย ${row.so_order_no} อยู่แล้ว`); return; }
    if (target.mode === "edit") {
      setMeta((m) => ({ ...m, [target.tempId]: { ...(m[target.tempId] ?? { mo_id: null, mo_no: null, group: null }), mo_id: row.mo_id, mo_no: row.mo_no } }));
      setLinkFor(null);
      toast.success(`เลือก ${row.mo_no} แล้ว — กดบันทึกเพื่อผูก`);
      return;
    }
    if (await lineAct({ action: "link_mo", line_id: target.tempId, mo_id: row.mo_id }, `ผูก ${row.mo_no} กับ ${target.sku ?? target.name} แล้ว`)) setLinkFor(null);
  };

  // ---- ชุดของบรรทัด ----
  const setLineGroup = (tempIds: string[], g: MoGroupPick | null) =>
    setMeta((m) => { const n = { ...m }; for (const id of tempIds) n[id] = { ...(n[id] ?? { mo_id: null, mo_no: null }), group: g }; return n; });
  const groupColumn: LineExtraColumn[] = [{
    key: "group", position: "end", className: "w-48", header: "ชุด",
    cell: (l) => (
      <div className="space-y-1">
        <MoGroupPicker size="sm" value={meta[l.tempId]?.group ?? null} onChange={(g) => setLineGroup([l.tempId], g)}
          placeholder="ไม่จัดชุด" disabled={form?.status === "cancelled"} />
        {meta[l.tempId]?.mo_no
          ? <div className="text-[10px] text-emerald-700">ผูก {meta[l.tempId]?.mo_no}</div>
          : form?.status !== "cancelled" && (l.sku || l.product_name.trim()) && (
            <button type="button" onClick={() => setLinkFor({ tempId: l.tempId, sku: l.sku ?? null, name: l.product_name, mode: "edit" })}
              className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline"><Icon name="link" /> ผูกใบสั่งผลิต</button>
          )}
        {meta[l.tempId]?.quote_no && <div className="text-[10px] text-sky-700">จากใบเสนอราคา {meta[l.tempId]?.quote_no}</div>}
      </div>
    ),
  }];

  const payload = (f: Form) => {
    const newGroups: Record<string, string> = {};
    return {
      new_groups: newGroups,
      header: {
        company_id: f.company_id, company_code: f.company_code,
        customer_id: f.customer?.id || null, customer_name: f.customer?.name ?? null, customer_code: f.customer?.code ?? null,
        customer_po_no: f.customer_po_no || null, sale_person_name: f.sale_person_name || null,
        order_date: f.order_date, due_date: f.due_date || null,
        header_discount_type: f.header_discount_type, header_discount_value: f.header_discount_value,
        shipping_fee: f.shipping_fee, vat_rate: f.vat_rate, vat_included: f.vat_included, wht_rate: f.wht_rate,
        note: f.note || null,
      },
      lines: f.lines.filter((l) => l.product_name.trim() || l.sku).map((l) => {
        const m = meta[l.tempId];
        const g = m?.group ?? null;
        if (g && !g.id) newGroups[`new:${g.name}`] = g.name;
        return {
          prev_id: l.tempId,   // ย้ายรายการในรอบส่งตามบรรทัด (บรรทัดถูกเขียนใหม่ตอนบันทึก)
          sku: l.sku, product_name: l.product_name, qty: l.qty, unit: l.unit, unit_price: l.unit_price,
          discount_type: l.discount_type, discount_value: l.discount_value, note: l.note ?? null,
          mo_id: m?.mo_id ?? null, mo_no: m?.mo_no ?? null, due_date: m?.due_date ?? null,
          quote_id: m?.quote_id ?? null, quote_no: m?.quote_no ?? null,
          source: m?.mo_id ? "mo" : m?.quote_id ? "quote" : "manual",
          mo_group_id: g?.id ?? null, mo_group_key: g && !g.id ? `new:${g.name}` : null,
          quote_line_id: m?.quote_line_id ?? null, non_product: !l.sku && nonProductOf(l),
        };
      }),
    };
  };

  const save = async (openMo: boolean) => {
    if (!form) return;
    if (!form.customer?.name) { toast.error("เลือกลูกค้าก่อน"); return; }
    const unlinked = unlinkedLineNames(skuLines);
    if (unlinked.length) { toast.error(skuLinkErrorText(unlinked)); return; }
    setSaving(true);
    try {
      const body = { ...payload(form), open_mo: openMo };
      const res = form.id
        ? await apiFetch(`/api/so-orders/${form.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", ...body }) })
        : await apiFetch("/api/so-orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json(); if (!res.ok || j?.error) throw new Error(j?.error || "บันทึกไม่สำเร็จ");
      for (const m of Object.values(meta)) if (m.group?.id) rememberMoGroup({ id: m.group.id, name: m.group.name });
      for (const g of (j.new_groups ?? []) as { id: string; name: string }[]) rememberMoGroup(g);
      const op = j.opened as { created: number; linked: number } | undefined;
      toast.success(form.id ? "บันทึกแล้ว" : `สร้างใบสั่งขาย ${j.order_no ?? ""} แล้ว${op ? ` · เปิดใบสั่งผลิต ${op.created} ใบ · ผูกเดิม ${op.linked} ใบ` : ""}`);
      setForm(null); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  const act = async (id: string, body: Record<string, unknown>, okMsg: string) => {
    try {
      const res = await apiFetch(`/api/so-orders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await res.json(); if (!res.ok || j?.error) throw new Error(j?.error || "ทำรายการไม่สำเร็จ");
      toast.success(okMsg);
      setForm(null); setAskShip(null); setAskCancel(null); await load();
      return j as Record<string, unknown>;
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); return null; }
  };

  const cols: MiniColumn<Row>[] = [
    { key: "no", header: "เลขที่", width: "10rem", sortValue: (r) => r.order_no ?? "", sortLabel: "เลขที่",
      cell: (r) => <div><div className="font-mono text-[12px] font-semibold text-slate-700">{r.order_no ?? "—"}</div>
        {r.customer_po_no && <div className="text-[10px] text-slate-400">PO {r.customer_po_no}</div>}</div> },
    { key: "cust", header: "ลูกค้า", width: "minmax(12rem,1.6fr)", sortValue: (r) => r.customer_name ?? "", sortLabel: "ลูกค้า",
      cell: (r) => <div className="min-w-0"><div className="text-sm text-slate-700 truncate">{r.customer_name ?? "—"}</div>
        {r.sale_person_name && <div className="text-[10px] text-slate-400 truncate">ผู้ขาย {r.sale_person_name}</div>}</div> },
    { key: "group", header: "ชุด", width: "minmax(9rem,1fr)", sortValue: (r) => r.groups?.[0]?.name ?? "", sortLabel: "ชุด",
      cell: (r) => (r.groups?.length
        ? <div className="flex flex-col gap-0.5 min-w-0">{r.groups.map((g) => (
            <button key={g.id} onClick={(e) => { e.stopPropagation(); setGroupFilter(groupFilter === g.id ? "" : g.id); }} title="กรองตามชุดนี้"
              className="inline-flex max-w-full items-center gap-1 self-start rounded-full bg-teal-50 px-2 py-0.5 text-[10px] text-teal-800 hover:bg-teal-100">
              <Icon name="folders" /><span className="truncate">{g.name}</span></button>))}</div>
        : <span className="text-[10px] text-slate-300">ยังไม่จัดชุด</span>) },
    { key: "order", header: "วันที่สั่ง", width: "7rem", align: "center", sortValue: (r) => r.order_date, sortLabel: "วันที่สั่ง",
      cell: (r) => <span className="text-[12px] text-slate-500">{dayText(r.order_date)}</span> },
    { key: "due", header: "กำหนดส่ง", width: "7rem", align: "center", sortValue: (r) => r.due_date ?? "9999", sortLabel: "กำหนดส่ง",
      cell: (r) => {
        const can = canEdit && r.status !== "cancelled" && !r.merged_into_id;
        const label = r.due_date ? <span className="text-[12px] font-medium text-indigo-700">{dayText(r.due_date)}</span> : <span className="text-[10px] text-amber-600">ยังไม่ระบุ</span>;
        return can
          ? <button type="button" onClick={(e) => { e.stopPropagation(); openDueForRows([r]); }} title="ตั้งวันนัดส่ง · ลูกค้าเห็นในไลน์"
              className={`rounded-md px-1.5 py-0.5 ${r.due_date ? "hover:bg-indigo-50" : "border border-dashed border-amber-300 bg-amber-50 hover:bg-amber-100"}`}>{label}</button>
          : label;
      } },
    { key: "lines", header: "รายการ", width: "5rem", align: "right", sortValue: (r) => r.line_count, sortLabel: "จำนวนรายการ",
      cell: (r) => <span className="tabular-nums text-slate-600">{r.line_count}</span> },
    { key: "total", header: "ยอดรวม", width: "8rem", align: "right", sortValue: (r) => r.grand_total, sortLabel: "ยอดรวม",
      cell: (r) => priceHidden ? <span className="text-[10px] text-slate-300" title="ไม่มีสิทธิ์ดูราคา">—</span> : r.grand_total > 0 || r.status === "cancelled"
        ? <span className="tabular-nums text-slate-700">{money(r.grand_total)}</span>
        : <span className="text-[11px] text-amber-700" title="รายการยังไม่ใส่ราคา — เปิดใบแล้วกด “เติมจากราคาที่เคยขาย”">ยังไม่ใส่ราคา</span> },
    { key: "ship", header: "ส่งแล้ว", width: "7.5rem", align: "center", sortValue: (r) => (r.ship && r.line_count ? r.ship.done / r.line_count : 0), sortLabel: "ส่งแล้ว",
      cell: (r) => {
        if (r.status === "cancelled" || !r.ship) return <span className="text-[10px] text-slate-300">—</span>;
        const pct = r.ship.ordered > 0 ? Math.min(100, Math.round((r.ship.shipped / r.ship.ordered) * 100)) : 0;
        return <div className="w-full px-1" title={`ส่งแล้ว ${r.ship.shipped.toLocaleString("th-TH")} / ${r.ship.ordered.toLocaleString("th-TH")} ชิ้น`}>
          <div className={`text-[12px] tabular-nums ${r.ship.done === r.line_count ? "text-emerald-700" : r.ship.done || r.ship.partial ? "text-amber-700" : "text-slate-500"}`}>{r.ship.done}/{r.line_count} รายการ</div>
          <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
        </div>;
      } },
    { key: "path", header: t("เส้นทางเอกสาร", "Document path"), width: "9rem", align: "center",
      sortValue: (r) => DOC_STUCK_FILTERS.findIndex((x) => x.key === paths[r.id]?.stuck), sortLabel: t("ค้างอยู่ขั้น", "Stuck at"),
      cell: (r) => (r.merged_into_id || r.status === "cancelled" ? <span className="text-[10px] text-slate-300">—</span> : <SoDocPathStrip path={paths[r.id]} />) },
    { key: "print", header: "พิมพ์", width: "6.5rem", align: "center",
      cell: (r) => (r.status === "cancelled" || r.merged_into_id ? <span className="text-[10px] text-slate-300">—</span> : <DocPrintChip state={lockStates.get(r.id)} />) },
    { key: "status", header: "สถานะ", width: "7rem", align: "center", sortValue: (r) => ST[r.status]?.label ?? r.status, sortLabel: "สถานะ",
      cell: (r) => {
        if (r.merged_into_id) return <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 whitespace-nowrap">{t("รวมเข้า", "Merged into")} {rows.find((x) => x.id === r.merged_into_id)?.order_no ?? t("ใบอื่น", "another order")}</span>;
        const part = r.status === "confirmed" && r.ship && (r.ship.done > 0 || r.ship.partial > 0);
        return <span className={`text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap ${part ? "bg-amber-100 text-amber-800" : "text-white"}`} style={part ? undefined : { backgroundColor: ST[r.status]?.color ?? "#94a3b8" }}>
          {part ? "ส่งบางส่วน" : ST[r.status]?.label ?? r.status}</span>;
      } },
  ];
  const selectedRows = rows.filter((r) => selected.has(r.id));
  const canMergeSel = selectedRows.length >= 2 && selectedRows.every((r) => r.status === "confirmed")
    && new Set(selectedRows.map((r) => `${r.customer_code ?? r.customer_name}|${r.company_code ?? ""}`)).size === 1;
  const sameCustSel = selectedRows.length >= 1 && new Set(selectedRows.map((r) => r.customer_code ?? r.customer_name)).size === 1;

  const calDocs: CalDoc[] = shown.map((r) => ({
    id: r.id, no: r.order_no, sub: r.customer_name, date: (r.due_date || r.order_date).slice(0, 10),
    amount: r.grand_total, color: ST[r.status]?.color ?? "#94a3b8", approx: !r.due_date,
  }));

  if (!canView) return <PlaygroundShell><AccessDenied message="คุณยังไม่มีสิทธิ์ดูใบสั่งขาย (so.view)" /></PlaygroundShell>;

  return (
    <PlaygroundShell>
    <div className="max-w-[1500px] mx-auto px-5 py-5 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold text-slate-800">🧾 ใบสั่งขาย</h1>
          <p className="text-sm text-slate-500 mt-0.5">ลูกค้าสั่งของ → เปิดใบสั่งผลิต → ส่งของ → ออกใบขาย · ดึงรายการจากใบเสนอราคา/ใบสั่งผลิตได้</p>
          {priceHidden && canEdit && (
            <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800">
              <Icon name="lock" /> {t("ซ่อนราคา — คุณยังไม่มีสิทธิ์ \"ดูราคาใบสั่งขาย\" จึงสร้าง/แก้รายการไม่ได้ · ขอให้หัวหน้าหรือแอดมินเปิดสิทธิ์ให้", "Prices hidden — you don't have the \"Sales order prices\" permission, so you can't create or edit lines · ask a manager or admin to grant it")}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex bg-slate-100 rounded-lg p-0.5">
            <button onClick={() => setView("table")} className={`px-3 py-1.5 rounded-md text-sm font-medium ${view === "table" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>▦ ตาราง</button>
            <button onClick={() => setView("batch")} title="ความคืบหน้าเป็นชุด (กลุ่มใบสั่งงาน)"
              className={`px-3 py-1.5 rounded-md text-sm font-medium inline-flex items-center gap-1 ${view === "batch" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}><Icon name="folders" /> ตามชุด</button>
            <button onClick={() => setView("calendar")} className={`px-3 py-1.5 rounded-md text-sm font-medium ${view === "calendar" ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}>📅 ปฏิทิน</button>
          </div>
          {canEdit && view === "table" && (
            <button onClick={() => setHintsOpen((v) => !v)} title={t("รวมใบที่เปิดแยกกันให้เป็นใบเดียว — ดูใบที่น่ารวม หรือติ๊กเลือกในตารางแล้วกด “รวมเป็นใบเดียว”", "Merge separate orders into one — see suggestions, or tick rows and press “Merge into one”")}
              className={`h-9 px-3 inline-flex items-center gap-1.5 text-sm rounded-lg border ${hintsOpen ? "bg-sky-600 text-white border-sky-600" : mergeHints.length ? "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
              <Icon name="documents" /> {t("รวมใบ", "Merge")}{mergeHints.length > 0 && <span className={`rounded-full px-1.5 text-[11px] font-semibold ${hintsOpen ? "bg-white/25" : "bg-sky-600 text-white"}`}>{mergeHints.length}</span>}
            </button>
          )}
          <button onClick={() => void load()} className="h-9 px-3 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">⟳</button>
          {canEditLines && <button onClick={() => setBatchOpen(true)} title="ลงออเดอร์ทีละหลายรายการ + จับชุด (วางจาก Excel / เลือกหลายตัว / ทั้งรุ่น / ใบเสนอราคา / ใบสั่งผลิต)"
            className="h-9 px-4 inline-flex items-center gap-1.5 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"><Icon name="list" /> เพิ่มหลายรายการ</button>}
          {canEditLines && <button onClick={openNew} className="h-9 px-3 text-sm border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50">＋ สร้างทีละใบ</button>}
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        <button onClick={() => setStatus("")} className={`h-8 px-3 text-sm rounded-lg border ${status === "" ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200"}`}>ทั้งหมด ({rows.filter((r) => !r.merged_into_id).length})</button>
        {Object.entries(ST).map(([k, v]) => (counts.get(k) ?? 0) > 0 && (
          <button key={k} onClick={() => setStatus(status === k ? "" : k)}
            className={`h-8 px-3 text-sm rounded-lg border ${status === k ? "text-white border-transparent" : "bg-white text-slate-600 border-slate-200"}`}
            style={status === k ? { backgroundColor: v.color } : undefined}>{v.label} ({counts.get(k)})</button>
        ))}
        {rows.some(needsDue) && (
          <button onClick={() => setNoDue(!noDue)} title="ใบที่ยืนยันแล้วแต่ยังไม่ใส่วันนัดส่ง (ลูกค้าจะไม่เห็นในตารางส่งงานในไลน์)"
            className={`h-8 px-3 inline-flex items-center gap-1 text-sm rounded-lg border ${noDue ? "bg-amber-500 text-white border-amber-500" : "bg-white text-amber-700 border-amber-200"}`}>
            <Icon name="calendar" /> ยังไม่ใส่วันนัดส่ง ({rows.filter(needsDue).length})</button>
        )}
        <button onClick={() => setUnprinted(!unprinted)} title="ใบสั่งขายที่ยังไม่ได้พิมพ์ให้ลูกค้า (พิมพ์แล้วจะล็อกไม่ให้แก้)"
          className={`h-8 px-3 inline-flex items-center gap-1 text-sm rounded-lg border ${unprinted ? "bg-slate-700 text-white border-slate-700" : "bg-white text-slate-600 border-slate-200"}`}>
          <Icon name="print" /> ยังไม่พิมพ์ ({rows.filter((r) => r.status !== "cancelled" && !r.merged_into_id && !lockStates.get(r.id)?.printed).length})</button>
        {Object.keys(paths).length > 0 && <span className="ml-2 inline-flex items-center gap-1 text-[11px] text-slate-400"><Icon name="route" /> {t("ค้างอยู่ขั้น", "Stuck at")}:</span>}
        {DOC_STUCK_FILTERS.map((f) => {
          const n = pathIds.filter((id) => paths[id]?.stuck === f.key).length;
          return (n > 0 || stuck === f.key) && (
            <button key={f.key} onClick={() => setStuck(stuck === f.key ? "" : f.key)}
              className={`h-8 px-3 text-sm rounded-lg border ${stuck === f.key ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200"}`}>{t(f.label, f.label_en)} ({n})</button>);
        })}
        {pathErr && <span className="text-[11px] text-rose-600">{t("โหลดเส้นทางเอกสารไม่สำเร็จ", "Couldn't load document paths")}</span>}
        {groupChips.length > 0 && <span className="ml-2 text-[11px] text-slate-400">ชุด:</span>}
        {groupChips.map((g) => (
          <button key={g.id} onClick={() => setGroupFilter(groupFilter === g.id ? "" : g.id)}
            className={`h-8 px-3 inline-flex items-center gap-1 text-sm rounded-lg border ${groupFilter === g.id ? "bg-teal-700 text-white border-teal-700" : "bg-white text-slate-600 border-slate-200"}`}>
            <Icon name="folders" /> {g.name} ({g.n})</button>
        ))}
      </div>

      {/* ใบที่น่ารวม (เจ้าของเลือก 2026-12-11): ลูกค้า+สาขา+บริษัทเดียวกัน · ยังไม่ส่ง · ห่างกันไม่เกิน 30 วัน — ดูตัวอย่างก่อนรวมทุกครั้ง */}
      {canEdit && view === "table" && hintsOpen && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm text-sky-900">
            <Icon name="documents" /><b className="font-medium">{t("ใบที่น่ารวม", "Suggested merges")}</b>
            <span className="text-[12px] text-sky-700">{t("ลูกค้า สาขา และบริษัทเดียวกัน · ยังไม่ส่งของ · เปิดห่างกันไม่เกิน 30 วัน · ใบหลัก = เลขน้อยสุด ใบอื่นเก็บเลขเดิม", "Same customer, branch and company · nothing shipped · opened within 30 days · main = lowest number, others keep theirs")}</span>
            <button onClick={() => setHintsOpen(false)} className="ml-auto h-7 rounded-md px-2 text-xs text-sky-700 hover:bg-sky-100">{t("ปิด", "Close")}</button>
          </div>
          {mergeHints.length === 0 ? <div className="rounded-lg bg-white px-3 py-3 text-sm text-slate-500">{t("ตอนนี้ไม่มีใบที่น่ารวม — ติ๊กเลือกใบในตาราง (2 ใบขึ้นไป) แล้วกด “รวมเป็นใบเดียว” ได้เสมอ", "No suggestions right now — you can always tick 2+ rows and press “Merge into one”")}</div>
            : mergeHints.map((h) => (
            <div key={h.ids.join(",")} className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-100 bg-white px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate text-slate-800">{h.customer_name ?? "—"}</div>
                <div className="mt-0.5 flex flex-wrap gap-1">{h.order_nos.map((no, i) => <span key={no} className={`rounded px-1.5 py-0.5 font-mono text-[11px] ${i === 0 ? "bg-sky-100 text-sky-800" : "bg-slate-100 text-slate-600"}`}>{no}</span>)}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{h.ids.length} {t("ใบ", "orders")} · {h.lines} {t("รายการ", "lines")} · {h.order_date ? dayText(h.order_date) : "—"}{h.last_date && h.last_date !== h.order_date ? ` – ${dayText(h.last_date)}` : ""}{h.zero_price ? ` · ${h.zero_price} ${t("ใบยังไม่ใส่ราคา", "without prices")}` : ""}</div>
              </div>
              <button onClick={() => setMergeIds(h.ids)} className="h-8 shrink-0 rounded-lg bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-700">{t("ดูตัวอย่างก่อนรวม", "Preview merge")}</button>
            </div>
          ))}
        </div>
      )}
      {view === "table" && selected.size > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm shadow-sm">
          <span className="font-medium text-slate-700">เลือก {selected.size} ใบ</span>
          {canEdit && <button disabled={!canMergeSel} onClick={() => setMergeIds([...selected])} title={canMergeSel ? "" : "รวมได้เฉพาะใบที่ยังไม่ส่ง ลูกค้าและบริษัทเดียวกัน อย่างน้อย 2 ใบ"}
            className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40">รวมเป็นใบเดียว</button>}
          {canShip && <button disabled={!sameCustSel || selectedRows.some((r) => r.status === "cancelled")} onClick={() => setBillFor([...selected])} title={sameCustSel ? "" : "ใบขาย 1 ใบต้องเป็นลูกค้าเดียวกัน"}
            className="h-8 rounded-lg border border-emerald-300 px-3 text-xs text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"><Icon name="receipt" /> เปิดใบขายรวม</button>}
          {canEdit && <button disabled={selectedRows.every((r) => r.status === "cancelled" || !!r.merged_into_id)} onClick={() => openDueForRows(selectedRows)}
            className="h-8 rounded-lg border border-indigo-200 px-3 text-xs text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"><Icon name="calendar" /> ตั้งวันนัดส่ง</button>}
          <button onClick={() => setSelected(new Set())} className="ml-auto h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">ล้างที่เลือก</button>
        </div>
      )}

      {loading ? <LoadingState />
        : view === "table" ? (
        <MiniTable rows={shown} rowKey={(r) => r.id} columns={cols}
          selectable={canEdit || canShip} selected={selected} onSelectedChange={setSelected}
          title="🧾 ใบสั่งขาย" countUnit="ใบ" onRowClick={(r) => void openRow(r)}
          layout={isPhone ? "cards" : "table"}
          renderCard={(r) => (
            <div className="space-y-1.5 p-3">
              <div className="flex items-center gap-2"><span className="font-mono text-[12px] font-semibold text-slate-700">{r.order_no ?? "—"}</span>
                <span className="ml-auto text-[11px] text-slate-500">{r.due_date ? `${t("ส่ง", "Due")} ${dayText(r.due_date)}` : dayText(r.order_date)}</span></div>
              <div className="truncate text-sm text-slate-700">{r.customer_name ?? "—"}</div>
              {r.merged_into_id || r.status === "cancelled"
                ? <div className="text-[11px] text-slate-400">{r.merged_into_id ? `${t("รวมเข้า", "Merged into")} ${rows.find((x) => x.id === r.merged_into_id)?.order_no ?? ""}` : t("ยกเลิกแล้ว", "Cancelled")}</div>
                : <SoDocPathStrip path={paths[r.id]} full />}
            </div>
          )}
          searchText={(r) => `${r.order_no ?? ""} ${r.customer_name ?? ""} ${r.customer_po_no ?? ""}`}
          searchPlaceholder="ค้นหา เลขที่ / ลูกค้า / PO ลูกค้า"
          searchValue={search} onSearchChange={setSearch}
          emptyText={groupFilter ? "ไม่มีใบสั่งขายในชุดนี้" : "ยังไม่มีใบสั่งขาย — กด “เพิ่มหลายรายการ” หรือ “สร้างทีละใบ”"}
          footnote="กดแถวเพื่อเปิดใบ · ใบที่เปิดใบสั่งผลิตแล้วจะมีป้าย 🏭 · กดป้ายชุดเพื่อกรอง" />
      ) : view === "batch" ? (
        <SoBatchView groupFilter={groupFilter} canEdit={canEdit} canShip={canShip} reloadKey={reloadKey} onChanged={() => void load()}
          onOpenOrder={(id) => void openRow(rows.find((x) => x.id === id) ?? { id })} />
      ) : (
        <DocCalendar docs={calDocs} cursor={cursor} onCursor={setCursor} onPick={(id) => { const r = rows.find((x) => x.id === id); if (r) void openRow(r); }}
          hint="วางใบตามกำหนดส่ง · ใบที่ยังไม่ใส่กำหนดส่ง (~) วางตามวันที่สั่ง" />
      )}

      <SoBillMatchModal orderId={billMatch?.id ?? null} orderNo={billMatch?.no} canApply={canLinkBills}
        onClose={() => setBillMatch(null)}
        onApplied={() => { const id = billMatch?.id; if (id && form?.id === id) void openRow({ id }); void load(); }} />
      {/* ── ฟอร์มใบสั่งขาย ─────────────────────────────── */}
      <ERPModal open={!!form} onClose={() => !saving && setForm(null)} size="xl"
        title={form?.id ? `🧾 ใบสั่งขาย ${form.order_no ?? ""}` : "🧾 สร้างใบสั่งขาย"}
        footer={form ? <>
          <span className="mr-auto inline-flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            {form.status === "cancelled" ? "ใบนี้ถูกยกเลิกแล้ว" : form.mo_opened_at ? "เปิดใบสั่งผลิตให้แล้ว" : "ยังไม่เปิดใบสั่งผลิต"}
            {form.id && !editing && <PrintHistoryBadge docType="so_order" docId={form.id} label="ใบเช็ก" />}
            {lineEditable && unlinkedCount > 0 && <span className="inline-flex items-center gap-1 font-medium text-rose-600"><Icon name="link" /> ยังผูก SKU ไม่ครบ {unlinkedCount} รายการ — บันทึกไม่ได้</span>}
          </span>
          {form.id && canCancel && form.status !== "cancelled" && (
            <button onClick={() => setAskCancel(form)} className="h-9 px-3 text-sm border border-rose-200 text-rose-600 rounded-lg hover:bg-rose-50">⊘ ยกเลิกใบ</button>
          )}
          {form.id && canShip && form.status === "confirmed" && (
            <button onClick={() => setAskShip(form)} className="h-9 px-3 text-sm border border-emerald-200 text-emerald-700 rounded-lg hover:bg-emerald-50">🚚 ส่งแล้ว</button>
          )}
          {form.id && canEdit && form.status !== "cancelled" && (
            <button onClick={() => void act(form.id!, { action: "open_mo" }, "เปิด/ผูกใบสั่งผลิตให้แล้ว")} className="h-9 px-3 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">🏭 เปิดใบสั่งผลิต</button>
          )}
          {form.id && !editing && form.status !== "cancelled" && (
            <button onClick={() => setBillMatch({ id: form.id!, no: form.order_no ?? null })} title="ผูกใบขาย (บิล) เข้ารายการ — อัปเดตใบสั่งขายและใบสั่งผลิตพร้อมกัน"
              className="h-9 px-3 inline-flex items-center gap-1.5 text-sm border border-violet-200 text-violet-700 rounded-lg hover:bg-violet-50"><Icon name="refresh" /> อัปเดตสถานะ</button>
          )}
          {form.id && !editing && form.status !== "cancelled" && !priceHidden && (
            <a href={`/print/so-order/${form.id}`} target="_blank" rel="noopener noreferrer" title="ใบสั่งขายฉบับให้ลูกค้า — พิมพ์/บันทึก PDF แล้วใบนี้จะล็อกไม่ให้แก้"
              className="h-9 px-3 inline-flex items-center gap-1.5 text-sm border border-blue-200 text-blue-700 rounded-lg hover:bg-blue-50"><Icon name="print" /> พิมพ์ใบสั่งขาย</a>
          )}
          {form.id && !editing && (
            <a href={`/print/so-order-status/${form.id}`} target="_blank" rel="noopener noreferrer" title="ใบไว้เดินเช็กของจริง — ระบบบอกขั้นไหน · ติ๊กขั้นที่เห็นจริง · นับได้กี่ชิ้น"
              className="h-9 px-3 inline-flex items-center gap-1.5 text-sm border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50"><Icon name="print" /> พิมพ์ใบเช็กสถานะ</a>
          )}
          {form.id && editing && (
            /* ทิ้งที่แก้ไว้ → โหลดใบเดิมกลับมาเป็นหน้าอ่าน */
            <button onClick={() => void openRow({ id: form.id! })} disabled={saving} className="h-9 px-3 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">ยกเลิกการแก้</button>
          )}
          <button onClick={() => setForm(null)} disabled={saving} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">ปิด</button>
          {canEditLines && form.status !== "cancelled" && !(form.id && !editing && locked) && (form.id && !editing ? (
            <button onClick={() => setEditing(true)} className="h-9 px-4 inline-flex items-center gap-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700">
              <Icon name="edit" /> แก้ไขรายการ
            </button>
          ) : (
            <button onClick={() => void save(!form.id)} disabled={saving} className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? "กำลังบันทึก…" : form.id ? "บันทึก" : "บันทึก + เปิดใบสั่งผลิต"}
            </button>
          ))}
        </> : null}>
        {form && form.id && !editing && form.status !== "cancelled" && (
          <div className="mb-3"><DocLockBanner lock={formLock} docNo={form.order_no} onDuplicate={canEdit ? duplicateForm : undefined}
            onChanged={() => setLockReload((n) => n + 1)} /></div>
        )}
        {form && form.id && !editing && (
          <SoDocPathPanel className="mb-3" orderId={form.id} reloadKey={reloadKey} actions={{
            mo: canEdit && form.status !== "cancelled" ? { label: "เปิดใบสั่งผลิต", label_en: "Open production", onClick: () => void act(form.id!, { action: "open_mo" }, "เปิด/ผูกใบสั่งผลิตให้แล้ว") } : null,
            ship: canShip && form.status === "confirmed" ? { label: "เปิดใบขาย/ส่งของ", label_en: "Invoice & ship", onClick: () => setBillFor([form.id!]) } : null,
          }} />
        )}
        {form && form.id && !editing && (
          <SoOrderReadView
            header={{
              companyName: companies.find((c) => c.company_code === form.company_code)?.name ?? form.company_code,
              customerName: form.customer?.name ?? "", orderDate: form.order_date, dueDate: form.due_date,
              poNo: form.customer_po_no, salePerson: form.sale_person_name, note: form.note, status: form.status,
            }}
            lines={form.lines} meta={meta} totals={totals}
            canOpenMo={canEdit && form.status !== "cancelled"}
            onOpenMo={() => void act(form.id!, { action: "open_mo" }, "เปิด/ผูกใบสั่งผลิตให้แล้ว")}
            orphanMos={orphanMos}
            onSetDue={canEdit && form.status !== "cancelled" ? openDueForForm : undefined}
            onLinkMo={canEdit && form.status !== "cancelled" ? (l) => setLinkFor({ tempId: l.tempId, sku: l.sku ?? null, name: l.product_name, mode: "read" }) : undefined}
            onOpenLineMo={canEdit && form.status !== "cancelled" ? (l) => void lineAct({ action: "open_mo", line_id: l.tempId }, `เปิดใบสั่งผลิตให้ ${l.sku ?? l.product_name} แล้ว`) : undefined}
            onUnlinkMo={canEdit && form.status === "confirmed" ? (mo) => setUnlinkMo(mo) : undefined}
            onBill={canShip && form.status !== "cancelled" ? () => setBillFor([form.id!]) : undefined}
            hidePrices={priceHidden}
            onFillPrices={canEditLines && form.status !== "cancelled" ? () => void tidy({ action: "fill_prices", id: form.id }).then((j) => {
              toast.success(`เติมราคา ${j.filled} รายการ${j.missing ? ` · อีก ${j.missing} รายการไม่เคยมีราคา ต้องพิมพ์เอง` : ""}`);
              void openRow({ id: form.id! }); void load();
            }).catch((e) => toast.error(e instanceof Error ? e.message : "เติมราคาไม่สำเร็จ")) : undefined}
            mergedLines={mergedLines}
            onUnmerge={canEdit ? () => setAskUnmerge(true) : undefined} />
        )}
        {form && form.id && !editing && form.status !== "cancelled" && (
          <SoRoundsPanel orderId={form.id} orderNo={form.order_no} canEdit={canEdit} canShip={canShip}
            lines={form.lines.filter((l) => l.product_name.trim() || l.sku).map((l) => ({ id: l.tempId, sku: l.sku ?? null, product_name: l.product_name, qty: Number(l.qty) || 0,
              unit_price: Number(l.unit_price) || 0, discount_type: l.discount_type, discount_value: Number(l.discount_value) || 0, stage: meta[l.tempId]?.stage ?? null }))}
            onChanged={() => { void openRow({ id: form.id! }); void load(); }} />
        )}
        {form && form.id && !editing && <CustomerFilesPanel soOrderId={form.id} partnerId={form.customer?.id ?? null} />}
        {form && form.id && !editing && <VectorFilesSoPanel soOrderId={form.id} customerId={form.customer?.id ?? null} />}
        {form && (!form.id || editing) && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <label className="block"><span className="text-[11px] text-slate-500">บริษัท (ชุดเลขเอกสาร)</span>
                <select value={form.company_code} onChange={(e) => { const c = companies.find((x) => x.company_code === e.target.value); setForm({ ...form, company_code: e.target.value, company_id: c?.id ?? null, vat_rate: vatRateForCompany(c), vat_included: c?.vat_registered === false ? false : form.vat_included }); }}
                  disabled={!!form.id} className="w-full h-9 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50">
                  <option value="">— เลือกบริษัท —</option>
                  {companies.map((c) => <option key={c.id} value={c.company_code}>{c.name}</option>)}
                </select>
              </label>
              <label className="block"><span className="text-[11px] text-slate-500">วันที่สั่ง</span>
                <div className="mt-0.5"><DateInput value={form.order_date} onChange={(v) => setForm({ ...form, order_date: v })} /></div></label>
              <label className="block" title="ใส่แล้วใบสั่งผลิตที่เปิดให้จะใช้กำหนดส่งนี้"><span className="text-[11px] text-slate-500">กำหนดส่ง</span>
                <div className="mt-0.5"><DateInput value={form.due_date} onChange={(v) => setForm({ ...form, due_date: v })} /></div></label>
              <label className="block"><span className="text-[11px] text-slate-500">เลข PO ลูกค้า</span>
                <input value={form.customer_po_no} onChange={(e) => setForm({ ...form, customer_po_no: e.target.value })} placeholder="ถ้ามี"
                  className="w-full h-9 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg" /></label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <div><span className="text-[11px] text-slate-500">ลูกค้า *</span>
                <div className="mt-0.5"><CustomerPicker value={form.customer} onChange={(v) => setForm({ ...form, customer: v })} /></div>
              </div>
              <label className="block"><span className="text-[11px] text-slate-500">ผู้ขาย</span>
                <input value={form.sale_person_name} onChange={(e) => setForm({ ...form, sale_person_name: e.target.value })}
                  className="w-full h-9 mt-0.5 px-2 text-sm border border-slate-200 rounded-lg" /></label>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] text-slate-500">ดึงรายการเข้าใบนี้:</span>
              <button onClick={() => setSrcOpen("quote")} className="h-8 px-3 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">📄 จากใบเสนอราคา</button>
              <button onClick={() => setSrcOpen("mo")} className="h-8 px-3 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">🏭 จากใบสั่งผลิต</button>
              <span className="text-[10px] text-slate-400">ดึงจากใบสั่งผลิต = ผูกใบนั้นเข้าใบสั่งขายให้เลย (ไม่เปิดใบใหม่ซ้ำ)</span>
              {form.status !== "cancelled" && form.lines.length > 0 && (
                <div className="ml-auto flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">ทุกรายการเข้าชุด</span>
                  <div className="w-56"><MoGroupPicker size="sm" value={null} placeholder="เลือกชุด…" onChange={(g) => setLineGroup(form.lines.map((l) => l.tempId), g)} /></div>
                </div>
              )}
            </div>

            {/* ตารางแน่น 1 แถว/รายการ — กดแถวเพื่อเปลี่ยนสินค้า/สี (ของกลาง layout="compact") */}
            <SOLineEditor lines={form.lines} onChange={(lines) => setForm({ ...form, lines })} layout="compact" readonly={form.status === "cancelled"} extraColumns={groupColumn}
              rowBelow={skuRowBelow} rowTone={(l) => (lineEditable && lineNeedsSku({ sku: l.sku, non_product: nonProductOf(l) }) && (l.product_name.trim() || l.sku) ? "danger" : null)} />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-2">
                <VatModeToggle rate={form.vat_rate} included={form.vat_included} companyNoVat={companyNoVat} disabled={form.status === "cancelled"}
                  onChange={(v) => setForm({ ...form, vat_rate: v.rate, vat_included: v.included })} />
                <div className="grid grid-cols-2 gap-2">
                  <label className="block"><span className="text-[11px] text-slate-500">ค่าส่ง</span>
                    <input type="number" value={form.shipping_fee} onChange={(e) => setForm({ ...form, shipping_fee: Number(e.target.value) || 0 })}
                      className="w-full h-9 mt-0.5 px-2 text-sm text-right border border-slate-200 rounded-lg" /></label>
                  <label className="block"><span className="text-[11px] text-slate-500">ส่วนลดท้ายบิล</span>
                    <input type="number" value={form.header_discount_value} onChange={(e) => setForm({ ...form, header_discount_value: Number(e.target.value) || 0 })}
                      className="w-full h-9 mt-0.5 px-2 text-sm text-right border border-slate-200 rounded-lg" /></label>
                </div>
                <label className="block"><span className="text-[11px] text-slate-500">หมายเหตุ</span>
                  <textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} rows={2}
                    className="w-full mt-0.5 px-2 py-1.5 text-sm border border-slate-200 rounded-lg" /></label>
              </div>
              <SalesTotalsPreview result={totals} />
            </div>
          </div>
        )}
      </ERPModal>

      {/* ── เลือกเอกสารต้นทาง (ตัวเลือกกลาง) ───────────────── */}
      {srcOpen === "quote" && <SourceDocPickerModal open mode="so_quote" onClose={() => setSrcOpen(null)} onConfirm={onQuotesPicked} />}
      {srcOpen === "mo" && <MoMultiPickerModal open scope="open" title="ดึงจากใบสั่งผลิต" onClose={() => setSrcOpen(null)} onConfirm={(p) => void onMosPicked(p)}
        exclude={Object.values(meta).map((m) => m.mo_no).filter((x): x is string => !!x)} />}
      {/* ผูกใบสั่งผลิตให้รายการเดียว — ตัวเลือกใบงานกลาง โหมดใบเดียว · ค้นรหัสสินค้าของรายการให้ก่อน */}
      {linkFor && <MoMultiPickerModal open single scope="open" initialQuery={linkFor.sku ?? ""}
        title={`ผูกใบสั่งผลิตให้ ${linkFor.sku ?? linkFor.name}`} confirmLabel={linkBusy ? "กำลังผูก…" : "ผูกใบนี้"}
        description="เลือกใบสั่งผลิตที่ทำรายการนี้ (รหัสสินค้าต้องตรงกัน) — ใบที่มีป้าย “ผูก SO… แล้ว” เป็นของใบสั่งขายอื่น"
        onClose={() => !linkBusy && setLinkFor(null)} onConfirm={(rows) => void onLinkPicked(rows[0])}
        exclude={Object.values(meta).map((m) => m.mo_no).filter((x): x is string => !!x)} />}

      {/* ── ลงออเดอร์ทีละหลายรายการ + จับชุด (ของกลาง) ───── */}
      {batchOpen && <OrderBatchEntryModal open onClose={() => setBatchOpen(false)} onSaved={() => void load()} />}

      {/* ── ส่งแล้ว: ออกใบขายให้เลยไหม ─────────────────── */}
      <ERPModal open={!!askShip} onClose={() => setAskShip(null)} size="sm" title="🚚 ยืนยันว่าส่งของแล้ว"
        footer={<>
          <button onClick={() => setAskShip(null)} className="h-9 px-4 text-sm border border-slate-200 rounded-lg">ยกเลิก</button>
          <button onClick={() => askShip && void act((askShip as { id: string }).id, { action: "ship", create_invoice: false }, "บันทึกว่าส่งแล้ว")}
            className="h-9 px-3 text-sm border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50">แค่ติ๊กว่าส่งแล้ว</button>
          <button onClick={() => askShip && void act((askShip as { id: string }).id, { action: "ship", create_invoice: true }, "ส่งแล้ว + ออกใบขาย (จัดส่ง · ตัดสต็อก) ให้แล้ว").then((j) => {
            if (j?.warning) toast.error(String(j.warning));
            const mos = (j?.mos ?? []) as ShipResult["mos"];
            if (j && mos.length) setShipResult({ invoice_id: (j.invoice_so_id as string) ?? null, so_number: null, mos });
          })}
            className="h-9 px-4 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700">ส่งแล้ว + ออกใบขายให้เลย</button>
        </>}>
        <p className="text-sm text-slate-600">เลือกว่าจะให้ระบบ <b>ออกใบขาย/บิลให้เลย</b> (คัดลอกรายการจากใบสั่งขายไปตั้งใบขายใหม่) หรือ <b>แค่ติ๊กว่าส่งแล้ว</b> แล้วไปออกใบขายเองที่หน้าใบขาย</p>
        <p className="text-[11px] text-slate-400 mt-2">ออกใบขายให้เลย = ใบขายถูกยืนยันและ “จัดส่งแล้ว” ทันที → ตัดของออกจากคลังสินค้าสำเร็จ · จะมีลิงก์ 🧾 ใบขาย ให้กดข้ามไปดูได้จากรายการ</p>
      </ERPModal>

      {/* ── จัดระเบียบ: รวมใบ / เปิดใบขาย / ผลส่งของ / แยกคืน ── */}
      <SoDueEditor open={!!dueFor} title={dueFor?.title ?? ""} subtitle={dueFor?.subtitle} value={dueFor?.value ?? null} baseDate={dueFor?.baseDate}
        moHint={dueFor?.moHint ?? null} onClose={() => setDueFor(null)}
        onSave={async (d, sync) => { const f = dueFor; if (!f) return false; const ok = await saveDue(f.items(d), sync, f.label(d)); if (ok) setSelected(new Set()); return ok; }} />
      <SoMergeModal ids={mergeIds} onClose={() => setMergeIds(null)}
        onDone={(r) => { setMergeIds(null); setSelected(new Set()); void load(); void openRow({ id: r.id }); }} />
      <SoBillModal open={!!billFor} orderIds={billFor ?? []} onClose={() => setBillFor(null)}
        onDone={() => { setSelected(new Set()); void load(); if (form?.id) void openRow({ id: form.id }); }} />
      <ERPModal open={!!shipResult} onClose={() => setShipResult(null)} size="md" title="🚚 ส่งของแล้ว"
        footer={<button onClick={() => setShipResult(null)} className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg">เสร็จ</button>}>
        {shipResult && <ShipResultPanel r={shipResult} />}
      </ERPModal>
      <ConfirmDialog open={askUnmerge} onClose={() => setAskUnmerge(false)}
        onConfirm={() => form?.id && void tidy({ action: "unmerge", id: form.id }).then((j) => {
          const rs = (j.restored ?? []) as { to: string }[];
          toast.success(`แยกคืนแล้ว ${rs.length} ใบ: ${rs.map((x) => x.to).join(", ")}`);
          setAskUnmerge(false); void openRow({ id: form.id! }); void load();
        }).catch((e) => toast.error(e instanceof Error ? e.message : "แยกคืนไม่สำเร็จ"))}
        title="แยกคืนเป็นใบเดิม?" confirmText="แยกคืน"
        message="รายการที่รวมมาจะกลับไปอยู่ใบเดิม (ใบสั่งผลิตย้ายตาม) · ใบเดิมได้เลขเดิมถ้ายังว่าง ไม่งั้นได้เลขใหม่ · ราคาที่เติมไว้ยังอยู่ · รายการที่ส่งของไปแล้วแยกคืนไม่ได้" />

      <ConfirmDialog open={!!askCancel} onClose={() => setAskCancel(null)}
        onConfirm={() => askCancel && void act((askCancel as { id: string }).id, { action: "cancel" }, "ยกเลิกใบแล้ว")}
        title="ยกเลิกใบสั่งขาย?" variant="danger" confirmText="ยกเลิกใบ"
        message="ใบจะถูกทำเครื่องหมายว่ายกเลิก (ไม่ลบทิ้ง) · ใบสั่งผลิตที่เปิดไปแล้วจะไม่ถูกยกเลิกให้อัตโนมัติ — ต้องไปจัดการที่ใบสั่งผลิตเอง" />

      <ConfirmDialog open={!!unlinkMo} onClose={() => !linkBusy && setUnlinkMo(null)} loading={linkBusy}
        onConfirm={() => { const x = unlinkMo; if (x) void lineAct({ action: "unlink_mo", mo_id: x.id }, `เลิกผูก ${x.mo_no} แล้ว`).then((ok) => { if (ok) setUnlinkMo(null); }); }}
        title={`เลิกผูก ${unlinkMo?.mo_no ?? ""} ออกจากใบนี้?`} variant="danger" confirmText="เลิกผูก"
        message="ใบสั่งผลิตยังอยู่ (ไม่ถูกลบ/ยกเลิก) แค่ไม่นับเป็นของรายการนี้แล้ว · ผูกกลับได้ด้วยปุ่ม “ผูกใบที่มี” · ถ้าเป็นงานลูกค้า ควรผูกใบสั่งขายที่ถูกต้องให้ใบผลิตนั้นต่อ" />
    </div>
    </PlaygroundShell>
  );
}
