"use client";
/**
 * ของกลางสำหรับ "หน้าตั้งค่าย่อย" ของทีวีโรงงาน (รายการวน · หน้าตาจอและขอบจอ · เสียง · ฯลฯ) — ดีไซน์ทีวีโรงงาน 2026-12-08
 *   useTvSettingsScope() = โหลด /api/tv/admin · เลือก ค่ากลาง / เครื่อง · ร่าง · บันทึก (ค่ากลาง หรือ override เฉพาะหัวข้อที่ "ตั้งเอง") · รีเซ็ต · ย้อนกลับจากแจ้งผล
 *   <TvSubPageHeader>  = ‹ กลับหน้าแรก + หัวเรื่อง + คำอธิบาย
 *   <TvScopeBar>       = "ตั้งค่าให้" ชิปค่ากลาง/เครื่อง + แถบอธิบาย (+ คัดลอกค่าจากเครื่องอื่น · ดูตัวอย่างเครื่องนี้)
 *   <TvGroupGate>      = เครื่อง: สลับ ใช้ค่ากลาง / ตั้งเอง · ค่ากลาง: บอกว่าเครื่องไหนตั้งเองอยู่
 *   <TvSettingsCard>   = การ์ดหัวข้อ (หัว + คำอธิบาย + เนื้อหา)
 *   <TvSaveBar>        = แถบล่างติดจอ บันทึกแล้ว/ยังไม่ได้บันทึก · รีเซ็ต · บันทึก
 * ค่ากลาง = ค่าเริ่มต้นของเครื่องใหม่ · เครื่องที่ตั้งเอง override เป็นกลุ่ม (mergeTvSettings / pickOverride / TV_SETTING_GROUPS)
 * ไม่ใช้กับหน้า ประกาศ (ไม่ผูกกับค่ากลาง/เครื่อง)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { SaveButton } from "@/components/save-button";
import { apiFetch } from "@/lib/api";
import { TV_SETTING_GROUPS, cleanTvOverride, mergeTvSettings, overrideGroups, pickOverride, type TvLive, type TvSettingGroup, type TvSettings } from "@/lib/tv-dashboard";
import type { TvDevice } from "@/lib/tv-dashboard-server";

export type TvLayoutSum = { version: number; published_at: string | null; published_by: string | null; widgets: number; draftChanged: boolean; pages?: number; cycleSec?: number | null };
export type TvAdminData = { settings: TvSettings; devices: TvDevice[]; layouts: Record<string, TvLayoutSum>; live?: TvLive };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function useTvSettingsScope(enabled: boolean) {
  const toast = useToast();
  const [data, setData] = useState<TvAdminData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [centralDraft, setCentralDraft] = useState<TvSettings | null>(null);
  const [target, setTarget] = useState("");
  const targetRef = useRef("");
  const [devDraft, setDevDraft] = useState<TvSettings | null>(null);
  const [devOwn, setDevOwn] = useState<TvSettingGroup[]>([]);
  const draft = target ? devDraft : centralDraft;
  const setDraft = target ? setDevDraft : setCentralDraft;

  const loadDev = (d: TvAdminData, ov: unknown) => {
    setDevDraft(mergeTvSettings(d.settings, ov));
    setDevOwn(overrideGroups(cleanTvOverride(ov)));
  };

  const load = useCallback(async () => {
    setErr(null);
    const r = await apiFetch("/api/tv/admin", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "โหลดไม่สำเร็จ"); return; }
    const d = j as TvAdminData;
    setData(d); setCentralDraft(d.settings);
    // ?device=<id> = เปิดมาที่เครื่องนั้นเลย (จากปุ่ม "ตั้งค่าเครื่องนี้" ที่หน้าแรก)
    const want = new URLSearchParams(window.location.search).get("device") ?? "";
    const dev = want ? d.devices.find((x) => x.id === want && !x.deleted_at) : null;
    if (dev) { loadDev(d, dev.settings_override); targetRef.current = dev.id; setTarget(dev.id); }
  }, []);
  useEffect(() => { if (enabled) void load(); }, [enabled, load]);

  const active = useMemo(() => (data?.devices ?? []).filter((d) => !d.deleted_at), [data]);
  const targetDev = target ? active.find((d) => d.id === target) ?? null : null;
  const dirty = target
    ? !!devDraft && !same(cleanTvOverride(targetDev?.settings_override), cleanTvOverride(pickOverride(devDraft, devOwn)))
    : !!data && !!centralDraft && !same(data.settings, centralDraft);

  // กันออกจากหน้าตอนยังไม่บันทึก
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const pickTarget = async (id: string): Promise<boolean> => {
    if (!data) return false;
    if (id === target) return true;
    if (dirty && !(await askConfirm({ title: "ค่าที่แก้ยังไม่ได้บันทึก", message: "เปลี่ยนเครื่องแล้วค่าที่แก้ไว้จะหาย", confirmText: "เปลี่ยนเครื่อง", variant: "danger" }))) return false;
    setCentralDraft(data.settings);
    if (id) loadDev(data, data.devices.find((d) => d.id === id)?.settings_override);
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
    loadDev(data, src?.settings_override ?? {});
    toast.info(`คัดลอกค่าจาก ${src ? `"${src.name}"` : "ค่ากลาง"} แล้ว — กดบันทึกเพื่อใช้`);
  };

  const patchCentral = async (settings: TvSettings) => {
    const r = await apiFetch("/api/tv/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "บันทึกไม่สำเร็จ"); return null; }
    setData((d) => (d ? { ...d, settings: j.settings } : d)); setCentralDraft(j.settings);
    return j.settings as TvSettings;
  };
  const postDevice = async (id: string, override: unknown) => {
    const r = await apiFetch("/api/tv/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "settings", id, override }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "บันทึกไม่สำเร็จ"); return null; }
    setData((d) => (d ? { ...d, devices: d.devices.map((x) => (x.id === j.device.id ? j.device : x)) } : d));
    return j.device as TvDevice;
  };

  const save = async (): Promise<boolean> => {
    if (!data || !draft) return false;
    if (!target) {
      const before = data.settings;
      if (!(await patchCentral(draft))) return false;
      toast.undo("บันทึกค่ากลางแล้ว (ทีวีที่ใช้ค่ากลางเปลี่ยนในรอบถัดไป ≤1 นาที)", () => { void patchCentral(before); });
      return true;
    }
    if (!targetDev || !devDraft) return false;
    const id = targetDev.id, name = targetDev.name, before = targetDev.settings_override ?? {};
    if (!(await postDevice(id, pickOverride(devDraft, devOwn)))) return false;
    toast.undo(`บันทึกค่าของ "${name}" แล้ว (ทีวีเครื่องนี้เปลี่ยนในรอบถัดไป ≤1 นาที)`, async () => {
      const dev = await postDevice(id, before);
      if (dev && targetRef.current === id) { setDevDraft(mergeTvSettings(data.settings, dev.settings_override)); setDevOwn(overrideGroups(cleanTvOverride(dev.settings_override))); }
    });
    return true;
  };
  const reset = () => { if (!data) return; if (target) loadDev(data, targetDev?.settings_override); else setCentralDraft(data.settings); };
  const set = (patch: Partial<TvSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  /** เครื่องที่ตั้งหัวข้อนี้เอง (ไม่เปลี่ยนตามค่ากลาง) */
  const ownersOf = (g: TvSettingGroup) => active.filter((d) => overrideGroups(cleanTvOverride(d.settings_override)).includes(g)).map((d) => d.name);

  return { data, err, load, draft, set, setDraft, target, targetDev, active, devOwn, dirty, pickTarget, setOwn, copyFrom, save, reset, ownersOf };
}
export type TvSettingsScope = ReturnType<typeof useTvSettingsScope>;

