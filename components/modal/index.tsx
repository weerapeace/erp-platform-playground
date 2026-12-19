"use client";

import React, { useEffect, useLayoutEffect, useCallback, useState, useRef } from "react";
import { createPortal, flushSync } from "react-dom";
import { refreshIfDirty, triggerRefresh } from "@/lib/refresh-bus";
import { tr } from "@/lib/lang";   // ข้อความระบบ 2 ภาษา (ภาษาเปลี่ยน = รีโหลดหน้า → อ่านตอน render พอ)
import { autoLayoutKey, getLayoutPref, prefetchLayoutPrefs, setLayoutPref, syncLayoutPrefs } from "@/lib/modal-layout-pref";
import { useEscLayer } from "./esc-layer";
import { MinimizedModalBar, useMinimizedSlot } from "./minimized";
import { DrawerTabs, type DrawerTabDef } from "./drawer-parts";

// ตั้งขนาดป๊อปตามที่จำไว้ "ก่อนวาดจอ" (ไม่กระพริบ) — ฝั่ง server ไม่มีจอ ใช้ useEffect แทน
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * useRefreshOnClose (ของกลาง) — เมื่อ overlay ปิด (open: true → false) สั่ง "กริ่งกลาง"
 * ให้หน้า/ตารางที่อยู่เบื้องหลังโหลดข้อมูลใหม่เอง (แก้บั๊กหน้าไม่ refresh)
 *   ป๊อป (ERPModal / ConfirmDialog / ApprovalDialog) = รีเฟรชเฉพาะเมื่อมีการบันทึก/ลบจริง (แค่เปิดดู/ยกเลิก/เลือก Picker → ไม่รีเฟรช)
 *   Drawer / DrawerShell (always) = รีเฟรช "ทุกครั้งที่ปิด" — เจ้าของขอ 2026-11-03: ใน drawer มีหลายอย่างที่บันทึกเองทันที
 *     (รูป · SKU ลูก · แท็บแพลตฟอร์ม · ปุ่ม AI/แปล) บางทางไม่ผ่าน apiFetch → ระบบไม่รู้ว่ามีการแก้ → หน้าข้างล่างค้างของเก่า
 *     โหลดใหม่แบบเงียบ (โชว์ของเดิมไว้ก่อน ไม่กระพริบ)
 */
function useRefreshOnClose(open: boolean, always = false) {
  const wasOpen = useRef(false);
  const ring = always ? triggerRefresh : refreshIfDirty;
  const ringRef = useRef(ring); ringRef.current = ring;
  useEffect(() => {
    if (open) wasOpen.current = true;
    else if (wasOpen.current) { wasOpen.current = false; ringRef.current(); }
  }, [open]);
  // เผื่อ overlay ถูกถอดออก (unmount) ทั้งที่ยังเปิดอยู่ — เช่น peek drawer ที่ parent set peek=null
  // (open ไม่เคยเปลี่ยนเป็น false ในตัวเดียวกัน) → cleanup ยังต้องสั่งกริ่ง
  useEffect(() => () => { if (wasOpen.current) { wasOpen.current = false; ringRef.current(); } }, []);
}

/**
 * useBackdropDismiss — ปิด popup เฉพาะเมื่อ "กดเริ่ม + ปล่อย" บน backdrop จริงๆ
 * แก้บั๊ก: ลากเลือกข้อความในป๊อปอัปแล้วเผลอปล่อยเมาส์นอกกรอบ → ป๊อปอัปไม่ควรปิด
 * วิธีใช้: <div {...useBackdropDismiss(onClose)}> ... content (currentTarget = backdrop) </div>
 * (ของกลาง — ใช้กับทุก popup)
 */
export function useBackdropDismiss(onClose?: () => void) {
  const downOnBackdrop = useRef(false);
  return {
    onMouseDown: (e: React.MouseEvent) => {
      e.stopPropagation();
      downOnBackdrop.current = e.target === e.currentTarget;
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      if (onClose && downOnBackdrop.current && e.target === e.currentTarget) onClose();
      downOnBackdrop.current = false;
    },
  };
}

// ---- Icons ----

function IconX() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}
function IconExpand() {
  return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>);
}
function IconShrink() {
  return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></svg>);
}
function IconChevron({ up }: { up?: boolean }) {
  return (<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={up ? "m18 15-6-6-6 6" : "m6 9 6 6 6-6"} /></svg>);
}

// ---- Drawer helpers (ของกลาง · สเปกช่องทางขาย หัวข้อ 0 · 2026-12-05) ----

const isTypingTarget = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
};

/** เปิด = ย้ายโฟกัสเข้าแผง (คีย์บอร์ด/โปรแกรมอ่านจอ) · ปิด = คืนโฟกัสให้ปุ่ม/แถวที่กดเปิด */
export function useDrawerFocus(active: boolean, panelRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!active) return;
    const before = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    return () => { if (before && document.contains(before)) before.focus({ preventScroll: true }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}

type DrawerNav = { ids: readonly string[]; id: string; onNavigate: (id: string) => void };
function navSiblings(nav: DrawerNav | undefined) {
  const idx = nav ? nav.ids.indexOf(nav.id) : -1;
  return { idx, prev: idx > 0 ? nav!.ids[idx - 1] : null, next: idx >= 0 && idx < nav!.ids.length - 1 ? nav!.ids[idx + 1] : null };
}

/** ลูกศร ↑↓ = รายการก่อนหน้า/ถัดไป (กำลังพิมพ์ในช่องกรอก หรือกด Ctrl/Alt = ไม่เลื่อน) */
export function useDrawerNav(open: boolean, nav: DrawerNav | undefined) {
  const { idx, prev, next } = navSiblings(nav);
  const go = nav?.onNavigate;
  useEffect(() => {
    if (!open || !go || idx < 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || isTypingTarget(e.target)) return;
      if (e.key === "ArrowUp" && prev) { e.preventDefault(); go(prev); }
      else if (e.key === "ArrowDown" && next) { e.preventDefault(); go(next); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, go, idx, prev, next]);
}

/** ▲ 3/20 ▼ ที่หัว drawer — ใช้ใน Drawer อัตโนมัติเมื่อส่ง nav · DrawerShell ที่ทำหัวเองเรียกตัวนี้ได้ */
export function DrawerNavButtons({ nav }: { nav: DrawerNav }) {
  const { idx, prev, next } = navSiblings(nav);
  if (idx < 0) return null;
  const btn = "inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 disabled:hover:bg-transparent";
  return (
    <span className="flex items-center">
      <button type="button" className={btn} disabled={!prev} onClick={() => prev && nav.onNavigate(prev)} title={tr("ก่อนหน้า (↑)", "Previous (↑)")} aria-label={tr("ก่อนหน้า", "Previous")}><IconChevron up /></button>
      <span className="px-0.5 text-[11px] tabular-nums text-slate-400">{idx + 1}/{nav.ids.length}</span>
      <button type="button" className={btn} disabled={!next} onClick={() => next && nav.onNavigate(next)} title={tr("ถัดไป (↓)", "Next (↓)")} aria-label={tr("ถัดไป", "Next")}><IconChevron /></button>
    </span>
  );
}

function IconAlertTriangle() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}
function IconTrash() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}
function IconCheckCircle() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}
function IconLoader() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

// ---- Types ----

export type ModalSize = "sm" | "md" | "lg" | "xl";

/**
 * ป๊อป/drawer ซ้อนกัน → กด Esc ปิดเฉพาะชั้นบนสุด (เดิมทุกชั้นฟัง keydown บน document เลยปิดพร้อมกันหมด)
 * ชั้นที่เปิดทีหลัง = อยู่บน (portal ต่อท้าย body) → จดลำดับตอนเปิด
 */
// กองกลางกองเดียวทั้งระบบ (lib/esc-stack) — ใช้ร่วมกับแผ่นล่าง / ดูรูปเต็มจอ / แผงลอยอื่น ๆ ที่เรียก useEscLayer
function useEscTop(open: boolean): () => boolean {
  return useEscLayer(open);
}

