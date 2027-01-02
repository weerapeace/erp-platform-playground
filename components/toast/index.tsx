"use client";

/**
 * Toast กลาง (ของกลาง) — แจ้งสถานะลอยมุมขวาบน: สำเร็จ / ผิดพลาด / เตือน / ข้อมูล
 * ใช้ผ่าน useToast(): toast.success("บันทึกแล้ว") · toast.error("ลบไม่ได้: …")
 * - เด้งซ้อนได้หลายอัน, หายเองอัตโนมัติ (error อยู่นานกว่า), กดปิดได้
 * - มีปุ่มทำต่อได้ (เช่น ย้อนกลับ): toast.action("บันทึกแล้ว", "ย้อนกลับ", () => undo()) — อยู่ 10 วินาที นับถอยหลังบนปุ่ม
 * - ย้อนกลับหลังลบ/ย้าย: toast.undo("ลบแล้ว 3 รายการ", () => restore()) — ปุ่ม "ย้อนกลับ" นับถอยหลัง 5 วินาที
 *   (หน้าที่เรียกต้องส่งตัวย้อนกลับมาเอง เช่น ตั้ง is_active กลับเป็น true)
 * - ข้อความผิดพลาดมีปุ่ม "คัดลอกรายละเอียด" อัตโนมัติ (ข้อความ + หน้า + เวลา + เบราว์เซอร์)
 *   แนบรายละเอียดเทคนิคเพิ่มได้: toast.error("บันทึกไม่ได้", { details: err })
 * หน้าตา (เจ้าของเลือก 2026-12-19 แบบ B + 1, 2, 4): เม็ดยาเล็กเตี้ย · เรียงลงมาไม่ทับกัน เห็นสูงสุด 3 อัน (เกิน = "อีก N รายการ")
 *   ชี้เมาส์ = หยุดนับเวลาทุกอัน · ปัดขึ้น = ปิด (มือถือ) · ข้อความเดิมซ้ำ = รวมเป็นอันเดียว + ×N
 *   ตำแหน่ง/สี ตั้งที่ธีมกลาง (lib/erp-theme-chrome toast.position / style) — ค่าเริ่มกลางบน
 * วาง <ToastProvider> ครอบที่ root layout ครั้งเดียว
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { Icon } from "@/components/icon";
import { ensureSaveShortcutListener, setSaveShortcutNotice } from "@/lib/save-shortcut";

type Variant = "success" | "error" | "warning" | "info";
type ToastAction = { label: string; onClick: () => void };
type ToastItem = { id: number; msg: string; variant: Variant; action?: ToastAction; more?: ToastAction[]; until?: number; details?: string; count?: number };
/** เห็นพร้อมกันสูงสุดกี่อัน (เกิน = ป้าย "อีก N รายการ") — เจ้าของเลือกแบบ B 2026-12-19 */
export const TOAST_MAX_VISIBLE = 3;

export type ToastApi = {
  show: (msg: string, variant?: Variant) => void;
  success: (msg: string) => void;
  /** ผิดพลาด — มีปุ่ม "คัดลอกรายละเอียด" · details = รายละเอียดเทคนิค (ไม่โชว์บนจอ แต่ติดไปตอนคัดลอก) */
  error: (msg: string, opts?: { details?: unknown }) => void;
  warning: (msg: string) => void;
  info: (msg: string) => void;
  /** แจ้ง + ปุ่มทำต่อ (เช่น "ย้อนกลับ") — ค่าเริ่ม: สีสำเร็จ อยู่ 10 วินาที */
  /** more = ปุ่มเพิ่มเติมต่อท้าย (เช่น [เปิดอัลบั้ม] [เปลี่ยนชื่อ]) — ปุ่มหลัก (label) นับถอยหลัง */
  action: (msg: string, label: string, onClick: () => void, opts?: { variant?: Variant; ms?: number; more?: ToastAction[] }) => void;
  /** แจ้งหลังลบ/ย้าย + ปุ่ม "ย้อนกลับ" นับถอยหลัง (ค่าเริ่ม 5 วินาที) — onUndo = ตัวย้อนกลับที่หน้าส่งมาเอง */
  undo: (msg: string, onUndo: () => void | Promise<void>, opts?: { ms?: number; label?: string }) => void;
};

