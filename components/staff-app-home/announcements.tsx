"use client";

/**
 * ประกาศจากหัวหน้า (แอปพนักงาน รอบ 3) — โชว์บนหน้าแรกแอป + แท็บ "ประกาศ" ในตัวช่วยสร้าง (manage)
 * ข้อมูล: /api/staff-apps/announcements · กฎ lib/staff-app-extras · เขียนได้ด้วยสิทธิ์ staff_apps.announce
 * แก้ได้ทุกช่อง · ลบ = เก็บไว้ก่อน + ปุ่มย้อนกลับ · ตั้งวันเริ่ม/วันหมดอายุได้ (หมดอายุแล้วหายเอง)
 * ป้ายเลื่อน (2026-12-01): ของกลาง TickerBanner · ค่าของแอปต่อระดับ + เปลี่ยนเฉพาะประกาศได้ · แตะป้าย = อ่านเต็ม
 * รอบ 4 (2026-12-17): แบบประกาศ แถบ / ป๊อปอัปกดรับทราบ / ป๊อปเตือน / การ์ดมุมจอ (ป๊อปจริง = announcement-popups.tsx)
 *   ปุ่ม "แสดงกี่วัน" · เด้งซ้ำ · แอนิเมชันป๊อป · วนซ้ำรายสัปดาห์/รายเดือน · รูปแนบ (ImageInput) · ใครเห็น (AudienceFields)
 *   ใครรับทราบแล้ว / ยังไม่ + ส่งกระดิ่งเตือน (ยืนยันก่อนส่ง — ส่งแล้วดึงกลับไม่ได้)
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { ImageInput } from "@/components/image-input";
import { AudienceFields } from "@/components/audience-fields";
import { AnnouncementCard, AnnouncementCss } from "./announcement-popups";
import type { MenuAudience } from "@/lib/menu-audience";
import { ERPDateTime24 } from "@/components/form";
import { Icon } from "@/components/icon";
import { TickerBanner } from "@/components/ticker-banner";
import {
  ANNOUNCE_DISPLAYS, ANNOUNCE_DISPLAY_LABEL, ANNOUNCE_REPEATS, ANNOUNCE_REPEAT_LABEL, POP_ANIMS, POP_ANIM_LABEL, QUICK_DAYS,
  announcementActive, expiryForDays, quickDaysOf,
  type AckPerson, type Announcement, type AnnounceDisplay, type AnnounceRecur, type AnnounceRepeat, type PopAnim,
} from "@/lib/staff-app-extras";
import {
  DEFAULT_ANNOUNCE, SPEED_MAX, SPEED_MIN, TICKER_ANIMS, TICKER_ANIM_LABEL, resolveTicker, tickerLine, tickerSegments,
  type AnnounceDefaults, type AnnounceStyle, type TickerColor, type TickerLevel, type TickerSize,
} from "@/lib/announce-ticker";

type Form = {
  id?: string; title: string; body: string; level: Announcement["level"]; starts_at: string; expires_at: string; pinned: boolean; style: AnnounceStyle;
  display: AnnounceDisplay; repeat: AnnounceRepeat; pop_anim: PopAnim; audience: MenuAudience | null; image_key: string | null; recur: AnnounceRecur | null;
};
const EMPTY: Form = { title: "", body: "", level: "info", starts_at: "", expires_at: "", pinned: false, style: { bold: true }, display: "bar", repeat: "once", pop_anim: "bounce", audience: null, image_key: null, recur: null };
const DISPLAY_ICON: Record<AnnounceDisplay, string> = { bar: "i:speakerphone", ack: "i:circle-check", popup: "i:bell", toast: "i:message-circle" };
const DOW: [string, string][] = [["อา", "Su"], ["จ", "Mo"], ["อ", "Tu"], ["พ", "We"], ["พฤ", "Th"], ["ศ", "Fr"], ["ส", "Sa"]];

/** ISO → ค่าของช่องวันเวลา (YYYY-MM-DDTHH:mm เวลาเครื่อง) */
const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const toIso = (local: string) => (local && local.length >= 16 ? new Date(local).toISOString() : null);

