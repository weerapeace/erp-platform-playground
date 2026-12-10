"use client";

/**
 * 🔌 เชื่อมต่อ Claude / Codex (หน้า /account/ai-connect) — ของกลางหน้าตั้งค่าส่วนตัว
 *   • แอป AI ที่เชื่อมต่อ — Claude / ChatGPT (ล็อกอินด้วยบัญชี ERP · OAuth รอบ 2): วิธีเพิ่ม + รายการ แก้ชื่อ/ดูอย่างเดียว/เพิกถอน (./claude-connections)
 *   • สถานะของฉัน: ระดับที่ใช้ได้ (บันทึกตรง / ร่าง / อ่าน / ปิด) + ภาษาที่คุยกับ AI (ไทย / English)
 *   • รหัสส่วนตัว: สร้าง (ตั้งชื่อ · ใช้กับอะไร · ทำได้แค่ไหน · อายุ) → โชว์รหัส + คำสั่งคัดลอกครั้งเดียว · แก้ชื่อ · เพิกถอน
 *   • ร่างของฉัน: สถานะ + ข้อความหัวหน้าที่ส่งกลับ + ลิงก์เปิดสินค้า
 *   • แท็บ "งานที่ Claude ทำได้" (./jobs-panel): ตั้งงาน + ช่องที่ Claude เขียน/ถาม/ไม่แตะ (ดูได้ทุกคน · แก้ = ai_connect.manage) · ?tab=jobs
 *   • แอดมิน (ai_connect.manage): ตั้งระดับตามตำแหน่ง + ยกเว้นรายคน + ดู/เพิกถอนรหัสทุกคน (components/ai-connect/admin-panel)
 * API: /api/ai-connect · /api/ai-connect/settings · เอกสาร docs/ai-connect.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { CopyButton } from "@/components/copy-button";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { ClaudeConnections } from "./claude-connections";
import { ScrollTabs } from "@/components/scroll-tabs";
import {
  AI_CONNECT_CLIENTS, AI_CONNECT_LANGS, AI_CONNECT_MODES, DEFAULT_TOKEN_DAYS, DRAFT_STATUS_LABEL, TOKEN_DAYS_CHOICES, aiFieldLabel,
  type AiConnectClient, type AiConnectClientPolicy, type AiConnectLang, type AiConnectMode, type DraftStatus,
} from "@/lib/ai-connect";

const JobsPanel = dynamic(() => import("./jobs-panel").then((m) => m.AiConnectJobsPanel), { ssr: false, loading: () => <LoadingState rows={6} /> });

type Token = {
  id: string; name: string; client: AiConnectClient; scope: "read" | "write"; token_hint: string;
  expires_at: string | null; last_used_at: string | null; use_count: number; created_at: string; revoked_at: string | null;
  oauth_client_id: string | null; refresh_expires_at: string | null;
};
type MyDraft = {
  id: string; entity_id: string; entity_type?: string; base?: Record<string, unknown>; fields: Record<string, string>; status: DraftStatus; review_note: string | null;
  reviewed_by_name: string | null; created_at: string; product: { code: string | null; name: string | null } | null;
};
type State = { mode: AiConnectMode; lang: AiConnectLang; role: string; canManage: boolean; me: { id: string; name: string }; tokens: Token[]; drafts: MyDraft[]; clients?: Partial<Record<AiConnectClient, AiConnectClientPolicy>> };

const fmt = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const MODE_HELP: Record<AiConnectMode, string> = {
  direct: "AI บันทึกลงสินค้าได้เลยหลังคุณยืนยันในแชต — ค่าเดิมเก็บในประวัติเวอร์ชัน ย้อนกลับได้",
  draft: "AI บันทึกได้แค่ \"ร่าง\" — หัวหน้าเปิด ERP ตรวจแล้วกดใช้ก่อนขึ้นสินค้าจริง",
  read: "AI ดูข้อมูล/รูปได้ แต่บันทึกไม่ได้ — ให้คัดลอกข้อความมาวางเอง",
  off: "บัญชีนี้ยังไม่ได้เปิดให้ใช้ Claude/Codex — ขอผู้ดูแลเปิดให้",
};
const modeTone: Record<AiConnectMode, string> = {
  direct: "bg-emerald-50 text-emerald-700 border-emerald-200", draft: "bg-amber-50 text-amber-800 border-amber-200",
  read: "bg-slate-50 text-slate-600 border-slate-200", off: "bg-rose-50 text-rose-700 border-rose-200",
};

function setupCommands(origin: string, token: string): { key: string; label: string; steps: { note: string; code: string }[] }[] {
  const url = `${origin}/api/mcp`;
  return [
    { key: "claude_code", label: "Claude Code", steps: [
      { note: "วางคำสั่งนี้ใน PowerShell / Terminal ครั้งเดียว (ใช้ได้ทุกโปรเจกต์)", code: `claude mcp add --transport http erp ${url} --scope user --header "Authorization: Bearer ${token}"` },
      { note: "เปิด Claude Code แล้วพิมพ์ /mcp ดูว่า erp ขึ้น connected · ลองสั่ง \"ทำรายละเอียดสินค้า LY22\"", code: "/mcp" },
    ] },
    { key: "codex", label: "Codex", steps: [
      { note: "1) เก็บรหัสไว้ในเครื่อง (PowerShell ครั้งเดียว แล้วปิด-เปิดหน้าต่างใหม่)", code: `setx ERP_MCP_TOKEN "${token}"` },
      { note: "2) เพิ่มท้ายไฟล์ ~/.codex/config.toml (Windows: C:\\Users\\<ชื่อคุณ>\\.codex\\config.toml)", code: `[mcp_servers.erp]\nurl = "${url}"\nbearer_token_env_var = "ERP_MCP_TOKEN"` },
      { note: "3) เปิด Codex ใหม่ พิมพ์ /mcp ดูว่า erp ขึ้น", code: "/mcp" },
    ] },
  ];
}

export function AiConnectPage() {
  const toast = useToast();
  const [st, setSt] = useState<State | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [needLogin, setNeedLogin] = useState(false);
  const [form, setForm] = useState<{ name: string; client: AiConnectClient; scope: "read" | "write"; days: number }>({ name: "", client: "claude_code", scope: "write", days: DEFAULT_TOKEN_DAYS });
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ token: string; client: AiConnectClient } | null>(null);
  const [tab, setTab] = useState<string>("claude_code");
  const [pageTab, setPageTabState] = useState<"connect" | "jobs">("connect");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("tab") === "jobs") setPageTabState("jobs"); }, []);
  const setPageTab = (t: "connect" | "jobs") => {
    setPageTabState(t);
    const u = new URL(window.location.href);
    if (t === "jobs") u.searchParams.set("tab", "jobs"); else u.searchParams.delete("tab");
    window.history.replaceState(null, "", u.toString());
  };
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [revoke, setRevoke] = useState<Token | null>(null);
  const [busy, setBusy] = useState(false);
  const [showRevoked, setShowRevoked] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch("/api/ai-connect");
      if (r.status === 401) { setNeedLogin(true); return; }
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setSt(j.data as State);
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const cmds = useMemo(() => (created ? setupCommands(origin, created.token) : []), [created, origin]);

  const create = async () => {
    if (!form.name.trim()) { toast.warning("ตั้งชื่อรหัสก่อน เช่น 'คอมออฟฟิศ — Claude Code'"); return; }
    setCreating(true);
    try {
      const r = await apiFetch("/api/ai-connect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "สร้างรหัสไม่สำเร็จ");
      setCreated({ token: j.data.token, client: form.client });
      setTab(form.client === "codex" ? "codex" : "claude_code");
      setForm((f) => ({ ...f, name: "" }));
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setCreating(false); }
  };

  const saveName = async () => {
    if (!renaming?.name.trim()) return;
    try {
      const r = await apiFetch("/api/ai-connect", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(renaming) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "แก้ชื่อไม่สำเร็จ");
      setRenaming(null); toast.success("แก้ชื่อแล้ว"); await load();
    } catch (e) { toast.error((e as Error).message); }
  };

  const doRevoke = async () => {
    if (!revoke) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/ai-connect?id=${revoke.id}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "เพิกถอนไม่สำเร็จ");
      setRevoke(null); toast.success("เพิกถอนแล้ว — รหัสนี้ใช้ไม่ได้ทันที"); await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const setLang = async (lang: AiConnectLang) => {
    try {
      const r = await apiFetch("/api/ai-connect", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang }) });
      if (!r.ok) throw new Error("บันทึกภาษาไม่สำเร็จ");
      setSt((s) => (s ? { ...s, lang } : s));
      toast.success(lang === "en" ? "AI will talk to you in English" : lang === "my" ? "AI will talk to you in Burmese (you can switch to English anytime)" : "AI จะคุยกับคุณเป็นภาษาไทย");
    } catch (e) { toast.error((e as Error).message); }
  };

  if (needLogin) return <ErrorState title="ต้องเข้าสู่ระบบก่อน" hint="ล็อกอิน ERP แล้วเปิดหน้านี้อีกครั้ง" />;
  if (err) return <ErrorState title="โหลดหน้าไม่สำเร็จ" hint={err} onRetry={() => void load()} />;
  if (!st) return <LoadingState rows={5} />;

  const pats = st.tokens.filter((t) => !t.oauth_client_id);   // รหัสส่วนตัว (รอบ 1) · การเชื่อมต่อแบบล็อกอินอยู่ใน <ClaudeConnections>
  const active = pats.filter((t) => !t.revoked_at);
  const revoked = pats.filter((t) => !!t.revoked_at);
  const expired = (t: Token) => !!t.expires_at && Date.parse(t.expires_at) < Date.now();

  return (
    <div className="space-y-4">
      <ScrollTabs activeKey={pageTab} className="border-b border-slate-200">
        {([["connect", "การเชื่อมต่อของฉัน", "i:plugin"], ["jobs", "งานที่ Claude ทำได้", "i:sparkles"]] as const).map(([k, label, icon]) => (
          <button key={k} type="button" data-tab-key={k} onClick={() => setPageTab(k)}
            className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${pageTab === k ? "border-violet-600 font-medium text-violet-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}>
            <Icon value={icon} /> {label}
          </button>
        ))}
      </ScrollTabs>

      {pageTab === "jobs" ? <JobsPanel /> : (<>
      {/* สถานะของฉัน */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm text-slate-500">บัญชีของคุณ ({st.me.name}) ใช้ Claude/Codex ได้แบบ</div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-2.5 py-0.5 text-sm font-medium ${modeTone[st.mode]}`}>{AI_CONNECT_MODES.find((m) => m.key === st.mode)?.th}</span>
              <span className="text-xs text-slate-500">{MODE_HELP[st.mode]}</span>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <span>ภาษาที่คุยกับ AI</span>
            <select value={st.lang} onChange={(e) => void setLang(e.target.value as AiConnectLang)} className="h-8 rounded-md border border-slate-300 px-2 text-xs">
              {AI_CONNECT_LANGS.map((l) => <option key={l.key} value={l.key}>{l.label}{l.key === "th" ? "" : " (แปลไทยกลับให้ดู)"}</option>)}
            </select>
          </label>
        </div>
        {st.lang === "en" && (
          <p className="mt-2 rounded-md bg-sky-50 px-3 py-2 text-xs text-sky-800">
            English mode: the AI talks to you in English, still writes the Thai text, and shows a &quot;Meaning:&quot; line under every Thai field so you can check it. A Thai reviewer checks drafts before they go live.
          </p>
        )}
        {st.lang === "my" && (
          <p className="mt-2 rounded-md bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-800">
            Burmese mode: write to the AI in Burmese or English (you can switch anytime) — it answers in the language you write. It still writes the Thai product text and shows a &quot;Meaning:&quot; line under every Thai field in your language. A Thai reviewer checks drafts before they go live.
            <br />မြန်မာ သို့မဟုတ် အင်္ဂလိပ်ဖြင့် AI ကို ရေးနိုင်သည် — သင်ရေးသည့် ဘာသာဖြင့် ပြန်ဖြေမည်။ ထိုင်းစာ အကွက်တိုင်းအောက်တွင် &quot;Meaning:&quot; ဖြင့် အဓိပ္ပာယ်ကို ပြပေးမည်။
          </p>
        )}
      </section>

      <ClaudeConnections rows={st.tokens.filter((t) => !!t.oauth_client_id)} mode={st.mode} clients={st.clients} reload={load} />

      {/* สร้างรหัส */}
      {st.mode !== "off" && (
        <section className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Icon value="i:permission" /> สร้างรหัสส่วนตัว <span className="text-xs font-normal text-slate-500">(แบบเดิม — ใช้เมื่อโปรแกรมล็อกอินด้วยบัญชี ERP ไม่ได้)</span></h2>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto]">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={60}
              placeholder="ชื่อรหัส เช่น คอมออฟฟิศ — Claude Code" className="h-9 rounded-md border border-slate-300 px-2.5 text-sm" />
            <select value={form.client} onChange={(e) => setForm({ ...form, client: e.target.value as AiConnectClient })} className="h-9 rounded-md border border-slate-300 px-2 text-sm">
              {AI_CONNECT_CLIENTS.filter((c) => c.key !== "claude_app" && c.key !== "chatgpt").map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <select value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value as "read" | "write" })} className="h-9 rounded-md border border-slate-300 px-2 text-sm">
              <option value="write">{st.mode === "draft" ? "อ่าน + บันทึกร่าง" : st.mode === "direct" ? "อ่าน + บันทึก" : "อ่าน"}</option>
              <option value="read">อ่านอย่างเดียว</option>
            </select>
            <select value={form.days} onChange={(e) => setForm({ ...form, days: Number(e.target.value) })} className="h-9 rounded-md border border-slate-300 px-2 text-sm">
              {TOKEN_DAYS_CHOICES.map((d) => <option key={d} value={d}>{d} วัน</option>)}
            </select>
            <button type="button" disabled={creating} onClick={() => void create()} className="h-9 rounded-md bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60">
              {creating ? "กำลังสร้าง…" : "สร้าง"}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500">รหัสทำได้เท่าสิทธิ์ของคุณเสมอ · ใครได้รหัสไปก็ใช้แทนคุณได้ — อย่าส่งให้คนอื่น · หายหรือสงสัยรั่ว ให้เพิกถอนทันที</p>

          {created && (
            <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
              <div className="text-sm font-semibold text-amber-900">คัดลอกเก็บตอนนี้ — ปิดกล่องนี้แล้วจะไม่เห็นรหัสอีก</div>
              <div className="mt-1.5 flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-white px-2 py-1 font-mono text-xs text-slate-800">{created.token}</code>
                <CopyButton value={created.token} label="คัดลอกรหัส" />
              </div>
              <div className="mt-3 flex gap-1.5">
                {cmds.map((c) => (
                  <button key={c.key} type="button" onClick={() => setTab(c.key)}
                    className={`h-7 rounded-md border px-2.5 text-xs ${tab === c.key ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white text-slate-600"}`}>{c.label}</button>
                ))}
              </div>
              <ol className="mt-2 space-y-2">
                {cmds.find((c) => c.key === tab)?.steps.map((s, i) => (
                  <li key={i} className="text-xs text-slate-700">
                    <div>{s.note}</div>
                    <div className="mt-1 flex items-start gap-2">
                      <pre className="min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all rounded bg-white px-2 py-1.5 font-mono text-[11px] text-slate-800">{s.code}</pre>
                      <CopyButton value={s.code} label="คัดลอก" />
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-2 flex justify-end"><button type="button" onClick={() => setCreated(null)} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs">เก็บแล้ว ปิดกล่อง</button></div>
            </div>
          )}
        </section>
      )}

      {/* รหัสของฉัน */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">รหัสส่วนตัวของฉัน ({active.length})</h2>
        {active.length === 0 ? (
          <EmptyState title="ยังไม่มีรหัส" hint={st.mode === "off" ? "ขอผู้ดูแลเปิดให้ก่อน" : "สร้างรหัสด้านบน แล้ววางคำสั่งใน Claude Code / Codex"} />
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {active.map((t) => (
              <li key={t.id} className="flex flex-col gap-1.5 py-2.5 text-sm sm:flex-row sm:items-center sm:gap-3">
                <div className="min-w-0 sm:flex-1">
                  {renaming?.id === t.id ? (
                    <div className="flex gap-1.5">
                      <input autoFocus value={renaming.name} maxLength={60} onChange={(e) => setRenaming({ id: t.id, name: e.target.value })}
                        onKeyDown={(e) => { if (e.key === "Enter") void saveName(); if (e.key === "Escape") setRenaming(null); }}
                        className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-sm" />
                      <button type="button" onClick={() => void saveName()} className="h-8 rounded-md bg-violet-600 px-3 text-xs text-white">บันทึก</button>
                      <button type="button" onClick={() => setRenaming(null)} className="h-8 rounded-md border border-slate-200 px-3 text-xs">ยกเลิก</button>
                    </div>
                  ) : (
                    <div className="font-medium text-slate-800">{t.name}</div>
                  )}
                  <div className="text-[11px] text-slate-500">
                    {AI_CONNECT_CLIENTS.find((c) => c.key === t.client)?.label} · <span className={t.scope === "read" ? "" : "text-violet-700"}>{t.scope === "read" ? "อ่านอย่างเดียว" : "อ่าน + บันทึกตามสิทธิ์"}</span>
                    {" · "}<code className="font-mono">{t.token_hint}</code>
                  </div>
                </div>
                <div className="text-[11px] text-slate-500">
                  ใช้ล่าสุด {fmt(t.last_used_at)} · {expired(t) ? <span className="text-rose-600">หมดอายุแล้ว</span> : <>หมดอายุ {fmt(t.expires_at)}</>}
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => setRenaming({ id: t.id, name: t.name })} className="h-8 rounded-md border border-slate-200 px-2.5 text-xs">แก้ชื่อ</button>
                  <button type="button" onClick={() => setRevoke(t)} className="h-8 rounded-md border border-rose-200 px-2.5 text-xs text-rose-600">เพิกถอน</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {revoked.length > 0 && (
          <div className="mt-2 text-[11px] text-slate-500">
            <button type="button" onClick={() => setShowRevoked((v) => !v)} className="hover:underline">รหัสที่เพิกถอนแล้ว ({revoked.length}) {showRevoked ? "▲" : "▼"}</button>
            {showRevoked && <ul className="mt-1 space-y-0.5">{revoked.map((t) => <li key={t.id}>{t.name} · {t.token_hint} · เพิกถอน {fmt(t.revoked_at)}</li>)}</ul>}
          </div>
        )}
      </section>

      {/* ร่างของฉัน */}
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-slate-800">ร่างของฉัน</h2>
        {st.drafts.length === 0 ? (
          <p className="mt-1 text-xs text-slate-500">ยังไม่มีร่าง — ร่างจะมาอยู่ที่นี่เมื่อบัญชีถูกตั้งเป็น &quot;ร่าง&quot; แล้วให้ AI บันทึก</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {st.drafts.map((d) => {
              const s = DRAFT_STATUS_LABEL[d.status];
              const tone = s.tone === "warn" ? "bg-amber-100 text-amber-800" : s.tone === "ok" ? "bg-emerald-100 text-emerald-700" : s.tone === "info" ? "bg-sky-100 text-sky-700" : "bg-slate-100 text-slate-500";
              return (
                <li key={d.id} className="py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full px-2 py-px text-[11px] font-medium ${tone}`}>{s.th}</span>
                    {d.entity_type === "parent_skus_v2:new"   // ร่างสินค้าใหม่ (ยังไม่มีสินค้า) — อนุมัติแล้วเปิดสินค้าที่สร้าง
                      ? (d.base?.parent_id
                        ? <Link href={`/master/parent-skus?open=${String(d.base.parent_id)}`} className="font-medium text-violet-700 hover:underline">{String(d.fields?.code ?? "สินค้าใหม่")}</Link>
                        : <span className="font-medium text-violet-700">สินค้าใหม่ {String(d.fields?.code ?? "")}</span>)
                      : <Link href={`/master/parent-skus?open=${d.entity_id}`} className="font-medium text-violet-700 hover:underline">{d.product?.code ?? "สินค้า"}</Link>}
                    <span className="min-w-0 truncate text-xs text-slate-500">{d.product?.name}</span>
                    <span className="ml-auto text-[11px] text-slate-400">{fmt(d.created_at)}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{d.entity_type === "parent_skus_v2:new" ? `${String(d.fields?.name_th ?? "")} · SKU สี ${Array.isArray(d.fields?.skus) ? d.fields.skus.length : 0} ตัว` : Object.keys(d.fields).map((k) => aiFieldLabel(k, st.lang)).join(", ")}</div>
                  {d.review_note && <div className="mt-1 rounded-md bg-sky-50 px-2 py-1 text-xs text-sky-800">{d.reviewed_by_name}: {d.review_note}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* ตั้งค่าแอดมินย้ายไปหน้า /admin/mcp (เจ้าของเลือก 2026-12-10) — ที่นี่เหลือลิงก์ */}
      {st.canManage && (
        <Link href="/admin/mcp" className="flex items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50/40 p-4 hover:bg-violet-50">
          <span>
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Icon value="i:settings" /> ตั้งค่าเชื่อมต่อ AI (แอดมิน)</span>
            <span className="block text-[11px] text-slate-500">แต่ละแอป AI ทำอะไรได้ · สิทธิ์ตามตำแหน่ง/รายคน · การเชื่อมต่อของทุกคน — ย้ายไปอยู่หน้าแอดมินแล้ว</span>
          </span>
          <Icon value="i:chevron-right" />
        </Link>
      )}
      </>)}

      <ConfirmDialog
        open={!!revoke}
        onClose={() => { if (!busy) setRevoke(null); }}
        onConfirm={() => void doRevoke()}
        loading={busy}
        variant="danger"
        title={`เพิกถอนรหัส "${revoke?.name ?? ""}"?`}
        message="Claude/Codex ที่ใช้รหัสนี้จะเรียก ERP ไม่ได้ทันที (ย้อนไม่ได้ — ถ้าจะใช้ต่อให้สร้างรหัสใหม่) · งานที่บันทึกไปแล้วไม่หาย"
        confirmText="เพิกถอน"
      />
    </div>
  );
}
