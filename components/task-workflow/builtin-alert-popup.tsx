"use client";
/**
 * ✏️ ป๊อปตั้งค่า "แจ้งเตือนที่ระบบส่งให้อยู่แล้ว" ตรงนั้นเลย (เจ้าของเลือก 2026-12-15 ข้อ 1-4)
 *   Discord (ตามเหตุการณ์) = เปิด/ปิด + ห้อง + ข้อความ/ตัวอย่าง/ส่งทดสอบ · ใช้ห้องเดียวกันกับรายการอื่นที่ยังไม่ตั้งได้ (ข้อ 2)
 *   09:00 งานพร้อม = เปิด/ปิด + ห้อง · ในระบบ (กระดิ่ง) = เปิด/ปิด + ส่งถึงใคร
 *   ที่เก็บ/API = ตัวเดียวกับหน้า /admin/discord (PATCH /api/admin/discord/events · /task-ready-alert) → ประวัติ (audit) ลงตามเดิม
 *   ทุกการแก้มีปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ (ข้อ 3) · ตัวเลือกห้อง/ตัวแก้ข้อความ = RoomSelect / RuleEditor ของหน้า /admin/discord
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ToggleSwitch } from "@/components/toggle-switch";
import { RoomSelect, RuleEditor, type Channel, type RowState } from "@/app/admin/discord/event-rules";
import { apiFetch } from "@/lib/api";
import { DISCORD_EVENTS, type DiscordEventKey, type DiscordEventRule, type DiscordEventSettings } from "@/lib/discord-events";
import type { BuiltinChannel } from "@/lib/builtin-alerts";
import type { DiscordCardSpec } from "@/lib/discord-card";

export type BuiltinEditTarget = { label: string; ch: BuiltinChannel; /** เปิดมาที่ช่องเลือกห้อง (ยังไม่ได้ตั้งห้อง) */ focusRoom?: boolean };
type EvData = { settings: DiscordEventSettings; cards: Record<string, RowState> };
type Ready = { enabled: boolean; channel_id: string | null; channel_name: string | null };

