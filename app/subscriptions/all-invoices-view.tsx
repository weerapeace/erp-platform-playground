"use client";

/**
 * มุมมอง "ใบเสร็จ" — รวมใบเสร็จ PDF ของทุก subscription + กรองตามเดือน
 * ใช้ DataTable กลาง (ค้นหา/เรียง/ส่งออก) · เปิด/ลบไฟล์ได้
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { DataTable } from "@/components/data-table";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { ColumnDef } from "@tanstack/react-table";
import { toTHB, fmtBaht, fmtCost, invoiceFileIcon, type SubSettings, type SubInvoice, type Currency, type Subscription } from "@/lib/subscriptions";
import { MissingInvoicesPanel } from "./missing-invoices-panel";
import { InvoiceEditModal } from "./invoice-edit-modal";
import { isBillDeletePending, scheduleBillDelete } from "./bill-delete";

type InvoiceRow = SubInvoice & { sub_name: string | null; sub_email: string | null; sub_profile: string | null; sub_card_name: string | null };

function fmtMonth(ym: string): string {
  const [y, m] = (ym ?? "").split("-");
  const names = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const idx = parseInt(m, 10) - 1;
  return names[idx] ? `${names[idx]} ${Number(y) + 543}` : ym;
}
// signed url + บังคับดาวน์โหลด (Supabase รองรับ ?download=ชื่อไฟล์)
const dlUrl = (u: string, n: string) => `${u}${u.includes("?") ? "&" : "?"}download=${encodeURIComponent(n)}`;


export function AllInvoicesView({ canEdit, settings, subs, onOpenProfiles }: {
  canEdit: boolean; settings: SubSettings; subs: Subscription[];
  /** เปิดทะเบียนโปรไฟล์ Chrome ไฮไลต์อีเมลนี้ (ปุ่มในแจ้งเตือนยังไม่เชื่อม Gmail) */
  onOpenProfiles?: (email: string) => void;
}) {
  const toast = useToast();
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [backfilling, setBackfilling] = useState(false);
  // แก้ไขใบเสร็จที่แนบไว้ (เดือน/รายการ/ยอด/วันที่/เปลี่ยนไฟล์)
  const [editInv, setEditInv] = useState<InvoiceRow | null>(null);
  const [tick, setTick] = useState(0); // บอกพาเนล "บิลที่ยังขาด" ให้โหลดใหม่เมื่อข้อมูลใบเสร็จเปลี่ยน

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/subscriptions/invoices");
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      setRows(((j.data ?? []) as InvoiceRow[]).filter((r) => !isBillDeletePending(r.id)));
      setMonths((j.months ?? []) as string[]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "โหลดใบเสร็จไม่สำเร็จ");
    } finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(
    () => (month === "all" ? rows : rows.filter((r) => r.month === month)),
    [rows, month],
  );
  const totalTHB = useMemo(
    () => filtered.reduce((s, r) => s + (r.amount != null ? toTHB(Number(r.amount), (r.currency || "THB") as Currency, settings) : 0), 0),
    [filtered, settings],
  );

  // ลบแบบย้อนกลับได้ (ตัวจับเวลากลางเดียวกับแผงบิลในฟอร์ม) — ซ่อนแถวทันที ลบจริงเมื่อปุ่ม "ย้อนกลับ" หมดเวลา
  const handleDelete = useCallback((inv: InvoiceRow) => {
    let at = -1;
    setRows((prev) => { at = prev.findIndex((r) => r.id === inv.id); return prev.filter((r) => r.id !== inv.id); });
    const label = `${inv.sub_name ? `${inv.sub_name} · ` : ""}${fmtMonth(inv.month)}`;
    const cancel = scheduleBillDelete(inv.subscription_id, inv.id, {
      onDone: () => setTick((t) => t + 1), // ลบแล้วเดือนนั้นอาจกลับไปเป็น "บิลที่ยังขาด"
      onError: (e) => {
        toast.error(`ลบใบเสร็จ ${label} ไม่สำเร็จ`, { details: e });
        void load();
      },
    });
    toast.undo(`ลบใบเสร็จ ${label} แล้ว`, () => {
      if (!cancel()) return; // หมดเวลา ลบไปแล้ว
      setRows((prev) => {
        if (prev.some((r) => r.id === inv.id)) return prev;
        const next = [...prev];
        next.splice(at < 0 ? next.length : Math.min(at, next.length), 0, inv);
        return next;
      });
    });
  }, [toast, load]);

  const openEditInv = useCallback((inv: InvoiceRow) => setEditInv(inv), []);

  const unparsed = useMemo(() => rows.filter((r) => !r.parsed_at).length, [rows]);

  /**
   * ตัวเลือก "รายการ" ในป๊อปอัปแก้ไข — เรียงตามชื่อ
   * ⚠️ ตารางนี้รวมใบเสร็จของรายการส่วนตัวด้วย แต่ subs ที่ส่งมาเป็นรายการงานเท่านั้น
   *    ถ้าไม่มีรายการปัจจุบันอยู่ใน list ต้องใส่เพิ่ม ไม่งั้น dropdown จะเด้งไปตัวแรก = ย้ายใบเสร็จโดยไม่ตั้งใจ
   */
  const subOptions = useMemo(() => {
    const list = [...subs].sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ id: s.id, name: s.name }));
    if (editInv && !list.some((s) => s.id === editInv.subscription_id)) {
      list.unshift({ id: editInv.subscription_id, name: editInv.sub_name ?? "(รายการปัจจุบัน)" });
    }
    return list;
  }, [subs, editInv]);

  // อ่าน PDF ที่แนบไว้แล้ว (ย้อนหลัง) — วนจนหมด
  const runBackfill = useCallback(async () => {
    setBackfilling(true);
    try {
      let total = 0, withData = 0, guard = 0;
      while (guard++ < 20) {
        const res = await apiFetch("/api/subscriptions/invoices/parse-existing", { method: "POST" });
        const j = await res.json();
        if (j.error) throw new Error(j.error);
        total += j.processed ?? 0; withData += j.withData ?? 0;
        if ((j.remaining ?? 0) <= 0 || (j.processed ?? 0) === 0) break;
      }
      toast.success(`อ่านบิลแล้ว ${total} ใบ · พบข้อมูล ${withData} ใบ`);
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "อ่านไม่สำเร็จ"); }
    finally { setBackfilling(false); }
  }, [toast, load]);

  const columns = useMemo<ColumnDef<InvoiceRow>[]>(() => [
    { id: "month", accessorKey: "month", header: "เดือน", size: 120,
      cell: ({ getValue }) => <span className="text-sm text-slate-700">{fmtMonth(getValue() as string)}</span> },
    { id: "sub_name", accessorKey: "sub_name", header: "รายการ", size: 220,
      cell: ({ getValue }) => <span className="text-sm font-medium text-slate-800">{(getValue() as string) || "—"}</span> },
    { id: "sub_card_name", accessorKey: "sub_card_name", header: "ชื่อในบิลบัตร", size: 170,
      cell: ({ getValue }) => { const v = getValue() as string | null; return v ? <span className="text-xs text-slate-600">{v}</span> : <span className="text-xs text-slate-300">—</span>; } },
    { id: "profile", accessorKey: "sub_profile", header: "โปรไฟล์/บัญชี", size: 200,
      meta: { filterable: true, filterType: "select", filterLabel: "โปรไฟล์/บัญชี" },
      cell: ({ row }) => {
        const inv = row.original;
        return <span className="text-xs text-slate-500 truncate block" title={inv.sub_email ?? ""}>{inv.sub_profile || inv.sub_email || "—"}</span>;
      } },
    { id: "invoice_date", accessorKey: "invoice_date", header: "วันที่ตัด (ในบิล)", size: 120,
      cell: ({ getValue }) => { const d = getValue() as string | null; return <span className="text-xs text-slate-600">{d || <span className="text-slate-300">—</span>}</span>; } },
    { id: "amount", accessorKey: "amount", header: "จำนวนเงิน", size: 120,
      cell: ({ row }) => { const inv = row.original; if (inv.amount == null) return <span className="text-xs text-slate-300">—</span>;
        const neg = Number(inv.amount) < 0;
        return <span className={`text-sm font-mono tabular-nums ${neg ? "text-red-600" : "text-slate-700"}`}>{fmtCost(Number(inv.amount), (inv.currency || "THB") as Currency)}</span>; } },
    { id: "amount_thb", header: "≈ ฿ (บาท)", size: 130,
      accessorFn: (r) => (r.amount != null ? toTHB(Number(r.amount), (r.currency || "THB") as Currency, settings) : 0),
      meta: {
        // รวมยอดท้ายตาราง (บาท) — รวมทุกแถวที่กรอง (function form เพราะเป็นคอลัมน์คำนวณ)
        summary: (rs) => {
          const t = (rs as InvoiceRow[]).reduce((a, r) => a + (r.amount != null ? toTHB(Number(r.amount), (r.currency || "THB") as Currency, settings) : 0), 0);
          return <span className={t < 0 ? "text-red-700" : "text-indigo-700"}>{fmtBaht(t)}</span>;
        },
      },
      cell: ({ row }) => { const inv = row.original; if (inv.amount == null) return <span className="text-xs text-slate-300">—</span>;
        const thb = toTHB(Number(inv.amount), (inv.currency || "THB") as Currency, settings);
        return <span className={`text-sm font-mono tabular-nums ${thb < 0 ? "text-red-600" : "text-indigo-600"}`}>{fmtBaht(thb, 2)}</span>; } },
    { id: "file_name", accessorKey: "file_name", header: "ไฟล์", size: 260,
      cell: ({ getValue }) => { const n = getValue() as string;
        return <span className="text-sm text-slate-600 inline-flex items-center gap-1.5"><span>{invoiceFileIcon(n)}</span><span className="truncate">{n}</span></span>; } },
    {
      id: "actions", header: "", size: 190, enableSorting: false,
      cell: ({ row }) => {
        const inv = row.original;
        return (
          <div className="flex items-center gap-1 justify-end" onClick={(e) => e.stopPropagation()}>
            {inv.url ? (
              <>
                <a href={inv.url} target="_blank" rel="noopener noreferrer" title="เปิดดู"
                  className="h-7 px-2.5 inline-flex items-center rounded-md border border-slate-200 text-xs text-slate-600 hover:bg-slate-50">🔗 เปิด</a>
                <a href={dlUrl(inv.url, inv.file_name)} title="ดาวน์โหลดไฟล์"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 text-xs text-slate-600 hover:bg-slate-50">⬇</a>
              </>
            ) : <span className="text-xs text-slate-300">—</span>}
            {canEdit && (
              <>
                <button onClick={() => openEditInv(inv)} title="แก้ไขจำนวนเงิน/วันที่"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 text-xs hover:bg-slate-50">✎</button>
                <button onClick={() => handleDelete(inv)} title="ลบ"
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 text-xs text-slate-400 hover:bg-red-50 hover:text-red-500">🗑</button>
              </>
            )}
          </div>
        );
      },
    },
  ], [canEdit, handleDelete, openEditInv, settings]);

  return (
    <div className="space-y-3">
      {/* บิลที่ยังขาด */}
      <MissingInvoicesPanel canEdit={canEdit} refreshKey={tick} monthFilter={month} onOpenProfiles={onOpenProfiles}
        onAttached={() => { setTick((t) => t + 1); load(); }} />

      {/* ตัวกรองเดือน */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <span className="text-xs font-medium text-slate-500">เดือน:</span>
          <select value={month} onChange={(e) => setMonth(e.target.value)}
            className="h-9 px-2 border border-slate-200 rounded-lg text-sm bg-white outline-none focus:border-indigo-400">
            <option value="all">ทุกเดือน ({rows.length})</option>
            {months.map((m) => (
              <option key={m} value={m}>{fmtMonth(m)} ({rows.filter((r) => r.month === m).length})</option>
            ))}
          </select>
        </label>
        <span className="text-xs text-slate-400">แสดง {filtered.length} ใบเสร็จ · รวม ≈ <b className={totalTHB < 0 ? "text-red-600" : "text-indigo-600"}>{fmtBaht(totalTHB)}</b></span>
        {canEdit && unparsed > 0 && (
          <button onClick={runBackfill} disabled={backfilling}
            className="ml-auto h-9 px-3 text-xs font-medium border border-indigo-200 text-indigo-600 bg-white rounded-lg hover:bg-indigo-50 disabled:opacity-50"
            title="อ่านไฟล์ PDF ที่แนบไว้แล้ว เพื่อดึงวันที่/ยอดเงิน">
            {backfilling ? "กำลังอ่าน…" : `🔄 อ่านบิลที่แนบ (${unparsed})`}
          </button>
        )}
      </div>

      <DataTable
        tableId="subscription-invoices"
        data={filtered}
        columns={columns}
        loading={loading}
        searchableKeys={["sub_name", "sub_card_name", "sub_profile", "sub_email", "file_name", "month"]}
        searchPlaceholder="ค้นหา รายการ / ชื่อไฟล์…"
        exportFilename="subscription-invoices"
        exportEntityType="subscription_invoices"
        pageSize={25}
        emptyMessage="ยังไม่มีใบเสร็จ — อัปโหลดได้ที่ปุ่ม 🧾 ของแต่ละรายการ"
      />

      {/* แก้ไขใบเสร็จที่แนบไว้ (ป๊อปกลาง — แผงบิลในฟอร์มใช้ตัวเดียวกัน) */}
      <InvoiceEditModal inv={editInv} subOptions={subOptions} onClose={() => setEditInv(null)}
        onSaved={() => { setEditInv(null); setTick((t) => t + 1); void load(); }} />
    </div>
  );
}
