"use client";
/**
 * 📤 การ์ดตั้งค่า "ส่งงาน → อนุมัติ / ขอแก้" — อยู่ในแผงของกล่อง "รอตรวจ" ในป๊อป ตั้งค่า Workflow (เจ้าของเลือก 2026-12-14 แบบ A + ข้อ 1-4)
 *   ตั้ง: ส่งตรวจไปทาง (Discord / ในระบบ) · เตือนซ้ำหลังกี่ชม. · ย้ายไปรอตรวจเองไหม · ค่าเฉพาะประเภทงาน (ข้อ 4) · ปุ่มทดสอบส่งการ์ด (ข้อ 3)
 *   บันทึก = /api/creative-tasks/review-flow (แอดมิน · ลงประวัติ) · หลังบันทึกมีปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ (ส่งค่าเดิมกลับ)
 *   กติกา/ค่าเริ่ม = lib/task-review-flow · คนอื่นเห็นแบบอ่านอย่างเดียว
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Choice } from "@/components/choice";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { DEFAULT_REVIEW_FLOW, REVIEW_CHANNELS, cleanReviewFlow, type ReviewChannel, type ReviewFlowOverride, type TaskReviewFlow } from "@/lib/task-review-flow";
import { useCreativeOptions } from "@/app/tasks/use-options";

type Info = { flow: TaskReviewFlow; canEdit: boolean; channel: string | null; bot: boolean; waiting: number };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** ป้ายสั้นบนกล่อง "รอตรวจ" ในผัง (ข้อ 2) — โหลดค่าเบา ๆ ครั้งเดียว */
export function useReviewFlowBadge(enabled: boolean): string | null {
  const t = useT();
  const [ch, setCh] = useState<ReviewChannel | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let off = false;
    apiFetch("/api/creative-tasks/review-flow").then((r) => r.json()).then((j) => { if (!off && j?.data?.flow) setCh(cleanReviewFlow(j.data.flow).channel); }).catch(() => {});
    return () => { off = true; };
  }, [enabled]);
  return ch === "discord" ? t("ส่งตรวจผ่าน Discord", "Review via Discord") : ch === "app" ? t("ส่งตรวจในระบบ", "Review in ERP") : null;
}

