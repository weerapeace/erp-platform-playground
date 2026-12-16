"use client";

/**
 * ของกลาง "AI อ่านรูปสินค้าเติมข้อมูล" — ปุ่ม + ป๊อปตรวจก่อนใส่ (2026-12-16)
 *   <ProductPhotoReadButton images={[{ key, slot }]} colors={…} current={{ color: "ดำ", size_l: "" … }} onApply={(f) => …} />
 *   กด → AI อ่านรูป (ราคาโชว์ข้างปุ่ม AiPriceTag) → ป๊อปเทียบ "ตอนนี้ → AI เดา" ติ๊กเลือกช่องที่จะใส่ → onApply
 *   ไม่บันทึกอะไรเอง · ผู้เรียกใส่ลงฟอร์มแล้วโชว์ช่องเป็นสีฟ้า "AI เดา" จนคนแก้/บันทึก (ดู aiTone)
 *   ใช้ที่: ฟอร์มสินค้าใหม่หน้านับ (new-product-form) · หน้ารอรูปสินค้าใหม่ · ต่อหน้าสินค้าได้ (ข้อมูลยังไม่ครบ ทีละตัว)
 * คู่มือ: docs/product-photo-read.md · เซิร์ฟเวอร์: lib/product-photo-read-server.ts
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { AiPriceTag } from "@/components/ai-price-tag";
import { apiFetch } from "@/lib/api";
import { PHOTO_READ_FIELDS, type PhotoReadField, type PhotoReadResult, type PhotoSlot } from "@/lib/product-photo-read";

export type PhotoReadCurrent = Partial<Record<PhotoReadField, string>>;

/** ช่องนี้ยังเป็นค่าที่ AI เดาอยู่ไหม (ค่าในฟอร์ม = ค่าที่ AI ใส่ และคนยังไม่ได้แก้) */
export function aiTone(ai: PhotoReadResult | null | undefined, field: PhotoReadField, value: unknown): boolean {
  if (!ai || ai[field] == null) return false;
  return String(ai[field]).trim() !== "" && String(ai[field]).trim() === String(value ?? "").trim();
}
export const AI_RING = "rounded-lg ring-2 ring-sky-300 bg-sky-50/40";
export function AiBadge() {
  const t = useT();
  return <span className="ml-1 rounded bg-sky-100 px-1 text-[10px] font-medium text-sky-700">{t("AI เดา", "AI guess")}</span>;
}

