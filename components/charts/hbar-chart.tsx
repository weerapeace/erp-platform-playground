"use client";

/**
 * HBarChart (ของกลาง) — แท่งนอนจัดอันดับ มีรูปเล็ก + รหัส เช่น "สินค้าขายดี 10 อันดับ" (HTML ล้วน อ่านง่ายบนมือถือ)
 *   ใช้: แดชบอร์ดช่องทางขาย (ข้อ 1.3 กราฟ 4) · หน้าสินค้าที่ขายได้ (ข้อ 2.5)
 *
 *   <HBarChart format={(v) => `฿${v}`} rows={[{ key, label: "เข็มขัดหนัง", sub: "KR45-01", value: 8200, image, href, hint: "39 ชิ้น" }]} />
 *
 * - เรียงตามที่ส่งมา (หน้าแม่เรียงเอง) · แถวมี href = ลิงก์ · onRowClick = กดแถว · รูปชี้ = ขยาย (HoverImage)
 * - แท่งค่อย ๆ ยืดตอนแสดงครั้งแรก (เคารพ prefers-reduced-motion)
 * ห้ามใช้เมื่อ: ตามเวลา (ใช้กราฟเส้น/แท่งตั้ง)
 */
import Link from "next/link";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useChartBox } from "./shared";

export type HBarRow = { key: string; label: string; sub?: string | null; value: number; hint?: string | null; image?: string | null; href?: string | null };

export function HBarChart({ rows, format = (v) => String(Math.round(v)), color = "#8b5cf6", showImages = true, emptyText = "ยังไม่มีข้อมูล", onRowClick, rank = true }: {
  rows: HBarRow[];
  format?: (v: number) => string;
  color?: string;
  showImages?: boolean;
  emptyText?: string;
  onRowClick?: (key: string) => void;
  /** โชว์เลขอันดับหน้าแถว */
  rank?: boolean;
}) {
  const { ref, grown } = useChartBox();
  if (!rows.length) return <div ref={ref}><p className="py-6 text-center text-sm text-slate-400">{emptyText}</p></div>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div ref={ref} className="space-y-1.5">
      {rows.map((r, i) => {
        const inner = (
          <>
            {rank && <span className={`w-5 shrink-0 text-center text-xs tabular-nums ${i < 3 ? "font-semibold text-violet-700" : "text-slate-400"}`}>{i + 1}</span>}
            {showImages && (r.image
              ? <HoverImage url={r.image} size={30} previewSize={240} alt={r.label} rounded="rounded" fallback="" />
              : <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded bg-slate-50 text-slate-300" title="ยังไม่จับคู่ ERP หรือยังไม่มีรูป"><Icon value="i:photo" /></span>)}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-xs text-slate-800" title={r.label}>{r.sub ? <span className="mr-1 font-mono text-slate-500">{r.sub}</span> : null}{r.label}</span>
                <span className="shrink-0 text-xs font-medium tabular-nums text-slate-900">{format(r.value)}</span>
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: grown ? `${Math.max(1.5, (r.value / max) * 100)}%` : "0%", background: color }} />
                </div>
                {r.hint && <span className="shrink-0 text-[11px] tabular-nums text-slate-400">{r.hint}</span>}
              </div>
            </div>
          </>
        );
        const cls = "flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left hover:bg-slate-50";
        return r.href ? <Link key={r.key} href={r.href} className={cls}>{inner}</Link>
          : onRowClick ? <button key={r.key} type="button" onClick={() => onRowClick(r.key)} className={cls}>{inner}</button>
          : <div key={r.key} className={cls}>{inner}</div>;
      })}
    </div>
  );
}
