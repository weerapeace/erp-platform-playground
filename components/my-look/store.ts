"use client";
/**
 * 🎨 หน้าตาของฉัน — ตัวอ่าน/บันทึก (ธีมกลาง เฟส 5 · กติกา lib/my-look · docs/my-look.md)
 *   useMyLook()            → { me, team, setMe, global, teamLoaded }  ค่าของคน (useUserPref · ตามไปทุกเครื่อง) + ค่าทีม
 *   useMyLookSection(id)   → ค่าที่ใช้จริงของส่วนแอปนั้น (ล็อก → ของฉัน → ทีม → ค่าเริ่ม) — เช่น หน้าแพ็คอ่าน "packing"
 *   saveMyLookTeam(next)   → แอดมินบันทึกค่าทีม (ui_config admin_my_look · ลง audit ที่ /api/ui-config)
 *   openMyLook(tab?)       → เปิดแผง "หน้าตาของฉัน" จากที่ไหนก็ได้ (เมนูบัญชี / ปุ่มในแอป)
 */
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";
import { useUserPref } from "@/lib/use-user-pref";
import { EMPTY_LOOK, EMPTY_TEAM, MY_LOOK_KEY, MY_LOOK_TEAM_KEY, effectiveGlobal, effectiveSection, parseMyLook, parseTeam, type MyLook, type MyLookTeam } from "@/lib/my-look";

// ── ค่าทีม (โหลดครั้งเดียวต่อหน้า + จำในเครื่องกันกระพริบ) ──
const LS_TEAM = "erp-my-look-team-v1";
let team: MyLookTeam | null = null;
let teamLoading: Promise<void> | null = null;
let teamAt = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function readTeamCache() {
  if (team || typeof window === "undefined") return;
  try { const s = localStorage.getItem(LS_TEAM); if (s) team = parseTeam(JSON.parse(s)); } catch { /* ไม่มี = ข้าม */ }
}
export function refreshMyLookTeam(): Promise<void> {
  teamLoading = (async () => {
    try {
      const r = await apiFetch(`/api/ui-config?key=${MY_LOOK_TEAM_KEY}`);
      if (!r.ok) return;
      const j = await r.json();
      const raw = (j?.value ?? null) as unknown;
      team = parseTeam(raw);
      teamAt = Date.now();
      try { localStorage.setItem(LS_TEAM, JSON.stringify(raw ?? {})); } catch { /* เต็ม = ข้าม */ }
      emit();
    } catch { /* ออฟไลน์ = ใช้ค่าเดิม */ } finally { teamLoading = null; }
  })();
  return teamLoading;
}
function subscribeTeam(fn: () => void) {
  subs.add(fn);
  readTeamCache();
  if (!teamLoading && Date.now() - teamAt > 5 * 60_000) void refreshMyLookTeam();
  return () => { subs.delete(fn); };
}
export function useMyLookTeam(): MyLookTeam {
  return useSyncExternalStore(subscribeTeam, () => { readTeamCache(); return team ?? EMPTY_TEAM; }, () => EMPTY_TEAM);
}

/** แอดมินบันทึกค่าทีม → คืนข้อความผิดพลาด (null = สำเร็จ) */
export async function saveMyLookTeam(next: MyLookTeam): Promise<string | null> {
  const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: MY_LOOK_TEAM_KEY, value: next }) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); return (j as { error?: string }).error || "บันทึกไม่สำเร็จ"; }
  team = next; teamAt = Date.now();
  try { localStorage.setItem(LS_TEAM, JSON.stringify(next)); } catch { /* ข้าม */ }
  emit();
  return null;
}

// ── ค่าของคน ──
const parse = (raw: unknown): MyLook | null => (raw && typeof raw === "object" ? parseMyLook(raw) : null);

export function useMyLook() {
  const [me, setMeRaw] = useUserPref<MyLook>(MY_LOOK_KEY, EMPTY_LOOK, parse);
  const teamV = useMyLookTeam();
  const setMe = useCallback((next: MyLook) => setMeRaw(parseMyLook(next)), [setMeRaw]);
  const global = useMemo(() => effectiveGlobal(me, teamV), [me, teamV]);
  return { me, team: teamV, setMe, global };
}

export function useMyLookSection(sectionId: string): Record<string, unknown> {
  const { me, team: t } = useMyLook();
  return useMemo(() => effectiveSection(sectionId, me, t), [sectionId, me, t]);
}

// ── เปิดแผงจากที่ไหนก็ได้ ──
export const MY_LOOK_OPEN_EVENT = "erp:my-look-open";
export type MyLookTab = "all" | "app" | "more";
export function openMyLook(tab: MyLookTab = "all") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<MyLookTab>(MY_LOOK_OPEN_EVENT, { detail: tab }));
}
