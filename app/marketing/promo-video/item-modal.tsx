"use client";
/**
 * หน้าต่างสินค้า (ตามบอร์ด Claude Design) — กดสินค้าในแถบ "ของในงานนี้" แล้วเปิด
 *   รูป: ตัดพื้นอัตโนมัติ (พื้นเรียบ = ไม่ใช้ AI · ไม่ได้ = AI ในเบราว์เซอร์ ของกลาง lib/remove-bg) · ใช้รูปเดิม (ย้อนกลับ) · อัปโหลด PNG เอง
 *   ชื่อที่โชว์ในวิดีโอ · ราคาเดิม/ราคาโปร "จาก ERP" + บอกว่าตรงกับราคาในคลิปไหม · สต๊อก · เอาออกจากงาน
 *   รูปตัดพื้นเก็บแยก (cutout_key) — รูปสินค้าในระบบไม่ถูกแตะ
 */
import { tr } from "@/lib/lang";
import { useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { r2ImageUrl } from "@/lib/r2-image";
import { removeBackground, removePlainBackground } from "@/lib/remove-bg";
import { uploadPromoFile } from "@/lib/promo-video/client";
import type { SceneItem } from "@/lib/promo-video/render";
import type { PromoItem, PromoTexts } from "@/lib/promo-video/types";
import { baht, isOutOfStock, type ErpLive } from "./panels";
import { ItemImagePicker } from "./item-images";

const btnLine = "h-9 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnMain = "h-9 rounded-lg bg-[var(--ui-accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
const checker = { backgroundImage: "linear-gradient(45deg,var(--ui-raised) 25%,transparent 25%,transparent 75%,var(--ui-raised) 75%),linear-gradient(45deg,var(--ui-raised) 25%,transparent 25%,transparent 75%,var(--ui-raised) 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" };
const numOf = (s: string | undefined) => { const m = (s ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };

/** ตัดพื้นรูปสินค้า 1 ชิ้น → r2 key ของรูปใหม่ (ใช้ร่วม: หน้าต่างสินค้า · ปุ่ม "ตัดพื้นให้ทุกชิ้น") */
export async function cutoutItem(it: PromoItem, loaded: SceneItem | undefined, onStage?: (s: string) => void): Promise<string> {
  let file: File | null = null;
  if (loaded?.img) { try { onStage?.("plain"); file = await removePlainBackground(loaded.img); } catch { file = null; } }
  if (!file) {
    const src = r2ImageUrl(it.image_key, 1200);
    if (!src) throw new Error(tr("สินค้านี้ไม่มีรูป", "This product has no image"));
    onStage?.("ai"); file = await removeBackground(src, { trim: true });
  }
  onStage?.("saving");
  return uploadPromoFile(new File([file], `${it.code}-cutout.${file.name.split(".").pop() || "webp"}`, { type: file.type }), "promo-video");
}

export function ItemModal({ item, loaded, live, texts, canEdit, onClose, onChange, onRemove, onUsePrice }: {
  item: PromoItem | null; loaded: SceneItem | undefined; live: ErpLive; texts: PromoTexts; canEdit: boolean;
  onClose: () => void; onChange: (patch: Partial<PromoItem>) => void; onRemove: () => void; onUsePrice: (t: Partial<PromoTexts>) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  if (!item) return null;
  const key = item.cutout_key || item.image_key;
  const erp = live.prices[item.code];
  const st = live.stock[item.sku_id];
  const out = isOutOfStock(live, item);
  const clipP = numOf(texts.price), clipO = numOf(texts.old_price);
  const priceOk = erp?.list_price != null && clipP != null ? erp.list_price === clipP : null;
  const stageLabel = (s: string) => (s === "plain" ? t("กำลังตัดพื้น…", "Removing background…") : s === "ai" ? t("พื้นไม่เรียบ — ใช้ AI ตัด (ครั้งแรกโหลด ~25MB)…", "Busy background — using AI (first time loads ~25MB)…") : t("กำลังบันทึก…", "Saving…"));

  const cut = async () => {
    const before = item.cutout_key ?? null;
    try {
      const k = await cutoutItem(item, loaded, (s) => setBusy(stageLabel(s)));
      onChange({ cutout_key: k });
      toast.undo(t("ตัดพื้นแล้ว", "Background removed"), () => onChange({ cutout_key: before }));
    } catch (e) { toast.error(t("ตัดพื้นไม่สำเร็จ", "Couldn't remove the background"), { details: (e as Error).message }); }
    finally { setBusy(null); }
  };
  const upload = async (f: File) => {
    const before = item.cutout_key ?? null;
    try {
      if (f.type !== "image/png" && f.type !== "image/webp") throw new Error(t("ใช้ไฟล์ PNG หรือ WebP พื้นใส", "Use a transparent PNG or WebP"));
      setBusy(t("กำลังอัปโหลด…", "Uploading…"));
      const k = await uploadPromoFile(f, "promo-video");
      onChange({ cutout_key: k });
      toast.undo(t("ใช้รูปที่อัปโหลดแล้ว", "Using the uploaded image"), () => onChange({ cutout_key: before }));
    } catch (e) { toast.error(t("อัปโหลดไม่สำเร็จ", "Upload failed"), { details: (e as Error).message }); }
    finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };
  /** เลือกรูปจากแหล่งอื่น (เรื่อง ค) — เปลี่ยนแค่รูปในงานนี้ · ล้างรูปตัดพื้นเดิม · ย้อนกลับได้ */
  const pickImage = (k: string) => {
    const before = { image_key: item.image_key, cutout_key: item.cutout_key ?? null };
    onChange({ image_key: k, cutout_key: null });
    toast.undo(t("เปลี่ยนรูปที่ใช้แล้ว", "Photo changed"), () => onChange(before));
  };
  const original = () => { const before = item.cutout_key ?? null; onChange({ cutout_key: null }); toast.undo(t("กลับไปใช้รูปเดิมแล้ว", "Back to the original photo"), () => onChange({ cutout_key: before })); };

  const transparent = item.cutout_key ? true : loaded?.transparent;
  return (
    <ERPModal open onClose={onClose} title={`${item.code}`} description={item.name} size="lg" closeOnBackdrop={!busy}
      footer={<>
        {canEdit && <button className={btnLine + " mr-auto text-[var(--ui-danger-text)]"} onClick={() => { onRemove(); onClose(); }}><Icon name="trash" /> {t("เอาออกจากงาน", "Remove from video")}</button>}
        <button className={btnMain} onClick={onClose}>{t("เสร็จ", "Done")}</button>
      </>}>
      <div className="grid gap-4 text-[13px] sm:grid-cols-[200px_minmax(0,1fr)]">
        <div className="space-y-2">
          <div className="flex aspect-square items-center justify-center overflow-hidden rounded-xl border border-[var(--ui-border-soft)]" style={checker}>
            {key
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={r2ImageUrl(key, 480) ?? ""} alt="" className="max-h-full max-w-full object-contain" />
              : <span className="text-[var(--ui-muted)]">{t("ไม่มีรูป", "No image")}</span>}
          </div>
          <div className={`text-[12px] ${transparent ? "text-[var(--ui-ok-text)]" : transparent === false ? "text-[var(--ui-warn-text)]" : "text-[var(--ui-muted)]"}`}>
            {transparent ? t("✓ พื้นใส — สินค้าลอยสวย", "✓ Transparent — floats nicely") : transparent === false ? t("รูปนี้มีพื้นหลังทึบ สินค้าจะไม่ลอยสวย ใช้ PNG พื้นใส หรือให้ระบบลบพื้นให้", "This photo has a solid background. Use a transparent PNG or let us remove it.") : t("กำลังตรวจรูป…", "Checking image…")}
          </div>
          {canEdit && (
            <div className="flex flex-col gap-1.5">
              <button className={btnMain} disabled={!!busy || !item.image_key} onClick={cut}><Icon name="scissors" /> {t("ตัดพื้นอัตโนมัติ", "Remove background")}</button>
              {item.cutout_key && <button className={btnLine} disabled={!!busy} onClick={original}><Icon name="arrow-back-up" /> {t("ใช้รูปเดิม (ย้อนกลับ)", "Use original (undo)")}</button>}
              <button className={btnLine} disabled={!!busy} onClick={() => fileRef.current?.click()}><Icon name="upload" /> {t("อัปโหลด PNG เอง", "Upload my PNG")}</button>
              <input ref={fileRef} type="file" accept="image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
              {busy && <div className="text-[12px] text-[var(--ui-text-3)]">{busy}</div>}
            </div>
          )}
        </div>
        <div className="space-y-3">
          <label className="block">
            <span className="text-[12px] text-[var(--ui-text-2)]">{t("ชื่อที่โชว์ในวิดีโอ", "Name shown in the video")}</span>
            <input value={item.name} disabled={!canEdit} onChange={(e) => onChange({ name: e.target.value })} className="mt-0.5 h-9 w-full rounded-lg border border-[var(--ui-border)] px-2.5" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-[var(--ui-border-soft)] p-2">
              <div className="flex items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">{t("ราคาเดิม", "Full price")}<span className="rounded bg-[var(--ui-info-bg)] px-1.5 text-[10.5px] text-[var(--ui-info-text)]">{t("จาก ERP", "from ERP")}</span></div>
              <div className="text-[15px] font-semibold">{live.loading ? "…" : erp?.fake_price ? baht(erp.fake_price) : "-"}</div>
              {erp?.fake_price && clipO != null && clipO !== erp.fake_price && <div className="text-[11.5px] text-[var(--ui-warn-text)]">{t(`ในคลิปเขียน ${baht(clipO)}`, `Clip says ${baht(clipO)}`)}</div>}
            </div>
            <div className="rounded-lg border border-[var(--ui-border-soft)] p-2">
              <div className="flex items-center gap-1.5 text-[12px] text-[var(--ui-text-2)]">{t("ราคาขาย", "Selling price")}<span className="rounded bg-[var(--ui-info-bg)] px-1.5 text-[10.5px] text-[var(--ui-info-text)]">{t("จาก ERP", "from ERP")}</span></div>
              <div className="text-[15px] font-semibold">{live.loading ? "…" : erp?.list_price ? baht(erp.list_price) : "-"}</div>
              {priceOk === true && <div className="text-[11.5px] text-[var(--ui-ok-text)]">{t("✓ ตรงกับราคาในคลิป", "✓ Matches the clip price")}</div>}
              {priceOk === false && <div className="text-[11.5px] text-[var(--ui-warn-text)]">{t(`ในคลิปเขียน ${baht(clipP!)}`, `Clip says ${baht(clipP!)}`)}</div>}
            </div>
          </div>
          {canEdit && erp?.list_price ? (
            <button className={btnLine + " w-full"} onClick={() => onUsePrice({ price: baht(erp.list_price!), old_price: erp.fake_price ? baht(erp.fake_price) : texts.old_price ?? "" })}>
              {t("ใช้ราคานี้ในคลิป", "Use this price in the clip")}
            </button>
          ) : null}
          <div className={`rounded-lg p-2 text-[12.5px] ${out ? "bg-[var(--ui-danger-bg)] text-[var(--ui-danger-text)]" : "bg-[var(--ui-page)] text-[var(--ui-text-2)]"}`}>
            {!st ? t("ยังไม่มีข้อมูลสต๊อก", "No stock data yet") : out ? t(`หมดสต๊อก (พร้อมขาย ${st.available})`, `Out of stock (available ${st.available})`) : t(`พร้อมขาย ${st.available.toLocaleString()} ชิ้น`, `${st.available.toLocaleString()} available`)}
          </div>
          <div className="text-[11.5px] text-[var(--ui-muted)]">{t("รูปที่ตัดพื้นเก็บเฉพาะในงานวิดีโอนี้ — รูปสินค้าในระบบไม่เปลี่ยน", "The cut-out is stored for this video only — the product photo in the ERP is unchanged")}</div>
        </div>
      </div>
      <div className="mt-4 border-t border-[var(--ui-border-soft)] pt-3">
        <ItemImagePicker skuId={item.sku_id} code={item.code} current={item.cutout_key ? null : item.image_key} canEdit={canEdit && !busy} onPick={pickImage} />
      </div>
    </ERPModal>
  );
}
