"use client";
/**
 * DebtRestructurePanel — แผง "เจรจา / ปรับโครงสร้างหนี้" ใน drawer หนี้ทุกประเภท (สเปกข้อ 7.3)
 *
 * แสดงประวัติ เดิม vs ใหม่ · วันที่มีผล · ค่าธรรมเนียม · เอกสาร · สถานะ
 * ปุ่ม: บันทึกการเจรจา (สร้าง) · แก้ไข · ใช้เงื่อนไขใหม่ · ยกเลิก · ย้อนกลับ · ลบ (กู้คืนได้จากแจ้งผล)
 * เงินกู้: "ใช้เงื่อนไขใหม่" = ผูกกับการปรับ 4 ขั้นที่ทำแล้วในแผงด้านล่าง (ไม่แก้ตารางผ่อนที่นี่)
 *
 * ของกลางที่ใช้: ERPModal · ConfirmDialog · ImageAttachKeys · DateInput · MoneyInput · useToast().undo · Icon
 * กติกา/ช่องที่เจรจาได้: lib/debt-restructure · API: /api/debt-restructure
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { ImageAttachKeys } from "@/components/image-attach";
import { DateInput } from "@/components/date-input";
import { MoneyInput } from "@/components/money-input";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { SearchableSelect } from "@/components/searchable-select";
import {
  APPLY_DIRECT, RESTRUCTURE_KINDS, RESTRUCTURE_KIND_LABEL, STATUS_LABEL, TERM_FIELDS, formatTerm,
  type DebtModule, type RestructureKind, type RestructureStatus,
} from "@/lib/debt-restructure";

/** หนี้ก้อนอื่นที่เลือกผูกเป็น "ก้อนใหม่" ได้ (หน้าเรียกใช้ส่งมาจากรายการหนี้ที่โหลดไว้แล้ว) */
export type DebtLinkOption = { id: string; module: DebtModule; label: string; sub?: string };

type Item = {
  id: string; status: RestructureStatus; effective_date: string | null;
  debt_module?: DebtModule; debt_id?: string;
  restructure_kind: RestructureKind | null; new_debt_id: string | null;
  old_terms: Record<string, unknown>; new_terms: Record<string, unknown>;
  fee_amount: number; note: string | null; attachment_keys: string[];
  loan_restructuring_id: string | null; applied_at: string | null; reverted_at: string | null;
  created_by_name: string | null; created_at: string;
};

const TONE: Record<RestructureStatus, string> = {
  negotiating: "bg-amber-50 text-amber-800 border-amber-200",
  applied: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelled: "bg-slate-100 text-slate-500 border-slate-200",
  reverted: "bg-slate-100 text-slate-500 border-slate-200",
};

const thDate = (iso: string | null) => (iso ? formatTerm("date", iso.slice(0, 10)) : "—");