export interface ERPModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: ModalSize;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  loading?: boolean;
  hasUnsavedChanges?: boolean;
  closeOnBackdrop?: boolean;
  /** ให้ผู้ใช้ลากปรับขนาด popup เองได้ (มุมขวาล่าง) — default: true */
  resizable?: boolean;
  /**
   * ชื่อคงที่ของป๊อปนี้ สำหรับ "จำขนาด/ขยายเต็มจอ ต่อคน" (เช่น "journal-modal") — ใช้ร่วมได้ทุกหน้า
   * ไม่ส่ง = ระบบตั้งชื่อเองจากหน้า + หัวป๊อป (ตัดชื่อรายการหลัง " — " ทิ้ง) · ป๊อป sm ไม่จำ เว้นแต่ส่ง key นี้
   */
  storageKey?: string;
  /** ➖ สั่งย่อ/คืนป๊อปจากข้างนอก (เช่น พับป๊อปสรุปไปติ๊กการ์ดบนแดชบอร์ด) — ไม่ส่ง = ผู้ใช้กดย่อเองตามปกติ · ป๊อปยังเปิดค้าง ข้อมูลไม่หาย */
  minimized?: boolean;
  /** แจ้งเมื่อผู้ใช้กดย่อ/คืนเอง (คู่กับ minimized) */
  onMinimizedChange?: (minimized: boolean) => void;
  /** โหมดฝังในกรอบอื่น (เช่น iframe) — เต็มกรอบ ไม่มี backdrop/กล่องลอย/หัวปุ่ม (ตัวครอบภายนอกคุมหัว+ปิด) กัน popup ซ้อน popup */
  embedded?: boolean;
  /** ค่าเริ่มต้นของป๊อปนี้ (ก่อนผู้ใช้ปรับเอง) — ไม่ส่ง = เต็มจอ · false = เปิดขนาดปกติ · ผู้ใช้กดขยาย/ย่อเมื่อไหร่ ระบบจำค่าของคนนั้นแทน */
  defaultExpanded?: boolean;
  /** ตอนขยาย = เต็มจอจริงชิดขอบ (100vw × 100dvh ไม่มีขอบ/มุมโค้ง) แทน 96vw × 94vh — ป๊อปทำงานหนักที่ต้องการพื้นที่สุด (เช่น ตั้งค่าสลักชื่อ) */
  fullBleed?: boolean;
  /** เนื้อหาจัดการเลื่อนเอง: ตัวเนื้อหาไม่มี padding/ไม่เลื่อน (ลูกใส่ h-full + overflow-y-auto เอง) · ขนาดปกติสูงคงที่ 90vh ให้ลูกเต็มความสูงได้ */
  bodyFlush?: boolean;
  /** ชั้นซ้อน (ค่าเริ่ม 50) — ป๊อปที่เปิดจากป๊อป portal ชั้นสูง (เช่น 🗂️ จัดการแท็ก z-210) ต้องสูงกว่าตัวที่เปิดมัน ไม่งั้นไปอยู่ข้างหลัง */
  zIndex?: number;
  /** ลากหัวป๊อปย้ายตำแหน่งได้ จำต่อคน ต่อป๊อป (ดับเบิลคลิกหัว = กลับกลางจอ) — default true
   *  ไม่ลาก: ป๊อปเล็ก size="sm" (ยืนยัน/ถามสั้น ให้อยู่กลางจอ) · ตอนขยายเต็มจอ · จอแคบกว่า 640px (มือถือ) */
  draggable?: boolean;
  /** พื้นหลังด้านหลังป๊อป: "dim" มืด (ค่าเริ่ม) · "light" จาง — ป๊อปตั้งค่าที่ต้องเห็นผลบนหน้าด้านหลังทันที */
  backdrop?: "dim" | "light";
  /** ปุ่มไอคอนเสริมที่หัวป๊อป (ซ้ายของปุ่มย่อ/ปิด) เช่น ปุ่ม Copy จากสินค้าอื่น — ไม่ส่ง = หัวป๊อปเหมือนเดิม */
  headerActions?: React.ReactNode;
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string | React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  variant?: "default" | "danger";
  loading?: boolean;
  requireTyped?: string;
  /** ชั้นของป๊อป — ไม่ส่ง = ขึ้นเหนือป๊อปที่เปิดอยู่ให้เอง (topModalZ) */
  zIndex?: number;
}

/** ชั้นสูงสุดของป๊อป/แผ่นล่างที่เปิดอยู่ตอนนี้ (data-erp-modal / data-tm-backdrop ที่มี z-index)
 *  ใช้ให้ป๊อปถาม/ยืนยันที่เปิดทีหลังอยู่ "เหนือ" ป๊อปที่ตั้งชั้นสูงไว้ (เช่น ตั้งค่าสลักชื่อ zIndex 75) — ไม่งั้นไปเปิดอยู่ข้างหลัง */
export function topModalZ(exclude?: Element | null): number {
  if (typeof document === "undefined") return 0;
  let max = 0;
  document.querySelectorAll("[data-erp-modal], [data-tm-backdrop]").forEach((el) => {
    if (exclude && (el === exclude || exclude.contains(el))) return;
    const z = parseInt(getComputedStyle(el).zIndex, 10);
    if (Number.isFinite(z) && z > max) max = z;
  });
  return max;
}

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: "sm" | "md" | "lg" | "xl";
  children?: React.ReactNode;
  footer?: React.ReactNode;
  hasUnsavedChanges?: boolean;
  storageKey?: string;
  defaultWidth?: number;
  /** ปุ่มเสริมที่หัว drawer (ข้างซ้ายปุ่มปิด) เช่น ปุ่มออกแบบฟอร์ม 🎨 — render-prop เหมือน config.headerActions */
  headerActions?: () => React.ReactNode;
  /**
   * ปุ่มก่อนหน้า/ถัดไป + ลูกศร ↑↓ (ของกลาง · สเปกช่องทางขาย หัวข้อ 0 · 2026-12-05)
   * ส่ง ids ของรายการที่เห็นอยู่ + id ที่เปิด → หัว drawer มี ▲ 3/20 ▼ ให้เอง (กำลังพิมพ์ในช่องกรอก = ไม่เลื่อน)
   */
  nav?: { ids: readonly string[]; id: string; onNavigate: (id: string) => void };
  /** ปุ่มขยายเต็ม/ย่อ ที่หัว (ค่าเริ่ม true) — ขยาย = 80% ของจอ */
  expandable?: boolean;
  /**
   * เนื้อหาจัดการเลื่อนเอง (ไม่มีขอบใน ไม่มีแถบเลื่อนรวม) — เช่น ลิ้นชัก 2 คอลัมน์ที่แต่ละฝั่งเลื่อนแยกกัน
   * (ลิ้นชักคำสั่งพิเศษ สเปก 1.4 · 2026-12-06) · ลูกต้องใส่ h-full + overflow-y-auto เอง
   */
  bodyFlush?: boolean;
  /** บรรทัดเล็กเหนือชื่อ เช่น "SUP-0142 · ร้านค้า" (กรอบสำเร็จรูป สเปกการเงิน 0.1 · 2026-12-08) */
  subtitle?: React.ReactNode;
  /** ป้ายใต้ชื่อ เช่น สถานะ / บริษัท */
  badges?: React.ReactNode;
  /** แท็บใต้หัว (มีตัวเลขได้) — ต้องส่ง activeTab + onTabChange · เนื้อหาแต่ละแท็บหน้าที่เรียกสลับเอง */
  tabs?: DrawerTabDef[];
  /** แท็บกว้างเท่ากัน ไอคอนบนชื่อ ไม่มีแถบเลื่อน (เหมาะกับแท็บ ≤ 5) */
  tabsFill?: boolean;
  activeTab?: string;
  onTabChange?: (key: string) => void;
  /** [กว้างปกติ, กว้างตอนกดขยาย] px เช่น [540, 860] · ไม่ส่ง = ขยาย 80% ของจอ (แบบเดิม) */
  expandWidths?: [number, number];
  /** พื้นหลัง: "dim" มืด (ค่าเริ่ม) · "none" ไม่มีพื้นหลัง — หน้าด้านหลังยังเห็นชัด เลื่อน/กดได้ (แผงตั้งค่าที่ต้องเห็นผลสด เช่น หน้าพิมพ์บาร์โค้ด) · ปิดด้วยปุ่ม × / Esc */
  backdrop?: "dim" | "none";
}

