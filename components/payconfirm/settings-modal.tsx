"use client";
/**
 * ตั้งค่า PayConfirm (ข้อ 5.3) — บัญชีธนาคารบริษัท (เพิ่ม / แก้ / ลบแบบเก็บไว้ / กู้คืน · เลือกบริษัท LM / ISG) + สวิตช์ตัดเองเมื่อตรงชัด
 *   + เฟส 2: เมลแจ้งโอน (กล่อง Gmail · ผู้ส่งของธนาคาร · สวิตช์ดึงอัตโนมัติ เริ่มปิด)
 *   + รอบ 3: สมาชิกกลุ่ม LINE รับสลิป + บัญชีที่แต่ละคนใช้ (/api/payconfirm/members) · เตือนเงินไม่พอวันตัด: ผูกยอดตั้งต้น↔บัญชี + หนี้↔บัญชีหัก (/api/payconfirm/debit-watch)
 *   บอทถามบัญชีใน LINE ยังไม่ทำ (บริษัทยังไม่มี LINE OA)
 *   ทุกการบันทึกมีกล่องยืนยัน · audit ที่ API (/api/payconfirm/bank-accounts · /api/payconfirm/settings)
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import type { PayConfirmSettings, SlipGroupMember } from "@/lib/payconfirm";
import { formatDate } from "@/lib/date";
import type { PayConfirmMailSettings } from "@/lib/payconfirm-mail";
import { AccountChip } from "./index";
import { baht, readJson, type BankAccount } from "./shared";

type Bank = { id: string; name: string; code: string | null };
type Company = { id: string; company_code: string; name: string };
type Form = { id?: string; company_id: string; bank_id: string; account_no: string; account_name: string; nickname: string };
type Ask = { title: string; message: string; confirmText: string; danger?: boolean; run: () => Promise<void> };

const EMPTY: Form = { company_id: "", bank_id: "", account_no: "", account_name: "", nickname: "" };

export function PayConfirmSettingsModal({ open, onClose, mayManage, settings }: { open: boolean; onClose: () => void; mayManage: boolean; settings: PayConfirmSettings }) {
  const toast = useToast();
  const [list, setList] = useState<BankAccount[]>([]);
  const [banks, setBanks] = useState<Bank[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoCut, setAutoCut] = useState(settings.autoCut);
  const [showDeleted, setShowDeleted] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch("/api/payconfirm/bank-accounts?all=1");
    const j = await readJson(res);
    if (res.ok && !j.error) {
      setList((j.data ?? []) as BankAccount[]);
      setBanks((j.banks ?? []) as Bank[]);
      setCompanies((j.companies ?? []) as Company[]);
    } else toast.error(String(j.error || "โหลดบัญชีไม่สำเร็จ"));
    setLoading(false);
  }, [toast]);
  useEffect(() => { if (open) load(); }, [open, load]);

  const send = async (url: string, method: string, body?: unknown) => {
    const res = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await readJson(res);
    if (!res.ok || j.error) throw new Error(String(j.error || "บันทึกไม่สำเร็จ"));
    return j;
  };

  const runAsk = async () => {
    if (!ask) return;
    setBusy(true);
    try { await ask.run(); setAsk(null); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  const saveForm = () => {
    if (!form) return;
    if (!form.company_id) return toast.warning("เลือกบริษัทเจ้าของบัญชี");
    if (!form.bank_id) return toast.warning("เลือกธนาคาร");
    if (!/\d{3,}/.test(form.account_no)) return toast.warning("ใส่เลขบัญชี");
    setAsk({
      title: form.id ? "บันทึกการแก้บัญชี?" : "เพิ่มบัญชีธนาคารบริษัท?",
      message: `${companies.find((c) => c.id === form.company_id)?.name ?? ""} · ${banks.find((b) => b.id === form.bank_id)?.name ?? ""} ${form.account_no}`,
      confirmText: "บันทึก",
      run: async () => {
        await send("/api/payconfirm/bank-accounts", form.id ? "PATCH" : "POST", form);
        toast.success(form.id ? "แก้บัญชีแล้ว" : "เพิ่มบัญชีแล้ว");
        setForm(null); await load();
      },
    });
  };

  const del = (a: BankAccount) => setAsk({
    title: "ลบบัญชีนี้?", message: `${a.label} — เก็บไว้ในรายการที่ลบ กู้คืนได้ · สลิปเดิมที่อ้างบัญชีนี้ไม่หาย`, confirmText: "ลบ", danger: true,
    run: async () => {
      await send(`/api/payconfirm/bank-accounts?id=${a.id}`, "DELETE");
      toast.undo("ลบบัญชีแล้ว", async () => { await send("/api/payconfirm/bank-accounts", "PATCH", { id: a.id, is_active: true }); toast.success("กู้คืนแล้ว"); await load(); });
      await load();
    },
  });

  const restore = (a: BankAccount) => setAsk({
    title: "กู้คืนบัญชีนี้?", message: a.label, confirmText: "กู้คืน",
    run: async () => { await send("/api/payconfirm/bank-accounts", "PATCH", { id: a.id, is_active: true }); toast.success("กู้คืนแล้ว"); await load(); },
  });

  const toggleAuto = () => {
    const next = !autoCut;
    setAsk({
      title: next ? "เปิดตัดยอดเองเมื่อตรงชัด?" : "ปิดตัดยอดเอง?",
      message: next ? "สลิปที่ยอดตรง + ชื่อตรง + มีรายการเดียว จะถูกตัดยอดทันทีหลังอัปโหลด (ยกเลิกได้ภายหลัง) · กรณีไม่ชัวร์ยังถามเสมอ" : "ทุกสลิปจะรอให้คนกดยืนยันก่อนตัดยอด",
      confirmText: next ? "เปิด" : "ปิด",
      run: async () => { await send("/api/payconfirm/settings", "PATCH", { autoCut: next }); setAutoCut(next); toast.success(next ? "เปิดตัดเองแล้ว" : "ปิดตัดเองแล้ว"); },
    });
  };

  const active = list.filter((a) => a.is_active);
  const deleted = list.filter((a) => !a.is_active);
  const field = "w-full rounded border border-slate-300 px-2 py-1.5 text-sm";

  return (
    <ERPModal open={open} onClose={onClose} title="ตั้งค่า · ยืนยันการจ่ายจากสลิป" size="md" defaultExpanded={false} storageKey="payconfirm-settings" hasUnsavedChanges={!!form}>
      <div className="space-y-5 text-sm">
        <MembersSection mayManage={mayManage} accounts={active} />

        <section className="border-t border-slate-100 pt-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-medium">บัญชีธนาคารบริษัท</h3>
            {mayManage && !form && <button type="button" onClick={() => setForm({ ...EMPTY })} className="flex items-center gap-1 text-blue-700 hover:underline"><Icon value="i:plus" size={14} /> เพิ่มบัญชี</button>}
          </div>
          {loading ? <LoadingState rows={2} /> : active.length === 0 && !form ? (
            <div className="rounded border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500">ยังไม่มีบัญชี — เพิ่มบัญชีจริงของบริษัท (ข้อมูลในภาพดีไซน์เป็นตัวอย่าง)</div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {active.map((a) => (
                <div key={a.id} className="flex items-center gap-2 px-3 py-2">
                  <AccountChip acc={a} />
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{a.account_name}</span>
                  {mayManage && <>
                    <button type="button" aria-label="แก้ไข" title="แก้ไข" onClick={() => setForm({ id: a.id, company_id: a.company_id ?? "", bank_id: a.bank_id ?? "", account_no: a.account_no, account_name: a.account_name, nickname: a.nickname })} className="text-slate-500 hover:text-slate-800"><Icon value="i:pencil" size={15} title="แก้ไข" /></button>
                    <button type="button" aria-label="ลบ" title="ลบ" onClick={() => del(a)} className="text-slate-500 hover:text-red-700"><Icon value="i:trash" size={15} title="ลบ" /></button>
                  </>}
                </div>
              ))}
            </div>
          )}

          {form && (
            <div className="mt-3 space-y-2 rounded-md border border-orange-200 bg-orange-50/40 p-3">
              <div className="text-xs font-medium">{form.id ? "แก้บัญชี" : "เพิ่มบัญชีใหม่"}</div>
              <div className="flex gap-2">
                {companies.map((c) => (
                  <button key={c.id} type="button" onClick={() => setForm({ ...form, company_id: c.id })}
                    className={`rounded-full border px-3 py-1 text-xs ${form.company_id === c.id ? "text-white" : "bg-white text-slate-700"}`}
                    style={form.company_id === c.id ? { background: c.company_code === "ISG" ? "#E8590C" : "#1B2A5C", borderColor: "transparent" } : undefined}>
                    {c.company_code === "LOUIS" ? "LM" : c.company_code} · {c.name}
                  </button>
                ))}
              </div>
              <select value={form.bank_id} onChange={(e) => setForm({ ...form, bank_id: e.target.value })} className={field}>
                <option value="">เลือกธนาคาร</option>
                {banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <input value={form.account_no} onChange={(e) => setForm({ ...form, account_no: e.target.value })} placeholder="เลขบัญชี เช่น 123-4-56789-0" className={field} inputMode="numeric" />
              <input value={form.account_name} onChange={(e) => setForm({ ...form, account_name: e.target.value })} placeholder="ชื่อบัญชี (ตามสมุด)" className={field} />
              <input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} placeholder="ชื่อเรียก เช่น บัญชีจ่ายร้าน (ไม่บังคับ)" className={field} />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setForm(null)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5">ยกเลิก</button>
                <button type="button" onClick={saveForm} className="rounded-md px-3 py-1.5 text-white" style={{ background: "#E8590C" }}>บันทึก</button>
              </div>
            </div>
          )}

          {deleted.length > 0 && (
            <div className="mt-2">
              <button type="button" onClick={() => setShowDeleted((v) => !v)} className="text-xs text-slate-500 hover:underline">บัญชีที่ลบไว้ ({deleted.length})</button>
              {showDeleted && deleted.map((a) => (
                <div key={a.id} className="flex items-center gap-2 px-1 py-1 text-xs text-slate-500">
                  <span className="flex-1 truncate line-through">{a.label}</span>
                  {mayManage && <button type="button" onClick={() => restore(a)} className="text-blue-700 hover:underline">กู้คืน</button>}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="flex items-start justify-between gap-3 border-t border-slate-100 pt-4">
          <div>
            <div className="font-medium">ตัดยอดเองเมื่อตรงชัด</div>
            <div className="text-xs text-slate-500">ยอดตรง + ชื่อตรง + มีรายการเดียว → ตัดให้ทันทีหลังอัปโหลด · ไม่ชัวร์ = ถามเสมอ · เงินเดือนถามเสมอ</div>
          </div>
          <button type="button" role="switch" aria-checked={autoCut} disabled={!mayManage} onClick={toggleAuto}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${autoCut ? "bg-emerald-500" : "bg-slate-300"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${autoCut ? "left-5" : "left-0.5"}`} />
          </button>
        </section>

        <DebitWatchSection mayManage={mayManage} accounts={active} />

        <MailSettingsSection mayManage={mayManage} />

      </div>

      {ask && <ConfirmDialog open onClose={() => { if (!busy) setAsk(null); }} onConfirm={runAsk} title={ask.title} message={ask.message} confirmText={ask.confirmText} cancelText="ยกเลิก" variant={ask.danger ? "danger" : "default"} loading={busy} />}
    </ERPModal>
  );
}

/** เฟส 2 — ตั้งค่าดึงเมลแจ้งโอน (บันทึกแยกปุ่ม · กล่องยืนยัน · audit ที่ API) */
function MailSettingsSection({ mayManage }: { mayManage: boolean }) {
  const toast = useToast();
  const [conns, setConns] = useState<string[]>([]);
  const [saved, setSaved] = useState<PayConfirmMailSettings | null>(null);
  const [form, setForm] = useState<PayConfirmMailSettings | null>(null);
  const [senders, setSenders] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await apiFetch("/api/payconfirm/mail");
    const j = await readJson(res);
    if (!res.ok || j.error) return;
    const s = j.settings as PayConfirmMailSettings;
    setConns(((j.connections ?? []) as { email: string }[]).map((c) => c.email.toLowerCase()));
    setSaved(s); setForm(s); setSenders(Object.fromEntries(s.banks.map((b) => [b.key, b.from.join(", ")])));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!form || !saved) return null;

  const next: PayConfirmMailSettings = { ...form, banks: form.banks.map((b) => ({ ...b, from: (senders[b.key] ?? "").split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean) })) };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true);
    try {
      const res = await apiFetch("/api/payconfirm/mail", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error(String(j.error || "บันทึกไม่สำเร็จ"));
      toast.success("บันทึกค่าตั้งเมลแล้ว"); setAsk(false); await load();
    } catch (e) { toast.error((e as Error).message); setAsk(false); } finally { setBusy(false); }
  };
  const toggle = (e: string) => setForm({ ...form, boxes: form.boxes.includes(e) ? form.boxes.filter((x) => x !== e) : [...form.boxes, e] });

  return (
    <section className="space-y-3 border-t border-slate-100 pt-4">
      <h3 className="font-medium">เมลแจ้งโอนจากธนาคาร</h3>
      <div>
        <div className="mb-1 text-xs text-slate-500">กล่องที่ดึงเมลอัตโนมัติ</div>
        {conns.length === 0 ? <div className="text-xs text-slate-500">ยังไม่มีกล่องที่เชื่อม Gmail — เชื่อมได้จากปุ่ม &quot;ดึงเมล&quot;</div> : (
          <div className="flex flex-wrap gap-1.5">
            {conns.map((e) => (
              <button key={e} type="button" disabled={!mayManage} onClick={() => toggle(e)}
                className={`rounded-full border px-2.5 py-1 text-xs ${form.boxes.includes(e) ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-300 text-slate-700"}`}>{e}</button>
            ))}
          </div>
        )}
      </div>
      <div className="space-y-1.5">
        <div className="text-xs text-slate-500">ผู้ส่งของแต่ละธนาคาร (โดเมนหรืออีเมล คั่นด้วยจุลภาค)</div>
        {form.banks.map((b) => (
          <label key={b.key} className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-xs">{b.label}</span>
            <input value={senders[b.key] ?? ""} disabled={!mayManage} onChange={(e) => setSenders({ ...senders, [b.key]: e.target.value })} className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1 text-xs" placeholder="เช่น kasikornbank.com" />
          </label>
        ))}
      </div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm">ดึงเมลอัตโนมัติทุก 30 นาที</div>
          <div className="text-xs text-slate-500">ดึงจากกล่องที่เลือกข้างบน · หาคู่ให้รอกดยืนยัน (รอบอัตโนมัติไม่ตัดยอดเอง)</div>
        </div>
        <button type="button" role="switch" aria-checked={form.autoPull} disabled={!mayManage} onClick={() => setForm({ ...form, autoPull: !form.autoPull })}
          className={`relative h-6 w-11 shrink-0 rounded-full transition ${form.autoPull ? "bg-emerald-500" : "bg-slate-300"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${form.autoPull ? "left-5" : "left-0.5"}`} />
        </button>
      </div>
      {mayManage && dirty && (
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => { setForm(saved); setSenders(Object.fromEntries(saved.banks.map((b) => [b.key, b.from.join(", ")]))); }} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs">ยกเลิกการแก้</button>
          <button type="button" onClick={() => { if (next.autoPull && !next.boxes.length) { toast.warning("เลือกกล่องเมลก่อนเปิดดึงอัตโนมัติ"); return; } setAsk(true); }} className="rounded-md px-3 py-1.5 text-xs text-white" style={{ background: "#E8590C" }}>บันทึกค่าตั้งเมล</button>
        </div>
      )}
      {ask && <ConfirmDialog open onClose={() => { if (!busy) setAsk(false); }} onConfirm={save} loading={busy} title="บันทึกค่าตั้งเมลแจ้งโอน?" confirmText="บันทึก" cancelText="ยกเลิก"
        message={next.autoPull ? `ระบบจะดึงเมลจาก ${next.boxes.join(", ")} เองทุก ~30 นาที` : "ดึงเมลเฉพาะตอนกดปุ่ม ดึงเมล"} />}
    </section>
  );
}

