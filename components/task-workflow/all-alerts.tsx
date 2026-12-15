"use client";

/**
 * 🔔 แจ้งเตือนทุกระบบ — โหมด "ทุกระบบ" ในแท็บแจ้งเตือน หน้า /tasks/workflow (เจ้าของเลือก 2026-12-15 แบบ A + ข้อ 1-8)
 *   อ่านจากทะเบียนแจ้งเตือนกลางตัวเดิม (lib/flow-map-notify = แท็บแจ้งเตือน /master/flow-map) — เพิ่มเรื่องในทะเบียน = โผล่ที่นี่เอง
 *   1 เรื่อง = 1 แถว: ชื่อ · ช่องทาง+ถึงใคร (สีตามสถานะจริง) · สวิตช์ · ดินสอ (ป๊อปแก้คนรับ/หมายเหตุเดิม) · ทดสอบ LINE · ตั้งกลุ่ม LINE ในแถว
 *   ค้นหา + กรองช่องทาง + กรอง "ยังไม่ตั้งค่า" (เรื่องที่เงียบเพราะยังไม่ตั้งกลุ่ม/บอท) · จัดกลุ่มตามฝ่าย พับได้
 *   ท้ายรายการ = Discord ทุกเหตุการณ์ (ทะเบียน lib/builtin-alerts flow "discord")
 *   ไม่มีที่เก็บใหม่: เปิด/ปิด = useNotifyTopicActions (ที่เก็บเดิม + ปุ่มย้อนกลับ) · แก้ได้เฉพาะ admin.users คนอื่นดูอย่างเดียว
 */
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ERPModal } from "@/components/modal";
import { useAuth } from "@/components/auth";
import { useFlowNotify } from "@/components/flow-map/notify";
import { NotifyEditModal } from "@/components/flow-map/notify-edit";
import { useNotifyTopicActions } from "@/components/flow-map/topic-actions";
import { LINE_SLOTS } from "@/lib/line-registry";
import {
  NOTIFY_AREAS, NOTIFY_AREA_EN, NOTIFY_AREA_ORDER, NOTIFY_BELL_LOCKED, NOTIFY_LABEL_EN, NOTIFY_STATES,
  notifyAllTopics, notifyChannelOf, notifyTestGroup, notifyTopicCells, notifyTopicState, notifyTopicSwitch,
  type NotifyArea, type NotifyChannel, type NotifyTarget, type NotifyTopic,
} from "@/lib/flow-map-notify";
import { BuiltinAlerts } from "./builtin-alerts";

const LineSlotSetup = dynamic(() => import("@/components/line-console").then((m) => m.LineSlotSetup), { ssr: false });

