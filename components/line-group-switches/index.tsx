"use client";

/**
 * LineGroupSwitches (ของกลาง) — สวิตช์เปิด/ปิดแจ้งเตือน LINE รายกลุ่ม ทุกกลุ่มในที่เดียว
 *   ใช้ที่: ตั้งค่าครีเอทีฟ › LINE · ศูนย์ LINE (/admin/line) · ไม่ต้องส่ง prop (โหลด/บันทึกเองผ่าน /api/line-group-pause)
 * ปิด = เลือกว่าปิดถึงเมื่อไร (1 ชม. / พรุ่งนี้ 08:00 / จนกว่าจะเปิดเอง) · ย้อนกลับได้ · ใช้ ToggleSwitch + Popover + toast กลาง
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useToast } from "@/components/toast";
import { ToggleSwitch } from "@/components/toggle-switch";
import { lineSlotName, pauseUntil, type LineGroupPause, type LineGroupRow, type PauseMode } from "@/lib/line-group-pause";

type Row = LineGroupRow & { can: boolean; pause: LineGroupPause | null };
type SetMap = Record<string, { until: string | null } | null>;

export function LineGroupSwitches() {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const j = await apiFetch("/api/line-group-pause").then((r) => r.json()) as { groups?: Row[]; error?: string | null };
      if (j.error || !j.groups) throw new Error();
      setRows(j.groups); setFailed(false);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // ถึงเวลาเปิดกลับระหว่างที่หน้านี้เปิดค้าง → โหลดใหม่ให้สวิตช์ตรงความจริง
  useEffect(() => {
    const next = Math.min(...(rows ?? []).map((r) => (r.pause?.until ? Date.parse(r.pause.until) : Infinity)));
    if (!Number.isFinite(next)) return;
    const id = setTimeout(() => void load(), Math.min(Math.max(next - Date.now() + 1000, 1000), 2_000_000_000));
    return () => clearTimeout(id);
  }, [rows, load]);

  const name = (r: Row) => [...r.slots.map((s) => { const n = lineSlotName(s); return t(n.th, n.en); }), ...(r.main ? [t("กลุ่มหลัก", "Main group")] : [])].join(" + ");
  const untilText = (p: LineGroupPause) => p.until
    ? t("ปิดถึง ", "Off until ") + new Date(p.until).toLocaleString(t("th-TH", "en-GB"), { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : t("ปิดจนกว่าจะเปิดเอง", "Off until turned on");

  const apply = async (set: SetMap, msg: string, undo?: SetMap) => {
    setBusy(true);
    try {
      const j = await apiFetch("/api/line-group-pause", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ set }) }).then((r) => r.json()) as { error?: string | null };
      if (j.error) throw new Error(j.error);
      if (undo) toast.undo(msg, () => apply(undo, t("ย้อนกลับแล้ว", "Undone"))); else toast.success(msg);
    } catch (e) { toast.error(e instanceof Error && e.message ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { await load(); setBusy(false); }
  };
  const change = (list: Row[], mode: PauseMode | "on") => {
    const val = mode === "on" ? null : { until: pauseUntil(mode) };
    const label = list.length === 1 ? name(list[0]) : t(`${list.length} กลุ่ม`, `${list.length} groups`);
    void apply(Object.fromEntries(list.map((r) => [r.id, val])),
      mode === "on" ? t(`เปิดแจ้งเตือนแล้ว: ${label}`, `Alerts on: ${label}`) : t(`ปิดแจ้งเตือนแล้ว: ${label}`, `Alerts off: ${label}`),
      Object.fromEntries(list.map((r) => [r.id, r.pause ? { until: r.pause.until } : null])));
  };

  /** เมนูเล็ก "ปิดถึงเมื่อไร" */
  const offMenu = (list: Row[], trigger: (toggle: () => void) => ReactNode) => (
    <Popover align="right" width={220} zIndex={10050} panelClassName="w-[220px] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg" trigger={trigger}>
      {(close) => (
        <div>
          <div className="px-2 py-1 text-[11px] text-slate-500">{t("ปิดแจ้งเตือนถึงเมื่อไร", "Turn alerts off until")}</div>
          {([["1h", t("1 ชั่วโมง", "1 hour")], ["tomorrow", t("พรุ่งนี้ 08:00", "Tomorrow 08:00")], ["manual", t("จนกว่าจะเปิดเอง", "I turn them on")]] as [PauseMode, string][]).map(([m, l]) => (
            <button key={m} type="button" onClick={() => { close(); change(list, m); }} className="block w-full rounded-lg px-2 py-2 text-left text-sm text-slate-700 hover:bg-slate-100">{l}</button>
          ))}
        </div>
      )}
    </Popover>
  );

  const off = (rows ?? []).filter((r) => r.pause);
  const mine = (rows ?? []).filter((r) => r.can);
  const mineOn = mine.filter((r) => !r.pause);
  const btn = "h-8 px-3 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg bg-white hover:bg-slate-50 disabled:opacity-50";

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[160px] text-sm font-semibold text-slate-700"><Icon value="i:bell" className="mr-1" />{t("แจ้งเตือนเข้ากลุ่ม LINE", "Alerts to LINE groups")}</div>
        {mine.length > 1 && (mineOn.length
          ? offMenu(mineOn, (toggle) => <button type="button" disabled={busy} onClick={toggle} className={btn}>{t("ปิดทุกกลุ่ม", "Turn all off")}</button>)
          : <button type="button" disabled={busy} onClick={() => change(mine, "on")} className={btn}>{t("เปิดทุกกลุ่ม", "Turn all on")}</button>)}
      </div>
      <p className="mt-0.5 text-[11px] text-slate-500">{t("ปิด = ไม่ส่งข้อความใด ๆ เข้ากลุ่มนั้น รวมปุ่มทดสอบ · ข้อความที่พลาดช่วงปิดจะไม่ส่งย้อนหลัง · บอทยังตอบและรับของเข้าระบบได้ตามปกติ · เตือนความปลอดภัยยังส่งเสมอ", "Off = nothing is sent to that group, test messages included · messages missed while off are not sent later · the bot still replies and takes items in · security alerts are always sent")}</p>

      {off.length > 0 && (
        <div role="status" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-800">
          <Icon value="i:alert-triangle" className="mr-1" />{t(`ปิดแจ้งเตือนอยู่ ${off.length} กลุ่ม: `, `Alerts are off for ${off.length} group(s): `)}{off.map(name).join(", ")}
        </div>
      )}

      {failed && !rows && <div className="mt-2 flex items-center gap-2 text-xs text-rose-600">{t("โหลดรายชื่อกลุ่มไม่สำเร็จ", "Couldn't load the groups")}<button type="button" onClick={() => void load()} className={btn}>{t("ลองใหม่", "Retry")}</button></div>}
      {!rows && !failed && <div className="mt-2 text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>}
      {rows?.length === 0 && <div className="mt-2 text-xs text-slate-500">{t("ยังไม่ได้ตั้งกลุ่ม LINE", "No LINE groups set yet")}</div>}

      <div className="mt-1 divide-y divide-slate-100">
        {(rows ?? []).map((r) => (
          <div key={r.id} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-sm text-slate-700">{name(r)}</div>
              {(r.pause || !r.can) && (
                <div className="text-[11px] text-slate-500">
                  {r.pause && <span className="text-amber-700">{untilText(r.pause)}</span>}
                  {r.pause && r.can && offMenu([r], (toggle) => <button type="button" disabled={busy} onClick={toggle} className="ml-1.5 underline hover:text-slate-800">{t("เปลี่ยนเวลา", "Change")}</button>)}
                  {!r.can && <span>{r.pause ? " · " : ""}{t("แอดมินเป็นคนเปิด/ปิด", "Admins switch this one")}</span>}
                </div>
              )}
            </div>
            {r.pause || !r.can
              ? <ToggleSwitch on={!r.pause} size="lg" disabled={busy || !r.can} title={name(r)} onChange={() => change([r], "on")} />
              : offMenu([r], (toggle) => <ToggleSwitch on size="lg" disabled={busy} title={name(r)} onChange={toggle} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
