"use client";
/**
 * 🧾 พิมพ์ "ใบสั่งขาย" ฉบับให้ลูกค้า (เจ้าของเลือก 2026-12-09 · สเปกข้อ 2)
 *   หน้าตา = ตัวสร้างเดียวกับใบเสนอราคา (lib/quotation-print · doc_title "ใบสั่งขาย") + ค่าจัดหน้าเริ่มต้นของใบเสนอราคา
 *   พิมพ์แล้ว = ล็อกไม่ให้แก้ใบสั่งขาย (usePrintLog "so_doc" → lib/doc-print-lock) · ใบเช็ก (/print/so-order-status) ไม่ล็อก
 *   ข้อมูล = GET /api/so-orders/<id> (สิทธิ์ so.view)
 */
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { LoadingState } from "@/components/state-views";
import { PrintToolbar, PrintFrame, ReportLayoutControls } from "@/components/report";
import { usePrintLog } from "@/components/report/use-print-log";
import { apiFetch } from "@/lib/api";
import { docFileName } from "@/lib/print-filename";
import { buildQuotationHtml, type QuoteLinePrint, type QuotePrintDetail } from "@/lib/quotation-print";
import { DEFAULT_REPORT_LAYOUT, reportLayoutFromStoredValue, type ReportLayoutSettings } from "@/lib/report-layout";
import type { ReportLayoutDefaultResponse } from "@/app/api/admin/report-layout-defaults/route";

type SoLine = { sku?: string | null; product_name?: string | null; qty?: number | null; unit?: string | null; unit_price?: number | null;
  discount_type?: string | null; discount_value?: number | null; note?: string | null; image_url?: string | null };
type SoOrder = { id: string; order_no?: string | null; customer_name?: string | null; customer_code?: string | null; sale_person_name?: string | null;
  order_date?: string | null; due_date?: string | null; customer_po_no?: string | null; subtotal?: number | null; taxable?: number | null;
  vat_rate?: number | null; vat_included?: boolean | null; total_vat?: number | null; grand_total?: number | null; note?: string | null; lines: SoLine[] };

/** ส่วนลดต่อบรรทัด (percent = % ของราคา×จำนวน · อื่น ๆ = บาท) — ยอดสุทธิก่อน VAT ต่อบรรทัด */
function lineNet(l: SoLine): { discount: number; net: number } {
  const gross = (Number(l.qty) || 0) * (Number(l.unit_price) || 0);
  const v = Number(l.discount_value) || 0;
  const discount = l.discount_type === "percent" ? Math.round(gross * v) / 100 : v;
  return { discount, net: Math.round((gross - discount) * 100) / 100 };
}

function soOrderToPrint(o: SoOrder): QuotePrintDetail {
  const notes = [o.customer_po_no ? `อ้างอิงใบสั่งซื้อลูกค้า: ${o.customer_po_no}` : null, o.due_date ? `กำหนดส่ง: ${new Date(o.due_date).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" })}` : null, o.note || null].filter(Boolean);
  return {
    doc_title: "ใบสั่งขาย",
    quote_number: o.order_no ?? null,
    customer_name: o.customer_name ?? null,
    customer_code: o.customer_code ?? null,
    sale_person_name: o.sale_person_name ?? null,
    quote_date: o.order_date ?? null,
    valid_until: null,
    subtotal: o.subtotal ?? o.taxable ?? null,
    vat_rate: o.vat_rate ?? 0,
    vat_included: o.vat_included ?? false,
    total_vat: o.total_vat ?? 0,
    grand_total: o.grand_total ?? 0,
    note: notes.join("\n") || null,
    lines: (o.lines ?? []).map((l): QuoteLinePrint => {
      const { discount, net } = lineNet(l);
      return { sku: l.sku ?? null, product_name: l.product_name ?? l.sku ?? "-", qty: l.qty ?? 0, unit: l.unit ?? null, unit_price: l.unit_price ?? 0,
        discount_amount: discount, net_amount: net, line_total: net, image_url: l.image_url ? l.image_url.replace(/&w=\d+$/, "&w=600") : null, note: l.note ?? null };
    }),
  };
}

export default function PrintSoOrderPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const [order, setOrder] = useState<SoOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayout] = useState<ReportLayoutSettings>(DEFAULT_REPORT_LAYOUT);
  const [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(window.location.origin); }, []);

  useEffect(() => {
    let alive = true;
    Promise.all([
      apiFetch(`/api/so-orders/${encodeURIComponent(id)}`).then(async (r) => {
        const j = await r.json().catch(() => ({})) as { data?: SoOrder | null; error?: string };
        if (r.status === 401 || r.status === 403) throw new Error("ไม่มีสิทธิ์ดูใบสั่งขายนี้");
        if (!r.ok || !j.data) throw new Error(j.error ?? "ไม่พบใบสั่งขาย");
        return j.data;
      }),
      // ค่าจัดหน้าเริ่มต้นของใบเสนอราคา (แม่แบบเดียวกัน)
      apiFetch("/api/admin/report-layout-defaults?entity_type=qt").then((r) => r.json()).catch(() => ({ data: null })),
    ]).then(([o, def]) => {
      if (!alive) return;
      setOrder(o);
      const stored = (def as ReportLayoutDefaultResponse).data?.layout_settings;
      if (stored) setLayout(reportLayoutFromStoredValue(stored));
    }).catch((e) => { if (alive) setError(e instanceof Error ? e.message : "โหลดใบสั่งขายไม่สำเร็จ"); });
    return () => { alive = false; };
  }, [id]);

  const fileName = useMemo(() => docFileName("ใบสั่งขาย", order?.order_no), [order?.order_no]);
  const data = useMemo(() => (order ? soOrderToPrint(order) : null), [order]);
  const html = useMemo(() => (data ? buildQuotationHtml(data, origin, layout) : ""), [data, origin, layout]);
  const printLines = useMemo(() => (data?.lines ?? []).map((l) => ({ label: l.product_name, sub: l.note ?? null })), [data]);

  // พิมพ์แล้ว = ล็อกใบสั่งขาย (lib/doc-print-lock)
  const logItems = useMemo(() => (order ? [{ doc_id: order.id, doc_no: order.order_no ?? null }] : []), [order]);
  usePrintLog("so_doc", logItems);

  return (
    <div className="min-h-screen bg-slate-100">
      <PrintToolbar onBack={() => router.back()} fileName={order ? fileName : undefined} />
      <div className="py-6 px-4">
        {error ? <div className="text-center py-20 text-red-500">⚠ {error}</div>
          : !order ? <LoadingState />
          : (
            <>
              <p className="mx-auto mb-2 max-w-[210mm] text-xs text-slate-500">พิมพ์ / บันทึก PDF ใบนี้แล้ว ใบสั่งขายจะล็อกไม่ให้แก้ (ปลดล็อกได้ที่หน้าใบสั่งขาย โดยคนที่มีสิทธิ์)</p>
              <ReportLayoutControls value={layout} onChange={setLayout} lines={printLines} />
              <PrintFrame html={html} fileName={fileName} />
            </>
          )}
      </div>
    </div>
  );
}
