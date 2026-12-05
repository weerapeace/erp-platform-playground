"use client";

/**
 * ป๊อป "ผลิตเอง/ซื้อ ตามแบรนด์" (หน้าแนะนำสั่ง · แดชบอร์ด v2 ข้อเสนอ 2 · เจ้าของเลือก 2026-12-05)
 *   ใช้เดาสินค้าที่ยังไม่รู้ (ไม่ได้ตั้งรายรุ่น · ไม่มีสูตรผลิต · ไม่มีร้านที่ซื้อ) — ตั้งรายรุ่นชนะเสมอ
 *   กดแล้วบันทึกทันทีทีละแบรนด์ (PATCH /api/reorder/rules { brand_id, mode }) · แจ้งผลมีปุ่มย้อนกลับ · ลงประวัติ
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import type { SupplyMode } from "@/lib/reorder";

const OPTS: [SupplyMode | "", string][] = [["", "ไม่เดา"], ["make", "ผลิตเอง"], ["buy", "ซื้อมา"]];

export function BrandModeModal({ brands, current, canEdit, onSet, onClose }: {
  brands: { id: string; name: string }[];
  current: Record<string, SupplyMode>;
  canEdit: boolean;
  /** บันทึก 1 แบรนด์ (null = ไม่เดา) — หน้าแม่ทำแจ้งผล/ย้อนกลับ */
  onSet: (brandId: string, name: string, mode: SupplyMode | null) => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <ERPModal open onClose={onClose} size="sm" title="ผลิตเอง / ซื้อ ตามแบรนด์"
      description="ใช้เดาสินค้าที่ยังไม่รู้ (ไม่มีสูตรผลิต · ไม่มีร้านที่ซื้อ · ไม่ได้ตั้งรายรุ่น) — ตั้งรายรุ่นชนะเสมอ"
      footer={<div className="flex w-full justify-end"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">ปิด</button></div>}>
      {brands.length === 0 ? <p className="py-2 text-sm text-slate-400">ยังไม่มีแบรนด์</p> : (
        <div className="divide-y divide-slate-100">
          {brands.map((b) => {
            const v = current[b.id] ?? "";
            return (
              <div key={b.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-slate-800">{b.name}</span>
                <span className="inline-flex overflow-hidden rounded-md border border-slate-200 text-xs" role="group" aria-label={`ผลิต/ซื้อ ของ ${b.name}`}>
                  {OPTS.map(([k, label]) => (
                    <button key={k || "none"} type="button" disabled={!canEdit || busy === b.id} aria-pressed={v === k}
                      onClick={async () => { if (v === k) return; setBusy(b.id); try { await onSet(b.id, b.name, k || null); } finally { setBusy(null); } }}
                      className={`px-2.5 py-1 disabled:cursor-default ${v === k ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>{label}</button>
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {!canEdit && <p className="mt-2 text-xs text-slate-400">แก้ได้เฉพาะผู้มีสิทธิ์แก้สินค้าบนแพลตฟอร์ม</p>}
    </ERPModal>
  );
}
