"use client";
/**
 * ⚡ ชิ้นส่วนตัวตั้งกฎของหน้าระบบอัตโนมัติ (/master/automation · เจ้าของเลือก 2026-12-13 ข้อ 1-6)
 *   EventCard  = 1 เหตุการณ์ "เมื่อ" (เอกสาร 17 ชนิด × สร้าง/แก้/สถานะ/ลบ/เกินกำหนด/แนบ/ความเห็น · ชุดเดียวกับป๊อปแจ้งเตือน)
 *   CondRow    = 1 เงื่อนไข "ถ้า" (ช่องของใบนี้ · ช่องของใบที่ผูกกัน · ทุกใบครบ)
 *   ActionCard = 1 สิ่งที่ "ให้ทำ" (เปลี่ยนสถานะใบที่ผูก · แจ้งเตือน · สร้างงาน · เพิ่มความเห็น · ตั้งค่าช่อง) + รอยืนยัน/ทำเลย ของตัวเอง
 *   ใช้ของกลาง: Choice (ตัวเลือกตามหน้าที่) · UserPicker · DragHandle · Icon · useT
 */
import type { ReactNode } from "react";
import { Choice, ChoiceLabel, type ChoiceOption } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { LINE_SLOTS } from "@/lib/line-registry";
import {
  EV_DEPTS, EV_DOCS, EV_DOC_KEYS, EV_KINDS, EV_OPS, EV_RELS, EV_CHANNELS, kindsOf, opsFor, relsOf, varsOf, evStatusLabel,
  type EvDoc, type EvKind, type EvOp, type EvRel, type EvChannel,
} from "@/lib/doc-events";
import {
  CHAIN_DOCS, CHAIN_TARGETS, CHAIN_ACT_TYPES, MOVE_DOCS, NOTE_DOCS, NOTIFY_CHANNELS, chainTarget, isChainDoc, linked, settableFields, DRAFT_SRC, DRAFT_KINDS,
  type ChainAction, type ChainCond, type ChainDoc, type ChainEvent, type ChainSet,
} from "@/lib/automation-chain";

export type Opts = { depts: { id: string; name: string; name_en?: string | null }[]; roles: { id: string; th: string; en: string }[] };
type Tr = (th: string, en: string) => string;
export const inp = "h-9 rounded-lg border border-slate-200 bg-white px-2 text-[13px] focus:outline-none focus:border-amber-400 disabled:bg-slate-50";
const box = "relative rounded-xl border border-slate-200 bg-white p-2.5 space-y-2";

const XBtn = ({ onClick, label }: { onClick: () => void; label: string }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className="absolute right-1.5 top-1.5 h-7 w-7 inline-flex items-center justify-center rounded-full text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:x" size={13} /></button>
);

