"use client";
/**
 * ⚡ แท็บ "สถานะต่อกัน" ของหน้าระบบอัตโนมัติ (/master/automation · เจ้าของเลือก 2026-12-12 แบบ A + ข้อ 1-5)
 *   ซ้าย = รายการกฎ (กรองตามเอกสาร) · ขวา = ตั้งกฎ: เมื่อ [เอกสาร][สถานะ] · รอทุกใบ · ให้ [เอกสารที่ผูก][สถานะ] · แบบ รอยืนยัน/ทำให้เลย
 *   ลองกฎ = ดูใบจริงที่จะโดน (ไม่ทำจริง) · ลบ = ถังขยะ 30 วัน (กู้คืนได้) · ทุกการบันทึกมีปุ่มย้อนกลับ (useFlowSteps)
 *   กฎเก็บใน scene.chains ของ /api/flow-map/steps (ตัวเดียวกับกฎเส้นทางงาน) · กติกา lib/automation-chain
 *   ใช้ของกลาง: ListDetailLayout · Icon · useT · useToast · apiFetch · useFlowSteps
 */
import { useMemo, useState, type ReactNode } from "react";
import { ListDetailLayout, ListDetailBody, ListDetailFooter, ldItem } from "@/components/list-detail-layout";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import {
  CHAIN_DOCS, CHAIN_DOC_KEYS, CHAIN_TARGETS, chainLabel, chainProblems, chainTarget, linkedDocs,
  type ChainDoc, type ChainRule,
} from "@/lib/automation-chain";
import type { FlowStepsApi } from "@/components/flow-map/steps/use-flow-steps";

