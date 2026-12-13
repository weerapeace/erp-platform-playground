"use client";

/**
 * ปุ่ม "จากไลน์ (n)" + ตัวนับร่างที่รอเปิดใบงาน ของ Design Dashboard — ไฟล์เบา แยกจากลิ้นชัก (./line-inbox)
 * ลิ้นชัก/ตั้งค่ากลุ่มไลน์หนัก (คอนโซลไลน์ · กล่องอัปไดรฟ์ · ไอคอนชนิดไฟล์) → หน้าแม่โหลดตอนกดเปิดเท่านั้น (วัดแล้ว 2026-12-13)
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";

export const LINE_INBOX_API = "/api/design-sheets/line-inbox";

/** จำนวนร่างที่รอเปิดใบงาน + ตั้งกลุ่มไลน์แล้วหรือยัง + เวลางานใหม่สุด (โหลดเบา ๆ สำหรับป้ายบนปุ่ม + ป๊อปเตือน) */
export function useLineInboxCount(reloadKey: number): { pending: number; groupReady: boolean; latest: string | null; loaded: boolean } {
  const [state, setState] = useState<{ pending: number; groupReady: boolean; latest: string | null; loaded: boolean }>({ pending: 0, groupReady: true, latest: null, loaded: false });
  useEffect(() => {
    let alive = true;
    apiFetch(`${LINE_INBOX_API}?count=1`).then((r) => r.json()).then((j) => {
      if (alive && !j?.error) setState({ pending: Number(j.pending) || 0, groupReady: !!j.group_ready, latest: j.latest ? String(j.latest) : null, loaded: true });
    }).catch(() => { /* ป้ายไม่ขึ้นก็ใช้บอร์ดได้ */ });
    return () => { alive = false; };
  }, [reloadKey]);
  return state;
}

// ── ป๊อปเตือน "มีงานจากไลน์รอเปิดใบงาน" (เจ้าของเลือก 2026-12-13) ──
// เด้งทุกครั้งที่เปิดหน้า · กด "ไม่ต้องเตือนวันนี้" = เงียบถึงพรุ่งนี้ เว้นแต่มีงานใหม่เข้ามาหลังกด (จำในเครื่อง)
const REMIND_KEY = "design-line-inbox-remind-snooze";
type RemindSnooze = { day: string; latest: string | null };
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function readSnooze(): RemindSnooze | null {
  try { const v = JSON.parse(localStorage.getItem(REMIND_KEY) || "null"); return v && typeof v.day === "string" ? v : null; } catch { return null; }
}
/** กดไม่ต้องเตือนวันนี้ไว้ และยังไม่มีงานใหม่กว่าตอนกด = ไม่เด้ง */
export function lineReminderSnoozed(latest: string | null): boolean {
  if (typeof window === "undefined") return false;
  const s = readSnooze();
  if (!s || s.day !== todayKey()) return false;
  return !latest || (!!s.latest && latest <= s.latest);
}
/** ปิดเตือนวันนี้ → คืนค่าเดิม (ใช้ปุ่มย้อนกลับในแจ้งผล) */
export function snoozeLineReminder(latest: string | null): RemindSnooze | null {
  const prev = readSnooze();
  try { localStorage.setItem(REMIND_KEY, JSON.stringify({ day: todayKey(), latest })); } catch { /* โหมดส่วนตัว — เตือนต่อไป */ }
  return prev;
}
export function restoreLineReminder(prev: RemindSnooze | null) {
  try { if (prev) localStorage.setItem(REMIND_KEY, JSON.stringify(prev)); else localStorage.removeItem(REMIND_KEY); } catch { /* ignore */ }
}

/** ปุ่ม "จากไลน์ (n)" — วางข้างปุ่มเพิ่มงาน */
export function LineInboxButton({ count, onClick, className = "" }: { count: number; onClick: () => void; className?: string }) {
  const t = useT();
  return (
    <button type="button" data-gg-action onClick={onClick} title={t("งานที่ส่งมาจากกลุ่มไลน์ รอเปิดใบงาน", "Jobs sent from the LINE group, waiting to be opened")}
      className={`inline-flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium shadow-sm ${count > 0 ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : "border-slate-200 bg-white/85 text-slate-600 hover:bg-white"} ${className}`}>
      <Icon name="chat" />
      {t("จากไลน์", "From LINE")}
      {count > 0 && <span className="rounded-full bg-emerald-600 px-1.5 text-[11px] font-semibold leading-5 text-white">{count}</span>}
    </button>
  );
}
