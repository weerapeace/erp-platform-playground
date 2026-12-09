"use client";
/**
 * SampleSendDialog — หน้าต่าง "ส่งรูป" ปุ่มเดียวของหน้า SAMPLE Images (แบบ Claude Design · รอบ 2 2026-12-09 · รอบ 4 คลังไฟล์ลูกค้า)
 * เลือกปลายทางที่เดียว แล้วส่งต่อให้ตัวเลือกเดิมของปลายทางนั้น:
 *   งาน / Design Dashboard → DesignSheetPickerModal (ของกลางเดิม · เลือก/สร้างใบงาน)
 *   อัลบั้มอื่น            → SampleAlbumPickerModal (คัดลอก/ย้าย · ย้อนกลับได้ · รอบ 3)
 *   คลังไฟล์ลูกค้า         → บันทึกอย่างเดียว (รอบ 4 ข้อ 2)
 *   ใบเสนอราคา / ใบสั่งขาย / LINE → รอบ 5 (โชว์จาง)
 * แถวสีเขียว "บันทึกลงคลังไฟล์กลาง หมวดไฟล์จากลูกค้า" = ทุกปลายทางยกเว้นอัลบั้ม (สเปก) · ลูกค้าเดาจากแบรนด์ (ข้อ 1) · ติ๊กไว้ไหมจำรายคน
 * ไม่ทำ: ส่ง/ย้าย/บันทึกเอง — แค่บอกหน้าว่าเลือกปลายทางไหน + ค่าที่จะบันทึกลงคลัง (onPick)
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { CustomerPicker, type CustomerPickerValue } from "@/components/pickers/master";
import { CUSTOMER_ITEM_TYPES, type CustomerItemType } from "@/lib/customer-files";
import { sampleImgUrl } from "./parts";

export type SampleSendDest = "design" | "album" | "customer";
export type SampleCustomerSave = { partnerId: string | null; partnerName: string | null; itemType: CustomerItemType | null };

type Row = { key: SampleSendDest | "quote" | "so" | "line"; icon: string; th: string; en: string; subTh: string; subEn: string; soon?: string };
const ROWS: Row[] = [
  { key: "design", icon: "i:layout-kanban", th: "งาน / Design Dashboard", en: "Task / Design Dashboard", subTh: "เลือกใบงาน หรือสร้างใบงานใหม่จากรูปนี้", subEn: "Pick a sheet or create a new one" },
  { key: "album", icon: "i:folders", th: "อัลบั้มอื่น", en: "Another album", subTh: "คัดลอก หรือ ย้าย ไปอัลบั้มอื่น (กดย้อนกลับได้)", subEn: "Copy or move to another album (undo available)" },
  { key: "customer", icon: "i:database", th: "คลังไฟล์ลูกค้า", en: "Customer files library", subTh: "บันทึกอย่างเดียว ไม่ส่งไปไหน", subEn: "Save only, don't send anywhere" },
  { key: "quote", icon: "i:file-invoice", th: "ใบเสนอราคา", en: "Quotation", subTh: "แนบเป็นไฟล์จากลูกค้าในใบเสนอราคา", subEn: "Attach to a quotation", soon: "5" },
  { key: "so", icon: "i:receipt", th: "ใบสั่งขาย", en: "Sales order", subTh: "แนบเป็นไฟล์จากลูกค้าในใบสั่งขาย", subEn: "Attach to a sales order", soon: "5" },
  { key: "line", icon: "i:message-circle", th: "LINE กลุ่มออกแบบ", en: "Design LINE group", subTh: "มีหน้ายืนยันก่อนส่ง (ส่งแล้วดึงกลับไม่ได้)", subEn: "Confirm before sending", soon: "5" },
];

export function SampleSendDialog({ open, onClose, photos, canDesign, canAlbum, canSave, guessCustomer, saveDefault, onSaveDefault, onPick }: {
  open: boolean;
  onClose: () => void;
  photos: { id: string; r2_key: string }[];
  /** สิทธิ์ส่งเข้าใบงาน (attachments.upload) */
  canDesign: boolean;
  /** สิทธิ์ย้ายรูป (assets.edit) และเปิดอัลบั้มอยู่ */
  canAlbum: boolean;
  /** บันทึกลงคลังไฟล์ลูกค้าได้ (assets.edit) */
  canSave: boolean;
  /** ลูกค้าที่เดาให้ (ลูกค้าประจำของแบรนด์อัลบั้ม) */
  guessCustomer: { id: string; code: string | null; name: string } | null;
  /** แถวเขียวติ๊กไว้ไหม (จำรายคน) */
  saveDefault: boolean;
  onSaveDefault: (on: boolean) => void;
  /** save = ค่าที่จะบันทึกลงคลังไฟล์ลูกค้าด้วย (null = ไม่บันทึก) · ปลายทาง customer = บันทึกเสมอ */
  onPick: (dest: SampleSendDest, save: SampleCustomerSave | null) => void;
}) {
  const t = useT();
  const n = photos.length;
  const [save, setSave] = useState(saveDefault);
  const [cust, setCust] = useState<CustomerPickerValue | null>(null);
  const [itemType, setItemType] = useState<CustomerItemType | null>(null);
  // เปิดใหม่ทุกครั้ง: เริ่มจากค่าที่จำไว้ + ลูกค้าที่เดา
  useEffect(() => {
    if (!open) return;
    setSave(saveDefault);
    setCust(guessCustomer ? { id: guessCustomer.id, code: guessCustomer.code, name: guessCustomer.name } : null);
    setItemType(null);
  }, [open]);   // eslint-disable-line react-hooks/exhaustive-deps
  const allowed = (k: Row["key"]) => (k === "design" ? canDesign : k === "album" ? canAlbum : k === "customer" ? canSave : false);
  const payload = (): SampleCustomerSave => ({ partnerId: cust?.id ?? null, partnerName: cust?.name ?? null, itemType });
  const pick = (k: SampleSendDest) => onPick(k, k === "customer" ? payload() : k === "album" || !save || !canSave ? null : payload());
  const guessed = !!(guessCustomer && cust?.id === guessCustomer.id);
  return (
    <ERPModal open={open} onClose={onClose} size="sm" storageKey="sample-send" defaultExpanded={false}
      title={t(`ส่ง ${n} รูป`, `Send ${n} photo(s)`)} description={t("เลือกปลายทาง", "Choose where to send")}>
      <div className="space-y-2">
        <div className="flex gap-1 overflow-x-auto pb-1">
          {photos.slice(0, 10).map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p.id} src={sampleImgUrl(p.r2_key, 120)} alt="" className="h-11 w-11 shrink-0 rounded-md border border-slate-200 object-cover" />
          ))}
          {n > 10 && <span className="self-center px-1 text-[12px] text-slate-400">+{n - 10}</span>}
        </div>
        {ROWS.map((r) => {
          const ok = !r.soon && allowed(r.key);
          const body = (<>
            <span className="text-xl text-violet-700"><Icon value={r.icon} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-medium text-slate-800">{t(r.th, r.en)}</span>
              <span className="block text-[12px] text-slate-500">{!r.soon && !allowed(r.key) ? t("คุณไม่มีสิทธิ์ส่งไปที่นี่", "You don't have access") : t(r.subTh, r.subEn)}</span>
            </span>
            {r.soon ? <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{t("เร็ว ๆ นี้", "Soon")}</span> : ok && <Icon value="i:chevron-right" />}
          </>);
          return ok
            ? <button key={r.key} type="button" onClick={() => pick(r.key as SampleSendDest)}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-violet-400 hover:bg-violet-50/40">{body}</button>
            : <div key={r.key} aria-disabled className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 opacity-55">{body}</div>;
        })}
        {/* แถวสีเขียว: บันทึกลงคลังไฟล์กลาง หมวด "ไฟล์จากลูกค้า" ด้วย (ทุกปลายทางยกเว้นอัลบั้ม) · ลูกค้า + ประเภทงานใช้กับปลายทาง "คลังไฟล์ลูกค้า" ด้วย */}
        {canSave && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[13px] text-emerald-900">
            <label className="flex cursor-pointer items-center gap-2 font-medium">
              <input type="checkbox" checked={save} onChange={(e) => { setSave(e.target.checked); onSaveDefault(e.target.checked); }} className="h-4 w-4 accent-emerald-600" />
              {t("บันทึกลงคลังไฟล์กลาง หมวด \"ไฟล์จากลูกค้า\" ด้วย", "Also save to \"Customer files\"")}
              <span className="font-normal text-emerald-700/80">{t("(ยกเว้นส่งไปอัลบั้ม)", "(not for albums)")}</span>
            </label>
            <div className="mt-2 space-y-2 text-slate-800">
              <div>
                <div className="mb-1 text-[12px] text-slate-600">{t("ลูกค้า", "Customer")}{guessed && <span className="ml-1 text-[11px] text-emerald-700">{t("(เดาจากแบรนด์ของอัลบั้ม · เปลี่ยนได้)", "(guessed from the album's brand)")}</span>}</div>
                <CustomerPicker value={cust} onChange={setCust} placeholder={t("เลือกลูกค้า… (ไม่เลือก = ยังไม่ระบุลูกค้า)", "Pick a customer… (optional)")} />
              </div>
              <div>
                <div className="mb-1 text-[12px] text-slate-600">{t("ประเภทงาน", "Job type")}</div>
                <div className="flex flex-wrap gap-1.5">
                  {CUSTOMER_ITEM_TYPES.map((ty) => (
                    <button key={ty.key} type="button" aria-pressed={itemType === ty.key} onClick={() => setItemType((v) => (v === ty.key ? null : ty.key))}
                      className={`h-9 rounded-full border px-3 text-[12.5px] sm:h-7 ${itemType === ty.key ? "border-violet-600 bg-violet-600 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-violet-400"}`}>{t(ty.th, ty.en)}</button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </ERPModal>
  );
}
