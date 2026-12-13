"use client";
/**
 * ใบเสนอราคาในใบงานออกแบบ — ทำ / แก้ / ดู ได้ในป๊อปเดียว เป็นตาราง (เจ้าของเลือก 2026-12-13 ข้อ 1 · 2 · 3 · 4 · 7 · 9)
 *
 * เปิดได้ 2 แบบ:
 *   { kind: "new" }  = ทำใบใหม่ในใบงานเลย (ไม่ต้องผ่านตะกร้า)
 *     - ดึงจากใบล่าสุดของงานนี้ให้อัตโนมัติ: ลูกค้า + รายการ + รูป + ตัวเลือก + ราคา (ข้อ 1) · fromQuotationId = ดึงจากใบที่ระบุ
 *     - ไม่มีใบเก่า = ดึงจากรอบเสนอราคาครั้งล่าสุด · fromBatch = ดึงจากครั้งที่ระบุ · ปุ่ม "ดึงจากรอบราคา" (ข้อ 2)
 *     - งานนี้ยังมีใบที่เปิดอยู่ → เลือกในคลิกเดียว "แก้ใบเดิม" / "ปิดใบเก่า + ทำใบใหม่แทน" (ข้อ 3 · ใช้ action revise เดิม)
 *   { kind: "open", quotationId } = กดเลขที่ใบ → ตารางรายการ (ข้อ 4): ใบร่างที่ยังไม่พิมพ์ แก้ได้ทันที · พิมพ์แล้ว/ส่งแล้ว = ดูอย่างเดียว
 *     ปุ่ม พิมพ์ · ทำใบถัดไปจากใบนี้ · หน้าเต็ม · ยืนยัน · ผ่าน
 *
 * ทุกแถว: รูป (เลือกจากรูปของใบงาน/อัปโหลดเพิ่ม — ข้อ 9) · รายการ · ตัวเลือก (เลือกจากสี/SKU ของงาน หรือพิมพ์เอง — ข้อ 9) · จำนวน · ราคา/หน่วย · รวม
 * แถวที่มาจากรอบราคา (ds_quote_id) มีป้าย "ผูกรอบราคา ครั้งที่ N" → บันทึกแล้วช่องรอบราคาเปลี่ยนตาม (ข้อ 7 · กติกา lib/ds-quote-editor)
 *
 * ข้อมูลชุดเดิมทั้งหมด — ไม่มีระบบใบเสนอราคาใหม่:
 *   ใบใหม่ POST /api/design-sheets/[id]/to-quotation (target new) · ใบแทน POST /api/design-sheets/[id]/quotations (revise) แล้ว PATCH /api/quotations/[id]
 *   แก้ใบ PATCH /api/quotations/[id] (ล็อกพิมพ์แล้ว = 423 · สิทธิ์ qt.edit ตรวจในฐานข้อมูล · audit ที่ API) · รอบราคา PATCH /api/design-sheets/[id]/quotes/[qid] (audit ที่ API)
 * แก้/ย้อน/ลบ: แก้ใบแล้ว "ย้อนกลับ" ได้ในแจ้งผลมุมจอ (คืนรายการเดิม + ช่องรอบราคาเดิม) · ลบแถวได้ · ใบทั้งใบ "ไม่ผ่าน/ยกเลิก" ที่เมนู ⋮ ของแผงเดิม
 * ของกลาง: ERPModal · SaveButton · CustomerPicker · ImageManager (อัปโหลด) · useDocLock · useToast · useT · apiFetch
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { apiFetch } from "@/lib/api";
import { openLink } from "@/lib/open-link";
import { usePermission } from "@/components/auth";
import { useDocLock } from "@/components/doc-print-lock";
import { CustomerPicker, type CustomerPickerValue } from "@/components/pickers";
import { isQuoteOpen, quoteFailAction, QUOTE_STATUS_CLS, QUOTE_STATUS_TH, type SheetQuotation } from "@/lib/design-sheet-quotations";
import { cellBatch, quickTotals, roundLines, roundWriteBack, type CellPatch, type EditorRowSeed } from "@/lib/ds-quote-editor";
import { cleanQuoteColors } from "@/lib/quote-colors";
import type { DesignSheetQuote } from "@/app/api/design-sheets/[id]/quotes/route";
import type { DesignSheetImage } from "@/app/api/design-sheets/[id]/images/route";
import type { DesignSheetLinkedSku } from "@/app/api/design-sheets/[id]/route";
import type { QuoteDetail, QuoteLine } from "@/app/api/quotations/route";

export type QuoteEditorTarget =
  | { kind: "new"; fromQuotationId?: string | null; fromBatch?: number | null }
  | { kind: "open"; quotationId: string };

type Row = {
  k: number; product_name: string; note: string; qty: string; unit_price: string; unit: string;
  sku: string | null; product_id: string | null; image_key: string | null; ds_quote_id: string | null;
  discount_type: "percent" | "amount"; discount_value: number; tax_code: string | null;
};

let seq = 0;
const nk = () => ++seq;
const fmt = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (s: string) => { const v = Number(String(s).replace(/,/g, "")); return Number.isFinite(v) ? v : NaN; };
const imgUrl = (key: string) => `/api/r2-image?key=${encodeURIComponent(key)}`;
const fromSeed = (s: EditorRowSeed): Row => ({ k: nk(), product_name: s.product_name, note: s.note, qty: String(s.qty), unit_price: String(s.unit_price), unit: "ชิ้น",
  sku: s.sku, product_id: s.product_id, image_key: s.image_key, ds_quote_id: s.ds_quote_id, discount_type: "percent", discount_value: 0, tax_code: null });
const fromLine = (l: QuoteLine): Row => ({ k: nk(), product_name: l.product_name ?? "", note: l.note ?? "", qty: String(l.qty ?? 1), unit_price: String(l.unit_price ?? 0), unit: l.unit || "ชิ้น",
  sku: l.sku ?? null, product_id: l.product_id ?? null, image_key: l.image_key ?? null, ds_quote_id: l.ds_quote_id ?? null,
  discount_type: l.discount_type ?? "percent", discount_value: Number(l.discount_value) || 0, tax_code: l.tax_code ?? null });
const toPayload = (r: Row): QuoteLine => ({ product_id: r.product_id, sku: r.sku, product_name: r.product_name.trim(), qty: num(r.qty), unit: r.unit || "ชิ้น", unit_price: num(r.unit_price),
  discount_type: r.discount_type, discount_value: r.discount_value, tax_code: r.tax_code, note: r.note.trim() || null, image_key: r.image_key, ds_quote_id: r.ds_quote_id });
const rowsKey = (rs: Row[]) => JSON.stringify(rs.map(({ k: _k, ...x }) => x));   // eslint-disable-line @typescript-eslint/no-unused-vars
const custOf = (q: { customer_id: string | null; customer_name: string | null; customer_code: string | null } | null): CustomerPickerValue | null =>
  q?.customer_id ? { id: q.customer_id, code: q.customer_code, name: q.customer_name ?? "" } : null;

export function SheetQuoteEditor({ sheetId, sheetName, productCode, target, quotations, quotes, sizes, sizeLabel, linkedSkus = [], canEdit, onClose, onSaved, onConfirm, onOpenCart }: {
  sheetId: string;
  sheetName: string;
  /** รหัส Parent ของใบงาน — บรรทัดที่ไม่ได้เลือก SKU ใช้รหัสนี้ (เหมือนป๊อปส่งเดิม) */
  productCode?: string | null;
  target: QuoteEditorTarget;
  /** ใบเสนอราคาที่ผูกกับงานนี้ (จากแผง) — ใช้หาใบล่าสุด/ใบที่ยังเปิด */
  quotations: SheetQuotation[];
  /** รอบเสนอราคาของงานนี้ (design_sheet_quotes) — ไม่ส่ง = ไม่มีปุ่มดึงจากรอบราคา/ไม่เขียนกลับ */
  quotes?: DesignSheetQuote[];
  sizes?: { key: string; label: string }[];
  sizeLabel?: (code: string | null) => string;
  linkedSkus?: DesignSheetLinkedSku[];
  canEdit: boolean;
  onClose: () => void;
  /** บันทึกแล้ว — ให้แผงโหลดใบใหม่ · roundsChanged = ช่องรอบราคาถูกแก้ ให้หน้าแม่โหลดรอบราคาใหม่ */
  onSaved: (quotationId: string, roundsChanged: boolean) => void;
  /** ปุ่ม "ยืนยัน · ผ่าน" (ไม่ส่ง = ไม่โชว์) */
  onConfirm?: (quotationId: string) => void;
  /** ปุ่มรอง "รวมกับงานอื่น (ตะกร้า)" (ไม่ส่ง = ไม่โชว์) */
  onOpenCart?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const canCreate = usePermission("qt.create") && canEdit;
  const canEditQt = usePermission("qt.edit") && canEdit;
  const label = useCallback((c: string | null) => (sizeLabel ? sizeLabel(c) : (c || tr("ทั่วไป", "General"))), [sizeLabel]);

  // ── ใบที่กำลังดู/แก้ (null = ใบใหม่) ──
  const [cur, setCur] = useState<QuoteEditorTarget>(target);
  const quotationId = cur.kind === "open" ? cur.quotationId : null;
  const [detail, setDetail] = useState<QuoteDetail | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [base, setBase] = useState("");                 // ค่าตอนโหลด (ไว้ดูว่าแก้แล้วหรือยัง)
  const [customer, setCustomer] = useState<CustomerPickerValue | null>(null);
  const [baseCust, setBaseCust] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);   // ป้าย "ดึงจาก …"
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useDocLock("quotation", quotationId);

  // ใบเก่าที่ยังเปิดอยู่ (ใบใหม่เท่านั้น) — ล่าสุดก่อน
  const openOld = useMemo(() => (cur.kind === "new" ? [...quotations].filter((q) => isQuoteOpen(q.status)).sort((a, b) => (b.linked_at ?? "").localeCompare(a.linked_at ?? ""))[0] ?? null : null), [cur.kind, quotations]);
  const [replaceReason, setReplaceReason] = useState("");
  const failAct = openOld ? quoteFailAction(openOld.status) : null;

  // ── รูปของใบงาน (โหลดครั้งเดียว) ──
  const [imgs, setImgs] = useState<DesignSheetImage[] | null>(null);
  const loadImgs = useCallback(async () => {
    try { const j = await apiFetch(`/api/design-sheets/${sheetId}/images`).then((r) => r.json()); setImgs((j.data ?? []) as DesignSheetImage[]); }
    catch { setImgs([]); }
  }, [sheetId]);
  useEffect(() => { void loadImgs(); }, [loadImgs]);
  const primaryImg = imgs?.find((i) => i.is_primary)?.key ?? imgs?.[0]?.key ?? null;
  const [pickFor, setPickFor] = useState<number | null>(null);   // แถว (k) ที่กำลังเลือกรูป
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // ── รอบราคา ──
  const sizeOrder = useMemo(() => (sizes ?? []).map((s) => s.key), [sizes]);
  const batches = useMemo(() => [...new Set((quotes ?? []).map(cellBatch))].sort((a, b) => a - b), [quotes]);
  const seedFromBatch = useCallback((b: number) => roundLines((quotes ?? []).filter((q) => cellBatch(q) === b), { sheetName, sizeLabel: label, sizeOrder, image: primaryImg, productCode }).map(fromSeed), [quotes, sheetName, label, sizeOrder, primaryImg, productCode]);
  const cellById = useMemo(() => new Map((quotes ?? []).map((q) => [q.id, q])), [quotes]);

  const loadQuote = async (id: string) => {
    const j = await apiFetch(`/api/quotations/${id}`).then((r) => r.json());
    if (j.error || !j.data) throw new Error(j.error || tr("ไม่พบใบเสนอราคา", "Quotation not found"));
    return j.data as QuoteDetail;
  };

  // ── โหลดตอนเปิด / เปลี่ยนใบ ──
  useEffect(() => {
    let alive = true;
    setRows(null); setErr(null); setDetail(null); setPickFor(null);
    (async () => {
      try {
        if (cur.kind === "open") {
          const d = await loadQuote(cur.quotationId); if (!alive) return;
          const rs = (d.lines ?? []).map(fromLine);
          setDetail(d); setRows(rs); setBase(rowsKey(rs)); const c = custOf(d); setCustomer(c); setBaseCust(c?.id ?? null); setSource(null);
          return;
        }
        // ใบใหม่: ใบที่ระบุ → ใบล่าสุดของงาน → รอบราคา → แถวว่าง
        const latest = [...quotations].filter((q) => q.status !== "cancelled").sort((a, b) => (b.linked_at ?? "").localeCompare(a.linked_at ?? ""))[0] ?? null;
        const fromId = cur.fromQuotationId ?? (cur.fromBatch == null ? latest?.quotation_id ?? null : null);
        let rs: Row[] = []; let c: CustomerPickerValue | null = custOf(latest); let src: string | null = null;
        if (fromId) {
          const d = await loadQuote(fromId); if (!alive) return;
          rs = (d.lines ?? []).map(fromLine); c = custOf(d) ?? c; src = d.quote_number ?? tr("ใบร่าง", "Draft");
        }
        if (!rs.length && batches.length) {
          const b = cur.fromBatch ?? batches[batches.length - 1];
          rs = seedFromBatch(b); src = tr(`รอบราคา ครั้งที่ ${b}`, `Price round ${b}`);
        }
        if (!rs.length) rs = [fromSeed({ product_name: sheetName, note: "", qty: 1, unit_price: 0, sku: productCode ?? null, product_id: null, image_key: primaryImg, ds_quote_id: null })];
        if (!alive) return;
        setRows(rs); setBase(""); setCustomer(c); setBaseCust(null); setSource(src);
      } catch (e) { if (alive) { setErr(e instanceof Error ? e.message : tr("โหลดไม่สำเร็จ", "Failed to load")); setRows([]); } }
    })();
    return () => { alive = false; };
  }, [cur]);   // eslint-disable-line react-hooks/exhaustive-deps

  const isNew = cur.kind === "new";
  const editable = isNew ? canCreate : (canEditQt && detail?.status === "draft" && !lock.state.locked && !lock.loading);
  const readOnlyWhy = isNew || editable ? null
    : !canEditQt ? t("ดูอย่างเดียว — ไม่มีสิทธิ์แก้ใบเสนอราคา", "View only — no permission to edit quotations")
    : lock.state.locked ? t("พิมพ์แล้ว ใบนี้ล็อกไว้ — แก้ไม่ได้ (ทำใบถัดไปจากใบนี้ หรือปลดล็อกที่หน้าเต็ม)", "Printed and locked — make the next quotation from it, or unlock on the full page")
    : detail && detail.status !== "draft" ? t(`สถานะ "${QUOTE_STATUS_TH[detail.status] ?? detail.status}" — แก้ได้เฉพาะใบร่าง`, `Status "${detail.status}" — only drafts can be edited`) : null;
  const dirty = !!rows && (isNew ? true : rowsKey(rows) !== base || (customer?.id ?? null) !== baseCust);

  const setRow = (k: number, p: Partial<Row>) => setRows((rs) => (rs ?? []).map((r) => (r.k === k ? { ...r, ...p } : r)));
  const removeRow = (k: number) => setRows((rs) => (rs ?? []).filter((r) => r.k !== k));
  const addRow = () => setRows((rs) => [...(rs ?? []), fromSeed({ product_name: sheetName, note: "", qty: 1, unit_price: 0, sku: productCode ?? null, product_id: null, image_key: null, ds_quote_id: null })]);
  const pullRound = (b: number) => { setRows((rs) => [...(rs ?? []).filter((r) => r.product_name.trim() || num(r.unit_price) > 0), ...seedFromBatch(b)]); setSource(tr(`รอบราคา ครั้งที่ ${b}`, `Price round ${b}`)); };

  // ตัวเลือกของแถว: สีจากรอบราคา + สี/รหัส SKU ของงาน — เลือกสีที่ตรง SKU = ผูก SKU ให้
  const variantOpts = useMemo(() => {
    const s = new Set<string>();
    for (const q of quotes ?? []) for (const c of cleanQuoteColors(q.colors) ?? []) s.add(c.name);
    for (const k of linkedSkus) if (k.is_active && k.color) s.add(k.color);
    return [...s];
  }, [quotes, linkedSkus]);
  const onVariant = (r: Row, v: string) => {
    const hit = linkedSkus.filter((k) => k.is_active && k.color && (k.color === v.trim() || v.split("·").map((x) => x.trim()).includes(k.color)));
    setRow(r.k, hit.length === 1 ? { note: v, sku: hit[0].code, product_id: hit[0].id } : { note: v });
  };

  const uploadFor = async (k: number, file: File) => {
    if (!file.type.startsWith("image/")) return;
    setUploading(true);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("entity_type", "design_sheet"); fd.append("entity_id", sheetId);
      const j = await apiFetch("/api/attachments", { method: "POST", body: fd }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      const key = (j.data?.file_path as string) ?? "";
      if (key) { setRow(k, { image_key: key }); setPickFor(null); void loadImgs(); toast.success(tr("อัปโหลดรูปเข้าใบงานแล้ว", "Image uploaded to the sheet")); }
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("อัปโหลดไม่สำเร็จ", "Upload failed")); }
    finally { setUploading(false); }
  };

  // ── ยอดรวม ──
  const live = (rows ?? []).map((r) => ({ qty: num(r.qty) || 0, unit_price: num(r.unit_price) || 0 }));
  const qt = quickTotals(live, detail?.vat_rate ?? 7, detail?.vat_included ?? false);
  const showSaved = !!detail && !dirty;

  // ── เขียนกลับรอบราคา (ข้อ 7) ──
  const writeBack = async (rs: Row[]) => {
    const undo: { id: string; old: CellPatch }[] = []; const batchesHit = new Set<number>(); let clash = 0; let fail = 0;
    const all = quotes ?? [];
    for (const r of rs) {
      if (!r.ds_quote_id) continue;
      const cell = cellById.get(r.ds_quote_id); if (!cell) continue;
      const { patch, qtyClash } = roundWriteBack({ note: r.note, qty: num(r.qty), unit_price: num(r.unit_price) }, cell, all);
      if (qtyClash) clash++;
      if (!patch) continue;
      const old: CellPatch = {};
      if (patch.offered_price !== undefined) old.offered_price = (cell.offered_price ?? cell.price ?? 0);
      if (patch.qty !== undefined && cell.qty != null) old.qty = cell.qty;
      if (patch.colors) old.colors = cleanQuoteColors(cell.colors) ?? [];
      const res = await apiFetch(`/api/design-sheets/${sheetId}/quotes/${cell.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }).then((x) => x.json()).catch(() => ({ error: "x" }));
      if (res.error) { fail++; continue; }
      undo.push({ id: cell.id, old }); batchesHit.add(cellBatch(cell));
    }
    return { undo, batchesHit, clash, fail };
  };
  const revertCells = async (undo: { id: string; old: CellPatch }[]) => {
    for (const u of undo) await apiFetch(`/api/design-sheets/${sheetId}/quotes/${u.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(u.old) }).catch(() => null);
  };

  const validate = (): string | null => {
    const rs = rows ?? [];
    if (!rs.length) return tr("ใส่อย่างน้อย 1 รายการ", "Add at least 1 line");
    for (const [i, r] of rs.entries()) {
      if (!r.product_name.trim()) return tr(`แถว ${i + 1}: ใส่ชื่อรายการ`, `Row ${i + 1}: enter an item name`);
      if (!(num(r.qty) > 0)) return tr(`แถว ${i + 1}: จำนวนต้องมากกว่า 0`, `Row ${i + 1}: qty must be above 0`);
      if (!(num(r.unit_price) >= 0)) return tr(`แถว ${i + 1}: ราคาต้องเป็นตัวเลขไม่ติดลบ`, `Row ${i + 1}: price must be 0 or more`);
    }
    if (isNew && !customer) return tr("เลือกลูกค้าก่อน", "Select a customer first");
    if (isNew && openOld && failAct?.needReason && !replaceReason.trim()) return tr(`ใส่เหตุผลที่ปิด ${openOld.quote_number ?? ""} (ใบที่ส่งลูกค้าแล้ว)`, `Enter why ${openOld.quote_number ?? ""} is closed`);
    return null;
  };

  const json = (body: unknown, method = "POST"): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const custHeader = customer ? { customer_id: customer.id, customer_name: customer.name, customer_code: customer.code } : null;

  /** บันทึก → คืน id ใบ (null = ไม่สำเร็จ) */
  const save = async (): Promise<string | null> => {
    const v = validate(); if (v) { toast.error(v); return null; }
    const rs = rows ?? [];
    const lines = rs.map(toPayload);
    setSaving(true);
    try {
      let id: string; let undoLines: QuoteLine[] | null = null; let no = "";
      if (!isNew && quotationId) {
        const r = await apiFetch(`/api/quotations/${quotationId}`, json({ header: (customer?.id ?? null) !== baseCust ? custHeader : undefined, lines }, "PATCH")).then((x) => x.json());
        if (r.error) throw new Error(r.locked ? tr("ใบนี้พิมพ์แล้ว ล็อกไว้ — บันทึกไม่ได้", "This quotation was printed and is locked") : r.error);
        id = quotationId; undoLines = (detail?.lines ?? []).map((l) => toPayload(fromLine(l))); no = detail?.quote_number ?? "";
      } else if (openOld) {
        // ปิดใบเก่า + ทำใบใหม่แทน (action revise เดิม: ใบใหม่ผูกงานเดิม จดว่าแทนใบเก่า) แล้วใส่รายการที่ทำไว้
        const r = await apiFetch(`/api/design-sheets/${sheetId}/quotations`, json({ action: "revise", quotation_id: openOld.quotation_id, reason: replaceReason.trim() || tr("ทำใบใหม่แทนจากใบงาน", "Replaced from the design sheet") })).then((x) => x.json());
        if (r.error || !r.new_quotation_id) throw new Error(r.error || tr("ทำใบใหม่ไม่สำเร็จ", "Couldn't create the new quotation"));
        id = r.new_quotation_id as string; no = (r.new_quote_number as string) ?? "";
        const u = await apiFetch(`/api/quotations/${id}`, json({ header: custHeader ?? undefined, lines }, "PATCH")).then((x) => x.json());
        if (u.error) throw new Error(tr(`เปิดใบใหม่ ${no} แล้ว แต่ใส่รายการไม่สำเร็จ: ${u.error}`, `New ${no} opened but its lines failed: ${u.error}`));
      } else {
        const r = await apiFetch(`/api/design-sheets/${sheetId}/to-quotation`, json({ target: "new", customer: custHeader ? { id: custHeader.customer_id, name: custHeader.customer_name, code: custHeader.customer_code } : null,
          lines: lines.map((l) => ({ product_name: l.product_name, variation: l.note, unit_price: l.unit_price, qty: l.qty, sku: l.sku, product_id: l.product_id, image_key: l.image_key, ds_quote_id: l.ds_quote_id })) })).then((x) => x.json());
        if (r.error || !r.quotation_id) throw new Error(r.error || tr("สร้างใบไม่สำเร็จ", "Couldn't create the quotation"));
        id = r.quotation_id as string;
      }
      const wb = canEdit ? await writeBack(rs) : { undo: [], batchesHit: new Set<number>(), clash: 0, fail: 0 };
      const roundTxt = wb.batchesHit.size ? tr(` · อัปเดตรอบราคา ครั้งที่ ${[...wb.batchesHit].join(", ")} แล้ว`, ` · price round ${[...wb.batchesHit].join(", ")} updated`) : "";
      if (wb.clash) toast.warning(tr(`${wb.clash} แถว: จำนวนชนกับช่องอื่นในรอบราคา — แก้แค่ราคาในรอบราคา`, `${wb.clash} row(s): qty clashes with another price-round cell — only the price was updated`));
      if (wb.fail) toast.error(tr(`อัปเดตรอบราคาไม่สำเร็จ ${wb.fail} ช่อง`, `${wb.fail} price-round cell(s) failed to update`));
      if (undoLines) {
        const prev = undoLines; const undoCells = wb.undo; const qid = id;
        toast.undo(tr(`บันทึก ${no} แล้ว${roundTxt}`, `${no} saved${roundTxt}`), async () => {
          const r = await apiFetch(`/api/quotations/${qid}`, json({ lines: prev }, "PATCH")).then((x) => x.json()).catch(() => ({ error: tr("ย้อนกลับไม่สำเร็จ", "Undo failed") }));
          await revertCells(undoCells);
          if (r.error) toast.error(r.error); else toast.success(tr("ย้อนกลับแล้ว", "Undone"));
          onSaved(qid, undoCells.length > 0);
          setCur({ kind: "open", quotationId: qid });
        }, { ms: 10000 });
      } else {
        toast.success(openOld ? tr(`ปิด ${openOld.quote_number ?? ""} แล้ว · ทำใบใหม่ ${no}${roundTxt}`, `${openOld.quote_number ?? ""} closed · new ${no}${roundTxt}`) : tr(`ทำใบเสนอราคาแล้ว${roundTxt}`, `Quotation created${roundTxt}`));
      }
      onSaved(id, wb.undo.length > 0);
      setCur({ kind: "open", quotationId: id });   // บันทึกแล้วอยู่ที่ใบนั้นต่อ (พิมพ์/ยืนยันได้เลย)
      return id;
    } catch (e) { toast.error(e instanceof Error ? e.message : tr("บันทึกไม่สำเร็จ", "Save failed")); return null; }
    finally { setSaving(false); }
  };
  const saveAndPrint = async () => {
    const w = window.open("about:blank", "_blank");   // เปิดก่อน await — กันเบราว์เซอร์บล็อกป๊อป
    const id = await save();
    if (id && w) w.location.href = `/print/quotation/${id}`; else w?.close();
  };

  const title = isNew ? t("ทำใบเสนอราคา", "New quotation") : t(`ใบเสนอราคา ${detail?.quote_number ?? ""}`, `Quotation ${detail?.quote_number ?? ""}`);
  const btn = "inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";

  const footer = (
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      {!isNew && quotationId && <>
        <button type="button" className={btn} onClick={() => window.open(`/print/quotation/${quotationId}`, "_blank", "noopener,noreferrer")}><Icon value="i:printer" className="text-[15px]" />{t("พิมพ์", "Print")}</button>
        {canCreate && <button type="button" className={btn} title={t("ทำใบใหม่ โดยดึงรายการ+รูปของใบนี้มาให้แก้ต่อ", "New quotation prefilled with this one's lines and images")} onClick={() => setCur({ kind: "new", fromQuotationId: quotationId })}><Icon value="i:copy" className="text-[15px]" />{t("ทำใบถัดไปจากใบนี้", "Next from this")}</button>}
        <a className={btn} href={openLink("/quotations", quotationId)} target="_blank" rel="noopener noreferrer"><Icon value="i:external-link" className="text-[15px]" />{t("หน้าเต็ม", "Full page")}</a>
        {onConfirm && canEdit && detail && ["draft", "sent", "accepted"].includes(detail.status) && !(detail.so_orders ?? []).some((o) => o.status !== "cancelled") && (
          <button type="button" disabled={dirty} title={dirty ? t("บันทึกก่อน", "Save first") : undefined} onClick={() => { onConfirm(quotationId); onClose(); }}
            className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"><Icon value="i:circle-check" className="text-[15px]" />{t("ยืนยัน · ผ่าน", "Confirm · passed")}</button>
        )}
      </>}
      {isNew && onOpenCart && <button type="button" className={`${btn} mr-auto`} onClick={() => { onClose(); onOpenCart(); }} title={t("รวมสินค้าจากหลายใบงานในใบเดียว", "Combine items from several design sheets in one quotation")}><Icon value="i:basket" className="text-[15px]" />{t("รวมกับงานอื่น (ตะกร้า)", "Combine with other jobs (cart)")}</button>}
      {editable && <>
        {(isNew || dirty) && <button type="button" className={btn} disabled={saving} onClick={() => void saveAndPrint()}><Icon value="i:printer" className="text-[15px]" />{t("บันทึก + พิมพ์", "Save + print")}</button>}
        <SaveButton onSave={() => { void save(); }} saving={saving} disabled={!dirty} label={isNew ? t("บันทึกใบเสนอราคา", "Save quotation") : t("บันทึก", "Save")} />
      </>}
    </div>
  );

  return (
    <ERPModal open onClose={onClose} title={title} size="xl" storageKey="dsd_quote_editor" hasUnsavedChanges={!!editable && (isNew ? !!rows?.some((r) => num(r.unit_price) > 0) : dirty)} footer={footer}
      description={isNew ? t("ทำในใบงานนี้เลย — เลือกรูปและตัวเลือกได้ทีละแถว", "Make it right here — pick an image and option per row") : undefined}>
      {rows === null ? <p className="py-10 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</p> : err ? <p className="py-6 text-center text-sm text-rose-600">{err}</p> : (
        <div className="space-y-3 text-sm">
          {/* หัว: สถานะ · ลูกค้า · ที่มา */}
          <div className="flex flex-wrap items-center gap-2">
            {detail && <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${QUOTE_STATUS_CLS[detail.status] ?? "bg-slate-100 text-slate-600"}`}>{QUOTE_STATUS_TH[detail.status] ?? detail.status}</span>}
            {!isNew && lock.state.printed && <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600"><Icon value={lock.state.locked ? "i:lock" : "i:printer"} className="text-[11px]" />{lock.state.locked ? t(`พิมพ์แล้ว ${lock.state.printCount} ครั้ง · ล็อก`, `Printed ${lock.state.printCount}× · locked`) : t(`พิมพ์แล้ว ${lock.state.printCount} ครั้ง (ปลดล็อกอยู่)`, `Printed ${lock.state.printCount}× (unlocked)`)}</span>}
            {source && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-700">{t(`ดึงจาก ${source}`, `Prefilled from ${source}`)}</span>}
            {detail?.quote_date && <span className="text-[11px] text-slate-500">{new Date(detail.quote_date).toLocaleDateString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", year: "2-digit" })}</span>}
            <span className="flex-1" />
            {editable && batches.length > 0 && (
              <select value="" onChange={(e) => { if (e.target.value) pullRound(Number(e.target.value)); }} className="h-8 rounded-md border border-slate-200 px-2 text-xs text-slate-700" title={t("เพิ่มแถวจากราคาในรอบเสนอราคา (ผูกไว้ แก้แล้วรอบราคาเปลี่ยนตาม)", "Add rows from a price round (linked — edits flow back)")}>
                <option value="">{t("＋ ดึงจากรอบราคา…", "＋ From price round…")}</option>
                {[...batches].reverse().map((b) => <option key={b} value={b}>{t(`ครั้งที่ ${b}`, `Round ${b}`)}</option>)}
              </select>
            )}
          </div>

          {readOnlyWhy && <div className="rounded-md bg-slate-50 px-2.5 py-1.5 text-[12px] text-slate-600">{readOnlyWhy}</div>}

          {/* ใบเก่ายังเปิดอยู่ (ข้อ 3) */}
          {isNew && openOld && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>{t(`${openOld.quote_number ?? "ใบร่าง"} (${QUOTE_STATUS_TH[openOld.status] ?? openOld.status}) ของงานนี้ยังเปิดอยู่`, `${openOld.quote_number ?? "Draft"} for this job is still open`)}</span>
                <span className="flex-1" />
                {openOld.status === "draft" && canEditQt && (
                  <button type="button" onClick={() => setCur({ kind: "open", quotationId: openOld.quotation_id })} className="h-7 rounded-md border border-amber-300 bg-white px-2.5 text-xs font-medium text-amber-800 hover:bg-amber-100">{t("แก้ใบเดิมแทน", "Edit the old one instead")}</button>
                )}
              </div>
              <div className="mt-1 text-[12px]">{failAct?.action === "reject"
                ? t(`บันทึกแล้ว: ${openOld.quote_number ?? ""} จะถูกบันทึกว่า "ปฏิเสธ" และใบนี้เปิดแทน (ลูกค้าเคยได้รับใบเก่าแล้ว)`, `On save: ${openOld.quote_number ?? ""} is marked rejected and this one replaces it`)
                : t(`บันทึกแล้ว: ${openOld.quote_number ?? "ใบร่าง"} จะถูก "ยกเลิก" และใบนี้เปิดแทน (จดว่าแทนใบเก่า)`, `On save: ${openOld.quote_number ?? "the draft"} is cancelled and this one replaces it`)}</div>
              {failAct?.needReason && <input value={replaceReason} onChange={(e) => setReplaceReason(e.target.value)} placeholder={t("เหตุผลที่ปิดใบเก่า (จำเป็น) เช่น ลูกค้าขอราคาใหม่", "Why the old one is closed (required), e.g. customer asked for a new price")} className="mt-1.5 h-8 w-full rounded-md border border-amber-300 bg-white px-2 text-[13px]" />}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <span className="w-14 shrink-0 text-[12px] text-slate-500">{t("ลูกค้า", "Customer")}</span>
            <div className="min-w-[14rem] flex-1">{editable ? <CustomerPicker value={customer} onChange={setCustomer} /> : <span className="text-slate-800">{detail?.customer_name ?? "—"}</span>}</div>
          </div>

          {/* ตารางรายการ (จอกว้าง) · การ์ด (มือถือ) */}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f && pickFor != null) void uploadFor(pickFor, f); }} />
          <datalist id={`dsq-var-${sheetId}`}>{variantOpts.map((v) => <option key={v} value={v} />)}</datalist>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[640px] border-collapse text-[13px] max-sm:min-w-0">
              <thead className="max-sm:hidden">
                <tr className="bg-slate-50 text-[11px] text-slate-500">
                  <th className="w-8 px-2 py-1.5 text-left font-medium">#</th>
                  <th className="w-14 px-2 py-1.5 text-left font-medium">{t("รูป", "Image")}</th>
                  <th className="px-2 py-1.5 text-left font-medium">{t("รายการ", "Item")}</th>
                  <th className="w-40 px-2 py-1.5 text-left font-medium">{t("ตัวเลือก", "Option")}</th>
                  <th className="w-24 px-2 py-1.5 text-right font-medium">{t("จำนวน", "Qty")}</th>
                  <th className="w-28 px-2 py-1.5 text-right font-medium">{t("ราคา/หน่วย", "Unit price")}</th>
                  <th className="w-28 px-2 py-1.5 text-right font-medium">{t("รวม", "Total")}</th>
                  {editable && <th className="w-8" />}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const cell = r.ds_quote_id ? cellById.get(r.ds_quote_id) : null;
                  const total = (num(r.qty) || 0) * (num(r.unit_price) || 0);
                  const inp = "h-8 rounded-md border border-slate-200 px-2 text-[13px] focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-300";
                  const img = (
                    <button type="button" disabled={!editable} onClick={() => setPickFor(pickFor === r.k ? null : r.k)} title={editable ? t("เลือกรูปจากใบงาน", "Pick an image from the sheet") : undefined}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border ${r.image_key ? "border-slate-200" : "border-dashed border-slate-300 text-[10px] text-slate-400"} ${editable ? "hover:border-blue-400" : "cursor-default"}`}>
                      {r.image_key ? <img src={imgUrl(r.image_key)} alt="" className="h-full w-full object-cover" /> : editable ? t("＋รูป", "+Img") : "—"}
                    </button>
                  );
                  const linkTag = r.ds_quote_id && (
                    <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-emerald-700" title={t("บันทึกแล้วราคา/จำนวนในรอบเสนอราคาเปลี่ยนตาม", "On save, the price round's price/qty follows")}>
                      <Icon value="i:link" className="text-[10px]" />{cell ? t(`ผูกรอบราคา ครั้งที่ ${cellBatch(cell)}${cell.parent_code ? ` · ${label(cell.parent_code)}` : ""}`, `Linked to round ${cellBatch(cell)}`) : t("ผูกรอบราคา (ช่องถูกลบแล้ว)", "Linked round cell was deleted")}
                      {editable && <button type="button" onClick={() => setRow(r.k, { ds_quote_id: null })} className="text-slate-400 hover:text-rose-500" title={t("เลิกผูก (แก้ใบนี้อย่างเดียว)", "Unlink (edit this quotation only)")}>✕</button>}
                    </div>
                  );
                  const picker = pickFor === r.k && (
                    <tr><td colSpan={editable ? 8 : 7} className="bg-slate-50 px-2 py-2">
                      {imgs === null ? <span className="text-[12px] text-slate-400">{t("กำลังโหลดรูป…", "Loading images…")}</span> : (
                        <div className="flex flex-wrap gap-1.5">
                          {imgs.map((im) => (
                            <button key={im.key} type="button" onClick={() => { setRow(r.k, { image_key: im.key }); setPickFor(null); }} title={im.source_label}
                              className={`relative h-14 w-14 overflow-hidden rounded-md border-2 ${r.image_key === im.key ? "border-blue-500" : "border-transparent hover:border-blue-300"}`}>
                              <img src={im.url} alt="" className="h-full w-full object-cover" />
                            </button>
                          ))}
                          <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="flex h-14 w-14 flex-col items-center justify-center rounded-md border border-dashed border-slate-300 text-[10px] text-slate-500 hover:border-blue-400">
                            <Icon value="i:upload" className="text-[14px]" />{uploading ? t("กำลังอัป…", "Uploading…") : t("อัปโหลด", "Upload")}</button>
                          {r.image_key && <button type="button" onClick={() => { setRow(r.k, { image_key: null }); setPickFor(null); }} className="flex h-14 w-14 items-center justify-center rounded-md border border-dashed border-slate-300 text-[10px] text-rose-500">{t("ไม่ใส่รูป", "No image")}</button>}
                          {imgs.length === 0 && <span className="self-center text-[12px] text-slate-400">{t("ใบงานนี้ยังไม่มีรูป — อัปโหลดได้", "No images on this sheet yet — upload one")}</span>}
                        </div>
                      )}
                    </td></tr>
                  );
                  return (
                    <Fragment key={r.k}>
                    <tr className="border-t border-slate-100 align-top max-sm:flex max-sm:flex-wrap max-sm:gap-x-2 max-sm:px-2 max-sm:py-2">
                      <td className="px-2 py-1.5 text-[12px] text-slate-400 max-sm:hidden">{i + 1}</td>
                      <td className="px-2 py-1.5 max-sm:p-0">{img}</td>
                      <td className="px-2 py-1.5 max-sm:min-w-0 max-sm:flex-1 max-sm:p-0">
                        {editable ? <input value={r.product_name} onChange={(e) => setRow(r.k, { product_name: e.target.value })} placeholder={t("ชื่อรายการ", "Item name")} className={`${inp} w-full`} /> : <div className="text-slate-800">{r.product_name}</div>}
                        {r.sku && <div className="mt-0.5 text-[10px] text-slate-400">{r.sku}</div>}
                        {linkTag}
                      </td>
                      <td className="px-2 py-1.5 max-sm:w-full max-sm:p-0 max-sm:pl-[3.25rem]">
                        {editable ? <input list={`dsq-var-${sheetId}`} value={r.note} onChange={(e) => onVariant(r, e.target.value)} placeholder={t("สี / ไซส์", "Color / size")} className={`${inp} w-full`} /> : <span className="text-slate-600">{r.note || "—"}</span>}
                      </td>
                      <td className="px-2 py-1.5 text-right max-sm:p-0 max-sm:pl-[3.25rem]">
                        {editable ? <input inputMode="decimal" value={r.qty} onChange={(e) => setRow(r.k, { qty: e.target.value })} className={`${inp} w-20 text-right`} aria-label={t("จำนวน", "Qty")} /> : <span className="tabular-nums">{(num(r.qty) || 0).toLocaleString("th-TH")} {r.unit}</span>}
                      </td>
                      <td className="px-2 py-1.5 text-right max-sm:p-0">
                        {editable ? <span className="inline-flex items-center gap-1"><span className="text-slate-400 sm:hidden">×</span><input inputMode="decimal" value={r.unit_price} onChange={(e) => setRow(r.k, { unit_price: e.target.value })} className={`${inp} w-24 text-right`} aria-label={t("ราคา/หน่วย", "Unit price")} /></span> : <span className="tabular-nums">{fmt(num(r.unit_price) || 0)}</span>}
                      </td>
                      <td className="px-2 py-1.5 text-right font-medium tabular-nums text-slate-800 max-sm:ml-auto max-sm:self-center max-sm:p-0">{fmt(total)}</td>
                      {editable && <td className="px-1 py-1.5 max-sm:p-0"><button type="button" onClick={() => removeRow(r.k)} title={t("ลบแถว", "Delete row")} className="h-8 w-8 rounded-md text-slate-300 hover:bg-rose-50 hover:text-rose-500"><Icon value="i:trash" className="text-[15px]" /></button></td>}
                    </tr>
                    {picker}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-start gap-2">
            {editable && <button type="button" onClick={addRow} className="h-8 rounded-md border border-dashed border-slate-300 px-3 text-xs text-slate-600 hover:border-blue-400 hover:text-blue-700">{t("＋ แถว", "＋ Row")}</button>}
            <span className="flex-1" />
            <div className="text-right text-[13px] leading-6 tabular-nums">
              <div className="text-slate-500">{t("รวม", "Subtotal")} {fmt(showSaved ? Number(detail!.subtotal) || qt.subtotal : qt.subtotal)} · VAT {detail?.vat_rate ?? 7}% {fmt(showSaved ? Number(detail!.total_vat) || 0 : qt.vat)}</div>
              <div className="text-base font-semibold text-slate-900">{t("รวมทั้งสิ้น", "Grand total")} {fmt(showSaved ? Number(detail!.grand_total) || 0 : qt.grand)}</div>
              {dirty && detail && (Number(detail.header_discount_value) > 0 || Number(detail.shipping_fee) > 0) && <div className="text-[11px] text-slate-400">{t("ส่วนลดท้ายใบ/ค่าส่ง คิดตอนบันทึก", "Header discount/shipping are applied on save")}</div>}
            </div>
          </div>
        </div>
      )}
    </ERPModal>
  );
}
