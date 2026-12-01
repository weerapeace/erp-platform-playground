"use client";

// 💸🚫 ป๊อปตั้งค่าของเช็กข้ามร้าน (เจ้าของเลือก 2026-12-01 ข้อ 2, 6, 9)
//   PriceRulesModal  = เกณฑ์ราคาผิดปกติ (ขั้นต่ำ ฿ · ต่ำกว่าระบบ % · ร้านต่างกัน %) · บันทึกแล้วกดย้อนกลับได้
//   BannedWordsModal = คลังคำต้องห้าม: เพิ่ม/แก้/ปิด/ลบ (ถังขยะ กู้คืนได้) · เลือกร้าน · คำแนะนำแทน · ชุดคำเริ่มต้นให้กดเพิ่มทีละคำ
// ของกลาง: ERPModal · ConfirmDialog · ERPInput · ERPSelect · toast.undo · Icon · API /api/platform-catalog/{price-rules,banned-words}

import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { ERPInput, ERPSelect } from "@/components/form";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { BANNED_KIND_LABEL, type BannedKind } from "@/lib/banned-words";
import type { PriceRules } from "@/lib/platform-price-alert";

const SHOPS: { code: string; label: string }[] = [
  { code: "shopee", label: "Shopee" }, { code: "lazada", label: "Lazada" }, { code: "tiktok", label: "TikTok" },
  { code: "line_shopping", label: "LINE" }, { code: "website", label: "เว็บไซต์" },
];
const shopLabel = (c: string) => SHOPS.find((s) => s.code === c)?.label ?? c;

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await apiFetch(url, init);
  const j = await r.json().catch(() => ({ error: `ระบบตอบผิดพลาด (HTTP ${r.status})` }));
  if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
  return j as T;
}

