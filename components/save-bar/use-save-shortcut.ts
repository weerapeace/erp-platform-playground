"use client";
// useSaveShortcut — ให้ Ctrl+S (⌘S) กดบันทึกฟอร์มนี้ได้ (ของกลาง · แกน = lib/save-shortcut)
//   useSaveShortcut(() => save(), { enabled: dirty && !saving });
// ซ้อนหลายฟอร์ม → ตัวที่เปิดล่าสุด (บนสุด) ได้บันทึก · enabled=false = ข้ามไปหาตัวล่าง ๆ
// ctrlEnter: true = กด Ctrl+Enter (⌘Enter) บันทึกได้ด้วย (opt-in · เฉพาะชั้นป๊อปบนสุด)
import { useEffect, useRef } from "react";
import { ensureSaveShortcutListener, registerSaveHandler } from "@/lib/save-shortcut";

export function useSaveShortcut(onSave: (() => void | Promise<void>) | null | undefined, opts?: { enabled?: boolean; active?: boolean; ctrlEnter?: boolean }) {
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const enabledRef = useRef(opts?.enabled ?? true);
  enabledRef.current = opts?.enabled ?? true;
  const active = (opts?.active ?? true) && !!onSave;
  const ctrlEnter = !!opts?.ctrlEnter;
  useEffect(() => {
    if (!active) return;
    ensureSaveShortcutListener();
    return registerSaveHandler(() => { void saveRef.current?.(); }, () => enabledRef.current && !!saveRef.current, undefined, { ctrlEnter });
  }, [active, ctrlEnter]);
}
