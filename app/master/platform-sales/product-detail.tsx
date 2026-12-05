"use client";

// 📈 แผงรายละเอียดสินค้า 1 แถว (ข้อ 2.3 · เปิดจากการกดแถวในตาราง) — แยกช่องทาง/ร้าน · ยอดรายวัน · ออเดอร์ที่เกี่ยวข้อง (กดเปิดลิ้นชักออเดอร์กลาง)
import { useEffect, useMemo, useState } from "react";
import { SimpleBarChart } from "@/components/bar-chart";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { PlatformIcon } from "@/components/platform-icon";
import { ToneChip } from "@/components/tone-chip";
import { CopyButton } from "@/components/copy-button";
import { apiFetch } from "@/lib/api";
import { SALES_PLATFORM_LABEL, SALES_TAG_INFO, pctChange } from "@/lib/platform-sales/products";
import { OrderDetailDrawer } from "@/app/master/platform-orders/order-detail-drawer";
import type { Report, TableRow } from "./types";

type LineOrder = { id: string; order_no: string | null; ordered_at: string | null; platform: string; platform_code?: string | null; qty: number; amt: number; returned: boolean };
const baht = (n: number) => `฿${Math.round(n || 0).toLocaleString("th-TH")}`;
const num = (n: number) => Math.round(n || 0).toLocaleString("th-TH");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "—");