// ── เมื่อ ──
const docOpts = (t: Tr): ChoiceOption<EvDoc>[] => EV_DOC_KEYS.map((k) => ({ key: k, label: EV_DOCS[k].th, label_en: EV_DOCS[k].en, hint: EV_DEPTS[EV_DOCS[k].dept].th, hint_en: EV_DEPTS[EV_DOCS[k].dept].en, title: t(EV_DEPTS[EV_DOCS[k].dept].th, EV_DEPTS[EV_DOCS[k].dept].en) }));
export function EventCard({ ev, onChange, onRemove, ro }: { ev: ChainEvent; onChange: (e: ChainEvent) => void; onRemove?: () => void; ro: boolean }) {
  const t = useT();
  const d = EV_DOCS[ev.doc];
  const kinds: ChoiceOption<EvKind>[] = kindsOf(ev.doc).map((k) => ({ key: k, label: EV_KINDS[k].th, label_en: EV_KINDS[k].en, icon: EV_KINDS[k].icon }));
  const stOpts: ChoiceOption[] = [{ key: "", label: "ใดก็ได้", label_en: "Any" }, ...d.statuses.map((s) => ({ key: s, label: evStatusLabel(s, undefined, ev.doc), label_en: evStatusLabel(s, (_a, b) => b, ev.doc) }))];
  const pickDoc = (doc: EvDoc) => onChange({ doc, kind: kindsOf(doc).includes(ev.kind) ? ev.kind : "status" });
  const pickKind = (kind: EvKind) => onChange({ doc: ev.doc, kind, ...(kind === "overdue" ? { days: 0, date_col: d.dueCols[0] } : {}) });
  return (
    <div className={box}>
      {onRemove && !ro && <XBtn onClick={onRemove} label={t("เอาเหตุการณ์นี้ออก", "Remove this event")} />}
      <Choice use="one" label={t("เอกสาร", "Document")} options={docOpts(t)} value={ev.doc} onChange={pickDoc} disabled={ro} placeholder={t("— เลือกเอกสาร —", "— Pick a document —")} />
      <Choice use="action" label={t("เกิดอะไรขึ้น", "What happens")} options={kinds} value={ev.kind} onChange={pickKind} disabled={ro} collapseAt={false} />
      {ev.kind === "status" && (
        <div className="grid grid-cols-2 gap-2">
          <Choice use="one" label={t("จากสถานะ", "From")} options={stOpts} value={ev.from ?? ""} onChange={(v) => onChange({ ...ev, from: v || undefined })} disabled={ro} collapseAt={0} collapseAtMobile={0} />
          <Choice use="one" label={t("เป็นสถานะ", "To")} options={stOpts} value={ev.to ?? ""} onChange={(v) => onChange({ ...ev, to: v || undefined })} disabled={ro} collapseAt={0} collapseAtMobile={0} />
        </div>
      )}
      {ev.kind === "update" && (
        <Choice use="few" label={t("ช่องที่แก้ (ไม่เลือก = ช่องไหนก็ได้)", "Fields (none = any)")} options={Object.entries(d.fields).map(([k, f]) => ({ key: k, label: f.th, label_en: f.en }))} values={ev.fields ?? []} onChange={(v) => onChange({ ...ev, fields: v.length ? v : undefined })} disabled={ro} />
      )}
      {ev.kind === "overdue" && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <select className={inp} disabled={ro} value={ev.date_col ?? d.dueCols[0]} onChange={(e) => onChange({ ...ev, date_col: e.target.value })} aria-label={t("ช่องวันที่", "Date field")}>
            {d.dueCols.map((c) => <option key={c} value={c}>{d.fields[c] ? t(d.fields[c].th, d.fields[c].en) : c}</option>)}
          </select>
          <span className="text-slate-500">{t("เลยมาแล้ว", "passed by")}</span>
          <input className={`${inp} w-16`} type="number" min={0} max={365} disabled={ro} value={ev.days ?? 0} onChange={(e) => onChange({ ...ev, days: Math.max(0, Math.min(365, Number(e.target.value) || 0)) })} />
          <span className="text-slate-500">{t("วัน (เช็กชั่วโมงละครั้ง · 1 ใบทำครั้งเดียว)", "days (checked hourly · once per document)")}</span>
        </div>
      )}
    </div>
  );
}

// ── ถ้า ──
type Src = "self" | ChainDoc | "siblings";
const srcOf = (c: ChainCond): Src => (c.type === "siblings" ? "siblings" : c.rel ?? "self");
/** ช่องที่ใช้ได้ = มีในเอกสาร "เมื่อ" ทุกชนิด */
export const commonFields = (docs: EvDoc[]) => {
  const [first, ...rest] = docs;
  return first ? Object.entries(EV_DOCS[first].fields).filter(([k]) => rest.every((d) => EV_DOCS[d].fields[k])) : [];
};
/** ใบที่ผูกกับเอกสาร "เมื่อ" ทุกชนิด */
export const commonLinked = (docs: EvDoc[]): ChainDoc[] =>
  docs.length && docs.every(isChainDoc) ? (Object.keys(CHAIN_DOCS) as ChainDoc[]).filter((x) => docs.every((d) => d !== x && linked(d as ChainDoc, x))) : [];

