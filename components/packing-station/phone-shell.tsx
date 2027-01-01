"use client";

/**
 * 📱 โครงหน้าแพ็คบนมือถือจอเล็ก (< 640px) — เจ้าของเลือกแบบ A "จอเดียวจบ" + ข้อเสนอ 1-4 · 2027-01-01 (docs/packing-station.md §15)
 *   PhoneHead     = หัวแถวเดียว: ชื่อ (ปุ่ม ⋮ เฉพาะตอนไม่มีแถบล่าง = โหมดจับคู่คอม)
 *   PhoneTabBar   = แถบล่าง แพ็ค | คิว | แพ็คแล้ว | เมนู (แทนเมนูล่างของแอปเฉพาะหน้านี้ · ของกลาง usePhoneBottomBarOverride)
 *   PhoneMenuSheet= แผ่นเมนู (ของกลาง BottomSheet) — ปิดแผ่นให้เสร็จก่อนค่อยทำคำสั่ง (แผ่นถอยประวัติ 1 ก้าวตอนปิด ถ้าเปิดแผ่นใหม่ทันทีจะโดนปิดตาม)
 *   useHideAppHead= ตอนกำลังแพ็ค ซ่อนหัวแอป (html[data-pk-focus] ใน globals.css)
 */
import { useEffect, type ReactNode } from "react";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { usePhoneBottomBarOverride } from "@/components/playground-shell";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";

export type PhoneMenuItem = { key: string; icon: string; label: string; hint?: ReactNode; onSelect?: () => void; href?: string; danger?: boolean; disabled?: boolean };

const ICON_BTN = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 active:bg-slate-100";

export function PhoneMenuSheet({ open, onClose, title, items, top }: { open: boolean; onClose: () => void; title: string; items: PhoneMenuItem[]; top?: ReactNode }) {
  const run = (fn?: () => void) => {
    onClose();
    if (!fn) return;
    let done = false;
    const go = () => { if (done) return; done = true; window.removeEventListener("popstate", go); window.setTimeout(fn, 0); };
    window.addEventListener("popstate", go);
    window.setTimeout(go, 400);
  };
  const row = (danger?: boolean) => `flex min-h-[48px] w-full items-center gap-3 rounded-lg px-2 text-left text-[15px] active:bg-slate-100 disabled:opacity-40 ${danger ? "text-red-700" : "text-slate-800"}`;
  const body = (i: PhoneMenuItem) => <><Icon value={i.icon} className="shrink-0 text-xl" /><span className="min-w-0 flex-1">{i.label}</span>{i.hint != null && <span className="shrink-0 text-sm text-slate-500">{i.hint}</span>}</>;
  return (
    <BottomSheet open={open} onClose={onClose} title={title} backKey="pack-menu">
      {top && <div className="mb-2 flex flex-wrap items-center gap-2">{top}</div>}
      {items.map((i) => i.href
        ? <a key={i.key} href={i.href} target="_blank" rel="noreferrer" onClick={onClose} className={row(i.danger)}>{body(i)}</a>
        : <button key={i.key} type="button" disabled={i.disabled} onClick={() => run(i.onSelect)} className={row(i.danger)}>{body(i)}</button>)}
    </BottomSheet>
  );
}

export function PhoneHead({ title, onBack, onMenu }: { title: string; onBack?: () => void; onMenu?: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2">
      {onBack && <button type="button" onClick={onBack} aria-label={t("กลับสถานีแพ็ค", "Back to packing station")} className={ICON_BTN}><Icon value="i:arrow-left" /></button>}
      <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-slate-900">{title}</h1>
      {onMenu && <button type="button" onClick={onMenu} aria-haspopup="dialog" aria-label={t("เมนูเพิ่มเติม", "More")} className={ICON_BTN}><Icon value="i:dots-vertical" /></button>}
    </div>
  );
}

export function PhoneTabBar({ value, packing, packed, onPick, onMenu }: { value: "pack" | "queue" | "done" | null; packing: boolean; packed: string; onPick: (k: "pack" | "queue" | "done") => void; onMenu: () => void }) {
  const t = useT();
  usePhoneBottomBarOverride();   // ซ่อนเมนูล่างของ ERP · ปุ่ม "เมนู" = เมนูของแพ็คกิ้งเท่านั้น (เจ้าของสั่ง 2027-01-01) · เมนู ERP ทั้งชุดยังอยู่ที่ ☰ บนหัวแอป
  const cls = (on: boolean) => `relative flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-xs ${on ? "font-semibold text-sky-700" : "text-slate-600"}`;
  const tabs: ["pack" | "queue" | "done", string, string][] = [
    ["pack", "i:scan", packing ? t("กำลังแพ็ค", "Packing") : t("แพ็ค", "Pack")], ["queue", "i:list-check", t("คิว", "Queue")], ["done", "i:circle-check", packed],
  ];
  return (
    <nav aria-label={t("แท็บหน้าแพ็ค", "Packing tabs")} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white sm:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      {tabs.map(([k, icon, label]) => (
        <button key={k} type="button" aria-current={value === k ? "page" : undefined} onClick={() => onPick(k)} className={cls(value === k)}>
          <Icon value={icon} className="text-xl" />{label}
          {k === "pack" && packing && <span aria-hidden className="absolute right-[calc(50%-18px)] top-1.5 h-2.5 w-2.5 rounded-full bg-red-500" />}
        </button>
      ))}
      <button type="button" onClick={onMenu} aria-haspopup="dialog" className={cls(value === null)}><Icon value="i:menu-2" className="text-xl" />{t("เมนู", "Menu")}</button>
    </nav>
  );
}

export function useHideAppHead(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.setAttribute("data-pk-focus", "");
    return () => root.removeAttribute("data-pk-focus");
  }, [on]);
}
