/**
 * /api/cron/debt-due — เตือนหนี้ครบกำหนด (สเปกข้อ 7.5) · ทุกเช้า 08:10
 *
 * เตือนก่อน 7 วัน · 1 วัน · วันครบกำหนด · เลยแล้วซ้ำทุก 7 วัน (กติกา lib/debt-reminders)
 *   เงินกู้  = งวดที่ยังไม่จ่ายที่เก่าสุดของตารางผ่อนที่ใช้อยู่ (ไม่มีตารางผ่อน → วันคืนก้อน lump_sum_due_date)
 *   บัตร    = วันครบกำหนดของใบแจ้งยอดที่ยังจ่ายไม่ครบ
 *   OD      = วันหมดอายุวงเงิน (ต้องต่ออายุ)
 *
 * เปิด/ปิดเกณฑ์และช่องทางที่การ์ด "ตั้งค่าการเตือน" หน้า /bank-debts (china_app_settings "debt_reminder_settings")
 * ช่องทาง: ในแอป = กระดิ่ง (erp_notify "debt.due_soon" → คนรับตามกฎแจ้งเตือน · ไม่มีกฎ = แอดมินทุกคน · ปิดกฎ = ไม่ส่ง)
 *   LINE = ส่งตรงถึงคนรับชุดเดียวกันที่ผูก LINE กับบัญชี ERP แล้ว
 *        + กลุ่มหลัก เฉพาะเมื่อเปิดเหตุการณ์ "debt_due" ในศูนย์ LINE (ตัวเลขหนี้ไม่ควรเข้ากลุ่มพนักงานโดยไม่ตั้งใจ)
 * เรียกได้: Vercel Cron (lib/cron-auth) · แอดมินกดทดสอบ (guardApi loan_contracts.edit) · ?dry=1 = ดูอย่างเดียวไม่ส่ง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { ruleRecipients } from "@/lib/notify-recipients";
import { lineEventEnabled } from "@/lib/line-registry";
import { loadLineConfig, linePush, lineText } from "@/lib/line-send";
import { appBaseUrl } from "@/lib/app-url";
import { DEBT_REMINDER_SETTINGS_KEY, cleanDebtReminderSettings, pickReminders, todayBangkok, whenLabel, type DebtDue } from "@/lib/debt-reminders";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const EVENT = "debt.due_soon";
const LINE_EVENT = "debt_due";
const CLOSED = new Set(["closed", "cancelled"]);
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;

async function collect(db: ReturnType<typeof supabaseAdmin>): Promise<DebtDue[]> {
  const [loansRes, verRes, cardsRes, odRes] = await Promise.all([
    db.from("loan_contracts").select("id, loan_name, lifecycle_status, outstanding_principal, lump_sum_due_date, is_active").limit(2000),
    db.from("loan_schedule_versions").select("id, loan_contract_id").eq("status", "active").limit(2000),
    db.from("debt_cards").select("id, card_name, due_date, statement_balance, paid_amount, status, is_active").limit(2000),
    db.from("od_facilities").select("id, od_code, lender_name, expiry_date, lifecycle_status, is_active").limit(500),
  ]);
  if (loansRes.error || verRes.error || cardsRes.error || odRes.error) throw new Error("โหลดข้อมูลหนี้ไม่สำเร็จ");

  const loans = (loansRes.data ?? []).filter((c) => c.is_active !== false && !CLOSED.has(String(c.lifecycle_status ?? "")));
  const verIds = (verRes.data ?? []).map((v) => String(v.id));
  const instRes = verIds.length
    ? await db.from("loan_installments").select("loan_contract_id, installment_no, due_date, total_due, total_paid, payment_status")
        .in("schedule_version_id", verIds).eq("is_active", true).or("payment_status.is.null,payment_status.neq.paid").limit(10000)
    : { data: [] as Record<string, unknown>[], error: null };
  if (instRes.error) throw new Error("โหลดงวดผ่อนไม่สำเร็จ");

  // งวดค้างที่เก่าสุดต่อสัญญา
  const oldest = new Map<string, { due: string; no: number; left: number }>();
  for (const i of instRes.data ?? []) {
    const left = num(i.total_due) - num(i.total_paid);
    const due = String(i.due_date ?? "").slice(0, 10);
    if (left <= 0 || !due) continue;
    const k = String(i.loan_contract_id);
    const cur = oldest.get(k);
    if (!cur || due < cur.due) oldest.set(k, { due, no: num(i.installment_no), left });
  }

  const out: DebtDue[] = [];
  for (const c of loans) {
    const o = oldest.get(String(c.id));
    if (o) out.push({ id: String(c.id), kind: "loan", name: String(c.loan_name ?? "เงินกู้"), due_date: o.due, amount: o.left, what: o.no ? `งวดที่ ${o.no}` : "งวดผ่อน" });
    else if (c.lump_sum_due_date && num(c.outstanding_principal) > 0)
      out.push({ id: String(c.id), kind: "loan", name: String(c.loan_name ?? "เงินกู้"), due_date: String(c.lump_sum_due_date).slice(0, 10), amount: num(c.outstanding_principal), what: "คืนเงินก้อน" });
  }
  for (const k of cardsRes.data ?? []) {
    const left = num(k.statement_balance) - num(k.paid_amount);
    if (k.is_active === false || String(k.status ?? "") === "paid" || left <= 0 || !k.due_date) continue;
    out.push({ id: String(k.id), kind: "card", name: String(k.card_name ?? "บัตร"), due_date: String(k.due_date).slice(0, 10), amount: left, what: "ใบแจ้งยอด" });
  }
  for (const o of odRes.data ?? []) {
    if (o.is_active === false || CLOSED.has(String(o.lifecycle_status ?? "")) || !o.expiry_date) continue;
    out.push({ id: String(o.id), kind: "od", name: `OD ${String(o.lender_name ?? o.od_code ?? "")}`.trim(), due_date: String(o.expiry_date).slice(0, 10), amount: 0, what: "ต่ออายุวงเงิน" });
  }
  return out;
}

async function run(dry: boolean) {
  const db = supabaseAdmin();
  const today = todayBangkok();
  // ค่าตั้งจากการ์ด "ตั้งค่าการเตือน" หน้า /bank-debts (เกณฑ์ 7/1/0/ซ้ำทุกสัปดาห์ + ช่องทาง ในแอป · LINE)
  const { data: setRow } = await db.from("china_app_settings").select("sval").eq("skey", DEBT_REMINDER_SETTINGS_KEY).maybeSingle();
  const settings = cleanDebtReminderSettings((setRow as { sval?: unknown } | null)?.sval);
  const all = await collect(db);
  const due = pickReminders(all, today, settings);
  let bellSent = 0, lineSent = false, lineDm = 0, bellSource = "";

  if (!dry && due.length && (settings.inApp || settings.line)) {
    const { ids, source } = await ruleRecipients(db, EVENT);
    bellSource = source;
    if (settings.inApp && ids.length) {
      for (const x of due) {
        const { error } = await db.rpc("erp_notify", {
          p_user_ids: ids, p_event_type: EVENT,
          p_title: `${x.days < 0 ? "เลยกำหนด" : "ใกล้ครบกำหนด"}: ${x.name}`,
          p_body: `${x.what}${x.amount > 0 ? ` · ${baht(x.amount)}` : ""} · ${x.due_date} (${whenLabel(x.days)})`,
          p_link_url: "/bank-debts", p_entity_type: x.kind === "loan" ? "loan_contracts" : x.kind === "card" ? "debt_cards" : "od_facilities",
          p_entity_id: x.id, p_priority: x.days <= 1 ? "high" : "normal",
        });
        if (!error) bellSent++;
      }
    }
    if (settings.line) {
      try {
        const cfg = await loadLineConfig(db);
        const lines = due.map((x) => `• ${x.name} — ${x.what}${x.amount > 0 ? ` ${baht(x.amount)}` : ""}\n  ${x.due_date} (${whenLabel(x.days)})`).join("\n");
        const text = `หนี้ครบกำหนด (${due.length} รายการ)\n${lines}\n${appBaseUrl()}/bank-debts`;
        if (cfg.token && ids.length) {
          // ส่งตรงถึงคนรับเตือนหนี้ (คนเดียวกับกระดิ่ง) ที่ผูก LINE กับบัญชี ERP แล้ว (/account/line)
          const { data: profs } = await db.from("user_profiles").select("line_user_id").in("id", ids).eq("active", true).not("line_user_id", "is", null);
          const uids = [...new Set((profs ?? []).map((p) => String((p as { line_user_id?: string | null }).line_user_id ?? "")).filter(Boolean))];
          for (const uid of uids) if ((await linePush(cfg, { to: uid, messages: [lineText(text)] })).ok) lineDm++;
        }
        // กลุ่มหลัก — เฉพาะเมื่อเปิดเหตุการณ์ "debt_due" ในศูนย์ LINE (ตัวเลขหนี้ไม่ควรเข้ากลุ่มพนักงานโดยไม่ตั้งใจ)
        if (cfg.token && cfg.group_id && lineEventEnabled(cfg.disabled_events, LINE_EVENT)) {
          lineSent = (await linePush(cfg, { to: cfg.group_id, messages: [lineText(text)] })).ok;
        }
      } catch { /* LINE ล้มไม่กระทบกระดิ่ง */ }
    }
  }
  return { today, checked: all.length, due, settings, bellSent, bellSource, lineSent, lineDm, dry };
}

export async function GET(request: NextRequest) {
  if (!isTrustedCron(request)) {
    const guard = await guardApi(request, "loan_contracts.edit");
    if (guard) return guard;
  }
  const dry = request.nextUrl.searchParams.get("dry") === "1";
  try {
    const r = await run(dry);
    if (!dry) await recordWorkerRun(supabaseAdmin(), "debt-due", {
      ok: true,
      summary: r.due.length ? `หนี้ถึงเกณฑ์เตือน ${r.due.length} รายการ · กระดิ่ง ${r.bellSent}${r.lineDm ? ` · LINE ${r.lineDm} คน` : ""}${r.lineSent ? " · LINE กลุ่ม" : ""}` : `ตรวจ ${r.checked} รายการ วันนี้ไม่มีหนี้ถึงเกณฑ์เตือน`,
    });
    return NextResponse.json({ ok: true, ...r, error: null });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "cron failed";
    if (!dry) await recordWorkerRun(supabaseAdmin(), "debt-due", { ok: false, error: msg });
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
