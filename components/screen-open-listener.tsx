"use client";

// ============================================================
// ScreenOpenListener — แท็บ ERP รับคำสั่ง "เปิดหน้าบนจอ" จากผู้ช่วย (Claude/Codex/ChatGPT · ดู lib/screen-open)
//   วางครั้งเดียวใน app/layout (ใต้ AuthProvider + ToastProvider) — ไม่ต้องใส่ในแต่ละหน้า
//   เปิดหลายแท็บ → ทำแค่แท็บที่ใช้ล่าสุด (จำใน localStorage) · หน้าที่ฝังในกรอบ (iframe) ไม่ฟัง
//   แบบ A (เจ้าของเลือก 2026-12-06): เปลี่ยนหน้าให้เอง · ถ้ากำลังพิมพ์/เปิดป๊อปค้าง → ขึ้นปุ่ม "เปิด" ให้กดเอง (กันงานที่กรอกหาย)
// ============================================================
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { useAuthOptional } from "@/components/auth";
import { useToast } from "@/components/toast";
import { SCREEN_EVENT, SCREEN_TOPIC, safeInternalPath, type ScreenOpenPayload } from "@/lib/screen-open";
import { BOARD_CHANGED_DOM, BOARD_CHANGED_EVENT, type BoardChangedPayload } from "@/lib/board-live";

const ACTIVE_KEY = "erp_screen_active_tab";
const SEEN_KEY = "erp_screen_last_cmd";

const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* โหมดส่วนตัว */ } };

/** กำลังกรอกอะไรค้างอยู่ไหม — ป๊อปเปิดอยู่ หรือ เคอร์เซอร์อยู่ในช่องที่มีข้อความ */
function looksBusy(): boolean {
  if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return true;
  const a = document.activeElement as HTMLElement | null;
  if (!a) return false;
  if (a.isContentEditable) return true;
  if (a instanceof HTMLTextAreaElement) return a.value.trim().length > 0;
  if (a instanceof HTMLInputElement) return !["button", "submit", "checkbox", "radio", "range", "file"].includes(a.type) && a.value.trim().length > 0;
  return false;
}

export function ScreenOpenListener() {
  const auth = useAuthOptional();
  const userId = auth?.user?.id ?? null;
  const router = useRouter();
  const toast = useToast();
  const tabId = useRef(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const ref = useRef({ router, toast });
  ref.current = { router, toast };

  // แท็บที่ใช้ล่าสุด = แท็บที่รับคำสั่ง
  useEffect(() => {
    if (typeof window === "undefined" || window.self !== window.top) return;
    const mark = () => { if (document.visibilityState === "visible") lsSet(ACTIVE_KEY, tabId.current); };
    mark();
    window.addEventListener("focus", mark);
    document.addEventListener("visibilitychange", mark);
    return () => { window.removeEventListener("focus", mark); document.removeEventListener("visibilitychange", mark); };
  }, []);

  useEffect(() => {
    if (!userId || typeof window === "undefined" || window.self !== window.top) return;
    let cancelled = false;
    let ch: ReturnType<typeof supabaseBrowser.channel> | null = null;
    void (async () => {
      try { const { data } = await supabaseBrowser.auth.getSession(); const tok = data.session?.access_token; if (tok) await supabaseBrowser.realtime.setAuth(tok); } catch { /* ไม่มี token = ห้อง private เข้าไม่ได้ (ไม่เป็นไร) */ }
      if (cancelled) return;
      ch = supabaseBrowser.channel(SCREEN_TOPIC(userId), { config: { private: true, broadcast: { self: false } } });
      ch.on("broadcast", { event: SCREEN_EVENT }, (msg: { payload?: Partial<ScreenOpenPayload> }) => {
        const p = msg?.payload;
        const path = safeInternalPath(p?.path);
        if (!p || !path || !p.id) return;
        if (Date.now() - Number(p.at ?? 0) > 120_000) return;         // คำสั่งเก่าเกิน 2 นาที = ข้าม
        const active = lsGet(ACTIVE_KEY);
        if (active && active !== tabId.current) return;                // ให้แท็บที่ใช้ล่าสุดทำ
        if (lsGet(SEEN_KEY) === p.id) return;                          // กันทำซ้ำ
        lsSet(SEEN_KEY, p.id);
        const label = p.label || path;
        const by = p.by || "ผู้ช่วย";
        const { router: r, toast: t } = ref.current;
        if (looksBusy()) {
          t.action(`${by} ขอเปิดหน้า "${label}" — คุณกำลังกรอกข้อมูลอยู่`, "เปิด", () => r.push(path), { variant: "info", ms: 30_000 });
        } else {
          r.push(path);
          t.info(`${by} เปิดหน้า "${label}" ให้แล้ว`);
        }
      });
      // 🧭 ผู้ช่วยแก้กระดาน (ผังวางแผนระบบ) → บอกกระดานที่เปิดอยู่ในแท็บนี้ให้โหลดใหม่ (ทุกแท็บของผู้ใช้ ไม่ใช่แค่แท็บล่าสุด)
      ch.on("broadcast", { event: BOARD_CHANGED_EVENT }, (msg: { payload?: Partial<BoardChangedPayload> }) => {
        const p = msg?.payload;
        if (!p?.entity_type || !p.entity_id || Date.now() - Number(p.at ?? 0) > 120_000) return;
        window.dispatchEvent(new CustomEvent(BOARD_CHANGED_DOM, { detail: p }));
      });
      ch.subscribe();
    })();
    return () => { cancelled = true; if (ch) void supabaseBrowser.removeChannel(ch); };
  }, [userId]);

  return null;
}
