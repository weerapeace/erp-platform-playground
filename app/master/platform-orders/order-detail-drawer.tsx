"use client";

// 🧾 drawer ออเดอร์ตัวกลาง (ของกลาง · ลงทะเบียน key "order-detail-drawer")
//   เจ้าของเลือก widget 2026-12-05 (สเปกช่องทางขาย ข้อ 1.2 + 3.4 · ข้อเสนอ 1-4): ใช้ตัวเดียวทั้งศูนย์ออเดอร์ · แดชบอร์ดช่องทางขาย · หน้ากำไร
//   = Drawer กลาง + OrderDetailView (ข้อมูล/สินค้า/กำไร/การชำระเงิน/ประวัติ/จัดการออเดอร์) + ปุ่มออเดอร์ก่อนหน้า/ถัดไป + ลูกศร ↑↓
//   ปิดด้วย X / กดนอก / Esc (ของ Drawer กลาง) · มือถือเต็มจอ · โหลดข้อมูลตอนเปิดเท่านั้น
// ใช้: <OrderDetailDrawer id={openId} ids={rows.map(r => r.id)} onNavigate={setOpenId} onClose={() => setOpenId(null)} />

import { useEffect } from "react";
import { Drawer } from "@/components/modal";
import { Icon } from "@/components/icon";
import { OrderDetailView } from "./order-detail-view";

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
};

export function OrderDetailDrawer({ id, ids, title, onNavigate, onClose, onChanged }: {
  id: string;
  /** ลำดับออเดอร์ในรายการที่เปิดมา (ไว้เลื่อนก่อนหน้า/ถัดไป) — ไม่ส่ง = ไม่มีปุ่มเลื่อน */
  ids?: readonly string[];
  title?: string | null;
  onNavigate?: (id: string) => void;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const idx = ids ? ids.indexOf(id) : -1;
  const prev = idx > 0 ? ids![idx - 1] : null;
  const next = idx >= 0 && idx < ids!.length - 1 ? ids![idx + 1] : null;

  useEffect(() => {
    if (!onNavigate || idx < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === "ArrowUp" && prev) { e.preventDefault(); onNavigate(prev); }
      else if (e.key === "ArrowDown" && next) { e.preventDefault(); onNavigate(next); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onNavigate, idx, prev, next]);

  const fullUrl = `/master/platform-orders/${encodeURIComponent(id)}`;
  const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-30";
  return (
    <Drawer open onClose={onClose} size="xl" storageKey="platform-order-detail" title={title || "รายละเอียดออเดอร์"}
      headerActions={() => (
        <span className="flex items-center gap-1">
          {onNavigate && idx >= 0 && (<>
            <button type="button" className={btn} disabled={!prev} onClick={() => prev && onNavigate(prev)} title="ออเดอร์ก่อนหน้า (↑)" aria-label="ออเดอร์ก่อนหน้า"><Icon value="i:chevron-up" /></button>
            <button type="button" className={btn} disabled={!next} onClick={() => next && onNavigate(next)} title="ออเดอร์ถัดไป (↓)" aria-label="ออเดอร์ถัดไป"><Icon value="i:chevron-down" /></button>
            <span className="hidden px-1 text-[11px] tabular-nums text-slate-400 sm:inline">{idx + 1}/{ids!.length}</span>
          </>)}
          <a href={fullUrl} target="_blank" rel="noopener noreferrer" className={btn} title="เปิดเต็มหน้าในแท็บใหม่ (ลิงก์ส่งต่อได้)"><Icon value="i:external-link" /><span className="hidden sm:inline">เต็มหน้า</span></a>
        </span>
      )}>
      <OrderDetailView key={id} id={id} layout="drawer" onChanged={onChanged} />
    </Drawer>
  );
}
