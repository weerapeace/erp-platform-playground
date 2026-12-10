"use client";

/**
 * 🛡 ตั้งค่าเชื่อมต่อ AI สำหรับแอดมิน (สิทธิ์ ai_connect.manage) — อยู่ท้ายหน้า /account/ai-connect
 *   • แต่ละแอป AI ทำอะไรใน ERP ได้: เต็ม / อ่าน + ร่าง / อ่านอย่างเดียว / ปิด (ค่าเริ่ม ChatGPT = อ่าน + ร่าง · เจ้าของเลือก 2026-12-07 แบบ A)
 *     ใต้แต่ละแอป: ใช้ล่าสุด · เรียกกี่ครั้งใน 7 วัน · ถูกปฏิเสธกี่ครั้ง (ข้อ 1) + ปุ่มดูรายชื่อเครื่องมือที่ถูกปิด จากโค้ดจริง (ข้อ 2)
 *     ประตู /api/mcp บังคับเอง (lib/mcp/tool-access) — AI เปลี่ยนเองไม่ได้
 *   • ระดับตามตำแหน่ง: บันทึกตรง / ร่าง / อ่านอย่างเดียว / ปิด (ตำแหน่งใหม่ที่ไม่ได้ตั้ง = ร่าง)
 *   • ยกเว้นรายคน: ระดับ + ภาษาที่คุยกับ AI (เพิ่ม/แก้/เอาออกได้)
 *   • รหัสของทุกคน: ดูว่าใครใช้ล่าสุดเมื่อไร + เพิกถอนได้
 * ระดับจริงยังถูกตัดลงตามสิทธิ์ของคนนั้นเสมอ (ไม่มีสิทธิ์แก้สินค้า = อ่านอย่างเดียว) · API /api/ai-connect/settings
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";
import { UserPicker } from "@/components/pickers";
import { ToneChip } from "@/components/tone-chip";
import { toneClass } from "@/lib/tone";
import { CLIENT_TONE } from "./claude-connections";
import {
  AI_CONNECT_CLIENTS, AI_CONNECT_CLIENT_POLICIES, AI_CONNECT_LANGS, AI_CONNECT_MODES, FALLBACK_MODE,
  type AiConnectClient, type AiConnectClientPolicy, type AiConnectLang, type AiConnectMode, type AiConnectSettings,
} from "@/lib/ai-connect";

type Person = { id: string; display_name: string | null; username: string | null; role: string | null };
type Tok = { id: string; user_id: string; name: string; client: string; scope: string; token_hint: string; last_used_at: string | null; expires_at: string | null; revoked_at: string | null; refresh_expires_at?: string | null };
type ClientStat = { last_used: string | null; calls_7d: number; blocked_7d: number };
type BlockedTool = { name: string; label: string; partial: boolean };
type Data = {
  settings: AiConnectSettings; roles: { key: string; label: string }[]; people: Person[]; tokens: Tok[];
  clientStats: Record<AiConnectClient, ClientStat> | null;
  blocked: { total: number; draft: BlockedTool[]; read: BlockedTool[]; off: BlockedTool[] };
};
/** ลำดับแอปในหน้าตั้งค่า (ตัวที่คนใช้บ่อยขึ้นก่อน) */
const CLIENT_ORDER: AiConnectClient[] = ["chatgpt", "claude_app", "claude_code", "codex", "other"];
const POLICY_ACTIVE: Record<AiConnectClientPolicy, string> = { full: "bg-violet-600 text-white", draft: "bg-amber-500 text-white", read: "bg-slate-600 text-white", off: "bg-rose-600 text-white" };

