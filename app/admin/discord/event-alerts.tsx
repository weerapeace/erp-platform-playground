"use client";
/**
 * ⚡ แจ้งเมื่อมีเหตุการณ์ (แท็บ "ห้องและรายงาน" ของ /admin/discord) · [CH-c1925f]
 *   ตอนนี้มี 1 เรื่อง: SAMPLE Image เพิ่มอัลบั้ม/รูป → รวบทุก 10 นาที 1 ข้อความต่ออัลบั้ม + กริด 4 รูป (lib/sample-discord)
 *   API: GET/PATCH/POST /api/admin/discord/sample-alert · เปิด/ปิด/ย้ายห้อง มีปุ่ม "ย้อนกลับ" + ลงประวัติ
 *   เพิ่มเรื่องใหม่ในอนาคต = เพิ่มแถวในส่วนนี้ (ห้ามสร้างตัวส่ง Discord ตัวที่ 2 — ใช้ lib/discord)
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { SampleDiscordSettings } from "@/lib/sample-discord";

type Channel = { id: string; name: string; guild: string };
const JSON_HDR = { "Content-Type": "application/json" };
const btn = "text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1";
const when = (d: string) => new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const jsonOf = async (res: Response) => { const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || "ทำไม่สำเร็จ กรุณาลองใหม่"); return j; };

export function DiscordEventAlerts({ channels, globalOn, onChanged }: { channels: Channel[]; globalOn: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [s, setS] = useState<SampleDiscordSettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try { setS((await apiFetch("/api/admin/discord/sample-alert").then(jsonOf)).data as SampleDiscordSettings); }
    catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (next: { enabled: boolean; channel_id: string | null; channel_name: string | null }, msg: string, undo = false) => {
    if (!s) return;
    const prev = { enabled: s.enabled, channel_id: s.channel_id, channel_name: s.channel_name };
    setBusy("save");
    try {
      const j = await apiFetch("/api/admin/discord/sample-alert", { method: "PATCH", headers: JSON_HDR, body: JSON.stringify(next) }).then(jsonOf);
      setS(j.data as SampleDiscordSettings);
      if (!undo) toast.undo(msg, () => save(prev, "ย้อนกลับแล้ว", true));
      onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); } finally { setBusy(null); }
  };
  const pickRoom = (id: string) => {
    const c = channels.find((x) => x.id === id);
    if (c) void save({ enabled: true, channel_id: c.id, channel_name: c.name }, `SAMPLE Image → แจ้งเข้า #${c.name}`);
  };
  const toggle = (on: boolean) => {
    if (!s) return;
    if (on && !s.channel_id) { toast.warning("เลือกห้องก่อน แล้วระบบจะเปิดแจ้งให้เอง"); return; }
    void save({ enabled: on, channel_id: s.channel_id, channel_name: s.channel_name }, on ? "เปิดแจ้ง SAMPLE Image แล้ว" : "ปิดแจ้ง SAMPLE Image แล้ว");
  };
  const test = async () => {
    if (!s?.channel_id) { toast.warning("เลือกห้องก่อน"); return; }
    setBusy("test");
    try {
      const j = await apiFetch("/api/admin/discord/sample-alert", { method: "POST", headers: JSON_HDR, body: JSON.stringify({ action: "test" }) }).then(jsonOf);
      toast.success(`ส่งอัลบั้ม "${j.album}" เข้า #${s.channel_name ?? "ห้อง"} แล้ว (ป้ายทดสอบ) — เปิด Discord ดูได้เลย`);
      onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ"); } finally { setBusy(null); }
  };

  const lost = !!s?.channel_id && !channels.some((c) => c.id === s.channel_id);
  return (
    <div className="border-t border-slate-100 pt-3 space-y-2">
      <div className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:bolt" /> แจ้งเมื่อมีเหตุการณ์</div>
      {err ? (
        <div className="text-xs rounded-lg bg-rose-50 text-rose-700 px-3 py-2 flex items-center gap-2">{err}<button type="button" className={btn} onClick={() => void load()}>ลองใหม่</button></div>
      ) : !s ? (
        <div className="h-16 rounded-lg bg-slate-50 animate-pulse" />
      ) : (
        <div className="rounded-lg border border-slate-200 p-3 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <label className="flex items-center gap-2 flex-1 min-w-0 text-sm text-slate-700">
              <input type="checkbox" checked={s.enabled} disabled={busy === "save"} onChange={(e) => toggle(e.target.checked)} />
              <span className="min-w-0"><span className="font-medium">SAMPLE Image</span> — เพิ่มอัลบั้ม / เพิ่มรูป</span>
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
          <div className="text-xs text-slate-500">
            รวบทุก 10 นาที · 1 ข้อความต่ออัลบั้ม พร้อมรูปตัวอย่าง 4 รูป · ไม่แท็กใคร · รูปที่แค่ย้ายอัลบั้ม/ลงซ้ำไม่แจ้ง
            {" · "}<Link href="/tasks/samples" className="text-blue-600 hover:underline">เปิด SAMPLE Image</Link>
          </div>
          {s.last && (
            <div className={`text-xs ${s.last.error ? "text-amber-700" : "text-slate-500"}`}>
              ส่งล่าสุด {when(s.last.at)} · {s.last.albums} อัลบั้ม · {s.last.photos} รูป{s.last.error ? ` · ส่งไม่สำเร็จ: ${s.last.error}` : ""}
            </div>
          )}
          {s.enabled && lost && <div className="text-xs rounded-lg bg-amber-50 text-amber-700 px-3 py-2">บอทมองไม่เห็นห้องนี้แล้ว — เลือกห้องใหม่ ไม่งั้นจะส่งไม่ถึง</div>}
          {s.enabled && !globalOn && <div className="text-xs rounded-lg bg-amber-50 text-amber-700 px-3 py-2">Discord ปิดทั้งระบบอยู่ — จะยังไม่แจ้งจนกว่าเปิด (แท็บภาพรวม)</div>}
        </div>
      )}
    </div>
  );
}
