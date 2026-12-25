"use client";

// พิมพ์ใบส่งสินค้า (โมดูล delivery-notes) — ใช้แม่แบบ so/delivery-note (ไม่มีราคา)
// แผงขวา = ของกลาง DocPrintPanel (optionsOnly) · ตัวเลือกอยู่ที่ DOC_OPTIONS.delivery_note (lib/doc-print-prefs)
import { LoadingState } from "@/components/state-views";
import { useState, useEffect, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { PrintToolbar, PrintFrame } from "@/components/report";
import { docFileName } from "@/lib/print-filename";
import { apiFetch } from "@/lib/api";
import { buildReportHtml } from "@/lib/template";
import { DocPrintPanel, useDocPrintPrefs } from "@/components/doc-print-settings";
import { docOption, withLineNoteSlot } from "@/lib/doc-print-prefs";
import { useT } from "@/components/i18n";
import type { DeliveryNoteDetail } from "@/app/api/delivery-notes/route";
import type { ReportTemplateRow, ReportTemplatesResponse } from "@/app/api/admin/report-templates/route";

const ENTITY = "delivery_note";

function buildData(dn: DeliveryNoteDetail, showLineNote: boolean): Record<string, unknown> {
  return {
    so_number:        dn.dn_number ?? "(ยังไม่ออกเลข)",   // ช่อง "เลขที่ใบส่ง" ในแม่แบบใช้ token so_number
    customer_name:    dn.customer_name ?? "—",
    customer_code:    dn.customer_code ?? "",
    customer_address: dn.customer_address ?? "",
    customer_phone:   dn.customer_phone ?? "",
    customer_tax_id:  dn.customer_tax_id ?? "",
    order_date_iso:   dn.delivery_date ? String(dn.delivery_date).slice(0, 10) : "—",
    customer_po_no:   (dn.so_numbers ?? []).join(", "),   // อ้างอิงใบขายที่มา
    note:             dn.note ?? "",
    total_qty:        Number(dn.total_qty ?? 0).toLocaleString("th-TH"),
    lines: dn.lines.map((l, i) => ({
      idx: i + 1, sku: l.sku ?? "", product_name: l.product_name,
      qty: Number(l.qty).toLocaleString("th-TH"), unit: l.unit ?? "",
      line_note: showLineNote ? (l.note ?? "").trim() : "",
    })),
  };
}

export default function PrintDeliveryDocPage() {
  const params = useParams();
  const router = useRouter();
  const t = useT();
  const { prefs, setPrefs, saved, setSaved } = useDocPrintPrefs(ENTITY);
  const showLineNote = docOption(ENTITY, prefs, "show_line_note") === true;
  const id = params.id as string;

  const [dn,       setDn]       = useState<DeliveryNoteDetail | null>(null);
  const [template, setTemplate] = useState<ReportTemplateRow | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch(`/api/delivery-notes/${id}`).then(r => r.json()),
      apiFetch("/api/admin/report-templates?entity_type=so").then(r => r.json()),
    ])
      .then(([dnRes, tplRes]) => {
        if (dnRes.error) throw new Error(dnRes.error);
        setDn(dnRes.data as DeliveryNoteDetail);
        const tpls = (tplRes as ReportTemplatesResponse).data?.filter(t => t.active) ?? [];
        setTemplate(tpls.find(t => t.template_key === "delivery-note") ?? null);
      })
      .catch(e => setError(e instanceof Error ? e.message : "โหลดไม่ได้"))
      .finally(() => setLoading(false));
  }, [id]);

  const html = useMemo(() => {
    if (!dn || !template) return "";
    return buildReportHtml(
      { paper_size: template.paper_size, orientation: template.orientation,
        header_html: template.header_html, body_html: withLineNoteSlot(template.body_html),
        footer_html: template.footer_html, custom_css: template.custom_css },
      buildData(dn, showLineNote),
    );
  }, [dn, template, showLineNote]);

  return (
    <div className="min-h-screen bg-slate-100">
      <PrintToolbar onBack={() => router.back()} fileName={docFileName("ใบส่งของ", dn?.dn_number)} />
      <div className="py-6 px-4">
        {loading || !prefs ? (
          <LoadingState />
        ) : error || !dn ? (
          <div className="text-center py-20 text-red-500">⚠️ {error ?? t("ไม่พบเอกสาร", "Document not found")}</div>
        ) : !template ? (
          <div className="text-center py-20 text-amber-600">⚠️ {t("ยังไม่มีแม่แบบใบส่งสินค้า", "No delivery note template yet")}</div>
        ) : (
          <div className="mx-auto flex max-w-[1180px] flex-col-reverse gap-4 lg:flex-row lg:items-start">
            <div className="min-w-0 flex-1"><PrintFrame html={html} fileName={docFileName("ใบส่งของ", dn?.dn_number)} /></div>
            <aside className="no-print w-full shrink-0 lg:sticky lg:top-20 lg:w-[290px]">
              <DocPrintPanel entityType={ENTITY} templates={[]} prefs={prefs} saved={saved} onChange={setPrefs} onSaved={setSaved} optionsOnly />
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
