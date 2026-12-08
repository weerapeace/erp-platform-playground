"use client";
/**
 * 📺 แท็บ "ประกาศด่วน (ป๊อปกลางจอ)" ในหน้าประกาศทีวี — หน้าตาตามดีไซน์ artifact 61452100… (2026-12-08)
 *   · ป๊อปค้างกลางจอทับทุกแผนก (จอยังหมุนข้างหลัง) + เสียงเตือนตอนขึ้น · ค้างจนกดเอาลง หรือหมดเวลา
 *   · ตั้งเวลาเริ่มล่วงหน้าได้ · รายการ ขึ้นจออยู่ / ตั้งเวลาไว้ / จบแล้ว / ถังขยะ — แก้ · เอาลง · ลบ · กู้คืน · ย้อนกลับจากแจ้งผล
 *   · แนบสินค้าด้วยตัวเลือก SKU กลาง (รูปมาเอง) + จำนวนพิมพ์มือ · พิมพ์ชื่อของเองได้ · แนบรูปเพิ่ม (ของกลาง ImageAttachKeys)
 *   · ฟอร์ม 2 คอลัมน์ + ตัวอย่างติดขวา · แอนิเมชันต่อประกาศ (ตอนขึ้นเลือกได้หลายแบบ) หรือใช้ค่าเริ่มต้น
 *   · ค่าเริ่มต้นหน้าตา/แอนิเมชัน ตั้งที่การ์ด "หน้าตาและแอนิเมชัน ของประกาศด่วน" (announce-page.tsx)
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
import { TV_ANIM_CALM, TV_URGENT_ENTER, TV_URGENT_LOOP, urgentState, type TvLookFlags, type TvUrgentAnim, type TvLook, type TvUrgent, type TvUrgentItem, type TvUrgentState } from "@/lib/tv-dashboard";
import type { TvDevice } from "@/lib/tv-dashboard-server";
import { TvUrgentCard } from "./overlays";

// ปุ่มตามดีไซน์: ขอบเทา h34 มุม 9 ตัว 13 · ปุ่มหลักแดงทึบ
const btnSm = "inline-flex h-[34px] items-center justify-center gap-1 rounded-[9px] border border-gray-300 bg-white px-3 text-[13px] text-gray-700 hover:bg-gray-50 disabled:opacity-40";
const btnSmRed = "inline-flex h-[34px] items-center justify-center gap-1 rounded-[9px] border border-red-200 bg-white px-3 text-[13px] text-red-700 hover:bg-red-50 disabled:opacity-40";
const sel = "h-[38px] rounded-[9px] border border-gray-300 bg-white px-2.5 text-sm";
/** ชิปแดง (ดีไซน์ ufChip / ufDevChips) */
const chipRed = (on: boolean, h = 34) => `inline-flex items-center rounded-full border px-3.5 text-sm ${h === 34 ? "h-[34px]" : "h-9"} ${on ? "border-red-500 bg-red-50 text-red-700" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"}`;

