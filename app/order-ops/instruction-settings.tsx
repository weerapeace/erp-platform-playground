"use client";

// ============================================================
// ตั้งค่า "คำสั่งพิเศษ & การ์ด" (/order-ops/instructions?s=settings) — สิทธิ์ order_ops.manage
// สเปก 6 ธ.ค. 1.10 (เจ้าของเลือก 2026-12-06): หน้าเดียวเลื่อนยาว + แถบหัวข้อติดบน (ของกลาง SectionJumpNav แบบชิป)
//   กดแล้วเลื่อนนุ่มไปหัวข้อ · ไฮไลต์หัวข้อที่กำลังดู · ลิงก์ผูกหัวข้อ (#migrate #templates …) แชร์/รีเฟรชแล้วกลับมาที่เดิม
//   มือถือ: แถบชิปเลื่อนซ้าย-ขวาได้ · หัวข้อมี scroll-mt ไม่โดนแถบบัง
// หัวข้อ: ย้ายข้อมูล · แม่แบบการ์ด · ข้อความสำเร็จรูป · กฎคำสั่ง · สลักชื่อรายรุ่น (2026-12-12) · ห่อพิเศษ · ฟอนต์ · ถังขยะ (แม่แบบ/การ์ด/คำสั่ง — ข้อเสนอ 3)
// ============================================================

import { useState } from "react";
import { SectionBlock, SectionJumpNav, useSectionSpy, type JumpSection } from "@/components/section-jump-nav";
import { Icon } from "@/components/icon";
import { CardPhraseManager, type OptionRow } from "./shared";
import { LegacyImportPanel } from "./legacy-import";
import { SpecialWrapSettings } from "./command-boxes";
import { GiftTemplates } from "./gift-templates";
import { GiftCardsList } from "./gift-panels";
import { EngraveModelsPanel } from "./engrave-models";
import { useT } from "@/components/i18n";

const SECTIONS: JumpSection[] = [
  { id: "migrate", label: "ย้ายข้อมูลจากแอปเก่า", icon: "i:package-import", tone: "amber" },
  { id: "templates", label: "แม่แบบการ์ด", icon: "i:printer", tone: "violet" },
  { id: "phrases", label: "ข้อความสำเร็จรูป", icon: "i:edit", tone: "blue" },
  { id: "commands", label: "กฎคำสั่ง", icon: "i:settings", tone: "slate" },
  { id: "engrave", label: "สลักชื่อรายรุ่น", icon: "i:signature", tone: "emerald" },
  { id: "wrap", label: "ห่อพิเศษ", icon: "i:package", tone: "teal" },
  { id: "fonts", label: "ฟอนต์", icon: "i:upload", tone: "indigo" },
  { id: "trash", label: "ถังขยะ", icon: "i:trash", tone: "rose" },
];
const IDS = SECTIONS.map((s) => s.id);
const SECTION_EN: Record<string, string> = {
  migrate: "Move data from old app", templates: "Card templates", phrases: "Ready phrases", commands: "Command rules",
  engrave: "Engraving by model", wrap: "Special wrap", fonts: "Fonts", trash: "Trash",
};
const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50";

