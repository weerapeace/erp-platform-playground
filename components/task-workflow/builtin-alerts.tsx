"use client";
/**
 * 🔔 "แจ้งเตือนที่ระบบทำอยู่แล้ว" — แท็บ กฎทั้งหมด ในป๊อป ตั้งค่า Workflow (เจ้าของเลือก 2026-12-14 แบบ A จัดตามเหตุการณ์ + ข้อ 1-5)
 *   แถว = เหตุการณ์ · ในแถว = ช่องทาง (ในระบบ / LINE / Discord) + ส่งถึงใคร + สวิตช์ + ปุ่มแก้ข้อความ (ไปหน้าเดิมที่แก้ได้)
 *   ทะเบียน = lib/builtin-alerts · สถานะ = GET /api/creative-tasks/builtin-alerts
 *   เปิด/ปิด = เรียก API เดิมของที่เก็บนั้น (สวิตช์ตรงกับหน้าเดิมเสมอ · ประวัติลงตามเดิม) · มีปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ
 *   ไม่มีสิทธิ์แก้ที่เก็บไหน = เห็นสถานะอย่างเดียว
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { apiFetch } from "@/lib/api";
import { builtinFor, builtinNeedsSetup, builtinOn, type BuiltinChannel, type BuiltinFlow, type BuiltinState, type BuiltinSwitch } from "@/lib/builtin-alerts";
import { cleanReviewFlow } from "@/lib/task-review-flow";

// ตั้งกลุ่ม LINE ในป๊อป (ตัวเดียวกับหน้า /admin/line) — โหลดเมื่อกดเท่านั้น
// ✏️ ป๊อปตั้งค่าตรงนั้น (Discord ห้อง/ข้อความ · 09:00 งานพร้อม · กระดิ่ง) — โหลดเมื่อกดเท่านั้น
const BuiltinAlertPopup = dynamic(() => import("./builtin-alert-popup").then((m) => m.BuiltinAlertPopup), { ssr: false });
const LineSlotSetup = dynamic(() => import("@/components/line-console").then((m) => m.LineSlotSetup), { ssr: false });
// แก้ข้อความ LINE ครีเอทีฟในป๊อป (ตัวเดียวกับหน้า /tasks/settings แท็บ LINE · ข้อ 4 · 2026-12-15)
const LineSettings = dynamic(() => import("@/app/tasks/line-settings").then((m) => m.LineSettings), { ssr: false });
const LINE_TPL_EDIT = "/tasks/settings?tab=line";

/** สถานะสด + สิทธิ์ของแจ้งเตือนเดิม (GET /api/creative-tasks/builtin-alerts) — ใช้ทั้งรายการและป้ายบนกล่องในผัง */
export function useBuiltinAlertState(enabled = true) {
  const [st, setSt] = useState<BuiltinState | null>(null);
  const [can, setCan] = useState<Can>({ bell: false, line: false, discord: false, review: false });
  const [err, setErr] = useState(false);
  const load = useCallback(async () => {
    setErr(false);
    const j = await apiFetch("/api/creative-tasks/builtin-alerts").then((r) => r.json()).catch(() => null);
    if (!j?.data?.state) { setErr(true); return; }
    setSt(j.data.state as BuiltinState); setCan(j.data.can as Can);
  }, []);
  useEffect(() => { if (enabled) void load(); }, [load, enabled]);
  return { st, can, err, load };
}

type Can = { bell: boolean; line: boolean; discord: boolean; review: boolean };
const CH_LOOK: Record<BuiltinChannel["ch"], { th: string; en: string; cls: string; icon: string }> = {
  bell: { th: "ในระบบ", en: "In-app", cls: "bg-amber-50 text-amber-800 border-amber-200", icon: "i:bell" },
  line: { th: "LINE", en: "LINE", cls: "bg-green-50 text-green-800 border-green-200", icon: "i:message-circle" },
  discord: { th: "Discord", en: "Discord", cls: "bg-indigo-50 text-indigo-800 border-indigo-200", icon: "i:brand-discord" },
};
const canFor = (sw: BuiltinSwitch, c: Can) => (sw.kind === "bell" ? c.bell : sw.kind === "line" ? c.line : sw.kind === "review" ? c.review : c.discord);

async function send(url: string, method: string, body: unknown): Promise<string | null> {
  const r = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (r.ok) return null;
  const j = await r.json().catch(() => null);
  return (j?.error as string) || "บันทึกไม่สำเร็จ";
}