export function ProductDetail({ row, rep, mode, month, date, platformId, brandId }: {
  row: TableRow; rep: Report; mode: "month" | "day"; month: string; date: string; platformId: string; brandId: string;
}) {
  const [data, setData] = useState<{ daily: { date: string; qty: number; amt: number }[]; orders: LineOrder[]; order_count?: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [openOrder, setOpenOrder] = useState<string | null>(null);

  useEffect(() => {
    setData(null); setErr(null);
    const q = new URLSearchParams(mode === "day" ? { key: row.key, date } : { key: row.key, month });
    if (platformId) q.set("platform_id", platformId);
    if (brandId) q.set("brand_id", brandId);
    let alive = true;
    apiFetch(`/api/platform-sales/line?${q}`).then((r) => r.json()).then((j) => {
      if (!alive) return;
      if (j.error) setErr(j.error); else setData(j);
    }).catch(() => alive && setErr("โหลดรายละเอียดไม่สำเร็จ"));
    return () => { alive = false; };
  }, [row.key, mode, month, date, platformId, brandId]);

  const platforms = useMemo(() => Object.entries(row.by_platform).map(([code, v]) => ({ code, qty: v?.qty ?? 0, amt: v?.amt ?? 0 })).sort((a, b) => b.amt - a.amt), [row.by_platform]);
  const pfName = (code: string) => rep.by_platform.find((p) => p.code === code)?.name ?? SALES_PLATFORM_LABEL[code] ?? code;
  const orderCols: MiniColumn<LineOrder>[] = [
    { key: "at", header: "เวลา", width: "7.5rem", sortValue: (o) => o.ordered_at ?? "", cell: (o) => <span className="text-xs text-slate-500">{when(o.ordered_at)}</span> },
    // เลขออเดอร์ 15-16 หลักต้องไม่ทับคอลัมน์ข้าง (สเปก v2 บรรทัด 128): กว้างขั้นต่ำพอเลขเต็ม + ตัวพิมพ์ดีด · จอแคบ = เลื่อนตารางซ้าย-ขวา (stickyCols ล็อกเวลาไว้)
    { key: "no", header: "ออเดอร์", width: "minmax(12.5rem, 1fr)", cell: (o) => (
      <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
        <span className="font-mono text-xs text-blue-700 hover:underline" title="เปิดรายละเอียดออเดอร์">{o.order_no ?? o.id.slice(0, 8)}</span>
        {o.order_no && <CopyButton value={o.order_no} title="คัดลอกเลขออเดอร์" />}
        {o.returned && <ToneChip tone="danger">คืน</ToneChip>}
      </span>
    ) },
    { key: "pf", header: "ช่อง", width: "2.5rem", align: "center", cell: (o) => <PlatformIcon code={o.platform_code} name={o.platform} size={18} /> },
    { key: "qty", header: "ชิ้น", width: "3.5rem", align: "right", sortValue: (o) => o.qty, cell: (o) => <span className="tabular-nums">{num(o.qty)}</span> },
    { key: "amt", header: "฿", width: "5.5rem", align: "right", sortValue: (o) => o.amt, cell: (o) => <span className="tabular-nums">{baht(o.amt)}</span> },
  ];
  const growth = pctChange(row.amt, row.prev_amt);

  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">ชิ้น</div><div className="font-semibold">{num(row.qty)}</div></div>
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">ยอด</div><div className="font-semibold text-emerald-700">{baht(row.amt)}</div>
          {growth != null && <div className={`text-[11px] ${growth >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{growth >= 0 ? "▲" : "▼"} {Math.abs(growth)}% เทียบเดือนก่อน</div>}</div>
        <div className="rounded-lg bg-slate-50 p-2"><div className="text-[11px] text-slate-500">คืน</div><div className={`font-semibold ${row.ret_qty ? "text-rose-700" : ""}`}>{num(row.ret_qty)} ชิ้น</div>
          {row.ret_rate != null && row.ret_qty > 0 && <div className="text-[11px] text-slate-500">{row.ret_rate.toFixed(1)}% · {baht(row.ret_amt)}</div>}</div>
      </div>

      {row.tags.length > 0 && (
        <div className="space-y-1">{row.tags.map((t) => <div key={t} className="flex items-center gap-2"><ToneChip tone={SALES_TAG_INFO[t].tone}>{SALES_TAG_INFO[t].label}</ToneChip><span className="text-xs text-slate-500">แนะนำ: {SALES_TAG_INFO[t].advice}</span></div>)}</div>
      )}
      {row.stock != null && <div className="text-xs text-slate-600">คงเหลือบนร้าน <b>{num(row.stock)}</b> ชิ้น</div>}

      <section>
        <h4 className="mb-1 text-xs font-semibold text-slate-600">แยกตามช่องทาง</h4>
        <div className="space-y-1">
          {platforms.map((p) => (
            <div key={p.code} className="flex items-center gap-2">
              <PlatformIcon code={p.code} size={16} /><span className="w-20 text-slate-700">{pfName(p.code)}</span>
              <span className="relative h-3 flex-1 overflow-hidden rounded bg-slate-100"><span className="absolute inset-y-0 left-0 rounded bg-blue-400" style={{ width: `${row.amt ? (p.amt / row.amt) * 100 : 0}%` }} /></span>
              <span className="w-28 text-right tabular-nums text-slate-600">{num(p.qty)} ชิ้น · {baht(p.amt)}</span>
            </div>
          ))}
        </div>
        {row.by_shop.length > 1 && <div className="mt-2 flex flex-wrap gap-1">{row.by_shop.map((s) => <span key={s.shop} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{s.shop} {num(s.qty)}</span>)}</div>}
      </section>

      {row.children && row.children.length > 0 && (
        <section>
          <h4 className="mb-1 text-xs font-semibold text-slate-600">SKU ในรุ่นนี้</h4>
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {[...row.children].sort((a, b) => b.amt - a.amt).map((c) => (
              <div key={c.key} className="flex items-center gap-2 px-2 py-1 text-xs"><code className="font-mono text-slate-600">{c.code}</code><span className="flex-1 truncate text-slate-500">{c.color ?? ""}</span><span className="tabular-nums">{num(c.qty)} ชิ้น · {baht(c.amt)}</span></div>
            ))}
          </div>
        </section>
      )}
      {row.set_items && <section><h4 className="mb-1 text-xs font-semibold text-slate-600">🎁 ในชุดมี</h4><div className="text-xs text-slate-600">{row.set_items.map((s) => `${s.code} ×${s.qty}`).join(" · ")}</div></section>}

      {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{err}</div>}
      {!data && !err && <div className="h-32 animate-pulse rounded-lg bg-slate-100" />}
      {data && mode === "month" && data.daily.length > 0 && (
        <section>
          <h4 className="mb-1 text-xs font-semibold text-slate-600">ยอดรายวัน (ชิ้น)</h4>
          <SimpleBarChart height={140} data={data.daily.map((d) => ({ key: d.date, label: String(Number(d.date.slice(8, 10))), value: d.qty, hint: baht(d.amt) }))} format={(v) => `${num(v)} ชิ้น`} />
        </section>
      )}
      {data && (
        <MiniTable rows={data.orders} columns={orderCols} rowKey={(o) => o.id} hideSearch dense countUnit="ออเดอร์" maxHeightClass="max-h-[360px]" stickyHeader stickyCols={1}
          title={<span className="text-xs font-semibold text-slate-600">ออเดอร์ที่มีสินค้านี้{data.order_count && data.order_count > data.orders.length ? ` (โชว์ ${num(data.orders.length)} จาก ${num(data.order_count)} ใบ ใหม่สุดก่อน)` : ""} — กดเพื่อเปิดออเดอร์</span>}
          onRowClick={(o) => setOpenOrder(o.id)} emptyText="ไม่มีออเดอร์" />
      )}
      {openOrder && data && <OrderDetailDrawer id={openOrder} ids={data.orders.map((o) => o.id)} onNavigate={setOpenOrder} onClose={() => setOpenOrder(null)} />}
    </div>
  );
}
