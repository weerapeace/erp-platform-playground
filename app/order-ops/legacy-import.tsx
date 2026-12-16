"use client";
/**
 * ย้ายข้อมูลจากแอปเก่า + สวิตช์โหมดทดลอง + สวิตช์รับเข้าสต๊อก (หน้าคำสั่งพิเศษ › ตั้งค่า › แท็บย้ายข้อมูล ?set=migrate · สิทธิ์ order_ops.manage)
 *   สเปก 7.1 + สเปก 6 ธ.ค. 1.1 — ทำเป็น 3 ขั้นที่เห็นชัด (ปุ่มทุกขั้นเห็นตลอด ขั้นที่ยังทำไม่ได้บอกเหตุผล):
 *     1) ทดลองย้าย = ดูตัวเลข ไม่บันทึกอะไร · ผล: จะเข้า / มีอยู่แล้ว / ข้าม (มีในระบบนี้แล้ว) / มีปัญหา + รายการกดดูได้
 *     2) ตรวจเทียบแอปเก่า = ตารางรายเดือน (แอปเก่ากี่ใบ ผูกออเดอร์ได้กี่ใบ) + เปิดแอปเก่าเทียบ (แอปเก่าไม่ถูกแก้ อ่านได้ตามเดิม)
 *     3) ย้ายจริง (ยืนยันก่อน · ย้อนได้) → สลับมาใช้ระบบนี้ (ปิดโหมดทดลอง · เปิดกลับได้)
 *   สถานะ "ย้ายแล้ว X รายการ เมื่อ … โดย …" โชว์ตลอด (ui_config order_ops_legacy_last)
 *   สวิตช์รับเข้าสต๊อกตัดสต๊อกจริง — ค่าเริ่มต้นปิด (เจ้าของเลือก 2026-12-06) · หน้าหลังการขายเช็กก่อนตัดสต๊อก
 *   2 ภาษา: useT() ในคอมโพเนนต์ · ป้ายระดับไฟล์มี label_en คู่กัน
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { askConfirm } from "@/components/modal/ask-dialog";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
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
  cut_packed: boolean;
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
  const t = useT();
  const row = (key: string, label: string, x: CasePlan) => (
    <tr key={key}>
      <td className="px-2 py-1">{label}</td>
      <td className="px-2 py-1 text-right">{num(x.source)}{x.mapped !== x.source ? <span className="text-slate-400"> → {num(x.mapped)} {t("ใบ", "records")}</span> : null}</td>
      <td className="px-2 py-1 text-right text-sky-700">{num(x.new)}</td>
      <td className="px-2 py-1 text-right">{num(x.already)}</td>
      <td className="px-2 py-1 text-right">{pct(x.linked, x.mapped)}%</td>
      <td className={`px-2 py-1 text-right ${x.open_unlinked ? "text-amber-700" : ""}`}>{num(x.open)}{x.open_unlinked ? t(` (ผูกไม่ได้ ${num(x.open_unlinked)})`, ` (${num(x.open_unlinked)} unlinked)`) : ""}</td>
    </tr>
  );
  return (
    <div className="mt-2 space-y-1">
      <p className="text-[12px] font-medium text-slate-600">{t("งานซ่อม + ของคืน (แอป Repair & Return)", "Repairs + returns (Repair & Return app)")}</p>
      {c.error ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-[12px] text-rose-700">{c.error} — {t("คำสั่งพิเศษ/รอของยังย้ายได้ตามปกติ", "special instructions / waitlist can still be imported as usual")}</p> : (
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full min-w-[30rem] text-[12px]">
            <thead className="bg-slate-50 text-slate-500"><tr>
              <th className="px-2 py-1.5 text-left font-medium">{t("หมวด", "Type")}</th><th className="px-2 py-1.5 text-right font-medium">{t("แอปเก่า", "Old app")}</th><th className="px-2 py-1.5 text-right font-medium">{t("จะเพิ่ม", "To add")}</th>
              <th className="px-2 py-1.5 text-right font-medium">{t("ย้ายแล้ว", "Imported")}</th><th className="px-2 py-1.5 text-right font-medium">{t("ผูกออเดอร์ได้", "Linked to order")}</th><th className="px-2 py-1.5 text-right font-medium">{t("ยังไม่ปิด", "Still open")}</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">{row("repair", t("งานซ่อม", "Repairs"), c.repair)}{row("return", t("เปลี่ยน/คืน", "Exchanges/returns"), c.return)}</tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-slate-500">
        {t(
          "ของคืนออเดอร์เดียวกันหลายแถวรวมเป็นใบเดียว · งานที่ยังไม่ปิดแต่ผูกออเดอร์ไม่ได้ ขึ้นการ์ด \"ผูกออเดอร์ไม่ได้\" ให้พนักงานเปิดแล้วเลือกออเดอร์เอง · รูปสลิปในแอปเก่าไม่ได้ย้าย (จดไว้ในหมายเหตุ)",
          "Several return rows for the same order are merged into one record · Open jobs that can't be linked to an order show on the \"Can't link order\" card so staff can open them and pick the order · Slip photos in the old app are not moved (noted in the remarks)",
        )}
        {c.return.conflict ? t(` · ข้าม ${num(c.return.conflict)} ใบ เพราะออเดอร์นั้นมีใบรับคืนในระบบนี้แล้ว`, ` · Skipped ${num(c.return.conflict)} because that order already has a return in this system`) : ""}
      </p>
    </div>
  );
}

/** หัวป๊อปอัปรายการ — ไทย + อังกฤษ (แสดงด้วย t(label, label_en) ตอน render) */
const LIST_TITLE: Record<ListKey, { label: string; label_en: string }> = {
  incoming: { label: "รายการที่จะเข้ามา", label_en: "Records to be imported" },
  clash: { label: "ข้าม — มีคำสั่งในระบบนี้แล้ว (ออเดอร์+สินค้าเดียวกัน)", label_en: "Skipped — already has an instruction in this system (same order + product)" },
  problems: { label: "มีปัญหา — ช่องออเดอร์ไม่ใช่เลขออเดอร์ (ย้ายตามที่พิมพ์ไว้)", label_en: "Problems — order field isn't an order number (imported as typed)" },
};

