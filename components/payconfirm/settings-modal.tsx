"use client";
/**
 * ตั้งค่า PayConfirm (ข้อ 5.3) — บัญชีธนาคารบริษัท (เพิ่ม / แก้ / ลบแบบเก็บไว้ / กู้คืน · เลือกบริษัท LM / ISG) + สวิตช์ตัดเองเมื่อตรงชัด
 *   + เฟส 2: เมลแจ้งโอน (กล่อง Gmail · ผู้ส่งของธนาคาร · สวิตช์ดึงอัตโนมัติ เริ่มปิด)
 *   สมาชิกกลุ่ม LINE + บอทถามบัญชี = เฟส 3
 *   ทุกการบันทึกมีกล่องยืนยัน · audit ที่ API (/api/payconfirm/bank-accounts · /api/payconfirm/settings)
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import type { PayConfirmSettings } from "@/lib/payconfirm";
import type { PayConfirmMailSettings } from "@/lib/payconfirm-mail";
import { AccountChip } from "./index";
import { readJson, type BankAccount } from "./shared";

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
        <section>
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

        <MailSettingsSection mayManage={mayManage} />

        <section className="rounded-md bg-slate-50 p-3 text-xs text-slate-500">
          สมาชิกกลุ่ม LINE รับสลิป + บอทถามว่าจ่ายจากบัญชีไหน จะเปิดในเฟส 3
        </section>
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