export function CondRow({ c, docs, onChange, onRemove, ro }: { c: ChainCond; docs: EvDoc[]; onChange: (c: ChainCond) => void; onRemove: () => void; ro: boolean }) {
  const t = useT();
  const links = commonLinked(docs);
  const src = srcOf(c);
  const fields = src === "self" ? commonFields(docs) : src === "siblings" ? [] : Object.entries(EV_DOCS[src].fields);
  const setSrc = (v: Src) => {
    if (v === "siblings") { const via = links[0]; if (via) onChange({ type: "siblings", via, status: (c.type === "siblings" ? c.status : EV_DOCS[docs[0]]?.statuses.find((s) => s !== "cancelled")) ?? "" }); return; }
    const fs = v === "self" ? commonFields(docs) : Object.entries(EV_DOCS[v].fields);
    const [col, f] = fs[0] ?? ["", null];
    onChange({ type: "field", ...(v !== "self" ? { rel: v } : {}), col, op: f ? opsFor(f.type)[0] : "eq", value: "" });
  };
  const sel = `${inp} min-w-0`;
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 p-1.5">
      <select className={sel} disabled={ro} value={src} onChange={(e) => setSrc(e.target.value as Src)} aria-label={t("ช่องของใบไหน", "Which document")}>
        <option value="self">{t("ใบนี้", "This document")}</option>
        {links.map((l) => <option key={l} value={l}>{t(`${CHAIN_DOCS[l].th}ที่ผูกกัน`, `Linked ${CHAIN_DOCS[l].en}`)}</option>)}
        {links.length > 0 && <option value="siblings">{t("ทุกใบครบ (รอใบอื่น)", "All siblings done")}</option>}
      </select>
      {c.type === "siblings" ? (<>
        <span className="text-[12.5px] text-slate-500">{t("ทุกใบที่ผูกกับ", "every one linked to the same")}</span>
        <select className={sel} disabled={ro} value={c.via} onChange={(e) => onChange({ ...c, via: e.target.value as ChainDoc })}>{links.map((l) => <option key={l} value={l}>{t(CHAIN_DOCS[l].th, CHAIN_DOCS[l].en)}</option>)}</select>
        <span className="text-[12.5px] text-slate-500">{t("เดียวกัน เป็น", "is")}</span>
        <select className={sel} disabled={ro} value={c.status} onChange={(e) => onChange({ ...c, status: e.target.value })}>{(EV_DOCS[docs[0]]?.statuses ?? []).map((s) => <option key={s} value={s}>{evStatusLabel(s, t, docs[0])}</option>)}</select>
      </>) : (() => {
        const f = (src === "self" ? EV_DOCS[docs[0]] : EV_DOCS[src as ChainDoc])?.fields[c.col];
        const ops = f ? opsFor(f.type) : [];
        const stList = src === "self" ? EV_DOCS[docs[0]]?.statuses ?? [] : EV_DOCS[src as ChainDoc].statuses;
        return (<>
          <select className={`${sel} flex-1 min-w-[8rem]`} disabled={ro} value={c.col} onChange={(e) => { const nf = fields.find(([k]) => k === e.target.value)?.[1]; onChange({ ...c, col: e.target.value, op: nf ? opsFor(nf.type)[0] : c.op, value: "" }); }}>
            {fields.map(([k, x]) => <option key={k} value={k}>{t(x.th, x.en)}</option>)}
          </select>
          <select className={sel} disabled={ro} value={c.op} onChange={(e) => onChange({ ...c, op: e.target.value as EvOp })}>{ops.map((o) => <option key={o} value={o}>{t(EV_OPS[o].th, EV_OPS[o].en)}</option>)}</select>
          {!EV_OPS[c.op]?.noValue && (f?.type === "status"
            ? <select className={sel} disabled={ro} value={c.value ?? ""} onChange={(e) => onChange({ ...c, value: e.target.value })}><option value="">—</option>{stList.map((s) => <option key={s} value={s}>{evStatusLabel(s, t, src === "self" ? docs[0] : src)}</option>)}</select>
            : <input className={`${sel} w-28`} disabled={ro} value={c.value ?? ""} inputMode={f?.type === "num" || f?.type === "money" || c.op.endsWith("_days") ? "decimal" : "text"} placeholder={c.op.endsWith("_days") ? t("วัน", "days") : t("ค่า", "value")} onChange={(e) => onChange({ ...c, value: e.target.value })} />)}
        </>);
      })()}
      {!ro && <button type="button" aria-label={t("ลบเงื่อนไข", "Remove condition")} onClick={onRemove} className="h-8 w-8 inline-flex items-center justify-center rounded-full text-slate-400 hover:text-rose-600"><Icon value="i:x" size={12} /></button>}
    </div>
  );
}

