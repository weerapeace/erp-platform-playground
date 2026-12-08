"use client";
/**
 * 📺 แท็บ "ประกาศด่วน" ในหน้าตั้งค่าทีวี (/admin/tv) — เจ้าของเลือก 2026-12-08 ข้อ 1-4
 *   · ป๊อปค้างกลางจอทับทุกแผนก (จอยังหมุนข้างหลัง) + เสียงเตือนตอนขึ้น · ค้างจนกดเอาลง หรือหมดเวลา
 *   · ตั้งเวลาเริ่มล่วงหน้าได้ · รายการ ขึ้นจออยู่ / ตั้งเวลาไว้ / จบแล้ว / ถังขยะ — แก้ · เอาลง · ลบ · กู้คืน · ย้อนกลับจากแจ้งผล
 *   · แนบสินค้าด้วยตัวเลือก SKU กลาง (รูปมาเอง) + จำนวนพิมพ์มือ · พิมพ์ชื่อของเองได้ · แนบรูปเพิ่ม (ของกลาง ImageAttachKeys)
 *   · เลือกทีวีที่ขึ้น (ไม่เลือก = ทุกเครื่อง) · ดูตัวอย่างหน้าตาบนทีวีก่อนกดขึ้นจอ
 *   ข้อมูลอยู่ใน china_app_settings skey tv_kiosk_live (urgent[]) · ทุกการกระทำลงประวัติ (tv_urgent)
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { SkuPicker } from "@/components/pickers";
import { ImageAttachKeys } from "@/components/image-attach";
import { ERPDateTime24 } from "@/components/form";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { DEFAULT_URGENT_ANIM, TV_URGENT_ENTER, TV_URGENT_LOOP, urgentState, type TvUrgentAnim, type TvLook, type TvUrgent, type TvUrgentItem, type TvUrgentState } from "@/lib/tv-dashboard";
import type { TvDevice } from "@/lib/tv-dashboard-server";
import { TvUrgentCard } from "./overlays";

const btnBase = "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm disabled:opacity-40";
const btn = `${btnBase} border-slate-300 bg-white hover:bg-slate-50`;
/** ปุ่มหลักสีทึบ — ห้ามต่อท้าย btn (bg-white ชนกับสีทึบ ทำให้ปุ่มขาวตัวหนังสือหาย) */
const btnRed = `${btnBase} border-red-600 bg-red-600 text-white hover:bg-red-700`;
const DUR: [string, string][] = [["", "จนกว่าจะกดเอาลง"], ["15", "15 นาที"], ["30", "30 นาที"], ["60", "1 ชั่วโมง"], ["120", "2 ชั่วโมง"], ["240", "4 ชั่วโมง"], ["480", "ทั้งกะ (8 ชม.)"], ["at", "ถึงเวลาที่กำหนด…"]];
const STATE: Record<TvUrgentState, { label: string; cls: string }> = {
  live: { label: "ขึ้นจออยู่", cls: "bg-red-600 text-white" },
  scheduled: { label: "ตั้งเวลาไว้", cls: "bg-amber-100 text-amber-800" },
  ended: { label: "จบแล้ว", cls: "bg-slate-200 text-slate-600" },
  trash: { label: "ถังขยะ", cls: "bg-slate-100 text-slate-500" },
};
type ItemRow = Omit<TvUrgentItem, "qty"> & { qty: string };
type Form = { id: string | null; title: string; detail: string; items: ItemRow[]; images: string[]; when: "now" | "at"; startAt: string; dur: string; untilAt: string; devices: string[]; anim: TvUrgentAnim | null };
const EMPTY: Form = { id: null, title: "", detail: "", items: [], images: [], when: "now", startAt: "", dur: "", untilAt: "", devices: [], anim: null };
/** ISO → "YYYY-MM-DDTHH:mm" เวลาเครื่อง (ช่อง ERPDateTime24) */
const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (v: string) => { const d = new Date(v); return v && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };
const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" }) : "";
const thumbSrc = (v: string | null) => !v ? null : (/^(https?:)?\/\//.test(v) || v.startsWith("/") ? v : r2ImageUrl(v, 120));

function formOf(u: TvUrgent): Form {
  return {
    id: u.id, title: u.title, detail: u.detail, images: u.images, devices: u.devices ?? [],
    items: u.items.map((i) => ({ ...i, qty: i.qty == null ? "" : String(i.qty) })),
    anim: u.anim ?? null,
    when: "at", startAt: toLocal(u.startAt), dur: u.until ? "at" : "", untilAt: toLocal(u.until),
  };
}
/** ฟอร์ม → ก้อนที่ส่ง API (ไม่มี id = สร้างใหม่) */
function payloadOf(f: Form): Record<string, unknown> {
  const startAt = f.when === "now" ? new Date().toISOString() : fromLocal(f.startAt);
  const startMs = startAt ? Date.parse(startAt) : Date.now();
  const until = f.dur === "" ? null : f.dur === "at" ? fromLocal(f.untilAt) : new Date(startMs + Number(f.dur) * 60_000).toISOString();
  return {
    ...(f.id ? { id: f.id } : {}), title: f.title, detail: f.detail, images: f.images, devices: f.devices, anim: f.anim,
    items: f.items.map((i) => ({ ...i, qty: i.qty.trim() === "" ? null : Number(i.qty.replace(/,/g, "")) })),
    startAt, until,
  };
}
/** ก้อนที่ส่ง → หน้าตาบนทีวี (ดูตัวอย่าง) */
function previewOf(f: Form, by: string | null): TvUrgent {
  const p = payloadOf(f);
  return {
    id: "preview", title: f.title || "หัวข้อประกาศ", detail: f.detail, images: f.images,
    items: (p.items as TvUrgentItem[]).filter((i) => i.name.trim()), startAt: (p.startAt as string) || new Date().toISOString(), until: null, by, at: new Date().toISOString(),
  };
}

export function TvUrgentPanel({ list, devices, defAnim, onChange, onDefAnim }: { list: TvUrgent[]; devices: TvDevice[]; look?: TvLook; defAnim: TvUrgentAnim; onChange: (list: TvUrgent[]) => void; onDefAnim: (a: TvUrgentAnim) => void }) {
  const toast = useToast();
  const [form, setForm] = useState<Form | null>(null);
  const [orig, setOrig] = useState<Form | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  const tvs = devices.filter((d) => !d.deleted_at && !d.revoked_at);
  const dirty = !!form && JSON.stringify(form) !== JSON.stringify(orig);

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/tv/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error ?? "ทำรายการไม่สำเร็จ"); return null; }
      onChange((j.urgent ?? []) as TvUrgent[]);
      return j as { item: TvUrgent | null; previous: TvUrgent | null };
    } finally { setBusy(false); }
  };
  const undoSave = (prev: TvUrgent | null, made: TvUrgent | null) => {
    if (prev) void post({ action: "urgent_save", item: prev });
    else if (made) void post({ action: "urgent_delete", id: made.id });
  };

  const open = (f: Form) => { setForm(f); setOrig(f); };
  const close = async () => {
    if (dirty && !(await askConfirm({ title: "คุณมีข้อมูลที่ยังไม่ได้บันทึก", message: "ต้องการออกโดยไม่บันทึกหรือไม่?", confirmText: "ออกโดยไม่บันทึก", cancelText: "อยู่ต่อ", variant: "danger" }))) return;
    setForm(null); setOrig(null);
  };
  const save = async () => {
    if (!form) return;
    if (!form.title.trim()) { toast.error("พิมพ์หัวข้อประกาศก่อน"); return; }
    if (form.when === "at" && !fromLocal(form.startAt)) { toast.error("เลือกวัน-เวลาที่จะขึ้นจอ"); return; }
    if (form.dur === "at" && !fromLocal(form.untilAt)) { toast.error("เลือกวัน-เวลาที่จะเอาลง"); return; }
    const j = await post({ action: "urgent_save", item: payloadOf(form) });
    if (!j) return;
    setForm(null); setOrig(null);
    const st = j.item ? urgentState(j.item, new Date()) : "live";
    toast.undo(st === "scheduled" ? `ตั้งเวลาแล้ว — ขึ้นจอ ${fmt(j.item?.startAt ?? null)}` : j.previous ? "แก้ประกาศด่วนแล้ว (ทีวีเปลี่ยนภายในไม่กี่วินาที)" : "ขึ้นประกาศด่วนแล้ว (ทีวีขึ้นภายในไม่กี่วินาที · ช่องสดไม่ติด = ภายใน 1 นาที)", () => undoSave(j.previous, j.item));
  };
  const end = async (u: TvUrgent) => {
    const j = await post({ action: "urgent_end", id: u.id });
    if (j) toast.undo(`เอา "${u.title}" ลงจากจอแล้ว`, () => { void post({ action: "urgent_restore", id: u.id, reopen: true }); });
  };
  const reopen = async (u: TvUrgent) => {
    if (u.until && Date.parse(u.until) <= Date.now()) { open({ ...formOf(u), id: u.id, when: "now", dur: "60" }); toast.info("หมดเวลาเดิมแล้ว — ตั้งเวลาใหม่แล้วกดบันทึก"); return; }
    const j = await post({ action: "urgent_restore", id: u.id, reopen: true });
    if (j) toast.undo(`ขึ้น "${u.title}" อีกครั้งแล้ว`, () => { void post({ action: "urgent_end", id: u.id }); });
  };
  const del = async (u: TvUrgent) => {
    const j = await post({ action: "urgent_delete", id: u.id });
    if (j) toast.undo(`ย้าย "${u.title}" ไปถังขยะแล้ว`, () => { void post({ action: "urgent_restore", id: u.id }); });
  };
  const restore = async (u: TvUrgent) => {
    const j = await post({ action: "urgent_restore", id: u.id });
    if (j) toast.undo(`กู้ "${u.title}" คืนแล้ว`, () => { void post({ action: "urgent_delete", id: u.id }); });
  };
  const saveDefault = async (a: TvUrgentAnim) => {
    const prev = defAnim;
    const send = async (anim: TvUrgentAnim) => {
      const r = await apiFetch("/api/tv/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "urgent_anim_default", item: anim }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error ?? "บันทึกไม่สำเร็จ"); return false; }
      onDefAnim(j.urgentAnim as TvUrgentAnim); return true;
    };
    if (await send(a)) toast.undo("บันทึกค่าเริ่มต้นแอนิเมชันแล้ว (ทีวีเปลี่ยนภายในไม่กี่วินาที)", () => { void send(prev); });
  };
  const purge = async (u: TvUrgent) => {
    if (!(await askConfirm({ title: `ลบ "${u.title}" ถาวร?`, message: "ลบแล้วกู้คืนไม่ได้ (ประวัติการทำรายการยังอยู่)", confirmText: "ลบถาวร", variant: "danger" }))) return;
    const j = await post({ action: "urgent_purge", id: u.id });
    if (j) toast.success("ลบถาวรแล้ว");
  };

  const groups: Record<TvUrgentState, TvUrgent[]> = { live: [], scheduled: [], ended: [], trash: [] };
  for (const u of list) groups[urgentState(u, now)].push(u);
  groups.scheduled.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  const devName = (id: string) => devices.find((d) => d.id === id)?.name ?? "เครื่องที่ลบแล้ว";

  const row = (u: TvUrgent, st: TvUrgentState) => {
    const img = thumbSrc(u.items.find((i) => i.image)?.image ?? u.images[0] ?? null);
    return (
      <div key={u.id} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${st === "live" ? "border-red-300 bg-red-50" : "border-slate-200 bg-white"}`}>
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-400">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {img ? <img src={img} alt="" className="h-full w-full object-cover" /> : <Icon value="i:alert-triangle" size={22} />}
        </div>
        <div className="min-w-0 flex-1 basis-48">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE[st].cls}`}>{STATE[st].label}</span>
            <span className="min-w-0 break-words font-semibold text-slate-800">{u.title}</span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {st === "scheduled" ? `จะขึ้น ${fmt(u.startAt)}` : `เริ่ม ${fmt(u.startAt)}`}
            {" · "}{u.endedAt ? `เอาลง ${fmt(u.endedAt)}` : u.until ? `ถึง ${fmt(u.until)}` : "ค้างจนกว่าจะกดเอาลง"}
            {" · "}{u.devices?.length ? u.devices.map(devName).join(", ") : "ทีวีทุกเครื่อง"}
            {u.items.length ? ` · สินค้า ${u.items.length}` : ""}{u.images.length ? ` · รูป ${u.images.length}` : ""}
            {u.by ? ` · ${u.by}` : ""}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {st !== "trash" && <button type="button" className={btn} disabled={busy} onClick={() => open(formOf(u))}><Icon value="i:edit" size={14} />แก้</button>}
          {(st === "live" || st === "scheduled") && <button type="button" className={btn} disabled={busy} onClick={() => void end(u)}><Icon value="i:player-stop" size={14} />{st === "live" ? "เอาลง" : "ยกเลิกเวลา"}</button>}
          {st === "ended" && <button type="button" className={btn} disabled={busy} onClick={() => void reopen(u)}><Icon value="i:refresh" size={14} />ขึ้นอีกครั้ง</button>}
          {st !== "trash" && <button type="button" className={btn} disabled={busy} onClick={() => void del(u)} aria-label="ลบ"><Icon value="i:trash" size={14} /></button>}
          {st === "trash" && <button type="button" className={btn} disabled={busy} onClick={() => void restore(u)}><Icon value="i:restore" size={14} />กู้คืน</button>}
          {st === "trash" && <button type="button" className={`${btn} text-red-600`} disabled={busy} onClick={() => void purge(u)}>ลบถาวร</button>}
        </div>
      </div>
    );
  };

  if (form) return <UrgentForm form={form} setForm={setForm} tvs={tvs} defAnim={defAnim} busy={busy} dirty={dirty} onSave={() => void save()} onClose={() => void close()} />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-4">
        <Icon value="i:alert-triangle" size={22} className="text-red-600" />
        <div className="min-w-0 flex-1 basis-56 text-sm text-red-900">
          <div className="font-semibold">ประกาศด่วน — ป๊อปค้างกลางจอทีวี</div>
          <div className="text-xs text-red-800/80">ทับทุกแผนก (จอยังหมุนอยู่ข้างหลัง) · ดังเสียงเตือนตอนขึ้น · ค้างจนกดเอาลงหรือหมดเวลา · หลายอันพร้อมกัน = สลับทุก 10 วิ</div>
        </div>
        <button type="button" className={btnRed} onClick={() => open({ ...EMPTY })}><Icon value="i:plus" size={14} />สร้างประกาศด่วน</button>
      </div>

      <DefaultAnimBox value={defAnim} onSave={saveDefault} />

      {groups.live.length + groups.scheduled.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-400">ตอนนี้ไม่มีประกาศด่วนบนจอ และไม่มีอันที่ตั้งเวลาไว้</div>}
      {groups.live.map((u) => row(u, "live"))}
      {groups.scheduled.map((u) => row(u, "scheduled"))}

      <div className="flex flex-wrap gap-2 pt-1">
        {groups.ended.length > 0 && <button type="button" className={btn} onClick={() => setShowEnded((v) => !v)}><Icon value="i:history" size={14} />จบแล้ว ({groups.ended.length})</button>}
        {groups.trash.length > 0 && <button type="button" className={btn} onClick={() => setShowTrash((v) => !v)}><Icon value="i:trash" size={14} />ถังขยะ ({groups.trash.length})</button>}
      </div>
      {showEnded && groups.ended.map((u) => row(u, "ended"))}
      {showTrash && groups.trash.map((u) => row(u, "trash"))}
    </div>
  );
}

