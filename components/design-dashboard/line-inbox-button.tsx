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

/** จำนวนร่างที่รอเปิดใบงาน + ตั้งกลุ่มไลน์แล้วหรือยัง (โหลดเบา ๆ สำหรับป้ายบนปุ่ม) */
export function useLineInboxCount(reloadKey: number): { pending: number; groupReady: boolean } {
  const [state, setState] = useState({ pending: 0, groupReady: true });
  useEffect(() => {
    let alive = true;
    apiFetch(`${LINE_INBOX_API}?count=1`).then((r) => r.json()).then((j) => {
      if (alive && !j?.error) setState({ pending: Number(j.pending) || 0, groupReady: !!j.group_ready });
    }).catch(() => { /* ป้ายไม่ขึ้นก็ใช้บอร์ดได้ */ });
    return () => { alive = false; };
  }, [reloadKey]);
  return state;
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
