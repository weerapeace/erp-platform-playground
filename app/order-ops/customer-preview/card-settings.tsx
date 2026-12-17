"use client";
// ============================================================
// ป๊อป "ตั้งค่าการ์ด" ของหน้าทำตัวอย่างให้ลูกค้า (/order-ops/customer-preview) — เจ้าของเลือก 2026-12-14 ข้อเสนอ 1-4
// - แท็บข้อความสำเร็จรูป = CardPhraseManager (ตัวเดียวกับ คำสั่งพิเศษ › ตั้งค่า › ข้อความสำเร็จรูป) · แก้/ซ่อน/ลบ + ย้อนกลับ
// - แท็บแม่แบบการ์ด = GiftTemplates newTab (ตัวเดียวกับหน้าตั้งค่า) · แก้/สร้าง/ทำสำเนา เปิดตัวออกแบบเป็นป๊อป (EmbedModal) งานในหน้านี้ไม่หาย · ไม่เด้งไป Chrome ในแอปที่ติดตั้ง
// สิทธิ์ order_ops.manage (คนเรียกเช็กก่อนโชว์ปุ่ม · API เช็กซ้ำ) · โหลดแบบแยกชิ้น (dynamic) ไม่ให้หน้าหลักหนัก
// ============================================================
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useT } from "@/components/i18n";
import { GiftTemplates } from "../gift-templates";
import { CardPhraseManager, type OptionRow } from "../shared";

export type CardSettingsTab = "phrases" | "templates";

export function CardSettingsModal({ tab, onTab, onClose, options, onOptionsChanged, reloadKey, onTemplatesChanged }: {
  tab: CardSettingsTab;
  onTab: (tab: CardSettingsTab) => void;
  onClose: () => void;
  options: OptionRow[];
  onOptionsChanged: () => void;
  /** เปลี่ยน = โหลดรายการแม่แบบใหม่ (กลับมาจากแท็บตัวออกแบบ) */
  reloadKey: number;
  onTemplatesChanged: () => void;
}) {
  const t = useT();
  return (
    <ERPModal open onClose={onClose} title={t("ตั้งค่าการ์ด", "Card settings")} size="xl">
      <ScrollTabs className="mb-3" activeKey={tab} onChange={(k) => onTab(k as CardSettingsTab)} ariaLabel={t("หัวข้อตั้งค่าการ์ด", "Card settings sections")}
        items={[
          { key: "phrases", label: t("ข้อความสำเร็จรูป", "Ready-made messages"), icon: "i:edit" },
          { key: "templates", label: t("แม่แบบการ์ด", "Card templates"), icon: "i:gift-card" },
        ]} />
      {tab === "phrases" ? (
        <div>
          <p className="mb-2 text-[12px] text-slate-500">{t("พนักงานกดเลือกตอนเขียนข้อความบนการ์ด · ใส่ {ชื่อลูกค้า} ได้ · ข้อที่ใช้บ่อยขึ้นก่อน · ใช้ร่วมกับคำสั่งพิเศษและหน้าเขียนการ์ด", "Staff tap these when writing the card message · {ชื่อลูกค้า} fills in the customer name · most used first · shared with special orders and the card page")}</p>
          <CardPhraseManager inline options={options} onChanged={onOptionsChanged} />
        </div>
      ) : (
        <div>
          <p className="mb-2 rounded-lg bg-sky-50 px-3 py-2 text-[12px] text-sky-900">{t("กด \"แก้\" หรือสร้างแม่แบบ = เปิดตัวออกแบบเป็นป๊อปในหน้านี้ ตัวอย่างที่ทำค้างไม่หาย · บันทึกแล้วปิดป๊อป รายการอัปเดตเอง · ลบแล้วกู้คืนได้ที่ คำสั่งพิเศษ › ตั้งค่า › ถังขยะ", "\"Edit\" or a new template opens the designer in a pop-up here — your preview is kept · save, close the pop-up, and the list updates · deleted templates can be restored in Special orders › Settings › Trash")}</p>
          <GiftTemplates part="templates" newTab reloadKey={reloadKey} onChanged={onTemplatesChanged} />
        </div>
      )}
    </ERPModal>
  );
}