// ---- Size map ----

const SIZE_CLASS: Record<ModalSize, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

/**
 * คีย์เก่า: จำ "เปิดป๊อปเต็มจอไหม" ค่าเดียวรวมทุกป๊อป (ก่อน 2026-10-19) — ตอนนี้อ่านอย่างเดียว เป็นค่าเริ่มต้นของป๊อปที่ยังไม่เคยปรับ
 * ไม่มีค่า = เต็มจอ (เจ้าของสั่ง 2026-09-04) · ค่าที่ผู้ใช้ปรับรายป๊อปเก็บใน lib/modal-layout-pref
 */
const EXPANDED_PREF_KEY = "erp-modal-expanded";
function legacyExpanded(): boolean {
  try { const v = localStorage.getItem(EXPANDED_PREF_KEY); return v == null ? true : v === "1"; } catch { return true; }
}

const DRAWER_SIZE: Record<string, string> = {
  sm: "max-w-xs",
  md: "max-w-sm",
  lg: "max-w-lg",
};

// ---- Unsaved Changes Guard ----

function UnsavedChangesDialog({
  open,
  onStay,
  onLeave,
}: {
  open: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  if (!open) return null;
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/30 rounded-xl">
      <div className="bg-white rounded-xl shadow-xl p-6 mx-4 max-w-sm w-full">
        <div className="flex gap-3 mb-4">
          <span className="text-amber-500 mt-0.5 flex-shrink-0"><IconAlertTriangle /></span>
          <div>
            <p className="font-semibold text-slate-900">{tr("มีข้อมูลที่ยังไม่ได้บันทึก", "You have unsaved changes")}</p>
            <p className="text-sm text-slate-500 mt-1">{tr("ต้องการออกโดยไม่บันทึกหรือไม่?", "Leave without saving?")}</p>
          </div>
        </div>
        <div className="flex gap-2 justify-end">
          <button
            onClick={onStay}
            className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
          >
            {tr("อยู่ต่อ", "Stay")}
          </button>
          <button
            onClick={onLeave}
            className="h-9 px-4 text-sm font-medium text-white bg-amber-500 rounded-lg hover:bg-amber-600 transition-colors"
          >
            {tr("ออกโดยไม่บันทึก", "Leave without saving")}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- ERPModal ----

// ค่ากว้างเริ่มต้น (px) ตาม size preset — ใช้เป็นจุดเริ่มเมื่อผู้ใช้ลากครั้งแรก
const SIZE_PX: Record<ModalSize, number> = { sm: 384, md: 448, lg: 672, xl: 896 };
// เกาะขอบเป็นแผงข้าง: ใช้ได้เมื่อจอกว้าง ≥ 900px · ลากหัวเข้าใกล้ขอบ ≤ 16px
const DOCK_MIN_VW = 900;
const DOCK_EDGE = 16;
const clampDockW = (w: number) => Math.round(Math.max(320, Math.min(w, (typeof window !== "undefined" ? window.innerWidth : 1600) * 0.8)));

export function ERPModal({
  open,
  onClose,
  title,
  description,
  size = "md",
  children,
  footer,
  loading = false,
  hasUnsavedChanges = false,
  closeOnBackdrop = true,
  resizable = true,
  storageKey,
  minimized: minimizedProp,
  onMinimizedChange,
  embedded = false,
  defaultExpanded,
  fullBleed = false,
  bodyFlush = false,
  zIndex,
  draggable = true,
  backdrop = "dim",
  headerActions,
}: ERPModalProps) {
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false);
  const [mounted, setMounted] = useState(false);
  // เจ้าของสั่ง (2026-09-04): "ทุก popup เปิด default เป็นเต็มจอ" · (2026-10-19): "ขยายแล้วให้จำของแต่ละคนไว้"
  // → ขยาย/ย่อ + ขนาดที่ลากเอง จำ "ต่อคน ต่อป๊อป" (lib/modal-layout-pref) · เปิดครั้งหน้าได้ขนาดเดิม
  // ป๊อปเล็ก (size="sm" = ยืนยัน/ถามสั้น ๆ) ไม่ขยาย เพราะเต็มจอแล้วอ่านยากกว่า
  const [legacyExp] = useState(legacyExpanded);   // อ่านครั้งเดียวพอ (ไม่อ่าน localStorage ทุก render)
  const baseExpanded = size === "sm" ? false : (defaultExpanded ?? legacyExp);   // ค่าเริ่มต้นก่อนผู้ใช้ปรับ
  const [expanded, setExpanded] = useState<boolean>(baseExpanded);
  // ขนาดที่ผู้ใช้ลากเอง (null = ใช้ preset). { w, h } เป็น px
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const dimsRef = useRef(dims);
  dimsRef.current = dims;
  const prefKey = useRef<string | null>(null);   // key ที่ใช้จำ — ตั้งตอนเปิด (หัวป๊อปเปลี่ยนระหว่างเปิดก็ยังจำที่เดิม)
  const resizing = useRef(false);
  const resizeAxis = useRef<"x" | "y" | "both">("both");   // ลากขอบขวา=x / ขอบล่าง=y / มุม=both
  const panelRef = useRef<HTMLDivElement>(null);
  // ตำแหน่งที่ลากย้าย = ระยะเลื่อนจากกลางจอ (px) · null = กลางจอ · จำต่อคน ต่อป๊อป (px/py ใน modal-layout-pref)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;
  const canDrag = draggable && size !== "sm" && !expanded;
  // เกาะขอบจอเป็นแผงข้าง (ลากหัวไปชนขอบซ้าย/ขวา) — หน้าด้านหลังเห็นเต็ม + เลื่อน/กดได้ · จำต่อคน ต่อป๊อป (dk/dw)
  const [dock, setDock] = useState<"l" | "r" | null>(null);
  const dockRef = useRef(dock);
  dockRef.current = dock;
  const [dockW, setDockW] = useState(560);
  const dockWRef = useRef(dockW);
  dockWRef.current = dockW;
  const [dockHint, setDockHint] = useState<"l" | "r" | null>(null);
  const docked = !!dock && canDrag;
  // ➖ ย่อเป็นแถบเล็กมุมจอ (2026-11-17) — ดูหน้าข้างหลังได้ แล้วกดกลับมาทำต่อ ข้อมูลในป๊อปไม่หาย (ป๊อปยังเปิดค้างแค่ซ่อนไว้)
  const [minimized, setMinimized] = useState(false);
  useEffect(() => { if (!open) setMinimized(false); }, [open]);
  useEffect(() => { if (minimizedProp !== undefined) setMinimized(minimizedProp); }, [minimizedProp]);
  const userSetMinimized = (v: boolean) => { setMinimized(v); onMinimizedChange?.(v); };
  const minSlot = useMinimizedSlot(open && minimized && !embedded);
  const canMinimize = size !== "sm" && !embedded;

  useEffect(() => { setMounted(true); prefetchLayoutPrefs(); }, []);
  useRefreshOnClose(open);

  // เปิดป๊อป → ใช้ขนาดที่คนนี้จำไว้ของป๊อปนี้ (ก่อนวาดจอ)
  useIsoLayoutEffect(() => {
    if (!open || embedded) return;
    const key = storageKey ? `m:k:${storageKey}` : size === "sm" ? null : autoLayoutKey("m", title, size);
    prefKey.current = key;
    if (key) void syncLayoutPrefs();
    const p = key ? getLayoutPref(key) : undefined;
    setExpanded(size !== "sm" && p?.x !== undefined ? p.x : baseExpanded);
    let d = p?.w && p?.h ? { w: p.w, h: p.h } : null;
    if (!d && storageKey) {
      // ขนาดที่จำไว้แบบเก่า (ก่อนมีสมุดจำกลาง) — ยังใช้ได้จนกว่าจะปรับใหม่
      try { const o = JSON.parse(localStorage.getItem(`erp-modal-${storageKey}`) ?? "null"); if (o?.w && o?.h) d = { w: o.w, h: o.h }; } catch { /* ignore */ }
    }
    setDims(d);
    setPos(p?.px != null && p?.py != null && window.innerWidth >= 640 ? { x: p.px, y: p.py } : null);
    setDock(p?.dk && window.innerWidth >= DOCK_MIN_VW ? p.dk : null);
    setDockW(clampDockW(p?.dw ?? Math.min(560, window.innerWidth * 0.42)));
    setDockHint(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // กันหลุดจอ: หัวป๊อปต้องอยู่ในจอเสมอ (แนวนอนเหลือให้จับ ≥120px) — base = ตำแหน่งตอนอยู่กลางจอ
  const baseOf = (cur: { x: number; y: number }) => {
    const r = panelRef.current!.getBoundingClientRect();
    return { l: r.left - cur.x, t: r.top - cur.y, w: r.width };
  };
  const clampTo = (p: { x: number; y: number }, b: { l: number; t: number; w: number }) => ({
    x: Math.round(Math.max(120 - b.w - b.l, Math.min(window.innerWidth - 120 - b.l, p.x))),
    y: Math.round(Math.max(8 - b.t, Math.min(window.innerHeight - 56 - b.t, p.y))),
  });
  // เปิดป๊อป/เปลี่ยนขนาด/จอเล็กลง → ดึงกลับเข้าจอถ้าตำแหน่งที่จำไว้หลุด
  useIsoLayoutEffect(() => {
    if (!open || !pos || !canDrag || docked || !panelRef.current) return;
    const c = clampTo(pos, baseOf(pos));
    if (c.x !== pos.x || c.y !== pos.y) setPos(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pos?.x, pos?.y, dims?.w, dims?.h, canDrag]);

  // ลากหัวป๊อปย้ายที่ (pointer = เมาส์ + นิ้วบน iPad) — กดปุ่ม/ช่องกรอกบนหัวไม่นับเป็นการลาก
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canDrag || e.button !== 0 || window.innerWidth < 640 || !panelRef.current) return;
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea, [data-no-drag]")) return;
    e.preventDefault();
    let sx = e.clientX, sy = e.clientY;
    let start = posRef.current ?? { x: 0, y: 0 };
    // เกาะขอบอยู่ → ยังไม่รู้ขนาดตอนลอย: วัด base ตอนขยับครั้งแรกหลังหลุดจากขอบ
    let base: { l: number; t: number; w: number } | null = dockRef.current ? null : baseOf(start);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    document.body.style.userSelect = "none";
    let moved = false;
    const canDock = window.innerWidth >= DOCK_MIN_VW;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved && dockRef.current) {
        // ลากออกจากขอบ = กลับเป็นป๊อปลอย ให้หัวป๊อปอยู่ใต้นิ้ว/เมาส์
        const h = dimsRef.current?.h ?? Math.min(window.innerHeight * 0.9, 640);
        start = { x: Math.round(ev.clientX - window.innerWidth / 2), y: Math.round(ev.clientY - window.innerHeight / 2 + h / 2 - 28) };
        sx = ev.clientX; sy = ev.clientY;
        posRef.current = start;
        dockRef.current = null;
        flushSync(() => { setPos(start); setDock(null); });   // วาดเป็นป๊อปลอยทันที → วัด base ได้ถูก
        if (panelRef.current) {
          // ขนาดจริงตอนลอยรู้แล้ว → ขยับให้หัวป๊อปอยู่ใต้นิ้ว/เมาส์พอดี
          const r = panelRef.current.getBoundingClientRect();
          const fixed = { x: Math.round(start.x + ev.clientX - (r.left + r.width / 2)), y: Math.round(start.y + ev.clientY - (r.top + 24)) };
          start = fixed;
          posRef.current = fixed;
          flushSync(() => setPos(fixed));
          base = baseOf(fixed);
        }
        if (prefKey.current) setLayoutPref(prefKey.current, { dk: undefined });
        moved = true;
        return;
      }
      moved = true;
      if (!base) { if (!panelRef.current) return; base = baseOf(start); }
      const n = clampTo({ x: start.x + dx, y: start.y + dy }, base);
      posRef.current = n;
      setPos(n);
      const hint = !canDock ? null : ev.clientX <= DOCK_EDGE ? "l" : ev.clientX >= window.innerWidth - DOCK_EDGE ? "r" : null;
      setDockHint((o) => (o === hint ? o : hint));
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      document.body.style.userSelect = "";
      setDockHint(null);
      if (!moved || !prefKey.current) return;
      const side = canDock && !dockRef.current ? (ev.clientX <= DOCK_EDGE ? "l" : ev.clientX >= window.innerWidth - DOCK_EDGE ? "r" : null) : null;
      if (side) { setDock(side); setLayoutPref(prefKey.current, { dk: side, dw: dockWRef.current }); return; }
      const p = posRef.current;
      if (p) setLayoutPref(prefKey.current, { px: p.x, py: p.y });
    };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  };
  // ดับเบิลคลิกหัวป๊อป → กลับกลางจอ (ลืมตำแหน่ง + เลิกเกาะขอบ)
  const recenter = () => {
    if (!posRef.current && !dockRef.current) return;
    setPos(null);
    setDock(null);
    if (prefKey.current) setLayoutPref(prefKey.current, { px: undefined, py: undefined, dk: undefined });
  };
  // ปุ่ม ⇱ บนหัวตอนเกาะขอบ — กลับเป็นป๊อปลอยกลางจอ
  const undock = () => {
    setDock(null);
    setPos(null);
    if (prefKey.current) setLayoutPref(prefKey.current, { dk: undefined, px: undefined, py: undefined });
  };
  // ลากเส้นขอบด้านในของแผงข้าง → ปรับความกว้าง
  const startDockResize = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    resizeAxis.current = "x";
    resizing.current = true;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "ew-resize";
  };

  const dropLegacySize = () => {
    if (storageKey) { try { localStorage.removeItem(`erp-modal-${storageKey}`); } catch { /* ignore */ } }
  };

  // ลากปรับขนาด — มุมขวาล่างตามเคอร์เซอร์ (popup จัดกึ่งกลาง → คำนวณจาก center)
  useEffect(() => {
    if (!open || !resizable) return;
    const onMove = (e: MouseEvent) => {
      if (!resizing.current) return;
      if (dockRef.current) {
        const w = clampDockW(dockRef.current === "r" ? window.innerWidth - e.clientX : e.clientX);
        dockWRef.current = w;
        setDockW(w);
        return;
      }
      // ป๊อปอยู่กลางจอ (+ ระยะที่ลากย้าย) → มุมขวาล่าง = จุดกลางป๊อป + ครึ่งขนาด
      const off = posRef.current ?? { x: 0, y: 0 };
      const cx = window.innerWidth / 2 + off.x;
      const cy = window.innerHeight / 2 + off.y;
      const w = Math.round(Math.max(320, Math.min(2 * (e.clientX - cx), window.innerWidth * 0.98)));
      const h = Math.round(Math.max(200, Math.min(2 * (e.clientY - cy), window.innerHeight * 0.96)));
      const ax = resizeAxis.current;
      const base = dimsRef.current ?? { w, h };
      const next = { w: ax === "y" ? base.w : w, h: ax === "x" ? base.h : h };
      dimsRef.current = next;   // ให้ตอนปล่อยเมาส์จำค่าล่าสุดจริง (ไม่ต้องรอ render)
      setDims(next);
    };
    const onUp = () => {
      if (!resizing.current) return;
      resizing.current = false;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      if (dockRef.current) { if (prefKey.current) setLayoutPref(prefKey.current, { dw: dockWRef.current }); return; }
      const d = dimsRef.current;
      if (d && prefKey.current) { setLayoutPref(prefKey.current, { w: d.w, h: d.h }); dropLegacySize(); }
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => { document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseup", onUp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, resizable, storageKey]);

  const startResize = (e: React.MouseEvent, axis: "x" | "y" | "both" = "both") => {
    e.preventDefault(); e.stopPropagation();
    // ถ้ายังไม่เคยตั้งขนาด → เริ่มจากขนาดจริงปัจจุบันของ panel
    if (!dims && panelRef.current) {
      const r = panelRef.current.getBoundingClientRect();
      const start = { w: Math.round(r.width), h: Math.round(r.height) };
      dimsRef.current = start;
      setDims(start);
    }
    resizeAxis.current = axis;
    resizing.current = true;
    document.body.style.userSelect = "none";
    document.body.style.cursor = axis === "x" ? "ew-resize" : axis === "y" ? "ns-resize" : "nwse-resize";
  };
  // ดับเบิลคลิกแถบลาก → ล้างเฉพาะขนาดที่ลากเอง (กลับขนาดมาตรฐาน)
  const resetSize = () => {
    setDims(null);
    if (prefKey.current) setLayoutPref(prefKey.current, { w: undefined, h: undefined });
    dropLegacySize();
  };
  // ปุ่ม ⤢ — ขยาย/ย่อ แล้วจำไว้ให้ป๊อปนี้ (เก็บเฉพาะเมื่อต่างจากค่าเริ่มต้น)
  const toggleExpanded = () => {
    const n = !expanded;
    setExpanded(n);
    if (prefKey.current && size !== "sm") setLayoutPref(prefKey.current, { x: n === baseExpanded ? undefined : n });
  };
  // ปุ่ม ↺ คืนขนาดเดิม — ลืมทุกอย่างที่จำไว้ของป๊อปนี้ (ขยาย/ย่อ + ขนาดที่ลาก) กลับเป็นค่าเริ่มต้นของระบบ
  const canReset = !!dims || !!pos || !!dock || expanded !== baseExpanded;
  const resetLayout = () => {
    setDims(null);
    setPos(null);
    setDock(null);
    setExpanded(baseExpanded);
    if (prefKey.current) setLayoutPref(prefKey.current, null);
    dropLegacySize();
  };

  const handleClose = useCallback(() => {
    if (hasUnsavedChanges) {
      setShowUnsavedWarning(true);
    } else {
      onClose();
    }
  }, [hasUnsavedChanges, onClose]);

  const isTopEsc = useEscTop(open && !minimized);   // ย่ออยู่ = ไม่รับ Esc (หน้าข้างหลังใช้ Esc ได้)
  useEffect(() => {
    if (!open) { setShowUnsavedWarning(false); return; }
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && isTopEsc()) { e.preventDefault(); handleClose(); }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, handleClose, minimized]);

  // closeOnBackdrop=false = กดนอกกล่องไม่ปิดจริง (เดิมยังปิดได้ถ้าไม่มีข้อมูลค้าง) — ป๊อปยืนยันอันตราย/ป๊อปที่ต้องกดปุ่ม · ปุ่ม ✕ / Esc ยังปิดได้
  const backdropDismiss = useBackdropDismiss(!closeOnBackdrop ? undefined : hasUnsavedChanges ? handleClose : onClose);

  if (!mounted || !open) return null;

  // โหมด embedded — ฝังในกรอบอื่น (iframe) เต็มพื้นที่ ไม่มี backdrop/กล่องลอย/หัว → กัน modal ซ้อน modal
  // ตัวครอบภายนอก (เช่น ERPModal ของ WorkInstruction) เป็นคนคุมหัวเรื่อง+ปุ่มปิด
  if (embedded) {
    return createPortal(
      <div data-erp-modal className="fixed inset-0 z-50 flex flex-col bg-white">
        <UnsavedChangesDialog
          open={showUnsavedWarning}
          onStay={() => setShowUnsavedWarning(false)}
          onLeave={() => { setShowUnsavedWarning(false); onClose(); }}
        />
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-100 bg-white flex-shrink-0">{footer}</div>
        )}
      </div>,
      document.body,
    );
  }

  // เลือกขนาด: expanded > custom dims > preset
  const usingCustom = !!dims && !expanded;
  const bleed = expanded && fullBleed;
  const panelClass = bleed
    ? "w-screen max-w-none h-[100dvh] max-h-none !rounded-none"
    : expanded
    ? "w-[96vw] max-w-[96vw] h-[94vh] max-h-[94vh]"
    : usingCustom
      ? ""                                  // ขนาดมาจาก inline style
      : `w-full ${SIZE_CLASS[size]} ${bodyFlush ? "h-[90vh]" : ""} max-h-[90vh]`;
  const panelStyle: React.CSSProperties | undefined = docked
    ? { width: dockW, maxWidth: "80vw" }
    : usingCustom || (pos && canDrag)
      ? {
          ...(usingCustom ? { width: dims!.w, height: dims!.h, maxWidth: "98vw", maxHeight: "96vh" } : {}),
          ...(pos && canDrag ? { transform: `translate(${pos.x}px, ${pos.y}px)` } : {}),
        }
      : undefined;

  const bar = minimized ? (
    <MinimizedModalBar slot={minSlot} title={title} unsaved={hasUnsavedChanges}
      onRestore={() => userSetMinimized(false)}
      onClose={() => { userSetMinimized(false); handleClose(); }} />
  ) : null;

  return createPortal(
    <>
    {bar}
    <div {...(minimized ? {} : { "data-erp-modal": true })}
      aria-hidden={minimized || undefined}
      className={minimized ? "hidden" : docked
        ? `fixed inset-0 z-50 flex ${dock === "r" ? "justify-end" : "justify-start"} pointer-events-none`
        : `fixed inset-0 z-50 flex items-center justify-center ${bleed ? "p-0" : "p-4"}`}
      style={zIndex ? { zIndex } : undefined}
    >
      {/* Backdrop — เกาะขอบ = ไม่มีพื้นหลัง (หน้าด้านหลังเลื่อน/กดได้) */}
      {!docked && (
        <div
          data-tm-backdrop=""
          className={`absolute inset-0 ${backdrop === "light" ? "bg-black/15" : "bg-black/50"} transition-opacity`}
          {...backdropDismiss}
        />
      )}
      {/* ลากหัวไปใกล้ขอบ → โชว์ที่ที่จะเกาะ */}
      {dockHint && (
        <div className={`pointer-events-none fixed inset-y-2 ${dockHint === "l" ? "left-2" : "right-2"} rounded-xl border-2 border-dashed border-blue-400 bg-blue-500/10`}
          style={{ width: Math.min(dockW, window.innerWidth * 0.8) }} />
      )}

      {/* Modal panel */}
      <div
        ref={panelRef}
        data-tm-pop={docked ? "drawer" : "modal"}
        className={docked
          ? `relative pointer-events-auto bg-white shadow-2xl flex flex-col h-full ${dock === "r" ? "border-l" : "border-r"} border-slate-200`
          : `relative bg-white rounded-xl shadow-2xl flex flex-col ${panelClass}`}
        style={panelStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Unsaved changes guard */}
        <UnsavedChangesDialog
          open={showUnsavedWarning}
          onStay={() => setShowUnsavedWarning(false)}
          onLeave={() => { setShowUnsavedWarning(false); onClose(); }}
        />

        {/* Header */}
        <div
          onPointerDown={canDrag ? startDrag : undefined}
          onDoubleClick={canDrag ? recenter : undefined}
          title={!canDrag ? undefined : docked
            ? tr("ลากออกจากขอบ = กลับเป็นป๊อปลอย · ดับเบิลคลิก = กลับกลางจอ", "Drag away from the edge to float · double-click to recenter")
            : tr("ลากเพื่อย้ายป๊อป · ลากไปชนขอบซ้าย/ขวา = เกาะเป็นแผงข้าง · ดับเบิลคลิก = กลับกลางจอ", "Drag to move · drag to the left/right edge to dock · double-click to recenter")}
          style={canDrag ? { touchAction: "none" } : undefined}
          data-tm-pop-head=""
          className={`flex items-start justify-between px-6 pt-6 pb-4 border-b border-slate-100 flex-shrink-0 ${canDrag ? "cursor-move select-none" : ""}`}
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {description && <p className="text-sm text-slate-500 mt-0.5">{description}</p>}
          </div>
          <div className="ml-4 flex-shrink-0 flex items-center gap-1">
            {headerActions && <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>{headerActions}</div>}
            {docked && (
              <button
                onClick={undock}
                title={tr("เลิกเกาะขอบ — กลับเป็นป๊อปลอยกลางจอ", "Undock — float in the center")}
                aria-label={tr("เลิกเกาะขอบ", "Undock")}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="4" y="6" width="16" height="12" rx="2" /><path d="M9 3h6" />
                </svg>
              </button>
            )}
            {canMinimize && (
              <button
                onClick={() => userSetMinimized(true)}
                title={tr("ย่อเป็นแถบเล็กมุมจอ — ดูหน้าข้างหลังได้ แล้วกดกลับมาทำต่อ (ข้อมูลไม่หาย)", "Minimize to a small bar — look at the page behind, then come back (nothing is lost)")}
                aria-label={tr("ย่อเก็บ", "Minimize")}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 19h14" /></svg>
              </button>
            )}
            {canReset && (
              <button
                onClick={resetLayout}
                title={tr("คืนขนาดเดิม (ล้างขนาดที่จำไว้ของป๊อปนี้)", "Reset size (forget this popup's saved size)")}
                aria-label={tr("คืนขนาดเดิม", "Reset size")}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />
                </svg>
              </button>
            )}
            <button
              onClick={toggleExpanded}
              title={expanded ? tr("ย่อหน้าต่าง (จำไว้ให้ป๊อปนี้ครั้งหน้า)", "Shrink (remembered for this popup)") : tr("ขยายเต็มจอ (จำไว้ให้ป๊อปนี้ครั้งหน้า)", "Full screen (remembered for this popup)")}
              aria-label={expanded ? tr("ย่อหน้าต่าง", "Shrink") : tr("ขยายเต็มจอ", "Full screen")}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              {expanded ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 9H4m0 0V4m0 5 6-6m5 16h5m0 0v-5m0 5-6-6" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M15 3h6m0 0v6m0-6-7 7M9 21H3m0 0v-6m0 6 7-7" />
                </svg>
              )}
            </button>
            <button
              onClick={handleClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <IconX />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className={bodyFlush ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "flex-1 overflow-y-auto px-6 py-5"}>
          {loading ? (
            <div className="flex justify-center py-8 text-slate-400">
              <IconLoader />
            </div>
          ) : (
            children
          )}
        </div>

        {/* Footer */}
        {footer && (
          <div className="px-6 py-4 border-t border-slate-100 flex-shrink-0 flex items-center justify-end gap-2">
            {footer}
          </div>
        )}

        {/* แถบลากปรับขนาด — ขอบขวา (กว้าง), ขอบล่าง (สูง), มุม (ทั้งคู่) วางนอกขอบเล็กน้อยกันทับแถบเลื่อน/ปุ่ม */}
        {/* เกาะขอบ: ลากเส้นขอบด้านใน → ปรับความกว้างแผงข้าง */}
        {docked && (
          <div
            onMouseDown={startDockResize}
            title={tr("ลากเพื่อปรับความกว้าง", "Drag to resize width")}
            className={`absolute inset-y-0 ${dock === "r" ? "-left-1.5" : "-right-1.5"} w-3 cursor-ew-resize z-20 group flex items-center justify-center`}
          >
            <div className="w-1 h-12 rounded-full bg-slate-300 group-hover:bg-orange-400 transition-colors" />
          </div>
        )}
        {resizable && !expanded && !docked && (
          <>
            {/* ขอบขวา → ปรับความกว้าง */}
            <div
              onMouseDown={(e) => startResize(e, "x")}
              onDoubleClick={resetSize}
              title={tr("ลากเพื่อปรับความกว้าง", "Drag to resize width")}
              className="absolute top-8 bottom-8 -right-1.5 w-3 cursor-ew-resize z-20 group flex items-center justify-center"
            >
              <div className="w-1 h-12 rounded-full bg-slate-300 group-hover:bg-orange-400 transition-colors" />
            </div>
            {/* ขอบล่าง → ปรับความสูง */}
            <div
              onMouseDown={(e) => startResize(e, "y")}
              onDoubleClick={resetSize}
              title={tr("ลากเพื่อปรับความสูง", "Drag to resize height")}
              className="absolute -bottom-1.5 left-8 right-8 h-3 cursor-ns-resize z-20 group flex items-center justify-center"
            >
              <div className="h-1 w-12 rounded-full bg-slate-300 group-hover:bg-orange-400 transition-colors" />
            </div>
            {/* มุมขวาล่าง → ปรับทั้งคู่ */}
            <div
              onMouseDown={(e) => startResize(e, "both")}
              onDoubleClick={resetSize}
              title={tr("ลากเพื่อปรับขนาด · ดับเบิลคลิกเพื่อรีเซ็ต", "Drag to resize · double-click to reset")}
              className="absolute -bottom-1 -right-1 w-7 h-7 cursor-nwse-resize z-30 group flex items-end justify-end p-1"
            >
              <svg className="text-slate-400 group-hover:text-orange-500 transition-colors"
                width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M13 6 6 13M13 10l-3 3M13 2 2 13" />
              </svg>
            </div>
          </>
        )}
      </div>
    </div>
    </>,
    document.body
  );
}

// ---- ConfirmDialog ----

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = tr("ยืนยัน", "Confirm"),
  cancelText = tr("ยกเลิก", "Cancel"),
  variant = "default",
  loading = false,
  requireTyped,
  zIndex,
}: ConfirmDialogProps) {
  const [typedValue, setTypedValue] = useState("");
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // เปิดจากในป๊อปที่ชั้นสูงกว่าปกติ (z > 50) → ขึ้นเหนือมัน · หน้าปกติ = z-50 เหมือนเดิม (เปิดทีหลังทับเอง)
  const [autoZ, setAutoZ] = useState<number | undefined>(undefined);
  useIsoLayoutEffect(() => {
    if (!open || !mounted || zIndex) return;
    const top = topModalZ(rootRef.current);
    setAutoZ(top > 50 ? top + 10 : undefined);
  }, [open, mounted, zIndex]);

  useEffect(() => { setMounted(true); }, []);
  useRefreshOnClose(open);

  useEffect(() => {
    if (!open) setTypedValue("");
  }, [open]);

  const isTopEsc = useEscTop(open);
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && isTopEsc()) { e.preventDefault(); onClose(); }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, onClose]);

  const canConfirm = !requireTyped || typedValue === requireTyped;
  const isDanger = variant === "danger";
  const backdropDismiss = useBackdropDismiss(onClose);

  if (!mounted || !open) return null;

  return createPortal(
    <div ref={rootRef} data-erp-modal className="fixed inset-0 z-50 flex items-center justify-center p-4" style={(zIndex ?? autoZ) ? { zIndex: zIndex ?? autoZ } : undefined}>
      <div data-tm-backdrop="" className="absolute inset-0 bg-black/50" {...backdropDismiss} />
      <div
        data-tm-pop="modal"
        className="relative w-full max-w-md bg-white rounded-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex gap-4">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
              isDanger ? "bg-red-100 text-red-600" : "bg-blue-100 text-blue-600"
            }`}>
              {isDanger ? <IconTrash /> : <IconCheckCircle />}
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-slate-900">{title}</h3>
              <div className="text-sm text-slate-600 mt-1">{message}</div>

              {requireTyped && (
                <div className="mt-4">
                  <p className="text-xs text-slate-500 mb-1.5">
                    {tr("พิมพ์", "Type")} <span className="font-mono font-bold text-slate-700">{requireTyped}</span> {tr("เพื่อยืนยัน", "to confirm")}
                  </p>
                  <input
                    type="text"
                    value={typedValue}
                    onChange={(e) => setTypedValue(e.target.value)}
                    placeholder={requireTyped}
                    className={`w-full h-9 px-3 text-sm border rounded-lg focus:outline-none focus:ring-2 font-mono ${
                      isDanger
                        ? "border-red-200 focus:ring-red-500 focus:border-transparent"
                        : "border-slate-200 focus:ring-blue-500 focus:border-transparent"
                    }`}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-2 justify-end mt-6">
            <button
              onClick={onClose}
              disabled={loading}
              className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              {cancelText}
            </button>
            <button
              onClick={onConfirm}
              disabled={loading || !canConfirm}
              className={`h-9 px-4 text-sm font-medium text-white rounded-lg disabled:opacity-50 flex items-center gap-2 transition-colors ${
                isDanger
                  ? "bg-red-600 hover:bg-red-700"
                  : "bg-blue-600 hover:bg-blue-700"
              }`}
            >
              {loading && <IconLoader />}
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ---- Drawer ----

export function Drawer({
  open,
  onClose,
  title,
  description,
  size = "md",
  children,
  footer,
  hasUnsavedChanges = false,
  storageKey,
  defaultWidth,
  headerActions,
  nav,
  expandable = true,
  bodyFlush = false,
  subtitle,
  badges,
  tabs,
  tabsFill = false,
  activeTab,
  onTabChange,
  expandWidths,
  backdrop = "dim",
}: DrawerProps) {
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  useDrawerFocus(open && mounted, panelRef);
  useDrawerNav(open, nav);

  // F22: resizable width — ลากขอบซ้าย · จำต่อคน ต่อ drawer (lib/modal-layout-pref เดียวกับ ERPModal)
  // ไม่ส่ง storageKey = จำต่อหน้า+ขนาด (หัว drawer มักเป็นชื่อรายการ เลยไม่ใช้ตั้งชื่อ) · ดับเบิลคลิกขอบ = คืนความกว้างเดิม
  const defaultW = defaultWidth ?? expandWidths?.[0] ?? (size === "sm" ? 360 : size === "lg" ? 560 : size === "xl" ? 760 : 440);
  const [width, setWidth] = useState(defaultW);
  const widthRef = useRef(width);
  widthRef.current = width;
  const prefKey = useRef<string | null>(null);
  const legacyKey = storageKey ?? "erp-drawer-width";   // ที่จำแบบเก่า (localStorage เครื่องนี้) — ใช้จนกว่าจะปรับใหม่
  const resizing = useRef(false);

  useEffect(() => { setMounted(true); prefetchLayoutPrefs(); }, []);
  useRefreshOnClose(open, true);   // ปิด drawer = หน้าข้างล่างโหลดใหม่ทุกครั้ง

  useIsoLayoutEffect(() => {
    if (!open) return;
    const key = storageKey ? `d:k:${storageKey}` : autoLayoutKey("d", "", size);
    prefKey.current = key;
    void syncLayoutPrefs();
    let w = getLayoutPref(key)?.w;
    if (!w) { try { const s = Number(localStorage.getItem(legacyKey)); if (s > 0) w = s; } catch { /* ignore */ } }
    setWidth(w ? Math.max(320, Math.min(w, 1600)) : defaultW);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onMove = (e: MouseEvent) => {
      if (!resizing.current) return;
      // สเปกหัวข้อ 0: ต่ำสุด 400 (drawer เล็กที่ตั้งต่ำกว่านั้นได้ถึงค่าเริ่มของมัน) · สูงสุด ~80% ของจอ
      const w = Math.round(Math.max(Math.min(400, defaultW), Math.min(window.innerWidth - e.clientX, Math.max(400, window.innerWidth * 0.8))));
      widthRef.current = w;
      setExpanded(false);
      setWidth(w);
    };
    const onUp = () => {
      if (!resizing.current) return;
      resizing.current = false;
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      if (prefKey.current) setLayoutPref(prefKey.current, { w: widthRef.current });
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    return () => { document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseup", onUp); };
  }, [open]);

  const resetWidth = () => {
    setExpanded(false);
    setWidth(defaultW);
    if (prefKey.current) setLayoutPref(prefKey.current, null);
    try { localStorage.removeItem(legacyKey); } catch { /* ignore */ }
  };

  const handleClose = useCallback(() => {
    if (hasUnsavedChanges) {
      setShowUnsavedWarning(true);
    } else {
      onClose();
    }
  }, [hasUnsavedChanges, onClose]);

  const isTopEsc = useEscTop(open);
  useEffect(() => {
    if (!open) { setShowUnsavedWarning(false); return; }
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && isTopEsc()) { e.preventDefault(); handleClose(); }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, handleClose]);

  const backdropDismiss = useBackdropDismiss(handleClose);

  if (!mounted || !open) return null;

  return createPortal(
    <div className={`fixed inset-0 z-50 flex${backdrop === "none" ? " pointer-events-none" : ""}`}>
      {/* Backdrop */}
      {backdrop !== "none" && <div
        data-tm-backdrop=""
        className="absolute inset-0 bg-black/50"
        {...backdropDismiss}
      />}

      {/* Drawer panel (from right) — F22: resizable width */}
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal={backdrop !== "none"} aria-label={title} data-tm-pop="drawer"
        className="pointer-events-auto relative ml-auto flex flex-col bg-white shadow-2xl h-full outline-none border-l border-slate-200"
        style={{ width: expanded ? (expandWidths ? expandWidths[1] : "80vw") : width, maxWidth: "100vw" }}>
        {/* F22: resize handle (ขอบซ้าย) */}
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            resizing.current = true;
            document.body.style.userSelect = "none";
            document.body.style.cursor = "ew-resize";
          }}
          onDoubleClick={resetWidth}
          className="absolute left-0 top-0 h-full w-1.5 cursor-ew-resize bg-transparent hover:bg-orange-300 active:bg-orange-400 transition-colors z-10 group"
          title={tr("ลากเพื่อปรับความกว้าง (จำไว้ให้ครั้งหน้า) · ดับเบิลคลิก = คืนความกว้างเดิม", "Drag to resize (remembered) · double-click = reset width")}
        >
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-8 rounded-full bg-slate-300 group-hover:bg-orange-400" />
        </div>
        {/* Unsaved changes guard */}
        <UnsavedChangesDialog
          open={showUnsavedWarning}
          onStay={() => setShowUnsavedWarning(false)}
          onLeave={() => { setShowUnsavedWarning(false); onClose(); }}
        />

        {/* Header — มือถือ (< sm) ขอบแคบ + ชื่อยาวตัดบรรทัดเดียว (เจ้าของขอ 2026-11-12 "drawer เป็น phone responsive") */}
        <div data-tm-pop-head="" className={`flex items-start justify-between px-3 pt-3 pb-2 sm:px-6 sm:pt-5 sm:pb-4 ${tabs && tabs.length > 0 && onTabChange ? "sm:pb-2" : "border-b border-slate-100"}`}>
          <div className="min-w-0">
            {subtitle && <div className="text-xs text-slate-500 truncate">{subtitle}</div>}
            <h2 className="text-base font-semibold text-slate-900 truncate sm:whitespace-normal">{title}</h2>
            {description && <p className="text-sm text-slate-500 mt-0.5">{description}</p>}
            {badges && <div className="mt-1 flex flex-wrap items-center gap-1.5">{badges}</div>}
          </div>
          <div className="ml-2 sm:ml-4 flex-shrink-0 flex items-center gap-1">
            {headerActions?.()}
            {nav && <DrawerNavButtons nav={nav} />}
            {expandable && (
              <button type="button" onClick={() => setExpanded((v) => !v)}
                className="hidden sm:inline-flex p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                title={expanded ? tr("ย่อกลับ", "Restore width") : (expandWidths ? tr(`ขยาย (${expandWidths[1]}px)`, `Expand (${expandWidths[1]}px)`) : tr("ขยายเต็ม (80% ของจอ)", "Expand (80% of screen)"))}
                aria-label={expanded ? tr("ย่อกลับ", "Restore width") : tr("ขยายเต็ม", "Expand")}>
                {expanded ? <IconShrink /> : <IconExpand />}
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label={tr("ปิด", "Close")}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <IconX />
            </button>
          </div>
        </div>

        {tabs && tabs.length > 0 && onTabChange && (
          <div className="px-1 sm:px-3 border-b border-slate-100">
            <DrawerTabs tabs={tabs} active={activeTab ?? tabs[0].key} onChange={onTabChange} fill={tabsFill} />
          </div>
        )}

        {/* Body — แถบเลื่อนอยู่ขอบนอก ไม่ดันเนื้อหาไปมา (scrollbar-gutter) */}
        {bodyFlush ? <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
          : <div className="flex-1 overflow-y-auto [scrollbar-gutter:stable] px-3 py-3 sm:px-6 sm:py-5">{children}</div>}

        {/* Footer */}
        {footer && (
          <div className="px-3 py-2 sm:px-6 sm:py-4 border-t border-slate-100 flex items-center justify-end gap-2 flex-wrap">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

// ---- DrawerShell — "โครง" drawer กลาง สำหรับ drawer ที่ออกแบบหัว/เนื้อหาเอง ----

export interface DrawerShellProps {
  /** ค่าเริ่ม true — ส่ง false = ไม่แสดง */
  open?: boolean;
  /** กดพื้นหลัง / Esc → เรียกตัวนี้ (ใส่ด่าน "ยังไม่บันทึก" ของตัวเองไว้ในนี้ได้) */
  onClose: () => void;
  /** ความกว้าง (px หรือ CSS) — เช่นจาก useDrawerResize · ไม่ส่ง = ใช้ความกว้างจาก className */
  width?: number | string;
  /** class เพิ่มให้แผง เช่น "w-[600px]" หรือสีพื้น */
  className?: string;
  /** style เพิ่มให้แผง (เช่น สีพื้นจากธีม) */
  style?: React.CSSProperties;
  closeOnBackdrop?: boolean;
  closeOnEsc?: boolean;
  /**
   * ค่าเริ่ม true = พื้นหลังมืด กดพื้นหลังปิด (แบบเดิม)
   * false = "ลิ้นชักข้างหน้า" ไม่มืดพื้นหลัง · หน้าข้างหลังยังกด/เลื่อนได้ (เช่น แผนผังการทำงาน: เปิดลิ้นชักค้างแล้วกดกล่องอื่นต่อ)
   *   ปิดด้วยปุ่มของตัวเอง / Esc เท่านั้น · ปิดแล้วรีเฟรชหน้าข้างหลังเฉพาะเมื่อมีการบันทึก (ไม่รีเฟรชทุกครั้งแบบโหมดมืด)
   */
  modal?: boolean;
  children: React.ReactNode;
}

/**
 * DrawerShell (ของกลาง) — แผงเลื่อนจากขวา "เฉพาะโครง": พื้นหลังมืด · portal ขึ้นบนสุด · Esc ปิด (เฉพาะชั้นบนสุด)
 * · กด/ลากพื้นหลังแบบตั้งใจเท่านั้นถึงปิด · มือถือกว้างเต็มจอ — ส่วนหัว/เนื้อหา/ปุ่ม ให้ผู้ใช้วางเองทั้งหมด
 * ใช้กับ drawer ที่มีดีไซน์หัวเฉพาะ (drawer งาน/คอนเทนต์/แคมเปญ ฯลฯ) แทนการเขียน `fixed inset-0` เองทุกไฟล์
 * ถ้าหัว/ท้ายแบบมาตรฐานพอ → ใช้ <Drawer> (มีหัว ปุ่มปิด ลากขยาย จำขนาด ด่านยังไม่บันทึก ให้ครบ)
 * Esc ตอนกำลังพิมพ์ในช่องกรอก = ไม่ปิด (กันพิมพ์หาย — ช่องนั้นใช้ Esc ยกเลิกของตัวเองได้)
 */
export function DrawerShell({ open = true, onClose, width, className = "", style, closeOnBackdrop = true, closeOnEsc = true, modal = true, children }: DrawerShellProps) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  useDrawerFocus(open && mounted && modal, panelRef);
  useEffect(() => { setMounted(true); }, []);
  useRefreshOnClose(open, modal);   // ปิด drawer = หน้าข้างล่างโหลดใหม่ทุกครั้ง (ไม่มืดพื้นหลัง = เฉพาะเมื่อมีการบันทึก)
  const isTopEsc = useEscTop(open);
  useEffect(() => {
    if (!open || !closeOnEsc) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !isTopEsc()) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, closeOnEsc, onClose, isTopEsc]);
  const backdropDismiss = useBackdropDismiss(closeOnBackdrop ? onClose : undefined);

  if (!mounted || !open) return null;
  return createPortal(
    <div className={`fixed inset-0 z-50 flex ${modal ? "" : "pointer-events-none"}`}>
      {modal && <div data-tm-backdrop="" className="absolute inset-0 bg-black/20" {...backdropDismiss} />}
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal={modal} data-tm-pop="drawer" className={`outline-none relative ml-auto h-full max-w-[100vw] sm:max-w-[97vw] bg-white shadow-2xl flex flex-col border-l border-slate-200 ${modal ? "" : "pointer-events-auto"} ${className}`}
        style={{ ...(width !== undefined ? { width } : {}), ...style }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body
  );
}

// ---- Approve/Reject Dialog ----

export interface ApprovalDialogProps {
  open: boolean;
  onClose: () => void;
  onApprove: (comment?: string) => void;
  onReject: (reason: string) => void;
  documentLabel: string;
  loading?: boolean;
}

export function ApprovalDialog({
  open,
  onClose,
  onApprove,
  onReject,
  documentLabel,
  loading = false,
}: ApprovalDialogProps) {
  const [mode, setMode] = useState<"choose" | "reject">("choose");
  const [comment, setComment] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [mounted, setMounted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  useRefreshOnClose(open);

  useEffect(() => {
    if (!open) { setMode("choose"); setComment(""); setRejectReason(""); }
  }, [open]);

  const backdropDismiss = useBackdropDismiss(onClose);

  if (!mounted || !open) return null;

  return createPortal(
    <div data-erp-modal className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div data-tm-backdrop="" className="absolute inset-0 bg-black/50" {...backdropDismiss} />
      <div data-tm-pop="modal" className="relative w-full max-w-md bg-white rounded-xl shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="p-6">
          {mode === "choose" ? (
            <>
              <h3 className="font-semibold text-slate-900 text-base mb-1">{tr("อนุมัติเอกสาร", "Approve document")}</h3>
              <p className="text-sm text-slate-500 mb-5">{documentLabel}</p>

              <div className="mb-4">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  {tr("หมายเหตุ (ไม่บังคับ)", "Note (optional)")}
                </label>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={tr("ระบุหมายเหตุหรือเงื่อนไขการอนุมัติ...", "Add a note or approval conditions...")}
                  rows={3}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={onClose}
                  className="flex-1 h-9 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  {tr("ยกเลิก", "Cancel")}
                </button>
                <button
                  onClick={() => setMode("reject")}
                  className="flex-1 h-9 text-sm font-medium text-red-600 border border-red-200 rounded-lg hover:bg-red-50"
                >
                  {tr("ปฏิเสธ", "Reject")}
                </button>
                <button
                  onClick={() => onApprove(comment)}
                  disabled={loading}
                  className="flex-1 h-9 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 flex items-center justify-center gap-1"
                >
                  {loading && <IconLoader />}
                  {tr("อนุมัติ", "Approve")}
                </button>
              </div>
            </>
          ) : (
            <>
              <h3 className="font-semibold text-slate-900 text-base mb-1">{tr("ปฏิเสธเอกสาร", "Reject document")}</h3>
              <p className="text-sm text-slate-500 mb-4">{documentLabel}</p>

              <div className="mb-4">
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  {tr("เหตุผลที่ปฏิเสธ", "Reason for rejection")} <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder={tr("ระบุเหตุผลที่ปฏิเสธ...", "Enter the reason for rejection...")}
                  rows={3}
                  className="w-full px-3 py-2 text-sm border border-red-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
                  autoFocus
                />
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => setMode("choose")}
                  className="flex-1 h-9 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  {tr("กลับ", "Back")}
                </button>
                <button
                  onClick={() => onReject(rejectReason)}
                  disabled={!rejectReason.trim() || loading}
                  className="flex-1 h-9 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 flex items-center justify-center gap-1"
                >
                  {loading && <IconLoader />}
                  {tr("ยืนยันการปฏิเสธ", "Confirm rejection")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

// แผ่นเลื่อนจากล่าง (มือถือ) — ไฟล์แยก ไม่ให้ index ใหญ่ขึ้น
export { BottomSheet } from "./bottom-sheet";
export { DrawerSection, DrawerRow, DrawerTabs, DrawerFooterBar, type DrawerTabDef, type DrawerMoreAction } from "./drawer-parts";
