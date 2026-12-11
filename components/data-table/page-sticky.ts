"use client";

/**
 * หัวตาราง/แถวรวมค้าง แบบ "เลื่อนทั้งหน้า" ของตารางกลาง (DataTable stickyMode="page")
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย v2 · ตารางกลาง: ล็อกหัวตาราง · แบบ A)
 *   ไม่มีกรอบเลื่อนซ้อน: ทั้งหน้าเลื่อน · แถบเครื่องมือ (CSS sticky) + หัวคอลัมน์ติดใต้แถบเมนูบนสุด · แถว "รวม" ติดขอบล่างจอ
 * ทำไมใช้โค้ดช่วยแทน CSS sticky อย่างเดียว: ตารางต้องเลื่อนซ้าย-ขวาได้ (overflow-x) → กรอบนั้นกลายเป็นที่เลื่อนของ sticky
 *   หัวตารางเลยไม่ค้างกับหน้า · วิธีนี้เลื่อน (translateY) ช่องหัว/ช่องรวมตามระยะเลื่อนของหน้าแทน — คอลัมน์ซ้ายที่ล็อกยังใช้ sticky left ได้ตามปกติ
 *   แถบเมนูบนสุด = ทุกตัวที่ติด data-shell-topbar (playground-shell) · แถบเมนูล่างมือถือ = nav[data-shell-chrome] ที่ fixed ล่างจอ
 *   ทำงานใน requestAnimationFrame ครั้งเดียวต่อเฟรม · แตะแค่ช่องหัว/ช่องรวม (ไม่กี่สิบช่อง) แม้ตารางหลายร้อยแถวก็ไม่กระตุก
 */
import { useEffect, type RefObject } from "react";

const STUCK_CLASS = "dt-head-stuck";

/** ขอบล่างของแถบเมนูบนสุดที่ค้างอยู่บนจอตอนนี้ (px จากบนจอ) — ใช้ร่วมกับแถบเลื่อนหน้าที่ล็อกของ DataTable (โหมดสูงตามจำนวนแถว) */
export function topChromeBottom(): number {
  let b = 0;
  document.querySelectorAll<HTMLElement>("[data-shell-topbar]").forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || (cs.position !== "fixed" && cs.position !== "sticky")) return;
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.top <= 1) b = Math.max(b, r.bottom);
  });
  return b;
}
/** ความสูงแถบเมนูล่างของมือถือ (fixed ล่างจอ) */
function bottomChromeHeight(): number {
  let h = 0;
  document.querySelectorAll<HTMLElement>("nav[data-shell-chrome]").forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.position !== "fixed") return;
    const r = el.getBoundingClientRect();
    if (r.height > 0 && Math.abs(r.bottom - window.innerHeight) < 2) h = Math.max(h, r.height);
  });
  return h;
}

/**
 * เปิดใช้ = ตารางใน scrollRef (กรอบ overflow-x) ได้หัวค้าง + แถวรวมค้างตามการเลื่อนทั้งหน้า
 * rootRef = กล่องนอกสุดของตาราง (ตั้ง --dt-sticky-top ให้แถบเครื่องมือ ถ้าหน้าไม่ได้ตั้งเอง)
 */
