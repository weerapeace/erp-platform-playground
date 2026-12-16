"use client";

/**
 * "อัปเดต SKU หลัก" จากร่างที่แก้ในรอบนับ (แบบ A · ข้อเสนอ 1 ปุ่มรวม) — หน้ายืนยัน เก่า → ใหม่ ก่อนเขียนข้อมูลจริงทุกครั้ง
 * เขียนผ่าน API กลางเดิมเท่านั้น (ได้เวอร์ชัน · audit · สิทธิ์ระดับฟิลด์ของระบบเดิม):
 *   ชื่อ/สี/สีอะไหล่/หน่วย/ราคาขาย/รายละเอียด = PATCH /api/master-v2/skus/[id]
 *   ขนาด = PATCH /api/master-v2/parent-skus/[แม่] (ใช้ร่วมทุกสีของรุ่น)
 *   ร้าน/ราคาซื้อ = /api/purchasing/sku-suppliers (ตั้งเป็นร้านหลัก → ซิงก์ standard_price/rmb_cost/seller_partner_id ให้เอง)
 *   รูป = แนบไฟล์ที่ถ่ายไว้ (ไม่อัปซ้ำ) · ลบรูป = DELETE /api/attachments/[id] (จดเวอร์ชัน กู้ได้ที่หน้าสินค้า) · รูปหลัก = PATCH /api/attachments/[id]
 * ย้อนกลับ: ปุ่มใน toast คืนค่าเดิมของฟิลด์ + ร้าน · รูปที่ลบไปกู้ได้จากประวัติเวอร์ชันของหน้าสินค้า
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { draftChanges, draftImageChanges, showValue, type CountDraft, type FieldChange, type SkuMaster } from "@/lib/count-item-edit";
import { postEdit, sendJson } from "./count-edit-api";
import { isTrialRound } from "./trial-log";

export type SyncItem = { master: SkuMaster; draft: CountDraft };
type Names = { uoms: Map<string, string>; partners: Map<string, string> };

type SupplierRow = { id: string; supplier_partner_id: string; price: number | null; currency: string | null; is_default: boolean };
type UndoStep = () => Promise<string | null>;

/** ส่งร่าง 1 สินค้าขึ้น SKU หลัก → คืน error ต่อส่วน + ขั้นตอนย้อนกลับ */
async function syncOne(countId: string, it: SyncItem): Promise<{ errors: string[]; undo: UndoStep[]; changes: FieldChange[] }> {
  const { master: m, draft: d } = it;
  const changes = draftChanges(m, d.data);
  const errors: string[] = [];
  const undo: UndoStep[] = [];
  const pick = (t: FieldChange["target"]) => changes.filter((c) => c.target === t);

  const sku = pick("sku");
  if (sku.length) {
    const patch = Object.fromEntries(sku.map((c) => [c.key, c.to]));
    if ("color" in patch) patch.color_th = patch.color;   // หน้านับใช้ช่องสีช่องเดียว (เหมือนฟอร์มนับเดิม)
    const r = await sendJson(`/api/master-v2/skus/${m.id}`, "PATCH", patch);
    if (r.error) errors.push(r.error);
    else {
      const back = Object.fromEntries(sku.map((c) => [c.key, c.from]));
      if ("color" in back) back.color_th = back.color;
      undo.push(async () => (await sendJson(`/api/master-v2/skus/${m.id}`, "PATCH", back)).error);
    }
  }
  const par = pick("parent");
  if (par.length) {
    if (!m.parent_sku_id) errors.push("ขนาด: SKU นี้ยังไม่มี Parent — สร้าง/เลือก Parent ก่อน (ขนาดใช้ร่วมทุกสีของรุ่น)");
    else {
      const r = await sendJson(`/api/master-v2/parent-skus/${m.parent_sku_id}`, "PATCH", Object.fromEntries(par.map((c) => [c.key, c.to])));
      if (r.error) errors.push(`ขนาด: ${r.error}`);
      else undo.push(async () => (await sendJson(`/api/master-v2/parent-skus/${m.parent_sku_id}`, "PATCH", Object.fromEntries(par.map((c) => [c.key, c.from])))).error);
    }
  }
  if (pick("supplier").length) {
    const partner = (d.data.buy_partner_id as string | null) ?? null;
    const price = d.data.buy_price == null ? null : Number(d.data.buy_price);
    const currency = (d.data.buy_currency as string | null) || "THB";
    if (!partner) errors.push("ราคาซื้อ: เลือกร้านที่ซื้อก่อน");
    else {
      try {
        const j = await apiFetch(`/api/purchasing/sku-suppliers?sku_id=${encodeURIComponent(m.id)}`).then((r) => r.json());
        const rows = (j.data ?? []) as SupplierRow[];
        const ex = rows.find((r) => r.supplier_partner_id === partner);
        const prevDefault = rows.find((r) => r.is_default);
        if (ex) {
          const r = await sendJson("/api/purchasing/sku-suppliers", "PATCH", { id: ex.id, price, currency, is_default: true });
          if (r.error) errors.push(`ร้าน/ราคาซื้อ: ${r.error}`);
          else undo.push(async () => {
            const e1 = (await sendJson("/api/purchasing/sku-suppliers", "PATCH", { id: ex.id, price: ex.price, currency: ex.currency, is_default: ex.is_default })).error;
            if (!ex.is_default && prevDefault) await sendJson("/api/purchasing/sku-suppliers", "PATCH", { id: prevDefault.id, is_default: true });
            return e1;
          });
        } else {
          const r = await sendJson("/api/purchasing/sku-suppliers", "POST", { sku_id: m.id, partner_id: partner, price, currency, is_default: true });
          if (r.error) errors.push(`ร้าน/ราคาซื้อ: ${r.error}`);
          else {
            const newId = String((r.data as { id?: string } | undefined)?.id ?? "");
            undo.push(async () => {
              const e1 = newId ? (await sendJson(`/api/purchasing/sku-suppliers?id=${encodeURIComponent(newId)}`, "DELETE")).error : "ไม่พบร้านที่เพิ่ม";
              if (prevDefault) await sendJson("/api/purchasing/sku-suppliers", "PATCH", { id: prevDefault.id, is_default: true });
              return e1;
            });
          }
        }
      } catch { errors.push("ร้าน/ราคาซื้อ: เน็ตหลุด — ลองใหม่"); }
    }
  }

  // รูป: แนบ → ลบ → รูปหลัก
  const im = d.data;
  const keyToId = new Map<string, string>();
  if (im.images_add?.length) {
    try {
      const j = await postEdit({ action: "attach_images", count_id: countId, product_id: m.id, keys: im.images_add.map((x) => x.key) });
      for (const a of (j.attached ?? []) as { key: string; id: string | null }[]) if (a.id) keyToId.set(a.key, a.id);
    } catch (e) { errors.push(e instanceof Error ? e.message : "แนบรูปไม่สำเร็จ"); }
  }
  for (const id of im.images_remove ?? []) {
    const r = await sendJson(`/api/attachments/${id}`, "DELETE");
    if (r.error) errors.push(`ลบรูป: ${r.error}`);
  }
  if (im.primary) {
    const id = im.primary.startsWith("a:") ? im.primary.slice(2) : keyToId.get(im.primary.slice(2));
    if (id) { const r = await sendJson(`/api/attachments/${id}`, "PATCH"); if (r.error) errors.push(`รูปหลัก: ${r.error}`); }
  }

  if (!errors.length) {
    try {
      await postEdit({
        action: "mark_synced", count_id: countId, product_id: m.id,
        changes: changes.map((c) => ({ field: c.label, old: c.from, new: c.to })),
        images: draftImageChanges(im),
      });
    } catch (e) { errors.push(e instanceof Error ? e.message : "จดสถานะไม่สำเร็จ"); }
  }
  return { errors, undo, changes };
}

