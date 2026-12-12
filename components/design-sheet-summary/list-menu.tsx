"use client";

// ============================================================
// 📋 รายการ "สรุปงานที่บันทึกไว้" (ของกลาง · ตัวเล็ก ไม่โหลดป๊อปใหญ่) — ใช้ในดรอปดาวน์ปุ่มสรุปงานบนบอร์ด
// ▤ ดูทั้งหมด (2026-12-12) → ป๊อป SummaryBrowser · คีย์ลัดตอนเมนูเปิด: N สรุปใหม่ · A ดูทั้งหมด (แป้นไทยใช้ได้)
// ============================================================

import { useEffect, useState } from "react";
import { shortcutKey } from "@/lib/shortcut-key";
import { Kbd } from "./kbd";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { useT } from "@/components/i18n";
import { AUDIENCE_LABEL, type SummaryListItem } from "@/lib/design-sheet-summary";

const fmt = (iso: string) => new Date(iso).toLocaleDateString(tr("th-TH", "en-US"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });

export function SummaryListMenu({ onNew, onOpen, onViewAll, reloadKey = 0 }: {
  /** ▤ ดูทั้งหมด (ป๊อปรวมสรุปทุกอัน + พิมพ์) */
  onViewAll?: () => void;
  /** กด "＋ สรุปใหม่" (เข้าโหมดติ๊กเลือกใบงาน) */
  onNew: () => void;
  onOpen: (id: string) => void;
  /** เปลี่ยนค่า = โหลดรายการใหม่ (เช่น หลังบันทึก/ลบ) */
  reloadKey?: number;
}) {
  const t = useT();
  // ทางลัด "ส่งอีเมลรายงานอัตโนมัติ" ย้ายไป ⚙️ ตั้งค่าแอป → 🔔 รายงานและแจ้งเตือนอัตโนมัติ แล้ว (เจ้าของสั่ง 2026-10-23)
  const [list, setList] = useState<SummaryListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setError(null);
    apiFetch("/api/design-sheet-summaries").then((r) => r.json())
      .then((j) => { if (!alive) return; if (j.error) setError(j.error); else setList(j.data as SummaryListItem[]); })
      .catch(() => { if (alive) setError(tr("โหลดสรุปที่บันทึกไว้ไม่สำเร็จ", "Couldn't load saved summaries")); });
    return () => { alive = false; };
  }, [reloadKey]);
  // ⌨ N = สรุปใหม่ · A = ดูทั้งหมด (เฉพาะตอนเมนูนี้เปิด · ไม่ทำงานตอนพิมพ์ในช่อง)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const k = shortcutKey(e);
      if (k === "n") { e.preventDefault(); onNew(); }
      else if (k === "a" && onViewAll) { e.preventDefault(); onViewAll(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNew, onViewAll]);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-1.5 shadow-2xl">
      <button type="button" onClick={onNew}
        className="flex w-full items-center gap-2 rounded-md bg-slate-900 px-3 py-2 text-left text-sm font-medium text-white hover:bg-slate-800">
        ＋ {t("สรุปใหม่", "New summary")} <span className="min-w-0 flex-1 truncate text-xs font-normal opacity-70">— {t("ติ๊กเลือกใบงานที่ยังไม่ปิดบนบอร์ด", "pick open sheets on the board")}</span>
        <Kbd k="N" className="border-white/40" />
      </button>
      {onViewAll && (
        <button type="button" onClick={onViewAll}
          className="mt-1 flex w-full items-center gap-2 rounded-md border border-blue-200 px-3 py-1.5 text-left text-sm text-blue-800 hover:bg-blue-50">
          ▤ {t("ดูทั้งหมด", "View all")}{list ? ` (${list.length})` : ""} <span className="min-w-0 flex-1 truncate text-xs text-blue-600/70">— {t("ค้นหา · พิมพ์ · ทำสำเนา · ลบ", "search · print · duplicate · delete")}</span>
          <Kbd k="A" />
        </button>
      )}
      <div className="px-2 pb-1 pt-2 text-[11px] font-medium text-slate-500">{t("สรุปที่บันทึกไว้", "Saved summaries")}</div>
      <div className="max-h-72 overflow-auto">
        {error ? (
          <div className="px-2 py-3 text-center text-xs text-rose-600">⚠ {error}</div>
        ) : list === null ? (
          <div className="space-y-1 p-1">{[0, 1].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-slate-100" />)}</div>
        ) : list.length === 0 ? (
          <div className="px-2 py-3 text-center text-xs text-slate-400">{t("ยังไม่มีสรุปที่บันทึกไว้", "No saved summaries yet")}</div>
        ) : list.map((s) => (
          <button key={s.id} type="button" onClick={() => onOpen(s.id)}
            className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-slate-50">
            <span className="mt-0.5 text-sm">{s.audience === "customer" ? "👤" : "🏠"}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-slate-800">{s.title}</span>
              <span className="block truncate text-[11px] text-slate-400">{AUDIENCE_LABEL[s.audience]} · {s.item_count} {t("ใบงาน", "sheets")} · {fmt(s.updated_at)}{s.created_by_name ? ` · ${s.created_by_name}` : ""}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