export function LegacyImportPanel({ onChanged }: { onChanged: () => void }) {
  const t = useT();
  const toast = useToast();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<"plan" | "apply" | "undo" | "trial" | "stock" | "cut" | null>(null);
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
    if (ask && !(await askConfirm({
      title: t("ย้อนการย้ายข้อมูลจากแอปเก่า?", "Undo the import from the old app?"),
      message: t("แถวที่ย้ายมาและยังไม่มีใครแก้ → ย้ายลงถังขยะ (กู้คืนได้ · กดย้ายจริงอีกครั้งก็กลับมา) · แถวที่มีคนแก้แล้วเก็บไว้", "Imported rows nobody has edited → moved to trash (restorable · importing again brings them back) · Rows someone has edited are kept"),
      confirmText: t("ย้อนการย้าย", "Undo import"), variant: "danger",
    }))) return;
    setBusy("undo");
    try {
      const r = await opsJson<{ removed: number; kept_edited: number }>(API, { method: "DELETE" });
      toast.success(t(
        `ย้อนแล้ว ${num(r.removed)} รายการ${r.kept_edited ? ` · เก็บไว้ ${num(r.kept_edited)} รายการที่มีคนแก้แล้ว` : ""}`,
        `Undid ${num(r.removed)} records${r.kept_edited ? ` · kept ${num(r.kept_edited)} records that were edited` : ""}`,
      ));
      onChanged(); void loadPlan();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const toAdd = plan ? plan.instructions.new + plan.waitlist.new + plan.instructions.in_trash + plan.waitlist.in_trash + caseAdd(plan) : 0;
  const caseAlready = plan?.cases ? plan.cases.repair.already + plan.cases.return.already : 0;
  const apply = async () => {
    if (!plan) return;
    const trashN = plan.instructions.in_trash + plan.waitlist.in_trash;
    if (!(await askConfirm({
      title: t(`ย้ายข้อมูลจริง ${num(toAdd)} รายการ?`, `Import ${num(toAdd)} records now?`),
      message: t(
        `คำสั่งพิเศษ ${num(plan.instructions.new)} · รอสินค้า ${num(plan.waitlist.new)}${plan.cases ? ` · งานซ่อม ${num(plan.cases.repair.new)} · ของคืน ${num(plan.cases.return.new)}` : ""}${trashN ? ` · กู้จากถังขยะ ${num(trashN)}` : ""}${plan.instructions.clash ? ` · ข้าม ${num(plan.instructions.clash)} (มีในระบบนี้แล้ว)` : ""} · แถวที่มีอยู่แล้วไม่แตะ · แอปเก่าไม่ถูกแก้ · ย้อนได้จากปุ่มในแจ้งผล`,
        `Special instructions ${num(plan.instructions.new)} · Waitlist ${num(plan.waitlist.new)}${plan.cases ? ` · Repairs ${num(plan.cases.repair.new)} · Returns ${num(plan.cases.return.new)}` : ""}${trashN ? ` · Restore from trash ${num(trashN)}` : ""}${plan.instructions.clash ? ` · Skip ${num(plan.instructions.clash)} (already in this system)` : ""} · Existing rows are not touched · The old app is not changed · Can be undone from the button in the notification`,
      ),
      confirmText: t("ย้ายข้อมูลจริง", "Import now"),
    }))) return;
    setBusy("apply");
    try {
      const r = await opsJson<Applied>(API, { method: "POST" });
      onChanged(); void loadPlan();
      if (r.errors.length) toast.error(t(`ย้ายได้บางส่วน: ${r.errors[0]}`, `Partly imported: ${r.errors[0]}`));
      const nIns = num(r.added.instructions + r.restored.instructions);
      const nWait = num(r.added.waitlist + r.restored.waitlist);
      const nCases = num((r.added.cases ?? 0) + (r.restored.cases ?? 0));
      toast.undo(t(`ย้ายแล้ว: คำสั่งพิเศษ ${nIns} · รอสินค้า ${nWait} · ซ่อม/คืน ${nCases}`, `Imported: special instructions ${nIns} · waitlist ${nWait} · repairs/returns ${nCases}`), () => void undoAll(false), { ms: 15_000 });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const setTrial = async (on: boolean, ask = true) => {
    if (ask && !on && !(await askConfirm({
      title: t("สลับมาใช้ระบบนี้ (ปิดโหมดทดลอง)?", "Switch to this system (turn off trial mode)?"),
      message: t("แถบเหลืองหายไป · รายการที่สร้างหลังจากนี้ไม่ติดป้าย \"ทดลอง\" · รายการทดลองที่ค้างอยู่ล้างได้จากแถบเหลืองหน้างานพิเศษ · เปิดกลับได้", "The yellow bar disappears · Records created from now on are not tagged \"Trial\" · Leftover trial records can be cleared from the yellow bar on the special instructions page · Can be turned back on"),
      confirmText: t("สลับมาใช้ระบบนี้", "Switch to this system"),
    }))) return;
    setBusy("trial");
    try {
      await opsJson(API, { method: "PUT", body: JSON.stringify({ trial_mode: on }) });
      setPlan((p) => (p ? { ...p, trial_mode: on } : p));
      onChanged();
      toast.undo(on ? t("เปิดโหมดทดลองแล้ว", "Trial mode turned on") : t("สลับมาใช้ระบบนี้แล้ว", "Switched to this system"), () => void setTrial(!on, false));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const setStock = async (on: boolean, ask = true) => {
    if (ask && on && !(await askConfirm({
      title: t("เปิดรับเข้าสต๊อกแบบตัดสต๊อกจริง?", "Turn on real stock-in?"),
      message: t("กด \"รับเข้า\" ในหน้าหลังการขายแล้วจะเพิ่มสต๊อกในระบบนี้จริง · ถ้าสต๊อกหลักยังนับที่ Zort/BigSeller อาจนับซ้ำ · แนะนำทดลองกับของจริงชิ้นเดียวก่อน · ปิดกลับได้", "Pressing \"Receive\" on the after-sales page will really add stock in this system · If main stock is still counted in Zort/BigSeller it may be counted twice · Try it with one real item first · Can be turned off again"),
      confirmText: t("เปิดตัดสต๊อกจริง", "Turn on real stock-in"), variant: "danger",
    }))) return;
    setBusy("stock");
    try {
      await opsJson(API, { method: "PUT", body: JSON.stringify({ stock_in: on }) });
      setPlan((p) => (p ? { ...p, stock_in: on } : p));
      onChanged();
      toast.undo(on ? t("เปิดรับเข้าสต๊อกจริงแล้ว", "Real stock-in turned on") : t("ปิดรับเข้าสต๊อกจริงแล้ว (จดไว้อย่างเดียว)", "Real stock-in turned off (record only)"), () => void setStock(!on, false));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  /** ตัดงานพิเศษออกจากงานค้างตั้งแต่ร้านแพ็กแล้ว (2026-12-16) — สลับได้ทันที ย้อนได้จากแจ้งผล */
  const setCut = async (on: boolean) => {
    setBusy("cut");
    try {
      await opsJson(API, { method: "PUT", body: JSON.stringify({ cut_packed: on }) });
      setPlan((p) => (p ? { ...p, cut_packed: on } : p));
      onChanged();
      toast.undo(on ? t("ตัดงานค้างตั้งแต่แพ็กแล้ว", "Open jobs now end at packing") : t("ปิดแล้ว — แพ็กแล้วยังนับค้างและเตือน", "Off — packed orders still count as open and warn"), () => void setCut(!on));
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
      <p className="text-[12px]">{label}</p><p className="text-lg font-medium">{num(n)}</p>{n > 0 && <p className="text-[11px] underline underline-offset-2">{t("ดูรายการ", "View list")}</p>}
    </button>
  );

  return (
    <div className="space-y-3">
      {/* สถานะตลอด (สเปก 1.1) */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px]">
        <Icon value="i:history" className="text-slate-500" />
        {!plan ? <span className="text-slate-400">{busy === "plan" ? t("กำลังเทียบกับแอปเก่า…", "Comparing with the old app…") : "—"}</span> : (
          <span className="min-w-0 flex-1 text-slate-700">
            {t("ในระบบนี้มีข้อมูลจากแอปเก่า", "Data from the old app in this system:")} <b className="font-medium">{num(plan.imported.instructions)}</b> {t("คำสั่ง · รอสินค้า", "instructions · waitlist")} <b className="font-medium">{num(plan.imported.waitlist)}</b>
            {plan.last ? <span className="text-slate-500"> · {plan.last.kind === "import" ? t("ย้ายล่าสุด", "Last import") : t("ย้อนล่าสุด", "Last undo")} {num(plan.last.count)} {t("รายการ เมื่อ", "records on")} {formatDateTime(plan.last.at)}{plan.last.by ? t(` โดย ${plan.last.by}`, ` by ${plan.last.by}`) : ""}</span> : <span className="text-slate-500"> · {t("ยังไม่เคยย้าย", "Never imported")}</span>}
          </span>
        )}
        {plan && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${plan.trial_mode ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"}`}>{plan.trial_mode ? t("โหมดทดลอง", "Trial mode") : t("ใช้ระบบนี้แล้ว", "Using this system")}</span>}
      </div>
      {err && <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[13px] text-rose-700">{err} <button type="button" className="ml-1 underline" onClick={() => void loadPlan()}>{t("ลองใหม่", "Retry")}</button></div>}

      {/* ขั้น 1 */}
      <div className={step(s1, !s1)}>
        <div className="mb-2 flex flex-wrap items-center gap-2">{no(1, s1)}<b className="text-sm font-semibold text-slate-800">{t("ทดลองย้าย ดูตัวเลข", "Trial run — see the numbers")}</b><span className="text-[12px] text-slate-500">{t("ยังไม่บันทึกอะไร", "Nothing is saved yet")}</span><span className="flex-1" />
          <button type="button" className={btn} disabled={!!busy} onClick={() => void loadPlan()}><Icon value="i:refresh" /> {busy === "plan" ? t("กำลังเทียบ…", "Comparing…") : plan ? t("เทียบใหม่", "Compare again") : t("ทดลองย้าย", "Trial run")}</button>
        </div>
        {busy === "plan" && !plan && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-lg bg-slate-100" />)}</div>}
        {plan && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {chip("incoming", t("จะเข้ามา", "To be imported"), toAdd, "bg-sky-50 text-sky-800")}
            <div className={box}><p className="text-[12px] text-slate-500">{t("มีอยู่แล้ว (ไม่แตะ)", "Already here (not touched)")}</p><p className="text-lg font-medium text-slate-900">{num(plan.instructions.already + plan.waitlist.already + caseAlready)}</p></div>
            {chip("clash", t("ข้าม (มีในระบบนี้แล้ว)", "Skipped (already in this system)"), plan.instructions.clash, "bg-slate-50 text-slate-700")}
            {chip("problems", t("มีปัญหา", "Problems"), plan.instructions.not_order, "bg-amber-50 text-amber-800")}
          </div>
        )}
        {plan && <p className="mt-2 text-[12px] text-slate-500">{t(
          `แอปเก่า ${num(plan.source.instructions)} คำสั่ง (${num(plan.instructions.orders)} ออเดอร์ · ${num(plan.instructions.multi_orders)} ออเดอร์มีหลายคำสั่ง ย้ายครบทุกแถว) · รอสินค้า ${num(plan.source.waitlist)} · เลขออเดอร์+สินค้าเดียวกันไม่สร้างซ้ำ`,
          `Old app: ${num(plan.source.instructions)} instructions (${num(plan.instructions.orders)} orders · ${num(plan.instructions.multi_orders)} orders have several instructions, every row is imported) · Waitlist ${num(plan.source.waitlist)} · The same order number + product is never duplicated`,
        )}</p>}
        {plan?.cases && <CasesPlanBlock c={plan.cases} />}
      </div>

      {/* ขั้น 2 */}
      <div className={step(s2, s1 && !s2)}>
        <div className="mb-2 flex flex-wrap items-center gap-2">{no(2, s2)}<b className="text-sm font-semibold text-slate-800">{t("ตรวจเทียบแอปเก่า", "Check against the old app")}</b><span className="text-[12px] text-slate-500">{t("ตัวเลขรายเดือนควรตรงกับแอปเก่า", "Monthly numbers should match the old app")}</span><span className="flex-1" />
          <a href={LEGACY_APP_URL} target="_blank" rel="noopener noreferrer" className={btn}><Icon value="i:external-link" /> {t("เปิดแอปเก่า", "Open old app")}</a>
          {plan && !s2 && <button type="button" className={btn} onClick={() => setChecked(true)}><Icon value="i:check" /> {t("เทียบแล้ว ตรงกัน", "Checked, it matches")}</button>}
        </div>
        {!plan ? <p className="text-[12px] text-slate-400">{t("ทำขั้น 1 ก่อน", "Do step 1 first")}</p> : (
          <>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[22rem] text-[12px]">
                <thead className="bg-slate-50 text-slate-500"><tr><th className="px-2 py-1.5 text-left font-medium">{t("เดือน", "Month")}</th><th className="px-2 py-1.5 text-right font-medium">{t("แอปเก่า", "Old app")}</th><th className="px-2 py-1.5 text-right font-medium">{t("ผูกออเดอร์ได้", "Linked to order")}</th><th className="px-2 py-1.5 text-right font-medium">%</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {plan.by_month.map((m) => <tr key={m.month}><td className="px-2 py-1">{m.month}</td><td className="px-2 py-1 text-right">{num(m.total)}</td><td className="px-2 py-1 text-right">{num(m.linked)}</td><td className={`px-2 py-1 text-right ${pct(m.linked, m.total) < 50 ? "text-amber-700" : "text-emerald-700"}`}>{pct(m.linked, m.total)}%</td></tr>)}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">{t("ช่วง", "Range")} {plan.range.from ? formatDateTime(plan.range.from) : "-"} → {plan.range.to ? formatDateTime(plan.range.to) : "-"} · {t("ใบก่อน ก.ย. ผูกออเดอร์ไม่ได้ (ศูนย์ออเดอร์ยังไม่มีข้อมูล) แต่หน้าแพ็กยังเด้งเตือนได้จากเลขออเดอร์ · แอปเก่าไม่ถูกแก้ เปิดอ่านได้ตามเดิมเผื่อย้อนกลับ", "Records before September can't be linked to an order (the order center has no data yet), but the packing page can still alert from the order number · The old app is not changed and can still be opened in case you need to go back")}</p>
          </>
        )}
      </div>

      {/* ขั้น 3 */}
      <div className={step(live, s2 && !live)}>
        <div className="mb-2 flex flex-wrap items-center gap-2">{no(3, live)}<b className="text-sm font-semibold text-slate-800">{t("ย้ายจริง แล้วสลับมาใช้ระบบนี้", "Import for real, then switch to this system")}</b></div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={!!busy || !plan || toAdd === 0} onClick={() => void apply()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50">
            <Icon value="i:upload" /> {busy === "apply" ? t("กำลังย้าย…", "Importing…") : !plan ? t("ย้ายจริง", "Import now") : toAdd ? t(`ย้ายจริง ${num(toAdd)} รายการ`, `Import ${num(toAdd)} records`) : t("ย้ายครบแล้ว", "All imported")}
          </button>
          {plan && <button type="button" className={plan.trial_mode ? "inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50" : btn} disabled={!!busy} onClick={() => void setTrial(!plan.trial_mode)}>
            <Icon value={plan.trial_mode ? "i:arrows-exchange" : "i:flask"} /> {plan.trial_mode ? t("สลับมาใช้ระบบนี้ (ปิดโหมดทดลอง)", "Switch to this system (turn off trial mode)") : t("เปิดโหมดทดลองกลับ", "Turn trial mode back on")}
          </button>}
          {plan && plan.imported.instructions + plan.imported.waitlist + caseAlready > 0 && <button type="button" className={`${btn} border-rose-200 text-rose-600 hover:bg-rose-50`} disabled={!!busy} onClick={() => void undoAll()}><Icon value="i:arrow-back-up" /> {t("ย้อนการย้ายทั้งหมด", "Undo the whole import")}</button>}
        </div>
        <p className="mt-1.5 text-[11px] text-slate-500">
          {!plan ? t("ทำขั้น 1 ก่อน", "Do step 1 first") : !s2 && toAdd > 0 ? t("แนะนำทำขั้น 2 ก่อน (กดได้เลยถ้ามั่นใจ)", "Step 2 is recommended first (go ahead if you're sure)") : t("แอปเก่ายังใช้อยู่ระหว่างนี้ → กดย้ายจริงซ้ำได้ เพิ่มเฉพาะแถวใหม่", "The old app is still in use meanwhile → you can import again; only new rows are added")}
          {" · "}{t("วันสลับ: ย้ายจริงรอบสุดท้าย → สลับมาใช้ระบบนี้ → ล้างข้อมูลทดลอง (แถบเหลืองหน้างานพิเศษ) → เลิกใช้แอปเก่า", "Switch day: final import → switch to this system → clear trial data (yellow bar on the special instructions page) → stop using the old app")}
        </p>
      </div>

      {/* ตัดงานค้างตั้งแต่ร้านแพ็กแล้ว (เจ้าของเลือก 2026-12-16 · ค่าเริ่ม = เปิด · ปิดเมื่อเริ่มแพ็กด้วยหน้าแพ็กของในระบบนี้) */}
      {plan && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[13px]">
          <Icon value="i:package" className="text-slate-500" />
          <span className="min-w-0 flex-1">
            <b className="font-medium text-slate-800">{t("งานพิเศษ: ตัดออกจากงานค้างตั้งแต่ร้านแพ็กแล้ว", "Special jobs: stop counting as open once the shop has packed")}</b>
            <span className="block text-[12px] text-slate-500">{plan.cut_packed ? t("เปิดอยู่ — ออเดอร์ที่ร้านแพ็ก/ส่งแล้วไม่นับค้าง ไม่เตือนแดง · ดูย้อนหลังได้ที่ \"แพ็ก/ส่งแล้ว ยังไม่ปิดงาน\"", "On — orders packed/shipped by the shop are not open and don't warn · review them under \"Packed/shipped, not closed\"") : t("ปิดอยู่ — แพ็กแล้วยังนับค้าง + เตือน \"แพ็กแล้ว งานยังไม่เสร็จ\" (ใช้ตอนแพ็กด้วยหน้าแพ็กของในระบบนี้)", "Off — packed orders still count as open + warn \"Packed, work not done\" (use when packing with this system's packing page)")}</span>
          </span>
          <button type="button" role="switch" aria-checked={plan.cut_packed} disabled={!!busy} onClick={() => void setCut(!plan.cut_packed)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${plan.cut_packed ? "bg-emerald-500" : "bg-slate-300"}`} aria-label={t("ตัดงานค้างตั้งแต่แพ็กแล้ว", "Stop counting as open once packed")}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${plan.cut_packed ? "left-[1.375rem]" : "left-0.5"}`} />
          </button>
        </div>
      )}

      {/* รับเข้าสต๊อก (ทำปุ่มไว้ ปิดจนกว่าเปิดที่นี่ · เจ้าของเลือก 2026-12-06) */}
      {plan && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[13px]">
          <Icon value="i:package-import" className="text-slate-500" />
          <span className="min-w-0 flex-1">
            <b className="font-medium text-slate-800">{t("ปุ่ม \"รับเข้าสต๊อก\" (หลังการขาย) ตัดสต๊อกจริง", "\"Receive to stock\" button (after-sales) changes real stock")}</b>
            <span className="block text-[12px] text-slate-500">{plan.stock_in ? t("เปิดอยู่ — กดรับเข้าแล้วเพิ่มสต๊อกในระบบนี้จริง", "On — receiving really adds stock in this system") : t("ปิดอยู่ — กดรับเข้าแล้วจดไว้อย่างเดียว ยังไม่แตะสต๊อก (สต๊อกหลักยังอยู่ Zort/BigSeller)", "Off — receiving is only recorded, stock is not touched (main stock is still in Zort/BigSeller)")}</span>
          </span>
          <button type="button" role="switch" aria-checked={plan.stock_in} disabled={!!busy} onClick={() => void setStock(!plan.stock_in)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${plan.stock_in ? "bg-rose-500" : "bg-slate-300"}`} aria-label={t("รับเข้าสต๊อกตัดสต๊อกจริง", "Receive to stock changes real stock")}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${plan.stock_in ? "left-[1.375rem]" : "left-0.5"}`} />
          </button>
        </div>
      )}

      {list && plan && (
        <ERPModal open onClose={() => setList(null)} title={t(LIST_TITLE[list].label, LIST_TITLE[list].label_en)} size="md" storageKey="order-ops-legacy-list">
          <p className="mb-2 text-[12px] text-slate-500">{num(plan.lists[list].length)} {t("รายการ", "records")}{list === "incoming" && plan.lists.incoming.length >= 300 ? t(" (โชว์ 300 ใบล่าสุด)", " (showing the latest 300)") : ""}</p>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-[12px]">
            {plan.lists[list].map((r) => (
              <li key={r.ref} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-2 py-1.5">
                <span className="font-mono">{r.order_no}</span>
                {r.linked ? <span className="rounded-full bg-emerald-50 px-1.5 text-[10px] text-emerald-700">{t("ผูกออเดอร์", "Linked to order")}</span> : <span className="rounded-full bg-slate-100 px-1.5 text-[10px] text-slate-500">{t("เลขออเดอร์อย่างเดียว", "Order number only")}</span>}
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
