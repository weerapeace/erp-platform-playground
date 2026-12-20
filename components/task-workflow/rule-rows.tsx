"use client";
/**
 * 🔔⚡ แถวกฎแบบย่อ (แท็บ "แจ้งเตือน" / "อัตโนมัติ" หน้า /tasks/workflow · เจ้าของเลือก 2026-12-14 ข้อ 1-7)
 *   1 กฎ = 1 แถว: ชื่อ · ขั้นที่เกี่ยว · ไอคอนช่องทาง (Discord · LINE · อีเมล · ในระบบ · ทีวี) · สวิตช์เปิด/ปิด
 *   ลากแถวลงแคนวาส (dataTransfer "text/wf-rule" = "a:<id>" / "c:<id>") · มือถือ = ปุ่มหมุด · กดแถว = เปิดตัวแก้กฎเดิม
 *   wfRuleItems = แปลงกฎ (useFlowSteps scene) → การ์ดบนแคนวาส (WfRulePin) + แถว — ใช้ชุดเดียวกันทั้งสองที่
 *   ไม่เก็บข้อมูลเอง: เปิด/ปิด = useRuleToggles (ของกลาง step-popup) · ตำแหน่งบนแคนวาส = WfLayout.pins
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ToggleSwitch } from "@/components/toggle-switch";
import { EV_CHANNELS, channelOfAct, evSummary } from "@/lib/doc-events";
import { stepRules } from "@/lib/flow-step-about";
import { startLabels, type ChainAction } from "@/lib/automation-chain";
import type { WfRulePin } from "@/components/workflow-canvas";

type Tr = (th: string, en: string) => string;
type Scene = Parameters<typeof stepRules>[0];
export type WfRuleItem = WfRulePin & { canToggle: boolean; sub: string };

const ACT_ICON: Partial<Record<ChainAction["type"], { icon: string; th: string; en: string }>> = {
  status: { icon: "i:arrows-exchange", th: "เปลี่ยนสถานะ", en: "Change status" },
  move: { icon: "i:arrows-exchange", th: "ย้ายสถานะ", en: "Move status" },
  task: { icon: "i:square-plus", th: "สร้างงาน", en: "Create task" },
  note: { icon: "i:note", th: "จดโน้ต", en: "Add note" },
  field: { icon: "i:edit", th: "แก้ช่อง", en: "Set field" },
  draft: { icon: "i:file-plus", th: "ร่างเอกสาร", en: "Draft document" },
};
const chanIcon = (c: keyof typeof EV_CHANNELS, t: Tr) => ({ icon: EV_CHANNELS[c].icon, label: t(EV_CHANNELS[c].th, EV_CHANNELS[c].en) });

/** กฎของเส้นทางนี้ → การ์ด/แถว · boxes = สถานะที่กฎพูดถึง (ไม่มี = ทุกสถานะ) · edge = ลูกศร from→to ที่มีจริงบนผัง */
export function wfRuleItems(scene: Scene, step: string, keys: string[], edges: { a: string; b: string }[], t: Tr, en: boolean): WfRuleItem[] {
  const r = stepRules(scene, step);
  const has = new Set(keys);
  const out: WfRuleItem[] = [];
  for (const x of r.alerts) {
    const boxes = [x.ev?.kind === "status" ? x.ev.to : null, x.ev?.kind === "status" ? x.ev.from : null].filter((k): k is string => !!k && has.has(k));
    const chans = [...new Set((x.auto?.acts ?? []).map((a) => channelOfAct(a.key ?? "")).filter((c): c is keyof typeof EV_CHANNELS => !!c))].map((c) => chanIcon(c, t));
    out.push({
      pid: `a:${x.id}`, id: x.id, kind: "alert", title: (en ? x.title_en : "") || x.title || t("แจ้งเตือน", "Alert"), chans,
      on: x.auto.status === "live", canToggle: x.auto.status === "live" || x.auto.status === "off", boxes, edge: null,
      sub: x.ev ? evSummary(x.ev, t) : t("ตามเวลา", "Scheduled"),
    });
  }
  for (const c of r.chains) {
    const ws = c.when.filter((w) => w.kind === "status");
    const boxes = [...new Set([...ws.flatMap((w) => [w.to, w.from]), ...c.then.flatMap((a) => (a.type === "move" ? [a.status] : []))].filter((k): k is string => !!k && has.has(k)))];
    const e = ws.map((w) => (w.from && w.to ? edges.find((x) => x.a === w.from && x.b === w.to) : undefined)).find(Boolean)
      ?? c.then.flatMap((a) => (a.type === "move" ? ws.filter((w) => w.to).map((w) => edges.find((x) => x.a === w.to && x.b === a.status)) : [])).find(Boolean);
    const chans: { icon: string; label: string }[] = [];
    for (const a of c.then) {
      if (a.type === "notify") for (const ch of a.channels) chans.push(chanIcon(ch, t));
      else { const m = ACT_ICON[a.type]; if (m) chans.push({ icon: m.icon, label: t(m.th, m.en) }); }
    }
    out.push({
      pid: `c:${c.id}`, id: c.id, kind: "auto", title: (en ? c.title_en : "") || c.title || startLabels(c, t).join(", ") || t("กฎอัตโนมัติ", "Automation"),
      chans: chans.filter((x, i) => chans.findIndex((y) => y.icon === x.icon) === i), on: c.on, canToggle: true, boxes, edge: e ? { a: e.a, b: e.b } : null,
      sub: startLabels(c, t).join(t(" หรือ ", " or ")),
    });
  }
  return out;
}

