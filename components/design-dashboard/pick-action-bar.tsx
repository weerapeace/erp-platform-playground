"use client";
// Design Dashboard: แถบล่าง "เลือกไว้ N ใบ" ในโหมดติ๊กเลือก (ส่งขึ้นกระดาน / สรุปงาน) — แยกจาก index.tsx (Y1)
import { createPortal } from "react-dom";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";
import { SEND_TO_BOARD_MAX } from "@/components/campaign-board-send";
import { SUMMARY_MAX } from "./dashboard-helpers";
import { useT } from "@/components/i18n";
import type { MouseEvent as ReactMouseEvent } from "react";

export type PickPurpose = "board" | "summary" | "summary-add" | "order" | "select";

/** ลงออเดอร์ได้ครั้งละไม่เกินกี่ใบงาน (กางสีแล้วรายการเยอะ) */
export const ORDER_PICK_MAX = 30;
/** โหมด "เลือกหลายใบ" (เมนูคลิกขวา → ทำทั้งชุด) เลือกได้ไม่เกินกี่ใบ */
export const BATCH_PICK_MAX = 100;

export function PickActionBar({ pickMode, pickPurpose, pickedIds, filteredSheets, canPick, setPickedIds, exitPickMode, openSummary, setCampaignPickOpen, onOrder, orderLoading, onBatchMenu, summaryAdd }: {
  pickMode: boolean;
  /** โหมด "เลือกเพิ่มเข้าสรุป" (ป๊อปสรุปพับอยู่) — ชื่อสรุป + ส่งใบที่ติ๊กกลับ / ยกเลิกกลับป๊อป */
  summaryAdd?: { title: string; existing: number; onAdd: (ids: string[]) => void; onCancel: () => void } | null;
  pickPurpose: PickPurpose;
  /** โหมด "เลือกหลายใบ" — ปุ่มเปิดเมนูคำสั่งทั้งชุด (เมนูคลิกขวากลาง) */
  onBatchMenu?: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  /** โหมด "ลงออเดอร์" — กดแล้วเปิดป๊อปลงออเดอร์กลาง */
  onOrder?: () => void;
  orderLoading?: boolean;
  pickedIds: Set<string>;
  filteredSheets: DesignSheetListItem[];
  canPick: (sheet: DesignSheetListItem) => boolean;
  setPickedIds: (ids: Set<string>) => void;
  exitPickMode: () => void;
  openSummary: (id: string | null, sheetIds?: string[]) => void;
  setCampaignPickOpen: (open: boolean) => void;
}) {
  const t = useT();
  return (
    <>{pickMode && createPortal(
            <div className="fixed inset-x-0 bottom-0 z-[80] border-t border-indigo-200 bg-white/95 px-4 py-3 shadow-[0_-6px_20px_rgba(15,23,42,0.10)] backdrop-blur">
              <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center gap-3">
                <span className="text-sm font-semibold text-slate-800">{pickPurpose === "summary" || pickPurpose === "summary-add" ? "📋" : pickPurpose === "order" || pickPurpose === "select" ? "" : "🎨"} {pickPurpose === "summary-add" ? t(`เลือกเพิ่ม ${pickedIds.size.toLocaleString("th-TH")} ใบ`, `${pickedIds.size.toLocaleString("th-TH")} to add`) : t(`เลือกไว้ ${pickedIds.size.toLocaleString("th-TH")} ใบ`, `${pickedIds.size.toLocaleString("th-TH")} selected`)}</span>
                <span className="text-xs text-slate-400">
                  {pickPurpose === "summary-add"
                    ? t(`เข้า "${summaryAdd?.title ?? ""}" · กดการ์ดเพื่อเลือก · ใบที่อยู่ในสรุปแล้ว/ปิดงานแล้วเลือกไม่ได้`, `Into "${summaryAdd?.title ?? ""}" · click cards to select · sheets already in it or closed can't be picked`)
                    : pickPurpose === "summary"
                    ? t(`กดการ์ดเพื่อเลือก · เฉพาะใบที่ยังไม่ปิดงาน · ไม่เกิน ${SUMMARY_MAX} ใบ`, `Click cards to select · open sheets only · up to ${SUMMARY_MAX}`)
                    : pickPurpose === "select"
                    ? t(`กดการ์ดเพื่อเลือก · คลิกขวาที่การ์ดที่เลือก หรือกด "คำสั่ง" = ทำทั้งชุด (สถานะ · กำหนดส่ง · ถังขยะ) · ไม่เกิน ${BATCH_PICK_MAX} ใบ`, `Click cards to select · right-click a selected card or press "Commands" to apply to all · up to ${BATCH_PICK_MAX}`)
                    : pickPurpose === "order"
                    ? t(`กดการ์ดเพื่อเลือก · ใบที่มี SKU กางทุกสีให้ · ยังไม่มี SKU ลงชื่อไว้ก่อน · ไม่เกิน ${ORDER_PICK_MAX} ใบ`, `Click cards to select · up to ${ORDER_PICK_MAX}`)
                    : t(`กดการ์ดเพื่อเลือก · ส่งได้ครั้งละไม่เกิน ${SEND_TO_BOARD_MAX} ใบ`, `Click cards to select · up to ${SEND_TO_BOARD_MAX} per send`)}
                </span>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  {(() => {
                    const max = pickPurpose === "summary" ? SUMMARY_MAX : pickPurpose === "summary-add" ? Math.max(0, SUMMARY_MAX - (summaryAdd?.existing ?? 0)) : pickPurpose === "order" ? ORDER_PICK_MAX : pickPurpose === "select" ? BATCH_PICK_MAX : SEND_TO_BOARD_MAX;
                    const pickable = filteredSheets.filter(canPick);
                    return (
                      <button onClick={() => setPickedIds(new Set(pickable.map((s) => s.id).slice(0, max)))}
                        title={t(`เลือกทุกใบที่ผ่านตัวกรอง/คำค้นตอนนี้ (${Math.min(pickable.length, max)} ใบ)`, `Select every sheet matching the current filter/search (${Math.min(pickable.length, max)})`)}
                        className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50">
                        {t("เลือกทั้งหมดที่กรองอยู่", "Select all filtered")}
                      </button>
                    );
                  })()}
                  <button onClick={() => setPickedIds(new Set())} disabled={pickedIds.size === 0}
                    className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40">
                    {t("ล้างที่เลือก", "Clear selection")}
                  </button>
                  <button onClick={pickPurpose === "summary-add" && summaryAdd ? summaryAdd.onCancel : exitPickMode} className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50">
                    {pickPurpose === "summary-add" ? t("ยกเลิก (กลับไปป๊อปสรุป)", "Cancel (back to summary)") : t("ออกจากโหมด", "Exit mode")}
                  </button>
                  {pickPurpose === "summary-add" ? (
                    <button onClick={() => summaryAdd?.onAdd(Array.from(pickedIds).slice(0, Math.max(0, SUMMARY_MAX - (summaryAdd?.existing ?? 0))))} disabled={pickedIds.size === 0}
                      className="h-9 rounded-md bg-teal-600 px-4 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-40">
                      {t(`เพิ่มเข้าสรุป (${pickedIds.size})`, `Add to summary (${pickedIds.size})`)} →
                    </button>
                  ) : pickPurpose === "select" ? (
                    <button onClick={(e) => onBatchMenu?.(e)} disabled={pickedIds.size === 0}
                      className="h-9 rounded-md bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40">
                      {t("คำสั่ง", "Commands")} ▾
                    </button>
                  ) : pickPurpose === "order" ? (
                    <button onClick={() => onOrder?.()} disabled={pickedIds.size === 0 || pickedIds.size > ORDER_PICK_MAX || orderLoading}
                      className="h-9 rounded-md bg-orange-600 px-4 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-40">
                      {orderLoading ? t("กำลังเตรียมรายการ…", "Preparing…") : <>{t("ลงออเดอร์", "Add orders")} →</>}
                    </button>
                  ) : pickPurpose === "summary" ? (
                    <button onClick={() => { const ids = Array.from(pickedIds).slice(0, SUMMARY_MAX); exitPickMode(); openSummary(null, ids); }} disabled={pickedIds.size === 0}
                      className="h-9 rounded-md bg-teal-600 px-4 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-40">
                      {t("จัดสรุป", "Build summary")} →
                    </button>
                  ) : (
                    <button onClick={() => setCampaignPickOpen(true)} disabled={pickedIds.size === 0}
                      className="h-9 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">
                      {t("ส่งขึ้นกระดาน", "Send to board")} →
                    </button>
                  )}
                </div>
              </div>
            </div>,
            document.body,
          )}</>
  );
}
