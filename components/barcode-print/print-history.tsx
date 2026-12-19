"use client";

/**
 * ประวัติการพิมพ์ฉลากบาร์โค้ด + พิมพ์ซ้ำชุดเดิม — ของกลาง (หน้าพิมพ์กลาง · หน้าพิมพ์บาร์โค้ดในเมนูคลัง)
 *   <BarcodePrintHistoryButton />
 * อ่านจากประวัติพิมพ์กลาง (print_logs · doc_type barcode_label · GET /api/print-logs?recent=1) — 1 ชุด = กดพิมพ์ 1 ครั้ง
 * พิมพ์ซ้ำ = เปิดหน้าพิมพ์ใหม่ด้วยรายการ + จำนวนเดิม (ใช้แม่แบบ ⭐ ตอนนี้ · แก้ต่อได้ก่อนพิมพ์)
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { PrintLogRow } from "@/lib/print-log";
import { openLabelPrint } from "./open";

type Batch = { key: string; at: string; by: string | null; rows: PrintLogRow[]; labels: number };

/** รวมแถวที่พิมพ์พร้อมกัน (เวลาเดียวกัน + คนเดียวกัน) เป็น 1 ชุด — pure */
export function groupPrintBatches(rows: PrintLogRow[]): Batch[] {
  const m = new Map<string, Batch>();
  for (const r of rows) {
    const key = `${r.printed_at}|${r.printed_by ?? ""}`;
    const b = m.get(key) ?? { key, at: r.printed_at, by: r.printed_by_name, rows: [], labels: 0 };
    b.rows.push(r); b.labels += Number(r.qty_at_print ?? 0);
    m.set(key, b);
  }
  return [...m.values()].sort((a, b) => b.at.localeCompare(a.at));
}

export function BarcodePrintHistoryButton({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    setErr(null); setBatches(null);
    try {
      const res = await apiFetch("/api/print-logs?doc_type=barcode_label&recent=1");
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || `(${res.status})`);
      setBatches(groupPrintBatches((j.data ?? []) as PrintLogRow[]).slice(0, 40));
    } catch (e) { setErr(e instanceof Error ? e.message : t("โหลดประวัติไม่สำเร็จ", "Could not load history")); }
  };
  const reprint = (b: Batch) => {
    openLabelPrint(b.rows.map((r) => {
      const meta = (r.meta ?? {}) as { kind?: string; name?: string; loc?: string | null };
      return meta.kind === "temp" ? { code: r.doc_no ?? r.doc_id, name: meta.name ?? null, qty: Number(r.qty_at_print ?? 1), loc: meta.loc ?? null }
        : { skuId: r.doc_id, qty: Number(r.qty_at_print ?? 1), loc: meta.loc ?? null };
    }));
  };
  const when = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <>
      <button type="button" onClick={() => { setOpen(true); void load(); }} className={className} style={style} title={t("ประวัติการพิมพ์ฉลาก · พิมพ์ซ้ำชุดเดิม", "Label print history · reprint a batch")}>
        <Icon name="history" /> {t("ประวัติการพิมพ์", "Print history")}
      </button>
      {open && (
        <ERPModal open onClose={() => setOpen(false)} size="md" title={t("ประวัติการพิมพ์ฉลาก", "Label print history")}
          description={t("1 แถว = กดพิมพ์ 1 ครั้ง · พิมพ์ซ้ำ = เปิดหน้าพิมพ์ด้วยรายการและจำนวนเดิม", "1 row = one print · Reprint opens the print page with the same items and counts")}>
          {err && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err} <button type="button" onClick={() => void load()} className="underline">{t("ลองใหม่", "Retry")}</button></div>}
          {!batches && !err && <div className="py-6 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>}
          {batches && batches.length === 0 && <div className="py-6 text-center text-sm text-slate-400">{t("ยังไม่มีประวัติการพิมพ์ฉลาก", "No label prints yet")}</div>}
          {batches && batches.length > 0 && (
            <div className="divide-y divide-slate-100">
              {batches.map((b) => (
                <div key={b.key} className="flex items-center gap-3 py-2 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="text-slate-800">{when(b.at)} · {b.by ?? t("ไม่ทราบชื่อ", "Unknown")}</div>
                    <div className="truncate text-xs text-slate-500">
                      {t(`${b.rows.length} รายการ · ${b.labels} ดวง`, `${b.rows.length} items · ${b.labels} labels`)} · {b.rows.slice(0, 4).map((r) => r.doc_no ?? r.doc_id).join(", ")}{b.rows.length > 4 ? " …" : ""}
                    </div>
                  </div>
                  <button type="button" onClick={() => reprint(b)} className="h-8 shrink-0 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50"><Icon name="printer" /> {t("พิมพ์ซ้ำ", "Reprint")}</button>
                </div>
              ))}
            </div>
          )}
        </ERPModal>
      )}
    </>
  );
}
