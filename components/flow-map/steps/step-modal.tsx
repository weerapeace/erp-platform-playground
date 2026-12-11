"use client";

/**
 * ป๊อปขั้นงาน (ERPModal ของกลาง) ของ "เส้นทางงาน" ในแดชบอร์ดผลิต — 3 แท็บ: อธิบาย · โน้ต · อัตโนมัติ
 *   อธิบาย = ทะเบียนเดิม FLOW_NODES + ตัวเลขสด + ไปต่อที่ไหน + ปุ่ม ดูหน้าจริง (FlowPagePreview) / เปิดหน้า / ขอให้ทำ (FlowRequestBox → ตะกร้าเดิม)
 *   โน้ต = ระบบโน้ตเดิมของแผนผัง (FlowInternalNotes) · อัตโนมัติ = ./rules (กฎแจ้งเตือนทำงานจริง)
 */
import { useState } from "react";
import Link from "next/link";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { FLOW_NODES, FLOW_EDGES, FLOW_METRICS, FLOW_AREA_LABEL, type FlowMetricKey } from "@/lib/flow-map";
import { FLOW_STEP_IDS } from "@/lib/flow-steps";
import { FlowInternalNotes, type FlowNotesApi } from "../notes";
import { FlowRequestBox, type FlowBasket } from "../request";
import { FlowStepRules } from "./rules";
import type { FlowStepsApi } from "./use-flow-steps";

type Health = Partial<Record<FlowMetricKey, number | null>> | null;
type Tab = "info" | "notes" | "auto";
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });

