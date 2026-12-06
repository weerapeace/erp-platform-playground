"use client";
/**
 * ⚡ แจ้งเมื่อมีเหตุการณ์ (แท็บ "ห้องและรายงาน" ของ /admin/discord)
 *   1. SAMPLE Image เพิ่มอัลบั้ม/รูป → รวบทุก 10 นาที 1 ข้อความต่ออัลบั้ม + กริด 4 รูป (lib/sample-discord · [CH-c1925f])
 *   2. งานพร้อมลงร้าน → เตือนทุกวัน 09:00 จนลงครบ + แท็กคนรับผิดชอบ + ปุ่มลงแต่ละร้าน (lib/task-ready-discord · [CH-d2bbd1])
 *   3. Parent SKU ในงานมีรูปใหม่ → รวบทุก 10 นาที 1 ข้อความต่องาน + กริด 4 รูป + ยังขาดอะไร + ปุ่มทำรายละเอียด (lib/parent-photo-discord)
 *   ⚠️ 2026-12-06: SAMPLE Image + รูป Parent SKU ย้ายไปตั้งที่แท็บ "แจ้งเหตุการณ์" (./event-rules · ค่าตั้งเดิมไม่เปลี่ยน) — ที่นี่เหลืองานพร้อมลงร้าน
 *   แต่ละเรื่อง = 1 แถว (AlertRow) · API ของแต่ละเรื่อง GET/PATCH/POST /api/admin/discord/<เรื่อง>-alert · เปิด/ปิด/ย้ายห้อง มีปุ่ม "ย้อนกลับ" + ลงประวัติ
 *   เพิ่มเรื่องใหม่ = เพิ่มรายการใน ALERTS + API ของเรื่องนั้น (ห้ามสร้างตัวส่ง Discord ตัวที่ 2 — ใช้ lib/discord)
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";

type Channel = { id: string; name: string; guild: string };
/** ค่าตั้งที่ทุกเรื่องมีเหมือนกัน (แต่ละเรื่องมีช่องเพิ่มเองได้) */
type AlertSettings = { enabled: boolean; channel_id: string | null; channel_name: string | null; last: { at: string; error: string | null } & Record<string, unknown> | null } & Record<string, unknown>;
type AlertDef = {
  key: string; api: string; title: string; what: string;
  howto: ReactNode;
  lastText: (s: AlertSettings) => string;
  testDone: (j: Record<string, unknown>, room: string) => string;
};

const JSON_HDR = { "Content-Type": "application/json" };
const btn = "text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1";
const when = (d: string) => new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const jsonOf = async (res: Response) => { const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || "ทำไม่สำเร็จ กรุณาลองใหม่"); return j; };
const n = (v: unknown) => Number(v) || 0;

