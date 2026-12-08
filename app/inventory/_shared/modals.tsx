"use client";

/**
 * ป๊อปอัปที่ทุกแท็บในหน้าคลังใช้ร่วมกัน (แยกจาก page.tsx 2026-12-08 — หน้าตา/พฤติกรรมเหมือนเดิม)
 *   CreateMovementModal  รับเข้า / เบิกออก / โอน / ปรับ
 *   MoveDetailModal      รายละเอียดการเคลื่อนไหว + ที่มา (ใบจ่ายงาน / ใบรับของ) + ปุ่มกลับรายการ
 *   ReverseConfirm       ยืนยันกลับรายการที่ลงผิด (ลงรายการตรงข้าม ไม่ลบประวัติ)
 *   MinStockModal        ตั้งจุดสั่งซื้อ
 *   LocationModal        ตั้งชั้นวาง
 *   BalanceHistoryModal  ที่มา/ประวัติของยอดคงเหลือ
 */
import { useEffect, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { SkuPicker, WarehousePicker } from "@/components/pickers";
import type { SkuPickerValue, WarehousePickerValue } from "@/components/pickers";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import type { StockMovement } from "@/app/api/inventory/movements/route";
import type { StockBalance } from "@/app/api/inventory/balances/route";
import { MOVE_TYPE, canReverseMove, fmtQty, type MinTarget, type MoveType, type RefDetail } from "./common";

// ============================================================
// รับเข้า / เบิกออก / โอน / ปรับ
// ============================================================
export function CreateMovementModal({ open, movType, onClose, onSaved }: {
  open: boolean;
  movType: MoveType;
  onClose: () => void;
  onSaved: (msg: string) => void | Promise<void>;
}) {
  const { user } = useAuth();
  const [product, setProduct] = useState<SkuPickerValue | null>(null);
  const [fromWh, setFromWh]   = useState<WarehousePickerValue | null>(null);
  const [toWh,   setToWh]     = useState<WarehousePickerValue | null>(null);
  const [qty, setQty]         = useState<string>("0");
  const [unitCost, setUnitCost] = useState<string>("0");
  const [note, setNote]       = useState<string>("");
  const [saving, setSaving]   = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [adjustCurrent, setAdjustCurrent] = useState<number | null>(null);   // โมดัลปรับ: ยอดปัจจุบัน

  // เปิดใหม่ทุกครั้ง = ล้างฟอร์ม (เหมือน openCreate เดิม)
  useEffect(() => {
    if (!open) return;
    setProduct(null); setFromWh(null); setToWh(null);
    setQty("0"); setUnitCost("0"); setNote(""); setFormErr(null);
  }, [open, movType]);

  // โมดัลปรับ: โชว์ยอดปัจจุบันของสินค้า+คลังที่เลือก (ดึงจากยอดคงเหลือจริง)
  useEffect(() => {
    if (movType !== "adjust" || !open || !product || !toWh) { setAdjustCurrent(null); return; }
    let active = true;
    apiFetch(`/api/inventory/balances?warehouse_id=${toWh.id}`).then((r) => r.json())
      .then((j) => { if (!active) return; const b = ((j.data ?? []) as StockBalance[]).find((x) => x.product_id === product.id); setAdjustCurrent(b ? b.qty_on_hand : 0); })
      .catch(() => {});
    return () => { active = false; };
  }, [movType, open, product, toWh]);

  const save = async () => {
    if (!product) { setFormErr("กรุณาเลือกสินค้า"); return; }
    const qtyNum = parseFloat(qty);
    if (!qtyNum || qtyNum <= 0) { setFormErr("qty ต้อง > 0"); return; }
    if (movType === "in" && !toWh) { setFormErr("ต้องระบุคลังปลายทาง"); return; }
    if (movType === "out" && !fromWh) { setFormErr("ต้องระบุคลังต้นทาง"); return; }
    if (movType === "transfer" && (!fromWh || !toWh)) { setFormErr("ต้องระบุทั้งต้นทางและปลายทาง"); return; }
    if (movType === "transfer" && fromWh?.id === toWh?.id) { setFormErr("คลังต้นทาง = ปลายทาง ไม่ได้"); return; }
    if (movType === "adjust" && !toWh) { setFormErr("ต้องระบุคลังที่จะปรับ"); return; }

    setSaving(true); setFormErr(null);
    try {
      const res = await apiFetch("/api/inventory/movements", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          movement_type: movType,
          product_id: product.id,
          from_warehouse_id: fromWh?.id ?? null,
          to_warehouse_id:   toWh?.id ?? null,
          qty: qtyNum,
          unit_cost: parseFloat(unitCost) || 0,
          note,
          actor: user?.name,
        }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      onClose();
      await onSaved("บันทึก movement แล้ว");
    } catch (err) { setFormErr(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open={open} onClose={() => !saving && onClose()} size="md"
      title={`${MOVE_TYPE[movType].icon} ${MOVE_TYPE[movType].label}`}
      footer={
        <>
          <button onClick={onClose} disabled={saving}
            className="h-9 px-4 text-sm border border-slate-200 rounded-lg disabled:opacity-50">ยกเลิก</button>
          <button onClick={save} disabled={saving}
            className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {saving ? "..." : "บันทึก"}
          </button>
        </>
      }>
      <div className="space-y-3">
        {formErr && <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">⚠ {formErr}</div>}

        <div>
          <span className="text-xs font-medium text-slate-600">สินค้า *</span>
          <div className="mt-0.5">
            <SkuPicker value={product} onChange={setProduct} />
          </div>
        </div>

        {(movType === "out" || movType === "transfer") && (
          <div>
            <span className="text-xs font-medium text-slate-600">คลังต้นทาง *</span>
            <div className="mt-0.5"><WarehousePicker value={fromWh} onChange={setFromWh} /></div>
          </div>
        )}
        {(movType === "in" || movType === "transfer" || movType === "adjust") && (
          <div>
            <span className="text-xs font-medium text-slate-600">{movType === "adjust" ? "คลัง *" : "คลังปลายทาง *"}</span>
            <div className="mt-0.5"><WarehousePicker value={toWh} onChange={setToWh} /></div>
          </div>
        )}

        {movType === "adjust" && adjustCurrent != null && (
          <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
            ยอดปัจจุบันในคลังนี้: <span className="font-mono font-semibold">{fmtQty(adjustCurrent)}</span> — กรอกจำนวนใหม่ที่นับได้ด้านล่าง
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-600">
              {movType === "adjust" ? "จำนวนใหม่ที่จะ set" : "จำนวน"} *
            </span>
            <input type="number" value={qty} onChange={e => setQty(e.target.value)} step="any"
              className="w-full h-9 mt-0.5 px-3 text-sm border border-slate-200 rounded" />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">ทุน/หน่วย</span>
            <input type="number" value={unitCost} onChange={e => setUnitCost(e.target.value)} step="any"
              disabled={movType === "transfer"}
              className="w-full h-9 mt-0.5 px-3 text-sm border border-slate-200 rounded disabled:bg-slate-50" />
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-slate-600">หมายเหตุ</span>
          <input value={note} onChange={e => setNote(e.target.value)}
            className="w-full h-9 mt-0.5 px-3 text-sm border border-slate-200 rounded" />
        </label>

        <div className="text-[10px] text-slate-400 bg-slate-50 p-2 rounded">
          💡 {movType === "in" && "เพิ่ม stock + คำนวณ moving avg cost"}
          {movType === "out" && "ลด stock จากคลังต้นทาง"}
          {movType === "transfer" && "ย้าย stock ระหว่างคลัง — ทุนใช้ค่าจาก source"}
          {movType === "adjust" && "ปรับให้ qty = ค่าใหม่ (ใช้หลังนับ stock)"}
        </div>
      </div>
    </ERPModal>
  );
}

// ============================================================
// รายละเอียดการเคลื่อนไหว (คลิกคลัง A→B / แถวเคลื่อนไหวล่าสุด)
// ============================================================
export function MoveDetailModal({ move, onClose, canCreate, reversedIds, onAskReverse }: {
  move: StockMovement | null;
  onClose: () => void;
  canCreate: boolean;
  reversedIds: Set<string>;
  onAskReverse: (m: StockMovement) => void;
}) {
  const [refDetail, setRefDetail] = useState<RefDetail | null>(null);

  // คลิก movement → โหลด "ที่มา" (จ่ายงานให้โต๊ะ/ช่าง / ใบรับของ)
  useEffect(() => {
    if (!move) { setRefDetail(null); return; }
    let active = true;
    apiFetch(`/api/inventory/ref-detail?ref_type=${encodeURIComponent(move.reference_type ?? "")}&ref_id=${move.reference_id ?? ""}`)
      .then((r) => r.json()).then((j) => { if (active) setRefDetail(j); }).catch(() => {});
    return () => { active = false; };
  }, [move]);

  return (
    <ERPModal open={move !== null} onClose={onClose} size="md" title="📜 รายละเอียดการเคลื่อนไหว">
      {move && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div><span className="text-slate-400">ประเภท</span><div className="text-sm">{MOVE_TYPE[move.movement_type]?.icon} {MOVE_TYPE[move.movement_type]?.label}</div></div>
            <div><span className="text-slate-400">วันที่</span><div className="text-sm">{move.movement_date}</div></div>
            <div className="col-span-2"><span className="text-slate-400">สินค้า</span><div className="text-sm"><code className="text-[11px] text-slate-500">{move.product_sku}</code> {move.product_name}</div></div>
            <div><span className="text-slate-400">จำนวน</span><div className="text-sm font-mono">{fmtQty(move.qty)} {move.unit}</div></div>
            <div><span className="text-slate-400">คลัง</span><div className="text-sm">{move.from_warehouse_code ?? ""}{move.from_warehouse_code && move.to_warehouse_code ? " → " : ""}{move.to_warehouse_code ?? ""}</div></div>
            <div><span className="text-slate-400">อ้างอิง</span><div className="text-sm">{move.reference_label ?? "—"}</div></div>
            <div><span className="text-slate-400">ผู้ทำ</span><div className="text-sm">{move.performed_by ?? "—"}</div></div>
          </div>
          {refDetail?.kind === "dispatch" && (
            <div className="border-t border-slate-100 pt-3">
              <div className="text-xs font-medium text-slate-600 mb-1.5">👷 จ่ายงานให้ {refDetail.mo_no && <span className="text-slate-400">(MO {refDetail.mo_no})</span>}</div>
              {(refDetail.workers ?? []).length === 0 ? <div className="text-xs text-slate-400">— ไม่มีข้อมูลใบจ่ายงาน —</div> : (
                <div className="space-y-1">{(refDetail.workers ?? []).map((w, i) => (
                  <div key={i} className="flex justify-between items-center text-xs bg-slate-50 rounded-lg px-2.5 py-1.5">
                    <span>🪑 {w.assignee_name ?? "—"}{w.stage && <span className="text-slate-400"> · {w.stage}</span>}</span>
                    <span className="font-mono text-slate-500">{fmtQty(w.qty)} ชิ้น</span>
                  </div>))}</div>
              )}
            </div>
          )}
          {refDetail?.kind === "qc" && refDetail.wo && (
            <div className="border-t border-slate-100 pt-3 text-xs">
              <div className="font-medium text-slate-600 mb-1">👷 จากใบจ่ายงาน</div>
              <div className="bg-slate-50 rounded-lg px-2.5 py-1.5">🪑 {String((refDetail.wo).assignee_name ?? "—")} · MO {String((refDetail.wo).mo_no ?? "")}</div>
            </div>
          )}
          {refDetail?.kind === "receipt" && refDetail.gr && (
            <div className="border-t border-slate-100 pt-3 text-xs">
              <div className="font-medium text-slate-600 mb-1">📥 จากใบรับของ</div>
              <div className="bg-slate-50 rounded-lg px-2.5 py-1.5">{String((refDetail.gr).gr_no ?? "")} · PO {String((refDetail.gr).po_no ?? "")} · {String((refDetail.gr).seller_name ?? "")}</div>
            </div>
          )}
          {/* ↩ ลงผิด → กลับรายการ (สต๊อกไม่ให้แก้/ลบประวัติ) */}
          {canCreate && (
            <div className="border-t border-slate-100 pt-3">
              {canReverseMove(move, canCreate, reversedIds) ? (
                <button onClick={() => onAskReverse(move)}
                  className="h-8 px-3 text-xs font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50">↩ กลับรายการนี้ (ลงผิด)</button>
              ) : (
                <p className="text-[11px] text-slate-400">
                  {move.reference_type === "reversal" ? "รายการนี้คือรายการกลับของรายการที่ลงผิด"
                    : reversedIds.has(move.id) ? "รายการนี้ถูกกลับไปแล้ว"
                    : move.movement_type === "adjust" && !move.reference_type ? "รายการปรับยอดกลับอัตโนมัติไม่ได้ — ถ้าปรับผิด ให้กด “ปรับยอด” อีกครั้งแล้วใส่ยอดที่ถูก"
                    : "รายการนี้มาจากเอกสารอื่น — ถ้าผิดต้องแก้ที่เอกสารต้นทาง (ใบรับของ / ใบสั่งผลิต / ใบนับสต๊อก)"}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}

// ============================================================
// ยืนยันกลับรายการ
// ============================================================
export function ReverseConfirm({ target, onClose, onDone, onError }: {
  target: StockMovement | null;
  onClose: () => void;
  onDone: (msg: string) => void | Promise<void>;
  onError: (msg: string) => void;
}) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const doReverse = async () => {
    const m = target;
    if (!m) return;
    setBusy(true);
    try {
      const res = await apiFetch("/api/inventory/movements", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reverse", id: m.id, actor: user?.name }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      await onDone(`กลับรายการ ${m.movement_number ?? ""} แล้ว`);
    } catch (err) {
      onClose();
      onError(err instanceof Error ? err.message : "กลับรายการไม่สำเร็จ");
    } finally { setBusy(false); }
  };
  return (
    <ConfirmDialog open={target !== null} onClose={() => { if (!busy) onClose(); }} onConfirm={() => void doReverse()} loading={busy}
      variant="danger" title="กลับรายการนี้?" confirmText="↩ กลับรายการ" cancelText="ไม่กลับ"
      message={target ? `${target.movement_number ?? ""} · ${MOVE_TYPE[target.movement_type]?.label ?? ""} ${target.product_sku ?? ""} จำนวน ${fmtQty(target.qty)} — ระบบจะลงรายการตรงข้ามให้ยอดสต๊อกกลับเท่าเดิม รายการเดิมยังอยู่ในประวัติ (ไม่ถูกลบ)` : ""} />
  );
}

// ============================================================
// ตั้งจุดสั่งซื้อ (min stock)
// ============================================================
export function MinStockModal({ target, onClose, onSaved, onError }: {
  target: MinTarget | null;
  onClose: () => void;
  onSaved: (msg: string) => void | Promise<void>;
  onError: (msg: string) => void;
}) {
  const { user } = useAuth();
  const [minVal, setMinVal]       = useState("0");
  const [reorderVal, setReorderVal] = useState("0");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (target) { setMinVal(String(target.min_stock)); setReorderVal(String(target.reorder_qty)); }
  }, [target]);

  const saveMin = async () => {
    if (!target) return;
    setSaving(true);
    try {
      const res = await apiFetch("/api/inventory/reorder", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: target.product_id,
          min_stock: parseFloat(minVal) || 0,
          reorder_qty: parseFloat(reorderVal) || 0,
          actor: user?.name,
        }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      onClose();
      await onSaved("บันทึกจุดสั่งซื้อแล้ว");
    } catch (err) { onError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open={target !== null} onClose={() => !saving && onClose()} size="sm"
      title="⚙ ตั้งจุดสั่งซื้อ"
      footer={
        <>
          <button onClick={onClose} disabled={saving}
            className="h-9 px-4 text-sm border border-slate-200 rounded-lg disabled:opacity-50">ยกเลิก</button>
          <button onClick={saveMin} disabled={saving}
            className="h-9 px-4 text-sm bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50">
            {saving ? "..." : "บันทึก"}
          </button>
        </>
      }>
      {target && (
        <div className="space-y-3">
          <div className="text-sm text-slate-700">
            <span className="font-mono text-xs text-slate-400">{target.sku}</span> {target.name}
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">จุดสั่งซื้อ (min stock) — เตือนเมื่อคงเหลือ ≤ ค่านี้</span>
            <input type="number" value={minVal} onChange={e => setMinVal(e.target.value)} step="any" min="0"
              className="w-full h-9 mt-0.5 px-3 text-sm border border-slate-200 rounded" />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">จำนวนสั่งเติม (reorder qty) — เว้น 0 = แนะนำ 2 เท่าของจุดสั่งซื้อ</span>
            <input type="number" value={reorderVal} onChange={e => setReorderVal(e.target.value)} step="any" min="0"
              className="w-full h-9 mt-0.5 px-3 text-sm border border-slate-200 rounded" />
          </label>
          <div className="text-[10px] text-slate-400 bg-amber-50 p-2 rounded">
            💡 ตั้ง min stock = 0 เพื่อหยุดเฝ้าระวังสินค้านี้
          </div>
        </div>
      )}
    </ERPModal>
  );
}

// ============================================================
// ตั้งชั้นวาง
// ============================================================
export function LocationModal({ target, onClose, onSaved, onError }: {
  target: StockBalance | null;
  onClose: () => void;
  onSaved: (msg: string) => void | Promise<void>;
  onError: (msg: string) => void;
}) {
  const { user } = useAuth();
  const [locVal, setLocVal] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (target) setLocVal(target.location_code ?? ""); }, [target]);

  const saveLoc = async () => {
    if (!target) return;
    setSaving(true);
    try {
      const res = await apiFetch("/api/inventory/location", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: target.product_id,
          warehouse_id: target.warehouse_id,
          location_code: locVal,
          actor: user?.name,
        }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      onClose();
      await onSaved("บันทึกชั้นวางแล้ว");
    } catch (err) { onError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open={target !== null} onClose={() => !saving && onClose()} size="sm"
      title="📍 ตั้งชั้นวาง / ตำแหน่ง"
      footer={
        <>
          <button onClick={onClose} disabled={saving}
            className="h-9 px-4 text-sm border border-slate-200 rounded-lg disabled:opacity-50">ยกเลิก</button>
          <button onClick={saveLoc} disabled={saving}
            className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {saving ? "..." : "บันทึก"}
          </button>
        </>
      }>
      {target && (
        <div className="space-y-3">
          <div className="text-sm text-slate-700">
            <span className="font-mono text-xs text-slate-400">{target.product_sku}</span> {target.product_name}
            <div className="text-xs text-slate-400 mt-0.5">คลัง: {target.warehouse_name}</div>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">รหัสชั้นวาง / ตำแหน่ง</span>
            <input value={locVal} onChange={e => setLocVal(e.target.value)} autoFocus
              placeholder="เช่น A-01-03, ชั้น 2 โซน B"
              className="w-full h-9 mt-0.5 px-3 text-sm border border-slate-200 rounded" />
          </label>
          <div className="text-[10px] text-slate-400 bg-slate-50 p-2 rounded">
            💡 ตำแหน่งหลักของสินค้านี้ในคลังนี้ — เว้นว่างเพื่อลบชั้นวาง
          </div>
        </div>
      )}
    </ERPModal>
  );
}

// ============================================================
// ที่มา/ประวัติของยอดคงเหลือ (คลิก balance)
// ============================================================
export function BalanceHistoryModal({ balance, onClose }: { balance: StockBalance | null; onClose: () => void }) {
  const [balMoves, setBalMoves] = useState<StockMovement[]>([]);

  // คลิก balance → โหลดประวัติการเคลื่อนไหวของ SKU ในคลังนั้น
  useEffect(() => {
    setBalMoves([]);
    if (!balance) return;
    let active = true;
    apiFetch(`/api/inventory/movements?product_id=${balance.product_id}&warehouse_id=${balance.warehouse_id}`)
      .then((r) => r.json())
      .then((j) => { if (active) setBalMoves(j.error ? [] : (j.data as StockMovement[])); })
      .catch(() => { if (active) setBalMoves([]); });
    return () => { active = false; };
  }, [balance]);

  return (
    <ERPModal open={balance !== null} onClose={onClose} size="lg"
      title={balance ? `📜 ที่มา/ประวัติ — ${balance.product_sku}` : ""}
      description={balance ? `${balance.warehouse_name} · คงเหลือ ${fmtQty(balance.qty_on_hand)} ${balance.uom ?? ""}` : undefined}>
      {balMoves.length === 0 ? (
        <div className="py-8 text-center text-slate-400 text-sm">ยังไม่มีการเคลื่อนไหวในคลังนี้</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-slate-400 border-b border-slate-100">
              <th className="text-left px-2 py-1.5">วันที่</th><th className="text-left px-2 py-1.5">ประเภท</th><th className="text-left px-2 py-1.5">คลัง</th><th className="text-right px-2 py-1.5">จำนวน</th><th className="text-left px-2 py-1.5">อ้างอิง</th>
            </tr></thead>
            <tbody>{balMoves.map((m) => (
              <tr key={m.id} className="border-b border-slate-50">
                <td className="px-2 py-1.5">{m.movement_date}</td>
                <td className="px-2 py-1.5">{MOVE_TYPE[m.movement_type]?.icon} {MOVE_TYPE[m.movement_type]?.label}</td>
                <td className="px-2 py-1.5">{m.from_warehouse_code ?? ""}{m.from_warehouse_code && m.to_warehouse_code ? "→" : ""}{m.to_warehouse_code ?? ""}</td>
                <td className="px-2 py-1.5 text-right font-mono">{fmtQty(m.qty)} {m.unit}</td>
                <td className="px-2 py-1.5 text-slate-500">{m.reference_label ?? "—"}</td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
    </ERPModal>
  );
}
