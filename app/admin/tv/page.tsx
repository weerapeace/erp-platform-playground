"use client";
/**
 * /admin/tv — ตั้งค่าทีวีโรงงาน (สิทธิ์ tv.manage · เจ้าของเลือก 2026-12-06: ทีวี 1 เครื่องวนทุกแผนก · 30 วิ/จอ · ข้อเสนอ 1,2,3,4,6)
 *   แท็บ: ทีวี (สร้างลิงก์ · ตั้งชื่อ · เห็นล่าสุด · ยกเลิก/คืน · ออกลิงก์ใหม่ · ลบ+ถังขยะ) · รายการวน (ลำดับ · วินาที · เปิด/ปิด · จัดจอ)
 *         · เสียง (ข่าวดี/เตือนกล่องแดง · อัด/อัปได้ · แยกแผนก) · ตัวเลือก (กลางคืน · แถบแดง · กันจอค้าง · เวลาเตือน) · ดูตัวอย่าง (เหมือนทีวีจริง กดรีโมตด้วยคีย์บอร์ดได้)
 *   ทีวีหลุด → Discord เหตุการณ์ที่ 9 (ตั้งห้องที่ /admin/discord?tab=events) · วิธีตั้งกล่อง Mi Box = /admin/tv/setup
 *   ทุกการแก้ลงประวัติ (audit) · ลบ/ยกเลิก/แก้ค่าตั้ง ย้อนกลับได้จากแจ้งผล
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { SaveButton } from "@/components/save-button";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { TvKiosk, type TvDemo } from "@/components/tv-dashboard/kiosk";
import { TvSoundPanel } from "@/components/tv-dashboard/sound-panel";
import { TvHeadControls } from "@/components/tv-dashboard/head-controls";
import { TvUrgentPanel, UrgentPreview } from "@/components/tv-dashboard/urgent-panel";
import { TvThemePicker, TvCustomThemeEditor, TvDecoPicker, TvCdStylePicker, TvLookPreview } from "@/components/tv-dashboard/theme-editor";
import { AnnounceStylePicker, TvAnnouncePreview, announceStyleLabel } from "@/components/tv-dashboard/announce-style";
import { playTvSound } from "@/components/tv-dashboard/tv-sound";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { RangeInput } from "@/components/range-input";
import { apiFetch } from "@/lib/api";
import { absoluteUrl } from "@/lib/app-url";
import { deptByKey } from "@/lib/dept-status";
import { DEFAULT_POP, TV_OVERSCAN_MAX, TV_OVERSCAN_SIDES, overscanLabel, type TvOverscan, TV_ANIM_LABEL, TV_LOOK_TOGGLES, TV_POP_EVENTS, TV_SETTING_GROUPS, TV_SOUND_KINDS, activeAnnounce, announceAt, lookFlags, DEFAULT_TV_LOOK, DEFAULT_ANNOUNCE_STYLE, type TvAnnounceStyle, cleanTvOverride, mergeTvSettings, overrideGroups, pickOverride, type TvSettingGroup, type TvAnimMode, type TvAnnounce, type TvLive, type TvUrgent, urgentState, activeUrgent, urgentAnimOf, DEFAULT_URGENT_ANIM, type TvLook, type TvPopEvent, type TvSettings, type TvSoundKind } from "@/lib/tv-dashboard";
import { TV_THEME_KEYS, themeLabel, type TvThemeKey } from "@/lib/tv-themes";
import type { TvDevice } from "@/lib/tv-dashboard-server";

type Tab = "devices" | "playlist" | "look" | "announce" | "urgent" | "alerts" | "sound" | "options" | "screen" | "preview";
type LayoutSum = { version: number; published_at: string | null; published_by: string | null; widgets: number; draftChanged: boolean; pages?: number; cycleSec?: number | null };
type AdminData = { settings: TvSettings; devices: TvDevice[]; layouts: Record<string, LayoutSum>; live?: TvLive };
const SOUND_LABEL: Record<TvSoundKind, string> = { new: "งานใหม่เข้า", done: "งานเสร็จ", alert: "เตือนกล่องแดง", stale: "ข้อมูลไม่อัปเดต" };
const ANNOUNCE_FOR: [number | null, string][] = [[30, "30 นาที"], [60, "1 ชั่วโมง"], [120, "2 ชั่วโมง"], [240, "4 ชั่วโมง"], [480, "ทั้งกะ (8 ชม.)"], [1440, "1 วัน"], [null, "จนกว่าจะเอาลง"]];

const btnBase = "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40";
const btn = `${btnBase} border-slate-300 bg-white hover:bg-slate-50`;
/** ปุ่มหลักสีทึบ — ห้ามต่อท้าย btn (bg-white ชนกับสีทึบ ทำให้ปุ่มขาวตัวหนังสือหาย) */
const btnBlue = `${btnBase} border-blue-600 bg-blue-600 text-white hover:bg-blue-700`;
const ago = (s: string | null) => {
  if (!s) return "ยังไม่เคยเปิด";
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60_000);
  if (m < 1) return "เมื่อสักครู่";
  if (m < 60) return `${m} นาทีที่แล้ว`;
  if (m < 1440) return `${Math.round(m / 60)} ชม.ที่แล้ว`;
  return `${Math.round(m / 1440)} วันที่แล้ว`;
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export default function TvAdminPage() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("devices");
  const [data, setData] = useState<AdminData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // ตั้งค่าแยกเครื่อง (เจ้าของเลือก 2026-12-07): target "" = ค่ากลาง · id = เครื่องนั้น (devDraft = ค่าที่รวมแล้ว · devOwn = หัวข้อที่ตั้งเอง)
  const [centralDraft, setCentralDraft] = useState<TvSettings | null>(null);
  const [target, setTarget] = useState("");
  const targetRef = useRef("");
  const [devDraft, setDevDraft] = useState<TvSettings | null>(null);
  const [devOwn, setDevOwn] = useState<TvSettingGroup[]>([]);
  const draft = target ? devDraft : centralDraft;
  const setDraft = target ? setDevDraft : setCentralDraft;
  const [annDev, setAnnDev] = useState("");
  const [newLink, setNewLink] = useState<{ id: string; url: string } | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [demo, setDemo] = useState<TvDemo | null>(null);
  const [annText, setAnnText] = useState("");
  const [annFor, setAnnFor] = useState<number | null>(60);
  const [annStyle, setAnnStyle] = useState<TvAnnounceStyle>(DEFAULT_ANNOUNCE_STYLE);
  const [test, setTest] = useState<{ kind: TvSoundKind; dept: string; device: string }>({ kind: "new", dept: "", device: "" });
  const [guideDev, setGuideDev] = useState("");
  const [previewGuide, setPreviewGuide] = useState(false);
  const allowed = can("tv.manage");

  const load = useCallback(async () => {
    setErr(null);
    const r = await apiFetch("/api/tv/admin", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "โหลดไม่สำเร็จ"); return; }
    setData(j as AdminData); setCentralDraft((j as AdminData).settings);
    setAnnStyle((j as AdminData).live?.announceStyle ?? DEFAULT_ANNOUNCE_STYLE);
  }, []);
  useEffect(() => {
    if (permsReady && allowed) void load();
    const sp = new URLSearchParams(window.location.search).get("tab");
    if (sp && ["devices", "playlist", "look", "announce", "urgent", "alerts", "sound", "options", "screen", "preview"].includes(sp)) setTab(sp as Tab);
  }, [permsReady, allowed, load]);

  const targetDev = target ? data?.devices.find((d) => d.id === target) ?? null : null;
  const settingsDirty = target
    ? !!devDraft && !same(cleanTvOverride(targetDev?.settings_override), cleanTvOverride(pickOverride(devDraft, devOwn)))
    : !!data && !!centralDraft && !same(data.settings, centralDraft);
  useEffect(() => {
    if (!settingsDirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [settingsDirty]);

  const saveSettings = async (next = draft): Promise<boolean> => {
    if (!next || !data) return false;
    const before = data.settings;
    const r = await apiFetch("/api/tv/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: next }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "บันทึกไม่สำเร็จ"); return false; }
    setData({ ...data, settings: j.settings }); setCentralDraft(j.settings);
    toast.undo("บันทึกค่ากลางแล้ว (ทีวีที่ใช้ค่ากลางเปลี่ยนในรอบถัดไป ≤1 นาที)", async () => {
      const rr = await apiFetch("/api/tv/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: before }) });
      const jj = await rr.json().catch(() => ({}));
      if (rr.ok) { setData((d) => (d ? { ...d, settings: jj.settings } : d)); setCentralDraft(jj.settings); }
    });
    return true;
  };

  const device = async (body: Record<string, unknown>) => {
    const r = await apiFetch("/api/tv/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "ทำรายการไม่สำเร็จ"); return null; }
    setData((d) => {
      if (!d) return d;
      const exists = d.devices.some((x) => x.id === j.device.id);
      return { ...d, devices: exists ? d.devices.map((x) => (x.id === j.device.id ? j.device : x)) : [...d.devices, j.device] };
    });
    if (j.token) setNewLink({ id: j.device.id, url: absoluteUrl(`/tv?k=${j.token}`) ?? `/tv?k=${j.token}` });
    return j as { device: TvDevice; token: string | null };
  };

  const createDevice = async () => {
    const name = await askText({ title: "ตั้งชื่อทีวีเครื่องนี้", placeholder: "เช่น ทีวีหน้าไลน์ผลิต", initial: "ทีวีโรงงาน", required: true, confirmText: "สร้างลิงก์" });
    if (!name) return;
    const j = await device({ action: "create", name });
    if (j) toast.success("สร้างลิงก์ทีวีแล้ว — คัดลอกไปเปิดบนกล่อง (ลิงก์โชว์ครั้งเดียว)");
  };
  const rename = async (d: TvDevice) => {
    const name = await askText({ title: "เปลี่ยนชื่อทีวี", initial: d.name, required: true, confirmText: "บันทึก" });
    if (!name || name === d.name) return;
    const old = d.name;
    if (await device({ action: "rename", id: d.id, name })) toast.undo("เปลี่ยนชื่อแล้ว", () => { void device({ action: "rename", id: d.id, name: old }); });
  };
  const revoke = async (d: TvDevice) => {
    if (!(await askConfirm({ title: `ยกเลิกลิงก์ "${d.name}"?`, message: "ทีวีเครื่องนี้จะขึ้นข้อความ 'ลิงก์ถูกยกเลิก' ภายใน 1 นาที · กดคืนสิทธิ์ได้ภายหลัง", confirmText: "ยกเลิกลิงก์", variant: "danger" }))) return;
    if (await device({ action: "revoke", id: d.id })) toast.undo("ยกเลิกลิงก์แล้ว", () => { void device({ action: "restore", id: d.id }); });
  };
  const rotate = async (d: TvDevice) => {
    if (!(await askConfirm({ title: `ออกลิงก์ใหม่ให้ "${d.name}"?`, message: "ลิงก์เดิมจะใช้ไม่ได้ทันที (ย้อนกลับไม่ได้) — ต้องเอาลิงก์ใหม่ไปใส่ในกล่องอีกครั้ง · ใช้เมื่อลิงก์หลุดไปอยู่ในมือคนอื่น", confirmText: "ออกลิงก์ใหม่", variant: "danger" }))) return;
    await device({ action: "rotate", id: d.id });
  };
  const remove = async (d: TvDevice) => {
    if (!(await askConfirm({ title: `ลบ "${d.name}"?`, message: "ลิงก์ใช้ไม่ได้ทันที · ย้ายไปถังขยะ กู้คืนได้", confirmText: "ลบ", variant: "danger" }))) return;
    if (await device({ action: "delete", id: d.id })) toast.undo("ย้ายไปถังขยะแล้ว", () => { void device({ action: "undelete", id: d.id }); });
  };

  const copy = async (s: string) => {
    try { await navigator.clipboard.writeText(s); toast.success("คัดลอกลิงก์แล้ว"); } catch { toast.error("คัดลอกไม่ได้ — กดค้างที่ลิงก์แล้วคัดลอกเอง"); }
  };

  // ── ตั้งค่าแยกเครื่อง ──
  const loadDevDraft = (ov: unknown) => {
    if (!data) return;
    setDevDraft(mergeTvSettings(data.settings, ov));
    setDevOwn(overrideGroups(cleanTvOverride(ov)));
  };
  const pickTarget = async (id: string): Promise<boolean> => {
    if (!data) return false;
    if (id === target) return true;
    if (settingsDirty && !(await askConfirm({ title: "ค่าที่แก้ยังไม่ได้บันทึก", message: "เปลี่ยนเครื่องแล้วค่าที่แก้ไว้จะหาย", confirmText: "เปลี่ยนเครื่อง", variant: "danger" }))) return false;
    setCentralDraft(data.settings);
    if (id) loadDevDraft(data.devices.find((d) => d.id === id)?.settings_override);
    targetRef.current = id; setTarget(id);
    return true;
  };
  const setOwn = (g: TvSettingGroup, on: boolean) => {
    setDevOwn((o) => (on ? [...new Set([...o, g])] : o.filter((x) => x !== g)));
    // กลับไปใช้ค่ากลาง → โชว์ค่ากลางของหัวข้อนั้นทันที
    if (!on && data) setDevDraft((d) => (d ? { ...d, ...pickOverride(data.settings, [g]) } : d));
  };
  const copyFrom = (srcId: string) => {
    if (!data || !srcId) return;
    const src = srcId === "central" ? null : data.devices.find((d) => d.id === srcId);
    loadDevDraft(src?.settings_override ?? {});
    toast.info(`คัดลอกค่าจาก ${src ? `"${src.name}"` : "ค่ากลาง"} แล้ว — กดบันทึกเพื่อใช้`);
  };
  const saveDevice = async (): Promise<boolean> => {
    if (!targetDev || !devDraft) return false;
    const id = targetDev.id, name = targetDev.name, before = targetDev.settings_override ?? {};
    const j = await device({ action: "settings", id, override: pickOverride(devDraft, devOwn) });
    if (!j) return false;
    toast.undo(`บันทึกค่าของ "${name}" แล้ว (ทีวีเครื่องนี้เปลี่ยนในรอบถัดไป ≤1 นาที)`, async () => {
      const jj = await device({ action: "settings", id, override: before });
      if (jj && targetRef.current === id && data) { setDevDraft(mergeTvSettings(data.settings, jj.device.settings_override)); setDevOwn(overrideGroups(cleanTvOverride(jj.device.settings_override))); }
    });
    return true;
  };
  const saveAny = () => (target ? saveDevice() : saveSettings());
  const resetDraft = () => { if (!data) return; if (target) loadDevDraft(targetDev?.settings_override); else setCentralDraft(data.settings); };
  /** เครื่องที่ตั้งหัวข้อนี้เอง (ไม่เปลี่ยนตามค่ากลาง) */
  const ownersOf = (g: TvSettingGroup) => (data?.devices ?? []).filter((d) => !d.deleted_at && overrideGroups(cleanTvOverride(d.settings_override)).includes(g)).map((d) => d.name);
  const gate = (g: TvSettingGroup, children: React.ReactNode) => (
    <GroupGate group={g} device={targetDev?.name ?? null} own={devOwn.includes(g)} onToggle={(on) => setOwn(g, on)} owners={target ? [] : ownersOf(g)}>{children}</GroupGate>
  );

  const postLive = async (body: Record<string, unknown>) => {
    const r = await apiFetch("/api/tv/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "ทำรายการไม่สำเร็จ"); return null; }
    return j as { announce?: TvAnnounce | null; previous?: TvAnnounce | null; ok?: boolean; live?: boolean };
  };
  const setAnnounce = (a: TvAnnounce | null) => setData((d) => (d ? { ...d, live: { ...(d.live ?? { soundTest: null }), announce: a } } : d));
  const setUrgent = (urgent: TvUrgent[]) => setData((d) => (d ? { ...d, live: { ...(d.live ?? { announce: null, soundTest: null }), urgent } } : d));
  /** ใส่ประกาศเดิมกลับ (ย้อนกลับ) — เวลาที่เหลือคิดจากของเดิม · หมดเวลาไปแล้ว = เอาลงเฉย ๆ */
  const restoreAnnounce = async (prev: TvAnnounce | null | undefined) => {
    const left = prev?.until ? Math.round((new Date(prev.until).getTime() - Date.now()) / 60_000) : null;
    const j = prev && (left === null || left > 0)
      ? await postLive({ action: "announce", text: prev.text, minutes: left === null ? null : Math.max(5, left), devices: prev.devices ?? null })
      : await postLive({ action: "announce_clear" });
    if (j) setAnnounce(j.announce ?? null);
  };
  const sendAnnounce = async () => {
    const j = await postLive({ action: "announce", text: annText, minutes: annFor, devices: annDev ? [annDev] : null });
    if (!j) return;
    setAnnounce(j.announce ?? null); setAnnText("");
    toast.undo("ขึ้นประกาศบนทีวีแล้ว (ช่องสดไม่ติด = ขึ้นภายใน 1 นาที)", () => { void restoreAnnounce(j.previous); });
  };
  /** หน้าตาแถบประกาศ (live.announceStyle) — บันทึกแล้วทีวีเปลี่ยนทันที · ย้อนกลับได้จากแจ้งผล */
  const savedAnnStyle = data?.live?.announceStyle ?? DEFAULT_ANNOUNCE_STYLE;
  const annStyleDirty = !same(annStyle, savedAnnStyle);
  const saveAnnStyle = async (st: TvAnnounceStyle, undo = true) => {
    const j = await postLive({ action: "announce_style", item: st }) as { announceStyle?: TvAnnounceStyle; previous?: TvAnnounceStyle | null } | null;
    if (!j?.announceStyle) return;
    const saved = j.announceStyle, prev = j.previous ?? DEFAULT_ANNOUNCE_STYLE;
    setData((d) => (d ? { ...d, live: { ...(d.live ?? { announce: null, soundTest: null }), announceStyle: saved } } : d));
    setAnnStyle(saved);
    if (undo) toast.undo(`บันทึกหน้าตาประกาศแล้ว (${announceStyleLabel(saved)})`, () => { void saveAnnStyle(prev, false); });
  };
  const clearAnnounce = async () => {
    const j = await postLive({ action: "announce_clear" });
    if (!j) return;
    setAnnounce(null);
    toast.undo("เอาประกาศลงแล้ว", () => { void restoreAnnounce(j.previous); });
  };
  const testSound = async () => {
    const j = await postLive({ action: "test_sound", kind: test.kind, dept: test.dept || null, device: test.device || null });
    if (!j) return;
    toast.success(j.live ? "ส่งเสียงไปที่ทีวีแล้ว — ควรได้ยินภายในไม่กี่วินาที" : "ช่องสดไม่ติด — ทีวีจะดังในรอบดึงข้อมูลถัดไป (≤1 นาที)");
  };

  // กรอบเล็งขอบจอบนทีวีจริง (ไม่แตะข้อมูล · ช่องสด + ทางสำรองในรอบดึงข้อมูล)
  const sendGuide = async (seconds: number) => {
    const dev = guideDev || target || null;
    const j = await postLive({ action: "guide", device: dev, seconds });
    if (!j) return;
    if (!seconds) { toast.success("สั่งปิดกรอบเล็งแล้ว"); return; }
    toast.success(j.live ? "ทีวีโชว์กรอบเล็งแล้ว 1 นาที — ปรับค่าแล้วกดบันทึก ทีวีเปลี่ยนตามทันที" : "ช่องสดไม่ติด — ทีวีจะโชว์กรอบในรอบดึงข้อมูลถัดไป (≤1 นาที)");
  };

  const previewFetcher = useCallback(async () => {
    const r = await apiFetch(target ? `/api/tv/preview?device=${encodeURIComponent(target)}` : "/api/tv/preview", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false as const, status: r.status === 401 || r.status === 403 ? 0 : r.status, error: j.error ?? "โหลดไม่ได้" };
    return { ok: true as const, data: j.data };
  }, [target]);

  const active = useMemo(() => (data?.devices ?? []).filter((d) => !d.deleted_at), [data]);
  const trash = useMemo(() => (data?.devices ?? []).filter((d) => d.deleted_at), [data]);

  if (permsReady && !allowed) return <PlaygroundShell><AccessDenied message="ต้องมีสิทธิ์ จัดการทีวีโรงงาน (tv.manage)" /></PlaygroundShell>;

  const set = (patch: Partial<TvSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setSound = (patch: Partial<TvSettings["sound"]>) => setDraft((d) => (d ? { ...d, sound: { ...d.sound, ...patch } } : d));
  const setLook = (patch: Partial<TvLook>) => setDraft((d) => (d ? { ...d, look: { ...d.look, ...patch } } : d));
  const curAnnounce = activeAnnounce(data?.live, new Date());
  /** หน้าตาจอที่ใช้ทำตัวอย่างประกาศ (ค่ากลาง · เล่นแอนิเมชันเสมอ) */
  const annLook = lookFlags((centralDraft ?? draft ?? { look: DEFAULT_TV_LOOK }).look, "full");
  const urgentLive = (data?.live?.urgent ?? []).filter((u) => urgentState(u, new Date()) === "live").length;
  const urgentScheduled = (data?.live?.urgent ?? []).filter((u) => urgentState(u, new Date()) === "scheduled").length;
  const urgentNow = activeUrgent(data?.live, new Date(), null)[0] ?? null;
  const offlineMin = data?.settings.offlineMin ?? 10;

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-5xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-800 sm:text-2xl"><Icon value="i:device-tv" /> ทีวีโรงงาน</h1>
            <p className="mt-0.5 text-sm text-slate-500">จอสถานะแผนกบนทีวี (ตัวเลขชุดเดียวกับหน้า /status) · ทีวีดูอย่างเดียว ไม่ต้องล็อกอิน</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/tv/setup" className={btn}><Icon value="i:note" size={16} />วิธีตั้งกล่อง Mi Box</Link>
            <Link href="/admin/tv/editor" className={btn}><Icon value="i:table" size={16} />จัดจอ (ลากวาง)</Link>
          </div>
        </div>

        {err ? <ErrorState title={err} onRetry={() => void load()} /> : !data || !draft ? <LoadingState variant="cards" rows={3} /> : <>
          <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as Tab)} ariaLabel="แท็บทีวีโรงงาน" items={[
            { key: "devices", label: "เครื่องทีวี", icon: "i:device-tv", count: active.length },
            { key: "playlist", label: "รายการวน", icon: "i:refresh", count: draft.playlist.filter((p) => p.on).length },
            { key: "look", label: "หน้าตาจอ", icon: "i:palette" },
            { key: "announce", label: "ประกาศขึ้นทีวี", icon: "i:speakerphone", count: curAnnounce ? 1 : undefined },
            { key: "urgent", label: "ประกาศด่วน", icon: "i:alert-triangle", count: urgentLive || undefined },
            { key: "alerts", label: "แจ้งเตือน", icon: "i:bell" },
            { key: "sound", label: "เสียง", icon: "i:volume" },
            { key: "options", label: "ตัวเลือก", icon: "i:settings" },
            { key: "screen", label: "ขอบจอ", icon: "i:maximize" },
            { key: "preview", label: "ดูตัวอย่าง", icon: "i:eye" },
          ]} />

          {/* ── ตั้งค่า/ดูตัวอย่างให้เครื่องไหน (ค่ากลาง = ค่าเริ่มต้นทุกเครื่อง) ── */}
          {tab !== "devices" && tab !== "urgent" && tab !== "announce" && active.length > 0 && (
            <div className="space-y-2">
              <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
                {[{ id: "", name: "ค่ากลาง (ทุกเครื่อง)", icon: "i:world", note: "" }, ...active.map((d) => {
                  const n = overrideGroups(cleanTvOverride(d.settings_override)).length;
                  return { id: d.id, name: d.name, icon: "i:device-tv", note: n ? `ตั้งเอง ${n}` : "ใช้ค่ากลาง" };
                })].map((c) => (
                  <button key={c.id || "central"} type="button" onClick={() => void pickTarget(c.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${target === c.id ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 bg-white hover:bg-slate-50"}`}>
                    <Icon value={c.icon} size={16} />{c.name}{c.note && <span className="text-xs opacity-70">· {c.note}</span>}
                  </button>
                ))}
              </div>
              {targetDev ? (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
                  <span className="min-w-0 flex-1">กำลังตั้งเฉพาะ <b>{targetDev.name}</b> — หัวข้อที่ &quot;ตั้งเอง&quot; ไม่เปลี่ยนตามค่ากลาง</span>
                  <select value="" onChange={(e) => copyFrom(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm" aria-label="คัดลอกค่าจากเครื่องอื่น">
                    <option value="">คัดลอกค่าจากเครื่องอื่น…</option>
                    {active.filter((d) => d.id !== targetDev.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    <option value="central">กลับไปใช้ค่ากลางทั้งหมด</option>
                  </select>
                  {tab !== "preview" && <button type="button" className={btn} onClick={() => setTab("preview")}><Icon value="i:eye" size={14} />ดูตัวอย่างเครื่องนี้</button>}
                </div>
              ) : tab !== "preview" && (
                <div className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">กำลังแก้ <b>ค่ากลาง</b> — ทุกเครื่องที่ &quot;ใช้ค่ากลาง&quot; จะเปลี่ยนตาม · อยากให้เครื่องไหนต่างออกไป กดชื่อเครื่องด้านบน</div>
              )}
            </div>
          )}

          {/* ── เครื่องทีวี ── */}
          {tab === "devices" && (
            <div className="space-y-3">
              {newLink && (
                <div className="space-y-2 rounded-xl border-2 border-emerald-400 bg-emerald-50 p-4">
                  <div className="font-semibold text-emerald-900">ลิงก์ทีวี (โชว์ครั้งเดียว — คัดลอกเก็บไว้ตอนนี้)</div>
                  <div className="break-all rounded-lg bg-white p-2 font-mono text-sm">{newLink.url}</div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btn} onClick={() => void copy(newLink.url)}><Icon value="i:copy" size={16} />คัดลอกลิงก์</button>
                    <a className={btn} href={newLink.url} target="_blank" rel="noreferrer"><Icon value="i:link" size={16} />ลองเปิด</a>
                    <button type="button" className={btn} onClick={() => setNewLink(null)}>ปิด</button>
                  </div>
                  <p className="text-xs text-emerald-800">ใส่ลิงก์นี้เป็น &quot;หน้าเริ่มต้น&quot; ของแอปเบราว์เซอร์บนกล่อง (ดูขั้นตอนที่ วิธีตั้งกล่อง Mi Box) · ลิงก์ให้ดูได้อย่างเดียว ไม่เห็นราคา/ต้นทุน/เงินเดือน</p>
                </div>
              )}

              {/* ตัวอย่างจริงบนจอ: แถบประกาศ + ประกาศด่วน (สเปกรอบ 2 §3.1) */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center gap-2 text-sm"><Icon value="i:speakerphone" size={16} className="text-amber-700" /><span className="font-medium text-slate-700">ประกาศขึ้นทีวี · ตัวอย่างบนจอ</span><button type="button" className={`${btn} ml-auto`} onClick={() => setTab("announce")}>{curAnnounce ? "แก้ประกาศ" : "ขึ้นประกาศ"}</button></div>
                  {curAnnounce ? <>
                    <TvAnnouncePreview text={curAnnounce.text} style={savedAnnStyle} look={annLook} at={announceAt(data.settings.head)} />
                    <div className="text-xs text-slate-500">{curAnnounce.until ? `ถึง ${new Date(curAnnounce.until).toLocaleString("th-TH", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short", timeZone: "Asia/Bangkok" })}` : "จนกว่าจะเอาลง"} · {announceStyleLabel(savedAnnStyle)}</div>
                  </> : <div className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-400">ตอนนี้ไม่มีประกาศขึ้นทีวี</div>}
                </div>
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-center gap-2 text-sm"><Icon value="i:alert-triangle" size={16} className="text-red-600" /><span className="font-medium text-slate-700">ประกาศด่วน · ตัวอย่างบนจอ</span><button type="button" className={`${btn} ml-auto`} onClick={() => setTab("urgent")}>จัดการ</button></div>
                  {urgentNow ? <>
                    <UrgentPreview item={urgentNow} anim={urgentAnimOf(urgentNow, data.live)} />
                  </> : <div className="rounded-lg bg-slate-50 px-3 py-4 text-center text-sm text-slate-400">ตอนนี้ไม่มีประกาศด่วนบนจอ</div>}
                  <div className="text-xs text-slate-500">{urgentLive} ขึ้นจออยู่ · {urgentScheduled} ตั้งเวลาไว้</div>
                </div>
              </div>

              {!active.length ? (
                <EmptyState icon={<Icon value="i:device-tv" size={32} />} title="ยังไม่มีทีวี" hint="สร้างลิงก์ 1 อันต่อทีวี 1 เครื่อง แล้วเอาไปเปิดบนกล่อง Mi Box" onCreate={() => void createDevice()} createLabel="สร้างลิงก์ทีวี" />
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {active.map((d) => {
                    const mins = d.last_seen_at ? (Date.now() - new Date(d.last_seen_at).getTime()) / 60_000 : Infinity;
                    const state = d.revoked_at ? { t: "ยกเลิกลิงก์แล้ว", c: "bg-slate-200 text-slate-600" } : mins <= 3 ? { t: "เปิดอยู่", c: "bg-emerald-100 text-emerald-800" } : mins <= offlineMin ? { t: "เงียบไปสักพัก", c: "bg-amber-100 text-amber-900" } : { t: d.last_seen_at ? "หลุด / ปิดอยู่" : "ยังไม่เคยเปิด", c: "bg-red-100 text-red-800" };
                    return (
                      <div key={d.id} className="flex flex-wrap items-center gap-2 p-3">
                        <Icon value="i:device-tv" size={22} className="text-slate-500" />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-800">{d.name} <span className="text-xs text-slate-400">ลิงก์ลงท้าย …{d.token_hint}</span></div>
                          <div className="text-xs text-slate-500">เห็นล่าสุด {ago(d.last_seen_at)}{d.last_agent ? ` · ${d.last_agent.slice(0, 60)}` : ""}</div>
                          {(() => {
                            const own = overrideGroups(cleanTvOverride(d.settings_override));
                            return (
                              <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
                                {own.length
                                  ? own.map((g) => <span key={g} className="rounded-full bg-violet-100 px-2 py-0.5 text-violet-800">ตั้งเอง: {TV_SETTING_GROUPS[g].label}</span>)
                                  : <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">ใช้ค่ากลางทั้งหมด</span>}
                                <button type="button" className="text-blue-700 underline-offset-2 hover:underline" onClick={() => { void pickTarget(d.id).then((ok) => { if (ok) setTab("playlist"); }); }}>ตั้งค่าเครื่องนี้</button>
                              </div>
                            );
                          })()}
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-xs ${state.c}`}>{state.t}</span>
                        <div className="flex flex-wrap gap-1">
                          <button type="button" className={btn} onClick={() => void rename(d)}>เปลี่ยนชื่อ</button>
                          {d.revoked_at
                            ? <button type="button" className={btn} onClick={() => void device({ action: "restore", id: d.id })}>คืนสิทธิ์</button>
                            : <button type="button" className={btn} onClick={() => void revoke(d)}>ยกเลิกลิงก์</button>}
                          <button type="button" className={btn} onClick={() => void rotate(d)}>ออกลิงก์ใหม่</button>
                          <button type="button" className={`${btn} text-red-700`} onClick={() => void remove(d)} aria-label="ลบ"><Icon value="i:trash" size={16} /></button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {active.length > 0 && <button type="button" className={btn} onClick={() => void createDevice()}><Icon value="i:plus" size={16} />เพิ่มทีวีอีกเครื่อง</button>}
                {trash.length > 0 && <button type="button" className={btn} onClick={() => setShowTrash((v) => !v)}><Icon value="i:trash" size={16} />ถังขยะ ({trash.length})</button>}
                <Link href="/admin/discord?tab=events" className={`${btn} ml-auto`}><Icon value="i:alert-triangle" size={16} />แจ้ง Discord เมื่อทีวีหลุด (เหตุการณ์ที่ 9)</Link>
              </div>
              {showTrash && trash.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  {trash.map((d) => (
                    <div key={d.id} className="flex items-center gap-2 p-3 text-sm">
                      <span className="flex-1 text-slate-600">{d.name} <span className="text-xs text-slate-400">ลบเมื่อ {ago(d.deleted_at)}</span></span>
                      <button type="button" className={btn} onClick={() => void device({ action: "undelete", id: d.id })}>กู้คืน</button>
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-slate-500">ทีวีส่งสัญญาณทุกครั้งที่ดึงข้อมูล (ทุก 1 นาที) · เงียบเกิน {offlineMin} นาทีนอกช่วงกลางคืน → แจ้ง Discord (ต้องเลือกห้องก่อนที่หน้า Discord)</p>
            </div>
          )}

          {/* ── รายการวน ── */}
          {tab === "playlist" && (
            <div className="space-y-3">
              {gate("playlist", <>
              <PlaylistRows draft={draft} set={set} render={(p, i, rowProps, handle) => {
                  const dd = deptByKey(p.dept)!;
                  const ls = data.layouts[p.dept];
                  const upd = (patch: Partial<typeof p>) => set({ playlist: draft.playlist.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
                  return (
                    <div key={p.dept} {...rowProps} className={`flex flex-wrap items-center gap-2 p-3 ${p.on ? "" : "opacity-60"} ${rowProps.className}`}>
                      {handle}
                      <label className="flex items-center gap-2"><input type="checkbox" checked={p.on} onChange={(e) => upd({ on: e.target.checked })} /><Icon value={dd.icon} size={18} /><span className="font-medium">{dd.label}</span></label>
                      <span className="text-xs text-slate-400">{ls?.version ? `เวอร์ชัน ${ls.version} · ${(ls.pages ?? 1) > 1 ? `${ls.pages} หน้า รวม ${ls.cycleSec} วิ · ` : ""}${ls.widgets} กล่อง${ls.draftChanged ? " · มีร่างยังไม่เผยแพร่" : ""}` : "ใช้แม่แบบตั้งต้น"}</span>
                      <div className="ml-auto flex items-center gap-2">
                        <select value={p.theme ?? ""} onChange={(e) => upd({ theme: (e.target.value || undefined) as TvThemeKey | undefined })} title="ธีมของจอนี้" className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
                          <option value="">ธีม: ตามค่าหลัก</option>
                          {([...TV_THEME_KEYS, "custom"] as TvThemeKey[]).map((k) => <option key={k} value={k}>ธีม: {themeLabel(k)}</option>)}
                        </select>
                        <select value={p.anim ?? ""} onChange={(e) => upd({ anim: (e.target.value || undefined) as TvAnimMode | undefined })} title="แอนิเมชันของจอนี้" className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
                          <option value="">แอนิเมชัน: ตามค่าหลัก</option>
                          {(Object.keys(TV_ANIM_LABEL) as TvAnimMode[]).map((m) => <option key={m} value={m}>แอนิเมชัน: {TV_ANIM_LABEL[m]}</option>)}
                        </select>
                        <select value={p.seconds} onChange={(e) => upd({ seconds: Number(e.target.value) })} disabled={(ls?.pages ?? 1) > 1}
                          title={(ls?.pages ?? 1) > 1 ? "จอนี้มีหลายหน้า — ทีวีใช้วินาทีของแต่ละหน้า (ตั้งที่ จัดจอ)" : undefined} className="rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:opacity-50">
                          {[10, 15, 20, 30, 45, 60, 90, 120, 180, 300].map((s) => <option key={s} value={s}>{s < 60 ? `${s} วินาที` : `${s / 60} นาที`}</option>)}
                          {![10, 15, 20, 30, 45, 60, 90, 120, 180, 300].includes(p.seconds) && <option value={p.seconds}>{p.seconds} วินาที</option>}
                        </select>
                        <Link href={`/admin/tv/editor?dept=${p.dept}`} className={btn}>จัดจอ</Link>
                      </div>
                    </div>
                  );
              }} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.skipEmpty} onChange={(e) => set({ skipEmpty: e.target.checked })} />ข้ามจอที่ยังไม่มีข้อมูล (เช่น แผนกที่ยังไม่มีหน้าส่งตัวเลข)</label>
              </>)}
              <SaveBar dirty={settingsDirty} onSave={saveAny} onReset={resetDraft} />
            </div>
          )}

          {/* ── หน้าตาจอ (เจ้าของเลือก 2026-12-07) ── */}
          {tab === "look" && (
            <div className="space-y-3">
              {gate("look", <>
              <div className="grid gap-3 xl:grid-cols-[1fr_auto]">
                <div className="min-w-0 space-y-3">
                  <Section title="ธีม" hint="ชุดสีเดียวกับแถบประกาศ · ขาวสะอาด / มืดทันสมัย = หน้าตาเดิมทุกอย่าง · ตั้งแยกแผนกได้ที่แท็บ รายการวน">
                    <TvThemePicker value={draft.look.theme} custom={draft.look.custom} onChange={(theme) => setLook({ theme })} />
                  </Section>
                  {draft.look.theme === "custom" && (
                    <Section title="ธีมแต่งเอง" hint="สี · ไล่เฉด · ลายพื้น · การ์ด · ฟอนต์ · มุมโค้ง · ภาพพื้นหลังของเรา">
                      <TvCustomThemeEditor value={draft.look.custom} onChange={(custom) => setLook({ custom })} />
                    </Section>
                  )}
                  <Section title="ลายตกแต่งการ์ด" hint="ตามธีม = ใช้ลายที่ธีมตั้งไว้">
                    <TvDecoPicker value={draft.look.deco} onChange={(deco) => setLook({ deco })} />
                  </Section>
                  <Section title="แบบนับถอยหลังจอถัดไป" hint={draft.head.countdown ? "อยู่มุมขวาของหัวจอ" : "ปิดอยู่ — เปิดได้ที่ หัวจอกลาง ด้านล่าง"}>
                    <TvCdStylePicker value={draft.look.cdStyle} onChange={(cdStyle) => setLook({ cdStyle })} disabled={!draft.head.countdown} />
                  </Section>
                </div>
                <div className="xl:sticky xl:top-2 xl:self-start">
                  <div className="mb-1 text-xs font-medium text-slate-500">ตัวอย่างบนทีวี (เปลี่ยนตามที่เลือกทันที · ยังไม่บันทึก)</div>
                  <TvLookPreview theme={draft.look.theme} custom={draft.look.custom} deco={draft.look.deco} cdStyle={draft.look.cdStyle} countdown={draft.head.on && draft.head.countdown} motion={draft.look.mode !== "off"} />
                </div>
              </div>
              <Section title="แอนิเมชัน (ค่าหลัก)" hint="ตั้งแยกจอได้ที่แท็บ รายการวน · ถ้ากล่องทีวีกระตุก ให้เลือก ประหยัดเครื่อง หรือ ปิด">
                <div className="flex flex-wrap gap-2 text-sm">
                  {(Object.keys(TV_ANIM_LABEL) as TvAnimMode[]).map((m) => (
                    <button key={m} type="button" onClick={() => setLook({ mode: m })}
                      className={`rounded-lg border px-3 py-1.5 ${draft.look.mode === m ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 hover:bg-slate-50"}`}>{TV_ANIM_LABEL[m]}</button>
                  ))}
                </div>
                <p className="text-xs text-slate-500">ประหยัดเครื่อง = ไม่มีเส้นสแกนกับพื้นหลังขยับ (สองอย่างที่กินเครื่องสุด) · ปิด = จอนิ่งทั้งหมด แต่ยังมีรูปสินค้าและแถบข่าว (แบบข้อความนิ่ง)</p>
              </Section>
              <Section title="เลือกทีละอย่าง">
                {TV_LOOK_TOGGLES.map(([k, label]) => (
                  <label key={k} className={`flex items-center gap-2 text-sm ${k === "bigImages" && !draft.look.images ? "opacity-50" : ""}`}>
                    <input type="checkbox" checked={draft.look[k] === true} disabled={k === "bigImages" && !draft.look.images} onChange={(e) => setLook({ [k]: e.target.checked } as Partial<TvLook>)} />{label}
                  </label>
                ))}
              </Section>
              <Section title="หัวจอกลาง" hint="แถบบนค้างทุกจอ — โลโก้ · ชื่อแผนก · รายชื่อจอในรอบ · นับถอยหลังจอถัดไป · วันที่ · นาฬิกา · ติ๊กเลือกทีละชิ้น">
                <TvHeadControls head={draft.head} onChange={(head) => set({ head })} />
              </Section>
              </>)}
              <SaveBar dirty={settingsDirty} onSave={saveAny} onReset={resetDraft} />
              <p className="text-xs text-slate-500">บันทึกแล้วดูผลได้ที่แท็บ ดูตัวอย่าง · ทีวีจริงเปลี่ยนตามภายใน 1 นาที</p>
            </div>
          )}

          {/* ── ประกาศขึ้นทีวี (แถบข้อความ) — แยกจากประกาศด่วน (สเปกรอบ 2 §3.2) ── */}
          {tab === "announce" && (
            <div className="space-y-3">
              <Section title="ประกาศขึ้นทีวี" hint="ขึ้นทุกจอทันที (บนหัวจอกลาง หรือแถบล่างจอ — เลือกที่แท็บ หน้าตาจอ) · หมดเวลาแล้วหายเอง · ทุกครั้งลงประวัติ">
                {curAnnounce ? (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
                    <Icon value="i:speakerphone" size={18} className="text-amber-700" />
                    <span className="min-w-0 flex-1 break-words font-medium text-amber-900">{curAnnounce.text}</span>
                    <span className="text-xs text-amber-700">{curAnnounce.until ? `ถึง ${new Date(curAnnounce.until).toLocaleString("th-TH", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short", timeZone: "Asia/Bangkok" })}` : "จนกว่าจะเอาลง"}{curAnnounce.by ? ` · ${curAnnounce.by}` : ""}{curAnnounce.devices?.length ? ` · เฉพาะ ${curAnnounce.devices.map((id) => data.devices.find((d) => d.id === id)?.name ?? "เครื่องที่ลบแล้ว").join(", ")}` : " · ทุกเครื่อง"}</span>
                    <button type="button" className={btn} onClick={() => { setAnnText(curAnnounce.text); setAnnDev(curAnnounce.devices?.[0] ?? ""); }}><Icon value="i:edit" size={14} />แก้</button>
                    <button type="button" className={btn} onClick={() => void clearAnnounce()}><Icon value="i:trash" size={14} />เอาลง</button>
                  </div>
                ) : <div className="text-sm text-slate-400">ตอนนี้ไม่มีประกาศ</div>}
                <textarea value={annText} onChange={(e) => setAnnText(e.target.value)} maxLength={300} rows={2} placeholder="เช่น บ่ายนี้ 14:00 ประชุมหัวหน้าไลน์ที่ห้องตัด" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  แสดงนาน
                  <select value={annFor ?? ""} onChange={(e) => setAnnFor(e.target.value ? Number(e.target.value) : null)} className="rounded-lg border border-slate-300 px-2 py-1">
                    {ANNOUNCE_FOR.map(([m, l]) => <option key={l} value={m ?? ""}>{l}</option>)}
                  </select>
                  ขึ้นที่
                  <select value={annDev} onChange={(e) => setAnnDev(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1" aria-label="ขึ้นประกาศที่ทีวีเครื่องไหน">
                    <option value="">ทีวีทุกเครื่อง</option>
                    {active.filter((d) => !d.revoked_at).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <span className="text-xs text-slate-400">{annText.length}/300</span>
                  <button type="button" className={`${btnBlue} ml-auto`} disabled={!annText.trim()} onClick={() => void sendAnnounce()}><Icon value="i:send" size={14} />{curAnnounce ? "ขึ้นแทนประกาศเดิม" : "ขึ้นทีวีเลย"}</button>
                </div>
              </Section>

              <Section title="หน้าตาแถบประกาศ" hint="ธีมประกาศ · แอนิเมชันตอนขึ้น (เลือกได้ 1 แบบ) · ตัวหนังสือวิ่ง — ใช้กับประกาศที่ขึ้นอยู่ทันทีหลังบันทึก · ประกาศด่วนตั้งหน้าตาแยกที่แท็บ ประกาศด่วน">
                <div className="grid gap-4 lg:grid-cols-2">
                  <AnnounceStylePicker value={annStyle} onChange={setAnnStyle} look={annLook} />
                  <div className="space-y-1.5 lg:sticky lg:top-2 lg:self-start">
                    <div className="text-xs font-medium text-slate-500">ตัวอย่างบนทีวี ({announceAt(centralDraft?.head ?? draft.head) === "top" ? "บนหัวจอกลาง" : "แถบล่างจอ"})</div>
                    <TvAnnouncePreview text={annText.trim() || curAnnounce?.text || "บ่ายนี้ 14:00 ประชุมหัวหน้าไลน์ที่ห้องประชุมใหญ่ · ทุกคนเตรียมรายงานยอดผลิต"} style={annStyle} look={annLook} at={announceAt(centralDraft?.head ?? draft.head)} />
                    <div className="text-[11px] text-slate-400">ตัวอย่างเล่นแอนิเมชันเสมอ · ทีวีที่ตั้งแอนิเมชัน &quot;ปิด (นิ่ง)&quot; จะไม่ขยับ · ตำแหน่งบน/ล่างเลือกที่แท็บ หน้าตาจอ › หัวจอกลาง</div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {annStyleDirty && <span className="mr-auto text-sm text-amber-700">หน้าตาประกาศยังไม่บันทึก</span>}
                  <button type="button" className={btn} onClick={() => setAnnStyle(DEFAULT_ANNOUNCE_STYLE)}>กลับเป็นแบบเดิม</button>
                  <button type="button" className={btn} disabled={!annStyleDirty} onClick={() => setAnnStyle(savedAnnStyle)}>คืนค่าที่บันทึกไว้</button>
                  <button type="button" className={btnBlue} disabled={!annStyleDirty} onClick={() => void saveAnnStyle(annStyle)}><Icon value="i:device-floppy" size={14} />บันทึกหน้าตาประกาศ</button>
                </div>
              </Section>
            </div>
          )}

          {/* ── แจ้งเตือน: จอเด้ง · ประกาศ · สรุปเช้า · ทดสอบเสียง (เจ้าของเลือก 2026-12-07 รอบ 2) ── */}
          {tab === "urgent" && <TvUrgentPanel list={data.live?.urgent ?? []} devices={data.devices} defAnim={data.live?.urgentAnim ?? DEFAULT_URGENT_ANIM} onChange={setUrgent} onDefAnim={(urgentAnim) => setData((d) => (d ? { ...d, live: { ...(d.live ?? { announce: null, soundTest: null }), urgentAnim } } : d))} />}

          {tab === "alerts" && (
            <div className="space-y-3">
              <Section title="ทดสอบเสียงบนทีวี" hint="ทีวีเล่นเสียงที่เลือก + ขึ้นจอเด้ง 'ทดสอบเสียง' ภายในไม่กี่วินาที (ไม่ติดช่องสด = ภายใน 1 นาที) · กล่องบางรุ่นต้องกดรีโมต 1 ครั้งหลังเปิดเครื่องเสียงถึงจะดัง">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <select value={test.kind} onChange={(e) => setTest({ ...test, kind: e.target.value as TvSoundKind })} className="rounded-lg border border-slate-300 px-2 py-1">
                    {TV_SOUND_KINDS.map((k) => <option key={k} value={k}>{SOUND_LABEL[k]}</option>)}
                  </select>
                  <select value={test.dept} onChange={(e) => setTest({ ...test, dept: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1">
                    <option value="">เสียงกลาง</option>
                    {draft.playlist.map((p) => <option key={p.dept} value={p.dept}>เสียงแผนก {deptByKey(p.dept)?.label ?? p.dept}</option>)}
                  </select>
                  <select value={test.device} onChange={(e) => setTest({ ...test, device: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1">
                    <option value="">ทีวีทุกเครื่อง</option>
                    {active.filter((d) => !d.revoked_at).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <button type="button" className={btn} onClick={() => playTvSound(test.kind, (test.dept || null) as Parameters<typeof playTvSound>[1], draft.sound.volume)}><Icon value="i:volume" size={14} />ฟังที่เครื่องนี้</button>
                  <button type="button" className={btnBlue} onClick={() => void testSound()}><Icon value="i:device-tv" size={14} />ส่งเสียงไปทีวี</button>
                </div>
                {!draft.sound.on && <div className="text-xs text-amber-700">เสียงทีวีปิดอยู่ (แท็บ เสียง) — ปุ่มทดสอบยังดัง แต่เสียงเตือนปกติจะเงียบ</div>}
              </Section>

              {gate("alerts", <>
              <Section title="จอเด้งแจ้งเตือน" hint="เด้งเต็มจอพร้อมรูปสินค้า · ใครเปิด · เสียงของแผนก — แล้วกลับจอเดิมเอง">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft.popup.on} onChange={(e) => set({ popup: { ...draft.popup, on: e.target.checked } })} />เปิดจอเด้ง</label>
                <div className={`space-y-2 ${draft.popup.on ? "" : "pointer-events-none opacity-50"}`}>
                  <NumRow label="ค้างจอใบละ" unit="วินาที" value={draft.popup.seconds} min={3} max={30} onChange={(v) => set({ popup: { ...draft.popup, seconds: v } })} />
                  <NumRow label="เด้งพร้อมกันได้สูงสุด" unit="ใบ (ที่เหลือรวมเป็น '+อีก N งาน')" value={draft.popup.max} min={1} max={10} onChange={(v) => set({ popup: { ...draft.popup, max: v } })} />
                  {/* เหตุการณ์ต่อแผนกเก็บในรายการวน → เครื่องที่ใช้รายการวนของค่ากลาง แก้ตรงนี้ไม่ได้ */}
                  {target && !devOwn.includes("playlist") && <div className="text-xs text-amber-700">เหตุการณ์ต่อแผนกเก็บรวมกับ &quot;รายการวน&quot; — เครื่องนี้ใช้รายการวนของค่ากลางอยู่ · อยากตั้งเอง ให้เปลี่ยนแท็บ รายการวน เป็น &quot;ตั้งเอง&quot; ก่อน</div>}
                  <div className={`divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm ${target && !devOwn.includes("playlist") ? "pointer-events-none opacity-50" : ""}`}>
                    <div className="px-3 py-2 text-xs font-medium text-slate-500">ติ๊กว่าแต่ละแผนกให้เด้งเมื่อไหร่</div>
                        {draft.playlist.map((p, i) => {
                          const evs = p.pop ?? DEFAULT_POP;
                          const dd = deptByKey(p.dept);
                          return (
                            <div key={p.dept} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 ${p.on ? "" : "opacity-50"}`}>
                              <span className="flex w-40 min-w-0 items-center gap-1.5 font-medium"><Icon value={dd?.icon ?? "i:building"} size={16} /><span className="truncate">{dd?.label ?? p.dept}</span></span>
                              {(Object.keys(TV_POP_EVENTS) as TvPopEvent[]).map((ev) => (
                                <label key={ev} className="flex items-center gap-1.5" title={TV_POP_EVENTS[ev].hint}>
                                  <input type="checkbox" checked={evs.includes(ev)}
                                    onChange={(e) => set({ playlist: draft.playlist.map((x, k) => (k === i ? { ...x, pop: e.target.checked ? [...evs, ev] : evs.filter((v) => v !== ev) } : x)) })} />{TV_POP_EVENTS[ev].label}
                                </label>
                              ))}
                            </div>
                          );
                        })}
                  </div>
                  <div className="text-xs text-slate-500">{(Object.keys(TV_POP_EVENTS) as TvPopEvent[]).map((ev) => `${TV_POP_EVENTS[ev].label} = ${TV_POP_EVENTS[ev].hint}`).join(" · ")}</div>
                </div>
              </Section>

              <Section title="สรุปงานตอนเช้า" hint="เต็มจอรวมทุกแผนก: งานค้าง · เลยกำหนด · ครบกำหนดวันนี้ — วันละครั้งตามเวลาที่ตั้ง">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.morning.on} onChange={(e) => set({ morning: { ...draft.morning, on: e.target.checked } })} />เปิดสรุปตอนเช้า</label>
                <div className={`flex flex-wrap items-center gap-2 text-sm ${draft.morning.on ? "" : "pointer-events-none opacity-50"}`}>
                  เวลา <input type="time" value={draft.morning.at} onChange={(e) => set({ morning: { ...draft.morning, at: e.target.value } })} className="rounded-lg border border-slate-300 px-2 py-1" />
                  <NumRow label="ค้างจอ" unit="วินาที" value={draft.morning.seconds} min={15} max={600} onChange={(v) => set({ morning: { ...draft.morning, seconds: v } })} />
                </div>
              </Section>
              </>)}
              <SaveBar dirty={settingsDirty} onSave={saveAny} onReset={resetDraft} />
              <p className="text-xs text-slate-500">อยากเห็นหน้าตาจอเด้ง/สรุปเช้า → แท็บ ดูตัวอย่าง มีปุ่มลอง</p>
            </div>
          )}

          {/* ── เสียง ── */}
          {tab === "sound" && (
            <div className="space-y-3">
              {gate("sound", <>
              <Section title="เมื่อไหร่ให้ดัง" hint="กลางคืนเงียบทุกเสียง · กล่องบางรุ่นต้องกดรีโมต 1 ครั้งหลังเปิดเครื่องเสียงถึงจะดัง">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={draft.sound.on} onChange={(e) => setSound({ on: e.target.checked })} />เปิดเสียงทีวี</label>
                <div className={`space-y-2 ${draft.sound.on ? "" : "pointer-events-none opacity-50"}`}>
                  <div className="text-xs font-medium text-slate-500">ข่าวดี (เงียบในช่วงงดแจ้งเตือนเดียวกับ Discord)</div>
                  <div className="flex flex-wrap gap-3 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={draft.sound.newWork} onChange={(e) => setSound({ newWork: e.target.checked })} />งานใหม่เข้า</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={draft.sound.doneWork} onChange={(e) => setSound({ doneWork: e.target.checked })} />งานเสร็จ</label>
                  </div>
                  <div className="text-xs font-medium text-slate-500">เสียงเตือน</div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.sound.alert} onChange={(e) => setSound({ alert: e.target.checked })} />เตือนเมื่อกล่องเพิ่งเปลี่ยนเป็นสีแดง</label>
                  <div className={`flex flex-wrap items-center gap-2 pl-6 text-sm ${draft.sound.alert ? "" : "opacity-50"}`}>
                    ยังแดงอยู่ ดังซ้ำทุก
                    <select value={draft.sound.alertRepeatMin} onChange={(e) => setSound({ alertRepeatMin: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-2 py-1">
                      <option value={0}>ไม่ดังซ้ำ</option>
                      {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m} นาที</option>)}
                      {![0, 5, 10, 15, 30, 60].includes(draft.sound.alertRepeatMin) && <option value={draft.sound.alertRepeatMin}>{draft.sound.alertRepeatMin} นาที</option>}
                    </select>
                  </div>
                  <label className={`flex items-center gap-2 pl-6 text-sm ${draft.sound.alert ? "" : "opacity-50"}`}><input type="checkbox" checked={draft.sound.alertIgnoreQuiet} onChange={(e) => setSound({ alertIgnoreQuiet: e.target.checked })} />ดังแม้อยู่ในช่วงงดแจ้งเตือน Discord (กลางคืนยังเงียบ)</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.sound.stale} onChange={(e) => setSound({ stale: e.target.checked })} />ดังเมื่อขึ้นแถบ &quot;ข้อมูลไม่อัปเดต&quot;</label>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    ความดังรวม <input type="range" min={0} max={100} value={draft.sound.volume} onChange={(e) => setSound({ volume: Number(e.target.value) })} onPointerUp={() => playTvSound("done", null, draft.sound.volume)} /> {draft.sound.volume}
                  </div>
                </div>
              </Section>
              </>)}
              <SaveBar dirty={settingsDirty} onSave={saveAny} onReset={resetDraft} />
              {target && <p className="text-xs text-slate-500">ไฟล์เสียงที่อัด/อัปข้างล่าง ใช้ร่วมกันทุกเครื่อง</p>}
              <TvSoundPanel masterVolume={draft.sound.volume} depts={draft.playlist.map((p) => p.dept)} />
            </div>
          )}

          {/* ── ตัวเลือก ── */}
          {tab === "options" && (
            <div className="space-y-3">
              {gate("options", <>
              <Section title="กลางคืน" hint="ช่วงนี้ทีวีไม่วนจอ และไม่แจ้งว่าทีวีหลุด">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.night.on} onChange={(e) => set({ night: { ...draft.night, on: e.target.checked } })} />เปิดโหมดกลางคืน</label>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  ตั้งแต่ <input type="time" value={draft.night.from} onChange={(e) => set({ night: { ...draft.night, from: e.target.value } })} className="rounded-lg border border-slate-300 px-2 py-1" />
                  ถึง <input type="time" value={draft.night.to} onChange={(e) => set({ night: { ...draft.night, to: e.target.value } })} className="rounded-lg border border-slate-300 px-2 py-1" />
                  <select value={draft.night.mode} onChange={(e) => set({ night: { ...draft.night, mode: e.target.value as "clock" | "dim" } })} className="rounded-lg border border-slate-300 px-2 py-1">
                    <option value="clock">จอดำ + นาฬิกาลอยไปมา (ถนอมจอ)</option>
                    <option value="dim">หรี่จอแผนกล่าสุด</option>
                  </select>
                </div>
              </Section>
              <Section title="จอ">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.alertBanner} onChange={(e) => set({ alertBanner: e.target.checked })} />แถบแดงตัวใหญ่บนสุด เมื่อมีกล่องเข้ากฎ &quot;เป็นสีแดง&quot;</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.burnIn} onChange={(e) => set({ burnIn: e.target.checked })} />กันจอค้างภาพ (ขยับทั้งจอ 2 พิกเซลทุก 5 นาที — คนดูไม่รู้สึก)</label>
              </Section>
              <Section title="เวลา">
                <NumRow label="กด OK หยุดดูจอแล้ว เล่นต่อเองหลัง" unit="นาที" value={draft.resumeMin} min={1} max={120} onChange={(v) => set({ resumeMin: v })} />
                <NumRow label="ขึ้นแถบ 'ข้อมูลไม่อัปเดต' เมื่อดึงข้อมูลไม่ได้เกิน" unit="นาที" value={draft.staleMin} min={2} max={120} onChange={(v) => set({ staleMin: v })} />
                {/* แจ้งทีวีหลุด = ค่าเดียวทุกเครื่อง (ตั้งที่ค่ากลางเท่านั้น) */}
                {!target && <NumRow label="แจ้ง Discord ว่าทีวีหลุด เมื่อเงียบเกิน" unit="นาที" value={draft.offlineMin} min={5} max={720} onChange={(v) => set({ offlineMin: v })} />}
              </Section>
              </>)}
              {target && <p className="text-xs text-slate-500">แจ้ง Discord ว่าทีวีหลุด (เงียบเกิน {offlineMin} นาที · นับช่วงกลางคืนของค่ากลาง) ใช้ค่าเดียวทุกเครื่อง — แก้ที่ ค่ากลาง</p>}
              <SaveBar dirty={settingsDirty} onSave={saveAny} onReset={resetDraft} />
            </div>
          )}

          {/* ── ขอบจอ (overscan · เจ้าของเลือก 2026-12-07) ── */}
          {tab === "screen" && (
            <div className="space-y-3">
              <p className="text-sm text-slate-600">ทีวีบางรุ่นขยายภาพเกินกรอบ ทำให้หัวจอ/มุมโดนตัด → เว้นขอบเป็น % แล้วจอทั้งหมดจะย่อเข้ามาอยู่ในกรอบที่เหลือ · ปกติตั้ง <b>แยกทีละเครื่อง</b> (กดชื่อเครื่องด้านบน แล้วเลือก &quot;ตั้งเอง&quot;)</p>
              {gate("screen", <OverscanPanel key={target || "central"} value={draft.overscan} onChange={(o) => set({ overscan: o })} />)}
              <SaveBar dirty={settingsDirty} onSave={saveAny} onReset={resetDraft} />
              <Section title="กรอบเล็งบนทีวีจริง" hint="ทีวีโชว์เส้นเขียว (ขอบที่ตั้งไว้) + มุมเล็ง 4 มุม + ไม้บรรทัดเลข 1–10% จากขอบ นาน 1 นาที — ยืนดูหน้าทีวี: เห็นมุมเขียวครบ 4 มุม = พอดี · เลขเหลืองที่เห็นใกล้ขอบสุด = ทีวีตัดไปเท่านั้น">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <select value={guideDev || target} onChange={(e) => setGuideDev(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1" aria-label="โชว์กรอบเล็งที่ทีวีเครื่องไหน">
                    <option value="">ทีวีทุกเครื่อง</option>
                    {active.filter((d) => !d.revoked_at).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                  <button type="button" className={btnBlue} onClick={() => void sendGuide(60)}><Icon value="i:target" size={14} />โชว์กรอบเล็งบนทีวี 1 นาที</button>
                  <button type="button" className={btn} onClick={() => void sendGuide(0)}>ปิดกรอบเล็ง</button>
                </div>
                <p className="text-xs text-slate-500">วิธีปรับ: กดโชว์กรอบ → ดูเลขที่ทีวี → ใส่ค่าด้านที่โดนตัดตามเลขนั้น → กดบันทึก (ทีวีที่โชว์กรอบอยู่เปลี่ยนตามทันที) → ทำซ้ำจนเห็นมุมเขียวครบ</p>
              </Section>
            </div>
          )}

          {/* ── ดูตัวอย่าง ── */}
          {tab === "preview" && (
            <div className="space-y-2">
              <p className="text-sm text-slate-500">เหมือนทีวีจริงทุกอย่าง (แบบที่เผยแพร่แล้ว) · ลองกดคีย์บอร์ดแทนรีโมต: ← → เปลี่ยนแผนก · Enter/Space หยุด/เล่นต่อ{settingsDirty ? " · ค่าตั้งที่ยังไม่บันทึกยังไม่มีผลในตัวอย่าง" : ""}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btn} onClick={() => setDemo({ kind: "popup", at: Date.now() })}><Icon value="i:bell" size={16} />ลองจอเด้ง</button>
                <button type="button" className={btn} onClick={() => setDemo({ kind: "morning", at: Date.now() })}><Icon value="i:sun" size={16} />ลองสรุปตอนเช้า</button>
                <label className={`${btn} cursor-pointer`}><input type="checkbox" checked={previewGuide} onChange={(e) => setPreviewGuide(e.target.checked)} />โชว์กรอบเล็งขอบจอ</label>
              </div>
              <TvKiosk key={target || "central"} fetcher={previewFetcher} preview demo={demo} showGuide={previewGuide} />
            </div>
          )}
        </>}
      </div>
    </PlaygroundShell>
  );
}

/** รายการวน — ลากที่ตัวจับเพื่อเรียง (แตะตัวจับ = เมนู ขึ้น/ลง/บนสุด/ล่างสุด) · ของกลาง components/sortable-list */
function PlaylistRows({ draft, set, render }: {
  draft: TvSettings; set: (p: Partial<TvSettings>) => void;
  render: (p: TvSettings["playlist"][number], i: number, rowProps: Record<string, unknown> & { className: string }, handle: React.ReactNode) => React.ReactNode;
}) {
  const { rowProps, handleProps, rowCls } = useDragReorder((from, to) => set({ playlist: moveItem(draft.playlist, from, to) }));
  return (
    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
      {draft.playlist.map((p, i) => render(p, i, { ...rowProps(i), className: rowCls(i) }, <DragHandle {...handleProps(i)} title="ลากเพื่อเรียงลำดับ" />))}
    </div>
  );
}

/** หัวข้อค่าตั้งของแต่ละแท็บ — โหมดเครื่อง: สลับ "ใช้ค่ากลาง / ตั้งเอง" (ใช้ค่ากลาง = โชว์ค่ากลางแบบแก้ไม่ได้)
 *  โหมดค่ากลาง: บอกว่าเครื่องไหนตั้งเองอยู่ (แก้ค่ากลางแล้วเครื่องนั้นไม่เปลี่ยนตาม) */
function GroupGate({ group, device, own, onToggle, owners, children }: {
  group: TvSettingGroup; device: string | null; own: boolean; onToggle: (own: boolean) => void; owners: string[]; children: React.ReactNode;
}) {
  const label = TV_SETTING_GROUPS[group].label;
  if (!device) return <>
    {owners.length > 0 && <div className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-800">&quot;{label}&quot; ตั้งเองอยู่ที่ {owners.join(", ")} — แก้ค่ากลางตรงนี้แล้วเครื่องนั้นไม่เปลี่ยนตาม</div>}
    {children}
  </>;
  return <>
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-slate-800">{label} ของ {device}</div>
        <div className="text-xs text-slate-500">{own ? "ตั้งเอง — ไม่เปลี่ยนตามค่ากลาง" : "ใช้ค่ากลาง — แก้ค่ากลางแล้วเครื่องนี้เปลี่ยนตาม"}</div>
      </div>
      <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 text-sm" role="group" aria-label={`${label}: ใช้ค่ากลาง หรือ ตั้งเอง`}>
        <button type="button" aria-pressed={!own} onClick={() => onToggle(false)} className={`px-3 py-1.5 ${!own ? "bg-blue-50 text-blue-800" : "bg-white hover:bg-slate-50"}`}>ใช้ค่ากลาง</button>
        <button type="button" aria-pressed={own} onClick={() => onToggle(true)} className={`border-l border-slate-300 px-3 py-1.5 ${own ? "bg-blue-50 text-blue-800" : "bg-white hover:bg-slate-50"}`}>ตั้งเอง</button>
      </div>
    </div>
    <div className={own ? "space-y-3" : "pointer-events-none select-none space-y-3 opacity-60"} aria-disabled={!own}>{children}</div>
  </>;
}

/** ตั้งระยะเว้นขอบจอ — ทุกด้านเท่ากัน (แถบเดียว) หรือแยก บน/ล่าง/ซ้าย/ขวา · รูปจำลองจอเห็นผลทันทีก่อนบันทึก */
function OverscanPanel({ value, onChange }: { value: TvOverscan; onChange: (o: TvOverscan) => void }) {
  const allSame = value.top === value.right && value.right === value.bottom && value.bottom === value.left;
  const [split, setSplit] = useState(!allSame);
  const setAll = (v: number) => onChange({ top: v, right: v, bottom: v, left: v });
  return (
    <Section title="ระยะเว้นขอบจอ" hint={`0–${TV_OVERSCAN_MAX}% ของจอ (ทีละ 0.5) · ตอนนี้: ${overscanLabel(value)}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="ตั้งทุกด้านเท่ากัน หรือ แยกด้าน">
          <button type="button" aria-pressed={!split} onClick={() => { setSplit(false); if (!allSame) setAll(Math.max(value.top, value.right, value.bottom, value.left)); }} className={`px-3 py-1.5 ${!split ? "bg-blue-50 text-blue-800" : "bg-white hover:bg-slate-50"}`}>ทุกด้านเท่ากัน</button>
          <button type="button" aria-pressed={split} onClick={() => setSplit(true)} className={`border-l border-slate-300 px-3 py-1.5 ${split ? "bg-blue-50 text-blue-800" : "bg-white hover:bg-slate-50"}`}>แยก บน/ล่าง/ซ้าย/ขวา</button>
        </div>
        <span className="text-xs text-slate-500">ตั้งเร็ว:</span>
        {[0, 2, 3, 5].map((v) => <button key={v} type="button" className={btn} onClick={() => setAll(v)}>{v === 0 ? "ไม่เว้น" : `${v}%`}</button>)}
      </div>
      <div className="grid gap-4 sm:grid-cols-[1fr_240px]">
        <div className="space-y-2">
          {split
            ? TV_OVERSCAN_SIDES.map(([k, l]) => <RangeInput key={k} label={`ขอบ${l}`} value={value[k]} min={0} max={TV_OVERSCAN_MAX} step={0.5} unit="%" onChange={(v) => onChange({ ...value, [k]: v })} />)
            : <RangeInput label="ทุกด้าน" value={value.top} min={0} max={TV_OVERSCAN_MAX} step={0.5} unit="%" onChange={setAll} />}
        </div>
        {/* รูปจำลองจอ: ดำ = ส่วนที่เว้น · ฟ้า = ที่จอย่อเข้าไปอยู่ */}
        <div>
          <div className="relative w-full overflow-hidden rounded-md border-4 border-slate-700 bg-black" style={{ paddingTop: "56.25%" }} aria-label="รูปจำลองจอทีวี">
            <div className="absolute border border-dashed border-emerald-400 bg-sky-900/70" style={{ top: `${value.top}%`, bottom: `${value.bottom}%`, left: `${value.left}%`, right: `${value.right}%` }}>
              <div className="flex h-full items-center justify-center text-[11px] text-sky-100">จอทีวี</div>
            </div>
          </div>
          <div className="mt-1 text-center text-xs text-slate-500">ดำ = ขอบที่เว้นไว้</div>
        </div>
      </div>
    </Section>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <div className="font-semibold text-slate-800">{title}</div>
      {hint && <div className="text-xs text-slate-500">{hint}</div>}
      {children}
    </div>
  );
}
function NumRow({ label, unit, value, min, max, onChange }: { label: string; unit: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      {label}
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))} className="w-20 rounded-lg border border-slate-300 px-2 py-1" />
      {unit}
    </label>
  );
}
function SaveBar({ dirty, onSave, onReset }: { dirty: boolean; onSave: () => Promise<boolean>; onReset: () => void }) {
  return (
    <div className="flex items-center justify-end gap-2">
      {dirty && <span className="mr-auto text-sm text-amber-700">ยังไม่บันทึก</span>}
      <button type="button" className={btn} disabled={!dirty} onClick={onReset}>คืนค่าเดิม</button>
      <SaveButton onSave={async () => { await onSave(); }} disabled={!dirty} label="บันทึก" />
    </div>
  );
}