export function InstructionSettings({ options, onOptionsChanged, onChanged, openCommands, openEngrave, openInsTrash }: {
  options: OptionRow[];
  onOptionsChanged: () => void;
  /** ข้อมูลงานเปลี่ยน (ย้ายข้อมูล/กู้ถังขยะ) → หน้ารวมนับตัวเลขใหม่ */
  onChanged: () => void;
  openCommands: () => void;
  openEngrave: () => void;
  openInsTrash: () => void;
}) {
  const t = useT();
  const { activeId, jump } = useSectionSpy(IDS, 130, { hash: true });
  // ชื่อหัวข้อ 2 ภาษา (ชื่อเดิมเป็นไทย · อังกฤษตามตารางนี้)
  const sections = SECTIONS.map((x) => ({ ...x, label: t(x.label, SECTION_EN[x.id] ?? x.label) }));
  const [tplKey, setTplKey] = useState(0);   // แม่แบบ ↔ ถังขยะแม่แบบ โหลดใหม่กันและกัน
  const bumpTpl = () => setTplKey((k) => k + 1);
  return (
    <div>
      <div className="sticky top-0 z-20 -mx-3 mb-3 border-b border-slate-100 bg-white/95 px-3 py-2 backdrop-blur sm:-mx-4 sm:px-4">
        <SectionJumpNav variant="chips" sections={sections} activeId={activeId} onJump={jump} />
      </div>
      <div className="space-y-4">
        <SectionBlock id="migrate" tone="amber" icon="i:package-import" title="ย้ายข้อมูลจากแอปเก่า">
          <LegacyImportPanel onChanged={onChanged} />
        </SectionBlock>
        <SectionBlock id="templates" tone="violet" icon="i:printer" title="แม่แบบการ์ด">
          <GiftTemplates part="templates" reloadKey={tplKey} onChanged={bumpTpl} />
        </SectionBlock>
        <SectionBlock id="phrases" tone="blue" icon="i:edit" title="ข้อความการ์ดสำเร็จรูป">
          <p className="mb-2 text-[12px] text-slate-500">พนักงานกดเลือกตอนเขียนข้อความบนการ์ด (แทนที่หรือต่อท้ายข้อความเดิมได้) · ข้อที่ใช้บ่อยขึ้นก่อน</p>
          <CardPhraseManager inline options={options} onChanged={onOptionsChanged} />
        </SectionBlock>
        <SectionBlock id="commands" tone="slate" icon="i:settings" title="กฎคำสั่ง">
          <p className="mb-2 text-[12px] text-slate-500">ปุ่มคำสั่ง (ห่อ · การ์ด · เปลี่ยนสินค้า …) + ชนิดกล่องกรอก + ตัวเลือก · ตัวพิเศษ/ฟอนต์/รหัสท้าย SKU ของเครื่องสลัก</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={openCommands} className={btn}><Icon value="i:settings" /> จัดการคำสั่ง</button>
            <button type="button" onClick={openEngrave} className={btn}><Icon value="i:settings" /> ตั้งค่าเครื่องสลัก</button>
          </div>
        </SectionBlock>
        <SectionBlock id="engrave" tone="emerald" icon="i:signature" title={t("สลักชื่อรายรุ่น — ตำแหน่งชื่อบนรูปจริง", "Engraving by model — name position on the real photo")}>
          <EngraveModelsPanel />
        </SectionBlock>
        <SectionBlock id="wrap" tone="teal" icon="i:package" title="ห่อพิเศษ">
          <SpecialWrapSettings hideTitle options={options} onChanged={onOptionsChanged} />
        </SectionBlock>
        <SectionBlock id="fonts" tone="indigo" icon="i:upload" title="ฟอนต์ของแบรนด์">
          <GiftTemplates part="fonts" />
        </SectionBlock>
        <SectionBlock id="trash" tone="rose" icon="i:trash" title="ถังขยะ" bodyClassName="space-y-4 px-3 py-3">
          <div>
            <h3 className="mb-1.5 text-sm font-semibold text-slate-700">แม่แบบการ์ดที่ลบ</h3>
            <p className="mb-2 text-[12px] text-slate-500">กู้คืนได้เสมอ · การ์ดเก่าที่เคยใช้แม่แบบเหล่านี้ยังเปิด/พิมพ์ซ้ำได้</p>
            <GiftTemplates part="trash" reloadKey={tplKey} onChanged={bumpTpl} />
          </div>
          <div>
            <h3 className="mb-1.5 text-sm font-semibold text-slate-700">การ์ดที่ลบ</h3>
            <GiftCardsList onCount={() => {}} trashOnly />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-700">คำสั่งพิเศษที่ลบ</h3>
            <button type="button" onClick={openInsTrash} className={btn}><Icon value="i:trash" /> เปิดถังขยะคำสั่ง</button>
          </div>
        </SectionBlock>
      </div>
    </div>
  );
}