const fmt = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function ModeSeg({ value, onChange }: { value: AiConnectMode; onChange: (m: AiConnectMode) => void }) {
  return (
    <div className="inline-flex flex-wrap overflow-hidden rounded-md border border-slate-300 text-[11px]">
      {AI_CONNECT_MODES.map((m) => (
        <button key={m.key} type="button" onClick={() => onChange(m.key)}
          className={`px-2 py-1 ${value === m.key ? "bg-violet-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{m.th}</button>
      ))}
    </div>
  );
}

function PolicySeg({ value, onChange }: { value: AiConnectClientPolicy; onChange: (p: AiConnectClientPolicy) => void }) {
  return (
    <div className="inline-flex flex-wrap overflow-hidden rounded-md border border-slate-300 text-[11px]">
      {AI_CONNECT_CLIENT_POLICIES.map((p) => (
        <button key={p.key} type="button" onClick={() => onChange(p.key)} title={p.hint}
          className={`px-2 py-1 ${value === p.key ? POLICY_ACTIVE[p.key] : "bg-white text-slate-600 hover:bg-slate-50"}`}>{p.th}</button>
      ))}
    </div>
  );
}

/** หนึ่งแถวต่อแอป AI: ระดับ + ตัวเลข 7 วัน + รายชื่อเครื่องมือที่ถูกปิด */
function ClientPolicyRow({ client, value, saved, stat, blocked, onChange }: {
  client: AiConnectClient; value: AiConnectClientPolicy; saved: AiConnectClientPolicy; stat: ClientStat | null;
  blocked: Data["blocked"]; onChange: (p: AiConnectClientPolicy) => void;
}) {
  const [open, setOpen] = useState(false);
  const list = value === "full" ? [] : blocked[value];
  const meta = AI_CONNECT_CLIENT_POLICIES.find((p) => p.key === value);
  const label = AI_CONNECT_CLIENTS.find((c) => c.key === client)?.label ?? client;
  return (
    <div className="border-b border-slate-100 px-3 py-2.5 last:border-0">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
        <span className="flex items-center gap-1.5 text-sm text-slate-700">
          <ToneChip tone={CLIENT_TONE[client] ?? "neutral"} size="xs">{label}</ToneChip>
          {value !== saved && <span className="text-[11px] text-amber-600">ยังไม่บันทึก</span>}
        </span>
        <PolicySeg value={value} onChange={onChange} />
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
        {stat ? (
          <>
            <span>ใช้ล่าสุด {fmt(stat.last_used)}</span>
            <span>· เรียก {stat.calls_7d.toLocaleString()} ครั้งใน 7 วัน</span>
            <span className={stat.blocked_7d > 0 ? "font-medium text-rose-600" : ""}>· ถูกปฏิเสธ {stat.blocked_7d.toLocaleString()} ครั้ง</span>
          </>
        ) : <span>ยังโหลดตัวเลขการใช้ไม่ได้</span>}
      </div>
      <div className="mt-0.5 text-[11px] text-slate-500">{meta?.hint}</div>
      {value !== "full" && value !== "off" && (
        <div className="mt-1">
          <button type="button" onClick={() => setOpen((v) => !v)} className="text-[11px] text-violet-700 hover:underline">
            {open ? "ซ่อน" : "ดู"}รายชื่อเครื่องมือที่ถูกปิด ({list.length} จาก {blocked.total}) {open ? "▲" : "▼"}
          </button>
          {open && (
            <ul className="mt-1 grid gap-x-3 gap-y-0.5 rounded-md bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 sm:grid-cols-2">
              {list.map((t) => (
                <li key={t.name}>{t.label}{t.partial && <span className="text-slate-400"> (ดูได้ · แก้ไม่ได้)</span>} <span className="font-mono text-[10px] text-slate-400">{t.name}</span></li>
              ))}
              <li className="text-slate-400 sm:col-span-2">เครื่องมือใหม่ที่ยังไม่จัดกลุ่ม = ปิดไว้ก่อนเสมอ</li>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * section = แสดงเฉพาะส่วน (ใช้เป็นแท็บในหน้า /admin/mcp) · ไม่ส่ง = แสดงทุกส่วนต่อกัน (แบบเดิม)
 *   overview = ตัวเลข 7 วัน + ระดับของแต่ละแอป (ดูอย่างเดียว) · apps = ตั้งระดับต่อแอป AI · who = ตามตำแหน่ง + ยกเว้นรายคน · tokens = รหัส/การเชื่อมต่อของทุกคน
 */
export type AiConnectAdminSection = "overview" | "apps" | "who" | "tokens";

export function AiConnectAdminPanel({ section, onGoto }: { section?: AiConnectAdminSection; onGoto?: (s: AiConnectAdminSection) => void } = {}) {
  const show = (s: AiConnectAdminSection) => !section || section === s;
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [draft, setDraft] = useState<AiConnectSettings | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [revoke, setRevoke] = useState<Tok | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch("/api/ai-connect/settings");
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "โหลดการตั้งค่าไม่สำเร็จ");
      setData(j.data as Data); setDraft((j.data as Data).settings);
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (err) return <ErrorState title="โหลดการตั้งค่าแอดมินไม่สำเร็จ" hint={err} onRetry={() => void load()} />;
  if (!data || !draft) return <LoadingState rows={3} />;

  const nameOf = (id: string) => { const p = data.people.find((x) => x.id === id); return p?.display_name || p?.username || id.slice(0, 8); };
  const roleOf = (id: string) => data.people.find((x) => x.id === id)?.role ?? "";
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);
  const setRole = (k: string, m: AiConnectMode) => setDraft({ ...draft, roles: { ...draft.roles, [k]: m } });
  const setClient = (k: AiConnectClient, p: AiConnectClientPolicy) => setDraft({ ...draft, clients: { ...draft.clients, [k]: p } });
  const setUser = (id: string, patch: { mode?: AiConnectMode | null; lang?: AiConnectLang | null }) => {
    const cur = { ...(draft.users[id] ?? {}) };
    if (patch.mode !== undefined) { if (patch.mode === null) delete cur.mode; else cur.mode = patch.mode; }
    if (patch.lang !== undefined) { if (patch.lang === null) delete cur.lang; else cur.lang = patch.lang; }
    const users = { ...draft.users };
    if (cur.mode || cur.lang) users[id] = cur; else delete users[id];
    setDraft({ ...draft, users });
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await apiFetch("/api/ai-connect/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      const before = data.settings;
      await load();
      toast.undo("บันทึกการตั้งค่าแล้ว — มีผลกับการเรียกครั้งถัดไปทันที", async () => {
        const r2 = await apiFetch("/api/ai-connect/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(before) });
        if (r2.ok) { toast.success("ย้อนการตั้งค่าแล้ว"); await load(); } else toast.error("ย้อนไม่สำเร็จ");
      }, { ms: 8000 });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  const doRevoke = async () => {
    if (!revoke) return;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/ai-connect/settings?token=${revoke.id}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error || "เพิกถอนไม่สำเร็จ");
      setRevoke(null); toast.success("เพิกถอนแล้ว"); await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  // การเชื่อมต่อแบบล็อกอินที่ไม่ได้ใช้ 90 วัน = หลุดแล้ว ไม่นับ
  const activeTokens = data.tokens.filter((t) => !t.revoked_at && !(t.refresh_expires_at && Date.parse(t.refresh_expires_at) < Date.now()));

  const totals = CLIENT_ORDER.reduce((a, k) => {
    const s = data.clientStats?.[k];
    return { calls: a.calls + (s?.calls_7d ?? 0), blocked: a.blocked + (s?.blocked_7d ?? 0) };
  }, { calls: 0, blocked: 0 });
  const policyLabel = (p: AiConnectClientPolicy) => AI_CONNECT_CLIENT_POLICIES.find((x) => x.key === p)?.th ?? p;

  return (
    <section className={section ? "space-y-4" : "space-y-4 rounded-xl border border-violet-200 bg-violet-50/30 p-4"}>
      {!section && (
        <div>
          <h2 className="text-sm font-semibold text-slate-800">ตั้งค่าแอดมิน · แต่ละแอป AI ทำอะไรใน ERP ได้</h2>
          <p className="text-[11px] text-slate-500">ERP ตัดสินเองทุกครั้งที่ AI เรียก · AI เปลี่ยนเองไม่ได้ · ระดับจริง = ต่ำสุดของ &quot;แอป&quot; กับ &quot;สิทธิ์ของคน&quot;</p>
        </div>
      )}

      {section === "overview" && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {([
              ["เรียกใช้ 7 วัน", totals.calls.toLocaleString(), ""],
              ["ถูกปฏิเสธ 7 วัน", totals.blocked.toLocaleString(), totals.blocked > 0 ? "text-amber-600" : ""],
              ["การเชื่อมต่อที่ใช้งานอยู่", activeTokens.length.toLocaleString(), ""],
              ["คนที่ตั้งยกเว้น", Object.keys(data.settings.users).length.toLocaleString(), ""],
            ] as const).map(([l, n, c]) => (
              <div key={l} className="rounded-lg bg-slate-50 px-3 py-2.5">
                <div className="text-[11px] text-slate-500">{l}</div>
                <div className={`text-xl font-semibold text-slate-800 ${c}`}>{n}</div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border border-slate-200 bg-white">
            {CLIENT_ORDER.map((k) => {
              const s = data.clientStats?.[k];
              return (
                <div key={k} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-0">
                  <span className="flex items-center gap-2">
                    <ToneChip tone={CLIENT_TONE[k] ?? "neutral"} size="xs">{AI_CONNECT_CLIENTS.find((c) => c.key === k)?.label ?? k}</ToneChip>
                    <span className="text-[11px] text-slate-500">เรียก {(s?.calls_7d ?? 0).toLocaleString()} · ปฏิเสธ {(s?.blocked_7d ?? 0).toLocaleString()}</span>
                  </span>
                  <span className={`rounded-md px-2 py-0.5 text-[11px] ${POLICY_ACTIVE[data.settings.clients[k]]}`}>{policyLabel(data.settings.clients[k])}</span>
                </div>
              );
            })}
          </div>
          {onGoto && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onGoto("apps")} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50">ตั้งระดับแต่ละแอป</button>
              <button type="button" onClick={() => onGoto("who")} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50">ตั้งตามตำแหน่ง / รายคน</button>
              <button type="button" onClick={() => onGoto("tokens")} className="h-8 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50">ดูการเชื่อมต่อของทุกคน</button>
            </div>
          )}
        </>
      )}

      {show("apps") && section !== "overview" && <>
      {draft.clients.chatgpt !== "full" && (data.clientStats?.chatgpt.blocked_7d ?? 0) > 0 && (
        <p className={`rounded-md border px-2.5 py-1.5 text-[11px] ${toneClass("warning", "card")}`}>
          ChatGPT ถูกปฏิเสธ {data.clientStats?.chatgpt.blocked_7d} ครั้งใน 7 วัน — งานที่แก้ข้อมูลจริง (เช่น ส่งขึ้นร้าน) ทำไม่ได้จากแชต จนกว่าจะสลับ ChatGPT เป็น &quot;เต็ม&quot;
        </p>
      )}

      <div className="rounded-lg border border-slate-200 bg-white">
        {CLIENT_ORDER.map((k) => (
          <ClientPolicyRow key={k} client={k} value={draft.clients[k]} saved={data.settings.clients[k]}
            stat={data.clientStats?.[k] ?? null} blocked={data.blocked} onChange={(p) => setClient(k, p)} />
        ))}
      </div>
      </>}

      {show("who") && <>
      <h3 className="text-xs font-semibold text-slate-700">ใครบันทึกได้แค่ไหน (ตามตำแหน่ง)</h3>
      <div className="rounded-lg border border-slate-200 bg-white">
        {data.roles.map((r) => (
          <div key={r.key} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 last:border-0">
            <span className="text-sm text-slate-700">{r.label} <span className="text-[11px] text-slate-400">({r.key})</span></span>
            <ModeSeg value={draft.roles[r.key] ?? FALLBACK_MODE} onChange={(m) => setRole(r.key, m)} />
          </div>
        ))}
      </div>

      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-700">ยกเว้นรายคน ({Object.keys(draft.users).length})</h3>
          <div className="w-full sm:w-72">
            <UserPicker value={null} placeholder="＋ เพิ่มคนที่ต้องตั้งต่างจากตำแหน่ง…"
              onChange={(u) => { if (u?.id && !draft.users[u.id]) setUser(u.id, { mode: draft.roles[roleOf(u.id)] ?? FALLBACK_MODE }); }} />
          </div>
        </div>
        {Object.keys(draft.users).length === 0 ? (
          <p className="text-[11px] text-slate-500">ยังไม่มี — ทุกคนใช้ตามตำแหน่ง · พนักงานต่างชาติให้เพิ่มที่นี่แล้วตั้งภาษาเป็น English หรือ พม่า (หรือให้เขาตั้งเองด้านบน)</p>
        ) : (
          <ul className="rounded-lg border border-slate-200 bg-white">
            {Object.entries(draft.users).map(([id, u]) => (
              <li key={id} className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-2 last:border-0">
                <span className="min-w-[8rem] flex-1 text-sm text-slate-700">{nameOf(id)} <span className="text-[11px] text-slate-400">{roleOf(id)}</span></span>
                <ModeSeg value={u.mode ?? draft.roles[roleOf(id)] ?? FALLBACK_MODE} onChange={(m) => setUser(id, { mode: m })} />
                <select value={u.lang ?? "th"} onChange={(e) => setUser(id, { lang: e.target.value === "th" ? null : (e.target.value as AiConnectLang) })}
                  className="h-7 rounded-md border border-slate-300 px-1.5 text-[11px]">
                  {AI_CONNECT_LANGS.map((l) => <option key={l.key} value={l.key}>{l.key === "th" ? "คุยไทย" : l.label}</option>)}
                </select>
                <button type="button" onClick={() => setUser(id, { mode: null, lang: null })} className="text-[11px] text-rose-600 hover:underline">เอาออก</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      </>}

      {(!section || section === "apps" || section === "who") && (
      <div className={`flex flex-wrap justify-end gap-2 ${section ? "sticky bottom-0 -mx-1 bg-white/95 px-1 py-2" : ""}`}>
        {dirty && <button type="button" onClick={() => setDraft(data.settings)} className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm">ยกเลิกที่แก้</button>}
        <button type="button" disabled={!dirty || saving} onClick={() => void save()} className="h-9 rounded-md bg-violet-600 px-4 text-sm font-medium text-white disabled:opacity-50">
          {saving ? "กำลังบันทึก…" : "บันทึกการตั้งค่า"}
        </button>
      </div>
      )}

      {show("tokens") && (
      <div>
        <h3 className="mb-1.5 text-xs font-semibold text-slate-700">รหัสและการเชื่อมต่อแอป AI ของทุกคน ({activeTokens.length} ใช้งานอยู่)</h3>
        {activeTokens.length === 0 ? <p className="text-[11px] text-slate-500">ยังไม่มีใครสร้างรหัสหรือเชื่อมต่อ</p> : (
          <ul className="rounded-lg border border-slate-200 bg-white">
            {activeTokens.map((t) => (
              <li key={t.id} className="flex flex-col gap-1.5 border-b border-slate-100 px-3 py-2 text-sm last:border-0 sm:flex-row sm:items-center sm:gap-2">
                <span className="min-w-0 sm:flex-1">{nameOf(t.user_id)} · {t.name}
                  <span className="block text-[11px] text-slate-500">{AI_CONNECT_CLIENTS.find((c) => c.key === t.client)?.label ?? t.client} · {t.scope === "read" ? "อ่านอย่างเดียว" : "อ่าน + บันทึก"} · {t.token_hint}</span>
                </span>
                <span className="text-[11px] text-slate-500">ใช้ล่าสุด {fmt(t.last_used_at)}</span>
                <button type="button" onClick={() => setRevoke(t)} className="h-7 self-start rounded-md border border-rose-200 px-2 text-[11px] text-rose-600 sm:self-auto">เพิกถอน</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      )}

      <ConfirmDialog
        open={!!revoke}
        onClose={() => { if (!busy) setRevoke(null); }}
        onConfirm={() => void doRevoke()}
        loading={busy}
        variant="danger"
        title={`เพิกถอนรหัสของ ${revoke ? nameOf(revoke.user_id) : ""}?`}
        message="รหัสนี้จะใช้ไม่ได้ทันที (ย้อนไม่ได้ — เจ้าของต้องสร้างรหัสใหม่) · งานที่บันทึกไปแล้วไม่หาย"
        confirmText="เพิกถอน"
      />
    </section>
  );
}
