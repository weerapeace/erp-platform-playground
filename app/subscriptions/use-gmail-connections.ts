"use client";

/**
 * สถานะ "เชื่อม Gmail" ของกล่องเมลต่าง ๆ (ทะเบียน 🖥️ โปรไฟล์ Chrome) — ใช้ตัดสินว่าโชว์/กดปุ่ม "📥 ดึงจากเมล" ได้ไหม
 * ใช้ร่วม: พาเนลบิลที่ยังขาด + แผงบิลในฟอร์ม
 * โหลดใหม่เองเมื่อ: เชื่อม Gmail เสร็จในแท็บอื่น (lib/gmail-connect-client) · กลับมาที่แท็บนี้
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { extractEmail } from "@/lib/gmail-search";
import { onGmailConnected } from "@/lib/gmail-connect-client";

export type GmailStatus = { configured: boolean; connected: Set<string> };

export function useGmailConnections(enabled: boolean, refreshKey?: unknown) {
  const [gmail, setGmail] = useState<GmailStatus | null>(null);
  const load = useCallback(() => {
    apiFetch("/api/gmail/connections").then((r) => r.json()).then((j) => {
      if (j.error) return;
      const ok = ((j.data ?? []) as { email: string; last_error: string }[]).filter((c) => !c.last_error).map((c) => c.email.toLowerCase());
      setGmail({ configured: !!j.configured, connected: new Set(ok) });
    }).catch(() => { /* สถานะ Gmail โหลดไม่ได้ = ซ่อนปุ่มดึงจากเมล */ });
  }, []);
  useEffect(() => { if (enabled) load(); }, [enabled, refreshKey, load]);
  // เชื่อมเสร็จในแท็บใหม่ / กลับมาที่แท็บนี้ → เช็กใหม่ (ปุ่ม "ดึงจากเมล" ใช้ได้ทันทีโดยไม่ต้องรีเฟรช)
  useEffect(() => {
    if (!enabled) return;
    const off = onGmailConnected(() => load());
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { off(); document.removeEventListener("visibilitychange", onVisible); };
  }, [enabled, load]);
  /** อีเมลบัญชีนี้เชื่อม Gmail แล้วหรือยัง (ช่องอีเมลที่พิมพ์ปนคำอื่นก็อ่านได้) */
  const isConnected = useCallback((accountEmail: string | null | undefined) => !!gmail?.connected.has(extractEmail(accountEmail)?.toLowerCase() ?? ""), [gmail]);
  return { gmail, isConnected };
}
