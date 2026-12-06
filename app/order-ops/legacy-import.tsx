"use client";
/**
 * ย้ายข้อมูลจากแอปเก่า + สวิตช์โหมดทดลอง (สเปก 7.1 · หน้าคำสั่งพิเศษ › ตั้งค่า · สิทธิ์ order_ops.manage)
 *   1) ทดลองย้าย = ดูตัวเลขเทียบก่อน (ไม่บันทึกอะไร) · 2) ย้ายจริง (รันซ้ำได้ เพิ่มเฉพาะแถวใหม่) · ย้อนได้ (ปุ่มในแจ้งผล / ปุ่มย้อนทั้งหมด)
 *   3) ปิดโหมดทดลอง = รายการใหม่ไม่ติดป้าย "ทดลอง" (สลับกลับได้) · ล้างรายการทดลองที่ค้าง = ปุ่มในแถบเหลืองหน้างานพิเศษ
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { formatDateTime } from "@/lib/date";
import { opsJson } from "./shared";

type CasePlan = { source: number; mapped: number; new: number; already: number; in_trash: number; linked: number; open: number; open_unlinked: number; conflict: number };
type Plan = {
  source: { instructions: number; waitlist: number };
  cases?: { error: string | null; repair: CasePlan; return: CasePlan; samples: { legacy_ref: string; kind: string; order_no: string; sku: string | null; status: string; linked: boolean; note: string | null }[] };
  instructions: { mapped: number; new: number; already: number; in_trash: number; linked: number; not_order: number; orders: number; multi_orders: number };
  waitlist: { mapped: number; new: number; already: number; in_trash: number };
  by_month: { month: string; total: number; linked: number }[];
  not_order_samples: string[];
  samples: { legacy_ref: string; order_no: string; commands: string[]; engrave: boolean; engrave_text: string | null; engrave_type: string | null; note: string | null; created_at: string | null; linked: boolean }[];
  range: { from: string | null; to: string | null };
  erp_now: { instructions: number; trial: number; waitlist: number };
  trial_mode: boolean;
};
type Applied = { added: { instructions: number; waitlist: number; cases?: number }; restored: { instructions: number; waitlist: number; cases?: number }; skipped: number; errors: string[] };
/** งานซ่อม + ของคืน ที่จะเพิ่ม (ใหม่ + กู้ถังขยะ) */
const caseAdd = (p: Plan) => (p.cases ? p.cases.repair.new + p.cases.repair.in_trash + p.cases.return.new + p.cases.return.in_trash : 0);

const num = (n: number) => n.toLocaleString("th-TH");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const API = "/api/order-ops/legacy";