async function send(method: string, url: string, body?: unknown) {
  const r = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

const LEVELS: TickerLevel[] = ["info", "warn", "urgent"];
const SIZES: [TickerSize, string, string][] = [["sm", "เล็ก", "S"], ["md", "กลาง", "M"], ["lg", "ใหญ่", "L"], ["xl", "ใหญ่มาก", "XL"]];
const COLORS: [TickerColor | "", string, string, string][] = [
  ["", "ตามระดับ", "Auto", "bg-white"], ["red", "แดง", "Red", "bg-red-600"], ["blue", "น้ำเงิน", "Blue", "bg-blue-600"],
  ["green", "เขียว", "Green", "bg-green-600"], ["purple", "ม่วง", "Purple", "bg-violet-700"], ["black", "ดำ", "Black", "bg-slate-900"],
];
const chip = (on: boolean) => `h-8 rounded-lg border px-2.5 text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

export function AppAnnouncements({ appKey, manage = false }: { appKey: string; manage?: boolean }) {
  const t = useT();
  const toast = useToast();
  const [list, setList] = useState<Announcement[] | null>(null);
  const [defaults, setDefaults] = useState<AnnounceDefaults>(DEFAULT_ANNOUNCE);
  const [canWrite, setCanWrite] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [reading, setReading] = useState<Announcement | null>(null);
  const [defForm, setDefForm] = useState<AnnounceDefaults | null>(null);
  const [busy, setBusy] = useState(false);
  const [rev, setRev] = useState(0);
  const [ackCounts, setAckCounts] = useState<Record<string, { done: number; expected: number }>>({});
  const [ackFor, setAckFor] = useState<Announcement | null>(null);
  const [preview, setPreview] = useState(0);
  const reload = useCallback(() => setRev((n) => n + 1), []);
  const levelName = (l: TickerLevel) => (l === "info" ? t("ทั่วไป", "Info") : l === "warn" ? t("สำคัญ", "Important") : t("ด่วน", "Urgent"));
  const animName = (a: (typeof TICKER_ANIMS)[number]) => t(TICKER_ANIM_LABEL[a][0], TICKER_ANIM_LABEL[a][1]);

  useEffect(() => {
    let alive = true;
    apiFetch(`/api/staff-apps/announcements?app=${encodeURIComponent(appKey)}${manage ? "&manage=1" : ""}`).then((r) => r.json()).then((j) => {
      if (!alive) return;
      setList((j.data ?? []) as Announcement[]); setCanWrite(!!j.canWrite); setAckCounts((j.ackCounts ?? {}) as Record<string, { done: number; expected: number }>);
      if (j.defaults) setDefaults(j.defaults as AnnounceDefaults);
    }).catch(() => { if (alive) setList([]); });
    return () => { alive = false; };
  }, [appKey, manage, rev]);

  const save = async () => {
    if (!form) return;
    setBusy(true);
    try {
      const payload = {
        title: form.title, body: form.body, level: form.level, starts_at: toIso(form.starts_at), expires_at: toIso(form.expires_at), pinned: form.pinned, style: form.style,
        display: form.display, repeat: form.repeat, pop_anim: form.pop_anim, audience: form.audience, image_key: form.image_key, recur: form.recur,
      };
      if (form.id) {
        const before = list?.find((x) => x.id === form.id);
        await send("PATCH", "/api/staff-apps/announcements", { id: form.id, ...payload });
        if (before) toast.undo(t("แก้ประกาศแล้ว", "Announcement updated"), async () => { await send("PATCH", "/api/staff-apps/announcements", { id: before.id, ...payloadOf(before) }); reload(); }, { label: t("ย้อนกลับ", "Undo") });
        else toast.success(t("แก้ประกาศแล้ว", "Announcement updated"));
      } else {
        await send("POST", "/api/staff-apps/announcements", { app_key: appKey, ...payload });
        toast.success(t("ลงประกาศแล้ว", "Announcement posted"));
      }
      setForm(null); reload();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };
  const remove = async (a: Announcement) => {
    try {
      await send("DELETE", `/api/staff-apps/announcements?id=${encodeURIComponent(a.id)}`);
      setReading(null); reload();
      toast.undo(t(`ลบประกาศ “${a.title}” แล้ว`, `Deleted “${a.title}”`), async () => { await send("POST", "/api/staff-apps/announcements", { action: "restore", id: a.id }); reload(); });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Couldn't delete")); }
  };
  const saveDefaults = async () => {
    if (!defForm) return;
    const prev = defaults;
    setBusy(true);
    try {
      const putDefaults = async (d: AnnounceDefaults) => { const j = await send("PATCH", "/api/staff-apps/announcements", { action: "defaults", app_key: appKey, defaults: d }); setDefaults(j.data as AnnounceDefaults); };
      await putDefaults(defForm);
      setDefForm(null);
      toast.undo(t("ตั้งค่าป้ายของแอปแล้ว", "Banner settings saved"), async () => { await putDefaults(prev); }, { label: t("ย้อนกลับ", "Undo") });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };
  const editOf = (a: Announcement): Form => ({
    id: a.id, title: a.title, body: a.body ?? "", level: a.level, starts_at: toLocal(a.starts_at), expires_at: toLocal(a.expires_at), pinned: a.pinned, style: a.style ?? {},
    display: a.display ?? "bar", repeat: a.repeat ?? "once", pop_anim: a.pop_anim ?? "bounce", audience: a.audience ?? null, image_key: a.image_key ?? null, recur: a.recur ?? null,
  });
  const displayName = (d: AnnounceDisplay) => t(ANNOUNCE_DISPLAY_LABEL[d][0], ANNOUNCE_DISPLAY_LABEL[d][1]);
  // ประกาศแบบแถบเท่านั้นที่โชว์เป็นป้ายบนหน้าแรก · แบบป๊อป/การ์ด เด้งเอง (announcement-popups) — คนเขียนประกาศยังเห็นในรายการเพื่อแก้/ลบ
  const shownList = !list ? [] : manage || canWrite ? list : list.filter((a) => (a.display ?? "bar") === "bar");

  if (!list) return manage ? <div className="h-16 animate-pulse rounded-xl bg-slate-100" /> : null;
  if (!shownList.length && !canWrite) return manage ? <p className="py-8 text-center text-sm text-slate-500">{t("ยังไม่มีประกาศ", "No announcements")}</p> : null;

  /** ป้ายของประกาศ 1 อัน (ใช้ทั้งหน้าแรกและตัวอย่างในฟอร์ม) */
  const banner = (a: { title: string; body: string | null; level: TickerLevel; style: AnnounceStyle | null; pinned?: boolean }, d: AnnounceDefaults, extra?: Partial<Parameters<typeof TickerBanner>[0]>) => {
    const s = a.style ?? {};
    const r = resolveTicker(a.level, s, d);
    return (
      <TickerBanner level={a.level} label={levelName(a.level)} line={tickerLine(a.title || t("หัวข้อประกาศ", "Title"), a.body)} segments={tickerSegments(a.title || t("หัวข้อประกาศ", "Title"), a.body)}
        anim={r.anim} speed={r.speed} size={s.size} color={s.color} bold={s.bold} italic={s.italic} underline={s.underline} highlight={s.highlight}
        lead={a.pinned ? <Icon name="pin" /> : undefined} {...extra} />
    );
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="px-0.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><Icon name="speakerphone" /> {t("ประกาศ", "Announcements")}</h2>
        {canWrite && (
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setDefForm({ ...defaults })} aria-label={t("ตั้งค่าป้ายของแอป", "Banner settings")} title={t("ตั้งค่าป้ายของแอป (แอนิเมชันต่อระดับ)", "Banner settings")}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"><Icon name="adjustments" /></button>
            <button type="button" onClick={() => setForm({ ...EMPTY, style: { ...EMPTY.style } })} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">
              <Icon name="plus" /> {t("ลงประกาศ", "Post")}
            </button>
          </div>
        )}
      </div>
      {shownList.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 px-3 py-3 text-center text-xs text-slate-500">{t("ยังไม่มีประกาศ — กด “ลงประกาศ” เพื่อแจ้งทีม", "No announcements yet")}</p>}
      {shownList.map((a) => {
        const live = announcementActive(a);
        const d = a.display ?? "bar";
        const ac = ackCounts[a.id];
        return (
          <div key={a.id}>
            {banner(a, defaults, {
              dim: !live,
              onOpen: () => setReading(a),
              lead: d !== "bar" ? <Icon value={DISPLAY_ICON[d]} /> : a.pinned ? <Icon name="pin" /> : undefined,
              actions: canWrite ? <>
                {d !== "bar" && <span className="self-center whitespace-nowrap rounded bg-white/70 px-1.5 text-[10px]">{displayName(d)}</span>}
                {d === "ack" && manage && <button type="button" onClick={() => setAckFor(a)} className="h-7 whitespace-nowrap rounded-md bg-white/70 px-1.5 text-[11px] hover:bg-white" title={t("ใครรับทราบแล้ว", "Who has read it")}><Icon value="i:users" /> {ac ? `${ac.done}/${ac.expected}` : t("รับทราบ", "Read")}</button>}
                {!live && <span className="self-center rounded bg-white/70 px-1.5 text-[10px]">{a.expires_at && new Date(a.expires_at) <= new Date() ? t("หมดอายุแล้ว", "Expired") : t("ยังไม่ถึงวันแสดง", "Scheduled")}</span>}
                <button type="button" onClick={() => setForm(editOf(a))} aria-label={t("แก้ประกาศ", "Edit")} className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/60"><Icon name="edit" /></button>
                <button type="button" onClick={() => void remove(a)} aria-label={t("ลบประกาศ", "Delete")} className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/60"><Icon name="trash" /></button>
              </> : undefined,
            })}
          </div>
        );
      })}

      {reading && (
        <ERPModal open onClose={() => setReading(null)} title={reading.title} size="sm" defaultExpanded={false}
          footer={<div className="flex justify-end gap-2">
            {canWrite && <>
              {reading.display === "ack" && <button type="button" onClick={() => { setAckFor(reading); setReading(null); }} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:users" /> {t("ใครรับทราบแล้ว", "Who has read it")}</button>}
              <button type="button" onClick={() => void remove(reading)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-rose-600 hover:bg-rose-50"><Icon name="trash" /> {t("ลบ", "Delete")}</button>
              <button type="button" onClick={() => { setForm(editOf(reading)); setReading(null); }} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="edit" /> {t("แก้", "Edit")}</button>
            </>}
            <button type="button" onClick={() => setReading(null)} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">{t("ปิด", "Close")}</button>
          </div>}>
          <div className="space-y-2 text-sm">
            <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${reading.level === "urgent" ? "bg-rose-100 text-rose-700" : reading.level === "warn" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-700"}`}>{levelName(reading.level)}</span>
            {reading.body ? <p className="whitespace-pre-line text-slate-800">{reading.body}</p> : <p className="text-slate-400">{t("ไม่มีรายละเอียดเพิ่ม", "No details")}</p>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {reading.image_key && <img src={`/api/r2-image?key=${encodeURIComponent(reading.image_key)}&w=800`} alt="" className="max-h-72 w-full rounded-lg object-contain" />}
            <div className="text-xs text-slate-500">
              {reading.created_by_name ?? ""} · {new Date(reading.created_at).toLocaleDateString("th-TH")}
              {reading.expires_at && ` · ${t("ถึง", "until")} ${new Date(reading.expires_at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}`}
            </div>
          </div>
        </ERPModal>
      )}

      {defForm && (
        <ERPModal open onClose={() => setDefForm(null)} title={t("ตั้งค่าป้ายประกาศของแอป", "App banner settings")} size="md" defaultExpanded={false}
          hasUnsavedChanges={JSON.stringify(defForm) !== JSON.stringify(defaults)}
          footer={<div className="flex justify-between gap-2">
            <button type="button" onClick={() => setDefForm({ ...DEFAULT_ANNOUNCE })} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("คืนค่าเริ่มต้น", "Reset")}</button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDefForm(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
              <button type="button" onClick={() => void saveDefaults()} disabled={busy} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
            </div>
          </div>}>
          <div className="space-y-3 text-sm">
            <p className="text-xs text-slate-500">{t("ประกาศระดับเดียวกันจะขยับแบบเดียวกัน · ประกาศไหนอยากต่าง ไปเปลี่ยนในหน้าแก้ประกาศได้", "Announcements of the same level move the same way. Override per announcement in its edit form.")}</p>
            {LEVELS.map((l) => (
              <div key={l} className="space-y-1.5">
                <label className="flex flex-wrap items-center gap-2">
                  <span className="w-16 font-medium text-slate-700">{levelName(l)}</span>
                  <select value={defForm[l]} onChange={(e) => setDefForm({ ...defForm, [l]: e.target.value as AnnounceDefaults["info"] })} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2">
                    {TICKER_ANIMS.map((a) => <option key={a} value={a}>{animName(a)}</option>)}
                  </select>
                </label>
                {banner({ title: t(`ตัวอย่างประกาศ${levelName(l)}`, `Sample ${levelName(l)}`), body: t("บรรทัดที่ 2 ของรายละเอียด", "Second line of details"), level: l, style: { bold: true } }, defForm)}
              </div>
            ))}
            <label className="flex items-center gap-2">
              <span className="w-16 text-slate-700">{t("ความเร็ว", "Speed")}</span>
              <input type="range" min={SPEED_MIN} max={SPEED_MAX} step={1} value={defForm.speed} onChange={(e) => setDefForm({ ...defForm, speed: Number(e.target.value) })} className="flex-1" />
              <span className="w-24 text-right text-xs text-slate-500">{t(`${defForm.speed} วิ/รอบ`, `${defForm.speed}s/loop`)}</span>
            </label>
            <p className="text-[11px] text-slate-400">{t("ตัวเลขน้อย = วิ่งเร็ว · เครื่องที่ตั้ง “ลดการเคลื่อนไหว” จะเห็นป้ายนิ่ง", "Lower = faster. Devices with reduced motion see a static banner.")}</p>
          </div>
        </ERPModal>
      )}

      {form && (
        <ERPModal open onClose={() => setForm(null)} title={form.id ? t("แก้ประกาศ", "Edit announcement") : t("ลงประกาศ", "New announcement")} size="md" defaultExpanded={false}
          hasUnsavedChanges={!!form.title.trim()}
          footer={<div className="flex justify-end gap-2">
            <button type="button" onClick={() => setForm(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => void save()} disabled={busy || !form.title.trim()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
          </div>}>
          <div className="space-y-3 text-sm">
            <label className="block"><span className="mb-1 block text-slate-600">{t("หัวข้อ", "Title")} *</span>
              <input value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus className="h-10 w-full rounded-lg border border-slate-200 px-3 outline-none focus:border-blue-400" />
            </label>
            <label className="block"><span className="mb-1 block text-slate-600">{t("รายละเอียด (แต่ละบรรทัด = 1 ข้อตอนเลื่อนขึ้น)", "Details (one line = one slide)")}</span>
              <textarea value={form.body} maxLength={2000} rows={3} onChange={(e) => setForm({ ...form, body: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 outline-none focus:border-blue-400" />
            </label>
            <div>
              <div className="mb-1 text-slate-600">{t("แบบประกาศ", "Type")}</div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {ANNOUNCE_DISPLAYS.map((d) => (
                  <button key={d} type="button" onClick={() => setForm({ ...form, display: d, repeat: d === "ack" ? "once" : form.display === "ack" || form.display === "bar" ? "day" : form.repeat })}
                    className={`flex h-auto min-h-[40px] items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-xs ${form.display === d ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                    <Icon value={DISPLAY_ICON[d]} /> {displayName(d)}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              {LEVELS.map((l) => (
                <label key={l} className="inline-flex cursor-pointer items-center gap-1.5">
                  <input type="radio" checked={form.level === l} onChange={() => setForm({ ...form, level: l })} /> {levelName(l)}
                </label>
              ))}
              <label className="inline-flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} /> {t("ปักไว้บนสุด", "Pin to top")}</label>
            </div>

            {form.display !== "bar" && (
              <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
                <legend className="px-1 text-xs font-semibold text-slate-500">{form.display === "toast" ? t("การ์ดมุมจอ", "Corner card") : t("ป๊อปอัป", "Pop-up")}</legend>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-20 text-slate-600">{t("เด้งซ้ำ", "Repeat")}</span>
                  {form.display === "ack"
                    ? <span className="text-xs text-slate-500">{t("เด้งทุกครั้งที่เปิดแอป จนกว่าจะกด “รับทราบ”", "Shows every time until “Got it” is tapped")}</span>
                    : ANNOUNCE_REPEATS.map((r) => <button key={r} type="button" onClick={() => setForm({ ...form, repeat: r })} className={chip(form.repeat === r)}>{t(ANNOUNCE_REPEAT_LABEL[r][0], ANNOUNCE_REPEAT_LABEL[r][1])}</button>)}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="w-20 text-slate-600">{t("แอนิเมชัน", "Animation")}</span>
                  {POP_ANIMS.map((an) => <button key={an} type="button" onClick={() => { setForm({ ...form, pop_anim: an }); setPreview((n) => n + 1); }} className={chip(form.pop_anim === an)}>{t(POP_ANIM_LABEL[an][0], POP_ANIM_LABEL[an][1])}</button>)}
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>{t("ตัวอย่าง (ขยับจริง)", "Live preview")}</span>
                  <button type="button" onClick={() => setPreview((n) => n + 1)} className="h-7 rounded-md px-2 text-blue-700 hover:bg-blue-50"><Icon value="i:player-play" /> {t("เล่นอีกครั้ง", "Replay")}</button>
                </div>
                <AnnouncementCss />
                <div className="flex justify-center rounded-lg bg-slate-100 p-3">
                  <div className="w-full max-w-sm" key={`${preview}-${form.pop_anim}-${form.display}`}>
                    <AnnouncementCard compact={form.display === "toast"} a={{ title: form.title || t("หัวข้อประกาศ", "Title"), body: form.body || null, level: form.level, image_key: form.image_key, display: form.display, pop_anim: form.pop_anim }}
                      onAck={() => {}} onClose={() => {}} onSnooze={form.repeat !== "once" && form.display === "popup" ? () => {} : undefined} />
                  </div>
                </div>
              </fieldset>
            )}

            {form.display === "bar" && (
            <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
              <legend className="px-1 text-xs font-semibold text-slate-500">{t("หน้าตาป้าย", "Banner look")}</legend>
              <div className="text-xs text-slate-500">{t("ตัวอย่าง (ขยับจริง)", "Live preview")}</div>
              {banner({ title: form.title, body: form.body, level: form.level, style: form.style, pinned: form.pinned }, defaults)}
              <label className="flex flex-wrap items-center gap-2">
                <span className="w-20 text-slate-600">{t("แอนิเมชัน", "Animation")}</span>
                <select value={form.style.anim ?? ""} onChange={(e) => setForm({ ...form, style: { ...form.style, anim: (e.target.value || undefined) as AnnounceStyle["anim"] } })} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2">
                  <option value="">{t(`ตามค่าของแอป (${animName(defaults[form.level])})`, `App default (${animName(defaults[form.level])})`)}</option>
                  {TICKER_ANIMS.map((a) => <option key={a} value={a}>{animName(a)}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <span className="w-20 text-slate-600">{t("ความเร็ว", "Speed")}</span>
                <input type="range" min={SPEED_MIN} max={SPEED_MAX} step={1} value={form.style.speed ?? defaults.speed} onChange={(e) => setForm({ ...form, style: { ...form.style, speed: Number(e.target.value) } })} className="flex-1" />
                <span className="w-20 text-right text-xs text-slate-500">{form.style.speed ? t(`${form.style.speed} วิ`, `${form.style.speed}s`) : t("ตามแอป", "Default")}</span>
                {form.style.speed && <button type="button" onClick={() => setForm({ ...form, style: { ...form.style, speed: undefined } })} aria-label={t("คืนความเร็วตามแอป", "Reset speed")} className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"><Icon name="x" /></button>}
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-20 text-slate-600">{t("ขนาด", "Size")}</span>
                {SIZES.map(([v, th, en]) => <button key={v} type="button" onClick={() => setForm({ ...form, style: { ...form.style, size: v === "md" ? undefined : v } })} className={chip((form.style.size ?? "md") === v)}>{t(th, en)}</button>)}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-20 text-slate-600">{t("สีตัวอักษร", "Color")}</span>
                {COLORS.map(([v, th, en, dot]) => (
                  <button key={v || "auto"} type="button" onClick={() => setForm({ ...form, style: { ...form.style, color: v || undefined } })} className={`${chip((form.style.color ?? "") === v)} inline-flex items-center gap-1`}>
                    <span className={`h-3 w-3 rounded-full border border-slate-300 ${dot}`} />{t(th, en)}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-20 text-slate-600">{t("รูปแบบ", "Style")}</span>
                {([["bold", "ตัวหนา", "Bold", "font-semibold"], ["italic", "ตัวเอียง", "Italic", "italic"], ["underline", "ขีดเส้นใต้", "Underline", "underline"], ["highlight", "ไฮไลต์", "Highlight", ""]] as const).map(([k, th, en, cls]) => (
                  <button key={k} type="button" onClick={() => setForm({ ...form, style: { ...form.style, [k]: form.style[k] ? undefined : true } })} className={`${chip(!!form.style[k])} ${cls}`}>{t(th, en)}</button>
                ))}
              </div>
            </fieldset>
            )}

            <div>
              <div className="mb-1 text-slate-600">{t("รูปแนบ (ไม่ใส่ก็ได้)", "Image (optional)")}</div>
              <ImageInput value={form.image_key} onChange={(k) => setForm({ ...form, image_key: k })} folder="announcements" />
            </div>

            <div>
              <div className="mb-1 text-slate-600">{t("แสดงกี่วัน", "Show for")}</div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_DAYS.map((n) => (
                  <button key={n} type="button" onClick={() => setForm({ ...form, expires_at: expiryForDays(n, form.starts_at ? new Date(form.starts_at) : new Date()) })}
                    className={chip(quickDaysOf(form.expires_at, form.starts_at ? new Date(form.starts_at) : new Date()) === n)}>{t(`${n} วัน`, n === 1 ? "1 day" : `${n} days`)}</button>
                ))}
                <button type="button" onClick={() => setForm({ ...form, expires_at: "" })} className={chip(!form.expires_at)}>{t("ไม่หมดอายุ", "No end")}</button>
                <span className={`${chip(!!form.expires_at && quickDaysOf(form.expires_at, form.starts_at ? new Date(form.starts_at) : new Date()) === null)} inline-flex items-center`}>{t("กำหนดเอง ↓", "Custom ↓")}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {form.expires_at
                  ? t(`แสดงถึง ${new Date(form.expires_at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })} แล้วหายเอง`, `Shows until ${new Date(form.expires_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}, then hides`)
                  : t("ไม่มีวันหมดอายุ — ลบหรือแก้วันได้ทุกเมื่อ", "No end date — delete or set a date any time")}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div><div className="mb-1 text-slate-600">{t("เริ่มแสดง (ไม่ใส่ = ทันที)", "Show from (blank = now)")}</div><ERPDateTime24 value={form.starts_at} onChange={(v) => setForm({ ...form, starts_at: v })} defaultTime="08:00" /></div>
              <div><div className="mb-1 text-slate-600">{t("หมดอายุ (ไม่ใส่ = ไม่หมด)", "Expires (blank = never)")}</div><ERPDateTime24 value={form.expires_at} onChange={(v) => setForm({ ...form, expires_at: v })} defaultTime="18:00" /></div>
            </div>

            <div>
              <div className="mb-1 text-slate-600">{t("วนซ้ำ", "Recurring")}</div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setForm({ ...form, recur: null })} className={chip(!form.recur)}>{t("ทุกวันในช่วงที่แสดง", "Every day in range")}</button>
                <button type="button" onClick={() => setForm({ ...form, recur: { dow: [1] } })} className={chip(!!form.recur?.dow)}>{t("บางวันในสัปดาห์", "Some weekdays")}</button>
                <button type="button" onClick={() => setForm({ ...form, recur: { dom: [1] } })} className={chip(!!form.recur?.dom)}>{t("บางวันที่ของเดือน", "Some dates of month")}</button>
              </div>
              {form.recur?.dow && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {DOW.map(([th, en], i) => {
                    const on = form.recur?.dow?.includes(i);
                    const nextDow = on ? (form.recur?.dow ?? []).filter((x) => x !== i) : [...(form.recur?.dow ?? []), i];
                    return <button key={i} type="button" onClick={() => setForm({ ...form, recur: nextDow.length ? { dow: nextDow.sort() } : null })} className={`${chip(!!on)} w-10 px-0`}>{t(th, en)}</button>;
                  })}
                </div>
              )}
              {form.recur?.dom && (
                <div className="mt-2 grid grid-cols-7 gap-1 sm:grid-cols-[repeat(16,minmax(0,1fr))]">
                  {Array.from({ length: 31 }, (_, k) => k + 1).map((n) => {
                    const on = form.recur?.dom?.includes(n);
                    const nextDom = on ? (form.recur?.dom ?? []).filter((x) => x !== n) : [...(form.recur?.dom ?? []), n];
                    return <button key={n} type="button" onClick={() => setForm({ ...form, recur: nextDom.length ? { dom: nextDom.sort((a, b) => a - b) } : null })} className={`${chip(!!on)} px-0`}>{n}</button>;
                  })}
                </div>
              )}
              {form.recur && <p className="mt-1 text-xs text-slate-500">{t("ประกาศโชว์เฉพาะวันที่เลือก (ตามเวลาไทย) ภายในช่วงวันเริ่ม–หมดอายุ", "Shows only on picked days (Thai time) within the start–end range")}</p>}
            </div>

            <details className="rounded-xl border border-slate-200 p-3" open={!!form.audience}>
              <summary className="cursor-pointer text-xs font-semibold text-slate-500">{t("ใครเห็นประกาศนี้", "Who sees this")} · <span className="font-normal">{form.audience ? t("เฉพาะบางคน", "Some people") : t("ทุกคนที่เห็นแอป", "Everyone in this app")}</span></summary>
              <div className="mt-2"><AudienceFields value={form.audience} onChange={(a) => setForm({ ...form, audience: a })} adminNote={t("แอดมินเห็นทุกประกาศ", "Admins see all")} /></div>
            </details>
          </div>
        </ERPModal>
      )}

      {ackFor && <AckListModal appKey={appKey} a={ackFor} onClose={() => { setAckFor(null); reload(); }} />}
    </section>
  );
}

/** สร้าง payload จากประกาศเดิม (ไว้ย้อนกลับหลังแก้) */
function payloadOf(a: Announcement) {
  return {
    title: a.title, body: a.body, level: a.level, starts_at: a.starts_at, expires_at: a.expires_at, pinned: a.pinned, style: a.style ?? {},
    display: a.display ?? "bar", repeat: a.repeat ?? "once", pop_anim: a.pop_anim ?? "bounce", audience: a.audience ?? null, image_key: a.image_key ?? null, recur: a.recur ?? null,
  };
}

/** ใครรับทราบแล้ว / ยังไม่รับทราบ + ส่งกระดิ่งเตือน */
function AckListModal({ appKey, a, onClose }: { appKey: string; a: Announcement; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [data, setData] = useState<{ done: AckPerson[]; pending: AckPerson[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"pending" | "done">("pending");
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    apiFetch(`/api/staff-apps/announcements?app=${encodeURIComponent(appKey)}&acks=${encodeURIComponent(a.id)}`).then((r) => r.json()).then((j) => {
      if (j.error) throw new Error(j.error);
      setData(j.data);
    }).catch((e) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Couldn't load")));
  }, [appKey, a.id, t]);
  const remind = async () => {
    setBusy(true);
    try {
      const j = await send("POST", "/api/staff-apps/announcements", { action: "remind", id: a.id });
      toast.success(t(`ส่งกระดิ่งเตือนแล้ว ${j.sent ?? 0} คน`, `Reminder sent to ${j.sent ?? 0} people`));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งไม่สำเร็จ", "Couldn't send")); }
    finally { setBusy(false); setAsk(false); }
  };
  const rows = data ? data[tab] : [];
  return (
    <ERPModal open onClose={onClose} title={t(`ใครรับทราบ: ${a.title}`, `Read by: ${a.title}`)} size="md" defaultExpanded={false}
      footer={<div className="flex justify-between gap-2">
        <button type="button" disabled={!data?.pending.length || busy} onClick={() => setAsk(true)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:bell" /> {t("เตือนคนที่ยังไม่รับทราบ", "Remind who hasn't read")}</button>
        <button type="button" onClick={onClose} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">{t("ปิด", "Close")}</button>
      </div>}>
      {err && <p className="text-sm text-rose-600">{err}</p>}
      {!data && !err && <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />)}</div>}
      {data && (
        <div className="space-y-3 text-sm">
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setTab("pending")} className={chip(tab === "pending")}>{t("ยังไม่รับทราบ", "Not yet")} ({data.pending.length})</button>
            <button type="button" onClick={() => setTab("done")} className={chip(tab === "done")}>{t("รับทราบแล้ว", "Read")} ({data.done.length})</button>
          </div>
          {rows.length === 0 ? (
            <p className="py-6 text-center text-slate-500">{tab === "pending" ? t("ทุกคนรับทราบแล้ว", "Everyone has read it") : t("ยังไม่มีใครกดรับทราบ", "Nobody has tapped Got it yet")}</p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {rows.map((p) => (
                <div key={p.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-slate-800">{p.name || p.id.slice(0, 8)}</span>
                  {p.role && <span className="text-xs text-slate-400">{p.role}</span>}
                  {p.acked_at && <span className="text-xs text-emerald-700">{new Date(p.acked_at).toLocaleString("th-TH", { dateStyle: "short", timeStyle: "short" })}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={() => void remind()} loading={busy}
        title={t("ส่งกระดิ่งเตือน?", "Send reminder?")} confirmText={t("ส่งเตือน", "Send")}
        message={t(`ส่งแจ้งเตือนเข้ากระดิ่งของ ${data?.pending.length ?? 0} คนที่ยังไม่รับทราบ · ส่งแล้วดึงกลับไม่ได้`, `Sends a bell notification to ${data?.pending.length ?? 0} people who haven't read it. This can't be undone.`)} />
    </ERPModal>
  );
}
