"use client";

// 🧩 "ข้อมูลที่เกี่ยวข้อง (360)" ของ drawer หน้าข้อมูลหลัก (MasterRecordDrawer)
//   = รายการจากโมดูลอื่นที่ชี้กลับมาหาระเบียนนี้ (reverse one2many อัตโนมัติ · /api/admin/reverse-relations)
//   เจ้าของเลือก 2026-12-08 (สเปกการเงิน 0.1 ข้อเสนอ 3): ย้ายจากท้ายหน้าเป็น "แท็บมีตัวเลข" · แต่ละก้อนสลับ ตาราง/รูปภาพ ได้ (RelationOne2Many)
//   ตัวเลขบนแท็บ = นับจริงจาก API ทีละโมดูล (limit=1 อ่านแค่ total)

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { RelationOne2Many } from "@/components/relation-multi";

export type ReverseRel = { source_module_key: string; source_label: string; fk_column: string; label_field: string; sub_fields: string[]; image_field: string | null };

const relKey = (rr: ReverseRel) => `${rr.source_module_key}|${rr.fk_column}`;

/** จำนวนรวมของทุกโมดูลที่เกี่ยวข้อง (null = กำลังนับ / นับไม่ได้) */
export function useRelated360Count(rels: ReverseRel[], recordId: string | null, enabled: boolean): number | null {
  const [count, setCount] = useState<number | null>(null);
  const sig = rels.map(relKey).join(",");
  useEffect(() => {
    setCount(null);
    if (!enabled || !recordId || rels.length === 0) return;
    let alive = true;
    void Promise.all(rels.map(async (rr) => {
      const flt = encodeURIComponent(JSON.stringify({ [rr.fk_column]: { type: "text", value: recordId } }));
      const j = await apiFetch(`/api/master-v2/${rr.source_module_key}?limit=1&offset=0&filters=${flt}`).then((r) => r.json());
      return Number(j.total ?? 0) || 0;
    })).then((ns) => { if (alive) setCount(ns.reduce((a, b) => a + b, 0)); }).catch(() => { /* นับไม่ได้ = ไม่โชว์ตัวเลข */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, recordId, enabled]);
  return count;
}

/** การ์ดของแต่ละโมดูลที่เกี่ยวข้อง (เหมือนก้อนเดิมท้ายหน้า) */
export function Related360Grid({ rels, recordId }: { rels: ReverseRel[]; recordId: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {rels.map((rr) => (
        <div key={relKey(rr)} className="rounded-lg border border-slate-150 bg-slate-50/40 p-3">
          <RelationOne2Many recordId={recordId} title={rr.source_label} config={{
            target_module_key: rr.source_module_key,
            target_fk_column: rr.fk_column,
            list_title_field: rr.label_field,
            list_image_field: rr.image_field ?? undefined,
            list_sub_fields: rr.sub_fields,
          }} />
        </div>
      ))}
    </div>
  );
}
