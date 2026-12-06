"use client";
/**
 * ย้ายข้อมูลจากแอปเก่า + สวิตช์โหมดทดลอง + สวิตช์รับเข้าสต๊อก (หน้าคำสั่งพิเศษ › ตั้งค่า #migrate · สิทธิ์ order_ops.manage)
 *   สเปก 7.1 + สเปก 6 ธ.ค. 1.1 — ทำเป็น 3 ขั้นที่เห็นชัด (ปุ่มทุกขั้นเห็นตลอด ขั้นที่ยังทำไม่ได้บอกเหตุผล):
 *     1) ทดลองย้าย = ดูตัวเลข ไม่บันทึกอะไร · ผล: จะเข้า / มีอยู่แล้ว / ข้าม (มีในระบบนี้แล้ว) / มีปัญหา + รายการกดดูได้
 *     2) ตรวจเทียบแอปเก่า = ตารางรายเดือน (แอปเก่ากี่ใบ ผูกออเดอร์ได้กี่ใบ) + เปิดแอปเก่าเทียบ (แอปเก่าไม่ถูกแก้ อ่านได้ตามเดิม)
 *     3) ย้ายจริง (ยืนยันก่อน · ย้อนได้) → สลับมาใช้ระบบนี้ (ปิดโหมดทดลอง · เปิดกลับได้)
 *   สถานะ "ย้ายแล้ว X รายการ เมื่อ … โดย …" โชว์ตลอด (ui_config order_ops_legacy_last)
 *   สวิตช์รับเข้าสต๊อกตัดสต๊อกจริง — ค่าเริ่มต้นปิด (เจ้าของเลือก 2026-12-06) · หน้าหลังการขายเช็กก่อนตัดสต๊อก
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { askConfirm } from "@/components/modal/ask-dialog";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { formatDateTime } from "@/lib/date";
import { LEGACY_APP_URL } from "@/lib/order-ops-legacy";
import { opsJson } from "./shared";

type CasePlan = { source: number; mapped: number; new: number; already: number; in_trash: number; linked: number; open: number; open_unlinked: number; conflict: number };
type PlanItem = { ref: string; order_no: string; what: string; created_at: string | null; linked: boolean };
type Plan = {
  source: { instructions: number; waitlist: number };
  /** งานซ่อม + ของคืน จากแอป Repair & Return (สเปก 6 ธ.ค. 2.1 · เซสชันหลังขาย) */
  cases?: { error: string | null; repair: CasePlan; return: CasePlan; samples: { legacy_ref: string; kind: string; order_no: string; sku: string | null; status: string; linked: boolean; note: string | null }[] };
  instructions: { mapped: number; new: number; already: number; in_trash: number; linked: number; not_order: number; orders: number; multi_orders: number; clash: number };
  waitlist: { mapped: number; new: number; already: number; in_trash: number };
  by_month: { month: string; total: number; linked: number }[];
  range: { from: string | null; to: string | null };
  erp_now: { instructions: number; trial: number; waitlist: number };
  trial_mode: boolean;
  lists: { incoming: PlanItem[]; clash: PlanItem[]; problems: PlanItem[] };
  imported: { instructions: number; waitlist: number };
  last: { kind: "import" | "undo"; at: string; by: string | null; count: number } | null;
  stock_in: boolean;
};
type Applied = { added: { instructions: number; waitlist: number; cases?: number }; restored: { instructions: number; waitlist: number; cases?: number }; skipped: number; errors: string[] };
/** งานซ่อม + ของคืน ที่จะเพิ่ม (ใหม่ + กู้ถังขยะ) */
const caseAdd = (p: Plan) => (p.cases ? p.cases.repair.new + p.cases.repair.in_trash + p.cases.return.new + p.cases.return.in_trash : 0);
type ListKey = keyof Plan["lists"];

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
    <div className="mt-2 space-y-1">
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

