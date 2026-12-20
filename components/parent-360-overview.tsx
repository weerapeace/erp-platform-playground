"use client";

/**
 * Parent360Overview — แท็บ "📊 ภาพรวม 360°" ใน Parent SKU
 * เห็นทุกด้านของสินค้าในหน้าเดียว: SKU ลูก · สต๊อก · ลงขายแพลตฟอร์ม · ยอดขาย · ทุกรายการที่ผูกกับรุ่นนี้ (ParentLinkedRecords)
 * ดึงจาก /api/parent-skus/[id]/overview (guardApi products.view) + /api/parent-skus/[id]/links
 */
import { useEffect, useState, useCallback, type ReactNode } from "react";
import { taskBriefUrl } from "@/app/tasks/task-reference-board";
import { apiFetch } from "@/lib/api";
import { postTypeLabel } from "@/lib/creative-tasks";
import { PlatformIcon } from "@/components/platform-icon";
import { ERPModal } from "@/components/modal";
import type { CreativeTaskItem, CreativeContentItem } from "@/app/api/parent-skus/[id]/creative-items/route";
import { ParentLinkedRecords } from "@/components/parent-linked-records";
import { useT } from "@/components/i18n";

type Overview = {
  skus: { total: number; active: number };
  /** null = ยังไม่มี SKU ไหนมีข้อมูลสต๊อก (lib/sku-stock) */
  stockOnHand: number | null;
  sales: { hasData: boolean; total: number; units: number; days: { date: string; sales: number; units: number }[] };
  parentCode: string;
  platforms: { drafts: number; published: number; matched: number; chips: { id: string; name_th: string; code: string; icon_key: string | null; live: boolean }[] };
  store: { listings: number };
  creative: { tasks: number; content: number; projects: number; boards: number };
};

