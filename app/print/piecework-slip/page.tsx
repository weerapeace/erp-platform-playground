"use client";

/**
 * พิมพ์ "ใบจดงานเหมา" (กระดาษสำรองของจุดจ่ายงาน) — /print/piecework-slip?mo=a,b
 *   1 ใบสั่งผลิต = ครึ่ง A4: QR เลขใบ + รูป/รหัส/จำนวนสั่ง + ช่องว่าง ชื่อ/งาน/จำนวน ให้พนักงานเขียน
 *   แอดมินยิง QR ในหน้าจ่ายงานเหมา แล้วกรอกตามที่เขียน (AI อ่านลายมือ = รอบหลัง) · ไม่มีราคาบนใบ
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { LoadingState } from "@/components/state-views";
import { PrintFrame, PrintDocLinkButton, printReportHtmlInNewWindow } from "@/components/report";
import { MoMultiPickerModal } from "@/components/mo-picker";
import { qrDataUrl } from "@/components/qr-code";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { docFileName } from "@/lib/print-filename";
import { renderPieceworkJobSlipsHtml, type PwSlipMo } from "@/lib/piecework-print";
import type { PwMoInfo } from "@/app/api/mo/piecework/batch/route";

function SlipInner() {
  const t = useT(); const sp = useSearchParams(); const router = useRouter();
  const [moNos, setMoNos] = useState<string[]>(() => (sp.get("mo") ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  const [mos, setMos] = useState<PwSlipMo[] | null>(null);
  const [rows, setRows] = useState(8);
  const [pick, setPick] = useState(false);
  useEffect(() => { if (!moNos.length) { setMos([]); setPick(true); return; }
    let off = false; setMos(null);
    apiFetch(`/api/mo/piecework/batch?mo_nos=${encodeURIComponent(moNos.join(","))}`).then((r) => r.json()).then(async (j) => {
      const list = (j.data ?? []) as PwMoInfo[];
      const out = await Promise.all(list.map(async (m) => ({ mo_no: m.mo_no, product_sku: m.product_sku, product_name: m.product_name, image_url: m.image_url, qty: m.qty,
        jobs: m.tmpl.map((x) => x.job_name), qr: await qrDataUrl(m.mo_no, { width: 240, margin: 0 }) })));
      if (!off) setMos(out);
    }).catch(() => { if (!off) setMos([]); });
    return () => { off = true; };
  }, [moNos]);
  const fileName = docFileName("ใบจดงานเหมา", moNos.length === 1 ? moNos[0] : `${moNos.length} ใบ`);
  const html = useMemo(() => (mos && mos.length ? renderPieceworkJobSlipsHtml(mos, { title: fileName, rows }) : ""), [mos, fileName, rows]);
  return (
    <div className="min-h-screen bg-slate-100">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-100 px-6 py-3">
        <button onClick={() => router.back()} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-600 hover:bg-slate-50">← {t("กลับ", "Back")}</button>
        <span className="inline-flex items-center gap-1.5 text-sm text-slate-600"><Icon value="i:printer" size={16} /> {t("ใบจดงานเหมา", "Piecework job slips")} {mos ? `· ${mos.length} ${t("ใบ", "orders")}` : ""}</span>
        <button type="button" onClick={() => setPick(true)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600">{t("เลือกใบสั่งผลิต", "Pick orders")}</button>
        <label className="inline-flex items-center gap-1.5 text-sm text-slate-600">{t("บรรทัด", "Lines")} <input type="number" min={4} max={16} value={rows} onChange={(e) => setRows(Number(e.target.value) || 8)} className="h-9 w-16 rounded-md border border-slate-200 px-2" /></label>
        <div className="flex-1" />
        <PrintDocLinkButton html={html} fileName={fileName} className="inline-flex h-9 items-center rounded-lg bg-blue-600 px-5 text-sm font-medium text-white hover:bg-blue-700">{t("พิมพ์ / บันทึก PDF", "Print / save PDF")}</PrintDocLinkButton>
      </div>
      <div className="px-4 py-6">
        {mos === null ? <LoadingState /> : !mos.length ? <div className="py-20 text-center text-slate-400">{t("เลือกใบสั่งผลิตที่จะพิมพ์ใบจดงาน", "Pick the orders to print slips for")}</div>
          : <PrintFrame html={html} fileName={fileName} onPrint={() => html && printReportHtmlInNewWindow(html)} />}
      </div>
      <MoMultiPickerModal open={pick} onClose={() => setPick(false)} title={t("เลือกใบสั่งผลิต", "Pick orders")} exclude={moNos} onConfirm={(rs) => setMoNos((p) => [...new Set([...p, ...rs.map((r) => r.mo_no)])])} />
    </div>
  );
}

export default function PieceworkSlipPage() {
  return <Suspense fallback={<LoadingState />}><SlipInner /></Suspense>;
}
