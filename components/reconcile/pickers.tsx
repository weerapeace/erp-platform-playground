"use client";
/**
 * ตัวเลือกในหน้าตรวจตามสเตทเมนต์
 *   MatchPickerModal   — "จับคู่กับรายการที่มีอยู่": แท็บ รายการค้างจ่าย (ตัดยอดให้ · GET /api/payconfirm/payables ตัวคิดเดียวกับกระแสเงินสด)
 *                        / รายการที่บันทึกแล้วแต่ยังไม่จับคู่ (แค่จับคู่ ไม่ตัดซ้ำ) · ยอดใกล้ขึ้นก่อน · ค้นหาได้
 *   OtherAccountModal  — "จ่ายจากบัญชีอื่น": เลือกบัญชีบริษัทที่จ่ายจริง
 *   เลือกแล้วยังไม่ทำ — หน้าหลักเปิดกล่องยืนยันอีกที
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { LoadingState, EmptyState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date";
import type { SystemRecord } from "@/lib/reconcile";
import { accountChipText, baht, companyColor, companyShort, readJson, type BankAccount } from "./shared";

export type Payable = { id: string; source: string; ref: string; party: string; amount: number; date: string; href: string | null; companyId: string | null };
export type MatchPick = { kind: "payable"; p: Payable } | { kind: "record"; r: SystemRecord };

export function MatchPickerModal({ open, onClose, amount, direction, unpaired, companyId, onPick }: {
  open: boolean; onClose: () => void; amount: number; direction: "in" | "out"; unpaired: SystemRecord[]; companyId: string | null; onPick: (m: MatchPick) => void;
}) {
  const [tab, setTab] = useState<"payable" | "record">(direction === "out" ? "payable" : "record");
  const [rows, setRows] = useState<Payable[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => { if (open) { setTab(direction === "out" ? "payable" : "record"); setQ(""); } }, [open, direction]);
  useEffect(() => {
    if (!open || direction !== "out") return;
    (async () => {
      setLoading(true); setError("");
      const res = await apiFetch("/api/payconfirm/payables");
      const j = await readJson(res);
      if (!res.ok || j.error) setError(String(j.error || "โหลดไม่สำเร็จ")); else setRows((j.rows ?? []) as Payable[]);
      setLoading(false);
    })();
  }, [open, direction]);

  const near = (x: number) => Math.abs(Math.abs(x) - amount);
  const match = (t: string) => !q.trim() || t.toLowerCase().includes(q.trim().toLowerCase());
  const payables = useMemo(() => rows.filter((p) => (!companyId || !p.companyId || p.companyId === companyId) && match(`${p.ref} ${p.party} ${p.amount}`)).sort((a, b) => near(a.amount) - near(b.amount)).slice(0, 200),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, q, amount, companyId]);
  const records = useMemo(() => unpaired.filter((r) => (direction === "out" ? r.amount < 0 : r.amount > 0) && match(`${r.title} ${r.party} ${r.amount}`)).sort((a, b) => near(a.amount) - near(b.amount)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [unpaired, q, amount, direction]);

  const item = (key: string, title: string, sub: string, amt: number, onClick: () => void) => (
    <button key={key} type="button" onClick={onClick} className="flex min-h-[48px] w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50">
      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{title}</span><span className="block truncate text-xs text-slate-500">{sub}</span></span>
      <span className={`whitespace-nowrap font-semibold ${Math.abs(Math.abs(amt) - amount) < 0.011 ? "text-emerald-700" : ""}`}>{baht(Math.abs(amt))}</span>
    </button>
  );

  return (
    <ERPModal open={open} onClose={onClose} title="จับคู่กับรายการที่มีอยู่" description={`ยอดในสเตทเมนต์ ${baht(amount)} — ยอดใกล้ขึ้นก่อน`} size="md" defaultExpanded={false} storageKey="reconcile-match">
      <div className="space-y-3">
        <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "payable" | "record")}
          items={[
            ...(direction === "out" ? [{ key: "payable", label: "รายการค้างจ่าย (ตัดยอดให้)" }] : []),
            { key: "record", label: `บันทึกแล้วแต่ยังไม่จับคู่ (${records.length})` },
          ]} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นเลขเอกสาร / ชื่อ / ยอด" className="min-h-[40px] w-full rounded-md border border-slate-300 px-3 text-sm" />
        <div className="max-h-[55vh] divide-y divide-slate-100 overflow-auto rounded-md border border-slate-200">
          {tab === "payable" && (loading ? <LoadingState rows={4} /> : error ? <div className="p-3 text-sm text-red-700">{error}</div>
            : payables.length === 0 ? <EmptyState title="ไม่พบรายการค้างจ่าย" hint="ลองเปลี่ยนคำค้น" />
              : payables.map((p) => item(p.id, `${p.ref} · ${p.party}`, `ครบกำหนด ${formatDate(p.date)}`, p.amount, () => onPick({ kind: "payable", p }))))}
          {tab === "record" && (records.length === 0 ? <EmptyState title="ไม่มีรายการที่บันทึกแล้วรอจับคู่" hint="รายการในช่วงวันนี้ถูกจับคู่ครบแล้ว" />
            : records.map((r) => item(r.ref, `${r.title}${r.party ? ` · ${r.party}` : ""}`, `${r.verb} ${formatDate(r.date)}`, r.amount, () => onPick({ kind: "record", r }))))}
        </div>
      </div>
    </ERPModal>
  );
}

export function OtherAccountModal({ open, onClose, accounts, currentId, onPick }: {
  open: boolean; onClose: () => void; accounts: BankAccount[]; currentId: string; onPick: (a: BankAccount) => void;
}) {
  const list = accounts.filter((a) => a.id !== currentId);
  return (
    <ERPModal open={open} onClose={onClose} title="จ่ายจากบัญชีอื่น" description="เลือกบัญชีที่จ่ายจริง — รายการนี้จะย้ายไปตรวจกับสเตทเมนต์ของบัญชีนั้น" size="sm" storageKey="reconcile-other-account">
      {list.length === 0 ? <EmptyState title="ยังไม่มีบัญชีอื่น" hint="เพิ่มบัญชีบริษัทที่หน้า ยืนยันการจ่ายเงิน (ปุ่มตั้งค่า)" /> : (
        <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {list.map((a) => (
            <button key={a.id} type="button" onClick={() => onPick(a)} className="flex min-h-[48px] w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: companyColor(a.company_code) }} />
              <span className="font-medium" style={{ color: companyColor(a.company_code) }}>{companyShort(a)}</span>
              <span>{accountChipText(a)}</span>
              <Icon value="i:chevron-right" size={16} className="ml-auto text-slate-400" />
            </button>
          ))}
        </div>
      )}
    </ERPModal>
  );
}
