"use client";

/**
 * 🖨 ใบรับของคืน — /print/return-receipt?ids=<case,…> (หน้ารับคืน /order-ops/returns · ข้อเสนอ 4)
 * 1 ใบงานคืน = 1 หน้า A5/A4: เลขออเดอร์ · ร้าน · ลูกค้า · รับเมื่อ/ใครรับ · รายการ ครบ/ขาด/เสียหาย · เหตุผล · หมายเหตุ · รูป · ช่องเซ็น
 * นับการพิมพ์ด้วย usePrintLog (doc_type return_receipt)
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { usePrintLog } from "@/components/report/use-print-log";
import { useFileRefUrls } from "@/components/file-ref";
import { LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { returnSummary, RETURN_DESTINATION, type ReturnLine } from "@/lib/order-returns";
import { caseStatusInfo } from "@/lib/order-ops";

type Case = {
  id: string; order_no: string; platform: string | null; customer_name: string | null; status: string; return_reason: string | null; note: string | null;
  return_items: ReturnLine[]; evidence: { photos?: string[]; clips?: { station?: string | null; duration_sec?: number; sha256?: string | null }[] } | null;
  received_at: string | null; received_by_name: string | null; refund_ref: string | null; tracking_no: string | null; created_at: string;
};
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "-");

export default function ReturnReceiptPage() {
  return <Suspense fallback={<LoadingState />}><Sheets /></Suspense>;
}

function Sheets() {
  const sp = useSearchParams();
  const ids = (sp.get("ids") ?? "").split(",").filter(Boolean);
  const [cases, setCases] = useState<Case[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!ids.length) { setErr("ไม่ได้เลือกใบรับคืน"); setCases([]); return; }
    apiFetch(`/api/order-ops/returns?ids=${ids.join(",")}`).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error || "โหลดไม่สำเร็จ (ต้องเข้าสู่ระบบ)"); setCases([]); return; }
      setCases(j.cases ?? []);
    }).catch(() => { setErr("เน็ตหลุด — โหลดไม่ได้"); setCases([]); });
  }, [sp]); // eslint-disable-line react-hooks/exhaustive-deps
  const photoRefs = useMemo(() => (cases ?? []).flatMap((c) => c.evidence?.photos ?? []), [cases]);
  const urls = useFileRefUrls(photoRefs);
  usePrintLog("return_receipt", (cases ?? []).map((c) => ({ doc_id: c.id, doc_no: c.order_no })));

  if (!cases) return <LoadingState />;
  return (
    <div className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } @media print { .no-print { display: none !important; } .sheet { break-after: page; box-shadow: none !important; } .sheet:last-child { break-after: auto; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[190mm] items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-900">ใบรับของคืน</h1>
          <p className="text-sm text-slate-500">{cases.length} ใบ{err ? ` · ${err}` : ""}</p>
        </div>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white"><Icon name="printer" /> พิมพ์</button>
      </div>
      {cases.map((c) => {
        const lines = c.return_items ?? [];
        const sum = returnSummary(lines);
        const clip = c.evidence?.clips?.[c.evidence.clips.length - 1];
        return (
          <div key={c.id} className="sheet mx-auto mb-4 max-w-[190mm] bg-white p-6 text-sm text-slate-900 shadow print:max-w-none print:p-0">
            <div className="flex items-start justify-between border-b-2 border-slate-900 pb-2">
              <div>
                <div className="text-xl font-bold">ใบรับของคืน</div>
                <div className="text-xs text-slate-600">Return receipt</div>
              </div>
              <div className="text-right text-xs">
                <div>สถานะ: <b>{caseStatusInfo("return", c.status).label}</b></div>
                <div>พิมพ์เมื่อ {when(new Date().toISOString())}</div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
              <div>เลขออเดอร์: <b className="font-mono">{c.order_no}</b></div>
              <div>ร้าน: {c.platform ?? "-"}</div>
              <div>ลูกค้า: {c.customer_name ?? "-"}</div>
              <div>เลขพัสดุ: <span className="font-mono">{c.tracking_no ?? "-"}</span></div>
              <div>รับคืนเมื่อ: {when(c.received_at ?? c.created_at)}</div>
              <div>ผู้รับคืน: {c.received_by_name ?? "-"}</div>
              {c.refund_ref && <div>เลขคำขอคืนเงิน: <span className="font-mono">{c.refund_ref}</span></div>}
              {c.return_reason && <div>เหตุผลคืน: {c.return_reason}</div>}
            </div>
            <table className="mt-3 w-full border-collapse text-xs">
              <thead><tr className="border-y border-slate-400 bg-slate-50">
                <th className="p-1.5 text-left">สินค้า</th><th className="w-12 p-1.5 text-right">สั่ง</th><th className="w-16 p-1.5 text-right">ครบ ดี</th><th className="w-12 p-1.5 text-right">ขาด</th><th className="w-16 p-1.5 text-right">เสียหาย</th>
              </tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.key} className="border-b border-slate-200">
                    <td className="p-1.5">
                      <div className="flex items-center gap-2">
                        {l.image_key && <img src={r2ImageUrl(l.image_key, 120) ?? ""} alt="" className="h-8 w-8 rounded object-cover" />}
                        <div><div className="font-mono">{l.sku_code ?? "-"}</div><div className="text-slate-500">{l.name ?? ""}</div></div>
                      </div>
                    </td>
                    <td className="p-1.5 text-right">{l.qty}</td>
                    <td className="p-1.5 text-right">{l.ok}</td>
                    <td className="p-1.5 text-right">{l.missing || ""}</td>
                    <td className="p-1.5 text-right font-medium">{l.damaged || ""}</td>
                  </tr>
                ))}
                {!lines.length && <tr><td colSpan={5} className="p-3 text-center text-slate-500">ไม่มีรายการสินค้า</td></tr>}
              </tbody>
            </table>
            <div className="mt-2 text-sm">สรุป: <b>{sum.text}</b></div>
            <div className="mt-1 text-xs text-slate-500">สภาพดี → {RETURN_DESTINATION.ok.label} · เสียหาย → {RETURN_DESTINATION.damaged.label} (ยังไม่ย้ายสต็อก)</div>
            {c.note && <div className="mt-2 text-sm">หมายเหตุ: {c.note}</div>}
            {clip && <div className="mt-1 text-xs text-slate-500">คลิปแกะกล่อง {Math.round(clip.duration_sec ?? 0)} วิ · เก็บในเครื่อง {clip.station || "โต๊ะรับคืน"}{clip.sha256 ? ` · ลายนิ้วมือ ${clip.sha256.slice(0, 12)}…` : ""}</div>}
            {(c.evidence?.photos?.length ?? 0) > 0 && (
              <div className="mt-3 grid grid-cols-4 gap-2">
                {(c.evidence?.photos ?? []).slice(0, 8).map((p) => urls[p] ? <img key={p} src={urls[p] ?? ""} alt="" className="aspect-square w-full rounded border border-slate-200 object-cover" /> : <div key={p} className="aspect-square rounded border border-dashed border-slate-300" />)}
              </div>
            )}
            <div className="mt-10 grid grid-cols-2 gap-10 text-center text-xs">
              <div><div className="border-t border-slate-500 pt-1">ผู้รับคืน</div></div>
              <div><div className="border-t border-slate-500 pt-1">ผู้ตรวจ</div></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