export function ReviewFlowCard() {
  const t = useT();
  const toast = useToast();
  const { taskTypes } = useCreativeOptions();
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState(false);
  const [draft, setDraft] = useState<TaskReviewFlow>(DEFAULT_REVIEW_FLOW);
  const [openTypes, setOpenTypes] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(() => {
    setErr(false);
    apiFetch("/api/creative-tasks/review-flow").then((r) => r.json()).then((j) => {
      if (!j?.data) { setErr(true); return; }
      const d = { ...(j.data as Info), flow: cleanReviewFlow(j.data.flow) };
      setInfo(d); setDraft(d.flow);
      if (d.flow.by_type && Object.keys(d.flow.by_type).length) setOpenTypes(true);
    }).catch(() => setErr(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const dirty = !!info && !same(cleanReviewFlow(draft), info.flow);
  const ro = !info?.canEdit;

  const put = useCallback(async (flow: TaskReviewFlow): Promise<TaskReviewFlow | null> => {
    const r = await apiFetch("/api/creative-tasks/review-flow", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flow }) });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j?.data) { toast.error(j?.error || t("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save — try again")); return null; }
    const saved = cleanReviewFlow(j.data.flow);
    setInfo((x) => (x ? { ...x, flow: saved } : x)); setDraft(saved);
    return cleanReviewFlow(j.data.before);
  }, [t, toast]);

  const save = useCallback(async () => {
    const before = await put(cleanReviewFlow(draft));
    if (before) toast.undo(t("บันทึกค่าส่งงาน/อนุมัติแล้ว", "Review settings saved"), async () => { await put(before); });
  }, [draft, put, t, toast]);

  const test = async () => {
    setTesting(true);
    try {
      const r = await apiFetch("/api/creative-tasks/review-flow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "test" }) });
      const d = (await r.json().catch(() => null))?.data as { sent?: boolean; why?: string; channel?: string | null } | undefined;
      if (d?.sent) toast.success(t(`ส่งการ์ดตัวอย่างไปห้อง ${d.channel || "Discord"} แล้ว`, `Sample card sent to ${d.channel || "Discord"}`));
      else toast.warning(d?.why === "no_channel" ? t("ยังไม่ได้ตั้งห้อง Discord — ตั้งเรื่อง “ส่งตรวจงาน” ที่หน้าแจ้ง Discord", "No Discord channel — set “Task review” on the Discord alerts page")
        : d?.why === "bot_off" ? t("บอท Discord ยังไม่พร้อม", "The Discord bot isn't ready") : t("ส่งไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't send — try again"));
    } finally { setTesting(false); }
  };

  const chOpts = REVIEW_CHANNELS.map((c) => ({ key: c.key, label: c.label, label_en: c.label_en }));
  const setType = (k: string, patch: ReviewFlowOverride | null) => setDraft((d) => {
    const by = { ...(d.by_type ?? {}) };
    const cur = { ...(by[k] ?? {}), ...(patch ?? {}) } as ReviewFlowOverride;
    for (const f of Object.keys(cur) as (keyof ReviewFlowOverride)[]) if (cur[f] === undefined) delete cur[f];
    if (!patch || !Object.keys(cur).length) delete by[k]; else by[k] = cur;
    return { ...d, by_type: Object.keys(by).length ? by : undefined };
  });
  const nTypes = Object.keys(draft.by_type ?? {}).length;
  const types = useMemo(() => taskTypes.map((x) => ({ key: x.value, label: x.label })), [taskTypes]);

  if (err) return <div className="rounded-xl border border-slate-200 p-3 text-[12px] text-slate-500">{t("โหลดค่าส่งงาน/อนุมัติไม่สำเร็จ", "Couldn't load review settings")} · <button type="button" onClick={load} className="text-violet-700 hover:underline">{t("ลองใหม่", "Try again")}</button></div>;
  if (!info) return <div className="rounded-xl border border-slate-200 p-3 text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;

  return (
    <section className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 space-y-2.5 text-[12.5px]">
      <div className="flex items-center gap-1.5 font-medium text-slate-800"><Icon value="i:send" size={14} />{t("ส่งงาน → อนุมัติ / ขอแก้", "Submit → approve / request changes")}</div>
      <Choice use="one" label={t("ส่งตรวจไปทาง", "Send reviews to")} options={chOpts} value={draft.channel} disabled={ro} collapseAt={false} onChange={(k) => setDraft((d) => ({ ...d, channel: k }))} />
      {draft.channel === "discord" && (
        <div className="text-[11.5px] text-slate-500">
          {!info.bot ? <span className="text-amber-700">{t("บอท Discord ยังไม่พร้อม — การ์ดจะยังไม่ส่ง", "Discord bot isn't ready — cards won't send yet")}</span>
            : info.channel == null ? <span className="text-amber-700">{t("ยังไม่ได้ตั้งห้อง — ตั้งเรื่อง “ส่งตรวจงาน” ที่หน้าแจ้ง Discord", "No channel yet — set “Task review” on the Discord alerts page")}</span>
            : t(`ห้อง: ${info.channel || "Discord"}`, `Channel: ${info.channel || "Discord"}`)}
        </div>
      )}
      <label className="flex flex-wrap items-center gap-1.5">
        <span className="text-slate-600">{t("ไม่มีใครตอบ เตือนซ้ำหลัง", "Remind again after")}</span>
        <input type="number" min={0} max={336} disabled={ro} value={draft.remind_hours} onChange={(e) => setDraft((d) => ({ ...d, remind_hours: Math.max(0, Math.min(336, Math.round(Number(e.target.value) || 0))) }))}
          className="h-8 w-16 rounded-lg border border-slate-200 bg-white px-2 tabular-nums disabled:bg-slate-50" />
        <span className="text-slate-600">{t("ชม.", "hours")}</span><span className="text-[11px] text-slate-400">{t("(0 = ไม่เตือน)", "(0 = off)")}</span>
      </label>
      <label className="flex items-start gap-1.5">
        <input type="checkbox" className="mt-0.5" disabled={ro} checked={draft.auto_move} onChange={(e) => setDraft((d) => ({ ...d, auto_move: e.target.checked }))} />
        <span>{t("ความพร้อมครบแล้วย้ายไป “รอตรวจ” เอง (แบบเดิม)", "Move to “Review” by itself when ready (old way)")}<span className="block text-[11px] text-slate-400">{t("ปิด = พนักงานกด “ส่งงาน” เอง", "Off = staff press “Submit” themselves")}</span></span>
      </label>

      <div className="border-t border-sky-100 pt-2">
        <button type="button" onClick={() => setOpenTypes((v) => !v)} className="inline-flex items-center gap-1 text-[12px] text-slate-700 hover:text-violet-700">
          <Icon value={openTypes ? "i:chevron-down" : "i:chevron-right"} size={12} />{t("ตั้งแยกตามประเภทงาน", "Per task type")}{nTypes > 0 && <span className="text-violet-700">{t(` (ตั้งไว้ ${nTypes})`, ` (${nTypes} set)`)}</span>}
        </button>
        {openTypes && (
          <div className="mt-1.5 rounded-lg border border-sky-100 bg-white divide-y divide-slate-100">
            {types.length === 0 && <div className="p-2 text-[11.5px] text-slate-400">{t("ยังไม่มีประเภทงาน", "No task types yet")}</div>}
            {types.map((tt) => {
              const ov = draft.by_type?.[tt.key] ?? {};
              const on = Object.keys(ov).length > 0;
              return (
                <div key={tt.key} className="p-2 space-y-1.5">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" disabled={ro} checked={on} onChange={(e) => setType(tt.key, e.target.checked ? { channel: draft.channel } : null)} />
                    <span className="font-medium text-slate-700">{tt.label}</span>
                    {!on && <span className="text-[11px] text-slate-400">{t("ใช้ค่าหลัก", "Uses the main setting")}</span>}
                  </label>
                  {on && (
                    <div className="pl-5 space-y-1.5">
                      <Choice use="one" options={chOpts} value={ov.channel ?? draft.channel} disabled={ro} collapseAt={false} onChange={(k) => setType(tt.key, { channel: k })} />
                      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                        <span className="text-slate-500">{t("เตือนหลัง", "Remind after")}</span>
                        <input type="number" min={0} max={336} disabled={ro} value={ov.remind_hours ?? ""} placeholder={String(draft.remind_hours)}
                          onChange={(e) => setType(tt.key, { remind_hours: e.target.value === "" ? undefined : Math.max(0, Math.min(336, Math.round(Number(e.target.value) || 0))) })}
                          className="h-7 w-14 rounded-md border border-slate-200 px-1.5 tabular-nums" />
                        <span className="text-slate-500">{t("ชม.", "h")}</span>
                        <label className="ml-2 inline-flex items-center gap-1">
                          <input type="checkbox" disabled={ro} checked={ov.auto_move ?? draft.auto_move} onChange={(e) => setType(tt.key, { auto_move: e.target.checked })} />
                          {t("ย้ายไปรอตรวจเอง", "Auto-move to review")}
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="text-[11px] text-slate-500">{t(`รออนุมัติตอนนี้ ${info.waiting} งาน`, `${info.waiting} waiting now`)}</span>
        <span className="flex-1" />
        {!ro && (
          <button type="button" disabled={testing} onClick={() => void test()} className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50" title={t("ส่งการ์ดตัวอย่าง (ไม่ผูกงานจริง ปุ่มกดไม่ได้)", "Send a sample card (not linked to a real task, buttons disabled)")}>
            <Icon value="i:brand-discord" size={13} />{testing ? t("กำลังส่ง…", "Sending…") : t("ทดสอบส่งการ์ด", "Send test card")}
          </button>
        )}
        {!ro && <SaveButton onSave={save} disabled={!dirty} size="sm" />}
        {ro && <span className="text-[11px] text-slate-400">{t("แอดมินเป็นคนแก้", "Admins can change this")}</span>}
      </div>
    </section>
  );
}
