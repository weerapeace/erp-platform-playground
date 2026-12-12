"use client";
// ============================================================
// 📋 สรุปงาน — โหลดข้อมูลใบงานที่ใช้วาดสรุป (ฝั่งหน้าจอ) · ใช้ร่วม: ป๊อปจัดสรุป + ป๊อปดูสรุปทั้งหมด (พิมพ์)
// ข้อมูลใบงาน /api/design-sheets?ids= · สถานะ /api/design-sheets/statuses · รอบเสนอราคา /api/design-sheets/[id]/quotes
// withPrice = คนนี้ดูราคาเสนอได้ (qt.view) — ไม่ได้ = ตัดราคาทิ้ง · ต้นทุนไม่เก็บเลย
// ============================================================
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { buildStatusMeta, type StatusMeta, type WfStatusRow } from "@/lib/design-sheets-meta";
import { buildQuoteBatches, type RawSheetQuoteRow, type SummarySheetInfo } from "@/lib/design-sheet-summary";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";

export function toInfo(s: DesignSheetListItem, meta: StatusMeta): SummarySheetInfo {
  return {
    id: s.id, code: s.code, name: s.name, brand_name: s.brand_name, brand_color: s.brand_color,
    status: s.status, status_label: meta.map[s.status]?.label ?? s.status, status_color: meta.colorHex[s.status] ?? "#94a3b8",
    closed: meta.finished.has(s.status), deadline: s.deadline, updated_at: s.updated_at, note: s.note, detail_excerpt: s.detail_excerpt,
  };
}

/** แถวรอบเสนอราคาจาก API → เฉพาะช่องที่ใช้ (ไม่เก็บต้นทุน) */
export function pickQuoteRows(data: unknown): RawSheetQuoteRow[] {
  return (Array.isArray(data) ? data : []).map((q: RawSheetQuoteRow) => ({
    round: q.round, batch: q.batch ?? null, parent_code: q.parent_code ?? null, qty: q.qty ?? null,
    offered_price: q.offered_price ?? null, status: q.status ?? null, quote_date: q.quote_date ?? null, colors: q.colors ?? null,
  }));
}

/** ข้อมูลใบงานครบชุดสำหรับวาดสรุป (รวมรอบเสนอราคา) · ใบที่โหลดรอบเสนอราคาไม่ได้ = ไม่มีรายการ (ไม่ทำให้ทั้งชุดพัง) */
export async function loadSummarySheetInfo(sheetIds: string[], opts: { withPrice: boolean; withQuotes?: boolean }): Promise<Map<string, SummarySheetInfo>> {
  const ids = [...new Set(sheetIds)];
  const map = new Map<string, SummarySheetInfo>();
  if (ids.length === 0) return map;
  const stJson = await apiFetch("/api/design-sheets/statuses").then((r) => r.json()).catch(() => ({ data: [] }));
  const meta = buildStatusMeta((stJson.data ?? []) as WfStatusRow[]);
  const rows: DesignSheetListItem[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const res = await apiFetch(`/api/design-sheets?ids=${chunk.join(",")}&limit=${chunk.length}`);
    if (!res.ok) throw new Error(tr("โหลดข้อมูลใบงานไม่สำเร็จ กรุณาลองใหม่", "Couldn't load sheet data. Try again."));
    rows.push(...(((await res.json()).data ?? []) as DesignSheetListItem[]));
  }
  for (const s of rows) map.set(s.id, toInfo(s, meta));
  if (opts.withQuotes !== false) {
    for (let i = 0; i < rows.length; i += 6) {
      await Promise.all(rows.slice(i, i + 6).map(async (s) => {
        try {
          const r = await apiFetch(`/api/design-sheets/${s.id}/quotes`);
          if (!r.ok) return;
          const info = map.get(s.id);
          if (info) map.set(s.id, { ...info, quotes: buildQuoteBatches(pickQuoteRows((await r.json()).data), s.name, opts.withPrice) });
        } catch { /* ใบนี้ไม่มีรายการที่เสนอ */ }
      }));
    }
  }
  return map;
}
