"use client";

/**
 * 🔗 จับคู่รายการในออเดอร์ที่ยังไม่รู้ SKU — ป๊อปจากหน้ารายงาน (ของกลาง) · เจ้าของเลือก 2026-12-05 ข้อ 2.1 + ข้อเสนอ 3, 4
 *   ห่อป๊อปจับคู่กลาง SkuMatchDialog (ยืนยันตามที่เดา · เลือก SKU เอง · สร้าง SKU ใหม่) แล้วบันทึกผ่าน /api/order-line-match
 *   ออเดอร์จากร้าน / จากเมล ใช้ป๊อปเดียวกัน — ตัวกลางเลือกที่บันทึกเอง (lib/order-line-match)
 *   บันทึกแล้ว: แจ้งมุมจอพร้อมปุ่ม "ย้อนกลับ" 10 วินาที · ยอดย้อนหลังรวมเข้า SKU ทันที (หน้าเรียก onDone ไปโหลดใหม่)
 *
 *   <OrderLineMatchDialog line={open} onClose={() => setOpen(null)} onDone={reload} />
 *   const { matchMany } = useOrderLineMatch(reload)  // ยืนยันหลายแถวทีเดียว (ย้อนกลับทั้งชุดได้)
 *
 * ใช้ที่: /master/platform-sales · (ต่อไป) /master/platform-profit
 */
import { useCallback, useEffect, useState } from "react";
import { SkuMatchDialog, type SkuMatchSuggestion } from "@/components/sku-matcher";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { OrderLineMatchResult, OrderLineRef, OrderLineUndo } from "@/lib/order-line-match";

export type OrderLineToMatch = {
  ref: OrderLineRef;
  /** ข้อความหลักในป๊อป (รหัสบนร้าน / ชื่อ · ตัวเลือก) */
  code: string;
  /** ชื่อสินค้าจากร้าน */
  label?: string | null;
  /** ที่มา เช่น "Shopee · 12 ชิ้น" */
  source?: string | null;
};

const n0 = (n: number) => n.toLocaleString("th-TH");

async function post(body: unknown): Promise<Record<string, unknown>> {
  const r = await apiFetch("/api/order-line-match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || "จับคู่ไม่สำเร็จ");
  return j;
}

/** บันทึก/ย้อนกลับ + แจ้งผลมุมจอ — ใช้ได้ทั้งทีละรายการและหลายรายการ */
export function useOrderLineMatch(onDone?: () => void) {
  const toast = useToast();
  const undoAll = useCallback(async (tokens: OrderLineUndo[]) => {
    try { for (const u of tokens) await post({ undo: u }); toast.success("ย้อนกลับแล้ว"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
    onDone?.();
  }, [toast, onDone]);

  const matchOne = useCallback(async (ref: OrderLineRef, skuId: string, label: string) => {
    const j = (await post({ ref, sku_id: skuId })) as unknown as OrderLineMatchResult;
    toast.undo(`จับคู่ ${label} → ${j.sku_code} แล้ว${j.updated ? ` · ยอดย้อนหลัง ${n0(j.updated)} รายการรวมเข้า SKU` : ""}`, () => undoAll([j.undo]), { ms: 10000 });
    onDone?.();
    return j;
  }, [toast, onDone, undoAll]);

  /** หลายรายการ (เช่น "ยืนยันทุกตัวที่ระบบเดา") — ทำทีละตัว · พลาดบางตัวไม่หยุด · ย้อนกลับทั้งชุดได้ */
  const matchMany = useCallback(async (list: { ref: OrderLineRef; sku_id: string }[]) => {
    const tokens: OrderLineUndo[] = []; let items = 0; const failed: string[] = [];
    for (const x of list) {
      try { const j = (await post({ ref: x.ref, sku_id: x.sku_id })) as unknown as OrderLineMatchResult; tokens.push(j.undo); items += j.updated; }
      catch (e) { failed.push(e instanceof Error ? e.message : "ไม่สำเร็จ"); }
    }
    if (tokens.length) toast.undo(`จับคู่แล้ว ${n0(tokens.length)} รายการ · ยอดย้อนหลัง ${n0(items)} รายการรวมเข้า SKU${failed.length ? ` · ไม่สำเร็จ ${failed.length}` : ""}`, () => undoAll(tokens), { ms: 10000 });
    else if (failed.length) toast.error(`จับคู่ไม่สำเร็จ: ${failed[0]}`);
    onDone?.();
    return { done: tokens.length, failed };
  }, [toast, onDone, undoAll]);

  return { matchOne, matchMany };
}

export function OrderLineMatchDialog({ line, onClose, onDone }: { line: OrderLineToMatch | null; onClose: () => void; onDone?: () => void }) {
  const { matchOne } = useOrderLineMatch(onDone);
  const [suggestion, setSuggestion] = useState<SkuMatchSuggestion | null>(null);

  useEffect(() => {
    setSuggestion(null);
    if (!line) return;
    if (line.ref.suggest) { setSuggestion({ sku_id: line.ref.suggest.sku_id, code: line.ref.suggest.code, confidence: "ระบบเดา" }); return; }
    if (line.ref.kind === "email") return;
    const q = new URLSearchParams({ kind: "api", shop: line.ref.shop, code: line.ref.code, label: line.label ?? "" });
    let alive = true;
    apiFetch(`/api/order-line-match?${q}`).then((r) => r.json()).then((j) => {
      const s = j.suggestion as { sku_id: string; code: string; color: string | null; why: string | null } | null;
      if (alive && s) setSuggestion({ sku_id: s.sku_id, code: s.code, color: s.color, confidence: "ระบบเดา", why: s.why });
    }).catch(() => { /* ไม่มีตัวเดา = เลือกเอง */ });
    return () => { alive = false; };
  }, [line]);

  return (
    <SkuMatchDialog
      title="จับคู่สินค้า"
      item={line ? { code: line.code, label: line.label ?? null, source: line.source ?? null, suggestion } : null}
      onClose={onClose}
      onMatch={async (skuId) => { await matchOne(line!.ref, skuId, line!.code); }}
    />
  );
}