const LIST_TITLE: Record<ListKey, string> = { incoming: "รายการที่จะเข้ามา", clash: "ข้าม — มีคำสั่งในระบบนี้แล้ว (ออเดอร์+สินค้าเดียวกัน)", problems: "มีปัญหา — ช่องออเดอร์ไม่ใช่เลขออเดอร์ (ย้ายตามที่พิมพ์ไว้)" };

export function LegacyImportPanel({ onChanged }: { onChanged: () => void }) {
  const toast = useToast();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<"plan" | "apply" | "undo" | "trial" | "stock" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);   // ขั้น 2 กดยืนยันว่าเทียบแล้ว
  const [list, setList] = useState<ListKey | null>(null);

  const loadPlan = async () => {
    setBusy("plan"); setErr(null);
    try { setPlan(await opsJson<Plan>(API)); } catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  };
  // เปิดหัวข้อนี้ = เทียบให้เลย (อ่านอย่างเดียว ไม่บันทึกอะไร) — เห็นสถานะ "ย้ายแล้ว X รายการ" ทันที
  useEffect(() => { void loadPlan(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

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
  const toAdd = plan ? plan.instructions.new + plan.waitlist.new + plan.instructions.in_trash + plan.waitlist.in_trash + caseAdd(plan) : 0;
  const caseAlready = plan?.cases ? plan.cases.repair.already + plan.cases.return.already : 0;
  const apply = async () => {
    if (!plan) return;
    if (!(await askConfirm({
      title: `ย้ายข้อมูลจริง ${num(toAdd)} รายการ?`,
      message: `คำสั่งพิเศษ ${num(plan.instructions.new)} · รอสินค้า ${num(plan.waitlist.new)}${plan.cases ? ` · งานซ่อม ${num(plan.cases.repair.new)} · ของคืน ${num(plan.cases.return.new)}` : ""}${plan.instructions.in_trash + plan.waitlist.in_trash ? ` · กู้จากถังขยะ ${num(plan.instructions.in_trash + plan.waitlist.in_trash)}` : ""}${plan.instructions.clash ? ` · ข้าม ${num(plan.instructions.clash)} (มีในระบบนี้แล้ว)` : ""} · แถวที่มีอยู่แล้วไม่แตะ · แอปเก่าไม่ถูกแก้ · ย้อนได้จากปุ่มในแจ้งผล`,
      confirmText: "ย้ายข้อมูลจริง",
    }))) return;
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
    if (ask && !on && !(await askConfirm({ title: "สลับมาใช้ระบบนี้ (ปิดโหมดทดลอง)?", message: "แถบเหลืองหายไป · รายการที่สร้างหลังจากนี้ไม่ติดป้าย \"ทดลอง\" · รายการทดลองที่ค้างอยู่ล้างได้จากแถบเหลืองหน้างานพิเศษ · เปิดกลับได้", confirmText: "สลับมาใช้ระบบนี้" }))) return;
    setBusy("trial");
    try {
      await opsJson(API, { method: "PUT", body: JSON.stringify({ trial_mode: on }) });
      setPlan((p) => (p ? { ...p, trial_mode: on } : p));
      onChanged();
      toast.undo(on ? "เปิดโหมดทดลองแล้ว" : "สลับมาใช้ระบบนี้แล้ว", () => void setTrial(!on, false));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const setStock = async (on: boolean, ask = true) => {
    if (ask && on && !(await askConfirm({ title: "เปิดรับเข้าสต๊อกแบบตัดสต๊อกจริง?", message: "กด \"รับเข้า\" ในหน้าหลังการขายแล้วจะเพิ่มสต๊อกในระบบนี้จริง · ถ้าสต๊อกหลักยังนับที่ Zort/BigSeller อาจนับซ้ำ · แนะนำทดลองกับของจริงชิ้นเดียวก่อน · ปิดกลับได้", confirmText: "เปิดตัดสต๊อกจริง", variant: "danger" }))) return;
    setBusy("stock");
    try {
      await opsJson(API, { method: "PUT", body: JSON.stringify({ stock_in: on }) });
      setPlan((p) => (p ? { ...p, stock_in: on } : p));
      onChanged();
      toast.undo(on ? "เปิดรับเข้าสต๊อกจริงแล้ว" : "ปิดรับเข้าสต๊อกจริงแล้ว (จดไว้อย่างเดียว)", () => void setStock(!on, false));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const box = "rounded-lg bg-slate-50 p-2.5";
  const step = (done: boolean, on: boolean) => `rounded-xl border p-3 ${done ? "border-emerald-200 bg-emerald-50/40" : on ? "border-sky-300 bg-white ring-1 ring-sky-100" : "border-slate-200 bg-white"}`;
  const no = (n: number, done: boolean) => <span className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${done ? "bg-emerald-600 text-white" : "bg-slate-800 text-white"}`}>{done ? <Icon value="i:check" /> : n}</span>;
  const s1 = !!plan;
  const s3 = !!plan && toAdd === 0 && plan.imported.instructions > 0;
  const s2 = s1 && (checked || s3);
  const live = !!plan && s3 && !plan.trial_mode;
  const chip = (k: ListKey, label: string, n: number, cls: string) => (
    <button type="button" disabled={!n} onClick={() => setList(k)} className={`rounded-lg p-2.5 text-left ${cls} disabled:cursor-default`}>
      <p className="text-[12px]">{label}</p><p className="text-lg font-medium">{num(n)}</p>{n > 0 && <p className="text-[11px] underline underline-offset-2">ดูรายการ</p>}
    </button>
  );

  return (
    <div className="space-y-3">
      {/* สถานะตลอด (สเปก 1.1) */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px]">
        <Icon value="i:history" className="text-slate-500" />
        {!plan ? <span className="text-slate-400">{busy === "plan" ? "กำลังเทียบกับแอปเก่า…" : "—"}</span> : (
          <span className="min-w-0 flex-1 text-slate-700">
            ในระบบนี้มีข้อมูลจากแอปเก่า <b className="font-medium">{num(plan.imported.instructions)}</b> คำสั่ง · รอสินค้า <b className="font-medium">{num(plan.imported.waitlist)}</b>
            {plan.last ? <span className="text-slate-500"> · {plan.last.kind === "import" ? "ย้ายล่าสุด" : "ย้อนล่าสุด"} {num(plan.last.count)} รายการ เมื่อ {formatDateTime(plan.last.at)}{plan.last.by ? ` โดย ${plan.last.by}` : ""}</span> : <span className="text-slate-500"> · ยังไม่เคยย้าย</span>}
          </span>
        )}
        {plan && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${plan.trial_mode ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"}`}>{plan.trial_mode ? "โหมดทดลอง" : "ใช้ระบบนี้แล้ว"}</span>}
      </div>
      {err && <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[13px] text-rose-700">{err} <button type="button" className="ml-1 underline" onClick={() => void loadPlan()}>ลองใหม่</button></div>}

      {/* ขั้น 1 */}
      <div className={step(s1, !s1)}>
        <div className="mb-2 flex flex-wrap items-center gap-2">{no(1, s1)}<b className="text-sm font-semibold text-slate-800">ทดลองย้าย ดูตัวเลข</b><span className="text-[12px] text-slate-500">ยังไม่บันทึกอะไร</span><span className="flex-1" />
          <button type="button" className={btn} disabled={!!busy} onClick={() => void loadPlan()}><Icon value="i:refresh" /> {busy === "plan" ? "กำลังเทียบ…" : plan ? "เทียบใหม่" : "ทดลองย้าย"}</button>
        </div>
        {busy === "plan" && !plan && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />)}</div>}
        {plan && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {chip("incoming", "จะเข้ามา", toAdd, "bg-sky-50 text-sky-800")}
            <div className={box}><p className="text-[12px] text-slate-500">มีอยู่แล้ว (ไม่แตะ)</p><p className="text-lg font-medium text-slate-900">{num(plan.instructions.already + plan.waitlist.already + caseAlready)}</p></div>
            {chip("clash", "ข้าม (มีในระบบนี้แล้ว)", plan.instructions.clash, "bg-slate-50 text-slate-700")}
            {chip("problems", "มีปัญหา", plan.instructions.not_order, "bg-amber-50 text-amber-800")}
          </div>
        )}
        {plan && <p className="mt-2 text-[12px] text-slate-500">แอปเก่า {num(plan.source.instructions)} คำสั่ง ({num(plan.instructions.orders)} ออเดอร์ · {num(plan.instructions.multi_orders)} ออเดอร์มีหลายคำสั่ง ย้ายครบทุกแถว) · รอสินค้า {num(plan.source.waitlist)} · เลขออเดอร์+สินค้าเดียวกันไม่สร้างซ้ำ</p>}
        {plan?.cases && <CasesPlanBlock c={plan.cases} />}
      </div>

      {/* ขั้น 2 */}
      <div className={step(s2, s1 && !s2)}>
        <div className="mb-2 flex flex-wrap items-center gap-2">{no(2, s2)}<b className="text-sm font-semibold text-slate-800">ตรวจเทียบแอปเก่า</b><span className="text-[12px] text-slate-500">ตัวเลขรายเดือนควรตรงกับแอปเก่า</span><span className="flex-1" />
          <a href={LEGACY_APP_URL} target="_blank" rel="noopener noreferrer" className={btn}><Icon value="i:external-link" /> เปิดแอปเก่า</a>
          {plan && !s2 && <button type="button" className={btn} onClick={() => setChecked(true)}><Icon value="i:check" /> เทียบแล้ว ตรงกัน</button>}
        </div>
        {!plan ? <p className="text-[12px] text-slate-400">ทำขั้น 1 ก่อน</p> : (
          <>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[22rem] text-[12px]">
                <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-1.5 text-left font-medium">เดือน</th><th className="px-2 py-1.5 text-right font-medium">แอปเก่า</th><th className="px-2 py-1.5 text-right font-medium">ผูกออเดอร์ได้</th><th className="px-2 py-1.5 text-right font-medium">%</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {plan.by_month.map((m) => <tr key={m.month}><td className="px-2 py-1">{m.month}</td><td className="px-2 py-1 text-right">{num(m.total)}</td><td className="px-2 py-1 text-right">{num(m.linked)}</td><td className={`px-2 py-1 text-right ${pct(m.linked, m.total) < 50 ? "text-amber-700" : "text-emerald-700"}`}>{pct(m.linked, m.total)}%</td></tr>)}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">ช่วง {plan.range.from ? formatDateTime(plan.range.from) : "-"} → {plan.range.to ? formatDateTime(plan.range.to) : "-"} · ใบก่อน ก.ย. ผูกออเดอร์ไม่ได้ (ศูนย์ออเดอร์ยังไม่มีข้อมูล) แต่หน้าแพ็กยังเด้งเตือนได้จากเลขออเดอร์ · แอปเก่าไม่ถูกแก้ เปิดอ่านได้ตามเดิมเผื่อย้อนกลับ</p>
          </>
        )}
      </div>

      {/* ขั้น 3 */}
      <div className={step(live, s2 && !live)}>
        <div className="mb-2 flex flex-wrap items-center gap-2">{no(3, live)}<b className="text-sm font-semibold text-slate-800">ย้ายจริง แล้วสลับมาใช้ระบบนี้</b></div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={!!busy || !plan || toAdd === 0} onClick={() => void apply()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50">
            <Icon value="i:upload" /> {busy === "apply" ? "กำลังย้าย…" : !plan ? "ย้ายจริง" : toAdd ? `ย้ายจริง ${num(toAdd)} รายการ` : "ย้ายครบแล้ว"}
          </button>
          {plan && <button type="button" className={plan.trial_mode ? "inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50" : btn} disabled={!!busy} onClick={() => void setTrial(!plan.trial_mode)}>
            <Icon value={plan.trial_mode ? "i:arrows-exchange" : "i:flask"} /> {plan.trial_mode ? "สลับมาใช้ระบบนี้ (ปิดโหมดทดลอง)" : "เปิดโหมดทดลองกลับ"}
          </button>}
          {plan && plan.imported.instructions + plan.imported.waitlist + caseAlready > 0 && <button type="button" className={`${btn} border-rose-200 text-rose-600 hover:bg-rose-50`} disabled={!!busy} onClick={() => void undoAll()}><Icon value="i:arrow-back-up" /> ย้อนการย้ายทั้งหมด</button>}
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">
          {!plan ? "ทำขั้น 1 ก่อน" : !s2 && toAdd > 0 ? "แนะนำทำขั้น 2 ก่อน (กดได้เลยถ้ามั่นใจ)" : "แอปเก่ายังใช้อยู่ระหว่างนี้ → กดย้ายจริงซ้ำได้ เพิ่มเฉพาะแถวใหม่"}
          {" · "}วันสลับ: ย้ายจริงรอบสุดท้าย → สลับมาใช้ระบบนี้ → ล้างข้อมูลทดลอง (แถบเหลืองหน้างานพิเศษ) → เลิกใช้แอปเก่า
        </p>
      </div>

      {/* รับเข้าสต๊อก (ทำปุ่มไว้ ปิดจนกว่าเปิดที่นี่ · เจ้าของเลือก 2026-12-06) */}
      {plan && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[13px]">
          <Icon value="i:package-import" className="text-slate-500" />
          <span className="min-w-0 flex-1">
            <b className="font-medium text-slate-800">ปุ่ม &quot;รับเข้าสต๊อก&quot; (หลังการขาย) ตัดสต๊อกจริง</b>
            <span className="block text-[12px] text-slate-500">{plan.stock_in ? "เปิดอยู่ — กดรับเข้าแล้วเพิ่มสต๊อกในระบบนี้จริง" : "ปิดอยู่ — กดรับเข้าแล้วจดไว้อย่างเดียว ยังไม่แตะสต๊อก (สต๊อกหลักยังอยู่ Zort/BigSeller)"}</span>
          </span>
          <button type="button" role="switch" aria-checked={plan.stock_in} disabled={!!busy} onClick={() => void setStock(!plan.stock_in)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${plan.stock_in ? "bg-rose-500" : "bg-slate-300"}`} aria-label="รับเข้าสต๊อกตัดสต๊อกจริง">
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${plan.stock_in ? "left-[1.375rem]" : "left-0.5"}`} />
          </button>
        </div>
      )}

      {list && plan && (
        <ERPModal open onClose={() => setList(null)} title={LIST_TITLE[list]} size="md" storageKey="order-ops-legacy-list">
          <p className="mb-2 text-[12px] text-slate-500">{num(plan.lists[list].length)} รายการ{list === "incoming" && plan.lists.incoming.length >= 300 ? " (โชว์ 300 ใบล่าสุด)" : ""}</p>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[12px]">
            {plan.lists[list].map((r) => (
              <li key={r.ref} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-1.5">
                <span className="font-mono">{r.order_no}</span>
                {r.linked ? <span className="rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700">ผูกออเดอร์</span> : <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">เลขออเดอร์อย่างเดียว</span>}
                <span className="text-[11px] text-slate-400">{r.created_at ? formatDateTime(r.created_at) : ""}</span>
                <span className="w-full truncate text-slate-700" title={r.what}>{r.what}</span>
              </li>
            ))}
          </ul>
        </ERPModal>
      )}
    </div>
  );
}
