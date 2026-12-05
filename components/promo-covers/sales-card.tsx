"use client";
/**
 * 🖼 ผลลัพธ์ชุดปกโปร (ข้อ 5.8) — ยอดขาย/ชิ้นของรุ่นในชุด ระหว่างโปร vs ช่วงยาวเท่ากันก่อนโปร (ออเดอร์จริง เฉพาะร้านในชุด)
 *   ตัวเลขนับขึ้น (ของกลาง CountUp) · ยอดเข้าชม/คลิก ร้านยังไม่ส่งให้ระบบ → บอกตรง ๆ
 */
import { CountUp } from "@/components/count-up";
import { thTime } from "@/lib/promo-cover";
import type { CampaignResults } from "./api";

const baht = (n: number) => `฿${Math.round(n).toLocaleString("th-TH")}`;
const num = (n: number) => Math.round(n).toLocaleString("th-TH");

function Change({ pct }: { pct: number | null }) {
  if (pct == null) return <span className="text-[11px] text-slate-400">ก่อนโปรไม่มียอด</span>;
  const tone = pct > 0 ? "text-emerald-700" : pct < 0 ? "text-rose-700" : "text-slate-500";
  return <span className={`text-[12px] font-medium ${tone}`}>{pct > 0 ? "+" : ""}{pct}%</span>;
}

export function SalesCard({ data, err, onRetry }: { data: CampaignResults | null; err: string | null; onRetry: () => void }) {
  if (err) return <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[12px] text-rose-700">โหลดยอดขายไม่สำเร็จ: {err} <button type="button" className="ml-1 underline" onClick={onRetry}>ลองใหม่</button></div>;
  if (!data) return <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-[68px] animate-pulse rounded-lg bg-slate-100" />)}</div>;
  if (!data.window || !data.during || !data.before) return <p className="rounded-lg bg-slate-50 p-2.5 text-[12px] text-slate-500">ยอดขายจะขึ้นเมื่อโปรเริ่มแล้ว (เทียบกับช่วงยาวเท่ากันก่อนโปร)</p>;
  const d = data.during, b = data.before;
  const box = "rounded-lg bg-slate-50 p-2.5";
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className={box}>
          <p className="text-[12px] text-slate-500">ยอดขายระหว่างโปร</p>
          <p className="flex items-baseline gap-2"><CountUp value={d.revenue} format={baht} className="text-lg font-medium text-slate-900" /><Change pct={data.change_revenue} /></p>
          <p className="text-[11px] text-slate-500">ก่อนโปร {baht(b.revenue)}</p>
        </div>
        <div className={box}>
          <p className="text-[12px] text-slate-500">จำนวนชิ้น</p>
          <p className="flex items-baseline gap-2"><CountUp value={d.qty} format={num} className="text-lg font-medium text-slate-900" /><Change pct={data.change_qty} /></p>
          <p className="text-[11px] text-slate-500">ก่อนโปร {num(b.qty)} ชิ้น</p>
        </div>
        <div className={box}>
          <p className="text-[12px] text-slate-500">ออเดอร์</p>
          <p><CountUp value={d.orders} format={num} className="text-lg font-medium text-slate-900" /></p>
          <p className="text-[11px] text-slate-500">ก่อนโปร {num(b.orders)} ออเดอร์</p>
        </div>
      </div>
      <p className="text-[11px] text-slate-400">ระหว่างโปร {thTime(data.window.from)} → {thTime(data.window.to)} · เทียบกับ {thTime(data.window.before_from)} → {thTime(data.window.from)} · นับเฉพาะรุ่นในชุด ร้านในชุด ออเดอร์ที่ไม่ยกเลิก · {data.views_note}</p>
    </div>
  );
}
