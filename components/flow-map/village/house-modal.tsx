"use client";

/**
 * 🏠 ป๊อปบ้าน (ERPModal ของกลาง) — 3 แท็บ: อธิบาย · โน้ต · อัตโนมัติ
 *   บ้านจริง: อธิบายจาก FLOW_NODES (ทะเบียนเดิม) + ตัวเลขสด + เส้นเข้า/ออก · โน้ต = ระบบโน้ตเดิม (FlowInternalNotes) · อัตโนมัติ = ./rules
 *   บ้านในแผน: อธิบาย = ฟอร์มแก้ (ชื่อ ไทย/อังกฤษ · โน้ต · คนรับผิดชอบ · วันที่อยากได้ · สถานะ · ต่อทาง) + ปุ่ม "ขอให้ทำ" (ตะกร้าเดิม) + ลบ (ถังขยะ)
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { FLOW_NODES, FLOW_EDGES, FLOW_METRICS, FLOW_AREA_LABEL, type FlowMetricKey } from "@/lib/flow-map";
import { PLAN_STATUSES, PLAN_STATUS_META, VILLAGE_HOUSES, type VillagePlan } from "@/lib/flow-village";
import { FlowInternalNotes, type FlowNotesApi } from "../notes";
import type { FlowBasket } from "../request";
import { VillageRules } from "./rules";
import type { VillageApi } from "./use-village";

type Health = Partial<Record<FlowMetricKey, number | null>> | null;
type Tab = "info" | "notes" | "auto";
const fmt = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });

export function VillageHouseModal({ id, onClose, api, health, notesApi, basket, onOpenMap, onPreviewPage, onPickHouse }: {
  id: string | null; onClose: () => void; api: VillageApi; health: Health; notesApi: FlowNotesApi; basket: FlowBasket;
  onOpenMap: (id: string) => void; onPreviewPage?: (id: string) => void; onPickHouse: (id: string) => void;
}) {
  const t = useT();
  const [tab, setTab] = useState<Tab>("info");
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setDirty(false); }, [id]);
  if (!id) return null;
  const node = FLOW_NODES[id];
  const plan = api.scene.plans.find((p) => p.id === id);
  if (!node && !plan) return null;
  const label = node ? node.label : t(plan!.name, plan!.name_en || plan!.name);
  const notes = notesApi.notes.filter((n) => n.attach?.kind === "n" && n.attach.id === id);
  const rules = api.scene.rules.filter((r) => r.house === id && !r.deleted_at);
  const tabBtn = (k: Tab, text: string, count?: number) => (
    <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
      className={`h-10 px-3 inline-flex items-center gap-1 text-[13px] whitespace-nowrap border-b-2 ${tab === k ? "border-violet-600 text-violet-700 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
      {text}{count ? <span className="text-[10.5px] px-1.5 rounded-full bg-slate-100 text-slate-600 tabular-nums">{count}</span> : null}
    </button>
  );
  return (
    <ERPModal open onClose={onClose} title={label} description={node ? `${FLOW_AREA_LABEL[node.area]} · ${node.sub}` : t("บ้านในแผน — ระบบที่ยังไม่มี", "Planned house — not built yet")}
      size="lg" defaultExpanded={false} storageKey="flow-village-house" hasUnsavedChanges={dirty}>
      <ScrollTabs activeKey={tab} className="border-b border-slate-200 -mx-1 mb-3">
        {tabBtn("info", t("อธิบาย", "About"))}
        {tabBtn("notes", t("โน้ต", "Notes"), notes.length)}
        {tabBtn("auto", t("อัตโนมัติ", "Automation"), rules.length)}
      </ScrollTabs>
      {tab === "info" ? (
        node ? <NodeInfo id={id} health={health} onOpenMap={onOpenMap} onPreviewPage={onPreviewPage} onPickHouse={onPickHouse} />
          : <PlanForm plan={plan!} api={api} basket={basket} onDirty={setDirty} onDeleted={onClose} />
      ) : tab === "notes" ? (
        <div className="[&>div:first-child]:mt-0 [&>div:first-child]:border-t-0 [&>div:first-child]:pt-0">
          <FlowInternalNotes notes={notes} api={notesApi} attach={{ kind: "n", id }} view="ov" />
        </div>
      ) : (
        <VillageRules house={id} houseLabel={label} api={api} />
      )}
    </ERPModal>
  );
}

function NodeInfo({ id, health, onOpenMap, onPreviewPage, onPickHouse }: { id: string; health: Health; onOpenMap: (id: string) => void; onPreviewPage?: (id: string) => void; onPickHouse: (id: string) => void }) {
  const t = useT();
  const n = FLOW_NODES[id];
  const rel = Object.entries(FLOW_EDGES).filter(([, e]) => e.from === id || e.to === id);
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
        <div className="sm:col-span-2"><div className="text-[11px] text-slate-500">{t("เก็บที่ (ตาราง)", "Stored in")}</div><div className="font-mono text-[12px] text-slate-600 break-all">{n.tables}</div></div>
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
                    {VILLAGE_HOUSES[other]
                      ? <button type="button" onClick={() => onPickHouse(other)} className="text-violet-700 hover:underline">{FLOW_NODES[other]?.label ?? other}</button>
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
        {n.href && onPreviewPage && <button type="button" onClick={() => onPreviewPage(id)} className="h-9 px-3 inline-flex items-center gap-1.5 text-[12.5px] rounded-lg bg-violet-600 text-white hover:bg-violet-700"><Icon value="i:eye" size={14} />{t("ดูหน้าจริง", "Live page")}</button>}
        <button type="button" onClick={() => onOpenMap(id)} className="h-9 px-3 inline-flex items-center gap-1.5 text-[12.5px] rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"><Icon value="i:map" size={14} />{t("ดูในผัง (รายละเอียดเต็ม)", "Show on the map")}</button>
        {n.href && <Link href={n.href} className="h-9 px-3 inline-flex items-center gap-1 text-[12.5px] rounded-lg border border-violet-200 text-violet-700 hover:bg-violet-50">{t("เปิดหน้า", "Open page")} <span aria-hidden="true">↗</span></Link>}
      </div>
    </div>
  );
}

function PlanForm({ plan, api, basket, onDirty, onDeleted }: { plan: VillagePlan; api: VillageApi; basket: FlowBasket; onDirty: (d: boolean) => void; onDeleted: () => void }) {
  const t = useT();
  const toast = useToast();
  const [p, setP] = useState<VillagePlan>(plan);
  useEffect(() => { setP(plan); }, [plan]);
  const dirty = JSON.stringify(p) !== JSON.stringify(plan);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  const edit = api.canEdit;
  const lbl = "block text-[11.5px] text-slate-500 mb-1";
  const inp = "w-full h-9 px-2.5 rounded-lg border border-slate-200 text-[13px] disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-violet-200";
  const others = [...Object.keys(VILLAGE_HOUSES).map((id) => ({ id, name: FLOW_NODES[id]?.label ?? id })), ...api.scene.plans.filter((x) => x.id !== p.id && !x.deleted_at).map((x) => ({ id: x.id, name: x.name }))];
  const save = () => api.save({ ...api.scene, plans: api.scene.plans.map((x) => (x.id === p.id ? { ...p, updated_at: new Date().toISOString() } : x)) }, t("บันทึกบ้านในแผนแล้ว", "Planned house saved"));
  const remove = async () => {
    const ok = await api.save({ ...api.scene, plans: api.scene.plans.map((x) => (x.id === p.id ? { ...x, deleted_at: new Date().toISOString() } : x)) }, t(`ย้าย “${p.name}” ไปถังขยะแล้ว`, "Moved to trash"));
    if (ok) onDeleted();
  };
  const request = () => {
    const owner = p.owner ? ` · คนรับผิดชอบ ${p.owner.name}` : "", due = p.due ? ` · อยากได้ภายใน ${p.due}` : "";
    const links = p.links.map((l) => FLOW_NODES[l]?.label ?? api.scene.plans.find((x) => x.id === l)?.name ?? l).join(", ");
    const text = [`ขอให้ทำระบบ “${p.name}”${owner}${due}`, p.note ? `รายละเอียด: ${p.note}` : "", links ? `เชื่อมกับ: ${links}` : ""].filter(Boolean).join(" — ");
    basket.add([{ kind: "p", ref: p.id, label: p.name, text }]);
    toast.success(t("ใส่ตะกร้า “อยากแก้อะไร” แล้ว — กดปุ่มตะกร้าบนหน้าเพื่อสร้าง prompt", "Added to the request basket — open the basket to build the prompt"));
  };
  return (
    <div className="space-y-3 text-[13px]">
      <div className="grid gap-2 sm:grid-cols-2">
        <label><span className={lbl}>{t("ชื่อบ้าน (ระบบที่อยากได้)", "Name (system you want)")}</span><input className={inp} disabled={!edit} value={p.name} maxLength={80} onChange={(e) => setP({ ...p, name: e.target.value })} /></label>
        <label><span className={lbl}>{t("ชื่ออังกฤษ (ไม่ใส่ก็ได้)", "English name (optional)")}</span><input className={inp} disabled={!edit} value={p.name_en ?? ""} maxLength={80} onChange={(e) => setP({ ...p, name_en: e.target.value || undefined })} /></label>
      </div>
      <label className="block"><span className={lbl}>{t("รายละเอียด / ทำอะไร แล้วไปต่ออะไร", "Details / what happens next")}</span>
        <textarea className={`${inp} h-24 py-2`} disabled={!edit} value={p.note ?? ""} maxLength={600} onChange={(e) => setP({ ...p, note: e.target.value || undefined })} />
      </label>
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <span className={lbl}>{t("คนรับผิดชอบ", "Owner")}</span>
          {edit ? <UserPicker value={p.owner ? { id: p.owner.id, name: p.owner.name } as UserPickerValue : null} placeholder={t("เลือกคน…", "Pick a person…")}
            onChange={(u) => setP({ ...p, owner: u?.id ? { id: u.id, name: u.name } : null })} />
            : <div className="h-9 flex items-center text-slate-700">{p.owner?.name ?? "—"}</div>}
        </div>
        <label><span className={lbl}>{t("วันที่อยากได้", "Wanted by")}</span><input type="date" className={inp} disabled={!edit} value={p.due ?? ""} onChange={(e) => setP({ ...p, due: e.target.value || undefined })} /></label>
      </div>
      <div>
        <span className={lbl}>{t("สถานะ", "Status")}</span>
        <div className="flex flex-wrap gap-1.5">
          {PLAN_STATUSES.map((s) => (
            <button key={s} type="button" disabled={!edit} onClick={() => setP({ ...p, status: s })}
              className={`h-8 px-3 text-[12.5px] rounded-lg border ${p.status === s ? PLAN_STATUS_META[s].cls + " font-medium" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
              {t(PLAN_STATUS_META[s].th, PLAN_STATUS_META[s].en)}
            </button>
          ))}
          <span className="self-center text-[11px] text-slate-400">{t("แผน → กำลังทำ → ใช้งานอยู่", "Plan → Building → Live")}</span>
        </div>
      </div>
      <div>
        <span className={lbl}>{t("ต่อทางไปบ้าน (หรือลากปุ่ม + บนบ้านในโหมดวางแผน)", "Connect to (or drag the + knob in plan mode)")}</span>
        <div className="flex flex-wrap gap-1.5">
          {others.map((o) => {
            const on = p.links.includes(o.id);
            return <button key={o.id} type="button" disabled={!edit} onClick={() => setP({ ...p, links: on ? p.links.filter((l) => l !== o.id) : [...p.links, o.id] })}
              className={`h-7 px-2 text-[12px] rounded-full border ${on ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>{on ? "✓ " : ""}{o.name}</button>;
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
        <button type="button" onClick={request} className="mt-2 h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"><Icon value="i:send" size={14} />{t("ขอให้ทำ", "Request it")}</button>
        {edit && <button type="button" onClick={() => void remove()} className="mt-2 h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"><Icon value="i:trash" size={14} />{t("ลบ (ถังขยะ)", "Delete (trash)")}</button>}
        {edit && <button type="button" disabled={!dirty || api.saving || !p.name.trim()} onClick={() => void save()} className="mt-2 ml-auto h-9 px-4 rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">{api.saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>}
      </div>
    </div>
  );
}