/** รายการแถวกฎแบบย่อ — ลาก (PC) / หมุด (มือถือ) ลงแคนวาส
 *  ไม่ส่ง onPin = ไม่มีหมุด/ลาก (เช่น การ์ดเส้นในผังวางแผนระบบ) · subOf = บรรทัดรองเอง (ไม่ส่ง = กล่องที่กฎพูดถึง) · intro/empty = ข้อความหัว/ตอนว่างเอง */
export function FlowRuleRows({ items, kind, canEdit, pinned, name, onOpen, onNew, onToggle, onPin, saving, subOf, intro, empty }: {
  items: WfRuleItem[]; kind: "alert" | "auto"; canEdit: boolean; pinned: Set<string>; name: (k: string) => string;
  onOpen: (pid: string) => void; onNew?: () => void; onToggle: (pid: string, on: boolean) => void; onPin?: (pid: string) => void; saving?: boolean;
  subOf?: (x: WfRuleItem) => string; intro?: string; empty?: string;
}) {
  const t = useT();
  const list = items.filter((x) => x.kind === kind);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-[12px] text-slate-500">{intro ?? (kind === "alert" ? t("ส่งข้อความหาคนเมื่อเกิดเรื่อง", "Messages people when something happens") : t("ระบบทำต่อให้เอง", "The system follows up by itself"))}</span>
        {canEdit && onNew && <button type="button" onClick={onNew} className="ml-auto inline-flex h-7 items-center gap-1 rounded-full border border-slate-200 px-2.5 text-[12px] text-slate-700 hover:bg-slate-50"><Icon value="i:plus" size={12} />{kind === "alert" ? t("เพิ่มแจ้งเตือน", "Add alert") : t("เพิ่มกฎ", "Add rule")}</button>}
      </div>
      {!list.length ? <div className="rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-[12px] text-slate-400">{empty ?? (kind === "alert" ? t("ยังไม่มีแจ้งเตือนในเส้นทางนี้", "No alerts in this flow yet") : t("ยังไม่มีกฎอัตโนมัติในเส้นทางนี้", "No automation rules in this flow yet"))}</div> : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {list.map((x) => {
            const on = pinned.has(x.pid);
            const where = subOf ? subOf(x) : x.boxes.length ? x.boxes.map(name).join(" → ") : t("ทุกสถานะ", "Any status");
            return (
              <div key={x.pid} draggable={canEdit && !!onPin} onDragStart={(e) => { e.dataTransfer.setData("text/wf-rule", x.pid); e.dataTransfer.effectAllowed = "copyMove"; }}
                className={`group flex items-center gap-1.5 px-2 py-1.5 ${x.on ? "" : "bg-slate-50/70"}`}>
                {canEdit && onPin && <Icon value="i:grip-vertical" size={13} className="hidden shrink-0 cursor-grab text-slate-300 lg:block" />}
                <Icon value={kind === "alert" ? "i:bell" : "i:bolt"} size={14} className={`shrink-0 ${x.on ? (kind === "alert" ? "text-amber-600" : "text-violet-600") : "text-slate-300"}`} />
                <button type="button" onClick={() => onOpen(x.pid)} className="min-w-0 flex-1 text-left" title={[x.title, x.sub].filter(Boolean).join(" · ")}>
                  <span className={`block truncate text-[12.5px] ${x.on ? "text-slate-800" : "text-slate-400"}`}>{x.title}</span>
                  <span className="flex items-center gap-1 truncate text-[11px] text-slate-400">
                    <span className="truncate">{where}</span>
                    {on && <span className="inline-flex shrink-0 items-center gap-0.5 text-sky-600"><Icon value="i:pin" size={10} />{t("บนแคนวาส", "On canvas")}</span>}
                  </span>
                </button>
                <span className="flex shrink-0 items-center gap-0.5 text-slate-400">
                  {x.chans.slice(0, 4).map((c) => <span key={c.icon} title={c.label} aria-label={c.label}><Icon value={c.icon} size={13} /></span>)}
                </span>
                {canEdit && onPin && (
                  <button type="button" onClick={() => onPin(x.pid)} title={on ? t("ไปที่การ์ดบนแคนวาส", "Go to the card on the canvas") : t("ติดบนแคนวาส", "Pin to the canvas")} aria-label={t("ติดบนแคนวาส", "Pin to the canvas")}
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded ${on ? "text-sky-600" : "text-slate-400 hover:text-slate-700"} lg:opacity-0 lg:group-hover:opacity-100 ${on ? "lg:opacity-100" : ""}`}><Icon value="i:pin" size={13} /></button>
                )}
                {canEdit && x.canToggle ? <ToggleSwitch size="sm" on={x.on} disabled={saving} onChange={(v) => onToggle(x.pid, v)} title={t("เปิด/ปิดกฎ", "Turn rule on/off")} />
                  : <span className={`shrink-0 rounded-full px-1.5 text-[10.5px] ${x.on ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{x.on ? t("เปิด", "On") : t("ปิด", "Off")}</span>}
              </div>
            );
          })}
        </div>
      )}
      {canEdit && onPin && list.length > 0 && <div className="hidden text-[11px] text-slate-400 lg:block">{t("ลากแถวลงแคนวาส = ติดการ์ด · กดแถว = แก้กฎ", "Drag a row onto the canvas to pin it · click a row to edit")}</div>}
    </div>
  );
}
