"use client";
/**
 * /admin/tv — ตั้งค่าทีวีโรงงาน (สิทธิ์ tv.manage · เจ้าของเลือก 2026-12-06: ทีวี 1 เครื่องวนทุกแผนก · 30 วิ/จอ · ข้อเสนอ 1,2,3,4,6)
 *   แท็บ: ทีวี (สร้างลิงก์ · ตั้งชื่อ · เห็นล่าสุด · ยกเลิก/คืน · ออกลิงก์ใหม่ · ลบ+ถังขยะ) · รายการวน (ลำดับ · วินาที · เปิด/ปิด · จัดจอ)
 *         · เสียง (ข่าวดี/เตือนกล่องแดง · อัด/อัปได้ · แยกแผนก) · ตัวเลือก (กลางคืน · แถบแดง · กันจอค้าง · เวลาเตือน) · ดูตัวอย่าง (เหมือนทีวีจริง กดรีโมตด้วยคีย์บอร์ดได้)
 *   ทีวีหลุด → Discord เหตุการณ์ที่ 9 (ตั้งห้องที่ /admin/discord?tab=events) · วิธีตั้งกล่อง Mi Box = /admin/tv/setup
 *   ทุกการแก้ลงประวัติ (audit) · ลบ/ยกเลิก/แก้ค่าตั้ง ย้อนกลับได้จากแจ้งผล
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { SaveButton } from "@/components/save-button";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { TvKiosk } from "@/components/tv-dashboard/kiosk";
import { TvSoundPanel } from "@/components/tv-dashboard/sound-panel";
import { playTvSound } from "@/components/tv-dashboard/tv-sound";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { apiFetch } from "@/lib/api";
import { absoluteUrl } from "@/lib/app-url";
import { deptByKey } from "@/lib/dept-status";
import { TV_ANIM_LABEL, type TvAnimMode, type TvLook, type TvSettings } from "@/lib/tv-dashboard";
import type { TvDevice } from "@/lib/tv-dashboard-server";

type Tab = "devices" | "playlist" | "look" | "sound" | "options" | "preview";
type LayoutSum = { version: number; published_at: string | null; published_by: string | null; widgets: number; draftChanged: boolean };
type AdminData = { settings: TvSettings; devices: TvDevice[]; layouts: Record<string, LayoutSum> };

const btn = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40";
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
  const [draft, setDraft] = useState<TvSettings | null>(null);
  const [newLink, setNewLink] = useState<{ id: string; url: string } | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const allowed = can("tv.manage");

  const load = useCallback(async () => {
    setErr(null);
    const r = await apiFetch("/api/tv/admin", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "โหลดไม่สำเร็จ"); return; }
    setData(j as AdminData); setDraft((j as AdminData).settings);
  }, []);
  useEffect(() => {
    if (permsReady && allowed) void load();
    const sp = new URLSearchParams(window.location.search).get("tab");
    if (sp && ["devices", "playlist", "look", "sound", "options", "preview"].includes(sp)) setTab(sp as Tab);
  }, [permsReady, allowed, load]);

  const settingsDirty = !!data && !!draft && !same(data.settings, draft);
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
    setData({ ...data, settings: j.settings }); setDraft(j.settings);
    toast.undo("บันทึกค่าตั้งทีวีแล้ว (ทีวีเปลี่ยนในรอบถัดไป ≤1 นาที)", async () => {
      const rr = await apiFetch("/api/tv/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: before }) });
      const jj = await rr.json().catch(() => ({}));
      if (rr.ok) { setData((d) => (d ? { ...d, settings: jj.settings } : d)); setDraft(jj.settings); }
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

  const previewFetcher = useCallback(async () => {
    const r = await apiFetch("/api/tv/preview", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false as const, status: r.status === 401 || r.status === 403 ? 0 : r.status, error: j.error ?? "โหลดไม่ได้" };
    return { ok: true as const, data: j.data };
  }, []);

  const active = useMemo(() => (data?.devices ?? []).filter((d) => !d.deleted_at), [data]);
  const trash = useMemo(() => (data?.devices ?? []).filter((d) => d.deleted_at), [data]);

  if (permsReady && !allowed) return <PlaygroundShell><AccessDenied message="ต้องมีสิทธิ์ จัดการทีวีโรงงาน (tv.manage)" /></PlaygroundShell>;

  const set = (patch: Partial<TvSettings>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setSound = (patch: Partial<TvSettings["sound"]>) => setDraft((d) => (d ? { ...d, sound: { ...d.sound, ...patch } } : d));
  const setLook = (patch: Partial<TvLook>) => setDraft((d) => (d ? { ...d, look: { ...d.look, ...patch } } : d));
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
            { key: "sound", label: "เสียง", icon: "i:volume" },
            { key: "options", label: "ตัวเลือก", icon: "i:settings" },
            { key: "preview", label: "ดูตัวอย่าง", icon: "i:eye" },
          ]} />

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
                  <p className="text-xs text-emerald-800">ใส่ลิงก์นี้เป็น "หน้าเริ่มต้น" ของแอปเบราว์เซอร์บนกล่อง (ดูขั้นตอนที่ วิธีตั้งกล่อง Mi Box) · ลิงก์ให้ดูได้อย่างเดียว ไม่เห็นราคา/ต้นทุน/เงินเดือน</p>
                </div>
              )}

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
              <PlaylistRows draft={draft} set={set} render={(p, i, rowProps, handle) => {
                  const dd = deptByKey(p.dept)!;
                  const ls = data.layouts[p.dept];
                  const upd = (patch: Partial<typeof p>) => set({ playlist: draft.playlist.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
                  return (
                    <div key={p.dept} {...rowProps} className={`flex flex-wrap items-center gap-2 p-3 ${p.on ? "" : "opacity-60"} ${rowProps.className}`}>
                      {handle}
                      <label className="flex items-center gap-2"><input type="checkbox" checked={p.on} onChange={(e) => upd({ on: e.target.checked })} /><Icon value={dd.icon} size={18} /><span className="font-medium">{dd.label}</span></label>
                      <span className="text-xs text-slate-400">{ls?.version ? `เวอร์ชัน ${ls.version} · ${ls.widgets} กล่อง${ls.draftChanged ? " · มีร่างยังไม่เผยแพร่" : ""}` : "ใช้แม่แบบตั้งต้น"}</span>
                      <div className="ml-auto flex items-center gap-2">
                        <select value={p.anim ?? ""} onChange={(e) => upd({ anim: (e.target.value || undefined) as TvAnimMode | undefined })} title="แอนิเมชันของจอนี้" className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
                          <option value="">แอนิเมชัน: ตามค่าหลัก</option>
                          {(Object.keys(TV_ANIM_LABEL) as TvAnimMode[]).map((m) => <option key={m} value={m}>แอนิเมชัน: {TV_ANIM_LABEL[m]}</option>)}
                        </select>
                        <select value={p.seconds} onChange={(e) => upd({ seconds: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
                          {[10, 15, 20, 30, 45, 60, 90, 120, 180, 300].map((s) => <option key={s} value={s}>{s < 60 ? `${s} วินาที` : `${s / 60} นาที`}</option>)}
                          {![10, 15, 20, 30, 45, 60, 90, 120, 180, 300].includes(p.seconds) && <option value={p.seconds}>{p.seconds} วินาที</option>}
                        </select>
                        <Link href={`/admin/tv/editor?dept=${p.dept}`} className={btn}>จัดจอ</Link>
                      </div>
                    </div>
                  );
              }} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.skipEmpty} onChange={(e) => set({ skipEmpty: e.target.checked })} />ข้ามจอที่ยังไม่มีข้อมูล (เช่น แผนกที่ยังไม่มีหน้าส่งตัวเลข)</label>
              <SaveBar dirty={settingsDirty} onSave={() => saveSettings()} onReset={() => setDraft(data.settings)} />
            </div>
          )}

          {/* ── หน้าตาจอ (เจ้าของเลือก 2026-12-07) ── */}
          {tab === "look" && (
            <div className="space-y-3">
              <Section title="หน้าตา">
                <div className="flex flex-wrap gap-2 text-sm">
                  {([["digital", "ดิจิทัลมืด", "พื้นมืด เส้นฟ้า ตัวเลขแบบจอควบคุม"], ["classic", "ขาวแบบเดิม", "กล่องขาวบนพื้นเทา"]] as const).map(([k, label, hint]) => (
                    <button key={k} type="button" onClick={() => setLook({ theme: k })}
                      className={`rounded-xl border px-4 py-2 text-left ${draft.look.theme === k ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 hover:bg-slate-50"}`}>
                      <div className="font-medium">{label}</div><div className="text-xs text-slate-500">{hint}</div>
                    </button>
                  ))}
                </div>
              </Section>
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
                {([
                  ["seconds", "นาฬิกามีวินาที (โคลอนกะพริบ)"],
                  ["countUp", "ตัวเลขวิ่งนับขึ้น/ลง เมื่อข้อมูลเปลี่ยน"],
                  ["images", "รูปสินค้าในแถวตาราง (ไม่มีรูป = ไอคอนกล่อง)"],
                  ["bigImages", "รูปสินค้าใหญ่ขึ้น (เห็นชัดจากไกล แต่แถวต่อจอลดลง)"],
                  ["scroll", "รายการเลื่อนขึ้นเองวนไป เมื่องานเกินกล่อง (เห็นครบทุกแถว สูงสุด 30)"],
                  ["pulse", "กล่องสีแดงกะพริบขอบ"],
                  ["bars", "แถบความคืบหน้าใต้แถว"],
                  ["ticker", "แถบข่าววิ่งบนหัวจอ (งานเลยกำหนดของจอนั้น)"],
                  ["scan", "เส้นสแกนวิ่งผ่านจอ (กินเครื่องนิดหน่อย)"],
                  ["grid", "พื้นหลังตารางเส้นขยับ (กินเครื่องนิดหน่อย)"],
                ] as [keyof TvLook, string][]).map(([k, label]) => (
                  <label key={k} className={`flex items-center gap-2 text-sm ${k === "bigImages" && !draft.look.images ? "opacity-50" : ""}`}>
                    <input type="checkbox" checked={draft.look[k] === true} disabled={k === "bigImages" && !draft.look.images} onChange={(e) => setLook({ [k]: e.target.checked } as Partial<TvLook>)} />{label}
                  </label>
                ))}
              </Section>
              <SaveBar dirty={settingsDirty} onSave={() => saveSettings()} onReset={() => setDraft(data.settings)} />
              <p className="text-xs text-slate-500">บันทึกแล้วดูผลได้ที่แท็บ ดูตัวอย่าง · ทีวีจริงเปลี่ยนตามภายใน 1 นาที</p>
            </div>
          )}

          {/* ── เสียง ── */}
          {tab === "sound" && (
            <div className="space-y-3">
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
              <SaveBar dirty={settingsDirty} onSave={() => saveSettings()} onReset={() => setDraft(data.settings)} />
              <TvSoundPanel masterVolume={draft.sound.volume} depts={draft.playlist.map((p) => p.dept)} />
            </div>
          )}

          {/* ── ตัวเลือก ── */}
          {tab === "options" && (
            <div className="space-y-3">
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
                <NumRow label="แจ้ง Discord ว่าทีวีหลุด เมื่อเงียบเกิน" unit="นาที" value={draft.offlineMin} min={5} max={720} onChange={(v) => set({ offlineMin: v })} />
              </Section>
              <SaveBar dirty={settingsDirty} onSave={() => saveSettings()} onReset={() => setDraft(data.settings)} />
            </div>
          )}

          {/* ── ดูตัวอย่าง ── */}
          {tab === "preview" && (
            <div className="space-y-2">
              <p className="text-sm text-slate-500">เหมือนทีวีจริงทุกอย่าง (แบบที่เผยแพร่แล้ว) · ลองกดคีย์บอร์ดแทนรีโมต: ← → เปลี่ยนแผนก · Enter/Space หยุด/เล่นต่อ{settingsDirty ? " · ค่าตั้งที่ยังไม่บันทึกยังไม่มีผลในตัวอย่าง" : ""}</p>
              <TvKiosk fetcher={previewFetcher} preview />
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