/** เปิด/ปิด 1 สวิตช์ ผ่าน API เดิมของที่เก็บนั้น */
async function setSwitch(sw: BuiltinSwitch, on: boolean, s: BuiltinState): Promise<string | null> {
  switch (sw.kind) {
    case "bell": return send("/api/admin/bell-switches", "POST", { events: sw.events, enabled: on });
    case "line": return send("/api/admin/line-console", "POST", { event: sw.event, enabled: on });
    case "discord": return send("/api/admin/discord/events", "PATCH", { rules: { [sw.key]: { enabled: on } } });
    case "ready": return send("/api/admin/discord/task-ready-alert", "PATCH", { enabled: on, channel_id: s.ready.channel_id, channel_name: s.ready.channel });
    case "review": {
      const j = await apiFetch("/api/creative-tasks/review-flow").then((r) => r.json()).catch(() => null);
      if (!j?.data?.flow) return "โหลดค่าเดิมไม่สำเร็จ";
      const f = cleanReviewFlow(j.data.flow);
      const ch = on ? "discord" : "app";
      const by = f.by_type ? Object.fromEntries(Object.entries(f.by_type).map(([k, v]) => [k, { ...v, channel: ch }])) : undefined;
      return send("/api/creative-tasks/review-flow", "PUT", { flow: { ...f, channel: ch, by_type: by } });
    }
  }
}

