"use client";

// ============================================================
// ตั้งค่า "คำสั่งพิเศษ & การ์ด" (/order-ops/instructions?s=settings) — สิทธิ์ order_ops.manage
// 2026-12-16 (เจ้าของสั่ง): เปลี่ยนจากหน้าเดียวเลื่อนยาว + ชิปกระโดด → แท็บจริง (ของกลาง ScrollTabs)
//   แท็บล้นจอ = ปุ่ม ‹ › กดเลื่อน + ลูกกลิ้ง/ปัดนิ้ว · ไม่มีแถบเลื่อน (ในตัว ScrollTabs)
//   จำแท็บล่าสุด + ลิงก์ ?set=<แท็บ> (useRememberedTab — ไม่ใช้ ?tab= เพราะหน้างานพิเศษใช้อยู่) · ลิงก์เก่า #migrate #templates … ยังพาไปแท็บนั้น
//   โหลดเฉพาะแท็บที่เปิด (หน้าเปิดเร็วขึ้น — ไม่ต้องเทียบข้อมูลแอปเก่าทุกครั้ง) · หัวข้อสีที่ซ้ำกับชื่อแท็บเอาออก เหลือคำอธิบายสั้น
// แท็บ: แม่แบบการ์ด (แรก) · ข้อความสำเร็จรูป · กฎคำสั่ง · สลักชื่อรายรุ่น · ห่อพิเศษ · ฟอนต์ · ถังขยะ · ย้ายข้อมูลจากแอปเก่า (ท้ายสุด สีจาง)
// ============================================================

import { useEffect, useState } from "react";
import { ScrollTabs, type TabItem } from "@/components/scroll-tabs";
import { useRememberedTab } from "@/lib/use-remembered-tab";
import { Icon } from "@/components/icon";
import { CardPhraseManager, type OptionRow } from "./shared";
import { LegacyImportPanel } from "./legacy-import";
import { SpecialWrapSettings } from "./command-boxes";
import { GiftTemplates } from "./gift-templates";
import { GiftCardsList } from "./gift-panels";
import { EngraveModelsPanel } from "./engrave-models";
import { useT } from "@/components/i18n";

const TAB_KEYS = ["templates", "phrases", "commands", "engrave", "wrap", "fonts", "trash", "migrate"] as const;
type SettingsTab = (typeof TAB_KEYS)[number];