const JSON_HDR = { "Content-Type": "application/json" };
const jsonOf = async (res: Response) => { const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ"); return j; };

export function BuiltinAlertPopup({ target, can, others, onClose, onChanged, onBellFlip, bellOn }: {
  target: BuiltinEditTarget;
  /** สิทธิ์แก้ของที่เก็บนั้น (ไม่มี = ดูอย่างเดียว) */
  can: boolean;
  /** เหตุการณ์ Discord อื่นในรายการเดียวกันที่ยังไม่ได้ตั้งห้อง (ข้อ 2) */
  others: { key: DiscordEventKey; label: string }[];
  onClose: () => void;
  onChanged: () => void;
  /** กระดิ่ง: เปิด/ปิด ผ่านตัวสลับเดิมของรายการ (มีย้อนกลับในตัว) */
  onBellFlip?: (on: boolean) => void;
  bellOn?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const sw = target.ch.sw;
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [ev, setEv] = useState<EvData | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [alsoOthers, setAlsoOthers] = useState(true);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    if (sw.kind !== "discord" && sw.kind !== "ready") return;
    setErr(null);
    try {
      const [m, d] = await Promise.all([
        apiFetch("/api/admin/email-reports/discord").then((r) => r.json()).catch(() => ({})),
        apiFetch(sw.kind === "discord" ? "/api/admin/discord/events" : "/api/admin/discord/task-ready-alert").then(jsonOf),
      ]);
      setChannels((m?.channels as Channel[]) ?? []);
      if (sw.kind === "discord") setEv({ settings: d.settings, cards: d.cards });
      else { const s = d.settings ?? d.data ?? d; setReady({ enabled: !!s.enabled, channel_id: s.channel_id ?? null, channel_name: s.channel_name ?? null }); }
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [sw.kind]);
  useEffect(() => { void load(); }, [load]);

  const key = sw.kind === "discord" ? sw.key : null;
  const def = key ? DISCORD_EVENTS.find((e) => e.key === key) ?? null : null;
  const rowOf = (k: DiscordEventKey): RowState => {
    if (!ev) return { enabled: false, channel_id: null, channel_name: null };
    return (k === "parent_photo" || k === "sample_images" ? ev.cards[k] : ev.settings.rules[k]) ?? { enabled: false, channel_id: null, channel_name: null };
  };

  /** บันทึกกฎ Discord (ที่เดียวกับหน้า /admin/discord) + ปุ่มย้อนกลับ */
  const patch = async (body: Record<string, unknown>, undoBody: Record<string, unknown> | null, msg: string): Promise<boolean> => {
    setBusy("save");
    try {
      const j = await apiFetch("/api/admin/discord/events", { method: "PATCH", headers: JSON_HDR, body: JSON.stringify(body) }).then(jsonOf);
      setEv({ settings: j.settings, cards: j.cards });
      onChanged();
      if (undoBody) toast.undo(msg, () => { void patch(undoBody, null, t("ย้อนกลับแล้ว", "Undone")); });
      else toast.success(msg);
      return true;
    } catch (e) { toast.error(e instanceof Error ? t(e.message, "Couldn't save — try again") : t("บันทึกไม่สำเร็จ", "Couldn't save")); return false; }
    finally { setBusy(null); }
  };
  const prevOf = (k: DiscordEventKey, p: Partial<DiscordEventRule>) => {
    const cur = rowOf(k) as Record<string, unknown>;
    return Object.fromEntries(Object.keys(p).map((x) => [x, cur[x] ?? null]));
  };
  const setRule = (k: DiscordEventKey, p: Partial<DiscordEventRule>, msg: string) => patch({ rules: { [k]: p } }, { rules: { [k]: prevOf(k, p) } }, msg);

  /** เลือกห้อง: ยังไม่เคยตั้งห้อง = เปิดให้เลย · ติ๊ก "ใช้กับรายการอื่น" = ตั้งรายการที่ยังว่างพร้อมกัน (ย้อนได้ทั้งชุด) */
  const pickRoom = (c: Channel) => {
    if (!key) return;
    const firstTime = !rowOf(key).channel_id;
    const list = [key, ...(alsoOthers ? others.filter((o) => o.key !== key).map((o) => o.key) : [])];
    const rules: Record<string, unknown> = {}, prev: Record<string, unknown> = {};
    for (const k of list) {
      const p: Partial<DiscordEventRule> = { channel_id: c.id, channel_name: c.name, ...(k !== key || firstTime ? { enabled: true } : {}) };
      rules[k] = p; prev[k] = prevOf(k, p);
    }
    const n = list.length - 1;
    void patch({ rules }, { rules: prev }, n > 0
      ? t(`${target.label} + อีก ${n} รายการ → #${c.name} (เปิดแจ้งแล้ว)`, `${target.label} + ${n} more → #${c.name} (turned on)`)
      : t(`${target.label} → #${c.name}${firstTime ? " (เปิดแจ้งแล้ว)" : ""}`, `${target.label} → #${c.name}${firstTime ? " (turned on)" : ""}`));
  };
  const test = async (k: DiscordEventKey, template?: string | null, card?: DiscordCardSpec | null) => {
    const r = rowOf(k);
    if (!r.channel_id) { toast.warning(t("เลือกห้องก่อน", "Pick a channel first")); return; }
    setBusy(`test:${k}`);
    try {
      await apiFetch("/api/admin/discord/events", { method: "POST", headers: JSON_HDR, body: JSON.stringify({ action: "test", key: k, template, ...(card !== undefined ? { card } : {}) }) }).then(jsonOf);
      toast.success(t(`ส่งตัวอย่างเข้า #${r.channel_name ?? "ห้อง"} แล้ว — เปิด Discord ดูได้เลย`, `Test sent to #${r.channel_name ?? "channel"} — check Discord`));
    } catch (e) { toast.error(e instanceof Error ? t(e.message, "Couldn't send") : t("ส่งไม่สำเร็จ", "Couldn't send")); } finally { setBusy(null); }
  };

  /** 09:00 งานพร้อม: ที่เก็บของตัวเอง (PATCH task-ready-alert) */
  const saveReady = async (p: Partial<Ready>, msg: string, undo = true) => {
    if (!ready) return;
    const before = ready, next = { ...ready, ...p };
    setBusy("save");
    try {
      await apiFetch("/api/admin/discord/task-ready-alert", { method: "PATCH", headers: JSON_HDR, body: JSON.stringify(next) }).then(jsonOf);
      setReady(next); onChanged();
      if (undo) toast.undo(msg, () => { void saveReady(before, t("ย้อนกลับแล้ว", "Undone"), false); }); else toast.success(msg);
    } catch (e) { toast.error(e instanceof Error ? t(e.message, "Couldn't save") : t("บันทึกไม่สำเร็จ", "Couldn't save")); } finally { setBusy(null); }
  };

  const roomCls = (empty: boolean) => `w-full text-sm rounded-lg px-2 py-1.5 border ${empty ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`;
  const head = (
    <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[12.5px] text-slate-600">
      <Icon value={target.ch.ch === "bell" ? "i:bell" : "i:brand-discord"} size={13} />
      <span className="min-w-0 flex-1 truncate">{t("ส่งถึง", "Goes to")}: {t(target.ch.to, target.ch.to_en)}{target.ch.note && <span className="text-slate-400"> · {t(target.ch.note, target.ch.note_en ?? target.ch.note)}</span>}</span>
    </div>
  );
  const onRow = (on: boolean, disabled: boolean, onChange: (v: boolean) => void, hint?: string | null) => (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-slate-800">{t("เปิดแจ้งเตือนนี้", "Turn this alert on")}</span>
        <ToggleSwitch on={on} onChange={onChange} disabled={disabled} title={t("เปิดแจ้งเตือนนี้", "Turn this alert on")} />
      </div>
      {hint && <div className="mt-0.5 text-[11.5px] text-amber-700">{hint}</div>}
    </div>
  );
  const viewOnly = !can && <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-800">{t("ดูได้อย่างเดียว — แอดมินเป็นคนตั้งค่า", "View only — an admin sets this up")}</div>;

  let body: React.ReactNode;
  if (sw.kind === "bell") {
    body = (
      <div className="space-y-3">
        {head}{viewOnly}
        {onRow(!!bellOn, !can || !onBellFlip, (v) => onBellFlip?.(v))}
        <div className="text-[12px] text-slate-500">{t("แจ้งในระบบ (กระดิ่ง) ส่งถึงคนที่เกี่ยวข้องเอง ไม่ต้องเลือกห้อง", "In-app (bell) alerts go to the people involved — no channel to pick")}</div>
      </div>
    );
  } else if (err) {
    body = <div className="text-[13px] text-slate-600">{t("โหลดค่าตั้งไม่สำเร็จ", "Couldn't load the settings")} · <button type="button" className="text-violet-700 hover:underline" onClick={() => void load()}>{t("ลองใหม่", "Try again")}</button></div>;
  } else if (!channels || (sw.kind === "discord" ? !ev : !ready)) {
    body = <div className="text-[13px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;
  } else if (sw.kind === "ready" && ready) {
    body = (
      <div className="space-y-3">
        {head}{viewOnly}
        {onRow(ready.enabled, !can || busy === "save" || !ready.channel_id, (v) => void saveReady({ enabled: v }, v ? t("เปิดแจ้ง 09:00 แล้ว", "Turned on") : t("ปิดแจ้ง 09:00 แล้ว", "Turned off")),
          !ready.channel_id ? t("เลือกห้องก่อน แล้วระบบจะเปิดให้เอง", "Pick a channel first — it turns on by itself") : null)}
        <div>
          <div className="mb-1 text-[12px] text-slate-500">{t("ส่งเข้าห้อง", "Send to channel")}</div>
          <RoomSelect channels={channels} value={ready} disabled={!can || busy === "save"} className={roomCls(!ready.channel_id)}
            onPick={(c) => void saveReady({ channel_id: c.id, channel_name: c.name, enabled: ready.channel_id ? ready.enabled : true }, t(`09:00 งานพร้อม → #${c.name}`, `09:00 ready → #${c.name}`))} />
        </div>
      </div>
    );
  } else if (key && def) {
    const r = rowOf(key), empty = !r.channel_id;
    const rest = others.filter((o) => o.key !== key);
    body = (
      <div className="space-y-3">
        {head}{viewOnly}
        {onRow(!!r.enabled, !can || busy === "save" || empty, (v) => void setRule(key, { enabled: v }, v ? t(`เปิดแจ้ง ${target.label}`, `Turned on ${target.label}`) : t(`ปิดแจ้ง ${target.label}`, `Turned off ${target.label}`)),
          empty ? t("เลือกห้องก่อน แล้วระบบจะเปิดให้เอง", "Pick a channel first — it turns on by itself") : null)}
        <div>
          <div className="mb-1 text-[12px] text-slate-500">{t("ส่งเข้าห้อง", "Send to channel")}</div>
          <RoomSelect channels={channels} value={r} disabled={!can || busy === "save"} className={roomCls(empty)} onPick={pickRoom} />
          {can && rest.length > 0 && (
            <label className="mt-1.5 flex items-start gap-1.5 text-[12px] text-slate-600">
              <input type="checkbox" className="mt-0.5" checked={alsoOthers} onChange={(e) => setAlsoOthers(e.target.checked)} />
              <span>{t(`ใช้ห้องที่เลือกกับอีก ${rest.length} รายการที่ยังไม่ตั้งห้องด้วย`, `Also use it for ${rest.length} more without a channel`)}<span className="text-slate-400"> · {rest.map((o) => o.label).join(" · ")}</span></span>
            </label>
          )}
          {channels.length === 0 && <div className="mt-1 text-[11.5px] text-amber-700">{t("บอทยังไม่เห็นห้องไหน — เชิญบอทเข้าเซิร์ฟเวอร์ที่หน้า Discord ก่อน", "The bot sees no channels yet — invite it from the Discord page first")}</div>}
        </div>
        {can && <RuleEditor def={def} rule={r} channels={channels} busy={busy} hideClose onDirty={setDirty} onTest={(k, tpl, cd) => void test(k, tpl, cd)}
          onSave={(k, p, msg) => setRule(k, p, msg)} onClose={onClose} />}
      </div>
    );
  } else {
    body = <div className="text-[13px] text-slate-500">{t("รายการนี้ตั้งค่าที่หน้าเดิม", "This one is set on its own page")}</div>;
  }

  return (
    <ERPModal open onClose={onClose} hasUnsavedChanges={dirty} size="lg" title={`${target.label} · ${target.ch.ch === "bell" ? t("ในระบบ", "In-app") : "Discord"}`}>
      <div className="space-y-3">{body}</div>
    </ERPModal>
  );
}