/** ผลทดลองย้าย งานซ่อม + ของคืน (หน้า รอของ & ซ่อม/เปลี่ยนคืน · สเปก 6 ธ.ค. 2.1) */
function CasesPlanBlock({ c }: { c: NonNullable<Plan["cases"]> }) {
  const row = (label: string, x: CasePlan) => (
    <tr key={label}>
      <td className="px-2 py-1">{label}</td>
      <td className="px-2 py-1 text-right">{num(x.source)}{x.mapped !== x.source ? <span className="text-slate-400"> → {num(x.mapped)} ใบ</span> : null}</td>
      <td className="px-2 py-1 text-right text-sky-700">{num(x.new)}</td>
      <td className="px-2 py-1 text-right">{num(x.already)}</td>
      <td className="px-2 py-1 text-right">{pct(x.linked, x.mapped)}%</td>
      <td className={`px-2 py-1 text-right ${x.open_unlinked ? "text-amber-700" : ""}`}>{num(x.open)}{x.open_unlinked ? ` (ผูกไม่ได้ ${num(x.open_unlinked)})` : ""}</td>
    </tr>
  );
  return (
    <div className="space-y-1">
      <p className="text-[12px] font-medium text-slate-600">งานซ่อม + ของคืน (แอป Repair &amp; Return)</p>
      {c.error ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-[12px] text-rose-700">{c.error} — คำสั่งพิเศษ/รอของยังย้ายได้ตามปกติ</p> : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[30rem] text-[12px]">
            <thead className="bg-slate-50 text-slate-500"><tr>
              <th className="px-2 py-1.5 text-left font-medium">หมวด</th><th className="px-2 py-1.5 text-right font-medium">แอปเก่า</th><th className="px-2 py-1.5 text-right font-medium">จะเพิ่ม</th>
              <th className="px-2 py-1.5 text-right font-medium">ย้ายแล้ว</th><th className="px-2 py-1.5 text-right font-medium">ผูกออเดอร์ได้</th><th className="px-2 py-1.5 text-right font-medium">ยังไม่ปิด</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{row("งานซ่อม", c.repair)}{row("เปลี่ยน/คืน", c.return)}</tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-slate-500">
        ของคืนออเดอร์เดียวกันหลายแถวรวมเป็นใบเดียว · งานที่ยังไม่ปิดแต่ผูกออเดอร์ไม่ได้ ขึ้นการ์ด "ผูกออเดอร์ไม่ได้" ให้พนักงานเปิดแล้วเลือกออเดอร์เอง · รูปสลิปในแอปเก่าไม่ได้ย้าย (จดไว้ในหมายเหตุ)
        {c.return.conflict ? ` · ข้าม ${num(c.return.conflict)} ใบ เพราะออเดอร์นั้นมีใบรับคืนในระบบนี้แล้ว` : ""}
      </p>
    </div>
  );
}

export function LegacyImportPanel({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<"plan" | "apply" | "undo" | "trial" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // ลิงก์ "ไปหน้าย้ายข้อมูล" จากแถบเหลือง (…#migrate) → เลื่อนมาหัวข้อนี้
  useEffect(() => { if (window.location.hash === "#migrate") document.getElementById("migrate")?.scrollIntoView({ behavior: "smooth", block: "start" }); }, []);

  const loadPlan = async () => {
    setBusy("plan"); setErr(null);
    try { setPlan(await opsJson<Plan>(API)); } catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  };
  const undoAll = async (ask = true) => {
    if (ask && !(await askConfirm({ title: "ย้อนการย้ายข้อมูลจากแอปเก่า?", message: "แถวที่ย้ายมาและยังไม่มีใครแก้ → ย้ายลงถังขยะ (กู้คืนได้ · กดย้ายจริงอีกครั้งก็กลับมา) · แถวที่มีคนแก้แล้วเก็บไว้", confirmText: "ย้อนการย้าย", variant: "danger" }))) return;
    setBusy("undo");
    try {
      const r = await opsJson<{ removed: number; kept_edited: number }>(API, { method: "DELETE" });
      toast.success(`ย้อนแล้ว ${num(r.removed)} รายการ${r.kept_edited ? ` · เก็บไว้ ${num(r.kept_edited)} รายการที่มีคนแก้แล้ว` : ""}`);
      onChanged(); void loadPlan();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const apply = async () => {
    if (!plan) return;
    const n = plan.instructions.new + plan.waitlist.new + plan.instructions.in_trash + plan.waitlist.in_trash + caseAdd(plan);
    const cs = plan.cases ? ` · งานซ่อม ${num(plan.cases.repair.new)} · ของคืน ${num(plan.cases.return.new)}` : "";
    if (!(await askConfirm({ title: `ย้ายข้อมูลจริง ${num(n)} รายการ?`, message: `คำสั่งพิเศษ ${num(plan.instructions.new)} · รอสินค้า ${num(plan.waitlist.new)}${cs}${plan.instructions.in_trash + plan.waitlist.in_trash ? ` · กู้จากถังขยะ ${num(plan.instructions.in_trash + plan.waitlist.in_trash)}` : ""} · แถวที่มีอยู่แล้วไม่แตะ · ย้อนได้จากปุ่มในแจ้งผล`, confirmText: "ย้ายข้อมูลจริง" }))) return;
    setBusy("apply");
    try {
      const r = await opsJson<Applied>(API, { method: "POST" });
      onChanged(); void loadPlan();
      if (r.errors.length) toast.error(`ย้ายได้บางส่วน: ${r.errors[0]}`);
      toast.undo(`ย้ายแล้ว: คำสั่งพิเศษ ${num(r.added.instructions + r.restored.instructions)} · รอสินค้า ${num(r.added.waitlist + r.restored.waitlist)} · ซ่อม/คืน ${num((r.added.cases ?? 0) + (r.restored.cases ?? 0))}`, () => void undoAll(false), { ms: 15_000 });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const setTrial = async (on: boolean, ask = true) => {
    if (ask && !on && !(await askConfirm({ title: "ปิดโหมดทดลอง (เริ่มใช้จริง)?", message: "รายการที่สร้างหลังจากนี้จะไม่ติดป้าย \"ทดลอง\" · รายการทดลองที่ค้างอยู่ล้างได้จากแถบเหลืองหน้างานพิเศษ · เปิดกลับได้", confirmText: "ปิดโหมดทดลอง" }))) return;
    setBusy("trial");
    try {
      await opsJson(API, { method: "PUT", body: JSON.stringify({ trial_mode: on }) });
      setPlan((p) => (p ? { ...p, trial_mode: on } : p));
      onChanged();
      toast.undo(on ? "เปิดโหมดทดลองแล้ว" : "ปิดโหมดทดลองแล้ว — เริ่มใช้จริง", () => void setTrial(!on, false));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const box = "rounded-lg bg-slate-50 p-2.5";
  const toAdd = plan ? plan.instructions.new + plan.waitlist.new + plan.instructions.in_trash + plan.waitlist.in_trash + caseAdd(plan) : 0;
  const caseAlready = plan?.cases ? plan.cases.repair.already + plan.cases.return.already : 0;

  return (
    <section id="migrate" className="scroll-mt-20">
      <h2 className="text-base font-semibold text-slate-800">ย้ายข้อมูลจากแอปเก่า</h2>
      <p className="mb-2 text-[12px] text-slate-500">แอป Order Instruction Manager (คำสั่งพิเศษ + รอสินค้า) + แอป Repair &amp; Return (งานซ่อม + ของคืน) → ระบบนี้ · กดทดลองย้ายก่อนเพื่อดูตัวเลข ยังไม่บันทึกอะไร · ย้ายจริงกดซ้ำได้ (เพิ่มเฉพาะแถวใหม่ ใช้ตอนวันสลับระบบ)</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} disabled={!!busy} onClick={() => void loadPlan()}><Icon name="search" /> {busy === "plan" ? "กำลังเทียบ…" : plan ? "เทียบใหม่" : "ทดลองย้าย (ไม่บันทึก)"}</button>
        {plan && <button type="button" disabled={!!busy || toAdd === 0} onClick={() => void apply()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"><Icon name="upload" /> {busy === "apply" ? "กำลังย้าย…" : toAdd ? `ย้ายจริง ${num(toAdd)} รายการ` : "ย้ายครบแล้ว"}</button>}
        {plan && plan.instructions.already + plan.waitlist.already + caseAlready > 0 && <button type="button" className={`${btn} border-rose-200 text-rose-600 hover:bg-rose-50`} disabled={!!busy} onClick={() => void undoAll()}><Icon name="back" /> ย้อนการย้ายทั้งหมด</button>}
        {plan && <button type="button" className={btn} disabled={!!busy} onClick={() => void setTrial(!plan.trial_mode)}><Icon name="test" /> {plan.trial_mode ? "ปิดโหมดทดลอง (เริ่มใช้จริง)" : "เปิดโหมดทดลองกลับ"}</button>}
      </div>
      {err && <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[13px] text-rose-700">{err} <button type="button" className="ml-1 underline" onClick={() => void loadPlan()}>ลองใหม่</button></div>}
      {busy === "plan" && !plan && <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />)}</div>}
      {plan && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className={box}><p className="text-[12px] text-slate-500">แอปเก่า</p><p className="text-lg font-medium text-slate-900">{num(plan.source.instructions)}</p><p className="text-[11px] text-slate-500">คำสั่ง · รอสินค้า {num(plan.source.waitlist)}</p></div>
            <div className={box}><p className="text-[12px] text-slate-500">จะเพิ่มใหม่</p><p className="text-lg font-medium text-sky-700">{num(plan.instructions.new)}</p><p className="text-[11px] text-slate-500">รอสินค้า {num(plan.waitlist.new)}{plan.instructions.in_trash ? ` · กู้ถังขยะ ${num(plan.instructions.in_trash)}` : ""}</p></div>
            <div className={box}><p className="text-[12px] text-slate-500">ย้ายมาแล้ว</p><p className="text-lg font-medium text-slate-900">{num(plan.instructions.already)}</p><p className="text-[11px] text-slate-500">ระบบนี้ตอนนี้ {num(plan.erp_now.instructions)} (ทดลอง {num(plan.erp_now.trial)})</p></div>
            <div className={box}><p className="text-[12px] text-slate-500">ผูกออเดอร์ได้</p><p className="text-lg font-medium text-slate-900">{pct(plan.instructions.linked, plan.instructions.mapped)}%</p><p className="text-[11px] text-slate-500">{num(plan.instructions.linked)}/{num(plan.instructions.mapped)} · ที่เหลือเก็บด้วยเลขออเดอร์</p></div>
          </div>
          {plan.cases && <CasesPlanBlock c={plan.cases} />}
          <p className="text-[12px] text-slate-600">
            {num(plan.instructions.orders)} ออเดอร์ ({num(plan.instructions.multi_orders)} ออเดอร์มีหลายคำสั่ง — ย้ายครบทุกแถว ไม่รวมกัน) · ช่วง {plan.range.from ? formatDateTime(plan.range.from) : "-"} → {plan.range.to ? formatDateTime(plan.range.to) : "-"}
            {" · "}ใบที่ผูกออเดอร์ไม่ได้ (ก่อน ก.ย. ศูนย์ออเดอร์ยังไม่มีข้อมูล) หน้าแพ็กยังเด้งเตือนได้จากเลขออเดอร์
          </p>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[22rem] text-[12px]">
              <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-1.5 text-left font-medium">เดือน</th><th className="px-2 py-1.5 text-right font-medium">คำสั่ง</th><th className="px-2 py-1.5 text-right font-medium">ผูกออเดอร์ได้</th><th className="px-2 py-1.5 text-right font-medium">%</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {plan.by_month.map((m) => <tr key={m.month}><td className="px-2 py-1">{m.month}</td><td className="px-2 py-1 text-right">{num(m.total)}</td><td className="px-2 py-1 text-right">{num(m.linked)}</td><td className={`px-2 py-1 text-right ${pct(m.linked, m.total) < 50 ? "text-amber-700" : "text-emerald-700"}`}>{pct(m.linked, m.total)}%</td></tr>)}
              </tbody>
            </table>
          </div>
          {plan.instructions.not_order > 0 && (
            <p className="flex items-start gap-1 text-[12px] text-amber-700"><Icon name="warning" size={13} className="mt-0.5 shrink-0" />ช่องออเดอร์ไม่ใช่เลขออเดอร์ {num(plan.instructions.not_order)} แถว (ย้ายตามที่พิมพ์ไว้) เช่น {plan.not_order_samples.join(" · ")}</p>
          )}
          <div>
            <p className="mb-1 text-[12px] font-medium text-slate-600">ตัวอย่างแถวล่าสุดหลังแปลง</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[12px]">
              {plan.samples.map((r) => (
                <li key={r.legacy_ref} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-1.5">
                  <span className="font-mono">{r.order_no}</span>
                  {r.linked ? <span className="rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700">ผูกออเดอร์</span> : <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">เลขออเดอร์อย่างเดียว</span>}
                  <span className="text-slate-700">{[r.engrave ? `สลัก ${r.engrave_text ?? "(ไม่มีชื่อ)"}${r.engrave_type ? ` · ${r.engrave_type}` : ""}` : null, ...r.commands].filter(Boolean).join(" · ") || "-"}</span>
                  {r.note && <span className="w-full truncate text-slate-500">{r.note}</span>}
                </li>
              ))}
            </ul>
          </div>
          <p className="text-[11px] text-slate-500">โหมดทดลองตอนนี้: <b className="font-medium">{plan.trial_mode ? "เปิด" : "ปิด (ใช้จริง)"}</b> · ขั้นตอนวันสลับ: ย้ายจริงรอบสุดท้าย → ปิดโหมดทดลอง → ล้างรายการทดลอง (แถบเหลืองหน้างานพิเศษ) → เลิกใช้แอปเก่า</p>
        </div>
      )}
    </section>
  );
}
