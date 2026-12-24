"use client";
/**
 * useHeartSync — ส่งหัวใจของเครื่องนี้ให้ทีมงานเองหลังหยุดกด 2 วินาที (แทนปุ่ม "ส่งคำตอบ" · เจ้าของเลือก 2026-12-24)
 *   ส่งทั้งชุดทับของเดิม · ทีละครั้ง (กดระหว่างส่ง = ส่งรอบถัดไป) · พับจอ/สลับแอป = ส่งทันที · ค้างส่งจำใน draft.dirty เปิดหน้าใหม่ส่งต่อ
 */
import { useCallback, useEffect, useRef, useState } from "react";

const WAIT_MS = 2000;
export type HeartSync = { state: "idle" | "sending" | "sent" } | { state: "error"; message: string };

export function useHeartSync({ dirty, value, send, onSent }: {
  dirty: boolean;
  /** เปลี่ยนตัวอ้างอิงเมื่อหัวใจหรือชื่อเปลี่ยนเท่านั้น */
  value: { liked: Record<string, string>; name: string };
  /** ไม่มี = โหมดดูตัวอย่าง */
  send?: (value: { liked: Record<string, string>; name: string }) => Promise<void>;
  onSent: () => void;
}): { status: HeartSync; retry: () => void } {
  const [status, setStatus] = useState<HeartSync>({ state: "idle" });
  const now = useRef({ dirty, value, send, onSent });
  now.current = { dirty, value, send, onSent };
  const busy = useRef(false);
  const flush = useCallback(async () => {
    if (busy.current || !now.current.send || !now.current.dirty) return;
    busy.current = true; setStatus({ state: "sending" });
    try {
      for (;;) {
        const sent = now.current.value;
        await now.current.send(sent);
        if (now.current.value === sent) break;   // ระหว่างส่งมีการกดเพิ่ม → ส่งชุดล่าสุดต่อ
      }
      now.current.onSent(); setStatus({ state: "sent" });
    } catch (e) { setStatus({ state: "error", message: e instanceof Error ? e.message : "" }); }
    finally { busy.current = false; }
  }, []);
  useEffect(() => {
    if (!dirty || !send) return;
    const timer = setTimeout(() => void flush(), WAIT_MS);
    return () => clearTimeout(timer);
  }, [dirty, value, send, flush]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") void flush(); }, online = () => void flush();
    document.addEventListener("visibilitychange", hide); window.addEventListener("online", online);
    return () => { document.removeEventListener("visibilitychange", hide); window.removeEventListener("online", online); };
  }, [flush]);
  useEffect(() => {
    if (status.state !== "sent") return;
    const timer = setTimeout(() => setStatus({ state: "idle" }), 2600);
    return () => clearTimeout(timer);
  }, [status]);
  return { status, retry: () => void flush() };
}
