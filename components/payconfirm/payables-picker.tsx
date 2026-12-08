"use client";
/**
 * ป๊อป "ดูบิลค้างทั้งหมด" (PayConfirm ข้อ 5.2) — ค้นหาได้ · กรองประเภท · ยอดตรงกับสลิปขึ้นก่อน
 *   ข้อมูล = GET /api/payconfirm/payables (ตัวคิดเดียวกับหน้ากระแสเงินสด) · เลือกแล้วยังไม่ตัด (ต้องกดยืนยันตัดยอดอีกที)
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { LoadingState, EmptyState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date";
import { PAY_TARGETS } from "@/lib/payconfirm";
import { money, readJson, type Payable } from "./shared";

export function PayablesPickerModal({ open, onClose, onPick, slipAmount }: { open: boolean; onClose: () => void; onPick: (p: Payable) => void; slipAmount: number | null }) {
  const [rows, setRows] = useState<Payable[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [src, setSrc] = useState<string>("");

  useEffect(() => {
    if (!open) return;
    (async () => {
      setLoading(true); setError("");
      const res = await apiFetch("/api/payconfirm/payables");
      const j = await readJson(res);
      if (!res.ok || j.error) setError(String(j.error || "โหลดไม่สำเร็จ")); else setRows((j.rows ?? []) as Payable[]);
      setLoading(false);
    })();
  }, [open]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows
      .filter((r) => !src || r.source === src)
      .filter((r) => !s || `${r.ref} ${r.party} ${r.amount}`.toLowerCase().includes(s))
      .map((r) => ({ r, exact: slipAmount != null && Math.abs(r.amount - slipAmount) < 0.011 }))
      .sort((a, b) => Number(b.exact) - Number(a.exact) || a.r.date.localeCompare(b.r.date))
      .slice(0, 300);
  }, [rows, q, src, slipAmount]);

  const sources = Object.entries(PAY_TARGETS);

  return (
    <ERPModal open={open} onClose={onClose} title="บิลค้างจ่ายทั้งหมด" size="lg" defaultExpanded={false} storageKey="payconfirm-payables">
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <span className="absolute left-2 top-2 text-slate-400"><Icon value="i:search" size={16} /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นเลขเอกสาร ชื่อร้าน หรือยอด" className="w-full rounded border border-slate-300 py-1.5 pl-8 pr-2" autoFocus />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setSrc("")} className={`rounded-full border px-2.5 py-1 text-xs ${!src ? "border-orange-300 bg-orange-50 text-orange-800" : "border-slate-200"}`}>ทั้งหมด</button>
          {sources.map(([k, v]) => (
            <button key={k} type="button" onClick={() => setSrc(k)} className={`rounded-full border px-2.5 py-1 text-xs ${src === k ? "border-orange-300 bg-orange-50 text-orange-800" : "border-slate-200"}`}>{v?.label}</button>
          ))}
        </div>
        <div className="text-xs text-slate-400">หนี้ธนาคาร (เงินกู้) / บัตร / ร้านค้า / ค่าใช้จ่ายประจำ / เงินเดือน · โอนจีนและ Subscription เปิดในเฟสถัดไป</div>
        {loading ? <LoadingState rows={5} /> : error ? <div className="text-red-700">{error}</div> : list.length === 0 ? (
          <EmptyState title="ไม่พบรายการที่ค้นหา" hint="ลองเปลี่ยนคำค้นหรือประเภท" />
        ) : (
          <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {list.map(({ r, exact }) => (
              <button key={r.id} type="button" onClick={() => onPick(r)} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{r.ref} · {r.party}</span>
                  <span className="block text-xs text-slate-500">{PAY_TARGETS[r.source as keyof typeof PAY_TARGETS]?.label ?? r.source} · ครบ {formatDate(r.date)}</span>
                </span>
                <span className={`whitespace-nowrap text-sm ${exact ? "text-emerald-700" : ""}`}>฿{money(r.amount)}</span>
                {exact && <span className="whitespace-nowrap rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">ยอดตรง</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </ERPModal>
  );
}