/** ชื่อแท็บ + ไอคอน + คำอธิบายสั้นใต้แท็บ (ไทย / อังกฤษ) */
const TAB_DEF: Record<SettingsTab, { icon: string; th: string; en: string; noteTh: string; noteEn: string }> = {
  templates: { icon: "i:printer", th: "แม่แบบการ์ด", en: "Card templates", noteTh: "แม่แบบที่พนักงานเลือกตอนทำการ์ด · ลากจัดลำดับได้", noteEn: "Templates staff pick when making a card · drag to reorder" },
  phrases: { icon: "i:edit", th: "ข้อความสำเร็จรูป", en: "Ready phrases", noteTh: "พนักงานกดเลือกตอนเขียนข้อความบนการ์ด (แทนที่หรือต่อท้ายข้อความเดิมได้) · ข้อที่ใช้บ่อยขึ้นก่อน", noteEn: "Staff tap one while writing the card message (replace or append) · most used first" },
  commands: { icon: "i:settings", th: "กฎคำสั่ง", en: "Command rules", noteTh: "ปุ่มคำสั่ง (ห่อ · การ์ด · เปลี่ยนสินค้า …) + ชนิดกล่องกรอก + ตัวเลือก · ตัวพิเศษ/ฟอนต์/รหัสท้าย SKU ของเครื่องสลัก", noteEn: "Command buttons (wrap · card · swap item …) + input box types + options · engraver special characters / fonts / SKU suffixes" },
  engrave: { icon: "i:signature", th: "สลักชื่อรายรุ่น", en: "Engraving by model", noteTh: "ตำแหน่งชื่อบนรูปจริงของแต่ละรุ่น", noteEn: "Name position on the real photo of each model" },
  wrap: { icon: "i:package", th: "ห่อพิเศษ", en: "Special wrap", noteTh: "ตัวเลือกห่อพิเศษที่สั่งได้", noteEn: "Special wrap options that can be ordered" },
  fonts: { icon: "i:upload", th: "ฟอนต์", en: "Fonts", noteTh: "ฟอนต์ของแบรนด์ที่ใช้บนการ์ด", noteEn: "Brand fonts used on cards" },
  trash: { icon: "i:trash", th: "ถังขยะ", en: "Trash", noteTh: "แม่แบบ · การ์ด · คำสั่งพิเศษที่ลบ — กู้คืนได้", noteEn: "Deleted templates · cards · special instructions — restorable" },
  migrate: { icon: "i:package-import", th: "ย้ายข้อมูลจากแอปเก่า", en: "Move data from old app", noteTh: "ดึงคำสั่งพิเศษจากแอปเก่าเข้าระบบนี้ · ทดลองดูตัวเลขก่อนย้ายจริง", noteEn: "Bring special instructions over from the old app · try it and check the numbers first" },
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
  const [tab, setTab] = useRememberedTab<SettingsTab>("order-ops-settings", TAB_KEYS, "templates", { param: "set" });
  // ลิงก์เก่าแบบหัวข้อ (#migrate #templates …) → เปิดแท็บนั้น แล้วล้าง # ออกจากลิงก์
  useEffect(() => {
    const h = window.location.hash.replace(/^#/, "");
    if (!(TAB_KEYS as readonly string[]).includes(h)) return;
    setTab(h as SettingsTab);
    const u = new URL(window.location.href);
    u.hash = "";
    window.history.replaceState(window.history.state, "", u.toString());
  }, [setTab]);
  const [tplKey, setTplKey] = useState(0);   // แม่แบบ ↔ ถังขยะแม่แบบ โหลดใหม่กันและกัน
  const bumpTpl = () => setTplKey((k) => k + 1);

  const items: TabItem[] = TAB_KEYS.map((k) => {
    const d = TAB_DEF[k];
    const label = t(d.th, d.en);
    // ย้ายข้อมูลจากแอปเก่า = ใช้นาน ๆ ครั้ง → สีจางตอนไม่ได้เปิด
    return { key: k, icon: d.icon, label: k === "migrate" && tab !== k ? <span className="text-slate-400">{label}</span> : label };
  });
  const def = TAB_DEF[tab];

  return (
    <div>
      <ScrollTabs items={items} activeKey={tab} onChange={(k) => setTab(k as SettingsTab)} ariaLabel={t("หัวข้อตั้งค่า", "Settings sections")} className="mb-2" />
      <p className="mb-3 text-[12px] text-slate-500">{t(def.noteTh, def.noteEn)}</p>
      {tab === "templates" && <GiftTemplates part="templates" reloadKey={tplKey} onChanged={bumpTpl} />}
      {tab === "phrases" && <CardPhraseManager inline options={options} onChanged={onOptionsChanged} />}
      {tab === "commands" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={openCommands} className={btn}><Icon value="i:settings" /> {t("จัดการคำสั่ง", "Manage commands")}</button>
          <button type="button" onClick={openEngrave} className={btn}><Icon value="i:settings" /> {t("ตั้งค่าเครื่องสลัก", "Engraver settings")}</button>
        </div>
      )}
      {tab === "engrave" && <EngraveModelsPanel />}
      {tab === "wrap" && <SpecialWrapSettings hideTitle options={options} onChanged={onOptionsChanged} />}
      {tab === "fonts" && <GiftTemplates part="fonts" />}
      {tab === "trash" && (
        <div className="space-y-4">
          <div>
            <h3 className="mb-1.5 text-sm font-semibold text-slate-700">{t("แม่แบบการ์ดที่ลบ", "Deleted card templates")}</h3>
            <p className="mb-2 text-[12px] text-slate-500">{t("กู้คืนได้เสมอ · การ์ดเก่าที่เคยใช้แม่แบบเหล่านี้ยังเปิด/พิมพ์ซ้ำได้", "Always restorable · old cards that used these templates can still be opened and reprinted")}</p>
            <GiftTemplates part="trash" reloadKey={tplKey} onChanged={bumpTpl} />
          </div>
          <div>
            <h3 className="mb-1.5 text-sm font-semibold text-slate-700">{t("การ์ดที่ลบ", "Deleted cards")}</h3>
            <GiftCardsList onCount={() => {}} trashOnly />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-700">{t("คำสั่งพิเศษที่ลบ", "Deleted special instructions")}</h3>
            <button type="button" onClick={openInsTrash} className={btn}><Icon value="i:trash" /> {t("เปิดถังขยะคำสั่ง", "Open instruction trash")}</button>
          </div>
        </div>
      )}
      {tab === "migrate" && <LegacyImportPanel onChanged={onChanged} />}
    </div>
  );
}