export type ToastVariant = Variant;
/** รูปแบบ pushToast("success", "บันทึกแล้ว") — ส่งต่อเป็น prop ให้ลูก ๆ ได้ */
export type PushToast = (type: ToastVariant, msg: string) => void;

/** เวลาปุ่มย้อนกลับ (มิลลิวินาที) */
export const UNDO_MS = 5000;

/** แปลงรายละเอียดผิดพลาด (Error / object / string) เป็นข้อความ */
export function detailText(d: unknown): string {
  if (d == null) return "";
  if (typeof d === "string") return d;
  if (d instanceof Error) return d.stack || d.message;
  try { return JSON.stringify(d, null, 2); } catch { return String(d); }
}

/** ข้อความที่คัดลอกไปส่งทีมช่วยแก้: ข้อความ + รายละเอียด + หน้า + เวลา + เบราว์เซอร์ */
export function buildErrorReport(msg: string, details?: string, env?: { url?: string; at?: Date; ua?: string }): string {
  const url = env?.url ?? (typeof location !== "undefined" ? location.href : "");
  const ua = env?.ua ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const at = (env?.at ?? new Date()).toLocaleString("th-TH", { hour12: false });
  return [
    tr("ข้อผิดพลาด: ", "Error: ") + msg,
    details ? tr("รายละเอียด:\n", "Details:\n") + details : "",
    url ? tr("หน้า: ", "Page: ") + url : "",
    tr("เวลา: ", "Time: ") + at,
    ua ? tr("เบราว์เซอร์: ", "Browser: ") + ua : "",
  ].filter(Boolean).join("\n");
}

const ToastCtx = createContext<ToastApi | null>(null);

const NOOP: ToastApi = { show: () => {}, success: () => {}, error: () => {}, warning: () => {}, info: () => {}, action: () => {}, undo: () => {} };
export function useToast(): ToastApi {
  return useContext(ToastCtx) ?? NOOP;   // fallback no-op ถ้าอยู่นอก provider (กันพัง)
}

/** ตัวช่วยสำหรับหน้าที่ใช้รูปแบบ pushToast(type, msg) อยู่แล้ว — แสดงผ่าน toast กลางตัวเดียวกัน (ไม่ต้องทำกองแจ้งเตือนเองในหน้า) */
export function usePushToast(): PushToast {
  const toast = useToast();
  return useCallback((type: ToastVariant, msg: string) => toast.show(msg, type), [toast]);
}

/** เลขวินาทีที่เหลือบนปุ่มทำต่อ */
function Countdown({ until }: { until: number }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  return <span className="ml-1 tabular-nums opacity-70">({s})</span>;
}

function CopyDetailsButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" title={tr("คัดลอกรายละเอียดไปส่งทีมช่วยแก้", "Copy the details to send to our team")}
      onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(text).then(() => setDone(true), () => {}); }}
      className="-my-1 flex-shrink-0 rounded-md bg-white/20 px-2 py-1 text-[12px] font-semibold hover:bg-white/30">
      {done ? tr("คัดลอกแล้ว", "Copied") : tr("คัดลอกรายละเอียด", "Copy details")}
    </button>
  );
}