const DUR: [string, string][] = [["", "จนกว่าจะกดเอาลง"], ["15", "15 นาที"], ["30", "30 นาที"], ["60", "1 ชั่วโมง"], ["120", "2 ชั่วโมง"], ["240", "4 ชั่วโมง"], ["480", "ทั้งกะ (8 ชม.)"], ["at", "ถึงเวลาที่กำหนด…"]];
// สีป้ายสถานะตามดีไซน์ (UST)
const STATE: Record<TvUrgentState, { label: string; cls: string }> = {
  live: { label: "ขึ้นจออยู่", cls: "bg-red-600 text-white" },
  scheduled: { label: "ตั้งเวลาไว้", cls: "bg-amber-100 text-amber-800" },
  ended: { label: "จบแล้ว", cls: "bg-gray-200 text-gray-600" },
  trash: { label: "ถังขยะ", cls: "bg-slate-100 text-slate-500" },
};
type ItemRow = Omit<TvUrgentItem, "qty"> & { qty: string };
type Form = { id: string | null; title: string; detail: string; items: ItemRow[]; images: string[]; when: "now" | "at"; startAt: string; dur: string; untilAt: string; devices: string[]; anim: TvUrgentAnim | null };
const EMPTY: Form = { id: null, title: "", detail: "", items: [], images: [], when: "now", startAt: "", dur: "60", untilAt: "", devices: [], anim: null };
/** ISO → "YYYY-MM-DDTHH:mm" เวลาเครื่อง (ช่อง ERPDateTime24) */
const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocal = (v: string) => { const d = new Date(v); return v && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };
const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" }) : "";
const thumbSrc = (v: string | null) => !v ? null : (/^(https?:)?\/\//.test(v) || v.startsWith("/") ? v : r2ImageUrl(v, 160));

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
/** ก้อนที่ส่ง → หน้าตาบนทีวี (ดูตัวอย่าง) — ช่องว่างใช้ข้อความตัวอย่างตามดีไซน์ */
function previewOf(f: Form, by: string | null): TvUrgent {
  const p = payloadOf(f);
  return {
    id: "preview", title: f.title || "หัวข้อประกาศด่วน", detail: f.detail || "รายละเอียดจะขึ้นตรงนี้", images: f.images,
    items: (p.items as TvUrgentItem[]).filter((i) => i.name.trim()), startAt: (p.startAt as string) || new Date().toISOString(), until: null, by, at: new Date().toISOString(),
  };
}

export function TvUrgentPanel({ list, devices, look, defAnim, onChange }: {
  list: TvUrgent[]; devices: TvDevice[]; look?: TvLookFlags | TvLook; defAnim: TvUrgentAnim; onChange: (list: TvUrgent[]) => void;
  /** @deprecated ค่าเริ่มต้นย้ายไปการ์ด "หน้าตาและแอนิเมชัน ของประกาศด่วน" แล้ว */
  onDefAnim?: (a: TvUrgentAnim) => void;
}) {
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
  const lookFlags = look && "motion" in look ? look : undefined;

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
    if (!form.title.trim()) { toast.error("ใส่หัวข้อก่อน"); return; }
    if (form.when === "at" && !fromLocal(form.startAt)) { toast.error("เลือกวัน-เวลาที่จะขึ้นจอ"); return; }
    if (form.dur === "at" && !fromLocal(form.untilAt)) { toast.error("เลือกวัน-เวลาที่จะเอาลง"); return; }
    const j = await post({ action: "urgent_save", item: payloadOf(form) });
    if (!j) return;
    setForm(null); setOrig(null);
    const st = j.item ? urgentState(j.item, new Date()) : "live";
    toast.undo(st === "scheduled" ? `ตั้งเวลาประกาศด่วนแล้ว — ขึ้นจอ ${fmt(j.item?.startAt ?? null)}` : j.previous ? "แก้ประกาศด่วนแล้ว (ทีวีเปลี่ยนภายในไม่กี่วินาที)" : "ขึ้นประกาศด่วนบนทีวีแล้ว (ช่องสดไม่ติด = ภายใน 1 นาที)", () => undoSave(j.previous, j.item));
  };
  const end = async (u: TvUrgent) => {
    const j = await post({ action: "urgent_end", id: u.id });
    if (j) toast.undo(`เอา "${u.title}" ลงจากจอแล้ว`, () => { void post({ action: "urgent_restore", id: u.id, reopen: true }); });
  };
  const reopen = async (u: TvUrgent) => {
    if (u.until && Date.parse(u.until) <= Date.now()) { open({ ...formOf(u), id: u.id, when: "now", dur: "60" }); toast.info("หมดเวลาเดิมแล้ว — ตั้งเวลาใหม่แล้วกดบันทึก"); return; }
    const j = await post({ action: "urgent_restore", id: u.id, reopen: true });
    if (j) toast.undo(`ขึ้นประกาศอีกครั้งแล้ว`, () => { void post({ action: "urgent_end", id: u.id }); });
  };
  const del = async (u: TvUrgent) => {
    const j = await post({ action: "urgent_delete", id: u.id });
    if (j) toast.undo(`ย้าย "${u.title}" ไปถังขยะแล้ว`, () => { void post({ action: "urgent_restore", id: u.id }); });
  };
  const restore = async (u: TvUrgent) => {
    const j = await post({ action: "urgent_restore", id: u.id });
    if (j) toast.undo(`กู้คืน "${u.title}" แล้ว`, () => { void post({ action: "urgent_delete", id: u.id }); });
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
  const meta = (u: TvUrgent, st: TvUrgentState) => [
    st === "scheduled" ? `ตั้งเวลา ${fmt(u.startAt)}` : st === "trash" ? "อยู่ในถังขยะ" : st === "ended" ? `จบแล้ว · เอาลง ${fmt(u.endedAt ?? u.until)}` : `ขึ้นจออยู่ · เริ่ม ${fmt(u.startAt)}`,
    st === "live" || st === "scheduled" ? (u.until ? `ถึง ${fmt(u.until)}` : "ค้างจนกว่าจะกดเอาลง") : null,
    u.devices?.length ? u.devices.map(devName).join(", ") : "ทีวีทุกเครื่อง",
    u.items.length ? `สินค้า ${u.items.length}` : null, u.images.length ? `รูป ${u.images.length}` : null, u.by,
  ].filter(Boolean).join(" · ");

  // แถวรายการตามดีไซน์: ป้ายสถานะ · หัวข้อ+รายละเอียด · ปุ่ม
  const row = (u: TvUrgent, st: TvUrgentState) => (
    <div key={u.id} className="flex flex-wrap items-center gap-2.5 rounded-xl border border-gray-200 px-3.5 py-3">
      <span className={`rounded-full px-2.5 py-[3px] text-xs font-semibold ${STATE[st].cls}`}>{STATE[st].label}</span>
      <span className="flex min-w-[200px] flex-1 flex-col gap-0.5">
        <span className="break-words text-[15px] font-semibold text-gray-900">{u.title}</span>
        <span className="text-xs text-gray-500">{meta(u, st)}</span>
      </span>
      {st !== "trash" && <button type="button" className={btnSm} disabled={busy} onClick={() => open(formOf(u))}>แก้</button>}
      {(st === "live" || st === "scheduled") && <button type="button" className={btnSm} disabled={busy} onClick={() => void end(u)}>{st === "live" ? "เอาลง" : "ยกเลิกเวลา"}</button>}
      {st === "ended" && <button type="button" className={btnSm} disabled={busy} onClick={() => void reopen(u)}>ขึ้นอีกครั้ง</button>}
      {st !== "trash" && <button type="button" className={btnSmRed} disabled={busy} onClick={() => void del(u)} aria-label="ลบ">ลบ</button>}
      {st === "trash" && <button type="button" className={btnSm} disabled={busy} onClick={() => void restore(u)}>กู้คืน</button>}
      {st === "trash" && <button type="button" className={btnSmRed} disabled={busy} onClick={() => void purge(u)}>ลบถาวร</button>}
    </div>
  );

  if (form) return <UrgentForm form={form} setForm={setForm} tvs={tvs} defAnim={defAnim} look={lookFlags} busy={busy} dirty={dirty} onSave={() => void save()} onClose={() => void close()} />;

  const visible = [...groups.live, ...groups.scheduled, ...(showEnded ? groups.ended : []), ...(showTrash ? groups.trash : [])];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3">
        <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
          <span className="font-semibold text-red-900">ประกาศด่วน — ป๊อปค้างกลางจอทีวี</span>
          <span className="text-xs text-red-800">ทับทุกแผนก (จอยังหมุนอยู่ข้างหลัง) · ดังเสียงเตือนตอนขึ้น · ไม่ผูกกับค่ากลาง/เครื่อง</span>
        </div>
        <button type="button" className="h-10 rounded-[10px] bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700" onClick={() => open({ ...EMPTY })}>+ สร้างประกาศด่วน</button>
      </div>
      {visible.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 p-[22px] text-center text-sm text-gray-400">ตอนนี้ไม่มีประกาศด่วน</div>}
      {groups.live.map((u) => row(u, "live"))}
      {groups.scheduled.map((u) => row(u, "scheduled"))}
      {showEnded && groups.ended.map((u) => row(u, "ended"))}
      {showTrash && groups.trash.map((u) => row(u, "trash"))}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="h-9 rounded-[9px] border border-gray-300 bg-white px-3.5 text-[13px] text-gray-700 hover:bg-gray-50" onClick={() => setShowEnded((v) => !v)}>{showEnded ? "ซ่อน" : "ดู"}จบแล้ว ({groups.ended.length})</button>
        <button type="button" className="h-9 rounded-[9px] border border-gray-300 bg-white px-3.5 text-[13px] text-gray-700 hover:bg-gray-50" onClick={() => setShowTrash((v) => !v)}>{showTrash ? "ซ่อน" : "ดู"}ถังขยะ ({groups.trash.length})</button>
      </div>
    </div>
  );
}

function UrgentForm({ form, setForm, tvs, defAnim, look, busy, dirty, onSave, onClose }: {
  form: Form; setForm: (f: Form) => void; tvs: TvDevice[]; defAnim: TvUrgentAnim; look?: TvLookFlags; busy: boolean; dirty: boolean; onSave: () => void; onClose: () => void;
}) {
  const set = (p: Partial<Form>) => setForm({ ...form, ...p });
  const setItem = (i: number, p: Partial<ItemRow>) => set({ items: form.items.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const full = form.items.length >= 8;
  const lbl = "flex flex-col gap-1.5 text-sm text-gray-700";
  return (
    <div className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr))]">
      <div className="flex flex-col gap-3.5 rounded-[14px] border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2.5">
          <button type="button" className={btnSm} onClick={onClose}>‹ กลับ</button>
          <span className="text-base font-semibold">{form.id ? "แก้ประกาศด่วน" : "สร้างประกาศด่วน"}</span>
        </div>
        <label className={lbl}>หัวข้อ *
          <input value={form.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} placeholder="เช่น ด่วน! ส่งของลูกค้า A บ่ายนี้" className="h-[42px] rounded-[10px] border border-gray-300 px-3.5 text-[15px]" />
        </label>
        <label className={lbl}>รายละเอียด
          <textarea value={form.detail} maxLength={1000} rows={3} onChange={(e) => set({ detail: e.target.value })} placeholder="เช่น แพ็กให้เสร็จก่อน 15:00 รถมารับ 15:30" className="rounded-[10px] border border-gray-300 px-3.5 py-2.5 text-[15px]" />
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-gray-700">สินค้า + จำนวน <span className="text-xs text-gray-400">(สูงสุด 8 · จำนวนพิมพ์เอง)</span></span>
          {form.items.map((it, i) => {
            const src = thumbSrc(it.image);
            return (
              <div key={i} className="flex items-center gap-3.5 rounded-[14px] border border-slate-200 bg-white px-3.5 py-3 max-sm:flex-wrap max-sm:gap-2">
                <span className="flex h-[68px] w-[68px] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#EEF0F2] text-slate-400">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <Icon value="i:package" size={28} />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  {it.sku_id ? (
                    <><span className="truncate text-[17px] font-bold text-orange-700">{it.code}</span><span className="truncate text-lg text-gray-900">{it.name}</span></>
                  ) : (
                    <input aria-label="ชื่อสินค้า" value={it.name} maxLength={160} onChange={(e) => setItem(i, { name: e.target.value })} placeholder="พิมพ์ชื่อของ" className="h-9 w-full rounded-lg border border-gray-300 px-2.5 text-sm" />
                  )}
                </span>
                <input aria-label="จำนวน" value={it.qty} inputMode="decimal" onChange={(e) => setItem(i, { qty: e.target.value.replace(/[^0-9.,]/g, "") })} placeholder="จำนวน" className="h-[46px] w-[130px] shrink-0 rounded-[10px] border border-slate-300 px-3.5 text-right text-xl max-sm:w-24" />
                <input aria-label="หน่วย" value={it.unit ?? ""} maxLength={20} onChange={(e) => setItem(i, { unit: e.target.value || null })} placeholder="หน่วย" className="h-[46px] w-[100px] shrink-0 rounded-[10px] border border-slate-300 px-3.5 text-lg max-sm:w-20" />
                <button type="button" aria-label="เอาออก" className="h-9 w-9 shrink-0 text-[22px] text-slate-400 hover:text-red-600" onClick={() => set({ items: form.items.filter((_, k) => k !== i) })}>✕</button>
              </div>
            );
          })}
          {full ? <div className="text-xs text-gray-400">ใส่ครบ 8 รายการแล้ว</div> : (
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-[220px] flex-1">
                <SkuPicker value={null} placeholder="ค้นสินค้า (รหัส / ชื่อ) เพื่อแนบ…" onChange={(v) => { if (v) set({ items: [...form.items, { sku_id: v.id, code: v.code, name: v.name, image: v.image_key || v.image_url || null, qty: "", unit: v.uom_name || "ชิ้น" }] }); }} />
              </div>
              <button type="button" className="h-12 rounded-xl border border-slate-300 bg-white px-[18px] text-base text-gray-900 hover:bg-slate-50" onClick={() => set({ items: [...form.items, { sku_id: null, code: null, name: "", image: null, qty: "", unit: "ชิ้น" }] })}>✎ พิมพ์ชื่อเอง</button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[15px] text-slate-600">รูปแนบเพิ่ม <span className="text-[13px] text-slate-400">(สูงสุด 6)</span></span>
          <ImageAttachKeys value={form.images} onChange={(keys) => set({ images: keys.slice(0, 6) })} folder="tv-urgent" contextLabel="ประกาศด่วนทีวี" />
        </div>

        <div className="flex flex-col gap-3 rounded-xl bg-slate-50 p-3.5 text-sm text-gray-700">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="w-[70px]">แอนิเมชัน</span>
            <select value={form.anim ? "own" : "def"} onChange={(e) => set({ anim: e.target.value === "own" ? { ...defAnim, enter: [...defAnim.enter], loop: [...defAnim.loop] } : null })} className={sel}>
              <option value="def">ใช้ค่าเริ่มต้น</option>
              <option value="own">ตั้งเองสำหรับประกาศนี้</option>
            </select>
          </div>
          {form.anim && <AnimPicker value={form.anim} onChange={(a) => set({ anim: a })} />}
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="w-[70px]">ขึ้นจอ</span>
            <select value={form.when} onChange={(e) => set({ when: e.target.value as Form["when"], startAt: form.startAt || toLocal(new Date(Date.now() + 30 * 60_000).toISOString()) })} className={sel}>
              <option value="now">ทันทีที่กดบันทึก</option>
              <option value="at">ตั้งเวลา…</option>
            </select>
            {form.when === "at" && <ERPDateTime24 value={form.startAt} onChange={(v) => set({ startAt: v })} />}
            <span className="ml-3 w-[60px]">ค้างนาน</span>
            <select value={form.dur} onChange={(e) => set({ dur: e.target.value, untilAt: form.untilAt || toLocal(new Date(Date.now() + 120 * 60_000).toISOString()) })} className={sel}>
              {DUR.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {form.dur === "at" && <ERPDateTime24 value={form.untilAt} onChange={(v) => set({ untilAt: v })} />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-[70px]">ทีวี</span>
            <button type="button" onClick={() => set({ devices: [] })} className={`${chipRed(form.devices.length === 0)} !text-[13px] !px-3`}>ทีวีทุกเครื่อง</button>
            {tvs.map((d) => {
              const on = form.devices.includes(d.id);
              return <button key={d.id} type="button" onClick={() => set({ devices: on ? form.devices.filter((x) => x !== d.id) : [...form.devices, d.id] })} className={`${chipRed(on)} !text-[13px] !px-3`}>{d.name}</button>;
            })}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3.5 lg:sticky lg:top-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-gray-700">ตัวอย่างบนทีวี <span className="text-xs font-normal text-gray-400">หน้าตาจริงบนทีวี 1920×1080</span></span>
          <UrgentPreview item={previewOf(form, null)} anim={form.anim ?? defAnim} look={look} />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          {dirty && <span className="mr-auto text-[13px] text-amber-700">ยังไม่บันทึก</span>}
          <button type="button" className="h-[42px] rounded-[10px] border border-gray-300 bg-white px-[18px] text-sm hover:bg-gray-50" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="h-[42px] rounded-[10px] bg-red-600 px-[22px] text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" disabled={busy || !form.title.trim()} onClick={onSave}>
            {busy ? "กำลังบันทึก…" : form.when === "at" ? "บันทึกและตั้งเวลา" : "บันทึกและขึ้นจอ"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** ย่อจอทีวี 1920×1080 ให้พอดีกล่อง · replayKey = เล่นซ้ำจากปุ่มข้างนอก · showReplay=false = ซ่อนปุ่มในกล่อง */
export function UrgentPreview({ item, anim, look, replayKey = 0, showReplay = true }: { item: TvUrgent; anim: TvUrgentAnim; look?: TvLookFlags; replayKey?: number; showReplay?: boolean }) {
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
      {showReplay && <button type="button" onClick={() => setRound((r) => r + 1)} className="absolute bottom-2 right-2 z-10 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white hover:bg-black/80"><Icon value="i:player-play" size={12} />เล่นอีกครั้ง</button>}
      <div key={`${round}|${replayKey}|${anim.enter.join(",")}`} style={{ position: "absolute", left: 0, top: 0, width: 1920, height: 1080, transform: `scale(${s})`, transformOrigin: "0 0" }}>
        <TvUrgentCard item={item} pos={1} total={1} anim={anim} look={look} />
      </div>
    </div>
  );
}

/** แอนิเมชันต่อประกาศ (ดีไซน์ ufEnChips / ufLpChips / ufCalm): ตอนขึ้นเลือกได้หลายแบบ · ระหว่างค้างหลายแบบ · ความแรง */
export function AnimPicker({ value, onChange }: { value: TvUrgentAnim; onChange: (a: TvUrgentAnim) => void }) {
  const enterKeys = TV_URGENT_ENTER.filter(([k]) => k !== "none");
  const order = <T extends string>(all: readonly (readonly [T, string])[], picked: T[]) => all.map(([k]) => k).filter((k) => picked.includes(k));
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[90px]">ตอนขึ้นจอ</span>
        {enterKeys.map(([k, l]) => {
          const on = value.enter.includes(k);
          return <button key={k} type="button" className={chipRed(on)} onClick={() => onChange({ ...value, enter: on ? value.enter.filter((x) => x !== k) : order(TV_URGENT_ENTER, [...value.enter, k]) })}>{on ? "✓ " : ""}{l}</button>;
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[90px]">ระหว่างค้าง</span>
        {TV_URGENT_LOOP.map(([k, l]) => {
          const on = value.loop.includes(k);
          return <button key={k} type="button" className={chipRed(on)} onClick={() => onChange({ ...value, loop: on ? value.loop.filter((x) => x !== k) : order(TV_URGENT_LOOP, [...value.loop, k]) })}>{on ? "✓ " : ""}{l}</button>;
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[90px]">ความแรง</span>
        <select value={value.calmAfter} onChange={(e) => onChange({ ...value, calmAfter: Number(e.target.value) })} className={sel}>
          {TV_ANIM_CALM.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
    </>
  );
}