// ── ให้ทำ ──
export const blankAction = (type: ChainAction["type"], docs: EvDoc[], id: string): ChainAction => {
  switch (type) {
    case "status": {
      const doc = commonLinked(docs).find((x) => Object.keys(CHAIN_TARGETS[x]).length) ?? "so";
      return { id, type, mode: "confirm", doc, status: Object.keys(CHAIN_TARGETS[doc])[0] ?? "" };
    }
    case "notify": return { id, type, mode: "auto", channels: ["app"], users: [], ...(docs.length && docs.every((d) => relsOf(d).includes("creator")) ? { who: { rels: ["creator"] } } : {}) };
    case "task": return { id, type, mode: "auto", title: "{เอกสาร} {เลขที่}", due_days: 1 };
    case "note": return { id, type, mode: "auto", text: "" };
    case "draft": return { id, type, mode: "confirm", make: "dn" };
    case "move": return { id, type, mode: "confirm", status: "done" };
    case "field": { const f = commonSettable(docs)[0]; return { id, type, mode: "auto", sets: f ? [f[1].type === "date" ? { col: f[0], days: 1 } : { col: f[0] }] : [] }; }
  }
};
/** ช่องที่ตั้งค่าได้ร่วมกันของทุกเอกสารใน "เมื่อ" */
export const commonSettable = (docs: EvDoc[]) => (docs[0] ? settableFields(docs[0]).filter(([k]) => docs.every((d) => settableFields(d).some(([x]) => x === k))) : []);

