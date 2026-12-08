/**
 * /api/cron/cashflow-alert — เตือน "เงินจะต่ำกว่าเงินกันขั้นต่ำ" ทุกเช้า (vercel.json 01:05 UTC = 08:05 เวลาไทย)
 *
 * คิดกระแสเงินสดชุดเดียวกับหน้า /cashflow (lib/cashflow-server loadCashflow) ล่วงหน้า alertDays วัน แล้วหาวันแรกที่ต่ำกว่า safetyBuffer (lib/cashflow findLowCash)
 * ต่ำกว่า → กระดิ่งถึงคนรับตามกฎแจ้งเตือน "cashflow.low_cash" (ตั้งต้น = แอดมิน · แก้ได้ในแท็บแจ้งเตือนของแผนผัง · ปิดกฎ = ไม่ส่ง
 *   · ไม่มีกฎ = แอดมินทุกคน — lib/notify-recipients) (erp_notify · ถ้าเปิดแอปแจ้งเตือนบนมือถือไว้ เด้งที่มือถือด้วย) · ไม่ต่ำ = ไม่ส่งอะไร
 * ไม่ส่ง LINE: ข้อมูลเงินห้ามเข้ากลุ่มที่มีพนักงาน + โควตา LINE ฟรีมีแค่ 300/เดือน
 * ยังไม่กรอกยอดเงินในบัญชี = ข้าม (เส้นเริ่มจากศูนย์ จะเตือนมั่วทุกวัน)
 *
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) · คนมีสิทธิ์ cashflow.manage กดทดสอบ ?dry=1 = ดูผลอย่างเดียว ไม่ส่ง (ปุ่มในแท็บตั้งค่า)
 * ⚠️ ถ้ายังไม่ตั้ง env CRON_SECRET ใน Vercel → header x-vercel-cron ใครก็ปลอมได้ — จึง (1) ทาง cron ไม่ส่งตัวเลขเงินกลับ (2) ส่งกระดิ่งวันละครั้งพอ
 * ค่าตั้ง: /api/cashflow/settings (lib/cashflow-settings)
 * แผน vs จริง (2026-12-08): รอบจริงของ cron จดแผนวันนี้ลง cashflow_forecast_snapshots ทุกเช้าเสมอ (แม้ปิดการแจ้งเตือน) — lib/cashflow-snapshot-server
 * สรุปเงินสดทุกเช้า (dailySummary · ตั้งต้นปิด · 2026-12-08): ส่งกระดิ่ง "cashflow.daily_summary" วันละครั้งแม้เงินไม่ต่ำ — ต้องจ่ายวันนี้/7 วัน (ต้องจ่ายแน่/เลื่อนได้) · ต้องรับ 7 วัน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { loadCashflow } from "@/lib/cashflow-server";
import { THB, addDaysISO, buildDailySeries, findLowCash, formatDayMonthTH, todayISO } from "@/lib/cashflow";
import { CASHFLOW_SETTINGS_KEY, cleanCashflowSettings } from "@/lib/cashflow-settings";
import { ruleRecipients } from "@/lib/notify-recipients";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { splitMustMovable } from "@/lib/cashflow-insights";
import { takeCashflowSnapshot } from "@/lib/cashflow-snapshot-server";

/** เริ่มวันนี้ตามเวลาไทย (ISO) — ใช้กันส่งซ้ำวันละครั้ง */
const thDayStartISO = () => new Date(Date.parse(`${new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)}T00:00:00+07:00`)).toISOString();

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** วันเครดิตตั้งต้นที่ใช้เดา (เอกสารที่ยังไม่ตั้งเครดิต) — ค่าเดียวกับหน้า /cashflow */
const GUESS_DAYS = 30;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const cron = isTrustedCron(request);
  if (!cron) { const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied; }
  const dry = !cron || new URL(request.url).searchParams.get("dry") === "1";   // คนกดเอง = ดูผลอย่างเดียวเสมอ

  try {
    const admin = supabaseAdmin();
    const { data: st } = await admin.from("china_app_settings").select("sval").eq("skey", CASHFLOW_SETTINGS_KEY).maybeSingle();
    const settings = cleanCashflowSettings((st as { sval?: unknown } | null)?.sval);
    // จดแผน vs จริง ก่อนเช็กว่าเปิดแจ้งเตือนไหม (จดทุกวันเสมอ) · พลาด = ไม่ล้มทั้งรอบ
    let snapNote = "";
    if (cron && !dry) {
      try { const sn = await takeCashflowSnapshot(admin); snapNote = ` · จดแผนวันนี้แล้ว (${sn.eventCount} รายการ)`; }
      catch (e) { console.error("[cron/cashflow-alert] snapshot:", e instanceof Error ? e.message : e); snapNote = " · จดแผนไม่สำเร็จ"; }
    }
    // จดผลรอบให้หน้าออฟฟิศทีม AI เฉพาะรอบจริงของตัวตั้งเวลา (ปุ่มทดสอบ = ดูผลอย่างเดียว ไม่นับ) — ไม่จดตัวเลขเงิน
    const note = (r: { ok: boolean; summary?: string; error?: string; warn?: boolean }) => (cron && !dry ? recordWorkerRun(admin, "cashflow-alert", r) : Promise.resolve());
    if (!settings.alertEnabled && !settings.dailySummary) {
      await note({ ok: true, summary: `ข้าม: ปิดการแจ้งเตือนไว้ (เปิดได้ที่หน้ากระแสเงินสด)${snapNote}` });
      return NextResponse.json({ ok: true, dry, skipped: "ปิดการแจ้งเตือนไว้", ...(cron ? {} : { settings }), error: null });
    }

    const from = todayISO(), to = addDaysISO(from, settings.alertDays);
    const cf = await loadCashflow(admin, { from, to, incomeBasis: "both", customerDefaultDays: GUESS_DAYS, supplierDefaultDays: GUESS_DAYS, rmbRateParam: 0 });

    // ---- สรุปเงินสดทุกเช้า (ส่งทุกวัน · วันละครั้ง) ----
    const d7 = addDaysISO(from, 7);
    const dueToday = cf.events.filter((e) => e.direction === "out" && e.date <= from).reduce((t, e) => t + e.amount, 0);
    const out7 = cf.events.filter((e) => e.direction === "out" && e.date <= d7);
    const in7 = cf.events.filter((e) => e.direction === "in" && e.date >= from && e.date <= d7).reduce((t, e) => t + e.amount, 0);
    const mm = splitMustMovable(out7);
    const hasCash = cf.meta.openingAccounts.length > 0;
    const bal7 = hasCash ? (buildDailySeries(cf.events, cf.meta.openingBalance, from, d7).days.slice(-1)[0]?.balance ?? null) : null;
    const summaryBody = `ถึงกำหนดจ่ายวันนี้ (รวมที่เลยกำหนด) ${THB(dueToday)} · 7 วันข้างหน้าต้องจ่าย ${THB(mm.must + mm.movable)} (ต้องจ่ายแน่ ${THB(mm.must)} · เลื่อนได้ ${THB(mm.movable)}) · ต้องรับ ${THB(in7)}`
      + (bal7 !== null ? ` · เงินคงเหลือวันที่ ${formatDayMonthTH(d7)} ประมาณ ${THB(bal7)}` : " · ยังไม่กรอกยอดเงินในบัญชี");
    let summarySent = 0, summaryAlready = false;
    if (settings.dailySummary && !dry) {
      const { count } = await admin.from("erp_notifications").select("id", { count: "exact", head: true })
        .eq("event_type", "cashflow.daily_summary").gte("created_at", thDayStartISO());
      summaryAlready = (count ?? 0) > 0;
      if (!summaryAlready) {
        const { ids } = await ruleRecipients(admin, "cashflow.daily_summary");
        if (ids.length) {
          const { error } = await admin.rpc("erp_notify", {
            p_user_ids: ids, p_event_type: "cashflow.daily_summary", p_title: `สรุปเงินสดเช้านี้ (${formatDayMonthTH(from)})`, p_body: summaryBody,
            p_link_url: "/cashflow", p_entity_type: "cashflow", p_entity_id: null, p_priority: "normal",
          });
          if (!error) summarySent = ids.length;
          else console.error("[cron/cashflow-alert] erp_notify summary:", error.message);
        }
      }
    }
    const summaryNote = (settings.dailySummary ? (summaryAlready ? " · สรุปเช้า: ส่งไปแล้ววันนี้" : ` · สรุปเช้า: ส่ง ${summarySent} คน`) : "") + snapNote;
    if (!settings.alertEnabled) {
      await note({ ok: true, summary: `เตือนเงินต่ำปิดอยู่${summaryNote}` });
      if (cron) return NextResponse.json({ ok: true, summarySent, error: null });
      return NextResponse.json({ ok: true, dry, skipped: "ปิดการเตือนเงินต่ำไว้", settings, summary: settings.dailySummary ? summaryBody : null, error: null });
    }
    if (!cf.meta.openingAccounts.length) {
      await note({ ok: true, warn: true, summary: `ข้าม: ยังไม่ได้กรอกยอดเงินในบัญชี จึงเตือนเงินต่ำไม่ได้${summaryNote}` });
      return NextResponse.json({ ok: true, dry, skipped: "ยังไม่ได้กรอกยอดเงินในบัญชี — เตือนเงินต่ำไม่ได้ (เส้นเริ่มจากศูนย์)", ...(cron ? { summarySent } : { settings, summary: settings.dailySummary ? summaryBody : null }), error: null });
    }
    const series = buildDailySeries(cf.events, cf.meta.openingBalance, from, to);
    const check = findLowCash(series, settings.safetyBuffer, from);

    // วงเงิน OD ที่ยังเบิกได้ — บอกในข้อความว่าพอรับไหม
    const { data: ods } = await admin.from("od_facilities").select("limit_amount, current_used_amount").not("is_active", "is", false);
    const odHeadroom = ((ods ?? []) as Record<string, unknown>[]).reduce((s, o) => s + Math.max(0, num(o.limit_amount) - num(o.current_used_amount)), 0);

    let sent = 0, already = false;
    if (check.first && !dry) {
      // ส่งวันละครั้งพอ — กันคนยิงซ้ำ (ถ้ายังไม่ได้ตั้ง CRON_SECRET header ของ cron ปลอมได้) แล้วกระดิ่งแอดมินท่วม
      const thStart = thDayStartISO();
      const { count } = await admin.from("erp_notifications").select("id", { count: "exact", head: true })
        .eq("event_type", "cashflow.low_cash").gte("created_at", thStart);
      already = (count ?? 0) > 0;
    }
    if (check.first && !dry && !already) {
      const { ids } = await ruleRecipients(admin, "cashflow.low_cash");   // ปิดกฎ = ids ว่าง → ไม่ส่ง
      const days = Math.max(0, Math.round((Date.parse(check.first.date) - Date.parse(from)) / 86400000));
      const title = days === 0 ? "เงินต่ำกว่าเงินกันขั้นต่ำแล้ววันนี้" : `อีก ${days} วันเงินจะต่ำกว่าเงินกันขั้นต่ำ`;
      const body = `วันที่ ${formatDayMonthTH(check.first.date)} คงเหลือ ${THB(check.first.balance)} (ขั้นต่ำ ${THB(settings.safetyBuffer)})`
        + ` · ต่ำสุด ${THB(check.low.balance)} วันที่ ${formatDayMonthTH(check.low.date)} · ต้องหาเงินเพิ่ม ${THB(check.shortfall)}`
        + (odHeadroom > 0 ? ` · OD ยังเบิกได้ ${THB(odHeadroom)}` : "");
      if (ids.length) {
        const { error } = await admin.rpc("erp_notify", {
          p_user_ids: ids, p_event_type: "cashflow.low_cash", p_title: title, p_body: body,
          p_link_url: "/cashflow", p_entity_type: "cashflow", p_entity_id: null, p_priority: "high",
        });
        if (!error) sent = ids.length;
        else console.error("[cron/cashflow-alert] erp_notify:", error.message);
      }
    }
    await note({ ok: true, summary: (!check.first ? "เงินสดพอ ไม่ต้องเตือน" : already ? "เงินจะต่ำ (เตือนไปแล้ววันนี้)" : `เงินจะต่ำ เตือนแอดมิน ${sent} คน`) + summaryNote });
    // ตัวเลขเงินส่งกลับเฉพาะคนที่ล็อกอิน + มีสิทธิ์ (ปุ่มทดสอบ) — ทาง cron ตอบแค่ส่งแล้วกี่คน (กันเลขหลุดถ้า header cron ถูกปลอม)
    if (cron) return NextResponse.json({ ok: true, sent, already, summarySent, error: null });
    return NextResponse.json({
      ok: true, dry, from, to, settings, opening: cf.meta.openingBalance, startBalance: series.startBalance,
      first: check.first, low: check.low, shortfall: check.shortfall, odHeadroom, sent,
      summary: settings.dailySummary ? summaryBody : null, error: null,
    });
  } catch (e) {
    console.error("[cron/cashflow-alert]", e instanceof Error ? e.message : e);
    if (cron && !dry) await recordWorkerRun(supabaseAdmin(), "cashflow-alert", { ok: false, error: e instanceof Error ? e.message : "cron failed" });
    return NextResponse.json({ ok: false, error: cron ? "cron failed" : e instanceof Error ? e.message : "cron failed" }, { status: 500 });
  }
}
