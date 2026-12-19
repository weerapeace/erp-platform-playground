"use client";

/**
 * 🎯 useScanFocus + ScanReadyBadge — ของกลาง: "เปิดหน้าที่มีช่องสแกน = เคอร์เซอร์อยู่ในช่องยิงเลย" (เจ้าของสั่ง 2026-12-01)
 *   เจ้าของเลือก: ใช้กับ สแกนรับคืน · สถานีแพ็ค · นับสต๊อก · POS · /scan + ข้อเสนอ 1-4
 *   1) กดปุ่มอื่นเสร็จ / สลับหน้าต่างกลับมา / ปิดป๊อป → เคอร์เซอร์กลับช่องยิงเอง
 *      ไม่แย่งตอนพิมพ์ช่องอื่น (input/textarea/select/contenteditable) · ไม่แย่งตอนมีป๊อปที่ช่องนี้ไม่ได้อยู่ข้างใน
 *   2) ป้าย "พร้อมยิง" (เขียว) / "เคอร์เซอร์หลุด — คลิกเพื่อกลับ" (เหลือง) = <ScanReadyBadge>
 *   3) ยิงได้แม้เคอร์เซอร์หลุด = ใช้คู่ useScanGun (ของกลางเดิม)
 *   4) กด Esc ในช่องที่มีตัวหนังสือ = ล้างช่อง (onEscape) แล้วอยู่พร้อมยิง · ช่องว่างกด Esc = ปล่อยให้ป๊อปปิดตามปกติ
 *   มือถือ (จอแคบ) = ไม่ใส่เคอร์เซอร์เอง กันคีย์บอร์ดเด้งบังจอ
 *
 * ใช้: const sf = useScanFocus(inputRef, { enabled: active, onEscape: () => setCode("") });
 *      <input ref={inputRef} … />  <ScanReadyBadge state={sf} />
 * <ScanInput> ใช้ตัวนี้ในตัวแล้ว — หน้าที่ใช้ ScanInput ไม่ต้องเรียกเอง · ห้ามเขียนตัวคืนเคอร์เซอร์ซ้ำในหน้า
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Icon } from "@/components/icon";

const PHONE_QUERY = "(max-width: 767px)";
const isEditable = (a: Element | null) => {
  const el = a as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};
/** มีป๊อปเปิดอยู่ที่ช่องนี้ไม่ได้อยู่ข้างใน = ไม่แย่งเคอร์เซอร์ */
const blockedByModal = (el: HTMLElement) => [...document.querySelectorAll("[data-erp-modal]")].some((m) => !m.contains(el));

export type ScanFocusState = { active: boolean; ready: boolean; focus: () => void };

export function useScanFocus(ref: RefObject<HTMLInputElement | null>, opts: { enabled?: boolean; onEscape?: () => void; phoneQuery?: string } = {}): ScanFocusState {
  const { enabled = true, phoneQuery = PHONE_QUERY } = opts;
  const [active, setActive] = useState(false);   // ทำงานอยู่ (PC + เปิดใช้)
  const [ready, setReady] = useState(false);     // เคอร์เซอร์อยู่ในช่องยิงตอนนี้
  const esc = useRef(opts.onEscape);
  useEffect(() => { esc.current = opts.onEscape; }, [opts.onEscape]);

  const focus = useCallback(() => { ref.current?.focus({ preventScroll: true }); }, [ref]);

  useEffect(() => {
    const on = enabled && !window.matchMedia(phoneQuery).matches;   // อ่านจอจริงทันที (ไม่รอ state) กันคีย์บอร์ดมือถือเด้งตอนเปิดหน้า
    setActive(on);
    if (!on) { setReady(false); return; }
    const refocus = () => {
      const el = ref.current;
      if (!el || el.offsetParent === null || el.disabled || blockedByModal(el)) return;
      const a = document.activeElement;
      if (a && a !== document.body && a !== el && isEditable(a)) return;   // กำลังพิมพ์ช่องอื่น
      if (a !== el) el.focus({ preventScroll: true });
    };
    const later = () => window.setTimeout(refocus, 0);
    const track = () => window.setTimeout(() => setReady(!!ref.current && document.activeElement === ref.current), 0);
    const onKey = (e: KeyboardEvent) => {
      const el = ref.current;
      if (e.key !== "Escape" || !el || e.target !== el || !el.value) return;
      e.preventDefault(); e.stopPropagation();   // มีตัวหนังสือ = ล้างช่อง ไม่ปิดป๊อป
      esc.current?.();
    };
    refocus(); track();
    // ป๊อปปิด (ERPModal อยู่ใต้ body ตรง ๆ) → เคอร์เซอร์กลับช่องยิงเอง (เจ้าของสั่ง 2026-12-19: "ให้เคอร์เซอร์เด้งตรงนี้ตลอด")
    const mo = new MutationObserver((recs) => { if (recs.some((m) => [...m.removedNodes].some((n) => n instanceof HTMLElement && (n.hasAttribute("data-erp-modal") || !!n.querySelector("[data-erp-modal]"))))) later(); });
    mo.observe(document.body, { childList: true });
    window.addEventListener("focus", later);
    document.addEventListener("click", later);
    document.addEventListener("focusin", track);
    document.addEventListener("focusout", track);
    window.addEventListener("keydown", onKey, true);
    return () => {
      mo.disconnect();
      window.removeEventListener("focus", later);
      document.removeEventListener("click", later);
      document.removeEventListener("focusin", track);
      document.removeEventListener("focusout", track);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [enabled, phoneQuery, ref]);

  return { active, ready, focus };
}

/** ป้ายใต้ช่องยิง: พร้อมยิง / เคอร์เซอร์หลุด (กดเพื่อกลับ) · มือถือหรือปิดใช้ = ไม่แสดง */
export function ScanReadyBadge({ state, className = "" }: { state: ScanFocusState; className?: string }) {
  if (!state.active) return null;
  return state.ready ? (
    <span className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ${className}`}>
      <Icon name="circle-check" /> พร้อมยิง
    </span>
  ) : (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={state.focus}
      className={`inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100 ${className}`}>
      <Icon name="alert-triangle" /> เคอร์เซอร์หลุด — คลิกเพื่อกลับ
    </button>
  );
}