type Chan = "all" | NotifyChannel | "discord";
const CH: { k: Exclude<Chan, "all">; th: string; en: string; icon: string; cls: string }[] = [
  { k: "line", th: "LINE", en: "LINE", icon: "i:message-circle", cls: "bg-green-50 text-green-800 border-green-200" },
  { k: "erp", th: "ในระบบ", en: "In-app", icon: "i:bell", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  { k: "discord", th: "Discord", en: "Discord", icon: "i:brand-discord", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" },
  { k: "email", th: "อีเมล", en: "Email", icon: "i:mail", cls: "bg-sky-50 text-sky-800 border-sky-200" },
];
const kindOf = (s: NotifyTarget): Exclude<Chan, "all"> => (s.kind === "discord" ? "discord" : notifyChannelOf(s) === "other" ? "erp" : notifyChannelOf(s) as Exclude<Chan, "all">);
const lookOf = (k: Exclude<Chan, "all">) => CH.find((c) => c.k === k)!;
/** ทำไมเรื่องนี้ไม่มีสวิตช์ (ข้อ 8): ล็อกเพื่อความปลอดภัย/ปุ่มเฉพาะ · ส่งลูกค้าตั้งที่ข้อมูลร้าน · คนกดส่งเอง · อื่น ๆ */
const lockWhy = (x: NotifyTopic): { th: string; en: string; tip: string; tip_en: string; icon: string } =>
  NOTIFY_BELL_LOCKED.has(x.id) || x.id === "customer_otp"
    ? { th: "ล็อกไว้", en: "Locked", tip: "ปิดไม่ได้โดยตั้งใจ — ความปลอดภัย หรือเป็นปุ่มที่คนกดเพื่อแจ้งคนอื่นโดยเฉพาะ", tip_en: "Locked on purpose (security, or a button made to notify someone)", icon: "i:lock" }
    : x.send.every((s) => s.kind === "oa" || (s.kind === "email" && !s.manual))
      ? { th: "ตั้งที่ร้าน", en: "Per shop", tip: "แจ้งลูกค้า — เปิด/ปิดที่ข้อมูลร้าน (สวิตช์ LINE OA / ส่งอีเมลแจ้งลูกค้า)", tip_en: "Customer messages are switched in each shop's settings", icon: "i:building-store" }
      : x.send.every((s) => ("manual" in s && !!s.manual) || s.kind === "oa")
        ? { th: "กดส่งเอง", en: "Manual", tip: "ส่งเฉพาะตอนพนักงานกดปุ่มส่ง จึงไม่ต้องมีสวิตช์", tip_en: "Only sent when someone presses send", icon: "i:hand-click" }
        : { th: "ปิดไม่ได้", en: "Always on", tip: "เรื่องนี้ส่งทุกครั้ง ยังไม่มีสวิตช์เปิด/ปิด", tip_en: "Always sent — no on/off switch yet", icon: "i:lock" };

export function AllSystemAlerts() {
  const t = useT();
  const { can } = useAuth();
  const canAdmin = can("admin.users");
  const api = useFlowNotify();
  const { live } = api;
  const act = useNotifyTopicActions(api);
  const [q, setQ] = useState("");
  const [ch, setCh] = useState<Chan>("all");
  const [silentOnly, setSilentOnly] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [slotPop, setSlotPop] = useState<string | null>(null);

  const label = (x: NotifyTopic) => t(x.label, NOTIFY_LABEL_EN[x.id] ?? x.label);
  const all = useMemo(() => notifyAllTopics(live), [live]);
  const silentIds = useMemo(() => new Set(live ? all.filter((x) => notifyTopicState(x, live).silent > 0).map((x) => x.id) : []), [all, live]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all.filter((x) => (!s || `${x.label} ${NOTIFY_LABEL_EN[x.id] ?? ""} ${x.when}`.toLowerCase().includes(s))
      && (ch === "all" || x.send.some((y) => kindOf(y) === ch))
      && (!silentOnly || silentIds.has(x.id)));
  }, [all, q, ch, silentOnly, silentIds]);
  const filtering = !!q.trim() || ch !== "all" || silentOnly;
  const showDiscord = (ch === "all" || ch === "discord") && !silentOnly && !q.trim();

  if (api.err) return <div className="text-[12px] text-slate-500">{t("โหลดแจ้งเตือนทุกระบบไม่สำเร็จ (อาจยังไม่มีสิทธิ์ดู)", "Couldn't load all alerts (you may not have access)")} · <button type="button" onClick={() => void api.reload()} className="text-violet-700 hover:underline">{t("ลองใหม่", "Try again")}</button></div>;
  if (!live) return <div className="text-[12px] text-slate-400">{t("กำลังตรวจแจ้งเตือนทุกระบบ…", "Checking every system…")}</div>;

  const pill = (on: boolean) => `inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[11px] ${on ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  return (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหาแจ้งเตือน เช่น ขอซื้อ", "Search alerts, e.g. purchase")}
        className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-[12px] outline-none focus:border-violet-300" />
      <div className="flex flex-wrap gap-1">
        <button type="button" onClick={() => setCh("all")} className={pill(ch === "all")}>{t("ทุกช่องทาง", "All channels")}</button>
        {CH.map((c) => <button key={c.k} type="button" onClick={() => setCh(c.k)} className={pill(ch === c.k)}><Icon value={c.icon} size={11} />{t(c.th, c.en)}</button>)}
        <button type="button" onClick={() => setSilentOnly((v) => !v)} className={`${pill(silentOnly)} ${silentIds.size && !silentOnly ? "text-amber-700" : ""}`}>
          <Icon value="i:alert-triangle" size={11} />{t(`ยังไม่ตั้งค่า ${silentIds.size}`, `Not set up ${silentIds.size}`)}
        </button>
      </div>

      {NOTIFY_AREA_ORDER.map((area: NotifyArea) => {
        const rows = list.filter((x) => x.area === area);
        if (!rows.length) return null;
        return (
          <details key={`${area}:${filtering}`} open={filtering} className="group rounded-xl border border-slate-200 bg-white">
            <summary className="flex cursor-pointer select-none items-center gap-1.5 px-2.5 py-2 text-[12.5px] font-medium text-slate-700">
              <Icon value="i:chevron-right" size={12} className="text-slate-400 transition group-open:rotate-90" />
              {t(NOTIFY_AREAS[area].label, NOTIFY_AREA_EN[area])}<span className="text-[11px] font-normal text-slate-400">· {rows.length}</span>
            </summary>
            <div className="divide-y divide-slate-100 border-t border-slate-100">
              {rows.map((x) => {
                const cells = notifyTopicCells(x, live);
                const sw = notifyTopicSwitch(x, live);
                const testSlot = canAdmin ? notifyTestGroup(x, live) : null;
                const unsetSlot = canAdmin ? x.send.find((s, i) => s.kind === "group" && cells[i].state === "warn" && live.line.token && s.groups[0] !== "main") : undefined;
                const editable = canAdmin;
                return (
                  <div key={x.id} className={`px-2.5 py-2 ${sw.can && !sw.on ? "bg-slate-50/70" : ""}`}>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-[12.5px] font-medium text-slate-800">{label(x)}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {x.send.map((s, i) => {
                            const c = cells[i], k = kindOf(s), look = lookOf(k);
                            const cls = c.state === "ok" ? look.cls : NOTIFY_STATES[c.state].chip;
                            return <span key={i} title={c.fix ? `${c.text} — ${c.fix}` : c.text} className={`inline-flex max-w-full items-center gap-1 rounded-full border px-1.5 h-5 text-[10.5px] ${cls}`}>
                              <Icon value={look.icon} size={10} className="shrink-0" /><span className="truncate">{c.short ?? s.to}{c.state === "warn" ? t(" · ยังไม่ตั้ง", " · not set") : c.state === "off" ? t(" · ปิด", " · off") : ""}</span>
                            </span>;
                          })}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                        {unsetSlot?.kind === "group" && (
                          <button type="button" onClick={() => setSlotPop(unsetSlot.groups[0])} className="inline-flex h-6 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-1.5 text-[10.5px] text-amber-800 hover:bg-amber-100">
                            <Icon value="i:link" size={10} />{t("ตั้งกลุ่ม", "Set group")}
                          </button>
                        )}
                        {testSlot && (
                          <button type="button" disabled={act.busy === `${x.id}:line`} onClick={() => void act.testLine(x, testSlot)} title={t(`ทดสอบส่งเข้า${LINE_SLOTS[testSlot].label}`, `Send a test to ${LINE_SLOTS[testSlot].label}`)}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"><Icon value="i:send" size={12} /></button>
                        )}
                        {editable && (
                          <button type="button" onClick={() => setEditId(x.id)} title={t("แก้คนรับ / หมายเหตุ", "Edit recipients / remark")}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Icon value="i:pencil" size={12} /></button>
                        )}
                        {sw.can
                          ? canAdmin
                            ? <ToggleSwitch size="sm" on={sw.on} disabled={act.busy === x.id} onChange={(v) => void act.toggle(x, v)}
                                title={`${sw.on ? t("ปิด", "Turn off") : t("เปิด", "Turn on")}: ${sw.switched.join(" · ")}${sw.fixed.length ? t(` (${sw.fixed.join(" · ")} ยังไม่มีสวิตช์)`, ` (${sw.fixed.join(", ")} has no switch yet)`) : ""}`} />
                            : <span className={`text-[10.5px] ${sw.on ? "text-emerald-700" : "text-slate-400"}`}>{sw.on ? t("เปิด", "On") : t("ปิด", "Off")}</span>
                          : (() => { const w = lockWhy(x); return <span title={t(w.tip, w.tip_en)} className="inline-flex items-center gap-0.5 text-[10.5px] text-slate-400"><Icon value={w.icon} size={11} />{t(w.th, w.en)}</span>; })()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
      {!list.length && <div className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-[12px] text-slate-400">{t("ไม่พบแจ้งเตือนที่ตรงกับตัวกรอง", "No alerts match the filter")}</div>}

      {showDiscord && (
        <details className="group rounded-xl border border-slate-200 bg-white">
          <summary className="flex cursor-pointer select-none items-center gap-1.5 px-2.5 py-2 text-[12.5px] font-medium text-slate-700">
            <Icon value="i:chevron-right" size={12} className="text-slate-400 transition group-open:rotate-90" />
            <Icon value="i:brand-discord" size={13} className="text-indigo-500" />{t("Discord ทุกเหตุการณ์", "Discord, every event")}
          </summary>
          <div className="border-t border-slate-100 p-2"><BuiltinAlerts flow="discord" compact hideHead /></div>
        </details>
      )}
      <div className="text-[11px] text-slate-400">{t("สวิตช์ตรงนี้ = ที่เดียวกับหน้าแผนผังระบบ / ศูนย์ LINE / หน้า Discord (เปิด/ปิดที่ไหนก็ตรงกัน)", "Same switches as the system map, LINE console and Discord pages")}</div>

      {editId && (
        <NotifyEditModal open topic={all.find((x) => x.id === editId) ?? null} live={live}
          onClose={() => setEditId(null)} onSaved={() => void api.reload()} onOpenLine={() => setEditId(null)} />
      )}
      {slotPop && (
        <ERPModal open onClose={() => setSlotPop(null)} size="md" title={t(`ตั้งกลุ่ม LINE · ${LINE_SLOTS[slotPop as keyof typeof LINE_SLOTS]?.label ?? slotPop}`, "Set LINE group")}>
          <LineSlotSetup slot={slotPop} onSaved={() => void api.reload()} />
        </ERPModal>
      )}
    </div>
  );
}