/** ช่องเลือกบัญชีบริษัท (ใช้ซ้ำในตั้งค่า) */
function AccountSelect({ value, accounts, onChange, disabled, emptyLabel }: { value: string | null; accounts: BankAccount[]; onChange: (v: string | null) => void; disabled?: boolean; emptyLabel: string }) {
  return (
    <select value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}
      className="min-h-[40px] w-full rounded border border-slate-300 bg-white px-2 text-xs md:w-56">
      <option value="">{emptyLabel}</option>
      {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
    </select>
  );
}

type MemberForm = { id?: string; name: string; role: string; user_email: string; account_ids: string[] };
const EMPTY_MEMBER: MemberForm = { name: "", role: "", user_email: "", account_ids: [] };

/** สมาชิกกลุ่ม LINE รับสลิป + บัญชีที่แต่ละคนใช้ (ข้อ 5.3) · เพิ่ม / แก้ / ลบแบบเก็บไว้ / กู้คืน · กล่องยืนยัน + audit ที่ API */
function MembersSection({ mayManage, accounts }: { mayManage: boolean; accounts: BankAccount[] }) {
  const toast = useToast();
  const [list, setList] = useState<SlipGroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<MemberForm | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await apiFetch("/api/payconfirm/members?all=1");
    const j = await readJson(res);
    if (res.ok && !j.error) setList((j.data ?? []) as SlipGroupMember[]); else toast.error(String(j.error || "โหลดสมาชิกไม่สำเร็จ"));
    setLoading(false);
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const send = async (method: string, body?: unknown, q = "") => {
    const res = await apiFetch(`/api/payconfirm/members${q}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await readJson(res);
    if (!res.ok || j.error) throw new Error(String(j.error || "บันทึกไม่สำเร็จ"));
  };
  const runAsk = async () => { if (!ask) return; setBusy(true); try { await ask.run(); setAsk(null); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };

  const accLabel = (id: string) => accounts.find((a) => a.id === id)?.label ?? "บัญชีที่ลบไปแล้ว";
  const save = () => {
    if (!form) return;
    if (!form.name.trim()) return toast.warning("ใส่ชื่อสมาชิก");
    setAsk({
      title: form.id ? "บันทึกการแก้สมาชิก?" : "เพิ่มสมาชิกกลุ่มรับสลิป?",
      message: `${form.name}${form.role ? ` · ${form.role}` : ""} · ใช้ ${form.account_ids.length ? form.account_ids.map(accLabel).join(", ") : "ยังไม่ติ๊กบัญชี"}`,
      confirmText: "บันทึก",
      run: async () => {
        await send(form.id ? "PATCH" : "POST", { ...form, user_email: form.user_email.trim() || null });
        toast.success(form.id ? "แก้สมาชิกแล้ว" : "เพิ่มสมาชิกแล้ว"); setForm(null); await load();
      },
    });
  };
  const del = (m: SlipGroupMember) => setAsk({
    title: "ลบสมาชิกนี้?", message: `${m.name} — เก็บไว้ในรายการที่ลบ กู้คืนได้`, confirmText: "ลบ", danger: true,
    run: async () => {
      await send("DELETE", undefined, `?id=${m.id}`);
      toast.undo("ลบสมาชิกแล้ว", async () => { try { await send("PATCH", { id: m.id, is_active: true }); toast.success("กู้คืนแล้ว"); await load(); } catch (e) { toast.error((e as Error).message); } });
      await load();
    },
  });
  const restore = (m: SlipGroupMember) => setAsk({
    title: "กู้คืนสมาชิกนี้?", message: m.name, confirmText: "กู้คืน",
    run: async () => { await send("PATCH", { id: m.id, is_active: true }); toast.success("กู้คืนแล้ว"); await load(); },
  });

  const active = list.filter((m) => m.is_active);
  const deleted = list.filter((m) => !m.is_active);
  const field = "w-full rounded border border-slate-300 px-2 py-1.5 text-sm";

  return (
    <section className="border-t border-slate-100 pt-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-medium">สมาชิกกลุ่ม LINE รับสลิป</h3>
        {mayManage && !form && <button type="button" onClick={() => setForm({ ...EMPTY_MEMBER })} className="flex min-h-[40px] items-center gap-1 text-blue-700 hover:underline"><Icon value="i:plus" size={14} /> เพิ่มสมาชิก</button>}
      </div>
      {loading ? <LoadingState rows={2} /> : active.length === 0 && !form ? (
        <div className="rounded border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500">
          ยังไม่มีสมาชิก — ใส่คนที่มีหน้าที่โอนเงินจริง (ชื่อ + หน้าที่) แล้วติ๊กบัญชีที่แต่ละคนใช้ · ข้อมูลในภาพดีไซน์เป็นตัวอย่าง ต้องใส่ของจริง
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
          {active.map((m) => (
            <div key={m.id} className="flex items-start gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm">{m.name}{m.role && <span className="text-xs text-slate-500"> · {m.role}</span>}</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {m.account_ids.length ? m.account_ids.map((id) => <AccountChip key={id} acc={accounts.find((a) => a.id === id)} />) : <span className="text-xs text-slate-400">ยังไม่ติ๊กบัญชี</span>}
                </div>
                {m.user_email && <div className="mt-0.5 text-[11px] text-slate-400">ผู้ใช้ ERP: {m.user_email}</div>}
              </div>
              {mayManage && <>
                <button type="button" aria-label="แก้ไข" title="แก้ไข" onClick={() => setForm({ id: m.id, name: m.name, role: m.role, user_email: m.user_email ?? "", account_ids: [...m.account_ids] })} className="flex h-10 w-10 items-center justify-center text-slate-500 hover:text-slate-800"><Icon value="i:pencil" size={15} title="แก้ไข" /></button>
                <button type="button" aria-label="ลบ" title="ลบ" onClick={() => del(m)} className="flex h-10 w-10 items-center justify-center text-slate-500 hover:text-red-700"><Icon value="i:trash" size={15} title="ลบ" /></button>
              </>}
            </div>
          ))}
        </div>
      )}

      {form && (
        <div className="mt-3 space-y-2 rounded-md border border-orange-200 bg-orange-50/40 p-3">
          <div className="text-xs font-medium">{form.id ? "แก้สมาชิก" : "เพิ่มสมาชิกใหม่"}</div>
          <div className="grid gap-2 md:grid-cols-2">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="ชื่อ เช่น นิด" className={field} />
            <input value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} placeholder="หน้าที่ เช่น บัญชี / จัดซื้อ" className={field} />
          </div>
          <input value={form.user_email} onChange={(e) => setForm({ ...form, user_email: e.target.value })} placeholder="อีเมลที่ใช้เข้า ERP (ไม่บังคับ) — สลิปที่คนนี้อัป ระบบจะถามบัญชีของเขาให้" className={field} inputMode="email" />
          <div>
            <div className="mb-1 text-xs text-slate-500">บัญชีที่คนนี้ใช้โอน</div>
            {accounts.length === 0 ? <div className="text-xs text-slate-500">ยังไม่มีบัญชีบริษัท — เพิ่มที่ "บัญชีธนาคารบริษัท" ข้างบนก่อน</div> : (
              <div className="grid gap-1 md:grid-cols-2">
                {accounts.map((a) => {
                  const on = form.account_ids.includes(a.id);
                  return (
                    <label key={a.id} className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded border border-slate-200 bg-white px-2">
                      <input type="checkbox" checked={on} onChange={() => setForm({ ...form, account_ids: on ? form.account_ids.filter((x) => x !== a.id) : [...form.account_ids, a.id] })} />
                      <AccountChip acc={a} />
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setForm(null)} className="min-h-[40px] rounded-md border border-slate-300 bg-white px-3">ยกเลิก</button>
            <button type="button" onClick={save} className="min-h-[40px] rounded-md px-3 text-white" style={{ background: "#E8590C" }}>บันทึก</button>
          </div>
        </div>
      )}

      {deleted.length > 0 && (
        <div className="mt-2">
          <button type="button" onClick={() => setShowDeleted((v) => !v)} className="text-xs text-slate-500 hover:underline">สมาชิกที่ลบไว้ ({deleted.length})</button>
          {showDeleted && deleted.map((m) => (
            <div key={m.id} className="flex items-center gap-2 px-1 py-1 text-xs text-slate-500">
              <span className="flex-1 truncate line-through">{m.name}{m.role ? ` · ${m.role}` : ""}</span>
              {mayManage && <button type="button" onClick={() => restore(m)} className="min-h-[32px] text-blue-700 hover:underline">กู้คืน</button>}
            </div>
          ))}
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">บอทใน LINE ถามว่าจ่ายจากบัญชีไหน ยังทำไม่ได้ (บริษัทยังไม่มี LINE OA) — ตอนนี้หน้า PayConfirm ถามแทนจากบัญชีที่ติ๊กไว้</p>
      {ask && <ConfirmDialog open onClose={() => { if (!busy) setAsk(null); }} onConfirm={runAsk} title={ask.title} message={ask.message} confirmText={ask.confirmText} cancelText="ยกเลิก" variant={ask.danger ? "danger" : "default"} loading={busy} />}
    </section>
  );
}

type DebitWatchResp = { balances: { id: string; label: string; amount: number; as_of_date: string; bank_account_id: string | null }[]; debts: { kind: "loan" | "card"; id: string; label: string; debit_account_id: string | null }[]; missing: string[]; warnings: { accountLabel: string; date: string }[] };

/** เตือนเงินไม่พอวันตัด (ข้อ 5.5) — ผูกบัญชีกับยอดเงินตั้งต้น + ตั้งว่าหนี้ไหนหักอัตโนมัติจากบัญชีไหน · เปลี่ยนแต่ละช่อง = กล่องยืนยัน + audit */
function DebitWatchSection({ mayManage, accounts }: { mayManage: boolean; accounts: BankAccount[] }) {
  const toast = useToast();
  const [data, setData] = useState<DebitWatchResp | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [showDebts, setShowDebts] = useState(false);

  const load = useCallback(async () => {
    const res = await apiFetch("/api/payconfirm/debit-watch");
    const j = await readJson(res);
    if (res.ok && !j.error) setData(j as unknown as DebitWatchResp); else toast.error(String(j.error || "โหลดข้อมูลเตือนวันตัดไม่สำเร็จ"));
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const accLabel = (id: string | null) => (id ? accounts.find((a) => a.id === id)?.label ?? "บัญชีที่ลบไปแล้ว" : "ไม่ผูก");
  const change = (kind: "balance" | "loan" | "card", id: string, name: string, from: string | null, to: string | null) => setAsk({
    title: kind === "balance" ? "ผูกยอดเงินตั้งต้นกับบัญชีนี้?" : "ตั้งบัญชีหักอัตโนมัติ?",
    message: `${name}: ${accLabel(from)} → ${accLabel(to)}`,
    confirmText: "บันทึก",
    run: async () => {
      const send = async (v: string | null) => {
        const res = await apiFetch("/api/payconfirm/debit-watch", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id, account_id: v }) });
        const j = await readJson(res);
        if (!res.ok || j.error) throw new Error(String(j.error || "บันทึกไม่สำเร็จ"));
      };
      await send(to);
      toast.undo("บันทึกแล้ว", async () => { try { await send(from); toast.success("ย้อนกลับแล้ว"); await load(); } catch (e) { toast.error((e as Error).message); } });
      await load();
    },
  });
  const runAsk = async () => { if (!ask) return; setBusy(true); try { await ask.run(); setAsk(null); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };

  if (!data) return null;
  const linkedDebts = data.debts.filter((d) => d.debit_account_id).length;

  return (
    <section className="space-y-3 border-t border-slate-100 pt-4">
      <div>
        <h3 className="font-medium">เตือนเงินไม่พอวันตัด (หักบัญชีอัตโนมัติ)</h3>
        <p className="text-xs text-slate-500">ระบบเอายอดเงินตั้งต้นของบัญชี (จากหน้ากระแสเงินสด) ลบงวดหนี้ที่หักบัญชีนั้นตามลำดับวัน ถ้าจะไม่พอ ขึ้นแถบแดงเตือนบนหน้านี้ล่วงหน้า 30 วัน</p>
      </div>
      {data.missing.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          ยังเตือนไม่ได้ — ต้องตั้งก่อน: {data.missing.join(" · ")}
        </div>
      )}

      <div>
        <div className="mb-1 text-xs font-medium text-slate-600">ยอดเงินตั้งต้นแต่ละแถว คือบัญชีไหน</div>
        {data.balances.length === 0 ? (
          <div className="text-xs text-slate-500">ยังไม่มียอดเงินตั้งต้น — เพิ่มที่หน้า <a href="/cashflow" className="text-blue-700 underline">กระแสเงินสด</a> (ยอดเงินสด/เงินฝากตั้งต้น)</div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {data.balances.map((b) => (
              <div key={b.id} className="flex flex-col gap-1 px-3 py-2 md:flex-row md:items-center">
                <span className="min-w-0 flex-1 text-sm">{b.label} <span className="text-xs text-slate-500">· {baht(b.amount)} ณ {formatDate(b.as_of_date)}</span></span>
                <AccountSelect value={b.bank_account_id} accounts={accounts} disabled={!mayManage} emptyLabel="ยังไม่ผูกบัญชี"
                  onChange={(v) => change("balance", b.id, b.label, b.bank_account_id, v)} />
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <button type="button" onClick={() => setShowDebts((v) => !v)} className="flex min-h-[40px] items-center gap-1 text-xs font-medium text-slate-600">
          <Icon value="i:chevron-right" size={14} className={showDebts ? "rotate-90" : ""} /> หนี้ที่หักบัญชีอัตโนมัติ ({linkedDebts} จาก {data.debts.length})
        </button>
        {showDebts && (data.debts.length === 0 ? <div className="text-xs text-slate-500">ยังไม่มีหนี้ในระบบ</div> : (
          <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {data.debts.map((d) => (
              <div key={`${d.kind}:${d.id}`} className="flex flex-col gap-1 px-3 py-2 md:flex-row md:items-center">
                <span className="min-w-0 flex-1 text-sm"><span className="mr-1 rounded bg-slate-100 px-1 text-[11px] text-slate-600">{d.kind === "loan" ? "เงินกู้" : "บัตร/หนี้"}</span>{d.label}</span>
                <AccountSelect value={d.debit_account_id} accounts={accounts} disabled={!mayManage} emptyLabel="ไม่หักอัตโนมัติ (โอนเอง)"
                  onChange={(v) => change(d.kind, d.id, d.label, d.debit_account_id, v)} />
              </div>
            ))}
          </div>
        ))}
      </div>
      {ask && <ConfirmDialog open onClose={() => { if (!busy) setAsk(null); }} onConfirm={runAsk} title={ask.title} message={ask.message} confirmText={ask.confirmText} cancelText="ยกเลิก" loading={busy} />}
    </section>
  );
}