const ALERTS: AlertDef[] = [
  {
    key: "sample", api: "/api/admin/discord/sample-alert", title: "SAMPLE Image", what: "เพิ่มอัลบั้ม / เพิ่มรูป",
    howto: <>รวบทุก 10 นาที · 1 ข้อความต่ออัลบั้ม พร้อมรูปตัวอย่าง 4 รูป · ไม่แท็กใคร · รูปที่แค่ย้ายอัลบั้ม/ลงซ้ำไม่แจ้ง · <Link href="/tasks/samples" className="text-blue-600 hover:underline">เปิด SAMPLE Image</Link></>,
    lastText: (s) => `ส่งล่าสุด ${when(s.last!.at)} · ${n(s.last!.albums)} อัลบั้ม · ${n(s.last!.photos)} รูป`,
    testDone: (j, room) => `ส่งอัลบั้ม "${String(j.album ?? "")}" เข้า ${room} แล้ว (ป้ายทดสอบ) — เปิด Discord ดูได้เลย`,
  },
  {
    key: "task_ready", api: "/api/admin/discord/task-ready-alert", title: "งานพร้อมลงร้าน", what: "เตือนทุกวัน 09:00 จนลงครบ",
    howto: <>งานใน WIP ที่ความพร้อมครบทุกข้อ (ตัวเดียวกับแถบบนการ์ดงาน) แต่ยังลงร้านที่เลือกในงานไม่ครบ · 1 ข้อความต่องาน พร้อมรูปสินค้า + ปุ่มลงแต่ละร้าน · แท็กคนรับผิดชอบที่ผูก Discord แล้ว · ลงครบ = แจ้งครบ 1 ครั้งแล้วหยุด · <Link href="/tasks" className="text-blue-600 hover:underline">เปิดบอร์ดงาน</Link></>,
    lastText: (s) => `เตือนล่าสุด ${when(s.last!.at)} · พร้อมลง ${n(s.last!.ready)} งาน${n(s.last!.done) ? ` · ลงครบ ${n(s.last!.done)} งาน` : ""}${n(s.tracking_count) ? ` · กำลังติดตาม ${n(s.tracking_count)} งาน` : ""}`,
    testDone: (j, room) => n(j.ready) ? `ส่งงานที่พร้อมลง ${n(j.sent)} งานเข้า ${room} แล้ว (ป้ายทดสอบ · ไม่แท็ก)` : `ส่งข้อความทดสอบเข้า ${room} แล้ว — ตอนนี้ยังไม่มีงานที่พร้อมลง`,
  },
  {
    key: "parent_photo", api: "/api/admin/discord/parent-photo-alert", title: "รูป Parent SKU ในงาน", what: "มีรูปแล้ว ไปทำรายละเอียดต่อ",
    howto: <>รวบทุก 10 นาที · 1 ข้อความต่องาน (งานที่ยังไม่ปิด) พร้อมรูปตัวอย่าง 4 รูป + บอกว่ายังขาดอะไร + ปุ่ม "ทำรายละเอียด" / "เปิดงาน" · ไม่แท็กใคร · งานที่รายละเอียดสินค้าผ่านแล้วไม่แจ้ง · <Link href="/tasks" className="text-blue-600 hover:underline">เปิดบอร์ดงาน</Link></>,
    lastText: (s) => `ส่งล่าสุด ${when(s.last!.at)} · ${n(s.last!.tasks)} งาน · ${n(s.last!.photos)} รูป`,
    testDone: (j, room) => `ส่งงาน "${String(j.task ?? "")}" เข้า ${room} แล้ว (ป้ายทดสอบ) — เปิด Discord ดูได้เลย`,
  },
];

export function DiscordEventAlerts({ channels, globalOn, onChanged }: { channels: Channel[]; globalOn: boolean; onChanged: () => void }) {
  return (
    <div className="border-t border-slate-100 pt-3 space-y-2">
      <div className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:bolt" /> แจ้งเมื่อมีเหตุการณ์</div>
      <div className="text-xs text-slate-500">SAMPLE Image · รูป Parent SKU · งานใหม่ · รายละเอียดเสร็จ · ลงสินค้า → ตั้งที่แท็บ <Link href="/admin/discord?tab=events" className="text-blue-600 hover:underline">แจ้งเหตุการณ์</Link> (มีช่วงเวลาเงียบ + ประวัติการส่ง)</div>
      {ALERTS.filter((a) => a.key === "task_ready").map((a) => <AlertRow key={a.key} def={a} channels={channels} globalOn={globalOn} onChanged={onChanged} />)}
    </div>
  );
}