export function TvSubPageHeader({ title, hint, homeHref = "/admin/tv" }: { title: string; hint?: string; homeHref?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Link href={homeHref} className="self-start py-1 text-sm text-blue-700 hover:underline">‹ กลับหน้าแรก</Link>
      <h1 className="m-0 text-[26px] font-bold text-slate-900">{title}</h1>
      {hint && <p className="m-0 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}

export function TvScopeBar({ scope, onPreview }: { scope: TvSettingsScope; onPreview?: () => void }) {
  const { active, target, targetDev, pickTarget, copyFrom } = scope;
  // ดีไซน์: เครื่องที่ยกเลิกลิงก์แล้วไม่อยู่ในชิป (ยกเว้นกำลังเปิดเครื่องนั้นอยู่)
  const live = active.filter((d) => !d.revoked_at || d.id === target);
  const chips = [{ id: "", label: "ค่ากลาง (ทุกเครื่อง)" }, ...live.map((d) => {
    const n = overrideGroups(cleanTvOverride(d.settings_override)).length;
    return { id: d.id, label: `${d.name} · ${n ? `ตั้งเอง ${n}` : "ใช้ค่ากลาง"}` };
  })];
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] text-slate-700">ตั้งค่าให้</span>
      <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
        {chips.map((c) => (
          <button key={c.id || "central"} type="button" onClick={() => void pickTarget(c.id)} aria-pressed={target === c.id}
            className={`h-[38px] shrink-0 rounded-full border px-3.5 text-sm ${target === c.id ? "border-blue-600 bg-blue-50 text-blue-800" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
            {c.label}
          </button>
        ))}
      </div>
      <div className={`flex flex-wrap items-center gap-2.5 rounded-[10px] px-3.5 py-2.5 text-[13px] ${targetDev ? "bg-blue-50 text-blue-900" : "bg-slate-100 text-slate-600"}`}>
        <span className="min-w-[200px] flex-1">
          {targetDev
            ? <>กำลังตั้งเฉพาะ &ldquo;{targetDev.name}&rdquo; — หัวข้อที่ &ldquo;ตั้งเอง&rdquo; ไม่เปลี่ยนตามค่ากลาง</>
            : <>กำลังแก้ค่ากลาง — ทุกเครื่องที่ &ldquo;ใช้ค่ากลาง&rdquo; จะเปลี่ยนตาม · อยากให้เครื่องไหนต่างออกไป เลือกเครื่องนั้นด้านบน</>}
        </span>
        {targetDev && <>
          <select value="" onChange={(e) => copyFrom(e.target.value)} aria-label="คัดลอกค่าจากเครื่องอื่น" className="h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-[13px]">
            <option value="">คัดลอกค่าจากเครื่องอื่น…</option>
            {live.filter((d) => d.id !== targetDev.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            <option value="central">กลับไปใช้ค่ากลางทั้งหมด</option>
          </select>
          {onPreview && <button type="button" onClick={onPreview} className="h-[34px] rounded-lg border border-slate-300 bg-white px-3 text-[13px] hover:bg-slate-50">ดูตัวอย่างเครื่องนี้</button>}
        </>}
      </div>
    </div>
  );
}

/** หัวข้อค่าตั้ง — โหมดเครื่อง: สลับ "ใช้ค่ากลาง / ตั้งเอง" (ใช้ค่ากลาง = โชว์ค่ากลางแบบแก้ไม่ได้) · โหมดค่ากลาง: บอกว่าเครื่องไหนตั้งเองอยู่ */
export function TvGroupGate({ scope, group, children }: { scope: TvSettingsScope; group: TvSettingGroup; children: React.ReactNode }) {
  const label = TV_SETTING_GROUPS[group].label;
  const dev = scope.targetDev;
  if (!dev) {
    const owners = scope.ownersOf(group);
    return <>
      {owners.length > 0 && <div className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-800">&quot;{label}&quot; ตั้งเองอยู่ที่ {owners.join(", ")} — แก้ค่ากลางตรงนี้แล้วเครื่องนั้นไม่เปลี่ยนตาม</div>}
      {children}
    </>;
  }
  const own = scope.devOwn.includes(group);
  return <>
    <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-slate-200 bg-white px-[18px] py-3 text-sm">
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-slate-800">{label} ของ {dev.name}</div>
        <div className="text-xs text-slate-500">{own ? "ตั้งเอง — ไม่เปลี่ยนตามค่ากลาง" : "ใช้ค่ากลาง — แก้ค่ากลางแล้วเครื่องนี้เปลี่ยนตาม"}</div>
      </div>
      <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 text-sm" role="group" aria-label={`${label}: ใช้ค่ากลาง หรือ ตั้งเอง`}>
        <button type="button" aria-pressed={!own} onClick={() => scope.setOwn(group, false)} className={`px-3 py-1.5 ${!own ? "bg-blue-50 text-blue-800" : "bg-white hover:bg-slate-50"}`}>ใช้ค่ากลาง</button>
        <button type="button" aria-pressed={own} onClick={() => scope.setOwn(group, true)} className={`border-l border-slate-300 px-3 py-1.5 ${own ? "bg-blue-50 text-blue-800" : "bg-white hover:bg-slate-50"}`}>ตั้งเอง</button>
      </div>
    </div>
    <div className={own ? "flex flex-col gap-5" : "pointer-events-none flex select-none flex-col gap-5 opacity-60"} aria-disabled={!own}>{children}</div>
  </>;
}

export function TvSettingsCard({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-[14px] border border-slate-200 bg-white">
      <div className="flex flex-col gap-0.5 border-b border-slate-100 px-[18px] py-3.5">
        <span className="text-base font-semibold text-slate-900">{title}</span>
        {hint && <span className="text-[13px] text-slate-500">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

export function TvSaveBar({ scope }: { scope: TvSettingsScope }) {
  return (
    <div className="sticky bottom-3 z-10 flex items-center justify-end gap-2.5 bg-slate-50/95 py-2.5">
      <span className={`mr-auto text-sm ${scope.dirty ? "text-amber-700" : "text-slate-500"}`}>{scope.dirty ? "ยังไม่ได้บันทึก" : "บันทึกแล้ว"}</span>
      {/* ดีไซน์: ปุ่มหน้าตาเดิมแม้บันทึกแล้ว (ข้อความซ้ายบอกสถานะ) · ไม่มีอะไรเปลี่ยน = กดแล้วไม่ทำอะไร */}
      <button type="button" disabled={!scope.dirty} onClick={scope.reset} className="h-11 rounded-[10px] border border-slate-300 bg-white px-5 text-[15px] text-slate-700 hover:bg-slate-50 disabled:cursor-default">รีเซ็ต</button>
      <SaveButton onSave={async () => { await scope.save(); }} disabled={!scope.dirty} label="บันทึก" noIcon
        className="!h-11 !rounded-[10px] !px-[26px] !text-[15px] !font-semibold disabled:!cursor-default disabled:!opacity-100" />
    </div>
  );
}