export function ProductPhotoReadButton({ images, colors, type, name, current, onApply, disabled, place, className = "" }: {
  images: { key: string; slot: PhotoSlot }[];
  colors?: string[]; type?: string; name?: string;
  current: PhotoReadCurrent;
  onApply: (fields: PhotoReadResult) => void;
  disabled?: boolean; place?: string; className?: string;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<PhotoReadResult | null>(null);
  const [off, setOff] = useState<Set<PhotoReadField>>(new Set());

  const run = async () => {
    if (!images.length) { toast.warning(t("ยังไม่มีรูป — ใส่รูปสินค้าก่อน", "No photos yet — add product photos first")); return; }
    setBusy(true);
    try {
      const r = await apiFetch("/api/ai/product-photo-read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images, colors, type, name }) });
      const j = await r.json().catch(() => ({})) as { fields?: PhotoReadResult | null; error?: string | null };
      if (!r.ok || j.error || !j.fields) throw new Error(j.error || t("AI อ่านรูปไม่สำเร็จ", "AI could not read the photos"));
      const f = j.fields;
      const got = PHOTO_READ_FIELDS.filter((x) => f[x.key] != null && String(f[x.key]) !== String(current[x.key] ?? ""));
      if (!got.length) { toast.info(f.note || t("AI ไม่เจอข้อมูลใหม่จากรูป", "AI found nothing new in the photos")); return; }
      // ค่าเริ่ม: ติ๊กเฉพาะช่องที่ยังว่าง · ช่องที่มีค่าอยู่แล้วให้คนเลือกเองว่าจะทับไหม
      setOff(new Set(got.filter((x) => String(current[x.key] ?? "").trim() !== "").map((x) => x.key)));
      setRes(f);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("AI อ่านรูปไม่สำเร็จ", "AI could not read the photos")); }
    finally { setBusy(false); }
  };

  const rows = res ? PHOTO_READ_FIELDS.filter((x) => res[x.key] != null && String(res[x.key]) !== String(current[x.key] ?? "")) : [];
  const picked = rows.filter((x) => !off.has(x.key));
  const apply = () => {
    if (!res) return;
    const out: PhotoReadResult = {};
    for (const r of picked) (out as Record<string, unknown>)[r.key] = res[r.key];
    onApply(out);
    setRes(null);
  };

  return (
    <>
      <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
        <button type="button" disabled={disabled || busy || !images.length} onClick={() => void run()}
          title={t("ให้ AI อ่านสี วัสดุ จุดเด่น ขนาด น้ำหนัก จากรูป", "Let AI read color, material, highlights, size and weight from the photos")}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 text-xs font-medium text-sky-800 hover:bg-sky-100 disabled:opacity-50">
          <Icon name={busy ? "refresh" : "sparkles"} className={busy ? "animate-spin" : ""} />
          {busy ? t("AI กำลังอ่านรูป…", "AI is reading…") : t("AI อ่านรูป", "AI read photos")}
        </button>
        <AiPriceTag k="ai.product_photo_read" place={place} />
      </span>

      {res && (
        <ERPModal open onClose={() => setRes(null)} title={t("AI อ่านจากรูป — ตรวจก่อนใส่", "AI read from photos — check before filling")} size="md" zIndex={70}
          description={t("ติ๊กช่องที่จะใส่ลงฟอร์ม · ยังไม่บันทึกจนกว่าจะกดบันทึกในฟอร์ม", "Tick the fields to fill · nothing is saved until you save the form")}
          footer={
            <div className="flex w-full items-center justify-end gap-2">
              <button type="button" onClick={() => setRes(null)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
              <button type="button" disabled={!picked.length} onClick={apply} className="h-9 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50">
                {t(`ใส่ลงฟอร์ม ${picked.length} ช่อง`, `Fill ${picked.length} field(s)`)}
              </button>
            </div>
          }>
          <div className="space-y-1">
            {rows.map((r) => {
              const on = !off.has(r.key);
              const cur = String(current[r.key] ?? "").trim();
              return (
                <button key={r.key} type="button" onClick={() => setOff((s) => { const n = new Set(s); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n; })}
                  className={`flex w-full items-start gap-2 rounded-lg border px-3 py-2 text-left text-sm ${on ? "border-sky-300 bg-sky-50/60" : "border-slate-200"}`}>
                  <Icon name={on ? "square-check" : "square"} className={on ? "mt-0.5 text-sky-600" : "mt-0.5 text-slate-400"} />
                  <span className="w-28 shrink-0 text-slate-500">{t(r.th, r.en)}</span>
                  <span className="min-w-0 flex-1">
                    {cur ? <span className="text-slate-400 line-through">{cur}</span> : <span className="text-slate-300">{t("ว่าง", "empty")}</span>}
                    <span className="mx-1 text-slate-400">→</span>
                    <b className="text-sky-800">{String(res[r.key])}{r.unit ? ` ${r.unit === "cm" ? t("ซม.", "cm") : t("กรัม", "g")}` : ""}</b>
                  </span>
                </button>
              );
            })}
            {res.color_raw && <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"><Icon name="alert-triangle" /> {t(`AI เห็นสี "${res.color_raw}" แต่ไม่มีในรายการสี — เลือก/เพิ่มสีเองในช่องตัวเลือก`, `AI saw color "${res.color_raw}" but it is not in the color list — pick or add it yourself`)}</div>}
            {res.note && <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{t("AI บอกว่า", "AI says")}: {res.note}</div>}
          </div>
        </ERPModal>
      )}
    </>
  );
}