function AlertRow({ def, channels, globalOn, onChanged }: { def: AlertDef; channels: Channel[]; globalOn: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [s, setS] = useState<AlertSettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try { setS((await apiFetch(def.api).then(jsonOf)).data as AlertSettings); }
    catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [def.api]);
  useEffect(() => { void load(); }, [load]);

  const save = async (next: { enabled: boolean; channel_id: string | null; channel_name: string | null }, msg: string, undo = false) => {
    if (!s) return;
    const prev = { enabled: s.enabled, channel_id: s.channel_id, channel_name: s.channel_name };
    setBusy("save");
    try {
      const j = await apiFetch(def.api, { method: "PATCH", headers: JSON_HDR, body: JSON.stringify(next) }).then(jsonOf);
      setS(j.data as AlertSettings);
      if (!undo) toast.undo(msg, () => save(prev, "ย้อนกลับแล้ว", true));
      onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); } finally { setBusy(null); }
  };
  const pickRoom = (id: string) => {
    const c = channels.find((x) => x.id === id);
    if (c) void save({ enabled: true, channel_id: c.id, channel_name: c.name }, `${def.title} → แจ้งเข้า #${c.name}`);
  };
  const toggle = (on: boolean) => {
    if (!s) return;
    if (on && !s.channel_id) { toast.warning("เลือกห้องก่อน แล้วระบบจะเปิดแจ้งให้เอง"); return; }
    void save({ enabled: on, channel_id: s.channel_id, channel_name: s.channel_name }, on ? `เปิดแจ้ง ${def.title} แล้ว` : `ปิดแจ้ง ${def.title} แล้ว`);
  };
  const test = async () => {
    if (!s?.channel_id) { toast.warning("เลือกห้องก่อน"); return; }
    setBusy("test");
    try {
      const j = await apiFetch(def.api, { method: "POST", headers: JSON_HDR, body: JSON.stringify({ action: "test" }) }).then(jsonOf);
      toast.success(def.testDone(j as Record<string, unknown>, `#${s.channel_name ?? "ห้อง"}`));
      onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ"); } finally { setBusy(null); }
  };

  if (err) return <div className="text-xs rounded-lg bg-rose-50 text-rose-700 px-3 py-2 flex items-center gap-2">{def.title}: {err}<button type="button" className={btn} onClick={() => void load()}>ลองใหม่</button></div>;
  if (!s) return <div className="h-16 rounded-lg bg-slate-50 animate-pulse" />;
  const lost = !!s.channel_id && !channels.some((c) => c.id === s.channel_id);
  return (
    <div className="rounded-lg border border-slate-200 p-3 space-y-2">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
        <label className="flex items-center gap-2 flex-1 min-w-0 text-sm text-slate-700">
          <input type="checkbox" checked={s.enabled} disabled={busy === "save"} onChange={(e) => toggle(e.target.checked)} />
          <span className="min-w-0"><span className="font-medium">{def.title}</span> — {def.what}</span>
        </label>
        <div className="flex items-center gap-1.5 flex-wrap">
          <select value={s.channel_id ?? ""} disabled={busy === "save"} onChange={(e) => pickRoom(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-2 py-1 max-w-[14rem] flex-1 sm:flex-none">
            <option value="" disabled>เลือกห้อง…</option>
            {lost && <option value={s.channel_id!}>#{s.channel_name ?? "?"} (บอทมองไม่เห็นแล้ว)</option>}
            {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
          </select>
          <button type="button" className={btn} disabled={!s.channel_id || !!busy} onClick={() => void test()}><Icon value="i:send" /> {busy === "test" ? "กำลังส่ง…" : "ทดสอบ"}</button>
        </div>
      </div>
      <div className="text-xs text-slate-500">{def.howto}</div>
      {!s.channel_id && <div className="text-xs rounded-lg bg-slate-50 text-slate-600 px-3 py-2">ยังไม่ได้เลือกห้อง — สร้างห้องใน Discord (ให้บอทเห็นห้อง) แล้วกด "โหลดใหม่" ที่แท็บภาพรวม จากนั้นเลือกห้องตรงนี้</div>}
      {s.last && <div className={`text-xs ${s.last.error ? "text-amber-700" : "text-slate-500"}`}>{def.lastText(s)}{s.last.error ? ` · ส่งไม่สำเร็จ: ${s.last.error}` : ""}</div>}
      {s.enabled && lost && <div className="text-xs rounded-lg bg-amber-50 text-amber-700 px-3 py-2">บอทมองไม่เห็นห้องนี้แล้ว — เลือกห้องใหม่ ไม่งั้นจะส่งไม่ถึง</div>}
      {s.enabled && !globalOn && <div className="text-xs rounded-lg bg-amber-50 text-amber-700 px-3 py-2">Discord ปิดทั้งระบบอยู่ — จะยังไม่แจ้งจนกว่าเปิด (แท็บภาพรวม)</div>}
    </div>
  );
}
