"use client";

/**
 * useUserPref — จำค่าตั้งของหน้าจอ "ต่อคน" (ค่าอะไรก็ได้ที่เป็น JSON เช่น รายการหมวดโปรด / โหมดที่เลือกไว้)
 *   • เก็บใน user_ui_prefs ผ่าน /api/user-prefs (เจ้าของเท่านั้น) → ตามไปทุกเครื่อง
 *   • cache localStorage → เปิดหน้าครั้งถัดไปได้ค่าเดิมเกือบทันที
 * ใช้: const [favs, setFavs] = useUserPref("website_sorter_favs", [] as string[], (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : null))
 *   - parse = ตรวจ/แปลงค่าที่อ่านมา (ผิดรูป = null → ใช้ fallback)
 *   - setValue(v) = เปลี่ยนทันที + บันทึก (ไม่ต้องกดบันทึก)
 * ค่าที่เป็น "มุมมองเริ่มต้น" (string จากชุดตัวเลือก) ใช้ useViewPref เดิม
 * หลายตัวในหน้าเดียวใช้ key เดียวกัน (เช่น สวิตช์ในเมนูโปรไฟล์ + ตัวที่ถูกเปิด/ปิด) → เปลี่ยนที่หนึ่ง อีกที่เปลี่ยนตามทันที
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";

const SYNC_EVENT = "erp:userpref";
type SyncDetail = { key: string; v: unknown; from: symbol };

/**
 * ถามค่าจากเซิร์ฟเวอร์ — หลายตัวในหน้าเดียวถาม key เดียวกันพร้อมกัน = ใช้คำขอเดียวร่วมกัน
 * (เดิม my_look ถูกถาม 6-8 ครั้งต่อหน้า แล้วเข้าคิวรอกันเอง) · ตอบแล้วลืมทันที ไม่จำค่าเก่า → ครั้งถัดไปได้ค่าล่าสุดเสมอ
 */
type PrefReply = { status: number; raw: unknown };
const inflight = new Map<string, Promise<PrefReply>>();
export function fetchUserPref(key: string): Promise<PrefReply> {
  const running = inflight.get(key);
  if (running) return running;
  const p: Promise<PrefReply> = apiFetch(`/api/user-prefs?key=${encodeURIComponent(key)}`)
    .then(async (r) => {
      if (r.status === 401) return { status: 401, raw: undefined };
      const j = await r.json();
      return { status: r.status, raw: (j?.value as { v?: unknown } | undefined)?.v };
    })
    .finally(() => { if (inflight.get(key) === p) inflight.delete(key); });
  inflight.set(key, p);
  return p;
}
/** กำลังบันทึกค่าใหม่ → คำขอที่ค้างอยู่ถือเป็นค่าเก่า ตัวที่เปิดทีหลังต้องถามใหม่ */
export function dropPendingUserPref(key: string): void { inflight.delete(key); }

export function useUserPref<T>(key: string, fallback: T, parse: (raw: unknown) => T | null): [T, (v: T) => void] {
  const lsKey = `userpref:${key}`;
  const [value, setValueState] = useState<T>(fallback);
  const touched = useRef(false); // ผู้ใช้เปลี่ยนเองแล้ว = ค่าจากเซิร์ฟเวอร์ที่มาทีหลังไม่ทับ
  const parseRef = useRef(parse);
  parseRef.current = parse;
  const fallbackRef = useRef(fallback);
  fallbackRef.current = fallback;
  const selfRef = useRef(Symbol("userpref"));

  // ตัวอื่นในหน้าเดียวกันเปลี่ยนค่า key นี้ → รับค่าตาม
  useEffect(() => {
    const onSync = (e: Event) => {
      const d = (e as CustomEvent<SyncDetail>).detail;
      if (!d || d.key !== key || d.from === selfRef.current) return;
      const v = parseRef.current(d.v);
      if (v === null) return;
      touched.current = true;
      setValueState(v);
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [key]);

  useEffect(() => {
    let cancel = false;
    touched.current = false;
    // เปลี่ยน key ระหว่างใช้งาน (เช่น คอม ↔ iPad) แล้ว key ใหม่ไม่มีค่าในเครื่อง = กลับเป็นค่าตั้งต้น (ไม่ใช่ค้างค่าของ key เดิม)
    let local: T | null = null;
    try {
      const raw = localStorage.getItem(lsKey);
      local = raw == null ? null : parseRef.current(JSON.parse(raw));
    } catch {
      /* ignore */
    }
    setValueState(local !== null ? local : fallbackRef.current);
    // เปิดหน้าแรก ๆ ระบบล็อกอินอาจยังไม่พร้อม (กำลังต่ออายุโทเคน) → ได้ 401 → ถามซ้ำ ไม่งั้นค่าในเครื่องที่เก่าค้างตลอด
    // (เจอจริง 2026-10-30: ป๊อปเตือนงานไม่ถามเลย เพราะค่าในเครื่องยังเป็น "ปิด" ทั้งที่เปิดแล้วจากเครื่อง/แท็บอื่น)
    let tries = 0;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const fetchServer = () => {
      fetchUserPref(key)
        .then(({ status, raw }) => {
          if (cancel) return;
          if (status === 401) {
            if (tries < 5) { tries += 1; retry = setTimeout(fetchServer, 2000 * tries); }
            return;
          }
          if (touched.current) return;
          if (raw === undefined) return;
          const v = parseRef.current(raw);
          if (v === null) return;
          setValueState(v);
          try {
            localStorage.setItem(lsKey, JSON.stringify(raw));
          } catch {
            /* ignore */
          }
        })
        .catch(() => {
          /* ignore — ใช้ค่าในเครื่อง */
        });
    };
    fetchServer();
    return () => {
      cancel = true;
      if (retry) clearTimeout(retry);
    };
  }, [key, lsKey]);

  const setValue = useCallback(
    (v: T) => {
      touched.current = true;
      dropPendingUserPref(key);
      setValueState(v);
      try {
        localStorage.setItem(lsKey, JSON.stringify(v));
      } catch {
        /* ignore */
      }
      window.dispatchEvent(new CustomEvent<SyncDetail>(SYNC_EVENT, { detail: { key, v, from: selfRef.current } }));
      void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, value: { v } }) }).catch(() => {
        /* ignore */
      });
    },
    [key, lsKey],
  );

  return [value, setValue];
}