export function ActionCard({ a, n, docs, opts, onChange, onRemove, ro, drag }: {
  a: ChainAction; n: number; docs: EvDoc[]; opts: Opts | null; onChange: (a: ChainAction) => void; onRemove: () => void; ro: boolean; drag?: ReactNode;
}) {
  const t = useT();
  const T = CHAIN_ACT_TYPES[a.type];
  const tg = a.type === "status" ? chainTarget(a.doc, a.status) : undefined;
  const autoOk = a.type !== "status" || !!tg?.auto;
  const modeOpts: ChoiceOption<"confirm" | "auto">[] = [
    { key: "confirm", label: "รอยืนยัน", label_en: "To confirm", icon: "i:hand-stop", hint: "ขึ้นการ์ดให้คนกด", hint_en: "a person presses" },
    { key: "auto", label: "ทำเลย", label_en: "Do now", icon: "i:bolt", hint: T.undo ? "ย้อนได้จากประวัติ" : "ย้อนไม่ได้", hint_en: T.undo ? "undo from history" : "can't undo", disabled: !autoOk, title: !autoOk ? t("ปลายทางนี้ต้องให้คนยืนยัน", "This target needs a person") : undefined },
  ];
  const vars = docs[0] ? varsOf(docs[0]).slice(0, 12).map((v) => `{${v.key}}`).join(" ") : "";
  return (
    <div className={box}>
      {!ro && <XBtn onClick={onRemove} label={t("เอาสิ่งที่ให้ทำนี้ออก", "Remove this action")} />}
      <div className="flex items-center gap-2 pr-8">
        {drag}
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold text-white" style={{ background: T.color }}>{n}</span>
        <Icon value={T.icon} size={15} className="text-slate-500" />
        <b className="text-[13px] font-medium text-slate-800">{t(T.th, T.en)}</b>
      </div>
      <Choice use="one" options={modeOpts} value={a.mode} onChange={(m) => onChange({ ...a, mode: m } as ChainAction)} disabled={ro} />
      {a.type === "status" && (() => {
        const links = commonLinked(docs).filter((x) => Object.keys(CHAIN_TARGETS[x]).length);
        return (<>
          {links.length === 0 && <div className="text-[12px] text-amber-800">{t("เอกสารใน “เมื่อ” ไม่มีใบที่ผูกกันให้เปลี่ยนสถานะ — ใช้ได้กับ ใบเสนอราคา/ใบสั่งขาย/ใบขาย/ใบสั่งผลิต/ใบส่งของ/ใบวางบิล", "No linked documents to change — works with quotation/sales order/invoice/production order/delivery note/billing note")}</div>}
          <div className="grid grid-cols-2 gap-2">
            <Choice use="one" label={t("ใบที่ผูกกัน", "Linked document")} options={(links.length ? links : [a.doc]).map((x) => ({ key: x, label: CHAIN_DOCS[x].th, label_en: CHAIN_DOCS[x].en }))} value={a.doc} disabled={ro} collapseAt={0} collapseAtMobile={0}
              onChange={(doc) => { const st = Object.keys(CHAIN_TARGETS[doc])[0] ?? ""; onChange({ ...a, doc, status: st, mode: chainTarget(doc, st)?.auto ? a.mode : "confirm" }); }} />
            <Choice use="one" label={t("เปลี่ยนเป็น", "Change to")} options={Object.keys(CHAIN_TARGETS[a.doc]).map((s) => ({ key: s, label: CHAIN_DOCS[a.doc].statuses[s]?.th ?? s, label_en: CHAIN_DOCS[a.doc].statuses[s]?.en }))} value={a.status} disabled={ro} collapseAt={0} collapseAtMobile={0}
              onChange={(st) => onChange({ ...a, status: st, mode: chainTarget(a.doc, st)?.auto ? a.mode : "confirm" })} />
          </div>
          {tg?.note && <div className="text-[12px] text-amber-800">{t(tg.note.th, tg.note.en)}</div>}
          <div className="text-[11.5px] text-slate-500">{t("ผ่านกติกาสถานะเดิมเสมอ — ข้ามขั้นไม่ได้ = ไม่เปลี่ยน + บอกเหตุผล", "Always via the document's status rules — can't skip = no change, with reason")}{tg?.revert ? t(" · ทำเลยแล้วย้อนได้", " · undoable") : ""}</div>
        </>);
      })()}
      {a.type === "notify" && <NotifyBody a={a} docs={docs} opts={opts} onChange={onChange} ro={ro} vars={vars} />}
      {a.type === "task" && (
        <div className="space-y-2">
          <label className="block"><span className="text-[12px] text-slate-500">{t("ชื่องาน", "Task title")}</span>
            <input className={`${inp} w-full`} disabled={ro} value={a.title} onChange={(e) => onChange({ ...a, title: e.target.value })} /></label>
          <div className="text-[11px] text-slate-400 break-words">{t("ใส่ค่าจากใบได้", "Variables")}: {vars}</div>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <div><ChoiceLabel>{t("ผู้รับผิดชอบ", "Assignee")}</ChoiceLabel>
              <UserPicker value={a.assignee ? { id: a.assignee.id, name: a.assignee.name } as UserPickerValue : null} disabled={ro} placeholder={t("— ไม่ระบุ —", "— none —")}
                onChange={(u: UserPickerValue | null) => onChange({ ...a, assignee: u?.id ? { id: u.id, name: u.name } : undefined })} /></div>
            <label className="block"><span className="text-[12px] text-slate-500">{t("กำหนดเสร็จ +วัน", "Due in days")}</span>
              <input className={`${inp} w-24`} type="number" min={0} max={90} disabled={ro} value={a.due_days} onChange={(e) => onChange({ ...a, due_days: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })} /></label>
          </div>
        </div>
      )}
      {a.type === "draft" && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[13px] text-slate-700"><Icon value="i:file-text" size={14} className="text-slate-400" />{t(DRAFT_KINDS[a.make].th, DRAFT_KINDS[a.make].en)}</div>
          {docs.some((d) => !DRAFT_SRC.includes(d)) && <div className="text-[12px] text-amber-800">{t("ใช้ได้เมื่อ “เมื่อ” เป็น ใบขาย · ใบสั่งขาย · ใบเสนอราคา · ใบสั่งผลิต (หาใบขายจากใบสั่งขายที่ผูก)", "Works when “When” is an invoice, sales order, quotation or production order (finds the invoice via the linked sales order)")}</div>}
          <div className="text-[11.5px] text-slate-500">{t("ดึงรายการสินค้าจากใบขายมาเป็นใบส่งของ “ร่าง” 1 ใบต่อลูกค้า · ไม่ตัดสต็อก · ข้ามใบขายที่มีใบส่งของอยู่แล้ว · สร้างในนามเจ้าของกฎ (ต้องมีสิทธิ์สร้างใบขาย) · ย้อน = ยกเลิกใบร่าง (เลขที่คืนให้ใช้ใหม่)", "Copies the invoice lines into a draft delivery note, one per customer · no stock moves · skips invoices that already have one · created as the rule owner (needs sales create permission) · undo = cancel the draft (number is reused)")}</div>
        </div>
      )}
      {a.type === "move" && (
        <div className="space-y-1.5">
          <Choice use="one" label={t("เปลี่ยนเป็น", "Change to")} options={Object.entries(MOVE_DOCS.task?.statuses ?? {}).map(([k, v]) => ({ key: k, label: v.th, label_en: v.en }))} value={a.status} disabled={ro} collapseAt={0} collapseAtMobile={0}
            onChange={(st) => onChange({ ...a, status: st })} />
          <div className="text-[11.5px] text-slate-500">{t("ใช้ด่านสถานะงานตัวเดียวกับปุ่มบนหน้าเว็บ — ต้องมีเส้นทางนี้ในตั้งค่างาน · อนุมัติ/ตีกลับ ต้องมีสิทธิ์อนุมัติงาน (ของคนตั้งกฎ หรือคนกดยืนยัน) · ทำเลยแล้วย้อนได้จากประวัติ", "Uses the same task status gate as the buttons — the path must exist in task settings · approve/send back needs approval permission (rule owner or the person confirming) · undo from history")}</div>
        </div>
      )}
      {a.type === "field" && <FieldBody a={a} docs={docs} onChange={onChange} ro={ro} />}
      {a.type === "note" && (
        <div className="space-y-1">
          {docs.some((d) => !NOTE_DOCS[d]) && <div className="text-[12px] text-amber-800">{t("ใช้ได้กับ ใบงานออกแบบ · งาน (Task) · ตั๋วงาน Pattern — เอกสารอื่นยังไม่มีช่องความเห็น", "Works with design sheets, tasks and pattern tickets only")}</div>}
          <textarea className={`${inp} w-full h-20 py-1.5`} disabled={ro} value={a.text} placeholder={t("ข้อความที่จะเขียนในช่องความเห็นของใบ", "Text to post as a comment")} onChange={(e) => onChange({ ...a, text: e.target.value })} />
          <div className="text-[11px] text-slate-400 break-words">{t("ใส่ค่าจากใบได้", "Variables")}: {vars}</div>
        </div>
      )}
    </div>
  );
}