function UrgentForm({ form, setForm, tvs, defAnim, busy, dirty, onSave, onClose }: {
  form: Form; setForm: (f: Form) => void; tvs: TvDevice[]; defAnim: TvUrgentAnim; busy: boolean; dirty: boolean; onSave: () => void; onClose: () => void;
}) {
  const set = (p: Partial<Form>) => setForm({ ...form, ...p });
  const setItem = (i: number, p: Partial<ItemRow>) => set({ items: form.items.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const full = form.items.length >= 8;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2">
          <button type="button" className={btn} onClick={onClose}><Icon value="i:arrow-left" size={14} />กลับ</button>
          <div className="font-semibold text-slate-800">{form.id ? "แก้ประกาศด่วน" : "สร้างประกาศด่วน"}</div>
        </div>
        <label className="block text-sm">
          <span className="text-slate-600">หัวข้อ <span className="text-red-500">*</span></span>
          <input value={form.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} placeholder="เช่น ด่วน! ส่งของลูกค้า A บ่ายนี้" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
        </label>
        <label className="block text-sm">
          <span className="text-slate-600">รายละเอียด</span>
          <textarea value={form.detail} maxLength={1000} rows={3} onChange={(e) => set({ detail: e.target.value })} placeholder="เช่น แพ็กให้เสร็จก่อน 15:00 รถมารับ 16:00" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>

        <div className="space-y-2">
          <div className="text-sm text-slate-600">สินค้า + จำนวน <span className="text-xs text-slate-400">(สูงสุด 8 · จำนวนพิมพ์เอง)</span></div>
          {form.items.map((it, i) => {
            const src = thumbSrc(it.image);
            return (
              <div key={i} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-100 text-slate-400">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <Icon value="i:package" size={20} />}
                </div>
                <div className="min-w-0 flex-1">
                  {it.sku_id ? (
                    <><div className="truncate text-xs font-semibold text-blue-700">{it.code}</div><div className="truncate text-sm">{it.name}</div></>
                  ) : (
                    <input value={it.name} maxLength={160} onChange={(e) => setItem(i, { name: e.target.value })} placeholder="พิมพ์ชื่อของ" className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm" />
                  )}
                </div>
                <input value={it.qty} inputMode="decimal" onChange={(e) => setItem(i, { qty: e.target.value.replace(/[^0-9.,]/g, "") })} placeholder="จำนวน" aria-label="จำนวน" className="w-16 shrink-0 rounded-md border border-slate-300 px-2 py-1 text-right text-sm sm:w-24" />
                <input value={it.unit ?? ""} maxLength={20} onChange={(e) => setItem(i, { unit: e.target.value || null })} placeholder="หน่วย" aria-label="หน่วย" className="w-14 shrink-0 rounded-md border border-slate-300 px-2 py-1 text-sm sm:w-20" />
                <button type="button" className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-red-600" onClick={() => set({ items: form.items.filter((_, k) => k !== i) })} aria-label="เอาออก"><Icon value="i:x" size={16} /></button>
              </div>
            );
          })}
          {!full && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-56">
                <SkuPicker value={null} placeholder="ค้นสินค้า (รหัส / ชื่อ) เพื่อแนบ…" onChange={(v) => { if (v) set({ items: [...form.items, { sku_id: v.id, code: v.code, name: v.name, image: v.image_key || v.image_url || null, qty: "", unit: v.uom_name || "ชิ้น" }] }); }} />
              </div>
              <button type="button" className={btn} onClick={() => set({ items: [...form.items, { sku_id: null, code: null, name: "", image: null, qty: "", unit: "ชิ้น" }] })}><Icon value="i:pencil" size={14} />พิมพ์ชื่อเอง</button>
            </div>
          )}
        </div>

        <div className="space-y-1">
          <div className="text-sm text-slate-600">รูปแนบเพิ่ม <span className="text-xs text-slate-400">(สูงสุด 6)</span></div>
          <ImageAttachKeys value={form.images} onChange={(keys) => set({ images: keys.slice(0, 6) })} folder="tv-urgent" contextLabel="ประกาศด่วนทีวี" />
        </div>

        <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-16 text-slate-600">แอนิเมชัน</span>
            <select value={form.anim ? "own" : "def"} onChange={(e) => set({ anim: e.target.value === "own" ? { ...defAnim, loop: [...defAnim.loop] } : null })} className="rounded-lg border border-slate-300 bg-white px-2 py-1">
              <option value="def">ใช้ค่าเริ่มต้น</option>
              <option value="own">ตั้งเองสำหรับประกาศนี้</option>
            </select>
          </div>
          {form.anim && <AnimPicker value={form.anim} onChange={(a) => set({ anim: a })} />}
        </div>
        <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-16 text-slate-600">ขึ้นจอ</span>
            <select value={form.when} onChange={(e) => set({ when: e.target.value as Form["when"], startAt: form.startAt || toLocal(new Date(Date.now() + 30 * 60_000).toISOString()) })} className="rounded-lg border border-slate-300 bg-white px-2 py-1">
              <option value="now">ทันทีที่กดบันทึก</option>
              <option value="at">ตั้งเวลา…</option>
            </select>
            {form.when === "at" && <ERPDateTime24 value={form.startAt} onChange={(v) => set({ startAt: v })} />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-16 text-slate-600">ค้างนาน</span>
            <select value={form.dur} onChange={(e) => set({ dur: e.target.value, untilAt: form.untilAt || toLocal(new Date(Date.now() + 120 * 60_000).toISOString()) })} className="rounded-lg border border-slate-300 bg-white px-2 py-1">
              {DUR.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {form.dur === "at" && <ERPDateTime24 value={form.untilAt} onChange={(v) => set({ untilAt: v })} />}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="w-16 text-slate-600">ทีวี</span>
            <button type="button" onClick={() => set({ devices: [] })} className={`rounded-full border px-3 py-1 ${form.devices.length === 0 ? "border-red-500 bg-red-50 text-red-700" : "border-slate-300 bg-white"}`}>ทุกเครื่อง</button>
            {tvs.map((d) => {
              const on = form.devices.includes(d.id);
              return <button key={d.id} type="button" onClick={() => set({ devices: on ? form.devices.filter((x) => x !== d.id) : [...form.devices, d.id] })} className={`rounded-full border px-3 py-1 ${on ? "border-red-500 bg-red-50 text-red-700" : "border-slate-300 bg-white"}`}>{on ? "✓ " : ""}{d.name}</button>;
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty && <span className="mr-auto text-sm text-amber-700">ยังไม่บันทึก</span>}
          <button type="button" className={btn} onClick={onClose}>ยกเลิก</button>
          <button type="button" className={btnRed} disabled={busy || !form.title.trim()} onClick={onSave}>
            <Icon value={form.when === "at" ? "i:clock" : "i:send"} size={14} />{busy ? "กำลังบันทึก…" : form.id ? "บันทึก" : form.when === "at" ? "ตั้งเวลาขึ้นจอ" : "ขึ้นจอเลย"}
          </button>
        </div>
      </div>

      <div className="space-y-2 lg:sticky lg:top-4 lg:self-start">
        <div className="text-sm font-medium text-slate-600">ตัวอย่างบนทีวี</div>
        <UrgentPreview item={previewOf(form, null)} anim={form.anim ?? defAnim} />
        <div className="text-xs text-slate-400">หน้าตาจริงบนทีวี 1920×1080 · ตัวอย่างนี้เล่นแบบแรงตลอด (บนทีวีจริงเบาลงตามที่ตั้ง)</div>
      </div>
    </div>
  );
}

/** ย่อจอทีวี 1920×1080 ให้พอดีกล่อง */
export function UrgentPreview({ item, anim }: { item: TvUrgent; anim: TvUrgentAnim }) {
  const [round, setRound] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(480);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 480));
    ro.observe(el); setW(el.clientWidth || 480);
    return () => ro.disconnect();
  }, []);
  const s = w / 1920;
  return (
    <div ref={ref} className="relative w-full overflow-hidden rounded-xl bg-slate-800" style={{ height: 1080 * s }}>
      <button type="button" onClick={() => setRound((r) => r + 1)} className="absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white hover:bg-black/80"><Icon value="i:player-play" size={12} />เล่นอีกครั้ง</button>
      <div key={`${round}|${anim.enter}`} style={{ position: "absolute", left: 0, top: 0, width: 1920, height: 1080, transform: `scale(${s})`, transformOrigin: "0 0" }}>
        <TvUrgentCard item={item} pos={1} total={1} anim={anim} />
      </div>
    </div>
  );
}

