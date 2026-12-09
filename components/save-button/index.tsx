"use client";
/**
 * 💾 SaveButton — ปุ่ม "บันทึก" กลาง (เจ้าของสั่ง 2026-11-30 "ctrl+s ทำให้เป็นของกลางเลย")
 * --------------------------------------------------------------------------
 * ปุ่มเดียวใช้ทุกหน้า/ทุกป๊อป ได้ครบในตัว:
 *   · Ctrl+S (Mac ⌘S) = กดปุ่มนี้ (แป้นไทยได้) — ป๊อปซ้อนกัน ตัวบนสุดได้บันทึก
 *   · กำลังบันทึก → ขึ้น "กำลังบันทึก…" + กดซ้ำไม่ได้ (กันบันทึกซ้ำ) — onSave คืน Promise ปุ่มรู้เองว่าเสร็จเมื่อไหร่
 *   · disabled (เช่น ยังไม่ได้แก้อะไร) → กด Ctrl+S แล้วขึ้น "ยังไม่มีอะไรให้บันทึก" มุมจอ
 *
 * ใช้:
 *   <SaveButton onSave={save} disabled={!dirty} />
 *   <SaveButton onSave={save} saving={saving} label="บันทึกและปิด" variant="subtle" size="sm" />
 *   <SaveButton type="submit" />                       // ในฟอร์ม <form onSubmit> — Ctrl+S = ส่งฟอร์ม
 *   <SaveButton onSave={save} ctrlEnter showKeys />    // + Ctrl+Enter ก็บันทึกได้ (opt-in) · showKeys = ป้ายคีย์ลัดบนปุ่ม
 * ห้ามใช้: ฟอร์มที่ใช้ ERPForm / SaveBar / SaveAllBar / FooterSaveButton อยู่แล้ว (มีปุ่ม + Ctrl+S ในตัว)
 *          · ปุ่มที่ทำอย่างอื่นนอกจากบันทึก (ส่งอนุมัติ / ยืนยันลบ) — ไม่ควรโดน Ctrl+S
 * แกน Ctrl+S: lib/save-shortcut · คู่มือ: docs/save-shortcut.md
 */
import { useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useSaveShortcut } from "@/components/save-bar/use-save-shortcut";
import { saveShortcutLabels } from "@/lib/save-shortcut";

const VARIANT = {
  primary: "bg-indigo-600 text-white hover:bg-indigo-700 border border-indigo-600",
  subtle: "bg-white text-slate-700 hover:bg-slate-50 border border-slate-200",
} as const;
const SIZE = { sm: "h-8 px-3 text-xs gap-1", md: "h-9 px-4 text-sm gap-1.5", lg: "h-11 px-5 text-base gap-2" } as const;

export type SaveButtonProps = {
  /** กดบันทึก · คืน Promise = ปุ่มขึ้น "กำลังบันทึก…" จนเสร็จ (ไม่ต้องส่ง saving เอง) · ไม่ส่ง + type="submit" = ส่งฟอร์ม */
  onSave?: () => void | Promise<unknown>;
  /** หน้าคุมสถานะกำลังบันทึกเอง (ถ้ามี) */
  saving?: boolean;
  /** กดไม่ได้ เช่น ยังไม่ได้แก้อะไร / ข้อมูลไม่ครบ */
  disabled?: boolean;
  /** ชื่อปุ่ม (ค่าเริ่มต้น "บันทึก") */
  label?: ReactNode;
  savingLabel?: ReactNode;
  variant?: keyof typeof VARIANT;
  size?: keyof typeof SIZE;
  /** เต็มความกว้าง (เช่น ท้ายป๊อปบนมือถือ) */
  block?: boolean;
  type?: "button" | "submit";
  /** ปิด Ctrl+S ของปุ่มนี้ (เช่น หน้าที่มีปุ่มบันทึกหลายปุ่ม — ให้ตัวหลักตัวเดียวรับ Ctrl+S) */
  shortcut?: boolean;
  /** Ctrl+Enter (⌘Enter) บันทึกได้ด้วย — opt-in เช่น หน้าที่พิมพ์/สแกนต่อเนื่อง (ป๊อปที่ไม่ได้เปิดใช้ทับอยู่ = ไม่ทำงาน) */
  ctrlEnter?: boolean;
  /** โชว์ป้ายคีย์ลัดบนปุ่ม (Ctrl+S · Ctrl+Enter ถ้าเปิด) */
  showKeys?: boolean;
  /** ซ่อนไอคอนแผ่นดิสก์ */
  noIcon?: boolean;
  className?: string;
  title?: string;
};

export function SaveButton({
  onSave, saving, disabled = false, label, savingLabel, variant = "primary", size = "md",
  block = false, type = "button", shortcut = true, noIcon = false, className = "", title, ctrlEnter = false, showKeys = false,
}: SaveButtonProps) {
  const t = useT();
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);   // กันกดรัว ๆ ก่อน state ทัน
  const btnRef = useRef<HTMLButtonElement>(null);
  const busy = !!saving || running;

  const run = async () => {
    if (runningRef.current || busy || disabled) return;
    if (!onSave) { btnRef.current?.form?.requestSubmit(); return; }   // type="submit" ไม่มี onSave → ส่งฟอร์ม (validation เดิมทำงาน)
    const r = onSave();
    if (r && typeof (r as Promise<unknown>).then === "function") {
      runningRef.current = true;
      setRunning(true);
      try { await r; } catch { /* หน้าที่เรียกแจ้งผิดพลาดเอง */ } finally { runningRef.current = false; setRunning(false); }
    }
  };

  useSaveShortcut(run, { enabled: !busy && !disabled, active: shortcut, ctrlEnter });
  const keys = showKeys && shortcut ? saveShortcutLabels(ctrlEnter) : [];

  return (
    <button
      ref={btnRef}
      type={type}
      data-no-save-shortcut=""
      onClick={(e) => { if (type === "submit" && !onSave) return; e.preventDefault(); void run(); }}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      title={title}
      className={`inline-flex items-center justify-center rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT[variant]} ${SIZE[size]} ${block ? "w-full" : ""} ${className}`}
    >
      {!noIcon && <Icon name={busy ? "refresh" : "save"} className={busy ? "animate-spin" : ""} />}
      {busy ? (savingLabel ?? t("กำลังบันทึก…", "Saving…")) : (label ?? t("บันทึก", "Save"))}
      {!busy && keys.length > 0 && (
        <span className="ml-1 hidden items-center gap-1 sm:inline-flex" aria-hidden>
          {keys.map((k) => <kbd key={k} className="rounded border border-current/30 bg-white/15 px-1 font-sans text-[10px] font-normal leading-4 opacity-80">{k}</kbd>)}
        </span>
      )}
    </button>
  );
}

export default SaveButton;
