"use client";
/**
 * SampleSendDialog — หน้าต่าง "ส่งรูป" ปุ่มเดียวของหน้า SAMPLE Images (แบบ Claude Design · 2026-12-09 รอบ 2)
 * เลือกปลายทางที่เดียว แล้วส่งต่อให้ตัวเลือกเดิมของปลายทางนั้น:
 *   งาน / Design Dashboard → DesignSheetPickerModal (ของกลางเดิม · เลือก/สร้างใบงาน)
 *   อัลบั้มอื่น            → SampleAlbumPickerModal (คัดลอก/ย้าย · ย้อนกลับได้ · รอบ 3)
 *   ใบเสนอราคา / ใบสั่งขาย / LINE + บันทึกลงคลังไฟล์ลูกค้า → โชว์จางพร้อมป้ายรอบที่จะเปิด (เจ้าของเลือกข้อ 4)
 * ไม่ทำ: ส่ง/ย้ายเอง — แค่บอกหน้าว่าเลือกปลายทางไหน (onPick)
 */
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { sampleImgUrl } from "./parts";

export type SampleSendDest = "design" | "album";

type Row = { key: SampleSendDest | "quote" | "so" | "line"; icon: string; th: string; en: string; subTh: string; subEn: string; soon?: string };
const ROWS: Row[] = [
  { key: "design", icon: "i:layout-kanban", th: "งาน / Design Dashboard", en: "Task / Design Dashboard", subTh: "เลือกใบงาน หรือสร้างใบงานใหม่จากรูปนี้", subEn: "Pick a sheet or create a new one" },
  { key: "album", icon: "i:folders", th: "อัลบั้มอื่น", en: "Another album", subTh: "คัดลอก หรือ ย้าย ไปอัลบั้มอื่น (กดย้อนกลับได้)", subEn: "Copy or move to another album (undo available)" },
  { key: "quote", icon: "i:file-invoice", th: "ใบเสนอราคา", en: "Quotation", subTh: "แนบเป็นไฟล์จากลูกค้าในใบเสนอราคา", subEn: "Attach to a quotation", soon: "5" },
  { key: "so", icon: "i:receipt", th: "ใบสั่งขาย", en: "Sales order", subTh: "แนบเป็นไฟล์จากลูกค้าในใบสั่งขาย", subEn: "Attach to a sales order", soon: "5" },
  { key: "line", icon: "i:message-circle", th: "LINE กลุ่มออกแบบ", en: "Design LINE group", subTh: "มีหน้ายืนยันก่อนส่ง (ส่งแล้วดึงกลับไม่ได้)", subEn: "Confirm before sending", soon: "5" },
];

export function SampleSendDialog({ open, onClose, photos, canDesign, canAlbum, onPick }: {
  open: boolean;
  onClose: () => void;
  photos: { id: string; r2_key: string }[];
  /** สิทธิ์ส่งเข้าใบงาน (attachments.upload) */
  canDesign: boolean;
  /** สิทธิ์ย้ายรูป (assets.edit) และเปิดอัลบั้มอยู่ */
  canAlbum: boolean;
  onPick: (dest: SampleSendDest) => void;
}) {
  const t = useT();
  const n = photos.length;
  const allowed = (k: Row["key"]) => (k === "design" ? canDesign : k === "album" ? canAlbum : false);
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
            ? <button key={r.key} type="button" onClick={() => onPick(r.key as SampleSendDest)}
                className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-violet-400 hover:bg-violet-50/40">{body}</button>
            : <div key={r.key} aria-disabled className="flex min-h-[56px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 opacity-55">{body}</div>;
        })}
        {/* แถวสีเขียว: บันทึกลงคลังไฟล์กลาง หมวด "ไฟล์จากลูกค้า" (ทุกปลายทางยกเว้นอัลบั้ม · เปิดรอบ 4) */}
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12.5px] text-emerald-800 opacity-70">
          <Icon value="i:database" /><span className="flex-1">{t("บันทึกลงคลังไฟล์กลาง หมวด \"ไฟล์จากลูกค้า\" ด้วย (ยกเว้นส่งไปอัลบั้ม)", "Also save to the central library, \"Customer files\"")}</span>
          <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[11px]">{t("เร็ว ๆ นี้", "Soon")}</span>
        </div>
      </div>
    </ERPModal>
  );
}
