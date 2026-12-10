"use client";

// 🧩 ชิ้นสำเร็จรูปในลิ้นชัก (ของกลาง · อยู่ในชุด "modal" ของทะเบียน) — สเปกช่องทางขาย หัวข้อ 0 · เจ้าของเลือกข้อ 2 (2026-12-05)
//   DrawerSection = การ์ดมุมโค้ง แบ่งเนื้อหาเป็นก้อน ห่างกัน 12px (ชื่อหัวข้อเล็ก + ปุ่มขวา)
//   DrawerRow     = แถว "ป้ายชื่อ ··· ตัวเลข" ตัวเลขชิดขวา ความกว้างหลักเท่ากัน (tabular) ไม่ชนขอบ
//   ตารางเล็กในลิ้นชัก → ใช้ MiniTable (components/mini-table) กำหนด width ทุกคอลัมน์ ห้ามเขียน <table> เอง
//     เลขออเดอร์ยาว: width ≥ "10.5rem" + font-mono · ช่องทาง: PlatformIcon กว้างคงที่ · ลิ้นชักแคบ = MiniTable เลื่อนแนวนอนเอง
// ใช้:
//   <Drawer ...>
//     <DrawerSection title="สรุป"><DrawerRow label="ยอดขาย" value={baht(935)} /></DrawerSection>
//   </Drawer>

import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { ScrollTabs } from "@/components/scroll-tabs";
import { tr } from "@/lib/lang";