export function usePageStickyTable(
  enabled: boolean, scrollRef: RefObject<HTMLElement | null>, rootRef: RefObject<HTMLElement | null>, toolbarRef: RefObject<HTMLElement | null>,
  /** foot=false → แถวรวมไม่ติดขอบล่างจอ (โหมด "สูงตามจำนวนแถว" ของ DataTable — เจ้าของไม่เลือกข้อนี้ 2026-12-11) */
  opts?: { foot?: boolean },
) {
  const foot = opts?.foot !== false;
  useEffect(() => {
    if (!enabled) return;
    const box = scrollRef.current;
    if (!box) return;
    let raf = 0;
    let ownTopVar = false;
    const apply = () => {
      raf = 0;
      const root = rootRef.current;
      const top = topChromeBottom();
      // แถบเครื่องมือติดใต้แถบเมนู — ถ้าหน้า (เช่น MasterCRUD) ตั้ง --dt-sticky-top เองแล้ว ใช้ค่าของหน้า
      if (root) {
        const inherited = !ownTopVar && getComputedStyle(root).getPropertyValue("--dt-sticky-top").trim();
        if (!inherited) { root.style.setProperty("--dt-sticky-top", `${top}px`); ownTopVar = true; }
      }
      const tb = toolbarRef.current;
      const tbRect = tb?.getBoundingClientRect();
      const stickTop = tbRect && tbRect.height > 0 ? Math.max(top, tbRect.bottom) : top;
      const table = box.querySelector("table");
      const thead = table?.querySelector("thead") as HTMLElement | null;
      const tfoot = table?.querySelector("tfoot") as HTMLElement | null;
      if (!table) return;
      const r = table.getBoundingClientRect();
      const headH = thead?.getBoundingClientRect().height ?? 0;
      const footH = tfoot?.getBoundingClientRect().height ?? 0;
      const room = Math.max(0, r.height - headH - footH);
      if (thead) {
        const off = Math.min(room, Math.max(0, stickTop - r.top));
        const v = off > 0.5 ? `translateY(${off}px)` : "";
        thead.querySelectorAll<HTMLElement>("th").forEach((th) => { if (th.style.transform !== v) th.style.transform = v; });
        thead.classList.toggle(STUCK_CLASS, off > 0.5);
      }
      if (tfoot && foot) {
        const viewBottom = window.innerHeight - bottomChromeHeight();
        const off = Math.max(-room, Math.min(0, viewBottom - r.bottom));
        const v = off < -0.5 ? `translateY(${off}px)` : "";
        tfoot.querySelectorAll<HTMLElement>("td").forEach((td) => { if (td.style.transform !== v) td.style.transform = v; });
        tfoot.classList.toggle(STUCK_CLASS, off < -0.5);
      }
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(apply); };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.addEventListener("resize", schedule);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(schedule) : null;
    ro?.observe(box);
    const mo = new MutationObserver(schedule);
    mo.observe(box, { childList: true, subtree: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      ro?.disconnect(); mo.disconnect();
      box.querySelectorAll<HTMLElement>("thead th, tfoot td").forEach((c) => { c.style.transform = ""; });
      if (ownTopVar) rootRef.current?.style.removeProperty("--dt-sticky-top");
    };
  }, [enabled, scrollRef, rootRef, toolbarRef, foot]);
}

/**
 * แบบเดียวกันสำหรับตารางที่หัวเป็นแถวเดียว (ตารางเล็ก MiniTable stickyHeader="page" · 2026-12-06 ศูนย์ออเดอร์)
 *   หัวคอลัมน์ (headRef) เลื่อนตามหน้าให้ติดใต้แถบเมนูบนสุด ไม่เลยแถวสุดท้ายของตาราง (boxRef = กรอบ overflow-x)
 */
export function usePageStickyHead(enabled: boolean, boxRef: RefObject<HTMLElement | null>, headRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!enabled) return;
    // กรอบตารางอาจยังไม่มีตอนเปิดหน้า (ตารางว่าง/กำลังโหลด) หรือถูกวาดใหม่ → หา ref ใหม่ทุกเฟรม แล้วผูกตัวสังเกตกับกรอบปัจจุบัน
    let raf = 0;
    let watched: HTMLElement | null = null;
    let lastHead: HTMLElement | null = null;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => schedule()) : null;
    const mo = new MutationObserver(() => schedule());
    const apply = () => {
      raf = 0;
      const box = boxRef.current, head = headRef.current;
      if (box !== watched) {
        ro?.disconnect(); mo.disconnect();
        watched = box;
        if (box) { ro?.observe(box); mo.observe(box, { childList: true }); }
      }
      lastHead = head;
      if (!box || !head) return;
      const r = box.getBoundingClientRect();
      const room = Math.max(0, r.height - head.offsetHeight - 2);
      const off = Math.min(room, Math.max(0, topChromeBottom() - r.top));
      const v = off > 0.5 ? `translateY(${off}px)` : "";
      if (head.style.transform !== v) head.style.transform = v;
      head.classList.toggle(STUCK_CLASS, off > 0.5);
    };
    function schedule() { if (!raf) raf = requestAnimationFrame(apply); }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.addEventListener("resize", schedule);
    // ตารางที่ยังไม่ขึ้น (กำลังโหลด) — เช็กซ้ำเบา ๆ จนเจอกรอบ
    const poll = window.setInterval(() => { if (boxRef.current !== watched) schedule(); }, 500);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearInterval(poll);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      ro?.disconnect(); mo.disconnect();
      if (lastHead) { lastHead.style.transform = ""; lastHead.classList.remove(STUCK_CLASS); }
    };
  }, [enabled, boxRef, headRef]);
}
