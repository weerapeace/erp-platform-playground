"use client";

/**
 * ปุ่มลอยผู้ช่วยเสียง — ค่าตั้งต่อคน + สวิตช์ในเมนูโปรไฟล์ (เจ้าของสั่ง 2026-11-29)
 * - user_ui_prefs key "voice_fab" = { enabled, pc, mb } (useUserPref · ตามไปทุกเครื่อง)
 * - ตำแหน่งแยก จอคอม (pc ≥1280px) / จอเล็ก (mb มีเมนูล่าง) · null = ที่เดิม (มุมขวาล่าง)
 * - ลากด้วยของกลาง lib/use-corner-drag · ปล่อยแล้วเกาะขอบซ้าย/ขวา (snapVoiceFab)
 * - ไฟล์นี้เล็ก: เมนูโปรไฟล์โหลดเฉพาะสวิตช์ ไม่ลากแผงผู้ช่วยทั้งก้อนมาด้วย
 */
import { useEffect, useState } from "react";
import { useAuthOptional } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { parseCornerAnchor, type CornerAnchor } from "@/lib/use-corner-drag";
import { DEFAULT_VOICE_SETTINGS, type VoiceCommandKey, type VoiceCommandSetting } from "@/lib/voice-assistant";

export type VoiceCommands = Record<VoiceCommandKey, VoiceCommandSetting>;
export type VoiceStatus = { enabled: boolean; listen: boolean; commands: VoiceCommands; canManage: boolean };

let statusCache: VoiceStatus | null = null;   // ต่อแท็บ — ไม่ถามซ้ำทุกหน้า
/** ศูนย์ AI ให้คนนี้ใช้ผู้ช่วยเสียงไหม (ใช้ร่วม: ปุ่มลอย + สวิตช์ในโปรไฟล์) */
export function useVoiceStatus(): VoiceStatus | null {
  const auth = useAuthOptional();
  const userId = auth?.user?.id ?? null;
  const [status, setStatus] = useState<VoiceStatus | null>(statusCache);
  useEffect(() => {
    if (!userId || statusCache) return;
    let alive = true;
    apiFetch("/api/voice-assistant/command").then((r) => (r.ok ? r.json() : null)).then((j) => {
      const s: VoiceStatus = { enabled: !!j?.enabled, listen: !!j?.listen, commands: (j?.commands as VoiceCommands) ?? DEFAULT_VOICE_SETTINGS.commands, canManage: !!j?.can_manage };
      statusCache = s;
      if (alive) setStatus(s);
    }).catch(() => {});
    return () => { alive = false; };
  }, [userId]);
  return userId ? status : null;
}

export type VoiceFabPref = { enabled: boolean; pc: CornerAnchor | null; mb: CornerAnchor | null };
const DEFAULT_PREF: VoiceFabPref = { enabled: true, pc: null, mb: null };
const parsePref = (r: unknown): VoiceFabPref | null => {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  return { enabled: o.enabled !== false, pc: parseCornerAnchor(o.pc), mb: parseCornerAnchor(o.mb) };
};
export function useVoiceFabPref() {
  return useUserPref<VoiceFabPref>("voice_fab", DEFAULT_PREF, parsePref);
}

/** จอคอม = มีที่พอ ไม่มีเมนูล่าง (ตรงกับ xl ของปุ่ม) */
export function useVoiceFabDevice(): "pc" | "mb" {
  const [d, setD] = useState<"pc" | "mb">("pc");
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const on = () => setD(mq.matches ? "pc" : "mb");
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return d;
}

const EDGE = 16;
/** ปล่อยแล้วเกาะขอบซ้าย/ขวาที่ใกล้สุด · จอเล็กไม่ให้จมใต้เมนูล่าง */
export function snapVoiceFab(a: CornerAnchor, device: "pc" | "mb"): CornerAnchor {
  return { ...a, x: EDGE, y: device === "mb" && a.v === "b" ? Math.max(a.y, 72) : Math.max(a.y, 8) };
}

/** สวิตช์ในเมนูโปรไฟล์: เปิด/ซ่อนปุ่มไมค์ + วางกลับที่เดิม (โชว์เฉพาะคนที่ใช้ผู้ช่วยเสียงได้) */
export function VoiceFabToggle() {
  const status = useVoiceStatus();
  const [pref, setPref] = useVoiceFabPref();
  const device = useVoiceFabDevice();
  const toast = useToast();
  if (!status?.enabled) return null;
  const moved = !!pref[device];
  return (
    <div className="px-3 py-2 border-t border-slate-100">
      <label className="flex items-center gap-2 cursor-pointer">
        <Icon value="i:microphone" />
        <span className="flex-1 min-w-0 text-xs text-slate-700 leading-tight">ปุ่มผู้ช่วยเสียง
          <span className="block text-[10px] text-slate-400">{pref.enabled ? "เปิดอยู่ · ลากปุ่มไมค์ไปวางที่ไหนก็ได้" : "ซ่อนอยู่ — เปิดสวิตช์เพื่อโชว์ (ทุกเครื่องของคุณ)"}</span>
        </span>
        <input type="checkbox" className="sr-only peer" checked={pref.enabled}
          onChange={(e) => setPref({ ...pref, enabled: e.target.checked })} />
        <span aria-hidden className="relative shrink-0 w-9 h-5 rounded-full bg-slate-300 peer-checked:bg-blue-600 transition-colors after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4" />
      </label>
      {pref.enabled && moved && (
        <button type="button" className="mt-1 ml-6 text-[11px] text-blue-600 hover:underline"
          onClick={() => {
            const before = pref;
            setPref({ ...pref, [device]: null });
            toast.undo("วางปุ่มไมค์กลับมุมขวาล่างแล้ว", () => setPref(before));
          }}>วางกลับที่เดิม</button>
      )}
    </div>
  );
}