const CALM: [number, string][] = [[10, "10 วิแรกแรง แล้วเหลือแค่ขอบกะพริบ"], [30, "30 วิแรกแรง แล้วเบาลง"], [60, "1 นาทีแรกแรง แล้วเบาลง"], [0, "แรงตลอดจนเอาลง"]];
/** เลือกแอนิเมชัน: ตอนขึ้น 1 แบบ · ระหว่างค้างหลายแบบ · ช่วงแรง */
function AnimPicker({ value, onChange }: { value: TvUrgentAnim; onChange: (a: TvUrgentAnim) => void }) {
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? "border-red-500 bg-red-50 text-red-700" : "border-slate-300 bg-white hover:bg-slate-50"}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-24 shrink-0 text-xs text-slate-500">ตอนขึ้นจอ</span>
        {TV_URGENT_ENTER.map(([k, l]) => <button key={k} type="button" className={chip(value.enter === k)} onClick={() => onChange({ ...value, enter: k })}>{l}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-24 shrink-0 text-xs text-slate-500">ระหว่างค้างจอ</span>
        {TV_URGENT_LOOP.map(([k, l]) => {
          const on = value.loop.includes(k);
          return <button key={k} type="button" className={chip(on)} onClick={() => onChange({ ...value, loop: on ? value.loop.filter((x) => x !== k) : TV_URGENT_LOOP.map(([x]) => x).filter((x) => x === k || value.loop.includes(x)) })}>{on ? "✓ " : ""}{l}</button>;
        })}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="w-24 shrink-0 text-xs text-slate-500">ความแรง</span>
        <select value={value.calmAfter} onChange={(e) => onChange({ ...value, calmAfter: Number(e.target.value) })} className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm">
          {CALM.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
    </div>
  );
}

/** ค่าเริ่มต้นแอนิเมชัน (ใช้กับประกาศที่ไม่ได้ตั้งเอง) — บันทึกแล้วย้อนกลับได้ */
function DefaultAnimBox({ value, onSave }: { value: TvUrgentAnim; onSave: (a: TvUrgentAnim) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <button type="button" className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm" onClick={() => setOpen((v) => !v)}>
        <Icon value="i:sparkles" size={16} className="text-red-600" />
        <span className="font-medium text-slate-800">ค่าเริ่มต้นแอนิเมชัน</span>
        <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{TV_URGENT_ENTER.find(([k]) => k === value.enter)?.[1]} · {value.loop.length ? value.loop.map((k) => TV_URGENT_LOOP.find(([x]) => x === k)?.[1]).join(", ") : "ไม่ขยับระหว่างค้าง"}</span>
        <Icon value={open ? "i:chevron-up" : "i:chevron-down"} size={16} className="text-slate-400" />
      </button>
      {open && (
        <div className="space-y-3 border-t border-slate-100 p-4">
          <AnimPicker value={draft} onChange={setDraft} />
          <div className="max-w-md"><UrgentPreview item={{ id: "def", title: "ด่วน! ตัวอย่างประกาศ", detail: "แอนิเมชันนี้ใช้กับทุกประกาศที่ไม่ได้ตั้งเอง", items: [], images: [], startAt: new Date().toISOString(), until: null, by: null, at: new Date().toISOString() }} anim={draft} /></div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {dirty && <span className="mr-auto text-sm text-amber-700">ยังไม่บันทึก</span>}
            <button type="button" className={btn} onClick={() => setDraft(DEFAULT_URGENT_ANIM)}>ค่าที่ระบบแนะนำ</button>
            <button type="button" className={btn} disabled={!dirty} onClick={() => setDraft(value)}>คืนค่าเดิม</button>
            <button type="button" className={btnRed} disabled={!dirty} onClick={() => void onSave(draft)}>บันทึกค่าเริ่มต้น</button>
          </div>
        </div>
      )}
    </div>
  );
}
