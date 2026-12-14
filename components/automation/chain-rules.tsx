"use client";
/**
 * ⚡ แท็บ "กฎอัตโนมัติ" ของหน้าระบบอัตโนมัติ (/master/automation · เจ้าของเลือก 2026-12-13 ข้อ 1-6)
 *   ซ้าย = รายการกฎ (กรองตามเอกสาร / ถังขยะ) · ขวา = ตั้งกฎ:
 *     เมื่อ (หลายเหตุการณ์ · หรือ) → ถ้า (หลายเงื่อนไข · และ/หรือ · ช่องของใบนี้/ใบที่ผูกกัน/ทุกใบครบ) → ให้ทำ (หลายอย่าง ลากเรียงลำดับ · แต่ละอย่างรอยืนยัน/ทำเลย)
 *   ลองกฎ = เอกสารจริง 30 วันล่าสุด ไม่แก้ข้อมูล (กี่ใบเข้า · กี่ใบไม่ผ่านข้อไหน · แต่ละใบจะเกิดอะไร/ข้ามเพราะอะไร)
 *   บันทึก: กฎที่อาจวนกัน = เตือนก่อน (ConfirmDialog) · ลบ = ถังขยะ 30 วัน (กู้คืนได้) · ทุกการบันทึกมีปุ่มย้อนกลับ (useFlowSteps)
 *   กฎเก็บใน scene.chains ของ /api/flow-map/steps · กติกา lib/automation-chain · ตัวทำงาน lib/automation-chain-server
 *   ใช้ของกลาง: ListDetailLayout · Choice · ToggleSwitch · ConfirmDialog · DragHandle/useDragReorder · UserPicker · Icon · useT · useToast · apiFetch
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ListDetailLayout, ListDetailBody, ListDetailFooter, ldItem } from "@/components/list-detail-layout";
import { Choice, type ChoiceOption } from "@/components/choice";
import { ToggleSwitch } from "@/components/toggle-switch";
import { ConfirmDialog } from "@/components/modal";
import { useDragReorder, DragHandle, moveItem } from "@/components/sortable-list";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { EV_DOCS, EV_DOC_KEYS, isEvDoc, type EvDoc } from "@/lib/doc-events";
import {
  CHAIN_ACT_TYPES, isMoveDoc, CHAIN_LIMITS, WAIT_PRESETS, WORK_HOURS, actionLabel, chainDocsOf, chainLabel, chainLoop, chainProblems, newActId, startLabels, templatesFor,
  type ChainAction, type ChainActType, type ChainCond, type ChainRule, type ChainTemplate, type ChainTime,
} from "@/lib/automation-chain";
import type { FlowStepsApi } from "@/components/flow-map/steps/use-flow-steps";
import { ActionCard, CondRow, EventCard, blankAction, commonFields, commonLinked, inp, type Opts } from "./chain-parts";

const newId = () => `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
type Txt = { th: string; en: string };
type TryDoc = { doc: EvDoc; id: string; no: string; pass: boolean; failed: Txt[]; acts: { act: string; ok: boolean; text: Txt }[]; from_status?: boolean };
type TryResult = { sources: number; pass: number; fail: number; docs: TryDoc[]; more: number; notes: Txt[] };

/** embedded = อยู่ในป๊อป (ป๊อปขั้นงาน) — ไม่อ่าน ?doc/?rule จากลิงก์ ใช้ initialDoc/initialRule แทน · initialRule "new" = เปิดกฎใหม่เลย */
export function ChainRules({ api, embedded, initialDoc, initialRule, onDone }: { api: FlowStepsApi; embedded?: boolean; initialDoc?: EvDoc; initialRule?: string; onDone?: () => void }) {
  const t = useT();
  const toast = useToast();
  const tx = (x: Txt) => t(x.th, x.en);
  const [filter, setFilter] = useState<EvDoc | "all" | "trash">(initialDoc ?? "all");
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState<ChainRule | null>(null);
  const [tried, setTried] = useState<TryResult | null>(null);
  const [trying, setTrying] = useState(false);
  const [loopAsk, setLoopAsk] = useState<string[] | null>(null);
  const [opts, setOpts] = useState<Opts | null>(null);
  const [tryTab, setTryTab] = useState<"pass" | "fail">("pass");
  const chains = useMemo(() => api.scene.chains ?? [], [api.scene.chains]);
  const shown = chains.filter((c) => (filter === "trash" ? !!c.deleted_at : !c.deleted_at && (filter === "all" || c.when.some((w) => w.doc === filter) || c.time?.doc === filter || c.then.some((a) => a.type === "status" && a.doc === filter))));
  const usedDocs = EV_DOC_KEYS.filter((d) => d === filter || chains.some((c) => !c.deleted_at && (c.when.some((w) => w.doc === d) || c.time?.doc === d)));
  // ?doc=mo (มาจากป๊อปขั้นงานของเส้นทางงาน) = กรองเอกสารนั้นไว้ก่อน
  useEffect(() => { if (embedded) return; const d = new URLSearchParams(window.location.search).get("doc"); if (isEvDoc(d)) setFilter(d); }, [embedded]);
  // ?rule=<id> = เปิดกฎนั้นเลย (ครั้งเดียวหลังโหลดกฎ)
  const [wantRule, setWantRule] = useState<string | null>(() => (embedded ? (initialRule ?? null) : typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("rule")));
  useEffect(() => {
    if (!wantRule) return;
    if (wantRule === "new") { setWantRule(null); create(); return; }
    const r = chains.find((x) => x.id === wantRule); if (r) { setActive(r.id); setDraft(r); setWantRule(null); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantRule, chains]);

  useEffect(() => {
    let off = false;
    apiFetch("/api/flow-map/alerts").then((r) => r.json()).then((j) => { if (!off && j?.data && !Array.isArray(j.data)) setOpts(j.data); }).catch(() => {});
    return () => { off = true; };
  }, []);

  const set = (p: Partial<ChainRule>) => { if (draft) { setDraft({ ...draft, ...p }); setTried(null); } };
  const open = (id: string | null) => { setActive(id); setTried(null); setDraft(id ? (chains.find((c) => c.id === id) ?? null) : null); };
  const create = () => {
    const r: ChainRule = { id: newId(), title: "", on: false, when: [isEvDoc(filter) ? { doc: filter, kind: "create" } : { doc: "mo", kind: "status", to: "done" }], if: { join: "and", items: [] }, then: [blankAction(isEvDoc(filter) ? "notify" : "status", [isEvDoc(filter) ? filter : "mo"], newActId())] };
    setActive(r.id); setDraft(r); setTried(null); if (filter === "trash") setFilter("all");
  };
  const isNew = !!draft && !chains.some((c) => c.id === draft.id);
  const problems = draft ? chainProblems(draft, chains, t) : [];
  const docs = draft ? chainDocsOf(draft) : [];
  const tplDoc: EvDoc = isEvDoc(filter) ? filter : (draft?.when[0]?.doc ?? draft?.time?.doc ?? "mo");
  const applyTemplate = (x: ChainTemplate) => { if (!draft) return; const m = x.make(tplDoc); setDraft({ ...draft, ...m, if: m.if, then: m.then, time: m.time, wait: m.wait, limits: m.limits }); setTried(null); };
  const setTime = (tm: ChainTime | undefined) => draft && set({ time: tm });
  const loopOf = (r: ChainRule) => chainLoop(chains.some((c) => c.id === r.id) ? chains.map((c) => (c.id === r.id ? r : c)) : [...chains, r]);
  const loop = draft && draft.on ? loopOf(draft) : [];

  const doSave = async (r: ChainRule, msg: string) => {
    const at = new Date().toISOString();
    const next = { ...api.scene, chains: chains.some((c) => c.id === r.id) ? chains.map((c) => (c.id === r.id ? { ...r, updated_at: at } : c)) : [...chains, { ...r, updated_at: at }] };
    const ok = await api.save(next, msg);
    if (ok) setDraft({ ...r });
    return ok;
  };
  const save = () => {
    if (!draft) return;
    if (loop.length) { setLoopAsk(loop.map((r) => r.title || chainLabel(r, t))); return; }
    void doSave(draft, t("บันทึกกฎแล้ว", "Rule saved"));
  };
  const tryRule = async () => {
    if (!draft) return;
    setTrying(true);
    try {
      const j = await apiFetch("/api/automation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "dry", rule: draft }) }).then((r) => r.json());
      if (j?.error) throw new Error(j.error);
      setTried(j.data as TryResult);
      setTryTab((j.data as TryResult).pass ? "pass" : "fail");
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลองกฎไม่สำเร็จ", "Couldn't test the rule")); }
    finally { setTrying(false); }
  };

  // ── แก้ส่วนต่าง ๆ ──
  const setWhen = (i: number, w: ChainRule["when"][number]) => draft && set({ when: draft.when.map((x, j) => (j === i ? w : x)) });
  const addWhen = () => draft && set({ when: [...draft.when, { doc: draft.when[draft.when.length - 1]?.doc ?? "mo", kind: "create" }] });
  const setCond = (i: number, c: ChainCond) => draft && set({ if: { ...draft.if, items: draft.if.items.map((x, j) => (j === i ? c : x)) } });
  const addCond = () => {
    if (!draft) return;
    const [col, f] = commonFields(docs)[0] ?? [];
    if (!col || !f) { toast.error(t("เอกสารใน “เมื่อ” ไม่มีช่องที่ใช้ร่วมกัน", "The “When” documents share no fields")); return; }
    set({ if: { ...draft.if, items: [...draft.if.items, { type: "field", col, op: f.type === "money" || f.type === "num" ? "gt" : f.type === "status" ? "eq" : "not_empty", value: "" }] } });
  };
  const setAct = (i: number, a: ChainAction) => draft && set({ then: draft.then.map((x, j) => (j === i ? a : x)) });
  const addAct = (type: ChainActType) => draft && set({ then: [...draft.then, blankAction(type, docs, newActId())] });
  const { rowProps, handleProps, rowCls } = useDragReorder((from, to) => { if (draft) set({ then: moveItem(draft.then, from, to) }); });

  const ro = !api.canEdit;
  const docOpt = (d: EvDoc) => t(EV_DOCS[d].th, EV_DOCS[d].en);

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1.5 p-2">
      <select className={inp} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label={t("กรองตามเอกสาร", "Filter by document")}>
        <option value="all">{t("ทุกเอกสาร", "All documents")}</option>
        {usedDocs.map((d) => <option key={d} value={d}>{docOpt(d)}</option>)}
        <option value="trash">{t("ถังขยะ", "Trash")}</option>
      </select>
      {!ro && <button type="button" onClick={create} className="h-9 px-3 ml-auto inline-flex items-center gap-1 rounded-lg bg-amber-500 text-white text-[13px] hover:bg-amber-600"><Icon value="i:plus" size={14} />{t("เพิ่มกฎ", "Add rule")}</button>}
    </div>
  );

  const list = (
    <div className="divide-y divide-slate-100">
      {isNew && draft && (
        <button type="button" {...ldItem(draft.id)} onClick={() => setActive(draft.id)} className="w-full text-left px-3 py-2.5 bg-amber-50">
          <div className="text-[13px] font-medium text-amber-800">{t("กฎใหม่ (ยังไม่บันทึก)", "New rule (unsaved)")}</div>
        </button>
      )}
      {shown.length === 0 && !isNew && (
        <div className="p-6 text-center text-[13px] text-slate-500">
          <Icon value="i:bolt" size={22} className="mx-auto mb-1 text-amber-400" />
          {filter === "trash" ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีกฎ — กด “เพิ่มกฎ” เช่น ใบสั่งผลิตปิดครบ → ใบสั่งขายส่งแล้ว + แจ้งฝ่ายขาย", "No rules yet — press “Add rule”, e.g. all production orders done → sales order shipped + tell sales")}
        </div>
      )}
      {shown.map((c) => {
        const bad = chainProblems(c, chains, t).length > 0;
        const autoN = c.then.filter((a) => a.mode === "auto").length;
        return (
          <button key={c.id} type="button" {...ldItem(c.id)} onClick={() => open(c.id)}
            className={`w-full text-left px-3 py-2.5 hover:bg-amber-50/50 ${active === c.id ? "bg-amber-50" : ""}`}>
            <div className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full shrink-0 ${c.deleted_at || !c.on ? "bg-slate-300" : bad ? "bg-amber-400" : "bg-emerald-500"}`} aria-hidden />
              <span className="text-[13px] font-medium text-slate-800 truncate">{c.title ? t(c.title, c.title_en || c.title) : chainLabel(c, t)}</span>
            </div>
            <div className="mt-0.5 text-[12px] text-slate-500 truncate">{startLabels(c, t).join(t(" หรือ ", " or "))}</div>
            <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
              {c.then.slice(0, 4).map((a) => <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-600"><Icon value={CHAIN_ACT_TYPES[a.type].icon} size={11} />{actionLabel(a, t)}</span>)}
              {c.then.length > 4 && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-500">+{c.then.length - 4}</span>}
              {autoN > 0 && <span className="rounded-full px-2 py-0.5 bg-emerald-100 text-emerald-800">{t(`ทำเลย ${autoN}`, `${autoN} automatic`)}</span>}
              {!c.on && !c.deleted_at && <span className="rounded-full px-2 py-0.5 bg-slate-100 text-slate-600">{t("ปิดอยู่", "Off")}</span>}
              {c.deleted_at && <span className="rounded-full px-2 py-0.5 bg-slate-100 text-slate-600">{t("ในถังขยะ", "In trash")}</span>}
            </div>
          </button>
        );
      })}
    </div>
  );

  const addBtn = "h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-dashed border-amber-300 text-amber-800 text-[12.5px] hover:bg-amber-50";
  const detail = draft ? (
    <>
      <ListDetailBody>
        <div className="space-y-3 text-[13px]">
          {isNew && !ro && (
            <div className="rounded-xl border border-sky-100 bg-sky-50/50 p-2.5 space-y-1.5">
              <div className="text-[12px] font-medium text-sky-900 flex items-center gap-1"><Icon value="i:sparkles" size={13} />{t("เริ่มจากแบบสำเร็จ (กดแล้วแก้ต่อได้)", "Start from a ready-made rule (edit after)")}</div>
              <div className="flex flex-wrap gap-1.5">
                {templatesFor(tplDoc).map((x) => <button key={x.id} type="button" onClick={() => applyTemplate(x)} className="h-8 px-2.5 rounded-full border border-sky-200 bg-white text-[12.5px] text-sky-900 hover:bg-sky-50">{t(x.th, x.en)}</button>)}
              </div>
            </div>
          )}
          {draft.converted && <div className="rounded-lg bg-sky-50 px-3 py-2 text-[12px] text-sky-900"><Icon value="i:info-circle" size={13} className="inline mr-1" />{t(draft.converted, "Converted from an old-style rule (1 event → 1 status change) — works the same")}</div>}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block"><span className="text-[12px] text-slate-500">{t("ชื่อกฎ (ไม่ใส่ = ตั้งให้เอง)", "Rule name (blank = automatic)")}</span>
              <input className={`${inp} w-full`} disabled={ro} value={draft.title} placeholder={chainLabel(draft, t).slice(0, 80)} onChange={(e) => set({ title: e.target.value })} /></label>
            <label className="block"><span className="text-[12px] text-slate-500">{t("ชื่ออังกฤษ", "English name")}</span>
              <input className={`${inp} w-full`} disabled={ro} value={draft.title_en ?? ""} onChange={(e) => set({ title_en: e.target.value || undefined })} /></label>
          </div>

          <Section n={1} title={t("เมื่อ", "When")} note={t("เกิดเหตุการณ์ใดเหตุการณ์หนึ่ง", "any one of these happens")} icon="i:bolt">
            {draft.when.map((w, i) => (
              <div key={i} className="space-y-1.5">
                {i > 0 && <div className="text-center text-[11.5px] font-medium text-amber-700">{t("— หรือ —", "— or —")}</div>}
                <EventCard ev={w} ro={ro} onChange={(e) => setWhen(i, e)} onRemove={draft.when.length > 1 || draft.time ? () => set({ when: draft.when.filter((_, j) => j !== i) }) : undefined} />
              </div>
            ))}
            {draft.time && <TimeCard tm={draft.time} ro={ro} onChange={setTime} onRemove={draft.when.length ? () => setTime(undefined) : undefined} first={!draft.when.length} />}
            {!ro && (
              <div className="flex flex-wrap gap-1.5">
                {draft.when.length < CHAIN_LIMITS.when && <button type="button" onClick={addWhen} className={addBtn}><Icon value="i:plus" size={13} />{draft.when.length ? t("หรือ เมื่อ…", "Or when…") : t("เมื่อ (เหตุการณ์)…", "When (event)…")}</button>}
                {!draft.time && <button type="button" onClick={() => setTime({ kind: "idle", doc: tplDoc, days: 3 })} className={addBtn}><Icon value="i:clock" size={13} />{t("เริ่มจากเวลา…", "Start from time…")}</button>}
              </div>
            )}
          </Section>

          <Section n={2} title={t("ถ้า", "If")} note={draft.if.items.length ? undefined : t("ไม่ใส่ = ทุกใบผ่าน", "none = every document passes")} icon="i:filter">
            {draft.if.items.length > 1 && (
              <Choice use="one" label={t("ต้องผ่าน", "Must pass")} value={draft.if.join} disabled={ro} onChange={(j) => set({ if: { ...draft.if, join: j } })}
                options={[{ key: "and", label: "ทุกข้อ (และ)", label_en: "All (AND)" }, { key: "or", label: "ข้อใดข้อหนึ่ง (หรือ)", label_en: "Any (OR)" }] as ChoiceOption<"and" | "or">[]} />
            )}
            {draft.if.items.map((c, i) => (
              <div key={i} className="space-y-1">
                {i > 0 && <div className="text-[11.5px] font-medium text-slate-500 pl-1">{draft.if.join === "and" ? t("และ", "AND") : t("หรือ", "OR")}</div>}
                <CondRow c={c} docs={docs} ro={ro} onChange={(x) => setCond(i, x)} onRemove={() => set({ if: { ...draft.if, items: draft.if.items.filter((_, j) => j !== i) } })} />
              </div>
            ))}
            {!ro && draft.if.items.length < CHAIN_LIMITS.conds && <button type="button" onClick={addCond} className={addBtn}><Icon value="i:plus" size={13} />{t("เพิ่มเงื่อนไข", "Add condition")}</button>}
            {commonLinked(docs).length === 0 && docs.length > 0 && <div className="text-[11.5px] text-slate-400">{t("เงื่อนไขจากใบที่ผูกกัน / ทุกใบครบ ใช้ได้กับ ใบเสนอราคา · ใบสั่งขาย · ใบขาย · ใบสั่งผลิต · ใบส่งของ · ใบวางบิล", "Linked-document conditions work with quotations, sales orders, invoices, production orders, delivery notes, billing notes")}</div>}
          </Section>

          <Section n={3} title={t("รอก่อน", "Wait first")} note={t("ไม่บังคับ", "optional")} icon="i:hourglass">
            <div className="flex flex-wrap items-center gap-3">
              <select className={inp} disabled={ro} value={draft.wait?.minutes ?? 0} aria-label={t("รอก่อนทำ", "Wait before acting")}
                onChange={(e) => { const m = Number(e.target.value); set({ wait: m > 0 ? { minutes: m, cancel_if_changed: draft.wait?.cancel_if_changed ?? true } : undefined }); }}>
                {WAIT_PRESETS.map((w) => <option key={w.minutes} value={w.minutes}>{t(w.th, w.en)}</option>)}
                {draft.wait && !WAIT_PRESETS.some((w) => w.minutes === draft.wait!.minutes) && <option value={draft.wait.minutes}>{t(`รอ ${draft.wait.minutes} นาที`, `Wait ${draft.wait.minutes} min`)}</option>}
              </select>
              {draft.wait && <label className="inline-flex items-center gap-1.5 text-[12.5px]"><input type="checkbox" disabled={ro} checked={draft.wait.cancel_if_changed} onChange={(e) => set({ wait: { ...draft.wait!, cancel_if_changed: e.target.checked } })} />{t("ยกเลิกถ้าระหว่างรอสถานะใบเปลี่ยน", "Cancel if the status changes while waiting")}</label>}
            </div>
          </Section>

          <Section n={4} title={t("ให้ทำ", "Then do")} note={t("ทำตามลำดับ · ลากเพื่อเรียง · อันหนึ่งพังไม่ล้มอันอื่น", "in order · drag to reorder · one failing won't stop the rest")} icon="i:list-check">
            {draft.then.map((a, i) => (
              <div key={a.id} {...rowProps(i)} className={rowCls(i)}>
                <ActionCard a={a} n={i + 1} docs={docs} opts={opts} ro={ro} onChange={(x) => setAct(i, x)} onRemove={() => set({ then: draft.then.filter((_, j) => j !== i) })}
                  drag={!ro && draft.then.length > 1 ? <DragHandle {...handleProps(i)} title={t("ลากเพื่อเรียงลำดับ", "Drag to reorder")} /> : undefined} />
              </div>
            ))}
            {!ro && draft.then.length < CHAIN_LIMITS.then && (
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(CHAIN_ACT_TYPES) as ChainActType[]).filter((k) => k !== "move" || (docs.length > 0 && docs.every(isMoveDoc))).map((k) => (
                  <button key={k} type="button" onClick={() => addAct(k)} className={addBtn}><Icon value={CHAIN_ACT_TYPES[k].icon} size={13} />{t(CHAIN_ACT_TYPES[k].th, CHAIN_ACT_TYPES[k].en)}</button>
                ))}
              </div>
            )}
            {draft.then.some((a) => a.mode === "auto") && (
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
                {draft.owner && !isNew
                  ? t(`“ทำเลย” ทำในนาม ${draft.owner.name} (คนบันทึกกฎล่าสุด) — ทำได้เฉพาะที่คนนี้มีสิทธิ์`, `“Do now” runs as ${draft.owner.name} (last saved the rule) — only what they're allowed to do`)
                  : t("“ทำเลย” ทำในนามคุณ (คนกดบันทึก) — ทำได้เฉพาะที่คุณมีสิทธิ์", "“Do now” runs as you (who saves it) — only what you're allowed to do")}
              </div>
            )}
          </Section>

          <Section n={5} title={t("ข้อจำกัด", "Limits")} note={t("ไม่บังคับ", "optional")} icon="i:shield-check">
            <div className="flex flex-col gap-1.5 text-[12.5px]">
              {([["once", t("ทำครั้งเดียวต่อใบ (ใบเดิมไม่ทำซ้ำ)", "Once per document (never repeats on the same one)")],
                ["work_hours", t(`ทำเฉพาะเวลาทำงาน (จ.-ส. ${WORK_HOURS.from}:00-${WORK_HOURS.to}:00 · นอกเวลา = เลื่อนไปเช้าวันทำงานถัดไป)`, `Only during work hours (Mon-Sat ${WORK_HOURS.from}:00-${WORK_HOURS.to}:00 · otherwise next working morning)`)],
                ["notify_fail", t("ถ้าทำไม่สำเร็จ แจ้งเจ้าของกฎในระบบ", "If something fails, notify the rule owner in-app")]] as const).map(([k, label]) => (
                <label key={k} className="inline-flex items-start gap-1.5"><input type="checkbox" className="mt-0.5" disabled={ro} checked={!!draft.limits?.[k]}
                  onChange={(e) => { const l = { ...(draft.limits ?? {}), [k]: e.target.checked || undefined }; set({ limits: Object.values(l).some(Boolean) ? l : undefined }); }} />{label}</label>
              ))}
            </div>
          </Section>

          <div className="text-[12px] text-slate-500">{t(`ระบบเช็กทุก 5 นาที · ทุกอย่างลงประวัติ · กันวน: ผลของกฎไปต่อกฎอื่นได้ไม่เกิน ${CHAIN_LIMITS.depth} ทอด และใบเดียวกันไม่ทำซ้ำในรอบเดียว`, `Checked every 5 minutes · everything is logged · loop guard: at most ${CHAIN_LIMITS.depth} chained steps, same document not repeated in one round`)}</div>
          {problems.length > 0 && <ul className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900 list-disc pl-6">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          {loop.length > 0 && (
            <div className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] text-rose-900">
              <b>{t("ระวังวนกัน:", "Possible loop:")}</b> {loop.map((r) => r.title || chainLabel(r, t)).join(" → ")} → …
              <div className="text-rose-700">{t("ผลของกฎเหล่านี้ไปเรียกกันเองได้ — ระบบจะหยุดเองเมื่อครบทอด แต่ควรแก้หรือปิดกฎใดกฎหนึ่ง", "These rules can trigger each other — the system stops after the limit, but better change or turn one off")}</div>
            </div>
          )}

          {tried && <TryPanel r={tried} rule={draft} tab={tryTab} setTab={setTryTab} tx={tx} />}
        </div>
      </ListDetailBody>
      <ListDetailFooter>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={trying} onClick={() => void tryRule()}
            className="h-9 px-3 inline-flex items-center gap-1 rounded-lg border border-slate-200 text-[13px] hover:bg-slate-50 disabled:opacity-50"><Icon value="i:player-play" size={14} />{trying ? t("กำลังลอง…", "Testing…") : t("ลองกฎ (30 วัน)", "Test (30 days)")}</button>
          {!ro && !draft.deleted_at && (<>
            <ToggleSwitch on={draft.on} onChange={(v) => set({ on: v })} label={t("เปิดใช้", "On")} size="sm" />
            <button type="button" disabled={api.saving || (draft.on && problems.length > 0)} onClick={save}
              className="h-9 px-4 ml-auto rounded-lg bg-amber-500 text-white text-[13px] hover:bg-amber-600 disabled:opacity-50">{t("บันทึก", "Save")}</button>
            {!isNew && <button type="button" disabled={api.saving} onClick={async () => { if (await doSave({ ...draft, on: false, deleted_at: new Date().toISOString() }, t("ย้ายกฎไปถังขยะแล้ว", "Rule moved to trash"))) { open(null); onDone?.(); } }}
              className="h-9 px-3 rounded-lg border border-rose-200 text-rose-700 text-[13px] hover:bg-rose-50 disabled:opacity-50">{t("ลบ", "Delete")}</button>}
          </>)}
          {!ro && draft.deleted_at && (
            <button type="button" disabled={api.saving} onClick={() => { const { deleted_at: _d, ...rest } = draft; void _d; void doSave({ ...rest, on: false }, t("กู้คืนกฎแล้ว (ปิดไว้ก่อน)", "Rule restored (off)")); }}
              className="h-9 px-4 ml-auto rounded-lg bg-amber-500 text-white text-[13px] hover:bg-amber-600 disabled:opacity-50">{t("กู้คืน", "Restore")}</button>
          )}
        </div>
      </ListDetailFooter>
    </>
  ) : null;

  const loopDlg = (
    <ConfirmDialog open={!!loopAsk} onClose={() => setLoopAsk(null)} variant="danger" title={t("กฎเหล่านี้อาจวนกัน", "These rules may loop")}
      message={t(`${(loopAsk ?? []).join(" → ")} → … ระบบจะหยุดเองหลัง ${CHAIN_LIMITS.depth} ทอด — บันทึกต่อไหม?`, `${(loopAsk ?? []).join(" → ")} → … The system stops after ${CHAIN_LIMITS.depth} steps — save anyway?`)}
      confirmText={t("บันทึกต่อ", "Save anyway")}
      onConfirm={() => { setLoopAsk(null); if (draft) void doSave(draft, t("บันทึกกฎแล้ว", "Rule saved")); }} />
  );
  // ในป๊อป: ตัวแก้อย่างเดียว (รายการกฎอยู่ในป๊อปขั้นงานแล้ว)
  if (embedded) return (
    <div className="flex h-full min-h-0 flex-col">
      {detail ?? <div className="p-8 text-center text-[13px] text-slate-500">{t("ไม่พบกฎนี้ (อาจถูกลบไปแล้ว)", "Rule not found (it may have been deleted)")}</div>}
      {loopDlg}
    </div>
  );
  return (
    <>
      <ListDetailLayout ids={shown.map((c) => c.id)} activeId={active} onActivate={open} storageKey="automation-chains" toolbar={toolbar} list={list} detail={detail}
        emptyDetail={<div className="p-8 text-center text-[13px] text-slate-500">{t("เลือกกฎทางซ้าย หรือกด “เพิ่มกฎ”", "Pick a rule on the left, or press “Add rule”")}</div>} />
      {loopDlg}
    </>
  );
}

/** เริ่มจากเวลา: ไม่เคลื่อนไหว X วัน / ทุกวันตามเวลา */
function TimeCard({ tm, ro, onChange, onRemove, first }: { tm: ChainTime; ro: boolean; onChange: (t: ChainTime | undefined) => void; onRemove?: () => void; first: boolean }) {
  const t = useT();
  return (
    <div className="relative rounded-xl border border-sky-200 bg-white p-2.5 space-y-2">
      {!first && <div className="text-center text-[11.5px] font-medium text-amber-700">{t("— หรือ —", "— or —")}</div>}
      {!ro && onRemove && <button type="button" aria-label={t("เอาเวลาออก", "Remove time")} onClick={onRemove} className="absolute right-1.5 top-1.5 h-7 w-7 inline-flex items-center justify-center rounded-full text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:x" size={13} /></button>}
      <div className="flex items-center gap-1.5 text-[13px] font-medium text-sky-900"><Icon value="i:clock" size={14} />{t("เริ่มจากเวลา", "Start from time")}</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block"><span className="text-[12px] text-slate-500">{t("เอกสาร", "Document")}</span>
          <select className={inp} disabled={ro} value={tm.doc} onChange={(e) => onChange({ ...tm, doc: e.target.value as EvDoc })}>
            {EV_DOC_KEYS.map((d) => <option key={d} value={d}>{t(EV_DOCS[d].th, EV_DOCS[d].en)}</option>)}
          </select></label>
        <label className="block"><span className="text-[12px] text-slate-500">{t("แบบ", "Kind")}</span>
          <select className={inp} disabled={ro} value={tm.kind} onChange={(e) => onChange(e.target.value === "daily" ? { kind: "daily", doc: tm.doc, at: "08:00" } : { kind: "idle", doc: tm.doc, days: 3 })}>
            <option value="idle">{t("ไม่มีความเคลื่อนไหว…วัน", "Untouched for… days")}</option>
            <option value="daily">{t("ทุกวัน ตามเวลา", "Every day at a time")}</option>
          </select></label>
        {tm.kind === "idle"
          ? <label className="block"><span className="text-[12px] text-slate-500">{t("กี่วัน", "Days")}</span><input className={`${inp} w-20`} type="number" min={1} max={90} disabled={ro} value={tm.days} onChange={(e) => onChange({ ...tm, days: Math.max(1, Math.min(90, Math.round(Number(e.target.value) || 1))) })} /></label>
          : <label className="block"><span className="text-[12px] text-slate-500">{t("เวลา", "Time")}</span><input className={`${inp} w-28`} type="time" disabled={ro} value={tm.at} onChange={(e) => onChange({ ...tm, at: e.target.value || "08:00" })} /></label>}
      </div>
      <div className="text-[11.5px] text-slate-500">{tm.kind === "idle"
        ? t("ใบที่ยังไม่ปิดและไม่มีใครแก้นานเกินนี้ · ระบบเช็กชั่วโมงละครั้ง · ใบเดิมทำอีกเมื่อมีคนแก้แล้วนิ่งอีกรอบ", "Open documents nobody edited for this long · checked hourly · repeats only after someone edits it and it goes quiet again")
        : t("วันละครั้งหลังเวลานี้ (เวลาไทย) กับใบที่ยังไม่ปิด — ใช้ “ถ้า” กรองให้เหลือใบที่ต้องการ", "Once a day after this time (Thai time) on open documents — use “If” to narrow down")}</div>
    </div>
  );
}

function Section({ n, title, note, icon, children }: { n: number; title: string; note?: string; icon: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-amber-100 bg-amber-50/30 p-2.5 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[12px] font-semibold text-white">{n}</span>
        <Icon value={icon} size={15} className="text-amber-600" />
        <b className="text-[14px] font-semibold text-slate-800">{title}</b>
        {note && <span className="text-[12px] text-slate-500">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function TryPanel({ r, rule, tab, setTab, tx }: { r: TryResult; rule: ChainRule; tab: "pass" | "fail"; setTab: (v: "pass" | "fail") => void; tx: (x: Txt) => string }) {
  const t = useT();
  const list = r.docs.filter((d) => (tab === "pass" ? d.pass : !d.pass));
  const actName = (id: string) => { const a = rule.then.find((x) => x.id === id); return a ? actionLabel(a, t) : id; };
  return (
    <div className="rounded-xl border border-slate-200 p-2.5 text-[12.5px] space-y-2">
      <div className="font-medium text-slate-700">{t(`ลองกับเอกสารจริง 30 วันล่าสุด: ${r.sources} ใบ`, `Tested on real documents from the last 30 days: ${r.sources}`)}</div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-emerald-50 px-3 py-2"><div className="text-[20px] font-semibold text-emerald-700">{r.pass}</div><div className="text-emerald-800">{t("ใบจะเข้ากฎ", "would trigger")}</div></div>
        <div className="rounded-lg bg-slate-50 px-3 py-2"><div className="text-[20px] font-semibold text-slate-600">{r.fail}</div><div className="text-slate-600">{t("ใบไม่ผ่านเงื่อนไข", "don't pass")}</div></div>
      </div>
      {r.notes.map((n, i) => <div key={i} className="text-[11.5px] text-sky-800">{tx(n)}</div>)}
      {r.sources > 0 && (
        <Choice use="section" value={tab} onChange={setTab} options={[{ key: "pass", label: `จะเข้ากฎ (${r.pass})`, label_en: `Trigger (${r.pass})` }, { key: "fail", label: `ไม่ผ่าน (${r.fail})`, label_en: `Don't pass (${r.fail})` }] as ChoiceOption<"pass" | "fail">[]} />
      )}
      <div className="divide-y divide-slate-100">
        {list.map((d) => (
          <div key={`${d.doc}|${d.id}`} className="py-1.5">
            <div className="flex flex-wrap items-center gap-1.5"><b className="font-medium text-slate-800">{d.no}</b><span className="text-slate-400">{t(EV_DOCS[d.doc].th, EV_DOCS[d.doc].en)}</span>{d.from_status && <span className="text-[11px] text-sky-700">{t("(จากสถานะตอนนี้)", "(current status)")}</span>}</div>
            {d.pass ? d.acts.map((a) => (
              <div key={a.act} className={`flex gap-1.5 pl-2 ${a.ok ? "text-emerald-800" : "text-amber-800"}`}>
                <Icon value={a.ok ? "i:check" : "i:player-skip-forward"} size={12} className="mt-0.5 shrink-0" />
                <span className="min-w-0 break-words"><span className="text-slate-500">{actName(a.act)}:</span> {tx(a.text)}</span>
              </div>
            )) : (
              <div className="pl-2 text-slate-500">{t("ไม่ผ่าน", "Failed")}: {d.failed.map(tx).join(" · ") || "—"}</div>
            )}
          </div>
        ))}
        {list.length === 0 && <div className="py-3 text-center text-slate-400">{r.sources === 0 ? t("ยังไม่มีเอกสารที่เข้า “เมื่อ” ใน 30 วัน — กฎจะเริ่มทำงานเมื่อมีเหตุการณ์ใหม่", "No documents matched “When” in 30 days — the rule starts on new events") : t("ไม่มีรายการ", "Nothing here")}</div>}
        {r.more > 0 && <div className="py-1.5 text-[11.5px] text-slate-400">{t(`…และอีก ${r.more} ใบ (นับรวมในตัวเลขด้านบนแล้ว)`, `…and ${r.more} more (counted above)`)}</div>}
      </div>
      <div className="text-[11.5px] text-slate-400">{t("ลองเฉย ๆ ไม่ได้เปลี่ยน/ส่งอะไร · ใช้จริงจะทำเฉพาะเหตุการณ์ที่เกิดหลังเปิดกฎ", "Test only — nothing changed or sent · live, it only acts on events after the rule is on")}</div>
    </div>
  );
}
