"use client";
/**
 * 🚚 ใบส่งของ "ต่อรอบส่ง" ของใบสั่งขาย (รอบ 3 · ข้อเสนอ 2 · 2026-12-09)
 *   /print/so-round/<round_id>?so=<so_order_id>
 *   แม่แบบ = "ใบส่งสินค้า" ตัวเดียวกับใบขาย (template_key delivery-note · แก้ที่ /admin/report-templates) — ไม่ทำแม่แบบซ้ำ
 *   พิมพ์แล้ว = รอบนั้นล็อก แก้/ลบไม่ได้ (usePrintLog "so_round" → lib/doc-print-lock)
 */
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { LoadingState } from "@/components/state-views";
import { PrintToolbar, PrintFrame } from "@/components/report";
import { usePrintLog } from "@/components/report/use-print-log";
import { apiFetch } from "@/lib/api";
import { docFileName } from "@/lib/print-filename";
import { buildReportHtml } from "@/lib/template";
import { buildSoData, type SODetailExt } from "@/app/print/sales-order/[id]/page";
import type { ReportTemplateRow, ReportTemplatesResponse } from "@/app/api/admin/report-templates/route";

type RoundPrint = { round: { id: string; round_no: number; count: number }; so: SODetailExt };

export default function PrintSoRoundPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const soId = useSearchParams().get("so") ?? "";
  const [data, setData] = useState<RoundPrint | null>(null);
  const [template, setTemplate] = useState<ReportTemplateRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!soId) { setError("ลิงก์ไม่ครบ — เปิดจากปุ่มพิมพ์ในรอบส่งของใบสั่งขาย"); setLoading(false); return; }
    Promise.all([
      apiFetch(`/api/so-orders/${encodeURIComponent(soId)}/rounds?round=${encodeURIComponent(id)}&print=1`).then(async (r) => {
        const j = await r.json().catch(() => ({})) as { data?: RoundPrint; error?: string };
        if (r.status === 401 || r.status === 403) throw new Error("ไม่มีสิทธิ์ดูใบสั่งขายนี้");
        if (!r.ok || !j.data) throw new Error(j.error ?? "ไม่พบรอบส่ง");
        return j.data;
      }),
      apiFetch("/api/admin/report-templates?entity_type=so").then((r) => r.json()).catch(() => ({ data: [] })),
    ]).then(([d, tpl]) => {
      setData(d);
      const tpls = (tpl as ReportTemplatesResponse).data?.filter((t) => t.active) ?? [];
      setTemplate(tpls.find((t) => t.template_key === "delivery-note") ?? null);
    }).catch((e) => setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ")).finally(() => setLoading(false));
  }, [id, soId]);

  const html = useMemo(() => {
    if (!data || !template) return "";
    return buildReportHtml({ paper_size: template.paper_size, orientation: template.orientation, header_html: template.header_html,
      body_html: template.body_html, footer_html: template.footer_html, custom_css: template.custom_css }, buildSoData(data.so));
  }, [data, template]);
  const fileName = docFileName("ใบส่งของ", data?.so.so_number);
  const logItems = useMemo(() => (data ? [{ doc_id: data.round.id, doc_no: data.so.so_number ?? null }] : []), [data]);
  usePrintLog("so_round", logItems);

  return (
    <div className="min-h-screen bg-slate-100">
      <PrintToolbar onBack={() => router.back()} fileName={data ? fileName : undefined} />
      <div className="py-6 px-4">
        {loading ? <LoadingState />
          : error || !data ? <div className="text-center py-20 text-red-500">⚠ {error ?? "ไม่พบรอบส่ง"}</div>
          : !template ? (
            <div className="text-center py-20 text-amber-600">ยังไม่มีแม่แบบใบส่งสินค้า — สร้างที่ <a href="/admin/report-templates" className="underline">แม่แบบเอกสาร</a></div>
          ) : (
            <>
              <p className="mx-auto mb-2 max-w-[210mm] text-xs text-slate-500">รอบส่งที่ {data.round.round_no} จาก {data.round.count} รอบ · พิมพ์/บันทึก PDF แล้ว รอบนี้จะล็อกไม่ให้แก้</p>
              <PrintFrame html={html} fileName={fileName} />
            </>
          )}
      </div>
    </div>
  );
}
