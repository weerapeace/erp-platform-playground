"use client";

/**
 * แถบ "เปิดขายแล้ว รอ QC ตรวจ" — ของที่หน้ารับสินค้าเข้า (ออนไลน์) / บอทไลน์ เปิดขายไปก่อน แต่ QC ยังไม่ตรวจ
 *   ใช้ที่หน้าโกดัง QC (เจ้าของเลือก 2026-12-19 ข้อเสนอ 4) · กด "ตรวจ" = ไปหน้ารับสินค้าเข้า กลุ่ม "ขายได้แล้ว รอ QC ตรวจ"
 *   ไม่มีรายการ = ไม่โชว์อะไร · ข้อมูล GET /api/online-stock/receive?presale=1 (สิทธิ์ qc.receive)
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";

type Row = { receipt_id: string; at: string; mo_no: string; code: string; qty: number };

export function PresaleCheckBanner() {
  const t = useT();
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    let off = false;
    void apiFetch("/api/online-stock/receive?presale=1").then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && j?.presale) setRows(j.presale as Row[]); }).catch(() => undefined);
    return () => { off = true; };
  }, []);
  if (!rows.length) return null;
  const pcs = rows.reduce((s, r) => s + r.qty, 0);
  const old = rows.filter((r) => Date.now() - Date.parse(r.at) > 3 * 86400000).length;
  return (
    <div className={`mb-3 rounded-xl border px-3 py-2.5 flex items-center gap-3 flex-wrap text-sm ${old ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
      <Icon value="i:alert-triangle" />
      <div className="min-w-0 flex-1">
        <div className="font-medium text-slate-800">{t(`เปิดขายแล้ว รอ QC ตรวจ ${rows.length} ใบ (${pcs.toLocaleString()} ชิ้น)`, `On sale, waiting QC check: ${rows.length} orders (${pcs.toLocaleString()} pcs)`)}{old ? <span className="text-red-700"> · {t(`ค้างเกิน 3 วัน ${old} ใบ`, `${old} over 3 days`)}</span> : null}</div>
        <div className="text-xs text-slate-600 truncate">{rows.slice(0, 6).map((r) => `${r.mo_no} ${r.code} ×${r.qty}`).join(" · ")}{rows.length > 6 ? " …" : ""}</div>
      </div>
      <a href="/master/online-receive?state=presale" className="h-8 px-3 rounded-lg bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1 hover:bg-slate-900"><Icon value="i:circle-check" />{t("ไปตรวจ", "Check now")}</a>
    </div>
  );
}
