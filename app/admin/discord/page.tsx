"use client";
/**
 * /admin/discord — จัดการ Discord (เจ้าของเลือกแบบ A + ข้อ 1-5 · 2026-12-02)
 *   แถบตัวเลข: บอทพร้อมไหม · รายงานที่ส่งเข้าห้อง · คนที่ผูก Discord · สวิตช์ Discord ทั้งระบบ
 *   แท็บ: ภาพรวม (เช็กลิสต์ตั้งบอท + เชิญบอท + สวิตช์ทั้งระบบ) · ห้องและรายงาน (เปิด/ปิด + เลือกห้อง + ส่งทดสอบ)
 *         · คนที่ผูก (แอดมินยกเลิกการผูกได้ + ย้อนกลับ) · ประวัติ
 *   ใช้ของเดิมทั้งหมด: GET /api/admin/email-reports/discord (บอท/ห้อง) · GET+PATCH /api/admin/email-reports (รายงาน · ห้อง)
 *         · PATCH /api/admin/email-reports/channels (สวิตช์) · /api/admin/discord (คนที่ผูก · ประวัติ · ส่งทดสอบ · ยกเลิกผูก)
 *         · ขอเพิ่ม (เขียนคำขอ → คัดลอกคำสั่งให้ Claude Code — ของกลาง components/app-change/page-requests · 2026-12-02)
 *   แจ้งเมื่อมีเหตุการณ์ (SAMPLE Image เพิ่มอัลบั้ม/รูป · [CH-c1925f]) = ./event-alerts ในแท็บห้องและรายงาน
 *   แจ้งตามเหตุการณ์ 9 เรื่อง + ช่วงเวลาเงียบ + ประวัติการส่ง = แท็บ "แจ้งเหตุการณ์" (./event-rules · lib/discord-events · 2026-12-06)
 *   ลิงก์แท็บ ?tab=overview|events|rooms|people|history|requests · สิทธิ์ admin.email_reports (ยกเลิกผูกต้อง admin.users)
 *   ทุกการแก้ลงประวัติ (audit) · แก้ห้อง/สวิตช์/ยกเลิกผูก มีปุ่ม "ย้อนกลับ"
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { emailReportToInput, type EmailReport, type EmailReportDiscord } from "@/lib/email-report/shared";
import type { DiscordHistoryItem } from "@/lib/discord-admin";
import { PageChangeRequests, type RequestIdea } from "@/components/app-change/page-requests";
import { DiscordEventAlerts } from "./event-alerts";
import { DiscordEventRules } from "./event-rules";

type Tab = "overview" | "events" | "rooms" | "people" | "history" | "requests";
const TAB_KEYS: Tab[] = ["overview", "events", "rooms", "people", "history", "requests"];
/** ไอเดียตั้งต้นของกล่องขอเพิ่ม (กดแล้วเติมข้อความ — ระบบมีข้อมูลเรื่องเหล่านี้อยู่แล้ว) */
const DISCORD_IDEAS: RequestIdea[] = [
  { icon: "i:shopping-cart", label: "ใบสั่งซื้อรออนุมัติ", text: "อยากให้แจ้งเข้า Discord ห้อง # … เมื่อมีใบสั่งซื้อรออนุมัติ แท็ก …" },
  { icon: "i:package", label: "สต๊อกใกล้หมด", text: "อยากให้แจ้งเข้า Discord ห้อง # … เมื่อสต๊อกสินค้าใกล้หมด (ทุกวันเวลา …)" },
  { icon: "i:star", label: "รีวิว 1-2 ดาว", text: "อยากให้แจ้งเข้า Discord ห้อง # … เมื่อมีรีวิว 1-2 ดาว จากทุกร้าน" },
  { icon: "i:clock", label: "งานเกินกำหนด", text: "อยากให้แจ้งเข้า Discord ห้อง # … เมื่อมีงานเกินกำหนด แท็กคนรับผิดชอบ" },
  { icon: "i:truck", label: "ออเดอร์ตกค้าง", text: "อยากให้แจ้งเข้า Discord ห้อง # … เมื่อมีออเดอร์ยังไม่ส่งเกินกำหนด" },
  { icon: "i:cash", label: "โอนเงินจีนรอจ่าย", text: "อยากให้แจ้งเข้า Discord ห้อง # … เมื่อมีบิลโอนเงินจีนรอจ่าย" },
];
type Meta = { ready: { bot: boolean; buttons: boolean; link: boolean }; invite_url: string | null; channels: { id: string; name: string; guild: string }[]; error: string | null };
type LinkRow = { user_id: string; discord_user_id: string; discord_username: string | null; linked_at: string; name: string; active: boolean };
type Admin = { links: LinkRow[]; history: DiscordHistoryItem[]; can_unlink: boolean };