/** ตั้งเกณฑ์ราคาผิดปกติ */
export function PriceRulesModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [rules, setRules] = useState<PriceRules | null>(null);
  const [base, setBase] = useState<PriceRules | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    void call<{ rules: PriceRules; can_edit: boolean }>("/api/platform-catalog/price-rules").then((j) => { setRules(j.rules); setBase(j.rules); setCanEdit(j.can_edit); }).catch((e) => toast.error((e as Error).message));
  }, [open, toast]);
  const dirty = !!rules && !!base && JSON.stringify(rules) !== JSON.stringify(base);
  const save = async () => {
    if (!rules) return;
    setSaving(true);
    try {
      const j = await call<{ rules: PriceRules; before: PriceRules }>("/api/platform-catalog/price-rules", { method: "PATCH", body: JSON.stringify(rules) });
      setBase(j.rules); onSaved(); onClose();
      toast.undo("บันทึกเกณฑ์แล้ว", async () => {
        await call("/api/platform-catalog/price-rules", { method: "PATCH", body: JSON.stringify(j.before) });
        onSaved(); toast.success("ย้อนเกณฑ์เดิมแล้ว");
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const field = (k: keyof PriceRules, label: string, unit: string, hint: string) => (
    <div>
      <div className="mb-1 text-xs text-slate-500">{label}</div>
      <div className="flex items-center gap-2">
        <ERPInput type="number" min={0} value={rules?.[k] ?? 0} disabled={!canEdit} onChange={(e) => setRules((r) => (r ? { ...r, [k]: Math.max(0, Number(e.target.value) || 0) } : r))} />
        <span className="text-sm text-slate-500">{unit}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-slate-400">{hint}</div>
    </div>
  );
  return (
    <ERPModal open={open} onClose={onClose} size="sm" title="ตั้งเกณฑ์ราคาผิดปกติ" hasUnsavedChanges={dirty}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">ยกเลิก</button>
        {canEdit && <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="h-9 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>}
      </div>}>
      {!rules ? <div className="text-sm text-slate-400">กำลังโหลด…</div> : (
        <div className="space-y-3">
          {field("min_price", "ราคาที่ลูกค้าจ่าย ต่ำกว่านี้ = เตือน", "บาท", "กันพิมพ์ราคาผิด เช่น ฿1 · 0 = ปิด")}
          {field("below_sys_pct", "ต่ำกว่าราคาขายในระบบเกิน", "%", "เทียบราคาขายของ SKU นั้นในระบบ · 0 = ปิด")}
          {field("spread_pct", "ถูกกว่าร้านอื่น (รุ่นเดียวกัน) เกิน", "%", "เทียบกับร้านที่แพงที่สุดของรุ่นนั้น · 0 = ปิด")}
          <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">&quot;ต่ำกว่าทุน&quot; เตือนเสมอ (ไม่ต้องตั้ง) · เห็นเฉพาะคนมีสิทธิ์ดูต้นทุน · ระบบแค่เตือน ไม่แก้ราคาบนร้าน</div>
          {!canEdit && <div className="text-xs text-amber-700">ดูอย่างเดียว — ต้องมีสิทธิ์แก้สินค้าบนแพลตฟอร์ม</div>}
        </div>
      )}
    </ERPModal>
  );
}

type WordRow = { id: string; word: string; kind: BannedKind; platforms: string[]; suggestion: string | null; note: string | null; is_active: boolean; deleted_at: string | null };
type Starter = { word: string; kind: BannedKind; suggestion: string | null; why: string };
type Draft = { id: string | null; word: string; kind: BannedKind; platforms: string[]; suggestion: string; note: string };
const EMPTY: Draft = { id: null, word: "", kind: "ban", platforms: [], suggestion: "", note: "" };

/** คลังคำต้องห้าม */
export function BannedWordsModal({ open, onClose, onChanged }: { open: boolean; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<WordRow[] | null>(null);
  const [starter, setStarter] = useState<Starter[]>([]);
  const [canEdit, setCanEdit] = useState(false);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [showTrash, setShowTrash] = useState(false);
  const [delFor, setDelFor] = useState<WordRow | null>(null);

  const load = useCallback(async () => {
    try {
      const j = await call<{ words: WordRow[]; starter: Starter[]; can_edit: boolean }>("/api/platform-catalog/banned-words");
      setRows(j.words); setStarter(j.starter); setCanEdit(j.can_edit);
    } catch (e) { toast.error((e as Error).message); }
  }, [toast]);
  useEffect(() => { if (open) void load(); }, [open, load]);

  const post = (body: Record<string, unknown>) => call<{ ok: boolean; id?: string; before?: Record<string, unknown> }>("/api/platform-catalog/banned-words", { method: "POST", body: JSON.stringify(body) });
  const changed = async () => { await load(); onChanged(); };

  const live = useMemo(() => (rows ?? []).filter((r) => !r.deleted_at), [rows]);
  const trash = useMemo(() => (rows ?? []).filter((r) => r.deleted_at), [rows]);
  const have = useMemo(() => new Set(live.map((r) => r.word.toLowerCase())), [live]);
  const starterLeft = starter.filter((s) => !have.has(s.word.toLowerCase()));

  const save = async () => {
    if (!edit || !edit.word.trim()) return;
    setSaving(true);
    try {
      const fields = { word: edit.word, kind: edit.kind, platforms: edit.platforms, suggestion: edit.suggestion, note: edit.note };
      if (edit.id) {
        const j = await post({ action: "update", id: edit.id, ...fields });
        const before = j.before ?? {};
        toast.undo(`แก้คำ "${edit.word}" แล้ว`, async () => { await post({ action: "update", id: edit.id, ...before }); await changed(); toast.success("ย้อนแล้ว"); });
      } else {
        const j = await post({ action: "add", ...fields });
        toast.undo(`เพิ่มคำ "${edit.word}" แล้ว`, async () => { if (j.id) await post({ action: "delete", id: j.id }); await changed(); });
      }
      setEdit(null); await changed();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  const addStarter = async (s: Starter) => {
    try {
      const j = await post({ action: "add", word: s.word, kind: s.kind, platforms: [], suggestion: s.suggestion ?? "", note: s.why });
      toast.undo(`เพิ่มคำ "${s.word}" แล้ว`, async () => { if (j.id) await post({ action: "delete", id: j.id }); await changed(); });
      await changed();
    } catch (e) { toast.error((e as Error).message); }
  };
  const toggle = async (r: WordRow) => {
    try { await post({ action: "update", id: r.id, is_active: !r.is_active }); await changed(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const remove = async () => {
    const r = delFor; setDelFor(null);
    if (!r) return;
    try {
      await post({ action: "delete", id: r.id });
      toast.undo(`ย้ายคำ "${r.word}" ไปถังขยะแล้ว`, async () => { await post({ action: "restore", id: r.id }); await changed(); toast.success("กู้คืนแล้ว"); });
      await changed();
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async (r: WordRow) => {
    try { await post({ action: "restore", id: r.id }); toast.success(`กู้คืน "${r.word}" แล้ว`); await changed(); }
    catch (e) { toast.error((e as Error).message); }
  };

  const Row = ({ r }: { r: WordRow }) => (
    <div className={`flex flex-wrap items-center gap-2 border-t border-slate-100 py-2 ${r.is_active ? "" : "opacity-60"}`}>
      <span className="font-medium text-slate-800">{r.word}</span>
      <span className={`rounded-md px-1.5 py-0.5 text-[11px] ${r.kind === "ban" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{BANNED_KIND_LABEL[r.kind]}</span>
      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{r.platforms.length ? r.platforms.map(shopLabel).join(" · ") : "ทุกร้าน"}</span>
      {r.suggestion && <span className="text-xs text-slate-500">→ แนะนำ &quot;{r.suggestion}&quot;</span>}
      {!r.is_active && <span className="text-[11px] text-slate-400">ปิดอยู่</span>}
      {canEdit && (
        <span className="ml-auto flex gap-1">
          {r.deleted_at ? (
            <button type="button" onClick={() => void restore(r)} className="h-7 rounded-md px-2 text-xs text-emerald-700 hover:bg-emerald-50">กู้คืน</button>
          ) : (
            <>
              <button type="button" onClick={() => setEdit({ id: r.id, word: r.word, kind: r.kind, platforms: r.platforms, suggestion: r.suggestion ?? "", note: r.note ?? "" })} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-slate-600 hover:bg-slate-100"><Icon name="edit" className="h-3.5 w-3.5" />แก้</button>
              <button type="button" onClick={() => void toggle(r)} className="h-7 rounded-md px-2 text-xs text-slate-600 hover:bg-slate-100">{r.is_active ? "ปิด" : "เปิด"}</button>
              <button type="button" onClick={() => setDelFor(r)} className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-rose-600 hover:bg-rose-50"><Icon name="delete" className="h-3.5 w-3.5" />ลบ</button>
            </>
          )}
        </span>
      )}
    </div>
  );

  return (
    <>
      <ERPModal open={open} onClose={onClose} size="lg" title="คลังคำต้องห้าม"
        description="ร้านแบน = ก่อนส่งขึ้นร้านต้องกดยืนยัน · ไม่อยากใช้ = เตือน · ตรวจชื่อบนร้าน + รายละเอียดของระบบ">
        {!rows ? <div className="text-sm text-slate-400">กำลังโหลด…</div> : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">{live.length.toLocaleString()} คำ{trash.length ? ` · ถังขยะ ${trash.length}` : ""}</span>
              <div className="flex gap-2">
                {trash.length > 0 && <button type="button" onClick={() => setShowTrash((v) => !v)} className="h-8 rounded-lg px-3 text-xs text-slate-600 hover:bg-slate-100">{showTrash ? "ซ่อนถังขยะ" : "ดูถังขยะ"}</button>}
                {canEdit && <button type="button" onClick={() => setEdit({ ...EMPTY })} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="add" className="h-4 w-4" />เพิ่มคำ</button>}
              </div>
            </div>
            <div className="text-sm">
              {live.length ? live.map((r) => <Row key={r.id} r={r} />) : <div className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">ยังไม่มีคำ — กด &quot;เพิ่มคำ&quot; หรือเลือกจากชุดคำเริ่มต้นด้านล่าง</div>}
            </div>
            {showTrash && trash.length > 0 && (
              <div className="text-sm"><div className="mb-1 text-xs font-medium text-slate-500">ถังขยะ</div>{trash.map((r) => <Row key={r.id} r={r} />)}</div>
            )}
            {canEdit && starterLeft.length > 0 && (
              <div className="rounded-lg bg-slate-50 p-3">
                <div className="text-xs font-medium text-slate-700">ชุดคำเริ่มต้น (กดเพิ่มทีละคำ)</div>
                <div className="mb-2 text-[11px] text-slate-500">เป็นแค่คำแนะนำจากกฎทั่วไปของร้านออนไลน์ — ควรเทียบกับกฎของแต่ละร้านจริงก่อนใช้</div>
                <div className="flex flex-wrap gap-1.5">
                  {starterLeft.map((s) => (
                    <button key={s.word} type="button" onClick={() => void addStarter(s)} title={`${s.why}${s.suggestion ? ` · แนะนำ "${s.suggestion}"` : ""}`}
                      className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs ${s.kind === "ban" ? "border-rose-200 text-rose-700 hover:bg-rose-50" : "border-amber-200 text-amber-700 hover:bg-amber-50"}`}>
                      <Icon name="add" className="h-3 w-3" />{s.word}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </ERPModal>

      <ERPModal open={!!edit} onClose={() => setEdit(null)} size="sm" title={edit?.id ? "แก้คำต้องห้าม" : "เพิ่มคำต้องห้าม"} hasUnsavedChanges={!!edit && !edit.id && !!edit.word}
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={() => setEdit(null)} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">ยกเลิก</button>
          <button type="button" disabled={saving || !edit?.word.trim()} onClick={() => void save()} className="h-9 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
        </div>}>
        {edit && (
          <div className="space-y-3">
            <div><div className="mb-1 text-xs text-slate-500">คำ</div><ERPInput value={edit.word} onChange={(e) => setEdit({ ...edit, word: e.target.value })} placeholder="ดีที่สุด" /></div>
            <div><div className="mb-1 text-xs text-slate-500">ประเภท</div>
              <ERPSelect value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as BannedKind })} options={[{ value: "ban", label: "ร้านแบน (ก่อนส่งต้องยืนยัน)" }, { value: "avoid", label: "ไม่อยากใช้ (เตือน)" }]} />
            </div>
            <div>
              <div className="mb-1 text-xs text-slate-500">ใช้กับร้าน (ไม่เลือก = ทุกร้าน)</div>
              <div className="flex flex-wrap gap-1.5">
                {SHOPS.map((s) => {
                  const on = edit.platforms.includes(s.code);
                  return <button key={s.code} type="button" aria-pressed={on} onClick={() => setEdit({ ...edit, platforms: on ? edit.platforms.filter((x) => x !== s.code) : [...edit.platforms, s.code] })}
                    className={`h-8 rounded-lg border px-3 text-xs ${on ? "border-violet-300 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{s.label}</button>;
                })}
              </div>
            </div>
            <div><div className="mb-1 text-xs text-slate-500">คำแนะนำแทน (ไม่บังคับ)</div><ERPInput value={edit.suggestion} onChange={(e) => setEdit({ ...edit, suggestion: e.target.value })} placeholder="คุณภาพดี" /></div>
            <div><div className="mb-1 text-xs text-slate-500">โน้ต (ทำไมห้าม)</div><ERPInput value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} placeholder="Shopee แจ้งเตือนเมื่อ…" /></div>
          </div>
        )}
      </ERPModal>

      <ConfirmDialog open={!!delFor} onClose={() => setDelFor(null)} onConfirm={() => void remove()} variant="danger"
        title={`ลบคำ "${delFor?.word ?? ""}"?`} message="ย้ายไปถังขยะ — กู้คืนได้จากถังขยะ หรือกดย้อนกลับในแจ้งเตือนมุมจอ" confirmText="ลบ" cancelText="ยกเลิก" />
    </>
  );
}