/** ตั้งค่าช่องของใบ: ช่องคน (เลือกคน) · ช่องวันที่ (วันนี้ + N วัน) — สถานะ/เงินตั้งไม่ได้ */
function FieldBody({ a, docs, onChange, ro }: { a: Extract<ChainAction, { type: "field" }>; docs: EvDoc[]; onChange: (a: ChainAction) => void; ro: boolean }) {
  const t = useT();
  const fields = commonSettable(docs);
  const setAt = (i: number, x: ChainSet) => onChange({ ...a, sets: a.sets.map((y, j) => (j === i ? x : y)) });
  if (!fields.length) return <div className="text-[12px] text-amber-800">{t("เอกสารใน “เมื่อ” ไม่มีช่องคน/วันที่ให้ตั้ง", "The “When” documents have no person/date fields to set")}</div>;
  return (
    <div className="space-y-2">
      {a.sets.map((x, i) => {
        const f = fields.find(([k]) => k === x.col)?.[1];
        return (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <label className="block"><span className="text-[12px] text-slate-500">{t("ช่อง", "Field")}</span>
              <select className={inp} disabled={ro} value={x.col} onChange={(e) => { const nf = fields.find(([k]) => k === e.target.value)?.[1]; setAt(i, nf?.type === "date" ? { col: e.target.value, days: 1 } : { col: e.target.value }); }}>
                {fields.map(([k, ff]) => <option key={k} value={k}>{t(ff.th, ff.en)}</option>)}
              </select></label>
            {f?.type === "user" ? (
              <div className="min-w-[12rem] flex-1"><ChoiceLabel>{t("ตั้งเป็น", "Set to")}</ChoiceLabel>
                <UserPicker value={x.user ? { id: x.user.id, name: x.user.name } as UserPickerValue : null} disabled={ro} placeholder={t("— เลือกคน —", "— Pick a person —")}
                  onChange={(u: UserPickerValue | null) => setAt(i, { col: x.col, ...(u?.id ? { user: { id: u.id, name: u.name } } : {}) })} /></div>
            ) : (
              <label className="block"><span className="text-[12px] text-slate-500">{t("วันนี้ + กี่วัน", "Today + days")}</span>
                <input className={`${inp} w-24`} type="number" min={-30} max={365} disabled={ro} value={x.days ?? 0} onChange={(e) => setAt(i, { col: x.col, days: Math.max(-30, Math.min(365, Math.round(Number(e.target.value) || 0))) })} /></label>
            )}
            {!ro && a.sets.length > 1 && <button type="button" aria-label={t("เอาช่องนี้ออก", "Remove this field")} onClick={() => onChange({ ...a, sets: a.sets.filter((_, j) => j !== i) })} className="h-9 w-9 inline-flex items-center justify-center rounded-full text-slate-400 hover:text-rose-600"><Icon value="i:x" size={12} /></button>}
          </div>
        );
      })}
      {!ro && a.sets.length < Math.min(6, fields.length) && (
        <button type="button" onClick={() => { const f = fields.find(([k]) => !a.sets.some((y) => y.col === k)) ?? fields[0]; onChange({ ...a, sets: [...a.sets, f[1].type === "date" ? { col: f[0], days: 1 } : { col: f[0] }] }); }}
          className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 text-[12.5px] text-slate-600 hover:bg-slate-50"><Icon value="i:plus" size={12} />{t("ตั้งอีกช่อง", "Another field")}</button>
      )}
      <div className="text-[11.5px] text-slate-500">{t("แก้ช่องของใบนี้โดยตรง (ไม่ใช่สถานะ) · ลงประวัติค่าเดิม → ค่าใหม่ · ทำเลยแล้วย้อนได้ (ถ้ายังไม่มีใครแก้ต่อ)", "Edits this document's field directly (not status) · logged old → new · undoable if nobody changed it since")}</div>
    </div>
  );
}

