"use client";
/**
 * 🔔 แท็บ "แจ้งเหตุการณ์" ของ /admin/discord — เจ้าของเลือกแบบตาราง + ข้อเสนอ 1 ส่งใหม่ · 2 ดูตัวอย่าง · 3 ใช้ห้องเดียวทุกเรื่อง · 5 สรุปรายวัน (2026-12-06)
 *   ช่วงเวลาเงียบ (เวลา/วัน · เวลาไทย) · เตือนล่วงหน้า (ข้อ 5) · เวลาสรุปรายวัน · ตาราง 9 เหตุการณ์ (ข้อ 9 ทีวีโรงงานหลุด · lib/tv-dashboard-server) (เปิด/ปิด · ห้อง · ไม่สนเงียบ · สรุปรายวัน · แก้ข้อความ · ทดสอบ)
 *   ประวัติการส่ง (ทุกข้อความ · ส่งใหม่ได้) · จอเล็ก = รายการ + แผ่นแก้ไขเลื่อนขึ้นจากล่าง (BottomSheet กลาง)
 *   API: /api/admin/discord/events · ตรรกะข้อความ = lib/discord-events (ตัวเดียวกับที่ส่งจริง → ตัวอย่างตรงของจริง)
 *   ทุกการแก้ มีปุ่ม "ย้อนกลับ" + ลงประวัติ (audit)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ToggleSwitch } from "@/components/toggle-switch";
import { BottomSheet } from "@/components/modal";
import { askLeaveUnsaved } from "@/components/modal/ask-dialog";
import { ErrorState, LoadingState } from "@/components/state-views";
import { useT } from "@/components/i18n";
import { Choice, type ChoiceOption } from "@/components/choice";
import { DiscordCardEditor, DiscordCardPreview, IconText, IconTextBox } from "@/components/discord-card-editor";
import { apiFetch } from "@/lib/api";
import { DEFAULT_CARD, type DiscordCardSpec } from "@/lib/discord-card";
import { CHANNEL_CAPS } from "@/lib/msg-format";
import { emojiToIconTokens } from "@/lib/msg-icons";
import {
  DISCORD_EVENTS, discordEventDoc, eventCardParts, renderDiscordTemplate, templateOf,
  type DiscordEventDef, type DiscordEventKey, type DiscordEventRule, type DiscordEventSettings,
} from "@/lib/discord-events";

export type Channel = { id: string; name: string; guild: string };
type Card = { enabled: boolean; channel_id: string | null; channel_name: string | null; last: { at?: string; error?: string | null } | null };
type LogRow = { id: string; event_key: string; label: string; summary: string; status: string; attempts: number; error: string | null; channel_name: string | null; grouped: number | null; created_at: string; sent_at: string | null; next_try_at: string; test: boolean };
type Data = { settings: DiscordEventSettings; cards: Record<"parent_photo" | "sample_images", Card>; log: LogRow[]; held: number; global_on: boolean; bot_ready: boolean };
export type RowState = Pick<DiscordEventRule, "enabled" | "channel_id" | "channel_name"> & Partial<DiscordEventRule>;

const JSON_HDR = { "Content-Type": "application/json" };
const btn = "text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1";
const DAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const REMIND_CHOICES = [7, 3, 1, 0];
const when = (d: string) => new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const jsonOf = async (res: Response) => { const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || "ทำไม่สำเร็จ กรุณาลองใหม่"); return j; };
const STATUS: Record<string, { text: string; cls: string }> = {
  sent: { text: "ส่งแล้ว", cls: "bg-emerald-50 text-emerald-700" },
  pending: { text: "รอส่ง", cls: "bg-amber-50 text-amber-700" },
  sending: { text: "กำลังส่ง", cls: "bg-sky-50 text-sky-700" },
  failed: { text: "พลาด", cls: "bg-rose-50 text-rose-700" },
  skipped: { text: "ไม่ส่ง", cls: "bg-slate-100 text-slate-500" },
};

export function DiscordEventRules({ channels, onChanged }: { channels: Channel[]; onChanged?: () => void }) {
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<DiscordEventKey | null>(null);
  const [allRoom, setAllRoom] = useState("");

  const load = useCallback(async () => {
    setErr(null);
    try { setD((await apiFetch("/api/admin/discord/events").then(jsonOf)) as Data); }
    catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rowOf = useCallback((key: DiscordEventKey): RowState => {
    if (!d) return { enabled: false, channel_id: null, channel_name: null };
    return key === "parent_photo" || key === "sample_images" ? d.cards[key] : d.settings.rules[key];
  }, [d]);

  /** บันทึก + ปุ่มย้อนกลับ (undo = ส่งค่าก่อนหน้ากลับไป) */
  const patch = async (body: Record<string, unknown>, undoBody: Record<string, unknown> | null, msg: string) => {
    setBusy("save");
    try {
      const j = await apiFetch("/api/admin/discord/events", { method: "PATCH", headers: JSON_HDR, body: JSON.stringify(body) }).then(jsonOf);
      setD((x) => (x ? { ...x, settings: j.settings, cards: j.cards } : x));
      if (undoBody) toast.undo(msg, () => { void patch(undoBody, null, "ย้อนกลับแล้ว"); });
      else toast.success(msg);
      onChanged?.();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); return false; } finally { setBusy(null); }
  };
  const setRule = (key: DiscordEventKey, p: Partial<DiscordEventRule>, msg: string) => {
    const cur = rowOf(key);
    const prev = Object.fromEntries(Object.keys(p).map((k) => [k, (cur as Record<string, unknown>)[k] ?? null]));
    return patch({ rules: { [key]: p } }, { rules: { [key]: prev } }, msg);
  };
  const toggle = (def: DiscordEventDef, on: boolean) => {
    const r = rowOf(def.key);
    if (on && !r.channel_id) { setEditing(def.key); toast.warning("เลือกห้องก่อน แล้วระบบจะเปิดแจ้งให้เอง"); return; }
    void setRule(def.key, { enabled: on }, on ? `เปิดแจ้ง ${def.label}` : `ปิดแจ้ง ${def.label}`);
  };
  const useRoomForAll = () => {
    const c = channels.find((x) => x.id === allRoom);
    if (!c || !d) return;
    const rules: Record<string, unknown> = {}, prev: Record<string, unknown> = {};
    for (const e of DISCORD_EVENTS) { const r = rowOf(e.key); prev[e.key] = { channel_id: r.channel_id, channel_name: r.channel_name }; rules[e.key] = { channel_id: c.id, channel_name: c.name }; }
    void patch({ rules }, { rules: prev }, `ทุกเรื่องแจ้งเข้า #${c.name} แล้ว (สวิตช์เปิด/ปิดเหมือนเดิม)`);
  };
  const setQuiet = (p: Partial<DiscordEventSettings["quiet"]>, msg: string) => d && patch({ quiet: p }, { quiet: Object.fromEntries(Object.keys(p).map((k) => [k, d.settings.quiet[k as keyof typeof p]])) }, msg);
  const test = async (key: DiscordEventKey, template?: string | null, card?: DiscordCardSpec | null) => {
    const r = rowOf(key);
    if (!r.channel_id) { toast.warning("เลือกห้องก่อน"); return; }
    setBusy(`test:${key}`);
    try {
      const j = await apiFetch("/api/admin/discord/events", { method: "POST", headers: JSON_HDR, body: JSON.stringify({ action: "test", key, template, ...(card !== undefined ? { card } : {}) }) }).then(jsonOf);
      toast.success(`ส่งตัวอย่างเข้า #${r.channel_name ?? "ห้อง"} แล้ว${j.detail ? ` (${j.detail})` : ""} — เปิด Discord ดูได้เลย`);
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ"); } finally { setBusy(null); }
  };
  const retry = async (row: LogRow) => {
    setBusy(`retry:${row.id}`);
    try {
      await apiFetch("/api/admin/discord/events", { method: "POST", headers: JSON_HDR, body: JSON.stringify({ action: "retry", id: row.id }) }).then(jsonOf);
      toast.success("ส่งใหม่แล้ว");
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ"); } finally { setBusy(null); }
  };

  if (err) return <ErrorState title="โหลดค่าแจ้งเหตุการณ์ไม่สำเร็จ" hint={err} onRetry={() => void load()} />;
  if (!d) return <LoadingState label="กำลังโหลดค่าแจ้งเหตุการณ์…" />;
  const s = d.settings;
  const editDef = editing ? DISCORD_EVENTS.find((e) => e.key === editing)! : null;

  return (
    <div className="space-y-3">
      {!d.global_on && <div className="text-xs rounded-lg bg-amber-50 text-amber-700 px-3 py-2">Discord ปิดทั้งระบบอยู่ — ตั้งค่าไว้ได้ แต่จะยังไม่ส่งจนกว่าเปิด (แท็บภาพรวม)</div>}
      {!d.bot_ready && <div className="text-xs rounded-lg bg-amber-50 text-amber-700 px-3 py-2">ยังไม่ได้ตั้งบอท Discord — ดูเช็กลิสต์ที่แท็บภาพรวม</div>}

      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700"><Icon value="i:moon" /> ช่วงเวลาเงียบ
            <ToggleSwitch size="sm" className="ml-auto" on={s.quiet.on} disabled={busy === "save"} onChange={(v) => void setQuiet({ on: v }, v ? "เปิดช่วงเวลาเงียบ" : "ปิดช่วงเวลาเงียบ")} />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
            <input type="time" defaultValue={s.quiet.from} key={`f${s.quiet.from}`} className="border border-slate-200 rounded-lg px-2 py-1" onBlur={(e) => e.target.value !== s.quiet.from && void setQuiet({ from: e.target.value }, `เงียบตั้งแต่ ${e.target.value}`)} />
            <span>ถึง</span>
            <input type="time" defaultValue={s.quiet.to} key={`t${s.quiet.to}`} className="border border-slate-200 rounded-lg px-2 py-1" onBlur={(e) => e.target.value !== s.quiet.to && void setQuiet({ to: e.target.value }, `เงียบถึง ${e.target.value}`)} />
            <span className="text-xs text-slate-500">เวลาไทย</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
              const on = s.quiet.days.includes(dow);
              return <button key={dow} type="button" disabled={busy === "save"} onClick={() => void setQuiet({ days: on ? s.quiet.days.filter((x) => x !== dow) : [...s.quiet.days, dow] }, `${on ? "เอาออก" : "เพิ่ม"}คืนวัน${DAYS[dow]}`)}
                className={`text-xs w-9 py-1 rounded-lg border ${on ? "bg-blue-50 border-blue-200 text-blue-700" : "border-slate-200 text-slate-500"}`}>{DAYS[dow]}</button>;
            })}
          </div>
          <div className="text-xs text-slate-500">ข้อความที่เกิดตอนเงียบ = เก็บไว้ ส่งรวมเป็นข้อความเดียวตอนจบช่วง · ติ๊กวันที่ "เริ่มเงียบ" (เช่น ศ = คืนวันศุกร์ถึงเช้าเสาร์){d.held ? ` · ตอนนี้รอส่ง ${d.held} ข้อความ` : ""}</div>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <div className="text-sm font-semibold text-slate-700 flex items-center gap-2"><Icon value="i:calendar-time" /> เตือนล่วงหน้า (ปฏิทิน)</div>
          <div className="flex flex-wrap gap-1">
            {REMIND_CHOICES.map((n) => {
              const on = s.remind_days.includes(n);
              const next = on ? s.remind_days.filter((x) => x !== n) : [...s.remind_days, n];
              return <button key={n} type="button" disabled={busy === "save" || (on && s.remind_days.length === 1)} onClick={() => void patch({ remind_days: next }, { remind_days: s.remind_days }, "บันทึกวันเตือนล่วงหน้าแล้ว")}
                className={`text-xs px-2.5 py-1 rounded-lg border ${on ? "bg-blue-50 border-blue-200 text-blue-700" : "border-slate-200 text-slate-500"}`}>{n === 0 ? "วันนั้น" : `${n} วันก่อน`}</button>;
            })}
          </div>
          <div className="text-xs text-slate-500">ใช้กับข้อ 5 (โพสต์ · งาน · แผนงาน ทุกชั้นปฏิทิน) — เปิดใช้ได้เมื่อเชื่อมปฏิทินแล้ว</div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700 border-t border-slate-100 pt-2">
            <Icon value="i:list" /> ส่งสรุปรายวันเวลา
            <input type="time" defaultValue={s.digest_time} key={`dg${s.digest_time}`} className="border border-slate-200 rounded-lg px-2 py-1" onBlur={(e) => e.target.value !== s.digest_time && void patch({ digest_time: e.target.value }, { digest_time: s.digest_time }, `สรุปรายวันส่งเวลา ${e.target.value}`)} />
            <span className="text-xs text-slate-500">(เฉพาะเรื่องที่ติ๊ก "สรุปรายวัน")</span>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <span className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:bolt" /> เหตุการณ์ที่แจ้ง</span>
          <span className="text-xs text-slate-500">ไม่แท็กใคร · เหตุการณ์ซ้ำไม่ส่งซ้ำ · ส่งพลาดลองใหม่เอง</span>
          <div className="ml-auto flex items-center gap-1.5">
            <select value={allRoom} onChange={(e) => setAllRoom(e.target.value)} className="text-xs border border-slate-200 rounded-lg px-2 py-1 max-w-[10rem]">
              <option value="">ใช้ห้องนี้ทุกเรื่อง…</option>
              {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
            </select>
            <button type="button" className={btn} disabled={!allRoom || busy === "save"} onClick={useRoomForAll}>ใช้</button>
          </div>
        </div>
        {/* PC: ตาราง */}
        <div className="hidden md:block">
          <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_11rem_5.5rem_5.5rem_8rem] gap-2 text-xs text-slate-500 pb-1 border-b border-slate-100">
            <span /><span>เหตุการณ์</span><span>ห้อง</span><span>ไม่สนเงียบ</span><span>สรุปรายวัน</span><span />
          </div>
          {DISCORD_EVENTS.map((e) => {
            const r = rowOf(e.key), text = e.kind === "text";
            return (
              <div key={e.key} className="border-b border-slate-50 last:border-0">
                <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_11rem_5.5rem_5.5rem_8rem] gap-2 items-center py-2 text-sm">
                  <ToggleSwitch size="sm" on={r.enabled} disabled={busy === "save"} onChange={(v) => toggle(e, v)} />
                  <span className="min-w-0"><span className={r.enabled ? "text-slate-800" : "text-slate-500"}>{e.no} · {e.label}</span>
                    {!e.live && <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">ยังไม่เชื่อม</span>}
                    {e.kind === "card" && <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">การ์ดรูป</span>}
                    {text && rowOf(e.key).template && <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-600">แก้ข้อความแล้ว</span>}
                  </span>
                  <RoomSelect channels={channels} value={r} disabled={busy === "save"} onPick={(c) => void setRule(e.key, { channel_id: c.id, channel_name: c.name }, `${e.label} → #${c.name}`)} />
                  {text ? <input type="checkbox" checked={!!r.ignore_quiet} disabled={busy === "save"} onChange={(x) => void setRule(e.key, { ignore_quiet: x.target.checked }, x.target.checked ? `${e.label}: ส่งทันทีแม้ช่วงเงียบ` : `${e.label}: เคารพช่วงเงียบ`)} /> : <span className="text-xs text-slate-400" title="การ์ดรูปเคารพช่วงเงียบเสมอ">เงียบตาม</span>}
                  {text ? <input type="checkbox" checked={!!r.digest} disabled={busy === "save"} onChange={(x) => void setRule(e.key, { digest: x.target.checked }, x.target.checked ? `${e.label}: ส่งเป็นสรุปวันละครั้ง` : `${e.label}: ส่งทีละข้อความ`)} /> : <span className="text-xs text-slate-400">—</span>}
                  <button type="button" className={btn} onClick={() => setEditing(editing === e.key ? null : e.key)}>{editing === e.key ? "ปิด" : text ? "แก้ข้อความ" : "รายละเอียด"}</button>
                </div>
                {editing === e.key && <div className="pb-3 pl-12"><RuleEditor def={e} rule={r} channels={channels} busy={busy} onTest={test} onSave={setRule} onClose={() => setEditing(null)} /></div>}
              </div>
            );
          })}
        </div>
        {/* มือถือ: รายการ + แผ่นแก้ไข */}
        <ul className="md:hidden divide-y divide-slate-100">
          {DISCORD_EVENTS.map((e) => {
            const r = rowOf(e.key);
            return (
              <li key={e.key} className="py-2.5">
                <div className="flex items-center gap-2 text-sm">
                  <span className={`flex-1 min-w-0 ${r.enabled ? "text-slate-800" : "text-slate-500"}`}>{e.no} · {e.label}{!e.live && <span className="ml-1 text-[11px] text-slate-400">(ยังไม่เชื่อม)</span>}</span>
                  <ToggleSwitch size="sm" on={r.enabled} disabled={busy === "save"} onChange={(v) => toggle(e, v)} />
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {r.channel_name ? `#${r.channel_name}` : "ยังไม่เลือกห้อง"}{r.ignore_quiet ? " · ไม่สนเงียบ" : ""}{r.digest ? " · สรุปรายวัน" : ""}
                  {" · "}<button type="button" className="text-blue-600" onClick={() => setEditing(e.key)}>แก้</button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {editDef && (
        <div className="md:hidden">
          <BottomSheet open onClose={() => setEditing(null)} title={`${editDef.no} · ${editDef.label}`}>
            <RuleEditor def={editDef} rule={rowOf(editDef.key)} channels={channels} busy={busy} onTest={test} onSave={setRule} onClose={() => setEditing(null)} mobile />
          </BottomSheet>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:history" /> ประวัติการส่ง</span>
          <button type="button" className={`${btn} ml-auto`} onClick={() => void load()}><Icon value="i:refresh" /> โหลดใหม่</button>
        </div>
        {d.log.length === 0 ? <div className="text-xs text-slate-500 py-3">ยังไม่มีข้อความ — เปิดเรื่องที่อยากให้แจ้ง แล้วกด "ทดสอบ" ดูได้</div> : (
          <ul className="divide-y divide-slate-50">
            {d.log.map((r) => {
              const st = STATUS[r.status] ?? STATUS.skipped;
              const canRetry = (r.status === "failed" || r.status === "pending") && !r.test && DISCORD_EVENTS.find((e) => e.key === r.event_key)?.kind === "text";
              return (
                <li key={r.id} className="py-1.5 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-sm">
                  <span className="text-xs text-slate-400 w-28 shrink-0">{when(r.sent_at ?? r.created_at)}</span>
                  <span className="flex-1 min-w-0 truncate text-slate-700" title={r.summary}>{r.test && <span className="text-xs text-slate-400">ทดสอบ · </span>}{r.summary}{r.grouped && r.grouped > 1 ? <span className="text-xs text-slate-400"> · รวม {r.grouped}</span> : null}
                    {r.error && <span className="block text-xs text-rose-600 truncate">{r.error}{r.status === "pending" ? ` · ลองใหม่ ${when(r.next_try_at)}` : ""}</span>}
                  </span>
                  <span className="text-xs text-slate-400 shrink-0">{r.channel_name ? `#${r.channel_name}` : ""}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded shrink-0 ${st.cls}`}>{st.text}</span>
                  {canRetry && <button type="button" className={btn} disabled={busy === `retry:${r.id}`} onClick={() => void retry(r)}><Icon value="i:refresh" /> ส่งใหม่</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** ตัวเลือกห้อง Discord (ใช้ร่วมกับป๊อปตั้งค่าแจ้งเตือนใน Workflow) */
export function RoomSelect({ channels, value, disabled, onPick, className }: { channels: Channel[]; value: RowState; disabled?: boolean; onPick: (c: Channel) => void; className?: string }) {
  const t = useT();
  const lost = !!value.channel_id && !channels.some((c) => c.id === value.channel_id);
  return (
    <select value={value.channel_id ?? ""} disabled={disabled} onChange={(e) => { const c = channels.find((x) => x.id === e.target.value); if (c) onPick(c); }}
      className={className ?? "text-sm border border-slate-200 rounded-lg px-2 py-1 w-full"}>
      <option value="" disabled>{t("เลือกห้อง…", "Pick a channel…")}</option>
      {lost && <option value={value.channel_id!}>#{value.channel_name ?? "?"} {t("(บอทมองไม่เห็นแล้ว)", "(bot can't see it)")}</option>}
      {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
    </select>
  );
}

/** แก้ข้อความ + ดูตัวอย่างหน้าตาใน Discord (ข้อเสนอ 2) + ทดสอบ · จอเล็กมีห้อง/สวิตช์ในนี้ด้วย */
/** แก้ข้อความ (ช่องพิมพ์กลาง IconTextBox) / การ์ด (DiscordCardEditor) + ตัวอย่างหน้าตา Discord + ทดสอบ
 *  ใช้ร่วมกับป๊อปตั้งค่าแจ้งเตือนใน Workflow · hideClose = ป๊อปมีปุ่มปิดเอง · จอเล็กมีห้อง/สวิตช์ในนี้ด้วย
 *  ข้อความเดิมที่ยังเป็นอีโมจิ → เปิดมาเป็นไอคอนเส้นให้เอง (emojiToIconTokens) · ตัวส่งแปลงไอคอนเป็นอีโมจิของบอท */
export function RuleEditor({ def, rule, channels, busy, onTest, onSave, onClose, mobile, hideClose, onDirty }: {
  def: DiscordEventDef; rule: RowState; channels: Channel[]; busy: string | null; mobile?: boolean; hideClose?: boolean; onDirty?: (dirty: boolean) => void;
  onTest: (key: DiscordEventKey, template?: string | null, card?: DiscordCardSpec | null) => void;
  onSave: (key: DiscordEventKey, p: Partial<DiscordEventRule>, msg: string) => Promise<boolean | undefined> | void;
  onClose: () => void;
}) {
  const t = useT();
  const savedRaw = templateOf(def, rule as DiscordEventRule);
  const saved = useMemo(() => emojiToIconTokens(savedRaw), [savedRaw]);
  const defaultTpl = useMemo(() => emojiToIconTokens(def.defaultTpl), [def.defaultTpl]);
  const savedCard = (rule as DiscordEventRule).card ?? null;
  const savedCardKey = JSON.stringify(savedCard);
  const [tpl, setTpl] = useState(saved);
  const [card, setCard] = useState<DiscordCardSpec | null>(savedCard);
  useEffect(() => { setTpl(saved); }, [saved]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setCard(savedCard); }, [savedCardKey]);
  const dirty = def.kind === "text" && (tpl !== saved || JSON.stringify(card) !== savedCardKey);
  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  const doc = discordEventDoc(def.key);
  const vars = useMemo(() => def.vars.map((v) => ({ key: v.key, th: v.label, en: v.key })), [def.vars]);
  const sampleVars = useMemo(() => ({ ...def.sample, link: "https://…/tasks?task=…" }), [def.sample]);
  const text = useMemo(() => (def.kind === "text" ? renderDiscordTemplate(tpl, sampleVars) : ""), [def.kind, tpl, sampleVars]);
  const cardData = useMemo(() => (card ? eventCardParts(text, card, sampleVars) : null), [card, text, sampleVars]);
  const close = async () => { if (!dirty || await askLeaveUnsaved()) onClose(); };
  const save = async () => {
    const ok = await onSave(def.key, { template: tpl, card }, t(`บันทึกข้อความ ${def.label} แล้ว`, `Saved message for ${def.label}`));
    if (ok !== false && mobile) onClose();
  };
  const modeOpts: ChoiceOption<"text" | "card">[] = [
    { key: "text", label: "ข้อความ", label_en: "Message", icon: "i:message-circle" },
    { key: "card", label: "การ์ด", label_en: "Card", icon: "i:layout-cards" },
  ];

  return (
    <div className="space-y-2">
      {mobile && (
        <div className="space-y-2">
          <RoomSelect channels={channels} value={rule} disabled={busy === "save"} onPick={(c) => void onSave(def.key, { channel_id: c.id, channel_name: c.name }, `${def.label} → #${c.name}`)} />
          {def.kind === "text" && (
            <div className="flex flex-wrap gap-3 text-sm text-slate-700">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!rule.ignore_quiet} onChange={(x) => void onSave(def.key, { ignore_quiet: x.target.checked }, x.target.checked ? t("ส่งทันทีแม้ช่วงเงียบ", "Sends even in quiet hours") : t("เคารพช่วงเงียบ", "Respects quiet hours"))} /> {t("ไม่สนช่วงเงียบ", "Ignore quiet hours")}</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!rule.digest} onChange={(x) => void onSave(def.key, { digest: x.target.checked }, x.target.checked ? t("ส่งเป็นสรุปวันละครั้ง", "Sent as a daily digest") : t("ส่งทีละข้อความ", "Sent one by one"))} /> {t("สรุปรายวัน", "Daily digest")}</label>
            </div>
          )}
        </div>
      )}
      <div className="text-xs text-slate-500">{t("เกิดที่", "Happens in")}: {def.where}{!def.live ? t(" · ยังไม่เชื่อมกับระบบนั้น (ตั้งค่าไว้ก่อนได้)", " · not connected yet (you can set it up now)") : ""}</div>
      {def.kind === "card" ? (
        <div className="text-xs rounded-lg bg-slate-50 text-slate-600 px-3 py-2">{t("เรื่องนี้ส่งเป็นการ์ดพร้อมรูปตัวอย่าง 4 รูป (ระบบเดิม) — แก้ข้อความไม่ได้ · รวบทุก 10 นาที · ช่วงเงียบจะเก็บไว้ส่งรวมรอบแรกหลังเงียบ", "Sent as a card with 4 sample photos (built-in) — the text can't be edited · batched every 10 min · held during quiet hours")}</div>
      ) : (
        <>
          <Choice use="one" label={t("ส่งแบบ", "Send as")} options={modeOpts} value={card ? "card" : "text"} collapseAt={false}
            onChange={(m) => setCard(m === "card" ? (card ?? { ...DEFAULT_CARD, image: false, buttons: ["open"] }) : null)} />
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="min-w-0 space-y-2">
              <div className="text-[11px] text-slate-500">{card ? t("ข้อความ (บรรทัดแรก = หัวการ์ด)", "Message (first line = card title)") : t("ข้อความ", "Message")}</div>
              <IconTextBox value={tpl} onChange={setTpl} example={defaultTpl} vars={vars} channel="discord" minRows={4} ariaLabel={t("ข้อความแจ้งเตือน", "Alert message")} />
              {tpl !== defaultTpl && <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => setTpl(defaultTpl)}>{t("ใช้ข้อความเดิมของระบบ", "Use the default message")}</button>}
              {card && (
                <div className="rounded-lg border border-slate-200 p-2.5">
                  <DiscordCardEditor value={card} onChange={setCard} doc={doc} vars={vars} buttons={["open"]} />
                  <div className="mt-1.5 text-[11px] text-slate-500">{t("แจ้งเตือนชนิดนี้ไม่ผูกเอกสาร — ปุ่มในการ์ดมีได้แค่ “เปิดเอกสาร”", "This alert isn't tied to one document — the card can only have the “Open” button")}</div>
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500 mb-1">{t("ตัวอย่างใน Discord", "Discord preview")}</div>
              {card ? <DiscordCardPreview spec={card} data={cardData ? { ...cardData, status: null } : null} doc={doc} /> : (
                <div className="rounded-lg bg-[#313338] text-[#dbdee1] px-3 py-2 text-[13px] leading-relaxed">
                  <div className="text-white text-[13px] font-medium mb-0.5">{t("ERP บอท", "ERP bot")} <span className="text-[10px] px-1 rounded bg-[#5865f2] text-white align-middle">APP</span></div>
                  <IconText text={text} caps={CHANNEL_CAPS.discord} />
                </div>
              )}
            </div>
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {def.kind === "text" && <button type="button" className={`${btn} border-blue-200 text-blue-700`} disabled={!dirty || busy === "save"} onClick={() => void save()}><Icon value="i:check" /> {t("บันทึกข้อความ", "Save message")}</button>}
        <button type="button" className={btn} disabled={!rule.channel_id || !!busy?.startsWith("test")} onClick={() => onTest(def.key, def.kind === "text" ? tpl : undefined, def.kind === "text" ? card : undefined)}><Icon value="i:send" /> {busy === `test:${def.key}` ? t("กำลังส่ง…", "Sending…") : t("ส่งทดสอบ", "Send test")}</button>
        {!hideClose && <button type="button" className={btn} onClick={() => void close()}>{t("ปิด", "Close")}</button>}
        {dirty && <span className="text-xs text-amber-600">{t("ยังไม่ได้บันทึก", "Not saved yet")}</span>}
      </div>
    </div>
  );
}
