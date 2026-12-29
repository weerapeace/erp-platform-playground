"use client";
/**
 * ส่งสินค้าที่หยิบจากแท็บสินค้าน่าโปรโมท → ร่างหน้าร้าน (ข้อเสนอ 2 · 2026-12-29)
 * ร่างใหม่ หรือ ต่อท้ายร่างที่มีอยู่ เป็นบล็อก "สินค้าแนะนำ" (มีครบทั้ง 3 ร้าน) · ย้อนกลับได้จากแจ้งผล · ไม่โพสต์ขึ้นร้านจริง
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { LoadingState } from "@/components/state-views";
import { createStorefront, deleteStorefront, getStorefront, listStorefronts, storefrontName, updateStorefront, type StorefrontListItem } from "@/components/storefront-designer/api";
import { newBlock, storefrontStatusLabel, type StorefrontProduct } from "@/lib/storefront-blocks";
import { todayBangkok } from "@/lib/date";

const MAX = 60;   // เพดานสินค้าต่อบล็อก (sanitizeBlocks)
export function ToStorefrontModal({ products, brandId, canCreate, canEdit, onClose, onDone }: {
  products: StorefrontProduct[]; brandId: string | null; canCreate: boolean; canEdit: boolean; onClose: () => void; onDone: () => void;
}) {
  const t = useT(); const toast = useToast();
  const [rows, setRows] = useState<StorefrontListItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [target, setTarget] = useState<string>(canCreate ? "new" : "");
  const [name, setName] = useState(() => `${t("หน้าร้าน", "Storefront")} ${todayBangkok()}`);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!canEdit) { setRows([]); return; }
    listStorefronts().then((l) => setRows(l.filter((r) => r.status !== "old" && (!brandId || !r.brand_id || r.brand_id === brandId)))).catch((e) => { setErr((e as Error).message); setRows([]); });
  }, [brandId, canEdit]);

  const send = async () => {
    setBusy(true); setErr(null);
    try {
      const block = { ...newBlock("featured_products"), title: "สินค้าแนะนำ", title_en: "Featured products", products: products.slice(0, MAX) };
      if (target === "new") {
        const id = await createStorefront({ blocks: [block], name: name.trim() || undefined, brand_id: brandId });
        toast.undo(t(`สร้างร่างหน้าร้านแล้ว (${block.products.length} รุ่น) — ดูที่แท็บหน้าร้าน`, `Storefront draft created (${block.products.length}) — see the Storefront tab`), async () => { await deleteStorefront(id); }, { ms: 10000 });
      } else {
        const cur = (await getStorefront(target)).data;
        await updateStorefront(target, { blocks: [...cur.blocks, block] });
        // ย้อนกลับ = เอาเฉพาะบล็อกที่เพิ่งเพิ่มออก (คนอื่นแก้ต่อระหว่างนั้น งานเขาไม่หาย)
        toast.undo(t(`เพิ่ม ${block.products.length} รุ่นเข้า "${cur.name}" แล้ว`, `Added ${block.products.length} models to "${cur.name_en || cur.name}"`), async () => {
          const now = (await getStorefront(target)).data;
          await updateStorefront(target, { blocks: now.blocks.filter((b) => b.id !== block.id) });
        }, { ms: 10000 });
      }
      onDone();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const opt = (value: string, title: string, sub: string) => (
    <label key={value} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${target === value ? "border-violet-400 bg-violet-50" : "border-slate-200 hover:bg-slate-50"}`}>
      <input type="radio" name="sf-target" checked={target === value} onChange={() => setTarget(value)} className="mt-0.5 accent-violet-600" />
      <span className="min-w-0"><b className="block truncate font-medium text-slate-800">{title}</b><span className="text-xs text-slate-500">{sub}</span></span>
    </label>
  );
  return (
    <ERPModal open onClose={onClose} size="md" title={t("ส่งเข้าร่างหน้าร้าน", "Send to a storefront draft")}
      description={t(`${Math.min(MAX, products.length)} รุ่น เป็นบล็อก "สินค้าแนะนำ" · ยังไม่ขึ้นร้านจริง`, `${Math.min(MAX, products.length)} models as a "Featured products" block · not posted to the real shops`)}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void send()} disabled={busy || !target || !products.length} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white disabled:opacity-50">{busy ? t("กำลังส่ง…", "Sending…") : t("ส่งเข้าร่าง", "Send to draft")}</button>
      </div>}>
      <div className="space-y-2">
        {products.length > MAX && <p className="text-xs text-amber-700">{t(`ใส่ได้ ${MAX} รุ่นต่อบล็อก — ตัดส่วนเกินออก`, `Max ${MAX} models per block — extra ones dropped`)}</p>}
        {canCreate && opt("new", t("สร้างร่างใหม่", "New draft"), t("เริ่มจากบล็อกนี้บล็อกเดียว แล้วไปแต่งต่อ", "Starts with this one block, then keep designing"))}
        {target === "new" && <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} aria-label={t("ชื่อร่าง", "Draft name")} className="h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm" />}
        {rows === null ? <LoadingState className="py-4" /> : rows.map((r) => opt(r.id, storefrontName(t, r), `${r.design_date} · ${storefrontStatusLabel(r.status)} · ${r.block_count} ${t("บล็อก", "blocks")}${r.brand_label ? ` · ${r.brand_label}` : ""}`))}
        {err && <p className="text-sm text-red-600" role="alert">{err}</p>}
      </div>
    </ERPModal>
  );
}
