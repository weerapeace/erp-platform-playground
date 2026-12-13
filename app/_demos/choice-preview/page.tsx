"use client";

// ตัวอย่างของกลาง Choice (ตัวเลือก 6 แบบตามหน้าที่) — components/choice · กติกา lib/choice · คู่มือ docs/choice.md
import { useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { Choice, type ChoiceOption } from "@/components/choice";
import { useT } from "@/components/i18n";
import { CHOICE_USES, type ChoiceUse } from "@/lib/choice";

const DEPTS: ChoiceOption[] = [
  { key: "design", label: "ออกแบบ", label_en: "Design", icon: "i:palette" },
  { key: "sales", label: "ขาย", label_en: "Sales", icon: "i:file-text" },
  { key: "production", label: "ผลิต", label_en: "Production", icon: "i:building-factory" },
  { key: "purchase", label: "จัดซื้อ", label_en: "Purchasing", icon: "i:package" },
];
const DOCS: ChoiceOption[] = [
  { key: "qt", label: "ใบเสนอราคา", label_en: "Quotation" },
  { key: "so", label: "ใบสั่งขาย", label_en: "Sales order" },
  { key: "iv", label: "ใบขาย", label_en: "Invoice" },
];
const MANY_DOCS: ChoiceOption[] = [...DOCS, { key: "dn", label: "ใบส่งของ", label_en: "Delivery note" }, { key: "bn", label: "ใบวางบิล", label_en: "Billing note" }, { key: "as", label: "เคสหลังขาย", label_en: "After-sales" }, { key: "cn", label: "ใบลดหนี้", label_en: "Credit note" }];
const KINDS: ChoiceOption[] = [
  { key: "create", label: "สร้างใหม่", label_en: "Created", icon: "i:plus" },
  { key: "update", label: "มีการแก้ไข", label_en: "Edited", icon: "i:pencil" },
  { key: "status", label: "เปลี่ยนสถานะ", label_en: "Status changed", icon: "i:arrows-exchange" },
  { key: "delete", label: "ลบ/ยกเลิก", label_en: "Deleted", icon: "i:trash" },
  { key: "overdue", label: "เกินกำหนด", label_en: "Overdue", icon: "i:clock" },
];
const CHANNELS: ChoiceOption[] = [
  { key: "app", label: "ในระบบ", label_en: "In-app", icon: "i:bell", color: "#f59e0b" },
  { key: "line", label: "LINE", icon: "i:brand-line", color: "#06c755" },
  { key: "email", label: "อีเมล", label_en: "Email", icon: "i:mail", color: "#2563eb" },
  { key: "discord", label: "Discord", icon: "i:messages", color: "#5865f2" },
  { key: "tv", label: "ทีวี", label_en: "TV", icon: "i:device-tv", color: "#334155", disabled: true, title: "ตัวอย่างตัวเลือกที่ไม่มีสิทธิ์" },
];
const ROLES: ChoiceOption[] = [{ key: "admin", label: "แอดมิน", label_en: "Admin" }, { key: "staff", label: "พนักงาน", label_en: "Staff" }, { key: "head", label: "หัวหน้า", label_en: "Head" }];
const TEAM: ChoiceOption[] = ["บัญชี", "การเงิน", "ขายหน้าร้าน", "ขายออนไลน์", "ออกแบบ", "ตัดเย็บ", "ปัก", "แพ็ก", "คลัง", "จัดซื้อ", "QC", "ไอที"].map((x, i) => ({ key: `d${i}`, label: x }));

export default function ChoicePreviewPage() {
  const t = useT();
  const [dept, setDept] = useState("sales");
  const [doc, setDoc] = useState("qt");
  const [doc2, setDoc2] = useState("dn");
  const [kind, setKind] = useState("create");
  const [chs, setChs] = useState<string[]>(["app", "line"]);
  const [roles, setRoles] = useState<string[]>(["staff"]);
  const [team, setTeam] = useState<string[]>(["d0", "d4"]);
  const card = (use: ChoiceUse, el: React.ReactNode) => (
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
      <div className="text-[11px] text-slate-400">use=&quot;{use}&quot; · {t(CHOICE_USES[use].th, CHOICE_USES[use].en)} → <b className="text-slate-600">{t(CHOICE_USES[use].look_th, CHOICE_USES[use].look_en)}</b></div>
      {el}
    </section>
  );
  return (
    <PlaygroundShell>
      <div className="px-4 sm:px-8 py-6 space-y-4 max-w-3xl">
        <div>
          <h1 className="text-xl font-semibold text-slate-800">{t("ตัวเลือก 6 แบบตามหน้าที่ (Choice)", "Choice — 6 looks by job")}</h1>
          <p className="text-sm text-slate-500 mt-1">{t("ส่ง \"หน้าที่\" มา ระบบเลือกหน้าตาเอง · เกิน 6 ตัว (มือถือเกิน 4) ยุบเป็นดรอปดาวน์ค้นได้ · ลองย่อจอดู", "Pass the job; the look follows · more than 6 (4 on phones) collapses into a searchable dropdown · try narrowing the window")}</p>
        </div>
        {card("section", <Choice use="section" label={t("แผนก", "Department")} options={DEPTS} value={dept} onChange={setDept} />)}
        {card("one", <Choice use="one" label={t("เอกสาร", "Document")} options={DOCS} value={doc} onChange={setDoc} />)}
        {card("one", <Choice use="one" label={t("เอกสาร (7 ตัว → ยุบเอง)", "Document (7 → collapses)")} options={MANY_DOCS} value={doc2} onChange={setDoc2} />)}
        {card("action", <Choice use="action" label={t("เหตุการณ์", "Event")} options={KINDS} value={kind} onChange={setKind} collapseAt={false} />)}
        {card("switches", <Choice use="switches" label={t("ช่องทาง", "Channels")} options={CHANNELS} values={chs} onChange={setChs} />)}
        {card("few", <Choice use="few" label={t("ตำแหน่ง", "Role")} note={t("ไม่เลือก = ทุกตำแหน่ง", "none = every role")} options={ROLES} values={roles} onChange={setRoles} />)}
        {card("many", <Choice use="many" label={t("แผนก (ผู้รับ)", "Departments (recipients)")} options={TEAM} values={team} onChange={setTeam} />)}
      </div>
    </PlaygroundShell>
  );
}