const when = (d: string) => new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const jsonOf = async (res: Response) => { const j = await res.json().catch(() => ({})); if (!res.ok || j.error) throw new Error(j.error || "ทำไม่สำเร็จ กรุณาลองใหม่"); return j; };
const btn = "text-xs px-2.5 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1";

export default function AdminDiscordPage() {
  const { can, permsReady } = useAuth();
  const allowed = can("admin.email_reports");
  const toast = useToast();
  const [tab, setTabState] = useState<Tab>("overview");
  const [meta, setMeta] = useState<Meta | null>(null);
  const [reports, setReports] = useState<EmailReport[] | null>(null);
  const [globalOn, setGlobalOn] = useState(true);
  const [adm, setAdm] = useState<Admin | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [testRoom, setTestRoom] = useState("");

  useEffect(() => { const t = new URLSearchParams(window.location.search).get("tab"); if (t && (TAB_KEYS as string[]).includes(t)) setTabState(t as Tab); }, []);
  const setTab = (t: string) => { setTabState(t as Tab); const u = new URL(window.location.href); u.searchParams.set("tab", t); window.history.replaceState(null, "", u.toString()); };

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [m, r, a] = await Promise.all([
        apiFetch("/api/admin/email-reports/discord").then(jsonOfMeta),
        apiFetch("/api/admin/email-reports").then(jsonOf),
        apiFetch("/api/admin/discord").then(jsonOf),
      ]);
      setMeta(m);
      setReports((r.data ?? []) as EmailReport[]);
      setGlobalOn(r.channels?.discord !== false);
      setAdm(a as Admin);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { if (allowed) void load(); }, [allowed, load]);

  const onDiscord = useMemo(() => (reports ?? []).filter((r) => r.discord?.enabled), [reports]);
  const guilds = useMemo(() => new Set((meta?.channels ?? []).map((c) => c.guild)).size, [meta]);

  if (permsReady && !allowed) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  // ── สวิตช์ทั้งระบบ (ตัวเดียวกับหน้ารายงาน) ──
  const setGlobal = async (on: boolean, undo = false) => {
    setBusy("global");
    try {
      await apiFetch("/api/admin/email-reports/channels", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ discord: on }) }).then(jsonOf);
      setGlobalOn(on);
      if (!undo) toast.undo(on ? "เปิด Discord ทั้งระบบแล้ว" : "ปิด Discord ทั้งระบบแล้ว — ทุกรายงานหยุดส่งเข้า Discord", () => setGlobal(!on, true));
      void reloadAdmin();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); } finally { setBusy(null); }
  };
  const reloadAdmin = async () => { try { setAdm(await apiFetch("/api/admin/discord").then(jsonOf)); } catch { /* ประวัติโหลดไม่ได้ไม่เป็นไร */ } };

  // ── ห้องของแต่ละรายงาน (บันทึกทั้งชุดผ่าน PATCH เดิม — กฎตรวจเดียวกับฟอร์มรายงาน) ──
  const patchDiscord = async (r: EmailReport, next: EmailReportDiscord, msg: string, undo = false) => {
    setBusy(r.id);
    try {
      const j = await apiFetch(`/api/admin/email-reports/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...emailReportToInput(r), discord: next }) }).then(jsonOf);
      const saved = (j.data ?? { ...r, discord: next }) as EmailReport;
      setReports((rs) => (rs ?? []).map((x) => (x.id === r.id ? saved : x)));
      if (!undo) toast.undo(msg, () => patchDiscord(saved, r.discord, "ย้อนกลับแล้ว", true));
      void reloadAdmin();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); } finally { setBusy(null); }
  };
  const pickRoom = (r: EmailReport, id: string) => {
    const c = meta?.channels.find((x) => x.id === id);
    if (!c) return;
    void patchDiscord(r, { ...r.discord, enabled: true, channel_id: c.id, channel_name: c.name }, `${r.name} → ส่งเข้า #${c.name}`);
  };
  const toggleReport = (r: EmailReport, on: boolean) => {
    if (on && !r.discord.channel_id) { toast.warning("เลือกห้องก่อน แล้วระบบจะเปิดส่งให้เอง"); return; }
    void patchDiscord(r, { ...r.discord, enabled: on }, on ? `เปิดส่ง Discord: ${r.name}` : `ปิดส่ง Discord: ${r.name}`);
  };

  // ── ส่งทดสอบเข้าห้อง ──
  const sendTest = async (channelId: string | null, channelName: string | null) => {
    if (!channelId) { toast.warning("เลือกห้องก่อน"); return; }
    setBusy(`test:${channelId}`);
    try {
      await apiFetch("/api/admin/discord", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "test", channel_id: channelId, channel_name: channelName }) }).then(jsonOf);
      toast.success(`ส่งข้อความทดสอบเข้า #${channelName ?? "ห้อง"} แล้ว — เปิด Discord ดูได้เลย`);
      void reloadAdmin();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ"); } finally { setBusy(null); }
  };

  // ── ยกเลิกการผูก (+ ย้อนกลับ) ──
  const unlink = async (l: LinkRow) => {
    const ok = await askConfirm({ title: "ยกเลิกการผูก Discord?", message: `${l.name} (@${l.discord_username ?? "-"}) จะกดปุ่มติ๊กงานในแชท Discord ไม่ได้ จนกว่าจะผูกใหม่ที่เมนูบัญชี`, confirmText: "ยกเลิกการผูก", variant: "danger" });
    if (!ok) return;
    setBusy(`u:${l.user_id}`);
    try {
      await apiFetch("/api/admin/discord", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "unlink", user_id: l.user_id }) }).then(jsonOf);
      toast.undo(`ยกเลิกการผูกของ ${l.name} แล้ว`, async () => {
        try {
          await apiFetch("/api/admin/discord", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "relink", ...l }) }).then(jsonOf);
          toast.success("ผูกคืนแล้ว");
        } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
        void reloadAdmin();
      });
      void reloadAdmin();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ยกเลิกไม่สำเร็จ"); } finally { setBusy(null); }
  };

  const loading = !meta || !reports || !adm;
  const stats = [
    { label: "บอท", value: meta?.ready.bot ? "พร้อม" : "ยังไม่ตั้ง", ok: !!meta?.ready.bot, tab: "overview" },
    { label: "รายงานส่งเข้าห้อง", value: String(onDiscord.length), ok: true, tab: "rooms" },
    { label: "คนที่ผูก Discord", value: String(adm?.links.length ?? 0), ok: true, tab: "people" },
    { label: "Discord ทั้งระบบ", value: globalOn ? "เปิด" : "ปิด", ok: globalOn, tab: "overview" },
  ];

  return (
    <PlaygroundShell>
      <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-800 flex items-center gap-2"><Icon value="i:messages" /> จัดการ Discord</h1>
            <p className="text-sm text-slate-500 mt-0.5">บอท · ห้องที่รายงานส่งเข้า · คนที่ผูกบัญชี · ประวัติ — รวมไว้ที่เดียว</p>
          </div>
          <Link href="/admin/email-reports" className={btn}><Icon value="i:file-text" /> ตั้งค่ารายงานแบบละเอียด ↗</Link>
        </div>

        {err ? <ErrorState title={err} onRetry={() => void load()} /> : loading ? <LoadingState variant="cards" rows={4} /> : <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {stats.map((s) => (
              <button key={s.label} type="button" onClick={() => setTab(s.tab)} className="text-left rounded-xl bg-slate-50 hover:bg-slate-100 px-3 py-2">
                <div className={`text-lg font-semibold ${s.ok ? "text-slate-800" : "text-amber-600"}`}>{s.value}</div>
                <div className="text-xs text-slate-500">{s.label}</div>
              </button>
            ))}
          </div>

          <ScrollTabs activeKey={tab} onChange={setTab} ariaLabel="แท็บจัดการ Discord" items={[
            { key: "overview", label: "ภาพรวม", icon: "i:circle-check" },
            { key: "events", label: "แจ้งเหตุการณ์", icon: "i:bolt" },
            { key: "rooms", label: "ห้องและรายงาน", icon: "i:hash", count: onDiscord.length },
            { key: "people", label: "คนที่ผูก", icon: "i:users", count: adm!.links.length },
            { key: "history", label: "ประวัติ", icon: "i:history" },
            { key: "requests", label: "ขอเพิ่ม", icon: "i:pencil" },
          ]} />

          {tab === "overview" && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="text-sm font-semibold text-slate-700">เช็กลิสต์ตั้งค่า</div>
              {[
                { ok: meta!.ready.bot, text: "บอทส่งข้อความได้", fix: "ใส่ DISCORD_APPLICATION_ID + DISCORD_BOT_TOKEN (คู่มือในหน้ารายงาน)" },
                { ok: meta!.ready.buttons, text: "ปุ่มติ๊กงานในแชทใช้ได้", fix: "ใส่ DISCORD_PUBLIC_KEY" },
                { ok: meta!.ready.link, text: "พนักงานผูกบัญชีได้", fix: "ใส่ DISCORD_CLIENT_SECRET" },
                { ok: guilds > 0, text: guilds > 0 ? `บอทอยู่ในเซิร์ฟเวอร์ ${guilds} แห่ง · เห็น ${meta!.channels.length} ห้อง` : "บอทยังไม่อยู่ในเซิร์ฟเวอร์ไหน", fix: meta!.error ?? "กดเชิญบอทเข้าเซิร์ฟเวอร์" },
              ].map((s) => (
                <div key={s.text} className="flex items-start gap-2 text-sm">
                  <span className={s.ok ? "text-emerald-600" : "text-amber-500"}><Icon value={s.ok ? "i:circle-check" : "i:alert-triangle"} /></span>
                  <div><div className="text-slate-700">{s.text}</div>{!s.ok && <div className="text-xs text-slate-500">{s.fix}</div>}</div>
                </div>
              ))}
              <div className="flex flex-wrap gap-2 pt-1">
                {meta!.invite_url && <a href={meta!.invite_url} target="_blank" rel="noopener noreferrer" className={btn}><Icon value="i:external-link" /> เชิญบอทเข้าเซิร์ฟเวอร์</a>}
                <button type="button" className={btn} onClick={() => void load()}><Icon value="i:refresh" /> โหลดใหม่</button>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <span className="text-sm text-slate-700 flex-1 min-w-[12rem]">Discord ทั้งระบบ <span className="text-xs text-slate-500">(ปิด = ทุกรายงานหยุดส่งเข้า Discord ทันที · ส่งทดสอบยังได้)</span></span>
                <span className={`text-sm ${globalOn ? "text-emerald-600" : "text-slate-400"}`}>● {globalOn ? "เปิดอยู่" : "ปิดอยู่"}</span>
                <button type="button" className={btn} disabled={busy === "global"} onClick={() => void setGlobal(!globalOn)}>{globalOn ? "ปิด" : "เปิด"}</button>
              </div>
            </section>
          )}

          {tab === "rooms" && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-slate-700">ส่งข้อความทดสอบเข้า</span>
                <select value={testRoom} onChange={(e) => setTestRoom(e.target.value)} className="text-sm border border-slate-200 rounded-lg px-2 py-1 max-w-full">
                  <option value="">เลือกห้อง…</option>
                  {meta!.channels.map((c) => <option key={c.id} value={c.id}>#{c.name}{guilds > 1 ? ` · ${c.guild}` : ""}</option>)}
                </select>
                <button type="button" className={btn} disabled={!testRoom || !!busy} onClick={() => void sendTest(testRoom, meta!.channels.find((c) => c.id === testRoom)?.name ?? null)}><Icon value="i:send" /> ส่งทดสอบ</button>
              </div>
              {!globalOn && <div className="text-xs rounded-lg bg-amber-50 text-amber-700 px-3 py-2">Discord ปิดทั้งระบบอยู่ — ตั้งห้องไว้ได้ แต่จะยังไม่ส่งจนกว่าเปิด (แท็บภาพรวม)</div>}
              {reports!.length === 0 ? <EmptyState title="ยังไม่มีรายงาน" hint="สร้างรายงานที่หน้า ส่งอีเมลรายงาน ก่อน" /> : (
                <ul className="divide-y divide-slate-100">
                  {reports!.map((r) => {
                    const lost = r.discord.channel_id && !meta!.channels.some((c) => c.id === r.discord.channel_id);
                    return (
                      <li key={r.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2">
                        <label className="flex items-center gap-2 flex-1 min-w-0 text-sm text-slate-700">
                          <input type="checkbox" checked={!!r.discord.enabled} disabled={busy === r.id} onChange={(e) => toggleReport(r, e.target.checked)} />
                          <span className="truncate">{r.name}</span>
                          {!r.is_enabled && <span className="text-[11px] text-slate-400">(รายงานปิดอยู่)</span>}
                        </label>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <select value={r.discord.channel_id ?? ""} disabled={busy === r.id} onChange={(e) => pickRoom(r, e.target.value)} className="text-sm border border-slate-200 rounded-lg px-2 py-1 max-w-[14rem]">
                            <option value="" disabled>เลือกห้อง…</option>
                            {lost && <option value={r.discord.channel_id!}>#{r.discord.channel_name ?? "?"} (บอทมองไม่เห็นแล้ว)</option>}
                            {meta!.channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
                          </select>
                          <button type="button" className={btn} disabled={!r.discord.channel_id || !!busy} onClick={() => void sendTest(r.discord.channel_id, r.discord.channel_name)}><Icon value="i:send" /> ทดสอบ</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <DiscordEventAlerts channels={meta!.channels} globalOn={globalOn} onChanged={() => void reloadAdmin()} />
              <p className="text-xs text-slate-500">แท็กบทบาท · รูปแบบรูป · การ์ดติ๊กงาน ตั้งต่อได้ที่ <Link href="/admin/email-reports" className="text-blue-600 hover:underline">ส่งอีเมลรายงาน</Link></p>
            </section>
          )}

          {tab === "events" && <DiscordEventRules channels={meta!.channels} onChanged={() => void reloadAdmin()} />}

          {tab === "people" && (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              {adm!.links.length === 0 ? <EmptyState title="ยังไม่มีใครผูก Discord" hint="พนักงานผูกเองได้ที่ เมนูบัญชี → ผูกบัญชี Discord" /> : (
                <ul className="divide-y divide-slate-100">
                  {adm!.links.map((l) => (
                    <li key={l.user_id} className="py-2.5 flex flex-wrap items-center gap-2 text-sm">
                      <Icon value="i:user" />
                      <span className="text-slate-800">{l.name}</span>
                      <span className="text-slate-500">@{l.discord_username ?? "-"}</span>
                      {!l.active && <span className="text-[11px] rounded bg-slate-100 text-slate-500 px-1.5">ปิดบัญชีแล้ว</span>}
                      <span className="text-xs text-slate-400 sm:ml-auto">ผูกเมื่อ {when(l.linked_at)}</span>
                      {adm!.can_unlink && <button type="button" className={btn} disabled={busy === `u:${l.user_id}`} onClick={() => void unlink(l)}><Icon value="i:x" /> ยกเลิกการผูก</button>}
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-slate-500 mt-2">พนักงานผูกเองที่ เมนูบัญชี → ผูกบัญชี Discord (ใช้กดปุ่มติ๊กงานในแชท)</p>
            </section>
          )}

          {tab === "requests" && <PageChangeRequests pagePath="/admin/discord" topic="Discord" ideas={DISCORD_IDEAS} />}

          {tab === "history" && (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              {adm!.history.length === 0 ? <EmptyState title="ยังไม่มีประวัติ" /> : (
                <ul className="divide-y divide-slate-100">
                  {adm!.history.map((h) => (
                    <li key={h.id} className="py-2 flex items-start gap-2 text-sm">
                      <span className="text-slate-400 mt-0.5"><Icon value={h.icon} /></span>
                      <span className="flex-1 text-slate-700">{h.text}{h.actor && <span className="text-slate-400"> · {h.actor}</span>}</span>
                      <span className="text-xs text-slate-400 whitespace-nowrap">{when(h.at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>}
      </div>
    </PlaygroundShell>
  );
}

/** GET /api/admin/email-reports/discord ตอบ error เป็นคำแนะนำ (ยัง 200) → เก็บไว้โชว์ ไม่ถือว่าโหลดพัง */
async function jsonOfMeta(res: Response): Promise<Meta> {
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "โหลดข้อมูลบอทไม่สำเร็จ");
  return { ready: j.ready ?? { bot: false, buttons: false, link: false }, invite_url: j.invite_url ?? null, channels: j.channels ?? [], error: j.error ?? null };
}