const STYLE: Record<Variant, { bg: string; icon: string }> = {
  success: { bg: "bg-emerald-600", icon: "i:circle-check" },
  error:   { bg: "bg-red-600",     icon: "i:alert-circle" },
  warning: { bg: "bg-amber-500",   icon: "i:alert-triangle" },
  info:    { bg: "bg-slate-800",   icon: "i:info-circle" },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const idRef = useRef(0);
  const swipe = useRef<{ id: number; y: number } | null>(null);   // ปัดขึ้น = ปิด (ข้อเสนอ 2)
  useEffect(() => { setMounted(true); }, []);

  // ตัวนับเวลาต่ออัน — หยุดได้ตอนชี้เมาส์ (ข้อเสนอ 1)
  const timers = useRef(new Map<number, { h: ReturnType<typeof setTimeout> | null; end: number; left: number }>());
  const paused = useRef(false);
  const itemsRef = useRef<ToastItem[]>([]);
  useEffect(() => { itemsRef.current = items; }, [items]);
  const remove = useCallback((id: number) => {
    const tm = timers.current.get(id); if (tm?.h) clearTimeout(tm.h); timers.current.delete(id);
    setItems((p) => p.filter((t) => t.id !== id));
  }, []);
  const arm = useCallback((id: number, life: number) => {
    const old = timers.current.get(id); if (old?.h) clearTimeout(old.h);
    const tm = { h: null as ReturnType<typeof setTimeout> | null, end: Date.now() + life, left: life };
    if (!paused.current) tm.h = setTimeout(() => remove(id), life);
    timers.current.set(id, tm);
  }, [remove]);
  const pause = useCallback(() => {
    if (paused.current) return; paused.current = true;
    for (const tm of timers.current.values()) { if (tm.h) clearTimeout(tm.h); tm.h = null; tm.left = Math.max(800, tm.end - Date.now()); }
  }, []);
  const resume = useCallback(() => {
    if (!paused.current) return; paused.current = false;
    const now = Date.now();
    for (const [id, tm] of timers.current) { tm.end = now + tm.left; tm.h = setTimeout(() => remove(id), tm.left); }
    setItems((p) => p.map((t) => (t.until ? { ...t, until: timers.current.get(t.id)?.end ?? t.until } : t)));   // นับถอยหลังบนปุ่มเดินต่อจากที่หยุด
  }, [remove]);
  useEffect(() => () => { for (const tm of timers.current.values()) if (tm.h) clearTimeout(tm.h); }, []);

  const show = useCallback((msg: string, variant: Variant = "info", action?: ToastAction, ms?: number, more?: ToastAction[], details?: string) => {
    if (!msg) return;
    const life = ms ?? (action ? 10000 : variant === "error" ? 6000 : 3500);
    // ข้อความเดิมซ้ำ (ไม่มีปุ่ม) = รวมเป็นอันเดียว + ×N แล้วนับเวลาใหม่ (ข้อเสนอ 4)
    if (!action && !more?.length) {
      const dup = itemsRef.current.find((t) => t.msg === msg && t.variant === variant && !t.action && !t.more?.length);
      if (dup) {
        setItems((p) => p.map((t) => (t.id === dup.id ? { ...t, count: (t.count ?? 1) + 1, details: details ?? t.details } : t)));
        arm(dup.id, life);
        return;
      }
    }
    // มีปุ่ม (เช่น ย้อนกลับ) + ข้อความ/ปุ่มเดิมซ้ำ = แทนที่อันเดิม ไม่ซ้อน (กันลากสไลเดอร์/ตัวเลือกสีแล้วเด้งทุกขยับ — เจ้าของสั่ง 2026-12-19 "ระวังสไลเดอร์ทั้งระบบ")
    //   ปุ่มใหม่ใช้ตัวล่าสุด · ตัวที่เรียก undo ควรจำค่า "ก่อนเริ่มลาก" เอง (ดูกติกา ลากเสร็จค่อยบันทึก)
    if (action) {
      const same = itemsRef.current.find((t) => t.msg === msg && t.variant === variant && t.action?.label === action.label);
      if (same) {
        setItems((p) => p.map((t) => (t.id === same.id ? { ...t, action, more, details, count: (t.count ?? 1) + 1, until: Date.now() + life } : t)));
        arm(same.id, life);
        return;
      }
    }
    const id = ++idRef.current;
    setItems((p) => [...p, { id, msg, variant, action, more, details, until: action ? Date.now() + life : undefined }]);
    arm(id, life);
  }, [arm]);

  const api = useMemo<ToastApi>(() => ({
    show: (m, v) => show(m, v),
    success: (m) => show(m, "success"),
    error:   (m, o) => show(m, "error", undefined, undefined, undefined, o?.details == null ? undefined : detailText(o.details)),
    warning: (m) => show(m, "warning"),
    info:    (m) => show(m, "info"),
    action:  (m, label, onClick, o) => show(m, o?.variant ?? "success", { label, onClick }, o?.ms, o?.more),
    undo:    (m, onUndo, o) => show(m, "success", { label: o?.label ?? tr("ย้อนกลับ", "Undo"), onClick: () => { void onUndo(); } }, o?.ms ?? UNDO_MS),
  }), [show]);

  // Ctrl+S ทั้งระบบ (lib/save-shortcut): ติดตัวฟังครั้งเดียว → ป๊อปกลางที่มีปุ่ม "บันทึก" กด Ctrl+S ได้เลย
  // กดตอนยังไม่มีอะไรให้บันทึก / ป๊อปมีปุ่มบันทึกหลายปุ่ม → แจ้งมุมจอ (ไม่เงียบ)
  const t = useT();
  useEffect(() => {
    ensureSaveShortcutListener();
    setSaveShortcutNotice((kind) => show(kind === "nothing"
      ? t("ยังไม่มีอะไรให้บันทึก", "Nothing to save yet")
      : t("ป๊อปนี้มีปุ่มบันทึกหลายปุ่ม — กดปุ่มที่ต้องการเอง", "This popup has several save buttons — click the one you want"), "info", undefined, 2500));
    return () => setSaveShortcutNotice(null);
  }, [show, t]);

  return (
    <ToastCtx.Provider value={api}>
      {children}
      {mounted && createPortal(
        <div data-tm-toasts="" onMouseEnter={pause} onMouseLeave={resume}
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[300] flex flex-col items-center gap-1.5 w-max max-w-[92vw]">
          {items.slice(-TOAST_MAX_VISIBLE).map((t) => {
            // ปุ่ม 2 ปุ่มขึ้นไป → วางแถวใหม่ใต้ข้อความ (วางข้าง ๆ แล้วข้อความถูกบีบเหลือคำละบรรทัด — 2026-12-01)
            const stacked = !!t.action && (t.more?.length ?? 0) > 0;
            const btnCls = `${stacked ? "" : "-my-0.5 "}flex-shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-[12px] font-semibold hover:bg-white/30`;
            const buttons = (
              <>
                {t.action && (
                  <button type="button" onClick={(e) => { e.stopPropagation(); remove(t.id); t.action!.onClick(); }} className={btnCls}>
                    {t.action.label}{t.until ? <Countdown until={t.until} /> : null}
                  </button>
                )}
                {t.more?.map((a) => (
                  <button key={a.label} type="button" onClick={(e) => { e.stopPropagation(); remove(t.id); a.onClick(); }} className={btnCls}>{a.label}</button>
                ))}
              </>
            );
            return (
              <div key={t.id} onClick={() => remove(t.id)} data-tm-toast={t.variant} role="status"
                onTouchStart={(e) => { swipe.current = { id: t.id, y: e.touches[0].clientY }; }}
                onTouchMove={(e) => { const sw = swipe.current; if (sw?.id === t.id && e.touches[0].clientY - sw.y < -28) { swipe.current = null; remove(t.id); } }}
                className={`${STYLE[t.variant].bg} text-white text-[13px] leading-snug pl-3 pr-2.5 py-1.5 ${stacked ? "rounded-2xl" : "rounded-full"} shadow-lg flex flex-wrap items-center gap-x-2 gap-y-1 cursor-pointer animate-[toastDrop_0.18s_ease-out] max-w-md`}>
                <Icon value={STYLE[t.variant].icon} className="flex-shrink-0" />
                <span className="flex-1 min-w-0 break-words">{t.msg}</span>
                {(t.count ?? 1) > 1 && <span className="flex-shrink-0 rounded-full bg-white/25 px-1.5 text-[11px] font-semibold tabular-nums">×{t.count}</span>}
                {!stacked && t.action && buttons}
                {t.variant === "error" && <CopyDetailsButton text={buildErrorReport(t.msg, t.details)} />}
                {!stacked && !t.action && buttons}
                <Icon value="i:x" className="opacity-60 flex-shrink-0" />
                {stacked && <div className="basis-full flex flex-wrap gap-2 pl-6">{buttons}</div>}
              </div>
            );
          })}
          {items.length > TOAST_MAX_VISIBLE && (
            <span className="rounded-full bg-slate-800/80 px-2.5 py-0.5 text-[11px] text-white shadow">{t("อีก", "+")} {items.length - TOAST_MAX_VISIBLE} {t("รายการ", "more")}</span>
          )}
          <style>{"html[data-tm-toast-pos=top-right] [data-tm-toasts],html[data-tm-toast-pos=bottom-right] [data-tm-toasts]{left:auto;right:1rem;transform:none;align-items:flex-end}@keyframes toastDrop{from{opacity:0;transform:translateY(-10px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){[data-tm-toast]{animation:none!important}}"}</style>
        </div>,
        document.body,
      )}
    </ToastCtx.Provider>
  );
}