export function FlowStepModal({ id, onClose, api, health, notesApi, basket, onPreview, onPick }: {
  id: string; onClose: () => void; api: FlowStepsApi; health: Health; notesApi: FlowNotesApi; basket: FlowBasket;
  onPreview: (id: string) => void; onPick: (id: string) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("info");
  const node = FLOW_NODES[id];
  if (!node) return null;
  const notes = notesApi.notes.filter((n) => n.attach?.kind === "n" && n.attach.id === id);
  const rules = api.scene.rules.filter((r) => r.step === id && !r.deleted_at);
  const tabBtn = (k: Tab, text: string, count?: number) => (
    <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
      className={`h-10 px-3 inline-flex items-center gap-1 text-[13px] whitespace-nowrap border-b-2 ${tab === k ? "border-indigo-600 text-indigo-700 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
      {text}{count ? <span className="text-[10.5px] px-1.5 rounded-full bg-slate-100 text-slate-600 tabular-nums">{count}</span> : null}
    </button>
  );
  return (
    <ERPModal open onClose={onClose} title={node.label} description={`${FLOW_AREA_LABEL[node.area]} · ${node.sub}`} size="lg" defaultExpanded={false} storageKey="flow-step-modal">
      <ScrollTabs activeKey={tab} className="border-b border-slate-200 -mx-1 mb-3">
        {tabBtn("info", t("อธิบาย", "About"))}
        {tabBtn("notes", t("โน้ต", "Notes"), notes.length)}
        {tabBtn("auto", t("อัตโนมัติ", "Automation"), rules.length)}
      </ScrollTabs>
      {tab === "info" ? (
        <StepInfo id={id} health={health} basket={basket} notesApi={notesApi} onPreview={onPreview} onPick={onPick} />
      ) : tab === "notes" ? (
        <div className="[&>div:first-child]:mt-0 [&>div:first-child]:border-t-0 [&>div:first-child]:pt-0">
          <FlowInternalNotes notes={notes} api={notesApi} attach={{ kind: "n", id }} view="ov" />
        </div>
      ) : (
        <FlowStepRules step={id} stepLabel={node.label} api={api} />
      )}
    </ERPModal>
  );
}

function StepInfo({ id, health, basket, notesApi, onPreview, onPick }: {
  id: string; health: Health; basket: FlowBasket; notesApi: FlowNotesApi; onPreview: (id: string) => void; onPick: (id: string) => void;
}) {
  const t = useT();
  const [ask, setAsk] = useState(false);
  const n = FLOW_NODES[id];
  const rel = Object.entries(FLOW_EDGES).filter(([, e]) => e.from === id || e.to === id);
  const promptNotes = notesApi.notes.map((x) => ({ attach: x.attach, text: x.text, author: x.author }));
  return (
    <div className="text-[13px] leading-relaxed">
      {n.metrics?.length ? (
        <div className="grid gap-1.5 sm:grid-cols-2">
          {n.metrics.map((k) => {
            const m = FLOW_METRICS[k], v = health?.[k], bad = m.bad && typeof v === "number" && v > 0;
            return (
              <div key={k} className={`rounded-lg border px-3 py-2 ${bad ? "border-red-200 bg-red-50/50" : "border-slate-200 bg-slate-50/50"}`}>
                <div className="text-[11.5px] text-slate-500">{m.label}</div>
                <div className={`text-lg font-semibold tabular-nums ${bad ? "text-red-600" : "text-slate-800"}`}>{health == null ? "…" : v == null ? "—" : `${fmt(v)} ${m.unit}`}</div>
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <div><div className="text-[11px] text-slate-500">{t("สถานะ", "Statuses")}</div><div className="text-slate-800">{n.statuses}</div></div>
        <div><div className="text-[11px] text-slate-500">{t("หน้าที่ใช้", "Pages")}</div><div className="text-slate-700">{n.pages}</div></div>
      </div>
      {n.gaps?.length ? (
        <div className="mt-3">
          <div className="text-[11px] text-slate-500">{t("ช่องโหว่ที่รู้แล้ว", "Known gaps")}</div>
          {n.gaps.map((g) => <div key={g} className="flex gap-1.5 text-red-700 mt-1"><Icon value="i:alert-triangle" size={14} className="mt-0.5 shrink-0" />{g}</div>)}
        </div>
      ) : null}
      {rel.length > 0 && (
        <div className="mt-3">
          <div className="text-[11px] text-slate-500">{t("ทำอะไรแล้วไปต่อที่ไหน", "What leads where")}</div>
          <div className="mt-1 space-y-1">
            {rel.map(([eid, e]) => {
              const other = e.from === id ? e.to : e.from;
              return (
                <div key={eid} className="rounded-lg border border-slate-200 px-2.5 py-1.5">
                  <div className="text-[12.5px] text-slate-800">
                    {e.from === id ? "→ " : "← "}
                    {FLOW_STEP_IDS.includes(other)
                      ? <button type="button" onClick={() => onPick(other)} className="text-indigo-700 hover:underline">{FLOW_NODES[other]?.label ?? other}</button>
                      : <span>{FLOW_NODES[other]?.label ?? other}</span>}
                    <span className="text-slate-500"> · {e.title}</span>
                  </div>
                  <div className="text-[12px] text-slate-500">{e.detail}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {n.href && <button type="button" onClick={() => onPreview(id)} className="h-9 px-3 inline-flex items-center gap-1.5 text-[12.5px] rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"><Icon value="i:eye" size={14} />{t("ดูหน้าจริง", "Live page")}</button>}
        {n.href && <Link href={n.href} className="h-9 px-3 inline-flex items-center gap-1 text-[12.5px] rounded-lg border border-indigo-200 text-indigo-700 hover:bg-indigo-50">{t("เปิดหน้า", "Open page")} <span aria-hidden="true">↗</span></Link>}
        <button type="button" onClick={() => setAsk((v) => !v)} aria-expanded={ask} className="h-9 px-3 inline-flex items-center gap-1.5 text-[12.5px] rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"><Icon value="i:message" size={14} />{t("ขอให้ทำ", "Request a change")}</button>
      </div>
      {ask && <FlowRequestBox kind="n" target={id} gaps={n.gaps ?? []} health={health} basket={basket} notes={promptNotes} />}
    </div>
  );
}
