"use client";

/**
 * 🧩 ส่วนเสริม Chrome "ปกหนังสือ" ฝั่งหน้าเว็บ — รู้ว่าติดตั้งไหม + สั่ง "หาด้วยส่วนเสริม" + ฟังความคืบหน้า
 * ส่วนเสริมใส่ <html data-book-cover-ext="เวอร์ชัน"> และคุยผ่าน window.postMessage (extensions/book-cover-chrome/erp-bridge.js)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { EXT_DATA_ATTR, EXT_MSG_SOURCE } from "@/lib/book-ext";

export type BookExtEvent =
  | { type: "ack"; ok: boolean; error: string | null; series?: string }
  | { type: "run-start"; series: string; total: number }
  | { type: "run-progress"; series: string; done: number; total: number }
  | { type: "run-done"; series: string; found: number; total: number; undone?: number }
  | { type: "run-error"; series: string; error: string };

export function useBookExt(onEvent: (e: BookExtEvent) => void) {
  const [version, setVersion] = useState<string | null>(null);
  const cb = useRef(onEvent); cb.current = onEvent;

  useEffect(() => {
    const read = () => setVersion(document.documentElement.dataset[EXT_DATA_ATTR] ?? null);
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-book-cover-ext"] });
    const onMsg = (e: MessageEvent) => {
      if (e.source !== window || (e.data as { source?: string })?.source !== `${EXT_MSG_SOURCE}-ext`) return;
      cb.current(e.data as BookExtEvent);
    };
    window.addEventListener("message", onMsg);
    return () => { mo.disconnect(); window.removeEventListener("message", onMsg); };
  }, []);

  const findSeries = useCallback((series: string) => {
    window.postMessage({ source: EXT_MSG_SOURCE, type: "find-series", series }, window.location.origin);
  }, []);

  return { installed: !!version, version, findSeries };
}
