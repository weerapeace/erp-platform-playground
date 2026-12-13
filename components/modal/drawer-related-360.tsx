"use client";

// 🧩 แท็บ "ข้อมูลที่เกี่ยวข้อง (360)" ของกรอบ drawer สำเร็จรูป (สเปกการเงิน 0.1/9.1 · 2026-12-08)
//   แยกไฟล์จาก drawer-parts เพราะดึง MiniTable (กัน import วนกับ components/modal) → import ตรง "@/components/modal/drawer-related-360"

import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import type { MiniColumn } from "@/components/mini-table";
import { useViewPref } from "@/lib/use-view-pref";
import { tr } from "@/lib/lang";

// ตารางเล็ก (~25KB) โหลดตอนเปิดแท็บนี้จริง — แท็บนี้อยู่ใน drawer ไม่ได้โชว์ตอนเปิดหน้า (วัดแล้ว 2026-12-13 หน้ากระแสเงินสดโตเพราะตัวนี้)
const MiniTable = dynamic(() => import("@/components/mini-table").then((m) => m.MiniTable), {
  ssr: false,
  loading: () => <div className="py-6 text-center text-xs text-slate-400">{tr("กำลังโหลด…", "Loading…")}</div>,
});

/** กลุ่มข้อมูลที่เกี่ยวข้อง 1 ก้อน (เช่น "ใบสั่งซื้อ") */
export type Related360Group<T = Record<string, unknown>> = {
  key: string;
  label: string;
  rows: T[];
  /** จำนวนทั้งหมด (ถ้าโหลดมาไม่ครบ) · ไม่ส่ง = rows.length */
  total?: number;
  rowKey: (row: T) => string;
  columns: MiniColumn<T>[];
  /** URL รูปของแถว (มี = กดสลับ "รูปภาพ" ได้) */
  imageOf?: (row: T) => string | null | undefined;
  /** ชื่อใต้รูปในโหมดรูปภาพ */
  titleOf?: (row: T) => ReactNode;
  onOpen?: (row: T) => void;
  loading?: boolean;
  emptyText?: string;
};

/** ผลรวมจำนวนของทุกกลุ่ม — ใช้เป็นตัวเลขบนแท็บ "ข้อมูลที่เกี่ยวข้อง (360)" */
export function related360Count(groups: readonly { rows: readonly unknown[]; total?: number }[]): number {
  return groups.reduce((s, g) => s + (g.total ?? g.rows.length), 0);
}

/**
 * แท็บ "ข้อมูลที่เกี่ยวข้อง (360)" สำหรับ drawer ที่ไม่ใช่ตารางหลัก — แต่ละกลุ่มสลับดู ตาราง / รูปภาพ (จำต่อผู้ใช้)
 * drawer หน้าข้อมูลหลัก (MasterRecordDrawer) ใช้ RelationOne2Many ของตัวเองอยู่แล้ว ไม่ต้องใช้ตัวนี้
 */
export function DrawerRelated360({ groups, storageKey }: { groups: Related360Group<any>[]; storageKey: string }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (groups.length === 0) return <div className="py-8 text-center text-sm text-slate-400">{tr("ยังไม่มีข้อมูลที่เกี่ยวข้อง", "No related records yet")}</div>;
  return <div className="space-y-4">{groups.map((g) => <Related360Block key={g.key} group={g} storageKey={storageKey} />)}</div>;
}

function Related360Block({ group: g, storageKey }: { group: Related360Group<any>; storageKey: string }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const canImages = !!g.imageOf;
  const pref = useViewPref(`drawer360:${storageKey}:${g.key}`, ["table", "images"] as const, "table");
  const view = canImages ? pref.view : "table";
  const n = g.total ?? g.rows.length;
  return (
    <section className="rounded-xl border border-slate-200 bg-white px-3 py-3">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-700">{g.label} <span className="ml-1 rounded-full bg-slate-100 px-1.5 text-[11px] font-medium tabular-nums text-slate-500">{n}</span></h3>
        {canImages && (
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
            {(["table", "images"] as const).map((v) => (
              <button key={v} type="button" onClick={() => pref.setView(v)} aria-pressed={view === v}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${view === v ? "bg-white font-medium text-slate-800 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                <Icon name={v === "table" ? "table" : "photo"} size={14} />{v === "table" ? tr("ตาราง", "Table") : tr("รูปภาพ", "Images")}
              </button>
            ))}
          </div>
        )}
      </div>
      {g.loading ? (
        <div className="py-6 text-center text-xs text-slate-400">{tr("กำลังโหลด…", "Loading…")}</div>
      ) : view === "images" ? (
        g.rows.length === 0 ? <div className="py-6 text-center text-xs text-slate-400">{g.emptyText ?? tr("ไม่มีรายการ", "No items")}</div> : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {g.rows.map((r) => {
              const src = g.imageOf?.(r);
              return (
                <button key={g.rowKey(r)} type="button" onClick={g.onOpen ? () => g.onOpen?.(r) : undefined} className="min-w-0 text-left">
                  <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-slate-300">
                    {src ? <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Icon name="photo" size={22} />}
                  </div>
                  {g.titleOf && <div className="mt-1 truncate text-[11px] text-slate-600">{g.titleOf(r)}</div>}
                </button>
              );
            })}
          </div>
        )
      ) : (
        <MiniTable rows={g.rows} columns={g.columns} rowKey={g.rowKey} hideToolbar dense onRowClick={g.onOpen}
          emptyText={g.emptyText ?? tr("ไม่มีรายการ", "No items")} />
      )}
    </section>
  );
}