const inp = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-[13px] focus:outline-none focus:border-amber-400";
const newId = () => `c_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
type Plan = { sources: number; go: { no: string; status: string }[]; already: number; blocked: { no: string; why?: string }[]; waiting: number };

export function ChainRules({ api }: { api: FlowStepsApi }) {
  const t = useT();
  const toast = useToast();
  const [filter, setFilter] = useState<ChainDoc | "all" | "trash">("all");
  const [active, setActive] = useState<string | null>(null);
  const [draft, setDraft] = useState<ChainRule | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [trying, setTrying] = useState(false);
  const chains = useMemo(() => api.scene.chains ?? [], [api.scene.chains]);
  const shown = chains.filter((c) => (filter === "trash" ? !!c.deleted_at : !c.deleted_at && (filter === "all" || c.when.doc === filter || c.then.doc === filter)));
  const stName = (d: ChainDoc, s: string) => { const x = CHAIN_DOCS[d].statuses[s]; return x ? t(x.th, x.en) : s; };
  const docName = (d: ChainDoc) => t(CHAIN_DOCS[d].th, CHAIN_DOCS[d].en);

  const open = (id: string | null) => {
    setActive(id); setPlan(null);
    setDraft(id ? (chains.find((c) => c.id === id) ?? null) : null);
  };
  const create = () => {
    const r: ChainRule = { id: newId(), title: "", on: false, when: { doc: "mo", status: "done" }, all: true, then: { doc: "so", status: "shipped" }, mode: "confirm" };
    setActive(r.id); setDraft(r); setPlan(null); setFilter("all");
  };
  const isNew = draft && !chains.some((c) => c.id === draft.id);
  const problems = draft ? chainProblems(draft, chains, t) : [];

  const save = async (r: ChainRule, msg: string) => {
    const next = { ...api.scene, chains: chains.some((c) => c.id === r.id) ? chains.map((c) => (c.id === r.id ? { ...r, updated_at: new Date().toISOString() } : c)) : [...chains, { ...r, updated_at: new Date().toISOString() }] };
    const ok = await api.save(next, msg);
    if (ok) setDraft({ ...r });
    return ok;
  };
  const setWhenDoc = (doc: ChainDoc) => {
    if (!draft) return;
    const st = Object.keys(CHAIN_DOCS[doc].statuses)[0];
    const then = linkedDocs(doc).includes(draft.then.doc) ? draft.then : (() => { const d = linkedDocs(doc).find((x) => Object.keys(CHAIN_TARGETS[x]).length) ?? linkedDocs(doc)[0]; return { doc: d, status: Object.keys(CHAIN_TARGETS[d] ?? {})[0] ?? "" }; })();
    setDraft({ ...draft, when: { doc, status: st }, then }); setPlan(null);
  };
  const setThenDoc = (doc: ChainDoc) => {
    if (!draft) return;
    const st = Object.keys(CHAIN_TARGETS[doc])[0] ?? "";
    const tg = chainTarget(doc, st);
    setDraft({ ...draft, then: { doc, status: st }, mode: tg?.auto ? draft.mode : "confirm" }); setPlan(null);
  };
  const tryRule = async () => {
    if (!draft) return;
    setTrying(true);
    try {
      const j = await apiFetch("/api/automation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "dry", rule: draft }) }).then((r) => r.json());
      if (j?.error) throw new Error(j.error);
      setPlan(j.data as Plan);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ลองกฎไม่สำเร็จ", "Couldn't test the rule")); }
    finally { setTrying(false); }
  };

  const tg = draft ? chainTarget(draft.then.doc, draft.then.status) : undefined;
  const ro = !api.canEdit;

  const toolbar = (
    <div className="flex flex-wrap items-center gap-1.5 p-2">
      <select className={inp} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label={t("กรองตามเอกสาร", "Filter by document")}>
        <option value="all">{t("ทุกเอกสาร", "All documents")}</option>
        {CHAIN_DOC_KEYS.map((d) => <option key={d} value={d}>{docName(d)}</option>)}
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
          {filter === "trash" ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีกฎ — กด “เพิ่มกฎ” เช่น ใบสั่งผลิตปิดครบ → ใบสั่งขายส่งแล้ว", "No rules yet — press “Add rule”, e.g. all production orders done → sales order shipped")}
        </div>
      )}
      {shown.map((c) => {
        const bad = chainProblems(c, chains, t).length > 0;
        return (
          <button key={c.id} type="button" {...ldItem(c.id)} onClick={() => open(c.id)}
            className={`w-full text-left px-3 py-2.5 hover:bg-amber-50/50 ${active === c.id ? "bg-amber-50" : ""}`}>
            <div className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full shrink-0 ${c.deleted_at ? "bg-slate-300" : !c.on ? "bg-slate-300" : bad ? "bg-amber-400" : "bg-emerald-500"}`} aria-hidden />
              <span className="text-[13px] font-medium text-slate-800 truncate">{c.title ? t(c.title, c.title_en || c.title) : chainLabel(c, t)}</span>
            </div>
            <div className="mt-0.5 text-[12px] text-slate-500 truncate">
              {docName(c.when.doc)}{c.all ? t("ทุกใบ", " (all)") : ""} {stName(c.when.doc, c.when.status)} → {docName(c.then.doc)} {stName(c.then.doc, c.then.status)}
            </div>
            <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
              <span className={`rounded-full px-2 py-0.5 ${c.mode === "auto" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{c.mode === "auto" ? t("ทำให้เลย", "Automatic") : t("รอยืนยัน", "To confirm")}</span>
              {!c.on && !c.deleted_at && <span className="rounded-full px-2 py-0.5 bg-slate-100 text-slate-600">{t("ปิดอยู่", "Off")}</span>}
              {c.deleted_at && <span className="rounded-full px-2 py-0.5 bg-slate-100 text-slate-600">{t("ในถังขยะ", "In trash")}</span>}
            </div>
          </button>
        );
      })}
    </div>
  );

  const detail = draft ? (
    <>
      <ListDetailBody>
        <div className="space-y-3 text-[13px]">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block"><span className="text-[12px] text-slate-500">{t("ชื่อกฎ (ไม่ใส่ = ตั้งให้เอง)", "Rule name (blank = automatic)")}</span>
              <input className={`${inp} w-full`} disabled={ro} value={draft.title} placeholder={chainLabel(draft, t)} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
            <label className="block"><span className="text-[12px] text-slate-500">{t("ชื่ออังกฤษ", "English name")}</span>
              <input className={`${inp} w-full`} disabled={ro} value={draft.title_en ?? ""} onChange={(e) => setDraft({ ...draft, title_en: e.target.value || undefined })} /></label>
          </div>

          <Row label={t("เมื่อ", "When")}>
            <select className={inp} disabled={ro} value={draft.when.doc} onChange={(e) => setWhenDoc(e.target.value as ChainDoc)}>
              {CHAIN_DOC_KEYS.filter((d) => linkedDocs(d).length).map((d) => <option key={d} value={d}>{docName(d)}</option>)}
            </select>
            <span className="text-slate-500">{t("เปลี่ยนเป็น", "changes to")}</span>
            <select className={inp} disabled={ro} value={draft.when.status} onChange={(e) => { setDraft({ ...draft, when: { ...draft.when, status: e.target.value } }); setPlan(null); }}>
              {Object.keys(CHAIN_DOCS[draft.when.doc].statuses).map((s) => <option key={s} value={s}>{stName(draft.when.doc, s)}</option>)}
            </select>
          </Row>
          <Row label={t("ถ้า", "If")}>
            <label className="inline-flex items-center gap-1.5"><input type="checkbox" disabled={ro} checked={draft.all} onChange={(e) => { setDraft({ ...draft, all: e.target.checked }); setPlan(null); }} />
              {t(`รอให้${docName(draft.when.doc)}ทุกใบที่ผูกกับ${docName(draft.then.doc)}ใบเดียวกัน ถึงสถานะนี้ก่อน (ใบที่ยกเลิกไม่นับ)`, `Wait until every linked ${docName(draft.when.doc)} reaches this status (cancelled ones skipped)`)}</label>
          </Row>
          <Row label={t("ให้", "Then")}>
            <select className={inp} disabled={ro} value={draft.then.doc} onChange={(e) => setThenDoc(e.target.value as ChainDoc)}>
              {linkedDocs(draft.when.doc).filter((d) => Object.keys(CHAIN_TARGETS[d]).length).map((d) => <option key={d} value={d}>{docName(d)}</option>)}
            </select>
            <span className="text-slate-500">{t("เปลี่ยนเป็น", "changes to")}</span>
            <select className={inp} disabled={ro} value={draft.then.status} onChange={(e) => { const st = e.target.value; setDraft({ ...draft, then: { ...draft.then, status: st }, mode: chainTarget(draft.then.doc, st)?.auto ? draft.mode : "confirm" }); setPlan(null); }}>
              {Object.keys(CHAIN_TARGETS[draft.then.doc]).map((s) => <option key={s} value={s}>{stName(draft.then.doc, s)}</option>)}
            </select>
          </Row>
          {tg?.note && <div className="text-[12px] text-amber-800 pl-[52px]">{t(tg.note.th, tg.note.en)}</div>}
          <Row label={t("แบบ", "Mode")}>
            <label className="inline-flex items-center gap-1.5"><input type="radio" disabled={ro} checked={draft.mode === "confirm"} onChange={() => setDraft({ ...draft, mode: "confirm" })} />{t("ขึ้นการ์ดรอยืนยัน", "Card to confirm")}</label>
            <label className={`inline-flex items-center gap-1.5 ${tg?.auto ? "" : "opacity-40"}`}><input type="radio" disabled={ro || !tg?.auto} checked={draft.mode === "auto"} onChange={() => setDraft({ ...draft, mode: "auto" })} />
              {t("ทำให้เลย", "Do it automatically")}{tg?.revert ? t(" (ย้อนได้)", " (undoable)") : t(" (ย้อนอัตโนมัติไม่ได้)", " (no auto-undo)")}</label>
          </Row>
          {draft.mode === "auto" && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
              {draft.owner && chains.some((c) => c.id === draft.id)
                ? t(`ทำในนาม ${draft.owner.name} (คนบันทึกกฎล่าสุด) — ทำได้เฉพาะที่คนนี้มีสิทธิ์`, `Runs as ${draft.owner.name} (last saved the rule) — only what they're allowed to do`)
                : t("ทำในนามคุณ (คนกดบันทึก) — ทำได้เฉพาะที่คุณมีสิทธิ์", "Runs as you (who saves it) — only what you're allowed to do")}
            </div>
          )}
          <div className="text-[12px] text-slate-500">{t("เปลี่ยนผ่านกติกาสถานะเดิมของเอกสารนั้นเสมอ · ข้ามขั้นไม่ได้ = ไม่เปลี่ยน + แจ้งเหตุผล · ลงประวัติทุกครั้ง · ระบบเช็กทุก 5 นาที", "Always goes through the document's own status rules · can't skip = no change (with reason) · logged · checked every 5 minutes")}</div>
          {problems.length > 0 && <ul className="rounded-lg bg-amber-50 px-3 py-2 text-[12px] text-amber-900 list-disc pl-6">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}

          {plan && (
            <div className="rounded-lg border border-slate-200 p-2.5 text-[12.5px] space-y-1">
              <div className="font-medium text-slate-700">{t(`ลองกับ${docName(draft.when.doc)}ที่ “${stName(draft.when.doc, draft.when.status)}” ล่าสุด ${plan.sources} ใบ`, `Tested on the latest ${plan.sources} ${docName(draft.when.doc)} in “${stName(draft.when.doc, draft.when.status)}”`)}</div>
              <div className="text-emerald-700">{t(`จะเปลี่ยน ${plan.go.length} ใบ`, `Would change ${plan.go.length}`)}{plan.go.length ? `: ${plan.go.slice(0, 12).map((g) => g.no).join(", ")}${plan.go.length > 12 ? " …" : ""}` : ""}</div>
              <div className="text-slate-500">{t(`เป็นสถานะนั้นอยู่แล้ว ${plan.already} · รอใบอื่นครบ ${plan.waiting}`, `Already there ${plan.already} · waiting for others ${plan.waiting}`)}</div>
              {plan.blocked.length > 0 && <div className="text-amber-800">{t(`เปลี่ยนไม่ได้ ${plan.blocked.length} ใบ`, `Can't change ${plan.blocked.length}`)}: {plan.blocked.slice(0, 5).map((b) => `${b.no} (${b.why ?? ""})`).join(" · ")}</div>}
              {plan.sources === 0 && <div className="text-slate-500">{t("ยังไม่มีเอกสารที่สถานะนี้ — กฎจะเริ่มทำงานเมื่อมีใบเปลี่ยนสถานะ", "No documents in this status yet — the rule starts when one changes")}</div>}
              <div className="text-[11.5px] text-slate-400">{t("ลองเฉย ๆ ไม่ได้เปลี่ยนอะไร · ตอนใช้จริงจะทำเฉพาะใบที่เพิ่งเปลี่ยนสถานะหลังเปิดกฎ", "Test only — nothing changed · live, it only acts on documents that change after the rule is on")}</div>
            </div>
          )}
        </div>
      </ListDetailBody>
      <ListDetailFooter>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={trying} onClick={() => void tryRule()}
            className="h-9 px-3 inline-flex items-center gap-1 rounded-lg border border-slate-200 text-[13px] hover:bg-slate-50 disabled:opacity-50"><Icon value="i:player-play" size={14} />{trying ? t("กำลังลอง…", "Testing…") : t("ลองกฎ", "Test rule")}</button>
          {!ro && !draft.deleted_at && (<>
            <label className="inline-flex items-center gap-1.5 text-[13px] ml-1"><input type="checkbox" checked={draft.on} onChange={(e) => setDraft({ ...draft, on: e.target.checked })} />{t("เปิดใช้", "On")}</label>
            <button type="button" disabled={api.saving || (draft.on && problems.length > 0)} onClick={() => void save(draft, t("บันทึกกฎแล้ว", "Rule saved"))}
              className="h-9 px-4 ml-auto rounded-lg bg-amber-500 text-white text-[13px] hover:bg-amber-600 disabled:opacity-50">{t("บันทึก", "Save")}</button>
            {!isNew && <button type="button" disabled={api.saving} onClick={async () => { if (await save({ ...draft, on: false, deleted_at: new Date().toISOString() }, t("ย้ายกฎไปถังขยะแล้ว", "Rule moved to trash"))) open(null); }}
              className="h-9 px-3 rounded-lg border border-rose-200 text-rose-700 text-[13px] hover:bg-rose-50 disabled:opacity-50">{t("ลบ", "Delete")}</button>}
          </>)}
          {!ro && draft.deleted_at && (
            <button type="button" disabled={api.saving} onClick={() => { const { deleted_at: _d, ...rest } = draft; void _d; void save({ ...rest, on: false }, t("กู้คืนกฎแล้ว (ปิดไว้ก่อน)", "Rule restored (off)")); }}
              className="h-9 px-4 ml-auto rounded-lg bg-amber-500 text-white text-[13px] hover:bg-amber-600 disabled:opacity-50">{t("กู้คืน", "Restore")}</button>
          )}
        </div>
      </ListDetailFooter>
    </>
  ) : null;

  return (
    <ListDetailLayout ids={shown.map((c) => c.id)} activeId={active} onActivate={open} storageKey="automation-chains" toolbar={toolbar} list={list} detail={detail}
      emptyDetail={<div className="p-8 text-center text-[13px] text-slate-500">{t("เลือกกฎทางซ้าย หรือกด “เพิ่มกฎ”", "Pick a rule on the left, or press “Add rule”")}</div>} />
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-2">
      <b className="w-11 shrink-0 font-medium text-slate-700">{label}</b>{children}
    </div>
  );
}
