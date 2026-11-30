"use client";

/**
 * 🆕 แถบ "ร่างสินค้าใหม่จาก Claude" บนฟอร์มเพิ่ม Parent SKU (components/master-crud · ?new=1&ai_draft=<id>)
 *   โชว์: ใครร่าง · SKU ลูกที่จะสร้างพร้อมกัน · งานที่จะผูก · โน้ต · รหัสใกล้เคียง/ปัญหาที่ต้องแก้
 *   ปุ่ม: ส่งกลับให้แก้ (พิมพ์ข้อความ · แจ้งคนร่าง) · ไม่ใช้ร่างนี้ (ทิ้ง · กู้คืนได้ 30 วัน) — กดบันทึกฟอร์ม = อนุมัติ
 * ข้อมูล GET /api/ai-drafts/[id]/new-product · การกระทำ POST /api/ai-drafts/[id] (ของเดิม)
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";

export type AiNewDraftBanner = {
  id: string; status: string; by: string | null; at: string; note: string | null; review_note: string | null;
  skus: { code: string; color_th: string | null; color: string | null }[]; task: string | null; near: string[]; problems: string[];
};

export function AiNewProductDraftBanner({ banner, onClosed }: { banner: AiNewDraftBanner; onClosed: () => void }) {
  const toast = useToast();
  const [returning, setReturning] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const act = async (action: "return" | "discard") => {
    if (action === "return" && !note.trim()) { toast.warning("พิมพ์ว่าต้องแก้อะไรก่อนส่งกลับ"); return; }
    setBusy(true);
    try {
      const r = await apiFetch(`/api/ai-drafts/${banner.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action === "return" ? { action, note: note.trim() } : { action }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "ทำรายการไม่สำเร็จ");
      if (action === "discard") toast.undo("ทิ้งร่างแล้ว", async () => {
        await apiFetch(`/api/ai-drafts/${banner.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore" }) });
      });
      else toast.success(`ส่งกลับให้ ${banner.by ?? "คนร่าง"} แก้แล้ว`);
      onClosed();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); setConfirmDiscard(false); }
  };

  const closed = banner.status !== "pending" && banner.status !== "returned";
  return (
    <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900">
      <div className="flex items-start gap-2">
        <Icon value="i:sparkles" />
        <div className="min-w-0 flex-1">
          <div>ร่างสินค้าใหม่จาก Claude โดย <b>{banner.by ?? "-"}</b> — ค่าในฟอร์มเติมจากร่าง แก้ได้ทุกช่อง · <b>กดบันทึก = อนุมัติ</b></div>
          {banner.skus.length > 0 && <div className="mt-0.5">SKU ลูกที่จะสร้างพร้อมกัน: {banner.skus.map((k) => `${k.code}${k.color_th || k.color ? ` (${[k.color_th, k.color].filter(Boolean).join(" / ")})` : ""}`).join(", ")}</div>}
          {banner.task && <div className="mt-0.5">บันทึกแล้วผูกเข้างาน {banner.task}</div>}
          {banner.note && <div className="mt-0.5 text-violet-700">โน้ต: {banner.note}</div>}
          {closed && <div className="mt-0.5 font-medium text-rose-700">ร่างนี้ปิดไปแล้ว (สถานะ {banner.status}) — บันทึกฟอร์มจะสร้างแค่สินค้าแม่</div>}
        </div>
      </div>
      {banner.near.length > 0 && <div className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">รหัสใกล้เคียงที่มีอยู่แล้ว: {banner.near.join(", ")} — เช็กว่าไม่ใช่ตัวเดียวกัน</div>}
      {banner.problems.length > 0 && <div className="rounded-md bg-rose-50 px-2 py-1 text-rose-700">ต้องแก้ก่อนบันทึก: {banner.problems.join(" · ")}</div>}
      {!closed && (returning ? (
        <div className="flex flex-wrap items-center gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} autoFocus placeholder="ต้องแก้อะไร เช่น รหัสผิด ใช้ BC13"
            className="h-8 min-w-0 flex-1 rounded-md border border-violet-200 bg-white px-2 text-xs text-slate-800" />
          <button type="button" onClick={() => setReturning(false)} className="h-8 rounded-md border border-violet-200 bg-white px-2.5">ยกเลิก</button>
          <button type="button" disabled={busy} onClick={() => void act("return")} className="h-8 rounded-md bg-violet-600 px-2.5 text-white disabled:opacity-50">ส่งกลับ</button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setReturning(true)} className="h-8 rounded-md border border-violet-200 bg-white px-2.5">ส่งกลับให้แก้</button>
          <button type="button" onClick={() => setConfirmDiscard(true)} className="h-8 rounded-md border border-rose-200 bg-white px-2.5 text-rose-700">ไม่ใช้ร่างนี้</button>
        </div>
      ))}
      <ConfirmDialog open={confirmDiscard} onClose={() => { if (!busy) setConfirmDiscard(false); }} onConfirm={() => void act("discard")} loading={busy}
        title="ไม่ใช้ร่างนี้?" message="ร่างจะถูกทิ้ง (กู้คืนได้ 30 วัน) · ยังไม่มีสินค้าถูกสร้าง" confirmText="ทิ้งร่าง" variant="danger" />
    </div>
  );
}