function Stat({ label, value, sub, tone = "slate", href, onClick }: { label: string; value: number | string; sub?: string; tone?: string; href?: string; onClick?: () => void }) {
  const tones: Record<string, string> = {
    slate: "text-slate-800", indigo: "text-indigo-700", emerald: "text-emerald-700", violet: "text-violet-700", amber: "text-amber-700",
  };
  const inner = (
    <>
      <div className="text-[11px] text-slate-400 flex items-center gap-1">{label}{(href || onClick) && <span className="text-slate-300 group-hover:text-indigo-400">↗</span>}</div>
      <div className={`text-2xl font-semibold tabular-nums ${tones[tone] ?? tones.slate}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-400 mt-0.5">{sub}</div>}
    </>
  );
  const cls = "group block w-full text-left rounded-xl border border-slate-200 bg-white p-3 hover:border-indigo-300 hover:bg-indigo-50/30 transition-colors";
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a>;
  return <div className="rounded-xl border border-slate-200 bg-white p-3">{inner}</div>;
}

// ป๊อปอัป "งาน + คอนเทนต์" ของสินค้านี้ (แทนการเปิดหน้า Tasks)
function CreativeItemsModal({ parentId, onClose }: { parentId: string; onClose: () => void }) {
  const t = useT();
  const [data, setData] = useState<{ tasks: CreativeTaskItem[]; content: CreativeContentItem[] } | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch(`/api/parent-skus/${parentId}/creative-items`).then((r) => r.json())
      .then((j) => setData(j.error ? null : j)).catch(() => setData(null)).finally(() => setLoading(false));
  }, [parentId]);
  const badge = (s: string | null) => s ? <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">{s}</span> : null;
  const List = <T extends { id: string; title: string | null; status: string | null }>(items: T[], meta: (x: T) => string | null, empty: string, extra?: (x: T) => ReactNode) => (
    items.length === 0 ? <div className="text-xs text-slate-400 px-1 py-2">{empty}</div> : (
      <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg">
        {items.map((x) => (
          <div key={x.id} className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className="flex-1 truncate text-slate-700">{x.title || t("(ไม่มีชื่อ)", "(Untitled)")}</span>
            {meta(x) && <span className="text-[11px] text-slate-400 shrink-0">{meta(x)}</span>}
            {badge(x.status)}
            {extra?.(x)}
          </div>
        ))}
      </div>
    )
  );
  return (
    <ERPModal open onClose={onClose} size="lg" title={t("🎬 งาน + คอนเทนต์ ของสินค้านี้", "🎬 Tasks + content for this product")}
      footer={<div className="flex justify-end w-full"><button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ปิด", "Close")}</button></div>}>
      {loading ? <div className="py-8 text-center text-slate-400 text-sm">{t("กำลังโหลด…", "Loading…")}</div>
        : !data ? <div className="py-8 text-center text-slate-400 text-sm">{t("โหลดไม่สำเร็จ", "Couldn't load")}</div>
        : (
          <div className="space-y-4">
            <section>
              <div className="text-xs font-medium text-slate-500 mb-1.5">🗂 {t("งาน/ถ่าย/โพสต์", "Tasks/shoots/posts")} ({data.tasks.length})</div>
              {List(data.tasks, (tk) => tk.task_type, t("— ยังไม่มีงาน —", "— No tasks yet —"), (tk) => (<>
                <a href={`/tasks?task=${encodeURIComponent(tk.id)}`} target="_blank" rel="noopener noreferrer" className="text-[11px] text-violet-600 hover:underline shrink-0">{t("เปิดงาน", "Open task")}</a>
                <a href={taskBriefUrl(tk.id)} target="_blank" rel="noopener noreferrer" title={t("กระดานบรีฟของงานนี้", "Brief board for this task")} className="text-[11px] text-violet-600 hover:underline shrink-0">🎨 {t("กระดานบรีฟ", "Brief board")}</a>
              </>))}
            </section>
            <section>
              <div className="text-xs font-medium text-slate-500 mb-1.5">📝 {t("คอนเทนต์", "Content")} ({data.content.length})</div>
              {List(data.content, (ct) => postTypeLabel(ct.post_type) || null, t("— ยังไม่มีคอนเทนต์ —", "— No content yet —"))}
            </section>
          </div>
        )}
    </ERPModal>
  );
}

// กราฟแท่งยอดขายรายวัน (SVG เล็ก ๆ ไม่ใช้ lib)
function SalesBars({ days }: { days: { date: string; sales: number; units: number }[] }) {
  const t = useT();
  const max = Math.max(1, ...days.map((d) => d.sales));
  const W = 320, H = 64, bw = days.length ? W / days.length : W;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-16" preserveAspectRatio="none">
      {days.map((d, i) => {
        const h = Math.max(2, (d.sales / max) * (H - 6));
        return <rect key={d.date} x={i * bw + 1} y={H - h} width={Math.max(1, bw - 2)} height={h} rx={1} className="fill-emerald-400">
          <title>{d.date}: {d.sales.toLocaleString()}฿ · {d.units} {t("ชิ้น", "pcs")}</title>
        </rect>;
      })}
    </svg>
  );
}

export function Parent360Overview({ parentId }: { parentId: string | null }) {
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [creativeOpen, setCreativeOpen] = useState(false);   // ป๊อปอัปงาน/คอนเทนต์
  const t = useT();

  const load = useCallback(() => {
    if (!parentId) return;
    setLoading(true);
    apiFetch(`/api/parent-skus/${parentId}/overview`).then((r) => r.json())
      .then((j) => setData(j.error ? null : (j as Overview)))
      .catch(() => setData(null)).finally(() => setLoading(false));
  }, [parentId]);
  useEffect(() => { load(); }, [load]);

  if (!parentId) return <div className="text-sm text-slate-400 py-8 text-center">{t("บันทึกสินค้าก่อน แล้วค่อยดูภาพรวม", "Save the product first to see the overview")}</div>;
  if (loading) return <div className="text-sm text-slate-400 py-8 text-center">{t("กำลังโหลด…", "Loading…")}</div>;
  if (!data) return <div className="text-sm text-slate-400 py-8 text-center">{t("โหลดภาพรวมไม่สำเร็จ", "Couldn't load the overview")} <button onClick={load} className="text-indigo-600 underline">{t("ลองใหม่", "Retry")}</button></div>;

  const c = data.creative;
  const creativeTotal = c.tasks + c.content + c.projects + c.boards;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-500">{t("ภาพรวมทุกด้านของสินค้านี้ในหน้าเดียว", "Every side of this product on one page")}</p>
        <button onClick={load} className="text-xs text-slate-500 hover:text-violet-700 border border-slate-200 rounded-lg px-2 py-1 hover:bg-violet-50">🔄 {t("รีเฟรช", "Refresh")}</button>
      </div>

      {/* แถวสถิติหลัก (กดเจาะไปหน้าที่เกี่ยวได้) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <Stat label={t("SKU ลูก (ตัวขาย)", "Child SKUs (sellable)")} value={data.skus.total} sub={`${t("เปิดขาย", "Active")} ${data.skus.active}`} tone="indigo" />
        <Stat label={t("สต๊อกรวม (ทุกสี)", "Total stock (all colours)")} value={data.stockOnHand === null ? "—" : data.stockOnHand.toLocaleString()} sub={data.stockOnHand === null ? t("ยังไม่มีข้อมูลสต๊อก", "No stock data yet") : t("ชิ้น", "pcs")} tone="emerald" />
        <Stat label={t("ลงขายแพลตฟอร์ม", "Platform listings")} value={data.platforms.drafts} sub={`${t("ลงจริง", "Live")} ${data.platforms.published} · ${t("จับคู่ร้าน", "Shop matched")} ${data.platforms.matched}`} tone="violet"
          href={data.parentCode ? `/master/platform-sku?q=${encodeURIComponent(data.parentCode)}` : undefined} />
        <Stat label={t("คอนเทนต์/งาน", "Content/tasks")} value={creativeTotal} sub={`${t("งาน", "Tasks")} ${c.tasks} · ${t("คอนเทนต์", "Content")} ${c.content}`} tone="amber"
          onClick={creativeTotal > 0 ? () => setCreativeOpen(true) : undefined} />
      </div>
      {creativeOpen && parentId && <CreativeItemsModal parentId={parentId} onClose={() => setCreativeOpen(false)} />}

      {/* กราฟยอดขาย */}
      <div className="rounded-xl border border-slate-200 p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-medium text-slate-600">📈 {t("ยอดขาย (30 วันล่าสุด)", "Sales (last 30 days)")}</div>
          {data.sales.hasData && <div className="text-xs text-slate-500">{t("รวม", "Total")} <b className="text-emerald-700">{data.sales.total.toLocaleString()}฿</b> · {data.sales.units.toLocaleString()} {t("ชิ้น", "pcs")}</div>}
        </div>
        {data.sales.hasData ? <SalesBars days={data.sales.days} /> : (
          <div className="text-xs text-slate-400 py-4 text-center">{t("ยังไม่มีข้อมูลยอดขายของสินค้านี้ — อัปไฟล์ออเดอร์ที่", "No sales data for this product yet — upload order files in")} <a href="/master/platform-orders" target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">{t("ออเดอร์แพลตฟอร์ม", "Platform orders")}</a> {t("(จับคู่ SKU แล้วยอดจะขึ้นเอง) หรือนำเข้ายอดที่", "(sales appear once SKUs are matched) or import sales in")} <a href="/marketing/dashboard" target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">Marketing Dashboard</a></div>
        )}
      </div>

      {/* ลงขายแพลตฟอร์ม */}
      <div className="rounded-xl border border-slate-200 p-3">
        <div className="text-xs font-medium text-slate-600 mb-2">🏬 {t("ขายอยู่บนแพลตฟอร์ม", "Selling on platforms")}</div>
        {data.platforms.chips.length === 0 ? (
          <div className="text-xs text-slate-400">{t("ยังไม่ได้ตั้งค่าลงขายที่ร้านไหน — ไปที่แท็บ “แพลตฟอร์ม”", "Not set up on any shop yet — go to the “Platforms” tab")}</div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {data.platforms.chips.map((p) => (
              <span key={p.id} className={`inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded-full border ${p.live ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-slate-50 border-slate-200 text-slate-600"}`}>
                <PlatformIcon code={p.code} iconKey={p.icon_key} size={14} /> {p.name_th}
                {p.live && <span className="text-[10px]">● {t("ลงแล้ว", "Live")}</span>}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* 🔗 ทุกรายการที่ผูกกับรุ่นนี้ (ทะเบียนกลาง lib/parent-links-registry) — แทนกล่องนับ "เว็บร้าน/งานครีเอทีฟ" เดิม (เจ้าของขอ 2026-11-11) */}
      <ParentLinkedRecords parentId={parentId} />
    </div>
  );
}