export function DrawerSection({ title, right, children, className = "", tone = "plain" }: {
  title?: ReactNode;
  /** ปุ่ม/ป้ายด้านขวาของหัวการ์ด */
  right?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** plain = ขาว · muted = เทาอ่อน (ข้อมูลรอง) · warn = เหลือง (มีเรื่องต้องดู) */
  tone?: "plain" | "muted" | "warn";
}) {
  const bg = tone === "muted" ? "bg-slate-50 border-slate-200" : tone === "warn" ? "bg-amber-50 border-amber-200" : "bg-white border-slate-200";
  return (
    <section className={`mb-3 rounded-xl border px-4 py-3 last:mb-0 ${bg} ${className}`}>
      {(title || right) && (
        <div className="mb-2 flex items-center gap-2">
          {title && <h3 className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-500">{title}</h3>}
          {right && <div className="flex shrink-0 items-center gap-1.5">{right}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function DrawerRow({ label, value, hint, strong, tone }: {
  label: ReactNode;
  value: ReactNode;
  /** ข้อความเล็กใต้ป้ายชื่อ */
  hint?: ReactNode;
  /** ตัวหนา (เช่น แถวรวม) */
  strong?: boolean;
  /** สีตัวเลข: bad = แดง (หัก/ขาดทุน) · good = เขียว (กำไร) */
  tone?: "bad" | "good";
}) {
  const color = tone === "bad" ? "text-rose-600" : tone === "good" ? "text-emerald-700" : "text-slate-800";
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1 text-sm ${strong ? "border-t border-slate-100 pt-2 font-semibold" : ""}`}>
      <div className="min-w-0 text-slate-600">
        <div className="truncate">{label}</div>
        {hint && <div className="text-[11px] text-slate-400">{hint}</div>}
      </div>
      <div className={`shrink-0 text-right tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// 🧩 กรอบ drawer สำเร็จรูป (สเปกการเงิน ข้อ 0.1 + 9.1 · เจ้าของเลือก 2026-12-08)
//   ใช้กับ drawer ที่ "ไม่ได้ดึงจากตารางหลัก" (เจ้าหนี้ในกระแสเงินสด · หนี้ · ฯลฯ) ให้หน้าตาเดียวกับ drawer หน้าข้อมูลหลัก
//   <Drawer title subtitle badges tabs activeTab onTabChange expandWidths={[540,860]}
//           footer={<DrawerFooterBar nav={...} onDuplicate onDelete onClose onEdit />}>
//     {tab === "related" ? <DrawerRelated360 (import จาก "@/components/modal/drawer-related-360") groups={...} storageKey="cashflow-creditor" /> : ...}
//   </Drawer>
// ─────────────────────────────────────────────────────────────────────────────

/** แท็บของ drawer — count = ป้ายตัวเลขท้ายชื่อ (null/undefined = ไม่โชว์) */
export type DrawerTabDef = { key: string; label: string; count?: number | string | null; icon?: string | null; hidden?: boolean };

/** แถวแท็บใต้หัว drawer (เลื่อนแนวนอนได้ · มือถือปัดได้ด้วย ScrollTabs กลาง) */
export function DrawerTabs({ tabs, active, onChange, fill }: { tabs: DrawerTabDef[]; active: string; onChange: (key: string) => void;
  /** แท็บกว้างเท่ากัน ไอคอนบนชื่อ ไม่เลื่อน (ScrollTabs fill) — แท็บน้อย */
  fill?: boolean }) {
  const items = tabs.filter((t) => !t.hidden).map((t) => ({ key: t.key, label: t.label, icon: t.icon ?? null, count: t.count ?? null }));
  if (items.length === 0) return null;
  return <ScrollTabs items={items} activeKey={active} onChange={onChange} fill={fill} ariaLabel={tr("แท็บข้อมูล", "Record tabs")} />;
}

const BTN = "inline-flex items-center gap-1.5 rounded-lg border text-sm disabled:opacity-40";
const BTN_PC = `${BTN} h-9 px-3`;
const BTN_PHONE = `${BTN} h-11 w-11 justify-center`;

/**
 * แถบล่างมาตรฐาน: ◀ ก่อนหน้า / ถัดไป ▶ (3/20) · ทำสำเนา · ลบ · ปิด · แก้ไข (ปุ่มส้ม)
 * ไม่ส่ง handler ตัวไหน = ไม่มีปุ่มนั้น · มือถือ: ลูกศรสี่เหลี่ยม 44px + ทำสำเนา/ลบ อยู่ในปุ่ม ⋯ + ไม่มีปุ่มปิด (ใช้ ✕ ที่หัว) + แก้ไขกว้างเต็ม
 * ลบ = ให้หน้าที่เรียกเปิด ConfirmDialog เอง (ลบแบบเก็บไว้ก่อน + audit log)
 */
/** ปุ่มเพิ่มเติมของหน้า — คอม = ปุ่มก่อน "ทำสำเนา" · มือถือ = อยู่ในเมนู ⋯ (แถบล่างไม่ล้นหลายแถว) */
export type DrawerMoreAction = { key: string; label: ReactNode; icon?: string; danger?: boolean; onClick: () => void };

export function DrawerFooterBar({
  nav, onDuplicate, onDelete, onClose, onEdit, editLabel, deleteLabel, extra, moreActions, editVariant = "primary",
}: {
  /** index เริ่ม 0 · total = จำนวนในรายการที่เห็นอยู่ */
  nav?: { index: number; total: number; onPrev: () => void; onNext: () => void };
  onDuplicate?: () => void;
  onDelete?: () => void;
  onClose?: () => void;
  onEdit?: () => void;
  editLabel?: string;
  deleteLabel?: string;
  /** ปุ่มเพิ่มเติมของหน้า (วางก่อนปุ่มทำสำเนา · โชว์ทั้งคอมและมือถือ) */
  extra?: ReactNode;
  /** ปุ่มเพิ่มเติมแบบรายการ — คอมเป็นปุ่ม · มือถือย้ายเข้าเมนู ⋯ */
  moreActions?: DrawerMoreAction[];
  /** secondary = ปุ่มแก้ไขขอบเทา (ใช้เมื่อมีปุ่มบันทึกของแท็บเป็นปุ่มหลักแทน) */
  editVariant?: "primary" | "secondary";
}) {
  const more = moreActions ?? [];
  const hasMore = !!onDuplicate || !!onDelete || more.length > 0;
  return (
    <>
      {nav && nav.total > 0 && (
        <div className="mr-auto flex items-center gap-1">
          <button type="button" onClick={nav.onPrev} disabled={nav.index <= 0} aria-label={tr("รายการก่อนหน้า", "Previous record")}
            className={`${BTN_PHONE} border-slate-200 text-slate-600 hover:bg-slate-50 sm:hidden`}><Icon name="chevron-right" size={18} className="rotate-180" /></button>
          <button type="button" onClick={nav.onNext} disabled={nav.index >= nav.total - 1} aria-label={tr("รายการถัดไป", "Next record")}
            className={`${BTN_PHONE} border-slate-200 text-slate-600 hover:bg-slate-50 sm:hidden`}><Icon name="chevron-right" size={18} /></button>
          <button type="button" onClick={nav.onPrev} disabled={nav.index <= 0} title={tr("รายการก่อนหน้า", "Previous record")}
            className={`${BTN_PC} border-slate-200 text-slate-600 hover:bg-slate-50 max-sm:hidden`}><Icon name="chevron-right" size={16} className="rotate-180" />{tr("ก่อนหน้า", "Previous")}</button>
          <button type="button" onClick={nav.onNext} disabled={nav.index >= nav.total - 1} title={tr("รายการถัดไป", "Next record")}
            className={`${BTN_PC} border-slate-200 text-slate-600 hover:bg-slate-50 max-sm:hidden`}>{tr("ถัดไป", "Next")}<Icon name="chevron-right" size={16} /></button>
          {nav.index >= 0 && <span className="ml-1 text-xs tabular-nums text-slate-400 max-sm:hidden">{nav.index + 1}/{nav.total}</span>}
        </div>
      )}
      {extra}
      {hasMore && (
        <span className="sm:hidden">
          <Popover align="left" panelClassName="w-52 p-1"
            trigger={(toggle, open) => (
              <button type="button" onClick={toggle} aria-label={tr("คำสั่งเพิ่มเติม", "More actions")}
                className={`${BTN_PHONE} border-slate-200 text-slate-600 ${open ? "bg-slate-100" : "hover:bg-slate-50"}`}><Icon name="dots-vertical" size={18} /></button>
            )}>
            {(close) => (
              <div className="text-sm">
                {more.map((a) => (
                  <button key={a.key} type="button" onClick={() => { close(); a.onClick(); }}
                    className={`flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left ${a.danger ? "text-rose-600 hover:bg-rose-50" : "text-slate-700 hover:bg-slate-50"}`}>
                    {a.icon && <Icon name={a.icon} size={16} />}{a.label}
                  </button>
                ))}
                {onDuplicate && <button type="button" onClick={() => { close(); onDuplicate(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-slate-700 hover:bg-slate-50"><Icon name="copy" size={16} />{tr("ทำสำเนา", "Duplicate")}</button>}
                {onDelete && <button type="button" onClick={() => { close(); onDelete(); }} className="flex w-full items-center gap-2 rounded-md px-3 py-2.5 text-left text-rose-600 hover:bg-rose-50"><Icon name="trash" size={16} />{deleteLabel ?? tr("ลบ (กู้คืนได้)", "Delete (restorable)")}</button>}
              </div>
            )}
          </Popover>
        </span>
      )}
      {more.map((a) => (
        <button key={a.key} type="button" onClick={a.onClick}
          className={`${BTN_PC} max-sm:hidden ${a.danger ? "border-rose-300 text-rose-600 hover:bg-rose-50" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
          {a.icon && <Icon name={a.icon} size={16} />}{a.label}
        </button>
      ))}
      {onDuplicate && (
        <button type="button" onClick={onDuplicate} title={tr("สร้างรายการใหม่จากรายการนี้", "Create a new record from this one")}
          className={`${BTN_PC} border-slate-200 text-slate-700 hover:bg-slate-50 max-sm:hidden`}><Icon name="copy" size={16} />{tr("ทำสำเนา", "Duplicate")}</button>
      )}
      {onDelete && (
        <button type="button" onClick={onDelete} title={tr("ลบ (เก็บในถังขยะ · กู้คืนได้)", "Delete (goes to trash · restorable)")}
          className={`${BTN_PC} border-rose-300 text-rose-600 hover:bg-rose-50 max-sm:hidden`}><Icon name="trash" size={16} />{deleteLabel ?? tr("ลบ", "Delete")}</button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} className={`${BTN_PC} border-slate-200 px-4 text-slate-700 hover:bg-slate-50 max-sm:hidden`}>{tr("ปิด", "Close")}</button>
      )}
      {onEdit && (
        <button type="button" onClick={onEdit}
          className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-sm max-sm:h-11 max-sm:flex-1 ${editVariant === "secondary"
            ? "border border-slate-200 text-slate-700 hover:bg-slate-50"
            : "bg-[#E8590C] text-white hover:bg-[#C2410C]"}`}>
          <Icon name="pencil" size={16} />{editLabel ?? tr("แก้ไข", "Edit")}
        </button>
      )}
    </>
  );
}