/** compact = แผงแคบ (แผงขวาหน้า Workflow) จัดเรียงซ้อนเสมอ · hideHead = ไม่โชว์หัวข้อ (หน้าที่เรียกมีหัวข้อเอง) · onChanged = แจ้งหน้าแม่ให้โหลดป้ายบนผังใหม่ */
export function BuiltinAlerts({ flow, compact, hideHead, onChanged }: { flow: BuiltinFlow; compact?: boolean; hideHead?: boolean; onChanged?: () => void }) {
  const t = useT();
  const toast = useToast();
  const { st, can, err, load: reload } = useBuiltinAlertState();
  const load = useCallback(async () => { await reload(); onChanged?.(); }, [reload, onChanged]);
  const [busy, setBusy] = useState<string | null>(null);
  const [slotPop, setSlotPop] = useState<{ slot: string; label: string } | null>(null);
  const [tplPop, setTplPop] = useState(false);
  const [editPop, setEditPop] = useState<{ label: string; ch: BuiltinChannel; key: string; focusRoom?: boolean } | null>(null);
  /** แถวไหนแก้ในป๊อปได้ (Discord ตามเหตุการณ์ · 09:00 งานพร้อม · กระดิ่ง) — อย่างอื่นยังไปหน้าเดิม */
  const popable = (sw: BuiltinSwitch) => sw.kind === "discord" || sw.kind === "ready" || sw.kind === "bell";
  const jumped = useRef(false);

  const flip = async (key: string, label: string, sw: BuiltinSwitch, on: boolean) => {
    if (!st) return;
    setBusy(key);
    try {
      const e = await setSwitch(sw, on, st);
      if (e) { toast.error(t(e, "Couldn't save — try again")); return; }
      await load();
      toast.undo(on ? t(`เปิดแจ้งเตือน “${label}” แล้ว`, `Turned on “${label}”`) : t(`ปิดแจ้งเตือน “${label}” แล้ว`, `Turned off “${label}”`), async () => {
        const e2 = await setSwitch(sw, !on, st); if (e2) toast.error(t(e2, "Couldn't undo")); await load();
      });
    } finally { setBusy(null); }
  };

  // ทดสอบส่ง LINE เข้ากลุ่มจริง (ข้อ 5) — ใช้ทางทดสอบเดิมของศูนย์ LINE · กินโควตา → ถามก่อน
  const testLine = async (key: string, slot: string, label: string) => {
    const ok = await askConfirm({
      title: t(`ส่งข้อความทดสอบเข้า${label}?`, `Send a test to ${label}?`),
      message: t("ข้อความจะเข้ากลุ่ม LINE จริง ทุกคนในกลุ่มเห็น · กินโควตา LINE เท่าจำนวนคนในกลุ่ม (ส่งแล้วดึงกลับไม่ได้)", "Goes to the real group, everyone sees it and it uses LINE quota (can't be unsent)"),
      confirmText: t("ส่งทดสอบ", "Send test"),
    });
    if (!ok) return;
    setBusy(`${key}:test`);
    const e = await send("/api/admin/line-console", "POST", { slot, test: true });
    setBusy(null);
    if (e) toast.error(t(e, "Test failed")); else toast.success(t(`ส่งทดสอบเข้า${label}แล้ว`, `Test sent to ${label}`));
  };
  /** กลุ่มที่ใช้ส่งจริงของช่อง LINE นี้ (ยังไม่ตั้งกลุ่มเฉพาะ = กลุ่มหลักไม่ทดสอบ เพราะศูนย์ LINE ทดสอบได้เฉพาะช่องที่มีชื่อ) */
  const testSlot = (sw: BuiltinSwitch): string | null => {
    if (sw.kind !== "line" || !st) return null;
    const slot = sw.slot ?? "creative";
    return slot !== "main" && st.lineSlots[slot] ? slot : null;
  };

  // ?line=<ฝ่าย> (ลิงก์จากหน้า LINE) → เลื่อนมาหัวข้อฝ่ายนั้น + ไฮไลต์ครั้งเดียว
  useEffect(() => {
    if (flow !== "line" || !st || jumped.current) return;
    const k = new URLSearchParams(window.location.search).get("line"); if (!k) return;
    jumped.current = true;
    const el = document.getElementById(`line-alert-${k}`); if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.add("ring-2", "ring-violet-300"); setTimeout(() => el.classList.remove("ring-2", "ring-violet-300"), 2500);
  }, [flow, st]);

  const rows = builtinFor(flow);
  if (err) return <div className="text-[12px] text-slate-500">{t("โหลดแจ้งเตือนเดิมไม่สำเร็จ", "Couldn't load built-in alerts")} · <button type="button" onClick={() => void load()} className="text-violet-700 hover:underline">{t("ลองใหม่", "Try again")}</button></div>;
  if (!st) return <div className="text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;

  return (
    <div className="space-y-1.5">
      {!hideHead && <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[12.5px] font-medium text-slate-700">{t("แจ้งเตือนที่ระบบทำอยู่แล้ว", "Built-in alerts")}</span>
        <span className="text-[11px] text-slate-400">{t("เปิด/ปิดที่นี่ = ตรงกับหน้าตั้งค่าเดิม · ดินสอ = แก้ข้อความ/ห้อง/กลุ่ม", "Switches here match the old settings pages · pencil = edit message / channel / group")}</span>
      </div>}
      {(!st.discordAll || !st.lineAll) && (
        <div className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] text-amber-800">
          {[!st.discordAll && t("Discord ปิดทั้งระบบอยู่", "Discord is off system-wide"), !st.lineAll && t("LINE (รายงาน) ปิดทั้งระบบอยู่", "LINE (reports) is off system-wide")].filter(Boolean).join(" · ")}
          {" — "}<Link href="/admin/email-reports" className="underline">{t("เปิดที่หน้าช่องทางทั้งระบบ", "Turn on in system channels")}</Link>
        </div>
      )}
      <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
        {rows.map((a, ri) => (<div key={a.id}>
          {a.group && a.group.th !== rows[ri - 1]?.group?.th && <div id={a.group.key ? `line-alert-${a.group.key}` : undefined} className="scroll-mt-4 bg-slate-50 px-2.5 py-1 text-[11.5px] font-medium text-slate-500">{t(a.group.th, a.group.en)}</div>}
          <div className={compact ? "px-2.5 py-2" : "px-2.5 py-2 sm:flex sm:items-start sm:gap-3"}>
            <div className={compact ? "text-[12.5px] font-medium text-slate-800" : "text-[12.5px] font-medium text-slate-800 sm:w-52 sm:shrink-0 sm:pt-1"}>{t(a.th, a.en)}</div>
            <div className={compact ? "mt-1 min-w-0 space-y-1" : "mt-1 sm:mt-0 flex-1 min-w-0 space-y-1"}>
              {a.channels.map((c, i) => {
                const key = `${a.id}:${i}`, on = builtinOn(c.sw, st), setup = builtinNeedsSetup(c.sw, st), look = CH_LOOK[c.ch], editable = canFor(c.sw, can);
                return (
                  <div key={key} className="flex flex-wrap items-center gap-1.5 text-[12px]">
                    <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 h-5 text-[11px] ${look.cls}`}><Icon value={look.icon} size={10} />{t(look.th, look.en)}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-500" title={c.note ? t(c.note, c.note_en ?? c.note) : undefined}>{t(c.to, c.to_en)}{c.note && <span className="text-slate-400"> · {t(c.note, c.note_en ?? c.note)}</span>}</span>
                    {setup && c.sw.kind === "line" && can.line && (
                      <button type="button" onClick={() => setSlotPop({ slot: (c.sw.kind === "line" && c.sw.slot) || "creative", label: t(c.to, c.to_en) })}
                        className="inline-flex h-6 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 text-[11px] text-amber-800 hover:bg-amber-100">
                        <Icon value="i:link" size={11} />{t("ตั้งกลุ่ม", "Set group")}
                      </button>
                    )}
                    {setup && !on ? (
                      c.sw.kind === "line" && can.line ? null : popable(c.sw)
                        ? <button type="button" onClick={() => setEditPop({ label: t(a.th, a.en), ch: c, key, focusRoom: true })} className="text-[11px] text-amber-700 hover:underline">{t("ยังไม่ได้ตั้งห้อง", "No channel set")}</button>
                        : <Link href={c.edit ?? "/admin/discord"} className="text-[11px] text-amber-700 hover:underline">{c.ch === "line" ? t("ยังไม่ได้ตั้งกลุ่ม", "No group set") : t("ยังไม่ได้ตั้งห้อง", "No channel set")}</Link>
                    ) : (
                      <button type="button" role="switch" aria-checked={on} disabled={!editable || busy === key} onClick={() => void flip(key, t(a.th, a.en), c.sw, !on)}
                        title={editable ? undefined : t("แอดมินเป็นคนเปิด/ปิด", "Admins can switch this")}
                        className={`relative h-5 w-9 shrink-0 rounded-full transition disabled:opacity-60 ${on ? "bg-emerald-500" : "bg-slate-300"}`}>
                        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
                        <span className="sr-only">{on ? t("เปิดอยู่", "On") : t("ปิดอยู่", "Off")}</span>
                      </button>
                    )}
                    {can.line && on && testSlot(c.sw) && (
                      <button type="button" disabled={busy === `${key}:test`} onClick={() => void testLine(key, testSlot(c.sw)!, t(c.to, c.to_en))}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50" title={t("ทดสอบส่งเข้ากลุ่ม LINE", "Send a LINE test")}>
                        <Icon value="i:send" size={12} />
                      </button>
                    )}
                    {c.edit === LINE_TPL_EDIT && can.line
                      ? <button type="button" onClick={() => setTplPop(true)} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={t("แก้ข้อความ LINE", "Edit LINE message")}><Icon value="i:pencil" size={12} /></button>
                      : popable(c.sw)
                      ? <button type="button" onClick={() => setEditPop({ label: t(a.th, a.en), ch: c, key })} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={t("ตั้งค่าแจ้งเตือนนี้", "Set up this alert")}><Icon value="i:pencil" size={12} /></button>
                      : c.edit && <Link href={c.edit} className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={t("แก้ข้อความ / ห้อง / กลุ่ม", "Edit message / channel / group")}><Icon value="i:pencil" size={12} /></Link>}
                  </div>
                );
              })}
            </div>
          </div>
        </div>))}
      </div>
      {slotPop && (
        <ERPModal open onClose={() => setSlotPop(null)} size="md" title={t(`ตั้งกลุ่ม LINE · ${slotPop.label}`, `Set LINE group · ${slotPop.label}`)}>
          <LineSlotSetup slot={slotPop.slot} onSaved={() => void load()} />
        </ERPModal>
      )}
      {editPop && (
        <BuiltinAlertPopup target={editPop} can={canFor(editPop.ch.sw, can)} onClose={() => setEditPop(null)} onChanged={() => void load()}
          bellOn={builtinOn(editPop.ch.sw, st)} onBellFlip={(v) => void flip(editPop.key, editPop.label, editPop.ch.sw, v)}
          others={rows.flatMap((r) => r.channels.flatMap((c) => c.sw.kind === "discord" && builtinNeedsSetup(c.sw, st) ? [{ key: c.sw.key, label: t(r.th, r.en) }] : []))} />
      )}
      {tplPop && (
        <ERPModal open onClose={() => setTplPop(false)} size="lg" title={t("ข้อความ LINE ของงาน (กลุ่มครีเอทีฟ)", "Task LINE messages (creative group)")}>
          <LineSettings />
        </ERPModal>
      )}
    </div>
  );
}