export function CountMasterSyncDialog({ open, items, countId, names, onClose, onDone }: {
  open: boolean; items: SyncItem[]; countId: string; names: Names;
  onClose: () => void; onDone: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [fails, setFails] = useState<Record<string, string[]>>({});
  useEffect(() => { if (open) { setSkip(new Set()); setFails({}); } }, [open]);

  const rows = useMemo(() => items.map((it) => ({ it, ch: draftChanges(it.master, it.draft.data), im: draftImageChanges(it.draft.data) })), [items]);
  const chosen = rows.filter((r) => !skip.has(r.it.master.id));
  const trial = isTrialRound(countId);   // โหมดทดลองนับ: ห้ามเขียนข้อมูลสินค้าจริง (เซิร์ฟเวอร์กันซ้ำที่ attach_images / mark_synced)

  const run = async () => {
    if (!chosen.length || busy) return;
    if (trial) { toast.warning("รอบนี้เป็นรอบทดลอง — อัปเดต SKU หลักไม่ได้ (เปลี่ยนเป็นรอบจริงก่อน)"); return; }
    setBusy(true);
    const allUndo: { it: SyncItem; steps: UndoStep[] }[] = [];
    const nextFails: Record<string, string[]> = {};
    let ok = 0;
    for (const r of chosen) {
      const res = await syncOne(countId, r.it);
      if (res.undo.length) allUndo.push({ it: r.it, steps: res.undo });
      if (res.errors.length) nextFails[r.it.master.id] = res.errors; else ok++;
    }
    setBusy(false);
    setFails(nextFails);
    await onDone();
    const failN = Object.keys(nextFails).length;
    const undoAll = async () => {
      const errs: string[] = [];
      for (const u of allUndo) {
        for (const s of [...u.steps].reverse()) { const e = await s(); if (e) errs.push(`${u.it.master.code}: ${e}`); }
        // กลับเป็นร่างที่ยังไม่ได้ส่ง (ค่าที่แก้ยังอยู่ในรอบ)
        await postEdit({ action: "save_draft", count_id: countId, product_id: u.it.master.id, data: u.it.draft.data }).catch(() => null);
      }
      await onDone();
      if (errs.length) toast.error(`ย้อนได้ไม่ครบ: ${errs.join(" · ")}`); else toast.success("คืนค่าเดิมที่ SKU หลักแล้ว (ที่แก้ยังอยู่ในรอบนับ)");
    };
    if (ok && !failN) { toast.undo(`อัปเดต SKU หลักแล้ว ${ok} รายการ`, undoAll, { ms: 10000 }); onClose(); }
    else if (ok) toast.undo(`อัปเดตแล้ว ${ok} · ยังไม่สำเร็จ ${failN} (ดูในหน้าต่าง)`, undoAll, { ms: 10000 });
    else toast.error("ยังอัปเดตไม่สำเร็จ — ดูเหตุผลในหน้าต่าง");
  };

  return (
    <ERPModal open={open} onClose={() => { if (!busy) onClose(); }} title="อัปเดตกลับไปที่ SKU หลัก" size="lg" closeOnBackdrop={!busy}
      description="ตรวจค่าเก่า → ใหม่ก่อนยืนยัน — จะเปลี่ยนข้อมูลสินค้าจริง (ทุกหน้าที่ใช้ SKU นี้เห็นค่าใหม่)"
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-slate-500">ย้อนกลับได้จากปุ่มในแจ้งเตือนหลังอัปเดต · รูปที่ลบกู้ได้ที่ประวัติเวอร์ชันของหน้าสินค้า</span>
          <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">ยกเลิก</button>
          {trial && <span className="w-full text-xs font-medium text-amber-700">รอบทดลอง — อัปเดต SKU หลักไม่ได้ (ค่าที่แก้เก็บเป็นร่างในรอบไว้ เปลี่ยนเป็นรอบจริงแล้วค่อยอัปเดต)</span>}
          <button type="button" onClick={() => void run()} disabled={busy || !chosen.length || trial}
            className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {busy ? "กำลังอัปเดต…" : `ยืนยันอัปเดต ${chosen.length} รายการ`}
          </button>
        </div>
      }>
      {rows.length === 0 ? (
        <div className="py-8 text-center text-sm text-slate-500">ไม่มีรายการที่แก้แล้วรออัปเดต</div>
      ) : (
        <ul className="space-y-2">
          {rows.map(({ it, ch, im }) => {
            const id = it.master.id;
            const on = !skip.has(id);
            const err = fails[id];
            return (
              <li key={id} className={`rounded-lg border p-3 ${err ? "border-red-200 bg-red-50/40" : on ? "border-blue-200 bg-blue-50/30" : "border-slate-200 opacity-60"}`}>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={on} disabled={busy} onChange={() => setSkip((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
                  <span className="font-mono text-xs text-slate-500">{it.master.code}</span>
                  <span className="truncate text-sm text-slate-800">{it.master.name_th}</span>
                </label>
                <table className="mt-2 w-full text-[13px]">
                  <tbody>
                    {ch.map((c) => (
                      <tr key={c.key} className="border-t border-slate-100">
                        <td className="w-28 py-1 pr-2 text-slate-500">{c.label}{c.target === "parent" && <span className="ml-1 text-[11px] text-amber-700">(ทุกสี)</span>}</td>
                        <td className="py-1 text-slate-400 line-through">{showValue(c.from, { key: c.key, ...names })}</td>
                        <td className="px-1 text-slate-400"><Icon name="arrow-right" /></td>
                        <td className="py-1 font-medium text-blue-700">{showValue(c.to, { key: c.key, ...names })}</td>
                      </tr>
                    ))}
                    {(im.add > 0 || im.remove > 0 || im.primary) && (
                      <tr className="border-t border-slate-100">
                        <td className="py-1 pr-2 text-slate-500">รูป</td>
                        <td colSpan={3} className="py-1 text-blue-700">{[im.add ? `เพิ่ม ${im.add} รูป` : "", im.remove ? `ลบ ${im.remove} รูป` : "", im.primary ? "เปลี่ยนรูปหลัก" : ""].filter(Boolean).join(" · ")}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
                {err && <div className="mt-2 text-xs text-red-700"><Icon name="alert-triangle" /> {err.join(" · ")}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </ERPModal>
  );
}