function NotifyBody({ a, docs, opts, onChange, ro, vars }: { a: Extract<ChainAction, { type: "notify" }>; docs: EvDoc[]; opts: Opts | null; onChange: (a: ChainAction) => void; ro: boolean; vars: string }) {
  const t = useT();
  const chOpts: ChoiceOption<EvChannel>[] = NOTIFY_CHANNELS.map((c) => ({ key: c, label: EV_CHANNELS[c].th, label_en: EV_CHANNELS[c].en, icon: EV_CHANNELS[c].icon, color: EV_CHANNELS[c].color }));
  const rels = [...new Set(docs.flatMap((d) => relsOf(d)))];
  const relOpts: ChoiceOption<EvRel>[] = rels.map((k) => ({ key: k, label: EV_RELS[k].th, label_en: EV_RELS[k].en }));
  const roleOpts: ChoiceOption[] = (opts?.roles ?? []).map((r) => ({ key: r.id, label: r.th, label_en: r.en }));
  const depOpts: ChoiceOption[] = (opts?.depts ?? []).map((x) => ({ key: x.id, label: x.name, label_en: x.name_en }));
  const who = a.who ?? {};
  const setWho = (k: "rels" | "roles" | "depts") => (v: string[]) => { const w = { ...who, [k]: v.length ? v : undefined }; onChange({ ...a, who: w.rels || w.roles || w.depts ? w as typeof a.who : undefined }); };
  return (
    <div className="space-y-2">
      <Choice use="switches" label={t("ช่องทาง", "Channels")} options={chOpts} values={a.channels} onChange={(v) => onChange({ ...a, channels: v })} disabled={ro} />
      {relOpts.length > 0 && <Choice use="few" label={t("คนที่เกี่ยวกับใบ", "Related people")} options={relOpts} values={who.rels ?? []} onChange={setWho("rels")} disabled={ro} />}
      {roleOpts.length > 0 && <Choice use="few" label={t("ตำแหน่ง", "Role")} options={roleOpts} values={who.roles ?? []} onChange={setWho("roles")} disabled={ro} collapseAt={8} collapseAtMobile={8} />}
      {depOpts.length > 0 && <Choice use="many" label={t("แผนก", "Department")} placeholder={t("— เลือกแผนก —", "— Pick departments —")} options={depOpts} values={who.depts ?? []} onChange={setWho("depts")} disabled={ro} />}
      <ChoiceLabel>{t("คนเพิ่ม", "More people")}</ChoiceLabel>
      <div className="flex flex-wrap gap-1 text-[12.5px]">{a.users.map((u) => <span key={u.id} className="inline-flex items-center gap-1 h-7 pl-2 pr-1 rounded-full bg-slate-50 border border-slate-200">{u.name}{!ro && <button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => onChange({ ...a, users: a.users.filter((x) => x.id !== u.id) })} className="h-5 w-5 inline-flex items-center justify-center rounded-full hover:bg-slate-200"><Icon value="i:x" size={10} /></button>}</span>)}</div>
      {!ro && <UserPicker value={null} placeholder={t("＋ เลือกคนเพิ่ม…", "＋ Add a person…")} exclude={a.users.map((u) => u.id)} onChange={(u: UserPickerValue | null) => { if (u?.id && !a.users.some((x) => x.id === u.id)) onChange({ ...a, users: [...a.users, { id: u.id, name: u.name, email: u.email ?? null }] }); }} />}
      {a.channels.includes("line") && (
        <label className="flex items-center gap-2 text-[13px]"><span className="w-16 text-slate-500">LINE</span>
          <select className={`${inp} flex-1`} disabled={ro} value={a.line ?? ""} onChange={(e) => onChange({ ...a, line: e.target.value || undefined })}>
            <option value="">{t("— กลุ่ม (ไม่เลือก = ส่งรายคน) —", "— group (none = each person) —")}</option>
            {Object.values(LINE_SLOTS).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select></label>
      )}
      {a.channels.includes("line") && <div className="text-[11.5px] text-amber-800">{t("LINE กินโควตาข้อความ — เปิดกฎจริงเมื่อพร้อม", "LINE uses message quota — turn on when ready")}</div>}
      <label className="block"><span className="text-[12px] text-slate-500">{t("หัวข้อ (ไม่ใส่ = ตั้งให้เอง)", "Title (blank = automatic)")}</span>
        <input className={`${inp} w-full`} disabled={ro} value={a.title ?? ""} onChange={(e) => onChange({ ...a, title: e.target.value || undefined })} /></label>
      <label className="block"><span className="text-[12px] text-slate-500">{t("ข้อความ (ไม่ใส่ = ตั้งให้เอง)", "Message (blank = automatic)")}</span>
        <textarea className={`${inp} w-full h-16 py-1.5`} disabled={ro} value={a.body ?? ""} onChange={(e) => onChange({ ...a, body: e.target.value || undefined })} /></label>
      <div className="text-[11px] text-slate-400 break-words">{t("ใส่ค่าจากใบได้", "Variables")}: {vars}</div>
    </div>
  );
}