export function DebtRestructurePanel({ module, debtId, row, readonly, onChanged, debtOptions = [] }: {
  module: DebtModule;
  debtId: string;
  row?: Record<string, unknown> | null;
  readonly?: boolean;
  onChanged?: () => void | Promise<void>;
  /** หนี้ทุกก้อน (ไว้เลือกผูก ก้อนเดิม↔ก้อนใหม่ และโชว์ชื่อก้อนที่ผูกไว้) */
  debtOptions?: DebtLinkOption[];
}) {
  const toast = useToast();
  const [items, setItems] = useState<Item[] | null>(null);
  const [linkedFrom, setLinkedFrom] = useState<Item[]>([]);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState<Item | "new" | null>(null);
  const [linkFor, setLinkFor] = useState<Item | null>(null);
  const [confirm, setConfirm] = useState<{ item: Item; action: "apply" | "cancel" | "revert" | "delete" | "unlink"; force?: boolean; msg?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const debtLabel = (id: string | null | undefined) => debtOptions.find((d) => d.id === id)?.label ?? "หนี้ก้อนอื่น";

  const load = useCallback(async () => {
    try {
      const r = await apiFetch(`/api/debt-restructure?module=${module}&id=${debtId}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || "โหลดไม่สำเร็จ");
      setItems(j.items ?? []); setLinkedFrom(j.linked_from ?? []); setErr("");
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); setItems([]); }
  }, [module, debtId]);
  useEffect(() => { load(); }, [load]);

  const post = async (body: Record<string, unknown>) => {
    const r = await apiFetch("/api/debt-restructure", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  };

  const runAction = async () => {
    if (!confirm) return;
    setBusy(true);
    const { item, action, force } = confirm;
    if (action === "unlink") {
      const res = await post({ action: "meta", id: item.id, new_debt_id: null });
      setBusy(false); setConfirm(null);
      if (!res.ok) { toast.error(res.j?.error || "เลิกผูกไม่สำเร็จ"); return; }
      const prevId = item.new_debt_id, prevMod = debtOptions.find((d) => d.id === prevId)?.module;
      toast.undo("เลิกผูกก้อนใหม่แล้ว", async () => { await post({ action: "meta", id: item.id, new_debt_id: prevId, new_debt_module: prevMod }); await load(); }, { ms: 10000 });
      await load();
      return;
    }
    const res = await post({ action, id: item.id, force });
    setBusy(false);
    if (!res.ok) {
      if (res.j?.error === "edited_after") {
        setConfirm({ item, action: "revert", force: true, msg: `${res.j.message} (${(res.j.fields as string[]).map((k) => TERM_FIELDS[module].find((f) => f.key === k)?.label ?? k).join(", ")})` });
        return;
      }
      toast.error(res.j?.error || "ทำรายการไม่สำเร็จ");
      setConfirm(null);
      return;
    }
    setConfirm(null);
    if (action === "delete") {
      toast.undo("ลบรายการแล้ว", async () => { await post({ action: "restore", id: item.id }); await load(); }, { ms: 10000 });
    } else {
      toast.success(action === "apply" ? "ใช้เงื่อนไขใหม่แล้ว" : action === "revert" ? "ย้อนกลับเป็นเงื่อนไขเดิมแล้ว" : "ยกเลิกการเจรจาแล้ว");
    }
    await load();
    await onChanged?.();
  };

  const negotiating = (items ?? []).filter((i) => i.status === "negotiating").length;
  const latestApplied = (items ?? []).find((i) => i.status === "applied");

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs text-slate-500">
          จดการเจรจากับเจ้าหนี้ไว้ที่นี่ · ตกลงแล้วกด &quot;ใช้เงื่อนไขใหม่&quot; · ก้อนเดิมไม่ถูกลบ ย้อนกลับได้
          {negotiating > 0 && <span className="ml-1 font-semibold text-amber-700">· กำลังเจรจา {negotiating} รายการ</span>}
        </p>
        {!readonly && (
          <button type="button" onClick={() => setEdit("new")} className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-orange-600 text-white text-xs font-medium hover:bg-orange-700">
            <Icon name="plus" />บันทึกการเจรจา
          </button>
        )}
      </div>
      {err && <div className="text-xs text-red-600">{err}</div>}
      {linkedFrom.length > 0 && (
        <div className="rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-800 space-y-0.5">
          {linkedFrom.map((l) => (
            <div key={l.id} className="flex items-center gap-1.5">
              <Icon name="link" />
              <span>ก้อนนี้มาจากการปรับโครงสร้างของ <b>{debtLabel(l.debt_id)}</b>{l.restructure_kind ? ` (${RESTRUCTURE_KIND_LABEL[l.restructure_kind]})` : ""} · {STATUS_LABEL[l.status]}</span>
            </div>
          ))}
        </div>
      )}
      {items === null ? (
        <div className="text-xs text-slate-400">กำลังโหลด…</div>
      ) : items.length === 0 ? (
        <div className="text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg px-3 py-4 text-center">ยังไม่เคยเจรจา / ปรับโครงสร้างก้อนนี้</div>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => (
            <li key={it.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${TONE[it.status]}`}>{STATUS_LABEL[it.status]}</span>
                {it.restructure_kind && <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold border border-violet-200 bg-violet-50 text-violet-700">{RESTRUCTURE_KIND_LABEL[it.restructure_kind]}</span>}
                <span className="text-xs text-slate-500">มีผล {thDate(it.effective_date)} · บันทึก {thDate(it.created_at)}{it.created_by_name ? ` โดย ${it.created_by_name}` : ""}</span>
              </div>
              {Object.keys(it.new_terms ?? {}).length > 0 && (
                <table className="mt-2 w-full text-xs">
                  <thead><tr className="text-slate-400"><th className="text-left font-normal">ช่อง</th><th className="text-right font-normal">เดิม</th><th className="text-right font-normal">ใหม่</th></tr></thead>
                  <tbody>
                    {TERM_FIELDS[module].filter((f) => f.key in (it.new_terms ?? {})).map((f) => (
                      <tr key={f.key} className="border-t border-slate-100">
                        <td className="py-1 text-slate-600">{f.label}</td>
                        <td className="py-1 text-right text-slate-500">{formatTerm(f.kind, it.old_terms?.[f.key])}</td>
                        <td className="py-1 text-right font-semibold text-slate-800">{formatTerm(f.kind, it.new_terms[f.key])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {(Number(it.fee_amount) > 0 || it.note || it.attachment_keys?.length > 0) && (
                <div className="mt-2 text-xs text-slate-600 space-y-1">
                  {Number(it.fee_amount) > 0 && <div>ค่าธรรมเนียม {formatTerm("money", it.fee_amount)}</div>}
                  {it.note && <div className="whitespace-pre-wrap">{it.note}</div>}
                  {it.attachment_keys?.length > 0 && <div className="inline-flex items-center gap-1 text-slate-500"><Icon name="paperclip" />เอกสาร {it.attachment_keys.length} ไฟล์ (กดแก้ไขเพื่อดู)</div>}
                </div>
              )}
              <div className="mt-2 flex items-center gap-1.5 flex-wrap text-xs">
                <Icon name="link" className="text-slate-400" />
                {it.new_debt_id ? (
                  <>
                    <span className="text-slate-500">ก้อนใหม่:</span>
                    <span className="font-semibold text-slate-800">{debtLabel(it.new_debt_id)}</span>
                    {!readonly && <>
                      <button type="button" onClick={() => setLinkFor(it)} className="text-teal-700 underline-offset-2 hover:underline">เปลี่ยน</button>
                      <button type="button" onClick={() => setConfirm({ item: it, action: "unlink" })} className="text-slate-500 underline-offset-2 hover:underline">เลิกผูก</button>
                    </>}
                  </>
                ) : (
                  <>
                    <span className="text-slate-400">ยังไม่ผูกก้อนใหม่</span>
                    {!readonly && <button type="button" onClick={() => setLinkFor(it)} className="text-teal-700 underline-offset-2 hover:underline">ผูกก้อนใหม่ / ตั้งรูปแบบ</button>}
                  </>
                )}
              </div>
              {!readonly && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {it.status === "negotiating" && <>
                    <Btn icon="check" tone="good" onClick={() => setConfirm({ item: it, action: "apply" })}>ใช้เงื่อนไขใหม่</Btn>
                    <Btn icon="pencil" onClick={() => setEdit(it)}>แก้ไข</Btn>
                    <Btn icon="x" onClick={() => setConfirm({ item: it, action: "cancel" })}>ไม่ได้ข้อตกลง</Btn>
                  </>}
                  {it.status === "applied" && APPLY_DIRECT[module] && latestApplied?.id === it.id &&
                    <Btn icon="arrow-back-up" onClick={() => setConfirm({ item: it, action: "revert" })}>ย้อนกลับเป็นเงื่อนไขเดิม</Btn>}
                  {it.status === "applied" && !APPLY_DIRECT[module] &&
                    <span className="text-[11px] text-slate-400">ย้อนกลับที่แผงปรับโครงสร้าง (4 ขั้น) ด้านล่าง</span>}
                  {it.status !== "applied" && <Btn icon="trash" tone="bad" onClick={() => setConfirm({ item: it, action: "delete" })}>ลบ</Btn>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {edit && (
        <RestructureForm module={module} debtId={debtId} row={row} item={edit === "new" ? null : edit}
          onClose={() => setEdit(null)}
          onSaved={async () => { setEdit(null); await load(); await onChanged?.(); }} />
      )}

      {linkFor && (
        <LinkForm item={linkFor} debtId={debtId} debtOptions={debtOptions}
          onClose={() => setLinkFor(null)}
          onSaved={async () => { setLinkFor(null); await load(); await onChanged?.(); }} />
      )}

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={runAction}
        loading={busy}
        variant={confirm?.action === "delete" || confirm?.action === "revert" ? "danger" : "default"}
        title={confirm?.action === "apply" ? "ใช้เงื่อนไขใหม่?" : confirm?.action === "revert" ? "ย้อนกลับเป็นเงื่อนไขเดิม?" : confirm?.action === "cancel" ? "ยกเลิกการเจรจา?" : confirm?.action === "unlink" ? "เลิกผูกก้อนใหม่?" : "ลบรายการนี้?"}
        message={confirm?.msg ?? (confirm?.action === "unlink"
          ? `เลิกผูกกับ "${debtLabel(confirm.item.new_debt_id)}" — หนี้ทั้งสองก้อนไม่ถูกลบหรือแก้ยอด (กดย้อนกลับในแจ้งผลได้ 10 วินาที)`
          : confirm?.action === "apply"
          ? (APPLY_DIRECT[module] ? "ระบบจะแก้ค่าในหนี้ก้อนนี้ตามช่อง \"ใหม่\" (เก็บค่าเดิมไว้ ย้อนกลับได้) · หน้ากระแสเงินสดใช้ค่าใหม่ทันที" : "ต้องกดปรับโครงสร้าง 4 ขั้นในแผงด้านล่างก่อน — ระบบจะผูกรายการนี้กับการปรับครั้งล่าสุด")
          : confirm?.action === "revert" ? "ค่าในหนี้ก้อนนี้จะกลับเป็นค่าเดิมก่อนปรับ"
          : confirm?.action === "cancel" ? "เก็บไว้เป็นประวัติว่าเจรจาแล้วไม่ได้ข้อตกลง (ลบทีหลังได้)"
          : "ลบแบบเก็บไว้ — กดย้อนกลับในแจ้งผลได้ 10 วินาที")}
        confirmText={confirm?.force ? "ย้อนกลับทับค่าที่แก้" : "ยืนยัน"}
      />
    </div>
  );
}

function Btn({ icon, tone, onClick, children }: { icon: string; tone?: "good" | "bad"; onClick: () => void; children: React.ReactNode }) {
  const cls = tone === "good" ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50" : tone === "bad" ? "border-red-200 text-red-600 hover:bg-red-50" : "border-slate-200 text-slate-700 hover:bg-slate-50";
  return <button type="button" onClick={onClick} className={`h-7 px-2.5 inline-flex items-center gap-1 rounded-md border text-xs ${cls}`}><Icon name={icon} />{children}</button>;
}

function RestructureForm({ module, debtId, row, item, onClose, onSaved }: {
  module: DebtModule; debtId: string; row?: Record<string, unknown> | null; item: Item | null;
  onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const fields = TERM_FIELDS[module];
  const [terms, setTerms] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, item?.new_terms?.[f.key] != null ? String(item.new_terms[f.key]) : ""])));
  const [kind, setKind] = useState<string>(item?.restructure_kind ?? "");
  const [eff, setEff] = useState(item?.effective_date ?? "");
  const [fee, setFee] = useState<number | null>(item ? Number(item.fee_amount) || null : null);
  const [note, setNote] = useState(item?.note ?? "");
  const [keys, setKeys] = useState<string[]>(item?.attachment_keys ?? []);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const set = (k: string, v: string) => { setTerms((t) => ({ ...t, [k]: v })); setDirty(true); };

  const save = async () => {
    setSaving(true);
    const body = item
      ? { action: "update", id: item.id, restructure_kind: kind || null, new_terms: terms, effective_date: eff || null, fee_amount: fee ?? 0, note, attachment_keys: keys }
      : { action: "create", module, debt_id: debtId, restructure_kind: kind || null, new_terms: terms, effective_date: eff || null, fee_amount: fee ?? 0, note, attachment_keys: keys };
    const r = await apiFetch("/api/debt-restructure", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) { toast.error(j?.error || "บันทึกไม่สำเร็จ"); return; }
    toast.success(item ? "แก้ไขแล้ว" : "บันทึกการเจรจาแล้ว");
    await onSaved();
  };

  return (
    <ERPModal open onClose={onClose} size="lg" storageKey="debt-restructure-form"
      title={item ? "แก้ไขการเจรจา / ปรับโครงสร้าง" : "บันทึกการเจรจา / ปรับโครงสร้าง"}
      description="กรอกเฉพาะช่องที่เปลี่ยน · ช่องว่าง = เหมือนเดิม"
      hasUnsavedChanges={dirty}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-9 px-4 rounded-lg border border-slate-200 text-sm">ยกเลิก</button>
          <button type="button" onClick={save} disabled={saving} className="h-9 px-4 rounded-lg bg-orange-600 text-white text-sm font-medium disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก (สถานะ: กำลังเจรจา)"}</button>
        </div>
      }>
      <div className="space-y-4">
        <label className="text-sm space-y-1 block"><span className="text-slate-600">รูปแบบ</span>
          <select value={kind} onChange={(e) => { setKind(e.target.value); setDirty(true); }} className="h-11 sm:h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
            <option value="">— เลือกรูปแบบ —</option>
            {RESTRUCTURE_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label} — {k.hint}</option>)}
          </select>
        </label>
        <div className="rounded-lg border border-slate-200 overflow-hidden">
          <div className="grid grid-cols-[1fr_auto_1fr] gap-2 px-3 py-2 bg-slate-50 text-xs text-slate-500"><span>ช่อง</span><span className="text-right w-28">ตอนนี้</span><span>ใหม่ (ที่ตกลง/เสนอ)</span></div>
          {fields.map((f) => (
            <div key={f.key} className="grid grid-cols-[1fr_auto_1fr] gap-2 items-center px-3 py-2 border-t border-slate-100 text-sm">
              <span className="text-slate-700">{f.label}</span>
              <span className="text-right w-28 text-slate-500 text-xs">{formatTerm(f.kind, row?.[f.key])}</span>
              {f.kind === "date" ? (
                <DateInput value={terms[f.key] || ""} onChange={(v: string) => set(f.key, v || "")} />
              ) : f.kind === "money" ? (
                <MoneyInput value={terms[f.key]} onChange={(v) => set(f.key, v)} className="h-9 w-full rounded-lg border border-slate-200 px-2 text-right text-sm" />
              ) : (
                <input type="number" inputMode="decimal" min={0} step={f.kind === "int" ? 1 : "any"} value={terms[f.key]}
                  onChange={(e) => set(f.key, e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
              )}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="text-sm space-y-1 block"><span className="text-slate-600">วันที่มีผล</span>
            <DateInput value={eff} onChange={(v: string) => { setEff(v || ""); setDirty(true); }} /></label>
          <label className="text-sm space-y-1 block"><span className="text-slate-600">ค่าธรรมเนียมการปรับ</span>
            <MoneyInput value={fee ?? ""} onChange={(v) => { setFee(v === "" ? null : Number(v) || 0); setDirty(true); }} className="h-9 w-full rounded-lg border border-slate-200 px-2 text-right text-sm" /></label>
        </div>
        <label className="text-sm space-y-1 block"><span className="text-slate-600">บันทึกการเจรจา</span>
          <textarea value={note} onChange={(e) => { setNote(e.target.value); setDirty(true); }} rows={3}
            placeholder="คุยกับใคร · เงื่อนไขที่เสนอ · เอกสารที่ต้องเตรียม" className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" /></label>
        <div className="text-sm space-y-1"><span className="text-slate-600">เอกสาร (หนังสือขอปรับ / ข้อเสนอธนาคาร)</span>
          <ImageAttachKeys value={keys} onChange={(v: string[]) => { setKeys(v); setDirty(true); }} folder="debt-restructures" maxSize={20} contextLabel="เอกสารปรับโครงสร้างหนี้" />
        </div>
      </div>
    </ERPModal>
  );
}

/** ผูกก้อนเดิม↔ก้อนใหม่ + รูปแบบ (แก้ได้ทุกสถานะ · ไม่แตะยอดหนี้) — ยืนยันก่อนบันทึก · audit ฝั่ง API (debt_restructure.meta) */
function LinkForm({ item, debtId, debtOptions, onClose, onSaved }: {
  item: Item; debtId: string; debtOptions: DebtLinkOption[];
  onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [kind, setKind] = useState<string>(item.restructure_kind ?? "");
  const [target, setTarget] = useState<string>(item.new_debt_id ?? "");
  const [ask, setAsk] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = kind !== (item.restructure_kind ?? "") || target !== (item.new_debt_id ?? "");
  const opts = debtOptions.filter((d) => d.id !== debtId).map((d) => ({ value: d.id, label: d.label, sub: d.sub }));
  const targetLabel = debtOptions.find((d) => d.id === target)?.label;

  const save = async () => {
    setSaving(true);
    const r = await apiFetch("/api/debt-restructure", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "meta", id: item.id, restructure_kind: kind || null, new_debt_id: target || null, new_debt_module: debtOptions.find((d) => d.id === target)?.module }),
    });
    const j = await r.json().catch(() => ({}));
    setSaving(false); setAsk(false);
    if (!r.ok) { toast.error(j?.error || "บันทึกไม่สำเร็จ"); return; }
    toast.success("บันทึกแล้ว");
    await onSaved();
  };

  return (
    <ERPModal open onClose={onClose} size="md" storageKey="debt-restructure-link"
      title="รูปแบบ + ผูกก้อนใหม่"
      description="ใช้เมื่อปรับโครงสร้างแล้วได้หนี้ก้อนใหม่ (เช่น รวมหนี้ / แปลงหนี้) — ก้อนเดิมไม่ถูกลบ เก็บประวัติไว้"
      hasUnsavedChanges={dirty}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="h-11 sm:h-9 px-4 rounded-lg border border-slate-200 text-sm">ยกเลิก</button>
          <button type="button" onClick={() => setAsk(true)} disabled={!dirty || saving} className="h-11 sm:h-9 px-4 rounded-lg bg-orange-600 text-white text-sm font-medium disabled:opacity-50">บันทึก</button>
        </div>
      }>
      <div className="space-y-4">
        <label className="text-sm space-y-1 block"><span className="text-slate-600">รูปแบบ</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="h-11 sm:h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
            <option value="">— ไม่ระบุ —</option>
            {RESTRUCTURE_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </label>
        <div className="text-sm space-y-1"><span className="text-slate-600">ก้อนใหม่ที่ได้จากการปรับ</span>
          <SearchableSelect value={target} options={opts} onChange={setTarget} placeholder="— ค้นหาหนี้ก้อนใหม่ —" />
          {target && <button type="button" onClick={() => setTarget("")} className="text-xs text-slate-500 hover:underline">ไม่ผูก</button>}
          <p className="text-[11px] text-slate-400">ถ้ายังไม่มีก้อนใหม่ในระบบ กด &quot;เพิ่มหนี้ใหม่&quot; ที่หัวหน้าก่อน แล้วกลับมาผูก</p>
        </div>
      </div>
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={save} loading={saving}
        title="บันทึกรูปแบบ / การผูกก้อน?"
        message={`รูปแบบ: ${kind ? RESTRUCTURE_KIND_LABEL[kind as RestructureKind] : "ไม่ระบุ"} · ก้อนใหม่: ${targetLabel ?? "ไม่ผูก"} — ยอดหนี้ทั้งสองก้อนไม่เปลี่ยน`} />
    </ERPModal>
  );
}
